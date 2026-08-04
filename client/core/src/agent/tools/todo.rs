//! `todo` — the agent's visible scratchpad. Cheap and disproportionately
//! effective on weaker models: a visible plan is what stops an 8B model losing
//! the thread on step three. The whole list is rewritten each time — a weak
//! model can rewrite a list; it cannot reliably diff one.

use futures_util::future::BoxFuture;
use serde_json::{json, Value};

use super::super::policy::Tier;
use super::{str_arg, Tool, ToolContext};

pub struct Todo;

impl Tool for Todo {
    fn name(&self) -> &'static str {
        "todo"
    }

    fn description(&self) -> &'static str {
        "Replace your working plan with a new markdown checklist; the user watches progress \
         through it. Call it at the start of any multi-step task and again whenever an item's \
         state changes, rewriting the whole list each time with exactly one item in progress."
    }

    fn parameters(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "plan": {
                    "type": "string",
                    "description": "the full checklist as markdown: - [ ] pending, - [x] done",
                },
            },
            "required": ["plan"],
        })
    }

    fn tier(&self) -> Option<Tier> {
        None
    }

    fn title(&self, _args: &Value) -> String {
        "Updating the plan".to_owned()
    }

    fn detail(&self, args: &Value) -> Option<String> {
        args.get("plan").and_then(Value::as_str).map(str::to_owned)
    }

    fn run<'a>(
        &'a self,
        _ctx: &'a ToolContext,
        args: &'a Value,
    ) -> BoxFuture<'a, Result<String, String>> {
        Box::pin(async move {
            str_arg(args, "plan")?;
            Ok("Plan updated — keep it current as you work.".to_owned())
        })
    }
}
