//! Session titles. After a turn finishes, a session that no title entry
//! has named and that is not a helper gets a title of two or three words
//! from the utility role, read from its first exchange; a fork is named
//! from the first exchange after the fork point. It runs detached from the
//! turn and checks for a title again before it appends, so a name the
//! person gave in the meantime wins. A failed attempt writes nothing, and
//! the next turn tries again.

use std::collections::HashSet;
use std::sync::Mutex;
use std::time::Duration;

use ports::contract::app::{Reasoning, Sampling};
use ports::contract::events::PlatformEvent;
use ports::contract::harness::{
    ChatContent, ChatMessage, ChatRole, CompletionFormat, CompletionRequest,
};
use ports::contract::principal::{Origin, PrincipalRef};
use ports::contract::schema::JsNumber;
use ports::contract::session::{AgentPart, Entry, EntryBody, UserPart};
use ports::sessions::AppendOptions;
use ports::{CancellationToken, LogLevel};
use serde_json::{Value, json};
use toolkit::js;

use crate::Harness;

const TITLE_CHARS: usize = 32;
const TITLE_DEADLINE: Duration = Duration::from_secs(20);

const INSTRUCTIONS: &str = "You name conversations for a sidebar. Answer with a title of two or three words, never more, at most 32 characters, in the language of the message, that says what the conversation is about. Examples: \"Greeting\", \"Blue sky physics\", \"Python list sorting\", \"Trip to Lisbon\".";

/// The sessions a title is being made for, so two turns ask once.
#[derive(Default)]
pub struct Titles {
    naming: Mutex<HashSet<String>>,
}

impl Titles {
    fn held(&self) -> std::sync::MutexGuard<'_, HashSet<String>> {
        self.naming.lock().unwrap_or_else(|e| e.into_inner())
    }
}

fn user_text(parts: &[UserPart]) -> String {
    let words: Vec<&str> = parts
        .iter()
        .map(|p| match p {
            UserPart::Text { text } => text.as_str(),
            _ => "",
        })
        .collect();
    js::trim(&words.join(" ")).to_string()
}

fn reply_words(parts: &[AgentPart]) -> String {
    let words: Vec<&str> = parts
        .iter()
        .map(|p| match p {
            AgentPart::Text { text, .. } => text.as_str(),
            AgentPart::Reasoning { .. } => "",
        })
        .collect();
    js::trim(&words.join(" ")).to_string()
}

fn is_quote(c: char) -> bool {
    matches!(c, '"' | '\'' | '“' | '”' | '‘' | '’')
}

/// A title without quotes, labels, markup or end punctuation, cut at a
/// word to its length.
fn clean(raw: &str) -> String {
    let mut text = raw.to_string();
    for label in ["title", "name"] {
        if text
            .get(..label.len())
            .is_some_and(|head| head.eq_ignore_ascii_case(label))
        {
            let after = js::trim_start(&text[label.len()..]);
            if let Some(value) = after.strip_prefix(':') {
                text = js::trim_start(value).to_string();
            }
            break;
        }
    }
    let text: String = text
        .chars()
        .filter(|c| !matches!(c, '*' | '`' | '#'))
        .collect();
    let text = text.trim_start_matches(is_quote).trim_end_matches(is_quote);
    let text = text.trim_end_matches(['.', '。', '!', '?', ':', ';', ',']);
    let flat = crate::skills::flat(text);
    if js::length(&flat) <= TITLE_CHARS {
        return flat;
    }
    let clipped = js::slice(&flat, 0, TITLE_CHARS);
    let cut = match clipped.rfind(' ') {
        Some(space) if space > 0 => clipped[..space].to_string(),
        _ => clipped,
    };
    js::trim(&cut).to_string()
}

/// The path from the root to an entry of a log, following tree parents.
fn path_to(entries: &[Entry], leaf: &str) -> Vec<Entry> {
    let mut path = Vec::new();
    let mut cursor = Some(leaf.to_string());
    while let Some(id) = cursor {
        let Some(entry) = entries.iter().find(|e| e.id == id) else {
            break;
        };
        let Some(parent) = entry.tree_parent() else {
            break;
        };
        cursor = parent.map(String::from);
        path.push(entry.clone());
    }
    path.reverse();
    path
}

impl Harness {
    /// Names the session when it has no title yet; never fails.
    pub(crate) async fn name_session(&self, session: &str) {
        if !self.titles.held().insert(session.to_string()) {
            return;
        }
        if let Err(e) = self.name(session).await {
            self.log(
                "titles",
                LogLevel::Info,
                &format!("{}: no title: {e}", js::slice(session, 0, 8)),
            );
        }
        self.titles.held().remove(session);
    }

    async fn name(&self, session: &str) -> Result<(), String> {
        let sessions = &self.ports.sessions;
        let Some(state) = sessions.open(session)? else {
            return Ok(());
        };
        if state.titled || state.created.spawned_by.is_some() {
            return Ok(());
        }
        let Some(exchange) = self.exchange_of(session)? else {
            return Ok(());
        };
        let agent = self
            .ports
            .agents
            .agent_of(&state.created.app, &state.created.agent)?;
        let chat =
            self.ports
                .models
                .resolve(&state.created.app, &agent.agent, state.model.as_deref());
        let card = self.ports.models.utility(chat).map_err(|no| no.reason)?;
        let schema = json!({
            "type": "object",
            "properties": { "title": { "type": "string", "maxLength": TITLE_CHARS } },
            "required": ["title"],
            "additionalProperties": false,
        });
        let request = CompletionRequest {
            messages: vec![
                ChatMessage {
                    role: ChatRole::System,
                    content: ChatContent::Text(INSTRUCTIONS.into()),
                    tool_calls: None,
                    tool_call_id: None,
                    reasoning: None,
                },
                ChatMessage {
                    role: ChatRole::User,
                    content: ChatContent::Text(exchange),
                    tool_calls: None,
                    tool_call_id: None,
                    reasoning: None,
                },
            ],
            tools: None,
            format: Some(CompletionFormat {
                name: Some("title".into()),
                schema: schema.as_object().cloned().unwrap_or_default(),
            }),
            sampling: Some(Sampling {
                temperature: Some(JsNumber(0.3)),
                top_p: None,
                max_tokens: Some(64),
            }),
            reasoning: Some(Reasoning::None),
            repeatable: None,
            context: None,
            model: None,
            options: None,
        };
        let signal = CancellationToken::new();
        let deadline = signal.clone();
        let timer = tokio::spawn(async move {
            tokio::time::sleep(TITLE_DEADLINE).await;
            deadline.cancel();
        });
        let completed = self.complete_text(&card, &request, &signal).await;
        timer.abort();
        let raw = completed.map_err(|e| e.message)?.text;
        let answer: Value = serde_json::from_str(js::trim(&raw)).map_err(|e| e.to_string())?;
        let title = answer
            .get("title")
            .and_then(Value::as_str)
            .map(clean)
            .unwrap_or_default();
        if title.is_empty() {
            return Err(format!(
                "the answer named no title: {}",
                js::slice(&raw, 0, 200)
            ));
        }
        if sessions.open(session)?.is_none_or(|s| s.titled) {
            return Ok(());
        }
        let entry = sessions.append(
            session,
            EntryBody::SessionTitle { title },
            AppendOptions {
                by: PrincipalRef::Core,
                origin: Origin::User,
                fsync: false,
            },
        )?;
        self.ports.outlet.emit(PlatformEvent::Entry {
            entry: Box::new(entry),
        });
        self.ports.outlet.emit(PlatformEvent::SessionChanged {
            session: session.to_string(),
        });
        Ok(())
    }

    /// The first message and the first reply with text on the leaf path,
    /// after the fork point for a fork; none until both exist.
    fn exchange_of(&self, session: &str) -> Result<Option<String>, String> {
        let sessions = &self.ports.sessions;
        let Some(state) = sessions.open(session)? else {
            return Ok(None);
        };
        let mut path = sessions.leaf_path(session)?;
        if let Some(from) = &state.created.forked_from
            && let Some(source) = sessions.open(&from.session)?
        {
            let before = path_to(&source.entries, &from.leaf).len();
            path = path.split_off(before.min(path.len()));
        }
        let message = path.iter().find_map(|e| match &e.body {
            EntryBody::UserMessage { parts, .. } => Some(parts),
            _ => None,
        });
        let reply = path.iter().find_map(|e| match &e.body {
            EntryBody::AgentMessage { parts, .. }
                if parts.iter().any(
                    |p| matches!(p, AgentPart::Text { text, .. } if !js::trim(text).is_empty()),
                ) =>
            {
                Some(parts)
            }
            _ => None,
        });
        let (Some(message), Some(reply)) = (message, reply) else {
            return Ok(None);
        };
        Ok(Some(format!(
            "Message: {}\n\nReply: {}",
            js::slice(&user_text(message), 0, 600),
            js::slice(&reply_words(reply), 0, 300)
        )))
    }
}
