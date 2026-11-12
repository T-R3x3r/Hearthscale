//! `generate`: one job of a kind other than chat, on the card the call
//! names or else the card the calling app runs that kind on, waited for,
//! with every output as an asset the chat renders and what the job states
//! beside them, such as seeds or a transcript's segments, as text for the
//! model, fenced because a runtime wrote it. Its definition names each
//! kind with its cards and the fields of each input in short; an input its
//! card does not take is refused with that card's whole input, and the job
//! refuses a kind or a card that does not fit, in words. Generation writes
//! only into the session's own assets, so it is a silent read-class
//! action.

use ports::async_trait;
use ports::contract::app::{JsonSchemaObject, ModelKind};
use ports::contract::session::Content;
use ports::models::{Generation, JobCard};
use serde_json::{Map, Value, json};

use crate::dispatch::ToolRun;
use crate::tools::{Answer, Args, Body, Outcome, Tool, definition, text};
use toolkit::fence::fenced;
use toolkit::schema_text::block_of;
use toolkit::schemas::schema_problem;

struct Generate;

#[async_trait]
impl Body for Generate {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let Some(kind) = args
            .get("kind")
            .and_then(Value::as_str)
            .and_then(ModelKind::parse)
        else {
            return Err("\"kind\" is a kind word, such as image".into());
        };
        let Some(input) = args.get("input").and_then(Value::as_object) else {
            return Err("\"input\" is an object".into());
        };
        let model = match args.get("model") {
            None | Some(Value::Null) => None,
            Some(Value::String(model)) => Some(model.as_str()),
            Some(_) => return Err("\"model\" is the id of a model".into()),
        };
        let harness = run.harness();
        if let Some(card) = harness
            .ports
            .models
            .job_cards(&run.app)
            .into_iter()
            .find(|card| card.kind == kind && model.map_or(card.chosen, |id| card.id == id))
            && let Some(problem) =
                schema_problem(&card.input, &Value::Object(input.clone()), "the input")
        {
            return Err(format!(
                "{problem}. The input of {} on {}:\n{}",
                kind.as_str(),
                card.id,
                block_of(&card.input)
            )
            .into());
        }
        let generated = harness
            .ports
            .models
            .generate(
                Generation {
                    kind,
                    input: input.clone(),
                    model,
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
        if let Some(data) = &generated.data {
            let stated = serde_json::to_string_pretty(data).map_err(|e| e.to_string())?;
            words.push_str(&format!(
                "\nWhat the job states beside {}:\n{}",
                if one { "it" } else { "them" },
                fenced("the job's data", &stated)
            ));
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

/// A field's type in short: `asset` for the id of an asset, an array as
/// its item's type with `[]`, and the JSON type of anything else, with
/// its choices, limits and inner fields left out.
fn short_type(field: &Map<String, Value>) -> String {
    if field.get("format").and_then(Value::as_str) == Some("asset") {
        return "asset".into();
    }
    match field.get("type") {
        Some(Value::String(kind)) if kind == "array" => format!(
            "{}[]",
            field
                .get("items")
                .and_then(Value::as_object)
                .map_or_else(|| "unknown".into(), short_type)
        ),
        Some(Value::String(kind)) => kind.clone(),
        _ => match field
            .get("enum")
            .and_then(Value::as_array)
            .and_then(|e| e.first())
        {
            Some(Value::String(_)) => "string".into(),
            Some(Value::Number(_)) => "number".into(),
            Some(Value::Bool(_)) => "boolean".into(),
            _ => "unknown".into(),
        },
    }
}

/// An input's fields in short, the required ones first, an optional one
/// marked `?`.
fn brief(input: &JsonSchemaObject) -> String {
    let required: Vec<&str> = input
        .get("required")
        .and_then(Value::as_array)
        .map(|r| r.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default();
    let fields: Vec<(&String, &Map<String, Value>)> = input
        .get("properties")
        .and_then(Value::as_object)
        .map(|p| {
            p.iter()
                .filter_map(|(name, field)| Some((name, field.as_object()?)))
                .collect()
        })
        .unwrap_or_default();
    let (needed, optional): (Vec<_>, Vec<_>) = fields
        .into_iter()
        .partition(|(name, _)| required.contains(&name.as_str()));
    let written: Vec<String> = needed
        .into_iter()
        .map(|(name, field)| format!("{name}: {}", short_type(field)))
        .chain(
            optional
                .into_iter()
                .map(|(name, field)| format!("{name}?: {}", short_type(field))),
        )
        .collect();
    format!("{{ {} }}", written.join("; "))
}

/// One line per kind and input in short among the cards, naming the
/// cards that take it, the one the kind runs on when a call names none
/// marked.
fn kinds_of(cards: &[JobCard]) -> Vec<String> {
    let mut groups: Vec<(&ModelKind, String, Vec<&JobCard>)> = Vec::new();
    for card in cards {
        let short = brief(&card.input);
        match groups
            .iter_mut()
            .find(|(kind, input, _)| **kind == card.kind && *input == short)
        {
            Some((_, _, held)) => held.push(card),
            None => groups.push((&card.kind, short, vec![card])),
        }
    }
    groups
        .into_iter()
        .map(|(kind, input, held)| {
            let ids: Vec<String> = held
                .iter()
                .map(|card| {
                    if card.chosen {
                        format!("{} (default)", card.id)
                    } else {
                        card.id.clone()
                    }
                })
                .collect();
            format!("- {} on {}: {input}", kind.as_str(), ids.join(", "))
        })
        .collect()
}

/// The tool, described for the cards a job of the calling app can run on.
pub fn generate_tool(cards: &[JobCard]) -> Tool {
    let (description, parameters) = if cards.is_empty() {
        (
            "Makes an image, a video, music, speech, a transcription or another kind of output that a model of this device runs as a job. No model on this device makes one now; a call says what the person can do about it.".to_string(),
            json!({
                "type": "object",
                "properties": {
                    "kind": { "type": "string", "description": "A kind word, such as image, video, music, speech or transcription." },
                    "input": { "type": "object" },
                },
                "required": ["kind", "input"],
            }),
        )
    } else {
        let mut kinds: Vec<&str> = Vec::new();
        for card in cards {
            if !kinds.contains(&card.kind.as_str()) {
                kinds.push(card.kind.as_str());
            }
        }
        let mut lines = vec![
            "Makes an image, a video, music, speech, a transcription or another kind of output that a model of this device runs as a job, on the kind's default model or the one named. The person sees the result in the chat.".to_string(),
            "Each kind on its models, with the fields of its input; an asset field takes the id of an asset of this conversation, such as an attached file, never a path:".into(),
        ];
        lines.extend(kinds_of(cards));
        lines.push(
            "An input its model does not take is refused with the model's whole input.".into(),
        );
        (
            lines.join("\n"),
            json!({
                "type": "object",
                "properties": {
                    "kind": { "type": "string", "enum": kinds },
                    "model": { "type": "string", "description": "The model to run on; absent, the kind's default." },
                    "input": { "type": "object" },
                },
                "required": ["kind", "input"],
            }),
        )
    };
    Tool::core(
        definition("generate", &description, parameters),
        "Generate media",
        false,
        false,
        Generate,
    )
}
