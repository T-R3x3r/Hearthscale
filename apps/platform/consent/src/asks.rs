//! Asks: the cards a turn raises, durable in the session log, and the cards
//! that belong to no conversation. `ask.opened` is fsynced before a card
//! is shown; an answer is one fsync of `ask.closed` with the option and
//! the grant the core computed, and the grant is applied before the call
//! resumes. First answer wins strictly. The deadline is absolute and
//! survives a restart; an ask raised while no window is attached parks
//! with no deadline, and the agent's question has none: it waits until it
//! is answered or its turn stops. A cancel closes the ask. A pick option
//! is answered with the path the person picked, checked before the ask
//! closes, and the caller receives the path. A question is answered with a
//! choice or the person's own words, grants nothing, and stays out of the
//! authority log. A card with a form, an MCP server's or an account's, is
//! answered with its values, which must fit the form's schema; it grants
//! nothing either.
//!
//! A card outside every conversation, such as the link of a folder as an
//! app, lives in memory only, so a restart drops it, and windows learn of
//! it through `ask.changed`.

use std::future::Future;
use std::path::Path;
use std::pin::Pin;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use authority::grants::{GrantKey, GrantStore};
use authority::log::AuthorityLog;
use authority::principals::Refusal;
use chrono::{DateTime, SecondsFormat, Utc};
use contract::authority::{AuthorityAct, Grant};
use contract::events::PlatformEvent;
use contract::principal::{Origin, PrincipalRef};
use contract::session::{
    Ask, AskAnswer, AskKind, AskOutcome, CoreAskKind, EntryBody, GrantScope, PathShape,
};
use contract::surface::ErrorCode;
use indexmap::IndexMap;
use ports::policy::{OpenAsk, OutsideCard, Resolution};
use ports::sessions::AppendOptions;
use ports::{Log, LogLevel};
use serde_json::Value;
use store::sessions::SessionStore;
use tokio::sync::oneshot;
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;
use toolkit::js;
use toolkit::paths::resolve;
use toolkit::schemas::schema_problem;
use uuid::Uuid;

/// How long an open card waits before it expires.
const ASK_DEADLINE_MS: i64 = 10 * 60_000;

/// Why an answer was not recorded.
#[derive(Debug)]
pub enum AnswerError {
    Refused(Refusal),
    /// A store refused the grant, the answer or the close; the ask stays
    /// open unless its call stopped meanwhile.
    Failed(String),
}

pub type Emit = Arc<dyn Fn(PlatformEvent) + Send + Sync>;

/// What writes the sentence of an open card; none where no sentence came.
pub type Describe = Pin<Box<dyn Future<Output = Option<String>> + Send>>;

pub struct AsksOptions {
    pub store: Arc<SessionStore>,
    pub grants: Arc<GrantStore>,
    pub authority: Arc<AuthorityLog>,
    pub emit: Emit,
    pub log: Arc<dyn Log>,
    /// How many attachments can draw a card now.
    pub windows: Box<dyn Fn() -> usize + Send + Sync>,
}

struct Open {
    ask: Ask,
    origin: Origin,
    timer: Option<JoinHandle<()>>,
    /// Closes the ask when its signal is cancelled.
    watcher: Option<JoinHandle<()>>,
    /// Writes the card's sentence while the ask stays open.
    describer: Option<JoinHandle<()>>,
    signal: CancellationToken,
    resolve: oneshot::Sender<Resolution>,
}

impl Open {
    fn disarm(&self) {
        for task in [&self.timer, &self.watcher, &self.describer]
            .into_iter()
            .flatten()
        {
            task.abort();
        }
    }
}

pub struct Asks {
    options: AsksOptions,
    /// The open asks, oldest first.
    open: Mutex<IndexMap<String, Open>>,
}

fn iso(millis: i64) -> String {
    DateTime::from_timestamp_millis(millis)
        .unwrap_or_default()
        .to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn now_millis() -> i64 {
    Utc::now().timestamp_millis()
}

/// A resolution that only closes: no answer, no grant.
fn closing(ask: &str, outcome: AskOutcome) -> Resolution {
    Resolution {
        ask: ask.to_string(),
        allow: false,
        outcome,
        option: None,
        grant: None,
        answered_by: None,
        path: None,
        text: None,
        content: None,
    }
}

fn is_kind(ask: &Ask, kind: CoreAskKind) -> bool {
    ask.kind == AskKind::Core(kind)
}

impl Asks {
    pub fn new(options: AsksOptions) -> Arc<Asks> {
        Arc::new(Asks {
            options,
            open: Mutex::new(IndexMap::new()),
        })
    }

    fn held(&self) -> MutexGuard<'_, IndexMap<String, Open>> {
        self.open.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn emit(&self, event: PlatformEvent) {
        (self.options.emit)(event);
    }

    pub fn list(&self) -> Vec<Ask> {
        self.held().values().map(|open| open.ask.clone()).collect()
    }

    /// Opens a durable ask in a conversation and parks the caller on its
    /// answer.
    pub async fn ask(self: &Arc<Self>, input: OpenAsk) -> Resolution {
        self.opened(input, None).await
    }

    /// `ask` with a sentence that follows: the card opens at once, and
    /// windows learn of the sentence when it comes.
    pub async fn ask_described(self: &Arc<Self>, input: OpenAsk, describe: Describe) -> Resolution {
        self.opened(input, Some(describe)).await
    }

    async fn opened(self: &Arc<Self>, input: OpenAsk, describe: Option<Describe>) -> Resolution {
        let now = now_millis();
        let parked = (self.options.windows)() == 0;
        let question = input.kind == AskKind::Core(CoreAskKind::Question);
        let ask = Ask {
            id: Uuid::new_v4().to_string(),
            kind: input.kind,
            principal: input.principal,
            chain: input.chain,
            session: Some(input.session.clone()),
            authority_session: Some(input.authority_session),
            turn: Some(input.turn),
            call_id: Some(input.call_id),
            facts: input.facts,
            options: input.options,
            opened_at: iso(now),
            deadline: (!parked && !question)
                .then(|| iso(input.deadline.unwrap_or(now + ASK_DEADLINE_MS))),
        };
        let opened = self.options.store.append(
            &input.session,
            EntryBody::AskOpened {
                ask: Box::new(ask.clone()),
            },
            AppendOptions {
                by: PrincipalRef::Core,
                origin: input.origin,
                fsync: true,
            },
        );
        match opened {
            Ok(entry) => self.emit(PlatformEvent::Entry {
                entry: Box::new(entry),
            }),
            Err(e) => {
                self.options.log.write(
                    "ask",
                    LogLevel::Error,
                    &format!("{}: a card was not opened: {e}", input.session),
                );
                return closing(&ask.id, AskOutcome::Closed);
            }
        }
        self.emit(PlatformEvent::SessionChanged {
            session: input.session.clone(),
        });
        if parked {
            // With no window attached the card waits; the notice reaches the
            // next window that attaches and names the conversation.
            let title = self
                .options
                .store
                .summary(&input.session)
                .ok()
                .flatten()
                .map_or_else(|| "a conversation".to_string(), |s| s.title);
            let body = if question {
                format!(
                    "{title} asks: {}",
                    ask.facts.question.as_deref().unwrap_or("")
                )
            } else if is_kind(&ask, CoreAskKind::Elicitation) {
                format!(
                    "{title} asks you to fill a form: {}",
                    ask.facts.text.as_deref().unwrap_or("")
                )
            } else {
                format!("{title} needs a permission before it can go on.")
            };
            self.emit(PlatformEvent::Notify {
                app: match &ask.principal {
                    PrincipalRef::App { id } => id.clone(),
                    _ => String::new(),
                },
                title: if question {
                    "A question for you".into()
                } else {
                    "Waiting for your answer".into()
                },
                body,
                session: Some(input.session),
                notice: None,
                open: None,
                buttons: None,
            });
        }
        self.wait(ask, input.origin, input.signal, describe).await
    }

    /// Opens a card outside every conversation and waits for its answer;
    /// the card's signal closes it too.
    pub async fn ask_outside(self: &Arc<Self>, input: OutsideCard) -> Resolution {
        let now = now_millis();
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
            deadline: Some(iso(input.deadline.unwrap_or(now + ASK_DEADLINE_MS))),
        };
        self.wait(ask, Origin::User, input.signal, None).await
    }

    /// Registers an ask the log holds open after a restart and parks the
    /// caller on it; a deadline already past expires it at once.
    pub async fn restore(
        self: &Arc<Self>,
        ask: Ask,
        origin: Origin,
        signal: CancellationToken,
    ) -> Resolution {
        self.wait(ask, origin, signal, None).await
    }

    async fn wait(
        self: &Arc<Self>,
        ask: Ask,
        origin: Origin,
        signal: CancellationToken,
        describe: Option<Describe>,
    ) -> Resolution {
        let id = ask.id.clone();
        let outside = ask.session.is_none();
        let (resolve, answered) = oneshot::channel();
        self.held().insert(
            id.clone(),
            Open {
                ask,
                origin,
                timer: None,
                watcher: None,
                describer: None,
                signal,
                resolve,
            },
        );
        // Windows learn of a card outside every conversation once it is
        // listed.
        if outside {
            self.emit(PlatformEvent::AskChanged);
        }
        self.arm(&id);
        if let Some(describe) = describe {
            self.describe(&id, describe);
        }
        answered
            .await
            .unwrap_or_else(|_| closing(&id, AskOutcome::Closed))
    }

    /// Writes an open card's sentence once it comes, unless the card closes
    /// first.
    fn describe(self: &Arc<Self>, id: &str, describe: Describe) {
        let asks = self.clone();
        let key = id.to_string();
        let task = tokio::spawn(async move {
            let Some(plain) = describe.await else {
                return;
            };
            if let Some(open) = asks.held().get_mut(&key) {
                open.ask.facts.plain = Some(plain);
            } else {
                return;
            }
            asks.emit(PlatformEvent::AskChanged);
        });
        match self.held().get_mut(id) {
            Some(open) => open.describer = Some(task),
            None => task.abort(),
        }
    }

    /// Starts what closes an open ask: the timer of its deadline, when it
    /// has one, and the watch on its signal. Either may close it at once.
    fn arm(self: &Arc<Self>, id: &str) {
        let Some((deadline, signal)) = self
            .held()
            .get(id)
            .map(|held| (held.ask.deadline.clone(), held.signal.clone()))
        else {
            return;
        };
        let timer = deadline.map(|deadline| {
            let left = DateTime::parse_from_rfc3339(&deadline)
                .map_or(0, |d| d.timestamp_millis() - now_millis());
            let asks = Arc::clone(self);
            let id = id.to_string();
            tokio::spawn(async move {
                tokio::time::sleep(Duration::from_millis(left.max(0) as u64)).await;
                asks.close(&id, AskOutcome::Expired);
            })
        });
        let watcher = {
            let asks = Arc::clone(self);
            let id = id.to_string();
            tokio::spawn(async move {
                signal.cancelled().await;
                asks.close(&id, AskOutcome::Closed);
            })
        };
        let mut open = self.held();
        match open.get_mut(id) {
            Some(held) => {
                held.timer = timer;
                held.watcher = Some(watcher);
            }
            None => {
                if let Some(timer) = timer {
                    timer.abort();
                }
                watcher.abort();
            }
        }
    }

    /// Records a grant the person gave, logs it, tells the windows, and
    /// closes the asks it now covers; answers whether it was new.
    pub fn mint(&self, grant: Grant, by: PrincipalRef) -> Result<bool, authority::Error> {
        if !self.options.grants.add(grant.clone())? {
            return Ok(false);
        }
        self.options
            .authority
            .append(
                by,
                AuthorityAct::GrantAdded {
                    grant: grant.clone(),
                },
            )
            .map_err(|e| authority::Error::Failed(e.to_string()))?;
        self.emit(PlatformEvent::GrantChanged);
        self.cover_by(&grant);
        Ok(true)
    }

    /// Ends a grant the person gave and logs it; answers whether one was
    /// held.
    pub fn revoke(&self, key: &GrantKey, by: PrincipalRef) -> Result<bool, authority::Error> {
        let Some(ended) = self.options.grants.revoke(key)? else {
            return Ok(false);
        };
        self.options
            .authority
            .append(by, AuthorityAct::GrantRevoked { grant: ended })
            .map_err(|e| authority::Error::Failed(e.to_string()))?;
        self.emit(PlatformEvent::GrantChanged);
        Ok(true)
    }

    /// Mints a grant in place of the one of the same principal, right,
    /// subject and session, which it ends first where it differs, as a
    /// host's grant with another certificate does.
    pub fn renew(&self, grant: Grant, by: PrincipalRef) -> Result<bool, authority::Error> {
        let key = GrantKey {
            principal: &grant.principal,
            right: grant.right,
            subject: &grant.subject,
            session: grant.session.as_deref(),
        };
        if let Some(ended) = self.options.grants.revoke(&key)? {
            self.options
                .authority
                .append(by.clone(), AuthorityAct::GrantRevoked { grant: ended })
                .map_err(|e| authority::Error::Failed(e.to_string()))?;
        }
        self.mint(grant, by)
    }

    /// The path a pick answer names, checked: an absolute path to a folder
    /// or a file, as the option asks, that a file grant may cover. A path
    /// that fails is refused in words and the ask stays open.
    fn picked(&self, pick: PathShape, path: Option<&str>) -> Result<String, Refusal> {
        let what = match pick {
            PathShape::Folder => "a folder",
            PathShape::File => "a file",
        };
        let absolute = path.filter(|p| {
            let p = Path::new(p);
            p.is_absolute() || p.has_root()
        });
        let Some(path) = absolute else {
            return Err(Refusal::new(
                ErrorCode::Invalid,
                format!(
                    "This answer picks {what}: it carries the absolute path the person picked."
                ),
            ));
        };
        let target = resolve(Path::new(path));
        let shown = target.display().to_string();
        let Ok(info) = std::fs::metadata(&target) else {
            return Err(Refusal::new(
                ErrorCode::Invalid,
                format!("{shown} does not exist"),
            ));
        };
        let fits = match pick {
            PathShape::Folder => info.is_dir(),
            PathShape::File => info.is_file(),
        };
        if !fits {
            return Err(Refusal::new(
                ErrorCode::Invalid,
                format!("{shown} is not {what}"),
            ));
        }
        if let Some(refusal) = self.options.grants.file_refusal(&shown) {
            return Err(Refusal::new(ErrorCode::Refused, refusal));
        }
        Ok(shown)
    }

    /// A surface's answer; false when no such ask is open or the answer
    /// names none of its options. The grant the chosen option carries is
    /// recorded before the parked call resumes.
    pub fn answer(
        self: &Arc<Self>,
        id: &str,
        answer: AskAnswer,
        by: PrincipalRef,
    ) -> Result<bool, AnswerError> {
        let ask = match self.held().get(id) {
            Some(held) => held.ask.clone(),
            None => return Ok(false),
        };
        let question = is_kind(&ask, CoreAskKind::Question);
        let text = answer
            .text
            .as_deref()
            .filter(|_| question && answer.allow)
            .map(|t| js::trim(t).to_string())
            .filter(|t| !t.is_empty());
        let option = if answer.allow {
            ask.options
                .iter()
                .find(|o| answer.option.as_deref() == Some(o.id.as_str()))
                .cloned()
        } else {
            None
        };
        if answer.allow && option.is_none() && text.is_none() {
            return Ok(false);
        }
        let pick = option.as_ref().and_then(|o| o.pick);
        if answer.path.is_some() && pick.is_none() {
            return Err(AnswerError::Refused(Refusal::new(
                ErrorCode::Invalid,
                "a path answers a pick option only",
            )));
        }
        let form = ask.facts.schema.is_some();
        if answer.content.is_some() && !(form && answer.allow) {
            return Err(AnswerError::Refused(Refusal::new(
                ErrorCode::Invalid,
                "content answers a form only, when the person sends it",
            )));
        }
        let content = (form && answer.allow).then(|| answer.content.unwrap_or_default());
        if let (Some(content), Some(schema)) = (&content, &ask.facts.schema) {
            let value = Value::Object(content.clone());
            if let Some(wrong) = schema_problem(schema, &value, "the form") {
                return Err(AnswerError::Refused(Refusal::new(
                    ErrorCode::Invalid,
                    wrong,
                )));
            }
        }
        let path = match pick {
            Some(pick) => Some(
                self.picked(pick, answer.path.as_deref())
                    .map_err(AnswerError::Refused)?,
            ),
            None => None,
        };
        // The entry leaves the map first, so a second answer arriving while
        // the grant is written finds nothing.
        let Some(held) = self.held().shift_remove(id) else {
            return Ok(false);
        };
        held.disarm();
        let grant = option
            .as_ref()
            .and_then(|o| o.grant.as_ref())
            .map(|g| Grant {
                principal: g.principal.clone(),
                right: g.right,
                subject: g.subject.clone(),
                label: option.as_ref().map(|o| o.label.clone()).unwrap_or_default(),
                created_at: iso(now_millis()),
                pin: g.pin.clone(),
                // A session grant belongs to the tree: a child's card grants the
                // root, so the siblings and the root itself are covered.
                session: (g.scope == GrantScope::Session)
                    .then(|| held.ask.authority_session.clone())
                    .flatten(),
            });
        let minted = match grant.clone() {
            Some(grant) => self.mint(grant, by.clone()).map(|_| ()),
            None => Ok(()),
        };
        let recorded = minted.map_err(|e| e.to_string()).and_then(|()| {
            if question {
                return Ok(());
            }
            let act = AuthorityAct::AskAnswered {
                ask: id.to_string(),
                kind: held.ask.kind.clone(),
                option: option
                    .as_ref()
                    .map_or_else(|| "no".to_string(), |o| o.id.clone()),
                allow: answer.allow,
            };
            self.options
                .authority
                .append(by.clone(), act)
                .map(|_| ())
                .map_err(|e| e.to_string())
        });
        if let Err(e) = recorded {
            // A grant or an answer record the store refuses leaves the ask
            // open for another answer, unless its call stopped meanwhile.
            self.held().insert(
                id.to_string(),
                Open {
                    timer: None,
                    watcher: None,
                    ..held
                },
            );
            self.emit(PlatformEvent::AskChanged);
            self.arm(id);
            return Err(AnswerError::Failed(e));
        }
        let resolution = Resolution {
            ask: id.to_string(),
            allow: answer.allow,
            outcome: AskOutcome::Answered,
            option: option.map(|o| o.id),
            grant,
            answered_by: Some(by),
            path,
            text,
            content,
        };
        self.finish(held, resolution).map_err(AnswerError::Failed)?;
        Ok(true)
    }

    /// Closes every open ask a grant now covers, with the grant as its
    /// answer, so the parked calls resume: an ask is covered when one of
    /// its options would grant a right the principal now holds for the
    /// ask's tree. A device card is a pick among devices, which a grant
    /// of one of them does not answer, so it is never covered.
    fn cover_by(&self, grant: &Grant) {
        let grants = &self.options.grants;
        let covered: Vec<String> = self
            .held()
            .values()
            .filter(|held| held.ask.kind != AskKind::Core(CoreAskKind::Device))
            .filter(|held| {
                held.ask.options.iter().any(|o| {
                    o.grant.as_ref().is_some_and(|g| {
                        grants.covers(
                            &g.principal,
                            g.right,
                            &g.subject,
                            held.ask.authority_session.as_deref(),
                        )
                    })
                })
            })
            .map(|held| held.ask.id.clone())
            .collect();
        for id in covered {
            let Some(held) = self.held().shift_remove(&id) else {
                continue;
            };
            held.disarm();
            let resolution = Resolution {
                allow: true,
                grant: Some(grant.clone()),
                ..closing(&id, AskOutcome::Covered)
            };
            self.recorded(held, resolution);
        }
    }

    /// Closes an ask on its cancel or its deadline.
    fn close(&self, id: &str, outcome: AskOutcome) {
        let Some(held) = self.held().shift_remove(id) else {
            return;
        };
        held.disarm();
        self.recorded(held, closing(id, outcome));
    }

    /// Finishes an ask whose caller resumes also when the close cannot be
    /// recorded; the local log keeps the failure.
    fn recorded(&self, held: Open, resolution: Resolution) {
        let session = held.ask.session.clone().unwrap_or_default();
        if let Err(e) = self.finish(held, resolution) {
            self.options.log.write(
                "ask",
                LogLevel::Error,
                &format!("{session}: the close of a card was not recorded: {e}"),
            );
        }
    }

    fn finish(&self, held: Open, resolution: Resolution) -> Result<(), String> {
        let Some(session) = held.ask.session.clone() else {
            self.emit(PlatformEvent::AskChanged);
            let _ = held.resolve.send(resolution);
            return Ok(());
        };
        let closed = self.options.store.append(
            &session,
            EntryBody::AskClosed {
                ask: held.ask.id.clone(),
                outcome: resolution.outcome,
                answered_by: resolution.answered_by.clone(),
                option: resolution.option.clone(),
                allow: Some(resolution.allow),
                grant: resolution.grant.clone(),
                text: resolution.text.clone(),
            },
            AppendOptions {
                by: resolution.answered_by.clone().unwrap_or(PrincipalRef::Core),
                origin: held.origin,
                fsync: true,
            },
        );
        let written = match closed {
            Ok(entry) => {
                self.emit(PlatformEvent::Entry {
                    entry: Box::new(entry),
                });
                Ok(())
            }
            Err(e) => Err(e.to_string()),
        };
        self.emit(PlatformEvent::SessionChanged { session });
        let _ = held.resolve.send(resolution);
        written
    }
}
