//! The `Tool` trait and the registry the loop dispatches through.
//!
//! Descriptions here are prompt engineering, not documentation: two or three
//! sentences in a fixed shape — what it does and returns · when to prefer it
//! over the obvious alternative · a capability tag — and they are the
//! highest-churn strings in the codebase. Expect to rewrite them while tuning.

mod ask;
mod fetch;
mod fs;
mod memory;
mod search;
mod shell;
mod skill;
mod todo;

use std::path::PathBuf;
use std::sync::Mutex;

use futures_util::future::BoxFuture;
use serde_json::{json, Value};

use crate::protocol::AskKind;

use super::policy::{Policy, Tier};
use super::skills::SkillSet;

/// Everything a tool needs beyond its arguments. The policy sits behind a
/// lock — not for parallelism (tools run one at a time) but because a
/// `request_directory` grant must be visible to the very next call in the
/// same turn.
pub struct ToolContext {
    pub policy: Mutex<Policy>,
    /// Where a mid-turn grant is persisted.
    pub policy_path: PathBuf,
    /// The file `remember` appends to. A path rather than an argument to the
    /// tool: that is what makes the denylist exception one file wide.
    pub memory_path: PathBuf,
    /// The turn's skills, scanned once at turn start like the tool list.
    pub skills: SkillSet,
}

impl ToolContext {
    /// A point-in-time copy for one tool call.
    pub fn policy(&self) -> Policy {
        self.policy.lock().expect("policy mutex is never held across a panic").clone()
    }
}

/// A question for the user, produced by a tool whose whole execution *is* the
/// asking (`clarify`, `request_directory`) — the loop performs the round trip
/// and turns the answer into the tool's result, so there is exactly one ask
/// implementation.
pub struct AskSpec {
    pub kind: AskKind,
    pub title: String,
    pub detail: Option<String>,
    /// Newline-separated options, clarify only.
    pub choices: Option<String>,
}

pub trait Tool: Send + Sync {
    // `&str` rather than `&'static str` so a tool discovered at runtime — an
    // MCP server's — can borrow its name from itself and still fit the trait.
    fn name(&self) -> &str;
    fn description(&self) -> &str;
    /// JSON Schema for the arguments object. Flat string/integer parameters
    /// only — small models are unreliable at nested JSON. Never name an
    /// argument `items`, `keys`, `values` or `get`: chat templates are
    /// Jinja-ish and those shadow the template engine's own map methods,
    /// failing the request every time the call is replayed in history.
    fn parameters(&self) -> Value;
    /// `None` for tools that touch nothing (`todo`) — always allowed.
    fn tier(&self) -> Option<Tier>;
    /// One human line for the part stream, e.g. `Reading report.docx`.
    fn title(&self, args: &Value) -> String;
    /// Longer body for the part — the todo plan, a shell command, an edit's
    /// find/replace. Doubles as the approval card's body, so it must say what
    /// the user is actually approving.
    fn detail(&self, _args: &Value) -> Option<String> {
        None
    }

    /// What the *completed* part should carry, given the result. `None` keeps
    /// the arguments there, which is right for almost everything: a tool's
    /// output belongs to the model, not the transcript, and copying it into a
    /// part would persist every byte the tool returned.
    ///
    /// Web search is the exception, because its sources are the part of the
    /// answer a reader most wants — so it distils them here rather than
    /// shipping the whole response.
    fn result_detail(&self, _result: &str) -> Option<String> {
        None
    }
    /// `Some` marks a tool whose execution is a question for the user; the
    /// loop asks and never calls [`run`].
    fn ask_spec(&self, _args: &Value) -> Option<AskSpec> {
        None
    }
    /// `Ok` is a completed result, `Err` a failure — but both go back to the
    /// model verbatim, so a refusal must explain itself and suggest the next
    /// move.
    fn run<'a>(
        &'a self,
        ctx: &'a ToolContext,
        args: &'a Value,
    ) -> BoxFuture<'a, Result<String, String>>;
}

pub struct Registry {
    tools: Vec<Box<dyn Tool>>,
}

impl Registry {
    pub fn new() -> Self {
        Self {
            tools: vec![
                Box::new(fs::ReadFile),
                Box::new(fs::ListFiles),
                Box::new(search::SearchFiles),
                Box::new(todo::Todo),
                Box::new(fs::WriteFile),
                Box::new(fs::EditFile),
                Box::new(shell::Shell),
                Box::new(fetch::FetchUrl),
                Box::new(ask::Clarify),
                Box::new(ask::RequestDirectory),
                Box::new(skill::LoadSkill),
                Box::new(memory::Remember),
            ],
        }
    }

    /// The natives plus a turn's admitted MCP tools, natives first — their
    /// definitions lead the prompt's tool block and are never dropped.
    pub fn with_extra(extra: Vec<Box<dyn Tool>>) -> Self {
        let mut registry = Self::new();
        registry.tools.extend(extra);
        registry
    }

    pub fn find(&self, name: &str) -> Option<&dyn Tool> {
        self.tools.iter().find(|tool| tool.name() == name).map(Box::as_ref)
    }

    pub fn names(&self) -> Vec<&str> {
        self.tools.iter().map(|tool| tool.name()).collect()
    }

    /// The OpenAI-format `tools` array. Computed once per turn and held for
    /// the turn's duration — recomputing per iteration would let the block
    /// change mid-turn, which kills the prompt cache at the front.
    pub fn definitions(&self) -> Value {
        Value::Array(
            self.tools
                .iter()
                .map(|tool| {
                    json!({
                        "type": "function",
                        "function": {
                            "name": tool.name(),
                            "description": tool.description(),
                            "parameters": tool.parameters(),
                        },
                    })
                })
                .collect(),
        )
    }
}

impl Default for Registry {
    fn default() -> Self {
        Self::new()
    }
}

/// Cut `text` at a char boundary so it fits `max` bytes, appending `note`.
/// The note matters as much as the cut: a silent truncation is how a model
/// confidently summarises the first third of a document.
pub fn clamp(text: &str, max: usize, note: &str) -> String {
    if text.len() <= max {
        return text.to_owned();
    }
    let mut end = max;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}{note}", &text[..end])
}

/// One minified line must not blow the window on its own.
pub fn clamp_line(line: &str, max: usize) -> String {
    clamp(line, max, " … [line truncated]")
}

/// A required string argument, or a message the model can act on.
fn str_arg<'v>(args: &'v Value, name: &str) -> Result<&'v str, String> {
    args.get(name)
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| format!("the required argument `{name}` is missing or empty"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamp_never_splits_a_multibyte_character() {
        // "héllo" — the é is two bytes and the cut lands inside it.
        let cut = clamp("héllo", 2, "[cut]");
        assert_eq!(cut, "h[cut]");
        assert!(cut.is_char_boundary(1));
    }

    #[test]
    fn clamp_leaves_short_text_alone() {
        assert_eq!(clamp("short", 100, "[cut]"), "short");
    }

    #[test]
    fn no_argument_shadows_a_jinja_map_method() {
        // `items`, `keys`, `values` and `get` as top-level argument names
        // shadow the template engine's map methods — a hard request failure
        // every time the call is replayed in history.
        let registry = Registry::new();
        for tool in &registry.tools {
            let params = tool.parameters();
            let properties = params["properties"].as_object().expect("schema has properties");
            for banned in ["items", "keys", "values", "get"] {
                assert!(
                    !properties.contains_key(banned),
                    "{} has an argument named `{banned}`",
                    tool.name()
                );
            }
        }
    }

    #[test]
    fn definitions_take_the_openai_shape() {
        let defs = Registry::new().definitions();
        let first = &defs.as_array().expect("array")[0];
        assert_eq!(first["type"], "function");
        assert!(first["function"]["name"].is_string());
        assert_eq!(first["function"]["parameters"]["type"], "object");
    }
}
