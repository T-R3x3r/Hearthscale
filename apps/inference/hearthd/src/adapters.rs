//! The job adapters: one per kind of media job and runtime family, keyed
//! by the kind's word, the role of the models that run it. An adapter
//! states the input a model takes as a JSON Schema, refined for that model
//! from what the selected build of its runtime publishes or its own spec
//! states, and queues a job of an input that fits it. Every object of a
//! schema is closed, and a property of `"format": "asset"`, alone or as
//! the items of an array, arrives as an `Asset` in the same place.

use std::collections::BTreeMap;

use anyhow::Result;
use base64::Engine as _;
use futures_util::future::BoxFuture;
use serde::de::DeserializeOwned;
use serde_json::{json, Map, Value};

use crate::contract::{Asset, JobSpec};
use crate::fail::fail;
use crate::library::ModelRecord;
use crate::render::{Kind, Priority};
use crate::state::SharedState;

/// What the selected build of a runtime publishes: its command options and
/// the choices it lists for some of them.
#[derive(Default)]
pub struct Published {
    pub options: Vec<String>,
    pub values: BTreeMap<String, Vec<String>>,
}

impl Published {
    pub fn of(engines: &crate::engines::Engines, engine: &str) -> Self {
        Self {
            options: engines.selected_options(engine),
            values: engines.selected_values(engine),
        }
    }
}

/// The schema of a model's input for one kind of job, or none where the
/// model runs no job of that kind.
type Input = fn(&ModelRecord, &Published) -> Option<Value>;

/// Queues a job of an input that fits the model's schema, for the
/// requester the channel names.
type Queue =
    for<'a> fn(&'a SharedState, &'a str, &'a str, Value, Priority) -> BoxFuture<'a, Result<String>>;

pub struct Adapter {
    kind: Kind,
    input: Input,
    queue: Queue,
}

pub const ADAPTERS: [Adapter; 8] = [
    Adapter {
        kind: Kind::Image,
        input: crate::sd::input,
        queue: crate::sd::queue,
    },
    Adapter {
        kind: Kind::Music,
        input: crate::music::input,
        queue: crate::music::queue,
    },
    Adapter {
        kind: Kind::Music,
        input: crate::audiocpp::music_input,
        queue: crate::audiocpp::music_queue,
    },
    Adapter {
        kind: Kind::Separation,
        input: crate::audiocpp::separation_input,
        queue: crate::audiocpp::separation_queue,
    },
    Adapter {
        kind: Kind::Upscale,
        input: crate::sd::upscale_input,
        queue: crate::sd::upscale_queue,
    },
    Adapter {
        kind: Kind::Diarization,
        input: crate::audio::diarization_input,
        queue: crate::audio::diarization_queue,
    },
    Adapter {
        kind: Kind::Speech,
        input: crate::audio::speech_input,
        queue: crate::audio::speech_queue,
    },
    Adapter {
        kind: Kind::Transcription,
        input: crate::audio::transcription_input,
        queue: crate::audio::transcription_queue,
    },
];

/// The kinds of job a model runs, each with its input schema.
pub fn jobs(model: &ModelRecord, published: &Published) -> BTreeMap<String, JobSpec> {
    ADAPTERS
        .iter()
        .filter_map(|adapter| {
            let input = (adapter.input)(model, published)?;
            Some((adapter.kind.name().to_owned(), JobSpec { input }))
        })
        .collect()
}

/// Queues a job of a kind on a model for a requester, once its input fits
/// the schema the model lists for that kind, and answers the job's id.
pub async fn submit(
    state: &SharedState,
    requester: &str,
    kind: &str,
    model_id: &str,
    input: Value,
    priority: Priority,
) -> Result<String> {
    if !ADAPTERS.iter().any(|adapter| adapter.kind.name() == kind) {
        return Err(invalid(format!("The Server runs no {kind} jobs")));
    }
    let model = state
        .model(model_id)
        .ok_or_else(|| fail("model_unknown", format!("no model named {model_id}")))?;
    let published = Published::of(&state.engines.lock().unwrap(), &model.engine);
    let (adapter, schema) = ADAPTERS
        .iter()
        .filter(|adapter| adapter.kind.name() == kind)
        .find_map(|adapter| Some((adapter, (adapter.input)(&model, &published)?)))
        .ok_or_else(|| invalid(format!("{} runs no {kind} jobs", state.label(&model))))?;
    check(&schema, &input, kind, &state.label(&model))?;
    (adapter.queue)(state, requester, model_id, input, priority).await
}

/// Refuses an input that does not fit the schema of the model `label`
/// names, naming up to five of its problems. A problem names the field it
/// is at in the place of the field's value, which can be a file's bytes.
fn check(schema: &Value, input: &Value, kind: &str, label: &str) -> Result<()> {
    let validator = jsonschema::draft7::new(&wire(schema))
        .map_err(|e| anyhow::anyhow!("the {kind} input schema does not compile: {e}"))?;
    let problems: Vec<String> = validator
        .iter_errors(input)
        .take(5)
        .map(|error| match error.instance_path().as_str() {
            "" => error.masked_with("the input").to_string(),
            at => format!("{at}: {}", error.masked_with("the value")),
        })
        .collect();
    if problems.is_empty() {
        return Ok(());
    }
    Err(invalid(format!(
        "The {kind} job's input does not fit {label}: {}",
        problems.join("; ")
    )))
}

/// The schema as the Server reads an input: each asset field an `Asset`.
fn wire(schema: &Value) -> Value {
    match schema {
        Value::Object(map) if map.get("format").and_then(Value::as_str) == Some("asset") => json!({
            "type": "object",
            "properties": {
                "mediaType": { "type": "string", "minLength": 1 },
                "data": { "type": "string" },
            },
            "required": ["mediaType", "data"],
            "additionalProperties": false,
        }),
        Value::Object(map) => Value::Object(
            map.iter()
                .map(|(key, value)| (key.clone(), wire(value)))
                .collect(),
        ),
        Value::Array(items) => Value::Array(items.iter().map(wire).collect()),
        other => other.clone(),
    }
}

/// An input checked against its schema, as the adapter's own type.
pub fn typed<T: DeserializeOwned>(input: Value) -> Result<T> {
    serde_json::from_value(input).map_err(|e| invalid(format!("The job's input is not valid: {e}")))
}

/// A closed object schema of these properties. `needs` names, by property,
/// the properties it is not stated without.
pub fn object(
    properties: Map<String, Value>,
    required: &[&str],
    needs: Map<String, Value>,
) -> Value {
    let mut schema = json!({
        "type": "object",
        "properties": properties,
        "required": required,
        "additionalProperties": false,
    });
    if !needs.is_empty() {
        schema["dependencies"] = Value::Object(needs);
    }
    schema
}

/// A file field: an asset id on the app's side, of the media types
/// `media_type` covers.
pub fn asset(media_type: &str, description: &str) -> Value {
    json!({
        "type": "string",
        "format": "asset",
        "contentMediaType": media_type,
        "description": description,
    })
}

impl Asset {
    pub fn bytes(&self) -> Result<Vec<u8>> {
        base64::engine::general_purpose::STANDARD
            .decode(&self.data)
            .map_err(|e| {
                invalid(format!(
                    "The {} file is not valid base64: {e}",
                    self.media_type
                ))
            })
    }
}

fn invalid(message: impl Into<String>) -> anyhow::Error {
    fail("invalid_request", message)
}
