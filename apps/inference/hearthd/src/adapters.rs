//! The job adapters: one per kind of media job and runtime family, keyed
//! by the kind's word, the role of the models that run it. An adapter
//! states the input a model takes as a JSON Schema, refined for that model
//! from what the selected build of its runtime publishes or its own spec
//! states, and queues a job of an input that fits it. Every object of a
//! schema is closed, and a property of `"format": "asset"`, alone or as
//! the items of an array, names an upload of the requester's, which
//! reaches the adapter as an `Asset` in the same place.

use std::collections::BTreeMap;

use anyhow::Result;
use futures_util::future::BoxFuture;
use serde::de::DeserializeOwned;
use serde::Deserialize;
use serde_json::{json, Map, Value};

use crate::contract::{JobSpec, RenderUpload};
use crate::fail::fail;
use crate::library::ModelRecord;
use crate::model_settings::ModelSettings;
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

/// The schema of a model's input for one kind of job, under the model's
/// resolved settings, or none where the model runs no job of that kind.
type Input = fn(&ModelRecord, &ModelSettings, &Published) -> Option<Value>;

/// Queues a job of an input that fits the model's schema, for the
/// requester the channel names.
type Queue =
    for<'a> fn(&'a SharedState, &'a str, &'a str, Value, Priority) -> BoxFuture<'a, Result<String>>;

pub struct Adapter {
    kind: Kind,
    input: Input,
    queue: Queue,
}

pub const ADAPTERS: [Adapter; 9] = [
    Adapter {
        kind: Kind::Image,
        input: crate::sd::input,
        queue: crate::sd::queue,
    },
    Adapter {
        kind: Kind::Video,
        input: crate::video::input,
        queue: crate::video::queue,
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

/// The kinds of job a model runs, each with its input schema under the
/// model's resolved settings.
pub fn jobs(
    model: &ModelRecord,
    settings: &ModelSettings,
    published: &Published,
) -> BTreeMap<String, JobSpec> {
    ADAPTERS
        .iter()
        .filter_map(|adapter| {
            let input = (adapter.input)(model, settings, published)?;
            Some((adapter.kind.name().to_owned(), JobSpec { input }))
        })
        .collect()
}

/// Queues a job of a kind on a model for a requester, once its input fits
/// the schema the model lists for that kind, and answers the job's id. The
/// job takes the uploads its input names, which go when it ends.
pub async fn submit(
    state: &SharedState,
    requester: &str,
    kind: &str,
    model_id: &str,
    mut input: Value,
    priority: Priority,
) -> Result<String> {
    if !ADAPTERS.iter().any(|adapter| adapter.kind.name() == kind) {
        return Err(invalid(format!("The Server runs no {kind} jobs")));
    }
    let model = state
        .model(model_id)
        .ok_or_else(|| fail("model_unknown", format!("no model named {model_id}")))?;
    let published = Published::of(&state.engines.lock().unwrap(), &model.engine);
    let settings = state.resolved_settings(&model);
    let (adapter, schema) = ADAPTERS
        .iter()
        .filter(|adapter| adapter.kind.name() == kind)
        .find_map(|adapter| Some((adapter, (adapter.input)(&model, &settings, &published)?)))
        .ok_or_else(|| invalid(format!("{} runs no {kind} jobs", state.label(&model))))?;
    check(&schema, &input, kind, &state.label(&model))?;
    let mut named = Vec::new();
    each_asset(&schema, &mut input, &mut |value| {
        let RenderUpload { upload } = RenderUpload::deserialize(&*value)?;
        if !named.contains(&upload) {
            named.push(upload);
        }
        Ok(())
    })?;
    let taken = state.renders.uploads.take(requester, &named)?;
    // The check has refused any value but an upload's id in an asset's
    // place, so a file's path reaches the adapter only from here.
    each_asset(&schema, &mut input, &mut |value| {
        let RenderUpload { upload } = RenderUpload::deserialize(&*value)?;
        let asset = taken
            .asset(&upload)
            .ok_or_else(|| invalid(format!("no upload {upload}")))?;
        *value = serde_json::to_value(asset)?;
        Ok(())
    })?;
    let id = (adapter.queue)(state, requester, model_id, input, priority).await?;
    state.renders.bind(&id, taken);
    Ok(id)
}

/// Runs `each` on the value in every asset field of an input, at any depth
/// of the schema's properties and items.
fn each_asset(
    schema: &Value,
    value: &mut Value,
    each: &mut dyn FnMut(&mut Value) -> Result<()>,
) -> Result<()> {
    if schema.get("format").and_then(Value::as_str) == Some("asset") {
        return each(value);
    }
    if let (Some(properties), Some(fields)) = (
        schema.get("properties").and_then(Value::as_object),
        value.as_object_mut(),
    ) {
        for (name, field) in fields.iter_mut() {
            if let Some(inner) = properties.get(name) {
                each_asset(inner, field, each)?;
            }
        }
    }
    if let (Some(items), Some(values)) = (schema.get("items"), value.as_array_mut()) {
        for item in values {
            each_asset(items, item, each)?;
        }
    }
    Ok(())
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

/// The schema as the Server reads an input: each asset field the id of an
/// upload.
fn wire(schema: &Value) -> Value {
    match schema {
        Value::Object(map) if map.get("format").and_then(Value::as_str) == Some("asset") => json!({
            "type": "object",
            "properties": {
                "upload": { "type": "string", "minLength": 1 },
            },
            "required": ["upload"],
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

/// Gives each field of a schema the value the model's saved settings state
/// for it as its `default`, which is what a job takes where its input
/// leaves the field out. A value the field's own schema refuses, and a
/// field the schema does not have, are left out.
pub fn defaults<'a>(
    schema: &mut Value,
    values: impl IntoIterator<Item = (&'a str, Option<Value>)>,
) {
    let Some(properties) = schema.get_mut("properties").and_then(Value::as_object_mut) else {
        return;
    };
    for (field, value) in values {
        let (Some(value), Some(property)) = (value, properties.get_mut(field)) else {
            continue;
        };
        if jsonschema::draft7::is_valid(property, &value) {
            property["default"] = value;
        }
    }
}

pub fn model(description: &str) -> Value {
    json!({
        "type": "string",
        "format": "model",
        "minLength": 1,
        "description": description,
    })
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

fn invalid(message: impl Into<String>) -> anyhow::Error {
    fail("invalid_request", message)
}
