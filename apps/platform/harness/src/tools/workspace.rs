//! The `workspace_open` tool: an app's surface opens beside the
//! conversation, in the window that shows it. It reaches that window alone,
//! touches no file and no network, and runs at every level.

use ports::async_trait;
use serde_json::json;

use crate::dispatch::ToolRun;
use crate::tools::{Answer, Args, Body, Outcome, Tool, definition, string_arg};

struct Open;

#[async_trait]
impl Body for Open {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let Some(from) = run
            .context
            .authority_session
            .as_ref()
            .or(run.context.session.as_ref())
        else {
            return Err("workspace_open runs inside a conversation".into());
        };
        let app = string_arg(args, "app", true)?;
        let surface = string_arg(args, "surface", true)?;
        let opened = run
            .harness()
            .ports
            .workspace
            .open(from, &app, &surface, None, None)?;
        Ok(Answer::text(opened))
    }
}

pub fn workspace_open_tool() -> Tool {
    Tool::core(
        definition(
            "workspace_open",
            "Opens a surface of an installed app beside this conversation, in the window that shows it: in a new tile, or as a tab of the next tile when the window already holds four. Name the app and the surface by their ids. The turn block lists what the window shows with those ids, and a name that cannot open answers the surfaces that can.",
            json!({
                "type": "object",
                "properties": {
                    "app": { "type": "string", "description": "The id of the app" },
                    "surface": {
                        "type": "string",
                        "description": "The id of the surface the app declares",
                    },
                },
                "required": ["app", "surface"],
            }),
        ),
        "Open an app",
        false,
        false,
        Open,
    )
    .declared(None)
    .brief("Opens a surface of an installed app beside this conversation, by the app and surface ids the turn block lists.")
}
