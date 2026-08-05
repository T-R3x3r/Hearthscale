//! `skill` — load an installed skill's instructions.
//!
//! The body comes back as a **tool result**, landing in the conversation tail,
//! so activating a skill leaves the whole system prompt byte-identical and
//! costs nothing in re-prefill. Appending it to the prompt instead would
//! invalidate the cache on every activation — the same trap the MCP toolset
//! refuses, for the same reason.
//!
//! It exists rather than letting the model `read_file` a `SKILL.md` directly,
//! which the read carve-out would now permit: the index would then have to
//! carry absolute paths, which is noise in the prompt prefix on every request;
//! a small model handles `skill("processing-invoices")` far more reliably than
//! a path; and this is the natural place to strip the frontmatter, bound the
//! size and append the sibling listing.

use futures_util::future::BoxFuture;
use serde_json::{json, Value};

use super::super::policy::Tier;
use super::{str_arg, Tool, ToolContext};

pub struct LoadSkill;

impl Tool for LoadSkill {
    fn name(&self) -> &str {
        "skill"
    }

    fn description(&self) -> &str {
        "Load the full instructions for one of the skills listed in your system prompt. Call it \
         before starting a task the skill covers, and follow what it returns."
    }

    fn parameters(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "name": {
                    "type": "string",
                    "description": "the skill's name, exactly as listed",
                },
            },
            "required": ["name"],
        })
    }

    /// Reading a file the user installed themselves. Under `auto` that is
    /// allowed outright, which is the point: a skill that needs approving on
    /// every use would not get used.
    fn tier(&self) -> Option<Tier> {
        Some(Tier::ReadLocal)
    }

    fn title(&self, args: &Value) -> String {
        match args.get("name").and_then(Value::as_str) {
            Some(name) => format!("Loading the {name} skill"),
            None => "Loading a skill".to_owned(),
        }
    }

    fn run<'a>(
        &'a self,
        ctx: &'a ToolContext,
        args: &'a Value,
    ) -> BoxFuture<'a, Result<String, String>> {
        Box::pin(async move {
            let name = str_arg(args, "name")?;
            let skill = ctx.skills.find(name).ok_or_else(|| {
                let installed = ctx.skills.names();
                if installed.is_empty() {
                    "there are no skills installed on this machine. Do the task directly."
                        .to_owned()
                } else {
                    format!("there is no skill named `{name}`. Installed: {}", installed.join(", "))
                }
            })?;
            skill.body()
        })
    }
}
