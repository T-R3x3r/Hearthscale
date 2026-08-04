//! `clarify` and `request_directory` — the tools whose whole execution is a
//! question. They produce an [`AskSpec`]; the loop performs the round trip
//! and turns the user's answer into the tool result, so `run` is never
//! called.

use futures_util::future::BoxFuture;
use serde_json::{json, Value};

use crate::protocol::AskKind;

use super::super::policy::Tier;
use super::{clamp_line, AskSpec, Tool, ToolContext};

pub struct Clarify;

impl Tool for Clarify {
    fn name(&self) -> &'static str {
        "clarify"
    }

    fn description(&self) -> &'static str {
        "Ask the user one question and wait for their answer. Only for decisions that are \
         genuinely theirs to make — guessing is worse, and stalling instead of asking is worse \
         still. Do not use it for anything you can find out with the other tools."
    }

    fn parameters(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "question": { "type": "string", "description": "the question, in one sentence" },
                "choices": { "type": "string", "description": "suggested answers, one per line (optional)" },
            },
            "required": ["question"],
        })
    }

    fn tier(&self) -> Option<Tier> {
        None
    }

    fn title(&self, args: &Value) -> String {
        match args.get("question").and_then(Value::as_str) {
            Some(question) => clamp_line(question, 100),
            None => "A question for you".to_owned(),
        }
    }

    fn ask_spec(&self, args: &Value) -> Option<AskSpec> {
        Some(AskSpec {
            kind: AskKind::Clarify,
            title: self.title(args),
            detail: None,
            choices: args.get("choices").and_then(Value::as_str).map(str::to_owned),
        })
    }

    fn run<'a>(
        &'a self,
        _ctx: &'a ToolContext,
        _args: &'a Value,
    ) -> BoxFuture<'a, Result<String, String>> {
        Box::pin(async { Err("clarify is answered by the user, not executed".to_owned()) })
    }
}

pub struct RequestDirectory;

impl Tool for RequestDirectory {
    fn name(&self) -> &'static str {
        "request_directory"
    }

    fn description(&self) -> &'static str {
        "Ask the user to grant access to a folder, with a reason they will read. Use it the \
         moment a task needs files outside the granted folders instead of giving up. The user's \
         answer is the grant."
    }

    fn parameters(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "reason": { "type": "string", "description": "why the task needs this folder, one sentence" },
                "path": { "type": "string", "description": "absolute path of the folder" },
                "writable": { "type": "boolean", "description": "also ask to create and change files there (default: false)" },
            },
            "required": ["reason", "path"],
        })
    }

    fn tier(&self) -> Option<Tier> {
        // Grants nothing itself; it only requests.
        None
    }

    fn title(&self, args: &Value) -> String {
        let path = args.get("path").and_then(Value::as_str).unwrap_or("a folder");
        if args.get("writable").and_then(Value::as_bool).unwrap_or(false) {
            format!("Grant read and write access to {path}?")
        } else {
            format!("Grant read access to {path}?")
        }
    }

    fn ask_spec(&self, args: &Value) -> Option<AskSpec> {
        Some(AskSpec {
            kind: AskKind::Directory,
            title: self.title(args),
            detail: args.get("reason").and_then(Value::as_str).map(str::to_owned),
            choices: None,
        })
    }

    fn run<'a>(
        &'a self,
        _ctx: &'a ToolContext,
        _args: &'a Value,
    ) -> BoxFuture<'a, Result<String, String>> {
        Box::pin(async {
            Err("request_directory is answered by the user, not executed".to_owned())
        })
    }
}
