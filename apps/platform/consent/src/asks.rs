//! Asks that belong to no conversation: a card a person's own act raises,
//! such as the link of a folder as an app. Such an ask lives in memory
//! only, so a restart drops it, and windows learn of it through
//! `ask.changed`. Its deadline is absolute, and an ask still open then
//! closes as a no. An answer is one line in the authority log, written
//! before the caller resumes; the first answer wins.

use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use authority::log::AuthorityLog;
use authority::principals::Refusal;
use chrono::{DateTime, SecondsFormat, Utc};
use contract::authority::AuthorityAct;
use contract::principal::PrincipalRef;
use contract::session::{Ask, AskFacts, AskKind, AskOption};
use contract::surface::ErrorCode;
use indexmap::IndexMap;
use tokio::sync::oneshot;
use tokio::task::JoinHandle;
use uuid::Uuid;

/// How long an open card waits before it expires.
const ASK_DEADLINE_MS: i64 = 10 * 60_000;

/// What a card outside every conversation asks.
pub struct OutsideAsk {
    pub kind: AskKind,
    pub principal: PrincipalRef,
    pub chain: Vec<PrincipalRef>,
    pub facts: AskFacts,
    pub options: Vec<AskOption>,
}

/// A surface's answer to a card.
pub struct Answer {
    pub allow: bool,
    pub option: Option<String>,
    pub path: Option<String>,
}

/// Why an answer was not recorded.
#[derive(Debug)]
pub enum AnswerError {
    Refused(Refusal),
    /// The authority log refused the line; the ask stays open.
    Failed(String),
}

struct Open {
    ask: Ask,
    expiry: JoinHandle<()>,
    resolve: oneshot::Sender<bool>,
}

pub struct Asks {
    authority: Arc<AuthorityLog>,
    /// Told when an ask opens or closes.
    changed: Box<dyn Fn() + Send + Sync>,
    /// The open asks, oldest first.
    open: Mutex<IndexMap<String, Open>>,
}

fn iso(at: DateTime<Utc>) -> String {
    at.to_rfc3339_opts(SecondsFormat::Millis, true)
}

impl Asks {
    pub fn new(authority: Arc<AuthorityLog>, changed: impl Fn() + Send + Sync + 'static) -> Asks {
        Asks {
            authority,
            changed: Box::new(changed),
            open: Mutex::new(IndexMap::new()),
        }
    }

    fn held(&self) -> MutexGuard<'_, IndexMap<String, Open>> {
        self.open.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn list(&self) -> Vec<Ask> {
        self.held().values().map(|open| open.ask.clone()).collect()
    }

    /// Opens a card outside every conversation and waits for its answer:
    /// whether the person allowed it.
    pub async fn ask_outside(self: &Arc<Self>, input: OutsideAsk) -> bool {
        let millis = Utc::now().timestamp_millis();
        let now = DateTime::from_timestamp_millis(millis).unwrap_or_default();
        let deadline =
            DateTime::from_timestamp_millis(millis + ASK_DEADLINE_MS).unwrap_or_default();
        let ask = Ask {
            id: Uuid::new_v4().to_string(),
            kind: input.kind,
            principal: input.principal,
            chain: input.chain,
            session: None,
            authority_session: None,
            turn: None,
            call_id: None,
            facts: input.facts,
            options: input.options,
            opened_at: iso(now),
            deadline: Some(iso(deadline)),
        };
        let (resolve, answered) = oneshot::channel();
        let id = ask.id.clone();
        let expiry = self.expiry(&id, &ask);
        self.held().insert(
            id,
            Open {
                ask,
                expiry,
                resolve,
            },
        );
        (self.changed)();
        answered.await.unwrap_or(false)
    }

    /// The timer that closes an ask as a no at its deadline.
    fn expiry(self: &Arc<Self>, id: &str, ask: &Ask) -> JoinHandle<()> {
        let left = ask
            .deadline
            .as_deref()
            .and_then(|d| DateTime::parse_from_rfc3339(d).ok())
            .map_or(0, |d| d.timestamp_millis() - Utc::now().timestamp_millis());
        let asks = Arc::clone(self);
        let id = id.to_string();
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(left.max(0) as u64)).await;
            let closed = asks.held().shift_remove(&id);
            if let Some(open) = closed {
                (asks.changed)();
                let _ = open.resolve.send(false);
            }
        })
    }

    /// A surface's answer; false when no such ask is open or the option is
    /// none of its options.
    pub fn answer(
        self: &Arc<Self>,
        id: &str,
        answer: &Answer,
        by: PrincipalRef,
    ) -> Result<bool, AnswerError> {
        let mut open = self.held();
        let Some(held) = open.get(id) else {
            return Ok(false);
        };
        let option = if answer.allow {
            held.ask
                .options
                .iter()
                .find(|o| answer.option.as_deref() == Some(o.id.as_str()))
        } else {
            None
        };
        if answer.allow && option.is_none() {
            return Ok(false);
        }
        if answer.path.is_some() && option.and_then(|o| o.pick).is_none() {
            return Err(AnswerError::Refused(Refusal::new(
                ErrorCode::Invalid,
                "a path answers a pick option only",
            )));
        }
        let chosen = option.map_or_else(|| "no".to_string(), |o| o.id.clone());
        let Some(held) = open.shift_remove(id) else {
            return Ok(false);
        };
        held.expiry.abort();
        let act = AuthorityAct::AskAnswered {
            ask: id.to_string(),
            kind: held.ask.kind.clone(),
            option: chosen,
            allow: answer.allow,
        };
        if let Err(e) = self.authority.append(by, act) {
            let expiry = self.expiry(id, &held.ask);
            open.insert(id.to_string(), Open { expiry, ..held });
            drop(open);
            (self.changed)();
            return Err(AnswerError::Failed(e.to_string()));
        }
        drop(open);
        (self.changed)();
        let _ = held.resolve.send(answer.allow);
        Ok(true)
    }
}
