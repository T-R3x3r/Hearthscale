//! The lines between the daemon and the JS host's worker process: one
//! JSON object per line, on the worker's standard input one way and its
//! standard output the other, each naming the isolate it is for. Inside
//! an isolate's lines travel the messages of its channel (`req`, `res`
//! and `event`), which the worker passes through unread.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use serde_json::value::RawValue;

#[derive(Debug, Serialize, Deserialize)]
pub struct Line {
    pub isolate: String,
    pub what: What,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum What {
    /// Daemon to worker: start an isolate with its code and its limits.
    Open(Open),
    /// Either way: one message of the isolate's channel.
    Message(Box<RawValue>),
    /// Daemon to worker: end the code the isolate runs at this moment;
    /// the isolate lives on.
    Interrupt {},
    /// Daemon to worker: end the isolate.
    Close {},
    /// Worker to daemon: a line the isolate's code printed.
    Print { text: String, error: bool },
    /// Worker to daemon: the isolate ended, in these words.
    Ended { why: String },
}

/// What an isolate runs.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    /// An app's `backend.js`, as an ES module or a CommonJS script.
    Backend,
    /// The JavaScript of one `exec` call, as an ES module.
    Program,
    /// A bundled MCP server: a package's entry, loaded as Node loads it,
    /// whose standard streams are its channel.
    Server,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Open {
    pub kind: Kind,
    pub source: String,
    /// The tools a program may call by name.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tools: Vec<String>,
    /// The value a program reads as `args`.
    #[serde(default, skip_serializing_if = "Value::is_null")]
    pub args: Value,
}

/// The line that opens an isolate.
pub fn open(isolate: &str, open: Open) -> String {
    line(isolate, What::Open(open))
}

/// The line that carries one channel message, already written as JSON.
pub fn message(isolate: &str, json: &str) -> String {
    format!(
        "{{\"isolate\":{},\"what\":{{\"message\":{json}}}}}",
        serde_json::Value::String(isolate.to_string())
    )
}

pub fn line(isolate: &str, what: What) -> String {
    serde_json::to_string(&Line {
        isolate: isolate.to_string(),
        what,
    })
    .expect("a wire line always serializes")
}
