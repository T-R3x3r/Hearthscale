//! `remember` — the only writer of `agent/memory.md`.
//!
//! Deliberately stricter than the prior art, and the reasons belong next to
//! the code: a recorded note stops being data inside one tool result and
//! becomes a line in the system prompt of every future conversation. So the
//! tool is `write local` tier — under `auto` a card carries the exact sentence
//! before it becomes permanent — and it takes **no path argument**, so the
//! exception to the agent-directory denylist is one file wide with nothing to
//! traverse. `write_file` still cannot reach that directory at all.

use futures_util::future::BoxFuture;
use serde_json::{json, Value};

use super::super::memory;
use super::super::policy::Tier;
use super::{str_arg, Tool, ToolContext};

pub struct Remember;

impl Tool for Remember {
    fn name(&self) -> &str {
        "remember"
    }

    fn description(&self) -> &str {
        "Record one short fact or preference about the user or their work, so you still know it \
         in future conversations. Use it only when they tell you something durable — how they \
         like things done, what a project is, where something lives — never for the details of \
         the task in front of you."
    }

    fn parameters(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "note": {
                    "type": "string",
                    "description": "the fact, in one sentence, written so it makes sense on its \
                                    own months from now",
                },
            },
            "required": ["note"],
        })
    }

    fn tier(&self) -> Option<Tier> {
        Some(Tier::WriteLocal)
    }

    fn title(&self, _args: &Value) -> String {
        "Remembering this".to_owned()
    }

    /// The card's body is the note itself, verbatim. This is the safeguard:
    /// the human approving it must be reading the sentence that is about to
    /// become permanent, not a summary of it.
    fn detail(&self, args: &Value) -> Option<String> {
        args.get("note").and_then(Value::as_str).map(str::to_owned)
    }

    fn run<'a>(
        &'a self,
        ctx: &'a ToolContext,
        args: &'a Value,
    ) -> BoxFuture<'a, Result<String, String>> {
        Box::pin(async move {
            memory::append(&ctx.memory_path, str_arg(args, "note")?)?;
            // Memory is read at turn start, so this note is not in the prompt
            // yet. Saying so is not politeness: a model that cannot see its
            // own write calls remember again, and again.
            Ok("Recorded. It takes effect from the user's next message — you will not see it in \
                this turn, so do not record it again."
                .to_owned())
        })
    }
}
