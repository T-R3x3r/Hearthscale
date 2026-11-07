//! `generate`: one job of a kind other than chat, on the card the call
//! names or else the card the calling app runs that kind on, waited for,
//! with every output as an asset the chat renders and what the job states
//! beside them, such as seeds or a transcript's segments, as text for the
//! model, fenced because a runtime wrote it. Its definition names
//! the kinds and the input each takes on the cards the app can use; the
//! job refuses a kind, a card or an input that does not fit, in words.
//! Generation writes only into the session's own assets, so it is a silent
//! read-class action.

use ports::async_trait;
use ports::contract::app::{JsonSchemaObject, ModelKind};
use ports::contract::session::Content;
use ports::models::{Generation, JobCard};
use serde_json::{Value, json};

use crate::dispatch::ToolRun;
use crate::tools::{Answer, Args, Body, Outcome, Tool, definition, text};
use toolkit::fence::fenced;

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
        let generated = run
            .harness()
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

/// One input shape per kind and input among the cards, titled with the
/// kind, naming the cards that take it and the one the kind runs on when
/// a call names none.
fn shapes(cards: &[JobCard]) -> Vec<Value> {
    let mut groups: Vec<(&ModelKind, &JsonSchemaObject, Vec<&JobCard>)> = Vec::new();
    for card in cards {
        match groups
            .iter_mut()
            .find(|(kind, input, _)| **kind == card.kind && **input == card.input)
        {
            Some((_, _, held)) => held.push(card),
            None => groups.push((&card.kind, &card.input, vec![card])),
        }
    }
    groups
        .into_iter()
        .map(|(kind, input, held)| {
            let ids: Vec<&str> = held.iter().map(|card| card.id.as_str()).collect();
            let mut words = format!("The input of {} on {}", kind.as_str(), ids.join(", "));
            if let Some(chosen) = held.iter().find(|card| card.chosen) {
                words.push_str(&format!(
                    "; {} runs {} when no model is named",
                    chosen.id,
                    kind.as_str()
                ));
            }
            let mut shape = input.clone();
            shape.insert("title".into(), json!(kind.as_str()));
            shape.insert("description".into(), json!(words));
            Value::Object(shape)
        })
        .collect()
}

/// The tool, described for the cards a job of the calling app can run on.
pub fn generate_tool(cards: &[JobCard]) -> Tool {
    let mut kinds: Vec<&str> = Vec::new();
    for card in cards {
        if !kinds.contains(&card.kind.as_str()) {
            kinds.push(card.kind.as_str());
        }
    }
    let parameters = if cards.is_empty() {
        json!({
            "type": "object",
            "properties": {
                "kind": {
                    "type": "string",
                    "description": "What to make, as a kind word such as image, video, music, speech or transcription. No model on this computer makes one now; a call says what the person can do about it.",
                },
                "input": { "type": "object", "description": "The input of the kind" },
            },
            "required": ["kind", "input"],
        })
    } else {
        let ids: Vec<&str> = cards.iter().map(|card| card.id.as_str()).collect();
        json!({
            "type": "object",
            "properties": {
                "kind": { "type": "string", "enum": kinds, "description": "What to make." },
                "model": {
                    "type": "string",
                    "enum": ids,
                    "description": "The model to run on; absent, the one set for the kind.",
                },
                "input": {
                    "description": "The input of the kind on the model, in the shape the kind's entry names. A field of format \"asset\", and each item of an array of them, takes the id of an asset of this conversation.",
                    "oneOf": shapes(cards),
                },
            },
            "required": ["kind", "input"],
        })
    };
    Tool::core(
        definition(
            "generate",
            "Makes an image, a video, music, speech, a transcription or any other kind of output a model of this computer runs as a job, with the model set for that kind or the one named. The result is kept as a file the person sees in the chat.",
            parameters,
        ),
        "Generate media",
        false,
        false,
        Generate,
    )
}
