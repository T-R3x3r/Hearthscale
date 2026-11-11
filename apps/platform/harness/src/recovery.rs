//! Boot recovery: the index says which sessions have an open turn, and
//! only those logs are read before turns are admitted. A dispatched call
//! without a result settles `unknown`, its turn's cards close, its
//! unstarted calls settle `skipped`, and the turn ends `interrupted`; a
//! turn whose every dispatched call has a result resumes at its batch,
//! with a saved result projected and never run again. A call that waits
//! on the agent's question has changed nothing, so it counts as not run
//! yet: its turn resumes and the question comes back under its id. A turn
//! cut mid-stream ends `interrupted` with the text its last streamed part
//! kept. A call made inside another call is never resumed, because the
//! body that made it is gone: a dispatched one settles `unknown` and a
//! prepared one `skipped`, beside the tree.

use std::collections::HashSet;
use std::sync::Arc;

use ports::LogLevel;
use ports::contract::principal::{Origin, PrincipalRef};
use ports::contract::session::{
    AgentPart, AgentStop, AskKind, AskOutcome, Content, CoreAskKind, EntryBody, StopReason,
    ToolOutcome,
};
use ports::sessions::AppendOptions;

use crate::Harness;
use crate::prompt::unwrapped;
use crate::turn::ActiveTurn;

/// A turn the harness continues once the platform serves, on the session
/// recovery claimed for it, so a message posted before is its steer.
pub struct Resumed {
    pub(crate) session: String,
    pub(crate) turn: String,
    pub(crate) origin: Origin,
    pub(crate) active: Arc<ActiveTurn>,
}

/// What recovery did with one open turn.
enum Recovered {
    /// The log holds no open turn there.
    Nothing,
    Interrupted,
    Resumed(Resumed),
}

fn text(words: &str) -> Vec<Content> {
    vec![Content::Text {
        text: words.to_string(),
    }]
}

impl Harness {
    /// Ends or resumes every turn the log holds open, and records lost every
    /// command the log shows running; answers the turns to resume.
    pub async fn recover(&self) -> Result<Vec<Resumed>, String> {
        let mut resumed = Vec::new();
        for session in self.ports.sessions.open_turns()? {
            match self.recover_turn(&session)? {
                Recovered::Resumed(turn) => resumed.push(turn),
                Recovered::Interrupted => self.log(
                    "recovery",
                    LogLevel::Info,
                    &format!("session {session}: the open turn ended interrupted"),
                ),
                Recovered::Nothing => {}
            }
        }
        self.recover_programs()?;
        self.recover_commands().await?;
        Ok(resumed)
    }

    /// Resumes the turns recovery found, once the platform serves, and
    /// starts the turns of the messages kept beside the logs.
    pub fn resume_all(&self, resumed: Vec<Resumed>) {
        for turn in resumed {
            self.log(
                "recovery",
                LogLevel::Info,
                &format!(
                    "session {}: turn {} resumes at its calls",
                    turn.session, turn.turn
                ),
            );
            self.resume(turn);
        }
        self.deliver_kept();
    }

    fn recover_turn(&self, session: &str) -> Result<Recovered, String> {
        let sessions = &self.ports.sessions;
        let Some(state) = sessions.open(session)? else {
            return Ok(Recovered::Nothing);
        };
        let Some(turn) = state.open_turn.clone() else {
            return Ok(Recovered::Nothing);
        };
        let Some(started) = state
            .entries
            .iter()
            .find(|e| matches!(&e.body, EntryBody::TurnStarted { turn: t, .. } if *t == turn))
        else {
            return Ok(Recovered::Nothing);
        };
        let origin = started.origin;
        let (model, provider, block) = match &started.body {
            EntryBody::TurnStarted {
                model,
                provider,
                block,
                ..
            } => (model.clone(), provider.clone(), block.clone()),
            _ => (String::new(), String::new(), None),
        };
        let append = |body: EntryBody, fsync: bool| {
            sessions
                .append(
                    session,
                    body,
                    AppendOptions {
                        by: PrincipalRef::Core,
                        origin,
                        fsync,
                    },
                )
                .map(|_| ())
        };
        let leaf = || sessions.leaf(session);

        let mut prepared: Vec<String> = Vec::new();
        let mut nested: Vec<(String, String)> = Vec::new();
        let mut dispatched: HashSet<String> = HashSet::new();
        let mut results: HashSet<String> = HashSet::new();
        let mut open_asks: Vec<(String, Option<String>)> = Vec::new();
        let mut questions: HashSet<String> = HashSet::new();
        for entry in &state.entries {
            match &entry.body {
                EntryBody::CallPrepared {
                    call_id,
                    turn: t,
                    under,
                    ..
                } if *t == turn => match under {
                    None => prepared.push(call_id.clone()),
                    Some(under) => nested.push((call_id.clone(), under.clone())),
                },
                EntryBody::CallDispatched {
                    call_id, turn: t, ..
                } if *t == turn => {
                    dispatched.insert(call_id.clone());
                }
                EntryBody::ToolResult {
                    call_id, turn: t, ..
                } if *t == turn => {
                    results.insert(call_id.clone());
                }
                EntryBody::AskOpened { ask } if ask.turn.as_deref() == Some(turn.as_str()) => {
                    open_asks.retain(|(id, _)| *id != ask.id);
                    open_asks.push((ask.id.clone(), ask.call_id.clone()));
                    if ask.kind == AskKind::Core(CoreAskKind::Question) {
                        questions.insert(ask.id.clone());
                    }
                }
                EntryBody::AskClosed { ask, .. } => open_asks.retain(|(id, _)| id != ask),
                _ => {}
            }
        }
        let closed = |ask: &str| EntryBody::AskClosed {
            ask: ask.to_string(),
            outcome: AskOutcome::Closed,
            answered_by: None,
            option: None,
            allow: Some(false),
            grant: None,
            text: None,
        };
        for (call_id, under) in &nested {
            if results.contains(call_id) {
                continue;
            }
            let ran = dispatched.contains(call_id);
            append(
                EntryBody::ToolResult {
                    parent: None,
                    turn: turn.clone(),
                    call_id: call_id.clone(),
                    under: Some(under.clone()),
                    content: text(if ran {
                        "Interrupted; outcome unknown"
                    } else {
                        "skipped: interrupted"
                    }),
                    structured: None,
                    meta: None,
                    is_error: true,
                    outcome: if ran {
                        ToolOutcome::Unknown
                    } else {
                        ToolOutcome::Skipped
                    },
                    view: None,
                    wrote: None,
                    read: None,
                    usage: None,
                },
                true,
            )?;
            let mut held = Vec::new();
            for (ask, call) in &open_asks {
                if call.as_deref() == Some(call_id) {
                    append(closed(ask), true)?;
                } else {
                    held.push((ask.clone(), call.clone()));
                }
            }
            open_asks = held;
        }
        let waiting: HashSet<String> = open_asks
            .iter()
            .filter(|(ask, call)| call.is_some() && questions.contains(ask))
            .filter_map(|(_, call)| call.clone())
            .collect();
        let nested_ids: HashSet<&String> = nested.iter().map(|(c, _)| c).collect();
        let mut lost: Vec<String> = dispatched
            .iter()
            .filter(|id| {
                !results.contains(*id) && !nested_ids.contains(id) && !waiting.contains(*id)
            })
            .cloned()
            .collect();
        lost.sort_by_key(|id| {
            state.entries.iter().position(
                |e| matches!(&e.body, EntryBody::CallDispatched { call_id, .. } if call_id == id),
            )
        });
        let unstarted: Vec<&String> = prepared
            .iter()
            .filter(|id| {
                (!dispatched.contains(*id) || waiting.contains(*id)) && !results.contains(*id)
            })
            .collect();

        if !lost.is_empty() {
            let result = |call_id: &str, words: &str, outcome: ToolOutcome| -> Result<(), String> {
                append(
                    EntryBody::ToolResult {
                        parent: Some(leaf()?),
                        turn: turn.clone(),
                        call_id: call_id.to_string(),
                        under: None,
                        content: text(words),
                        structured: None,
                        meta: None,
                        is_error: true,
                        outcome,
                        view: None,
                        wrote: None,
                        read: None,
                        usage: None,
                    },
                    true,
                )
            };
            for call_id in &lost {
                result(
                    call_id,
                    "Interrupted; outcome unknown",
                    ToolOutcome::Unknown,
                )?;
            }
            for call_id in &unstarted {
                result(call_id, "skipped: interrupted", ToolOutcome::Skipped)?;
            }
            for (ask, _) in &open_asks {
                append(closed(ask), true)?;
            }
            append(
                EntryBody::RepairInterrupted {
                    parent: leaf()?,
                    turn: turn.clone(),
                    calls: lost,
                },
                false,
            )?;
            append(
                EntryBody::TurnFinished {
                    turn,
                    stop_reason: StopReason::Interrupted,
                },
                true,
            )?;
            return Ok(Recovered::Interrupted);
        }

        if !prepared.is_empty() {
            let active = self
                .claim(session)
                .ok_or_else(|| format!("session {session}: a turn runs before recovery"))?;
            return Ok(Recovered::Resumed(Resumed {
                session: session.to_string(),
                turn,
                origin,
                active,
            }));
        }

        // The words of the reply the turn was writing, which the session
        // kept beside its log until the reply was in it.
        let kept = self
            .ports
            .sessions
            .reply(session)?
            .filter(|reply| reply.turn == turn)
            .map(|reply| reply.text)
            .unwrap_or_default();
        let kept = block
            .as_ref()
            .map_or(kept.as_str(), |block| unwrapped(&kept, &block.text))
            .to_string();
        append(
            EntryBody::AgentMessage {
                parent: leaf()?,
                turn: turn.clone(),
                parts: if kept.is_empty() {
                    Vec::new()
                } else {
                    vec![AgentPart::Text {
                        text: kept,
                        reasoning: None,
                    }]
                },
                tool_calls: None,
                usage: None,
                stop: AgentStop::Interrupted,
                model,
                provider,
                error: None,
                first_token_ms: None,
                retries: None,
                dropped: None,
            },
            false,
        )?;
        self.drop_reply(session);
        append(
            EntryBody::TurnFinished {
                turn,
                stop_reason: StopReason::Interrupted,
            },
            true,
        )?;
        Ok(Recovered::Interrupted)
    }
}
