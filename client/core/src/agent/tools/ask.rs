//! `clarify` and `request_directory` — the tools whose whole execution is a
//! question. They produce an [`AskSpec`]; the loop performs the round trip
//! and turns the user's answer into the tool result, so `run` is never
//! called.

use futures_util::future::BoxFuture;
use serde_json::{json, Value};

use crate::protocol::AskKind;

use super::super::policy::Tier;
use super::{clamp, AskSpec, Tool, ToolContext};

pub struct Clarify;

impl Tool for Clarify {
    fn name(&self) -> &str {
        "clarify"
    }

    fn description(&self) -> &str {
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

    /// The question, whole.
    ///
    /// ⚠️ **Not clamped.** Other titles are labels for something the user can
    /// go and look at — a path, a command — so cutting them costs nothing. A
    /// question is the thing itself, and it stays in the transcript after the
    /// card is answered and gone, as the only record of what was asked. Clamped
    /// to 100 characters it read "Should I remove all empty folders, just …
    /// [line truncated]", which is not a question anyone can check an answer
    /// against. The 2000 cap is a backstop against a runaway model, not a
    /// display decision: a real question never comes near it.
    fn title(&self, args: &Value) -> String {
        match args.get("question").and_then(Value::as_str) {
            Some(question) => clamp(question, 2_000, "…"),
            None => "A question for you".to_owned(),
        }
    }

    /// ⚠️ **The card carries the question whole, never [`Self::title`].**
    ///
    /// A title is a label and may be clamped; this is the sentence the user
    /// has to read before they can answer. Sharing the clamped string put
    /// "… [line truncated]" in the middle of a question and asked the user to
    /// choose anyway — a hundred characters is barely one clause.
    fn ask_spec(&self, args: &Value) -> Option<AskSpec> {
        Some(AskSpec {
            kind: AskKind::Clarify,
            title: args
                .get("question")
                .and_then(Value::as_str)
                .map(str::to_owned)
                .unwrap_or_else(|| "A question for you".to_owned()),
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
    fn name(&self) -> &str {
        "request_directory"
    }

    fn description(&self) -> &str {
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

    /// Whole, for the same reason as `clarify`: a grant the user cannot read
    /// in full is not a grant they can give.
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
