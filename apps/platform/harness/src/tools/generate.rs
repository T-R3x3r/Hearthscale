//! `generate`: one job of a non-chat kind on the card the calling app
//! runs that kind on, waited for, with every output as an asset the chat
//! renders. Generation writes only into the session's own assets, so it
//! is a silent read-class action.

use ports::async_trait;
use ports::contract::models::JobKind;
use ports::contract::session::Content;
use ports::models::Generation;
use serde_json::{Map, Value, json};
use toolkit::js;

use crate::dispatch::ToolRun;
use crate::tools::{Answer, Args, Body, Outcome, Tool, definition, text};
use toolkit::fence::fenced;

/// The input schema of each kind, so a grammar-bound model and a refusal
/// both give the right shape.
fn input_schema(kind: JobKind) -> Value {
    match kind {
        JobKind::Image => json!({
            "type": "object",
            "properties": {
                "prompt": { "type": "string", "description": "What the picture shows" },
                "size": {
                    "type": "string",
                    "description": "Width by height in pixels, such as \"512x512\"",
                },
            },
            "required": ["prompt"],
        }),
        JobKind::Music => json!({
            "type": "object",
            "properties": {
                "prompt": { "type": "string", "description": "The style, mood and instruments" },
                "seconds": {
                    "type": "number",
                    "description": "The length, from 1 to 300 (default 30)",
                },
                "lyrics": {
                    "type": "string",
                    "description": "The words to sing, each section tag such as [verse] or [chorus] on its own line; a model that needs lyrics says so",
                },
            },
            "required": ["prompt"],
        }),
        JobKind::Speech => json!({
            "type": "object",
            "properties": {
                "text": {
                    "type": "string",
                    "description": "The very words to speak: they are read aloud exactly as given, never described",
                },
                "voice": { "type": "string" },
            },
            "required": ["text"],
        }),
        JobKind::Transcription => json!({
            "type": "object",
            "properties": {
                "audio": { "type": "string", "description": "The asset id of the recording" },
                "language": { "type": "string" },
            },
            "required": ["audio"],
        }),
        JobKind::Embedding => json!({
            "type": "object",
            "properties": { "texts": { "type": "array", "items": { "type": "string" } } },
            "required": ["texts"],
        }),
    }
}

fn word(kind: JobKind) -> &'static str {
    kind.model_kind().as_str()
}

/// A text field of an input: the refusal when a required one is absent or
/// empty, and when it is not text.
fn field(
    raw: &Map<String, Value>,
    kind: JobKind,
    name: &str,
    required: bool,
) -> Result<String, String> {
    match raw.get(name) {
        None | Some(Value::Null) => {}
        Some(Value::String(s)) if s.is_empty() => {}
        Some(Value::String(s)) => return Ok(s.clone()),
        Some(_) => return Err(format!("\"{name}\" must be a string")),
    }
    if required {
        Err(format!("\"{name}\" is required for {}", word(kind)))
    } else {
        Ok(String::new())
    }
}

/// The length of a piece of music, as JavaScript's `Number` reads it.
fn seconds_of(raw: &Map<String, Value>) -> f64 {
    match raw.get("seconds") {
        None | Some(Value::Null) => 30.0,
        Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(s)) => js::number(s),
        Some(Value::Bool(b)) => f64::from(u8::from(*b)),
        Some(_) => f64::NAN,
    }
}

/// The input of a kind with one required text field and one optional
/// one; the optional one is read first and kept only when it is set.
fn pair(
    raw: &Map<String, Value>,
    kind: JobKind,
    required: &str,
    optional: &str,
) -> Result<Value, String> {
    let extra = field(raw, kind, optional, false)?;
    let mut input = Map::new();
    input.insert(required.into(), json!(field(raw, kind, required, true)?));
    if !extra.is_empty() {
        input.insert(optional.into(), json!(extra));
    }
    Ok(Value::Object(input))
}

/// The fields each kind's input takes, checked before the job runs.
fn input_of(kind: JobKind, raw: &Map<String, Value>) -> Result<Value, String> {
    match kind {
        JobKind::Image => pair(raw, kind, "prompt", "size"),
        JobKind::Speech => pair(raw, kind, "text", "voice"),
        JobKind::Transcription => pair(raw, kind, "audio", "language"),
        JobKind::Music => {
            let seconds = seconds_of(raw);
            if !seconds.is_finite() || !(1.0..=300.0).contains(&seconds) {
                return Err("\"seconds\" is a number from 1 to 300".into());
            }
            let lyrics = field(raw, kind, "lyrics", false)?;
            let mut input = Map::new();
            input.insert("prompt".into(), json!(field(raw, kind, "prompt", true)?));
            let seconds = if seconds.fract() == 0.0 {
                json!(seconds as i64)
            } else {
                json!(seconds)
            };
            input.insert("seconds".into(), seconds);
            if !lyrics.is_empty() {
                input.insert("lyrics".into(), json!(lyrics));
            }
            Ok(Value::Object(input))
        }
        JobKind::Embedding => {
            let texts = raw.get("texts").and_then(Value::as_array);
            let Some(texts) = texts.filter(|t| !t.is_empty() && t.iter().all(Value::is_string))
            else {
                return Err("\"texts\" is a list of strings".into());
            };
            Ok(json!({ "texts": texts }))
        }
    }
}

struct Generate;

#[async_trait]
impl Body for Generate {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let kinds: Vec<&str> = JobKind::ALL.into_iter().map(word).collect();
        let Some(kind) = args
            .get("kind")
            .and_then(Value::as_str)
            .and_then(JobKind::parse)
        else {
            return Err(format!("\"kind\" is one of {}", kinds.join(", ")).into());
        };
        let Some(raw) = args.get("input").and_then(Value::as_object) else {
            return Err("\"input\" is an object".into());
        };
        let input = input_of(kind, raw)?;
        let generated = run
            .harness()
            .ports
            .models
            .generate(
                Generation {
                    kind,
                    input,
                    app: &run.app,
                    session: run.context.session.as_deref(),
                    call: &run.call,
                },
                &run.signal,
            )
            .await?;
        let names: Vec<&str> = generated
            .made
            .iter()
            .map(|m| m.name.as_deref().unwrap_or(&m.asset))
            .collect();
        let one = names.len() == 1;
        let mut words = format!(
            "Made {} with {}. {} shown to the person; refer to {} by name, never as a link. Do not generate {} again unless the person asks for another.",
            names.join(", "),
            generated.label,
            if one { "It is" } else { "They are" },
            if one { "it" } else { "them" },
            if one { "it" } else { "them" },
        );
        for (made, name) in generated.made.iter().zip(&names) {
            if let Some(said) = &made.text {
                words.push_str(&format!("\nThe text of {name}:\n{}", fenced(name, said)));
            }
        }
        let mut content = text(words);
        content.extend(generated.made.into_iter().map(|m| Content::Asset {
            asset: m.asset,
            media_type: m.media_type,
            name: m.name,
        }));
        Ok(Answer {
            content,
            ..Answer::default()
        })
    }
}

pub fn generate_tool() -> Tool {
    let kinds: Vec<&str> = JobKind::ALL.into_iter().map(word).collect();
    let shapes: Vec<Value> = JobKind::ALL
        .into_iter()
        .map(|kind| {
            let mut shape = Map::new();
            shape.insert("title".into(), json!(word(kind)));
            if let Value::Object(schema) = input_schema(kind) {
                shape.extend(schema);
            }
            Value::Object(shape)
        })
        .collect();
    Tool::core(
        definition(
            "generate",
            "Generates an image, music, speech, a transcription or embeddings on this computer with the model set for that kind. The result is kept as a file the person sees in the chat.",
            json!({
                "type": "object",
                "properties": {
                    "kind": { "type": "string", "enum": kinds, "description": "What to generate." },
                    "input": {
                        "description": "The input of the kind, in the shape the kind names",
                        "oneOf": shapes,
                    },
                },
                "required": ["kind", "input"],
            }),
        ),
        "Generate media",
        false,
        false,
        Generate,
    )
}
