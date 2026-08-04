//! The `Tool` trait and the registry the loop dispatches through.
//!
//! Descriptions here are prompt engineering, not documentation: two or three
//! sentences in a fixed shape — what it does and returns · when to prefer it
//! over the obvious alternative · a capability tag — and they are the
//! highest-churn strings in the codebase. Expect to rewrite them while tuning.

mod fs;
mod search;
mod todo;

use futures_util::future::BoxFuture;
use serde_json::{json, Value};

use super::policy::{Policy, Tier};

/// Everything a tool needs beyond its arguments: the policy snapshot taken at
/// the start of the turn.
pub struct ToolContext {
    pub policy: Policy,
}

pub trait Tool: Send + Sync {
    fn name(&self) -> &'static str;
    fn description(&self) -> &'static str;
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
    /// Longer body for the part, when there is one worth showing — the todo
    /// tool's whole plan is what the progress view renders from.
    fn detail(&self, _args: &Value) -> Option<String> {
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
            ],
        }
    }

    pub fn find(&self, name: &str) -> Option<&dyn Tool> {
        self.tools.iter().find(|tool| tool.name() == name).map(Box::as_ref)
    }

    pub fn names(&self) -> Vec<&'static str> {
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
