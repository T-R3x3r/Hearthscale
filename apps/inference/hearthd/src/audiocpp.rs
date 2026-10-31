//! The audio.cpp family on the job shape. A model is what the spec in its
//! GGUF header states: the family that loads it, the tasks it runs, the
//! options a request may set, and the packages of files it comes in. The
//! music and separation adapters' inputs are refined from those options,
//! and each job runs one `audiocpp_cli` process, whose WAV files are kept
//! from the job's own folder as its outputs.

use std::path::{Path, PathBuf};

use anyhow::{Context, Result};
use futures_util::future::BoxFuture;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

use crate::adapters::{asset, defaults, object, Published};
use crate::fail::fail;
use crate::library::{self, ModelRecord};
use crate::memory::probe::Peak;
use crate::music::{MusicConfig, LONGEST_SECONDS, LONGEST_TEXT_BYTES};
use crate::render::{Input, Job, Kind, Made, Output, Priority};
use crate::state::SharedState;
use crate::uploads::Asset;

pub const ENGINE: &str = "audio.cpp";

/// The architecture an audio.cpp GGUF states.
pub const ARCHITECTURE: &str = "audiocpp";

/// The sample rate a recording to separate has.
pub const SEPARATION_RATE: u32 = 44100;

/// The recording a card's plan weighs a separation for: a song of five
/// minutes. The family cuts a recording of any length into the stretches
/// its model holds.
pub const PLANNED_SONG_SECONDS: u64 = 300;

/// The longest audio a model of the family makes or reads as a source at
/// once, in seconds, where its weights state one: the samples its embedded
/// `model_config.json` makes at once, at its rate. A model that states
/// none takes a clip and a source of any length.
pub fn window_seconds(model: &ModelRecord) -> Result<Option<f64>> {
    #[derive(Deserialize)]
    struct Config {
        sample_size: Option<u64>,
        sample_rate: Option<u32>,
    }
    let Some(weights) = library::asset_path(model, "weights") else {
        return Ok(None);
    };
    let Some(bytes) = crate::gguf::embedded(&weights, "model_config.json")? else {
        return Ok(None);
    };
    let config: Config = serde_json::from_slice(&bytes)
        .context("The model's embedded model_config.json is not valid")?;
    Ok(match (config.sample_size, config.sample_rate) {
        (Some(size), Some(rate)) if rate > 0 => Some(size as f64 / f64::from(rate)),
        _ => None,
    })
}

/// What a model's spec states that its jobs need: the family that loads
/// it, the tasks it runs and the options a request may set.
#[derive(Clone, Serialize, Deserialize)]
pub struct Spec {
    pub family: String,
    pub tasks: Vec<String>,
    pub request: Vec<RequestOption>,
}

/// One option a request may set, typed as the spec types it: `string`,
/// `int`, `float`, `bool`, or `enum` of `values`.
#[derive(Clone, Serialize, Deserialize)]
pub struct RequestOption {
    pub name: String,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub values: Vec<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default: Option<Value>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub required: bool,
}

/// A spec as a GGUF header carries it: what the jobs need, the model's
/// name, and each package the model comes in.
pub struct Carried {
    pub spec: Spec,
    pub name: Option<String>,
    pub packages: Vec<Package>,
}

/// One package of a model: its files, as paths in the repository, and the
/// precision its weights are stored in.
#[derive(Deserialize)]
pub struct Package {
    pub files: Vec<String>,
    #[serde(default)]
    pub precision: Option<String>,
}

impl Carried {
    /// The file the package at `index` goes by: its first GGUF that no
    /// other package holds, else its first file.
    pub fn canonical(&self, index: usize) -> &str {
        let files = &self.packages[index].files;
        files
            .iter()
            .find(|file| {
                file.ends_with(".gguf")
                    && self
                        .packages
                        .iter()
                        .enumerate()
                        .all(|(other, package)| other == index || !package.files.contains(file))
            })
            .or_else(|| files.first())
            .map_or("", String::as_str)
    }
}

/// A family or option name: lower-case letters, digits and underscores,
/// as the command line takes it.
fn word(name: &str) -> bool {
    !name.is_empty()
        && name
            .bytes()
            .all(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit() || ch == b'_')
}

/// Reads the spec JSON of a GGUF header. An option whose name the command
/// line cannot carry is left out.
pub fn carried(text: &str) -> Result<Carried> {
    #[derive(Deserialize)]
    struct Raw {
        family: String,
        #[serde(default)]
        display_name: Option<String>,
        tasks: Vec<String>,
        #[serde(default)]
        options: Options,
        #[serde(default)]
        packages: Vec<Package>,
    }
    #[derive(Default, Deserialize)]
    struct Options {
        #[serde(default)]
        request: Vec<RequestOption>,
    }
    let raw: Raw =
        serde_json::from_str(text).context("The model spec in the GGUF header is not valid")?;
    anyhow::ensure!(word(&raw.family), "The model spec names an invalid family");
    Ok(Carried {
        spec: Spec {
            family: raw.family,
            tasks: raw.tasks,
            request: raw
                .options
                .request
                .into_iter()
                .filter(|option| word(&option.name))
                .collect(),
        },
        name: raw.display_name.filter(|name| !name.trim().is_empty()),
        packages: raw.packages,
    })
}

/// The role a model of these tasks serves: music where it generates
/// music, separation where it splits a recording into stems; none for a
/// task no adapter here runs.
pub fn role(tasks: &[String]) -> Option<&'static str> {
    if tasks.iter().any(|task| task == "music") {
        Some("music")
    } else if tasks.iter().any(|task| task == "sep") {
        Some("separation")
    } else {
        None
    }
}

/// The spec's options the adapter's own fields stand for, each with its
/// field. `prompt` is the text `--text` carries.
const FIELDS: [(&str, &str); 5] = [
    ("lyrics", "lyrics"),
    ("duration_sec", "seconds"),
    ("seed", "seed"),
    ("num_inference_steps", "steps"),
    ("guidance_scale", "guidance"),
];

/// The options that make a job write more than one clip, or a clip past
/// the length `seconds` bounds, which its memory plan does not weigh; the
/// schema leaves them out.
const UNPLANNED: [&str; 2] = ["batch_size", "infinite_mode"];

/// The longest description of a spec option a schema states, in bytes.
const DESCRIPTION_BYTES: usize = 400;

/// An option's name as a schema field: its words in camel case.
fn field(name: &str) -> String {
    match FIELDS.iter().find(|(option, _)| *option == name) {
        Some((_, field)) => (*field).to_owned(),
        None => {
            let mut out = String::with_capacity(name.len());
            let mut upper = false;
            for ch in name.chars() {
                if ch == '_' {
                    upper = !out.is_empty();
                } else if upper {
                    out.extend(ch.to_uppercase());
                    upper = false;
                } else {
                    out.push(ch);
                }
            }
            out
        }
    }
}

/// The schema of one option, or none for a type the adapter cannot state.
fn property(option: &RequestOption) -> Option<Value> {
    let mut schema = match option.kind.as_str() {
        "string" if option.required => {
            json!({ "type": "string", "minLength": 1, "maxLength": LONGEST_TEXT_BYTES })
        }
        "string" => json!({ "type": "string", "maxLength": LONGEST_TEXT_BYTES }),
        "int" => json!({ "type": "integer" }),
        "float" => json!({ "type": "number" }),
        "bool" => json!({ "type": "boolean" }),
        "enum" if !option.values.is_empty() => json!({ "enum": option.values }),
        _ => return None,
    };
    if matches!(option.kind.as_str(), "int" | "float") {
        let bound = |value: f64| {
            if option.kind == "int" {
                json!(value.ceil() as i64)
            } else {
                json!(value)
            }
        };
        if let Some(min) = option.min.filter(|value| value.is_finite()) {
            schema["minimum"] = bound(min);
        }
        if let Some(max) = option.max.filter(|value| value.is_finite()) {
            schema["maximum"] = if option.kind == "int" {
                json!(max.floor() as i64)
            } else {
                json!(max)
            };
        }
    }
    if let Some(default) = &option.default {
        schema["default"] = default.clone();
    }
    if let Some(description) = &option.description {
        let mut end = description.len().min(DESCRIPTION_BYTES);
        while !description.is_char_boundary(end) {
            end -= 1;
        }
        schema["description"] = json!(description[..end]);
    }
    Some(schema)
}

/// The spec of a model of the family whose role is `role`.
fn spec_of<'a>(model: &'a ModelRecord, role: &str) -> Option<&'a Spec> {
    (model.engine == ENGINE && model.role == role)
        .then_some(model.spec.as_ref())
        .flatten()
}

/// The spec option a model reads its description from where its spec has
/// it as a string, in place of `--text`.
const TAGS: &str = "tags";

/// Whether the model reads its description from the spec's `tags` option.
fn tagged(spec: &Spec) -> bool {
    spec.request
        .iter()
        .any(|option| option.name == TAGS && option.kind == "string")
}

/// The spec's options as schema fields beside `properties`, and the ones
/// it requires; a field the adapter states already keeps its own schema,
/// and the option the description goes to is the `prompt` field.
fn options(spec: &Spec, properties: &mut Map<String, Value>, required: &mut Vec<String>) {
    for option in &spec.request {
        let name = field(&option.name);
        if option.name == "prompt"
            || UNPLANNED.contains(&option.name.as_str())
            || (option.name == TAGS && tagged(spec))
            || properties.contains_key(&name)
        {
            continue;
        }
        let Some(schema) = property(option) else {
            continue;
        };
        if option.required {
            required.push(name.clone());
        }
        properties.insert(name, schema);
    }
}

/// The input of a music job on a model of the family: the description,
/// as comma-separated tags where the model reads it from its `tags`
/// option, the fields its spec's options stand for, a source recording
/// where its spec edits audio, and the rest of its options by name. A
/// field a saved music setting sets takes that setting as its default.
pub fn music_input(
    model: &ModelRecord,
    settings: &crate::model_settings::ModelSettings,
    _: &Published,
) -> Option<Value> {
    let spec = spec_of(model, "music")?;
    let mut properties = Map::new();
    let mut required = vec!["prompt".to_owned()];
    let description = if tagged(spec) {
        "The music as comma-separated tags: its genre, tempo, instruments, mood and vocals."
    } else {
        "The music: its genre, tempo, instruments, mood and vocals."
    };
    properties.insert(
        "prompt".into(),
        json!({ "type": "string", "minLength": 1, "maxLength": LONGEST_TEXT_BYTES, "description": description }),
    );
    // The weights state the model's window once they are on disk.
    let window = if library::present(model) {
        window_seconds(model).unwrap_or_else(|e| {
            tracing::warn!("{}: its window cannot be read: {e:#}", model.id);
            None
        })
    } else {
        None
    };
    if let Some(duration) = spec.request.iter().find(|o| o.name == "duration_sec") {
        let longest = window.map_or(LONGEST_SECONDS, |window| {
            window.floor().min(LONGEST_SECONDS)
        });
        let mut seconds = json!({ "type": "number", "minimum": 1, "maximum": longest, "description": "The longest the music may run, in seconds." });
        if let Some(default) = duration
            .default
            .as_ref()
            .and_then(Value::as_f64)
            .filter(|value| (1.0..=longest).contains(value))
        {
            seconds["default"] = json!(default);
        }
        properties.insert("seconds".into(), seconds);
    }
    if spec.tasks.iter().any(|task| task == "edit") {
        let description = match window {
            Some(seconds) => format!(
                "A WAV recording the music starts from or changes, of at most {} seconds.",
                seconds.floor()
            ),
            None => "A WAV recording the music starts from or changes, of any length.".to_owned(),
        };
        properties.insert("audio".into(), asset("audio/wav", &description));
    }
    options(spec, &mut properties, &mut required);
    let required: Vec<&str> = required.iter().map(String::as_str).collect();
    let mut schema = object(properties, &required, Map::new());
    let saved: Vec<(String, Option<Value>)> = SETTINGS
        .iter()
        .map(|setting| (field(setting.option), (setting.value)(&settings.music)))
        .collect();
    defaults(
        &mut schema,
        saved
            .iter()
            .map(|(field, value)| (field.as_str(), value.clone())),
    );
    Some(schema)
}

/// The input of a separation job on a model of the family: a 44.1 kHz
/// recording, the stems to keep, and its spec's options by name.
pub fn separation_input(
    model: &ModelRecord,
    _: &crate::model_settings::ModelSettings,
    _: &Published,
) -> Option<Value> {
    let spec = spec_of(model, "separation")?;
    let mut properties = Map::new();
    let mut required = vec!["audio".to_owned()];
    properties.insert(
        "audio".into(),
        asset(
            "audio/wav",
            "A 44.1 kHz PCM WAV recording, mono or stereo, of any length.",
        ),
    );
    properties.insert(
        "stems".into(),
        json!({
            "type": "array",
            "items": { "type": "string", "pattern": "^[a-z][a-z0-9_]*$" },
            "minItems": 1,
            "uniqueItems": true,
            "description": "The stems to keep, by name, such as vocals; every stem the model writes where none are named.",
        }),
    );
    options(spec, &mut properties, &mut required);
    let required: Vec<&str> = required.iter().map(String::as_str).collect();
    Some(object(properties, &required, Map::new()))
}

/// A job of the family as the queue holds it.
pub struct Request {
    pub kind: Kind,
    /// The text `--text` carries.
    pub prompt: Option<String>,
    /// The recording the job reads.
    pub audio: Option<Asset>,
    /// The spec's options the job sets, by name, each as the command line
    /// writes it.
    pub options: Vec<(String, String)>,
    /// The stems a separation keeps; none keeps every one.
    pub stems: Vec<String>,
    /// A music job's length, a separation's recording's, in seconds; none
    /// where the job leaves the length to the model.
    pub seconds: Option<f64>,
}

impl Request {
    /// The request's size in seconds, and the request in the plan's words.
    pub fn size(&self) -> (u64, String) {
        match self.kind {
            Kind::Separation => {
                crate::render::audio_size(self.seconds.unwrap_or_default().ceil() as u64)
            }
            _ => crate::music::size(&MusicConfig {
                duration_seconds: self.seconds,
                ..Default::default()
            }),
        }
    }
}

/// An option's value as the command line writes it.
fn text(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Number(number) => Some(number.to_string()),
        Value::Bool(flag) => Some(flag.to_string()),
        _ => None,
    }
}

fn invalid(message: impl Into<String>) -> anyhow::Error {
    fail("invalid_request", message)
}

pub fn music_queue<'a>(
    state: &'a SharedState,
    requester: &'a str,
    model: &'a str,
    input: Value,
    priority: Priority,
) -> BoxFuture<'a, Result<String>> {
    Box::pin(submit(
        state,
        requester,
        model,
        input,
        priority,
        Kind::Music,
    ))
}

pub fn separation_queue<'a>(
    state: &'a SharedState,
    requester: &'a str,
    model: &'a str,
    input: Value,
    priority: Priority,
) -> BoxFuture<'a, Result<String>> {
    Box::pin(submit(
        state,
        requester,
        model,
        input,
        priority,
        Kind::Separation,
    ))
}

/// Queues a job of an input its schema has passed. A music job takes the
/// model's saved music settings for the options its spec has and the input
/// leaves out; a recording to separate must be 44.1 kHz.
async fn submit(
    state: &SharedState,
    requester: &str,
    model_id: &str,
    input: Value,
    priority: Priority,
    kind: Kind,
) -> Result<String> {
    let Value::Object(mut fields) = input else {
        return Err(invalid("The job's input must be an object"));
    };
    let _plan = state.residency.lock().await;
    let model = state
        .model(model_id)
        .ok_or_else(|| fail("model_unknown", format!("no model named {model_id}")))?;
    if !library::present(&model) {
        return Err(fail(
            "model_unavailable",
            format!("{model_id} is not downloaded"),
        ));
    }
    let spec = model
        .spec
        .clone()
        .ok_or_else(|| invalid(format!("{} states no audio.cpp spec", state.label(&model))))?;
    state.engines.lock().unwrap().selected_binary(ENGINE)?;
    let audio = match fields.remove("audio") {
        Some(value) => Some(
            serde_json::from_value::<Asset>(value)
                .map_err(|e| invalid(format!("The recording is not an upload: {e}")))?,
        ),
        None => None,
    };
    let wav = audio
        .as_ref()
        .map(|audio| crate::audio::wav(&audio.path))
        .transpose()
        .map_err(|e| invalid(e.to_string()))?;
    let mut seconds = None;
    if kind == Kind::Separation {
        let wav = wav.as_ref().context("A separation reads a recording")?;
        if wav.format != 1 || !(1..=2).contains(&wav.channels) {
            return Err(invalid(
                "Separation reads PCM WAV recordings, mono or stereo.",
            ));
        }
        if wav.rate != SEPARATION_RATE {
            return Err(invalid(format!(
                "Separation reads 44.1 kHz recordings, and this one is {} Hz. Convert it to 44.1 kHz first.",
                wav.rate
            )));
        }
        seconds = Some(wav.seconds());
    }
    if let (Kind::Music, Some(wav)) = (kind, wav) {
        if let Some(window) = window_seconds(&model)? {
            if wav.seconds() > window {
                return Err(invalid(format!(
                    "{} reads a recording of at most {} seconds, and this one is {}. Send a shorter recording.",
                    state.label(&model),
                    window.floor(),
                    wav.seconds().ceil()
                )));
            }
        }
    }
    let saved = state.resolved_settings(&model).music;
    let prompt = fields
        .remove("prompt")
        .and_then(|value| value.as_str().map(str::to_owned));
    let stems: Vec<String> = match fields.remove("stems") {
        Some(value) => serde_json::from_value(value)
            .map_err(|e| invalid(format!("The stems are not a list of names: {e}")))?,
        None => Vec::new(),
    };
    let mut options = Vec::new();
    for option in &spec.request {
        let given = fields.remove(&field(&option.name));
        let value = match given {
            Some(value) => Some(value),
            None if kind == Kind::Music => SETTINGS
                .iter()
                .find(|setting| setting.option == option.name)
                .and_then(|setting| (setting.value)(&saved)),
            None => None,
        };
        if option.name == "duration_sec" && kind == Kind::Music {
            seconds = value.as_ref().and_then(Value::as_f64);
        }
        // An empty text sets nothing: the model takes its own default.
        if let Some(value) = value
            .as_ref()
            .and_then(text)
            .filter(|text| !text.is_empty())
        {
            options.push((option.name.clone(), value));
        }
    }
    if let Some(left) = fields.keys().next() {
        return Err(invalid(format!("{} takes no {left}", state.label(&model))));
    }
    let shown = prompt.clone();
    let prompt = match prompt {
        Some(tags) if tagged(&spec) => {
            options.push((TAGS.to_owned(), tags));
            None
        }
        prompt => prompt,
    };
    let shown = match (shown, seconds) {
        (Some(prompt), _) => prompt,
        (None, Some(seconds)) => {
            let seconds = seconds.round() as u64;
            format!("{}:{:02} of audio", seconds / 60, seconds % 60)
        }
        (None, None) => String::new(),
    };
    state.renders.submit(Job::new(
        requester,
        model.id,
        shown,
        Input::AudioCpp(Request {
            kind,
            prompt,
            audio,
            options,
            stems,
            seconds,
        }),
        priority,
    ))
}

/// One saved music setting: its field in the settings document, the
/// spec option it sets, and the value a set of settings holds for it.
struct Setting {
    field: &'static str,
    option: &'static str,
    value: fn(&MusicConfig) -> Option<Value>,
}

const SETTINGS: [Setting; 4] = [
    Setting {
        field: "music.durationSeconds",
        option: "duration_sec",
        value: |c| c.duration_seconds.map(|v| json!(v)),
    },
    Setting {
        field: "music.steps",
        option: "num_inference_steps",
        value: |c| c.steps.map(|v| json!(v)),
    },
    Setting {
        field: "music.guidanceScale",
        option: "guidance_scale",
        value: |c| c.guidance_scale.map(|v| json!(v)),
    },
    Setting {
        field: "music.seed",
        option: "seed",
        value: |c| c.seed.map(|v| json!(v)),
    },
];

/// Why the family places a model on the device itself, as the settings
/// document and the refusal both state it.
pub const OWN_PLACEMENT: &str = "This runtime places the model itself.";

/// Why a model's spec takes no such setting, as the settings document and
/// the refusal both state it.
pub const NO_OPTION: &str = "This model takes no such setting.";

/// The saved music settings a model of the family does not read, each
/// with why.
pub fn unread_settings(model: &ModelRecord) -> Vec<(&'static str, &'static str)> {
    let mut unread = vec![("music.offload", OWN_PLACEMENT)];
    let has = |name: &str| {
        model
            .spec
            .as_ref()
            .is_some_and(|spec| spec.request.iter().any(|option| option.name == name))
    };
    for setting in SETTINGS {
        if !has(setting.option) {
            unread.push((setting.field, NO_OPTION));
        }
    }
    unread
}

/// Refuses saved music settings a model of the family does not read.
pub fn validate_settings(model: &ModelRecord, music: &MusicConfig) -> Result<()> {
    if music.offload.is_some() {
        return Err(fail("invalid_config", OWN_PLACEMENT));
    }
    let unread = unread_settings(model);
    for setting in SETTINGS {
        if (setting.value)(music).is_some()
            && unread.iter().any(|(field, _)| *field == setting.field)
        {
            return Err(fail("invalid_config", NO_OPTION));
        }
    }
    Ok(())
}

/// What `--model` names: the one file of a model of one file, else the
/// folder that holds all its files.
fn model_path(model: &ModelRecord) -> Result<PathBuf> {
    let paths: Vec<PathBuf> = model
        .files
        .iter()
        .map(|file| library::file_path(&model.id, file))
        .collect();
    if let [one] = paths.as_slice() {
        return Ok(one.clone());
    }
    let mut root = paths
        .first()
        .and_then(|path| path.parent())
        .context("The model has no files")?
        .to_owned();
    while !paths.iter().all(|path| path.starts_with(&root)) {
        anyhow::ensure!(root.pop(), "The model's files share no folder");
    }
    Ok(root)
}

/// The backend a build computes on, as `--backend` names it.
fn backend(framework: &str) -> &'static str {
    match framework {
        "CUDA" => "cuda",
        "Vulkan" => "vulkan",
        "Metal" => "metal",
        _ => "cpu",
    }
}

/// The options `run` always puts on `audiocpp_cli`'s command line.
pub const RUN: crate::engines::Required = crate::engines::Required {
    program: None,
    help: &["--help"],
    options: &[
        "--task",
        "--family",
        "--model",
        "--backend",
        "--request-sequence",
        "--out-dir",
    ],
};

/// Runs a job of the family under the memory broker's grant: one
/// `audiocpp_cli` on the selected build's backend, or on the processor
/// where the plan holds the job in system memory, held to the grant's
/// ceiling of memory, writing its WAV files into the job's folder.
/// A music job's outputs are `music.wav`, or `music-<n>.wav` where it
/// writes more than one; a separation's are `<stem>.wav`, the stems it
/// keeps in the order asked for.
pub async fn run(
    state: &SharedState,
    id: &str,
    model_id: &str,
    request: Request,
    grant: &crate::state::Grant,
) -> Result<(Made, Peak)> {
    let model = state
        .model(model_id)
        .ok_or_else(|| fail("model_unknown", format!("no model named {model_id}")))?;
    let spec = model
        .spec
        .clone()
        .with_context(|| format!("{model_id} states no audio.cpp spec"))?;
    let weights = model_path(&model)?;
    let (exe, framework) = {
        let engines = state.engines.lock().unwrap();
        let exe = engines.selected_binary(ENGINE)?;
        let framework = engines
            .selected_row(ENGINE)
            .context("No audio.cpp build is selected")?
            .spec
            .gpu
            .framework
            .clone();
        (exe, framework)
    };
    let label = state.label(&model);
    // audiocpp_cli puts every part of a job on its one backend, so a job
    // the plan holds in system memory computes on the processor.
    let backend = match grant.planned.graphics_mib {
        Some(_) => backend(&framework),
        None => "cpu",
    };
    let ceiling = grant.ceiling.clone();
    let state = state.clone();
    let id = id.to_owned();
    tokio::task::spawn_blocking(move || {
        let folder = crate::render::scratch("hearthscale-audio-")?;
        let written = folder.path().join("out");
        std::fs::create_dir(&written)?;
        // The request goes in a request file, which carries text of any
        // length and characters, where a command line cannot.
        let mut entry = Map::new();
        entry.insert("id".into(), json!(REQUEST_ID));
        if let Some(prompt) = &request.prompt {
            entry.insert("text".into(), json!(prompt));
        }
        if let Some(audio) = &request.audio {
            entry.insert("audio".into(), json!(audio.path));
        }
        entry.insert(
            "options".into(),
            Value::Object(
                request
                    .options
                    .iter()
                    .map(|(name, value)| (name.clone(), json!(value)))
                    .collect(),
            ),
        );
        let requests = folder.path().join("request.json");
        std::fs::write(
            &requests,
            serde_json::to_vec(&json!({ "requests": [entry] }))?,
        )?;
        let mut command = std::process::Command::new(&exe);
        command
            .current_dir(exe.parent().unwrap_or(Path::new(".")))
            .arg("--task")
            .arg(if request.kind == Kind::Separation {
                "sep"
            } else {
                "gen"
            })
            .args(["--family", &spec.family, "--model"])
            .arg(&weights)
            .args(["--backend", backend, "--request-sequence"])
            .arg(&requests)
            .arg("--out-dir")
            .arg(&written);
        let finished = crate::job::run(
            ENGINE,
            command,
            None,
            ceiling,
            || state.renders.cancelled(&id),
            |_| {},
        )?;
        let files = written_audio(&written)?;
        if files.is_empty() {
            return Err(fail(
                "engine_failed",
                format!(
                    "audio.cpp wrote no audio: {}",
                    crate::diagnostics::reason(&format!(
                        "{}\n{}",
                        finished.stderr, finished.stdout
                    ))
                ),
            ));
        }
        let outputs = match request.kind {
            Kind::Separation => stems(&label, &files, &request.stems)?,
            _ if files.len() == 1 => vec![Output::kept("music.wav", "audio/wav", &files[0])?],
            _ => files
                .iter()
                .enumerate()
                .map(|(n, path)| Output::kept(format!("music-{}.wav", n + 1), "audio/wav", path))
                .collect::<Result<Vec<_>>>()?,
        };
        Ok((
            Made {
                outputs,
                data: None,
            },
            finished.peak,
        ))
    })
    .await?
}

/// The id of a job's one request in its request file, which names what
/// the job writes.
const REQUEST_ID: &str = "job";

/// The audio a job wrote, each file once. A request's model writes its
/// main audio as `<id>.wav`, and its named audio, such as stems or takes,
/// as files in the folder `<id>`; a model that names its audio also gives
/// its first as the main audio, so the named files, where there are any,
/// are all it wrote.
fn written_audio(folder: &Path) -> Result<Vec<PathBuf>> {
    let named = folder.join(REQUEST_ID);
    let mut files: Vec<PathBuf> = match std::fs::read_dir(&named) {
        Ok(entries) => entries
            .filter_map(|entry| Some(entry.ok()?.path()))
            .filter(|path| path.extension().is_some_and(|ext| ext == "wav"))
            .collect(),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Vec::new(),
        Err(error) => return Err(error.into()),
    };
    files.sort();
    if files.is_empty() {
        let main = folder.join(format!("{REQUEST_ID}.wav"));
        if main.is_file() {
            files.push(main);
        }
    }
    Ok(files)
}

/// The stems a separation keeps, each named by its file: the ones asked
/// for in that order, or every one the model wrote. A stem asked for that
/// the model does not write fails the job, naming the ones it does.
fn stems(label: &str, files: &[PathBuf], wanted: &[String]) -> Result<Vec<Output>> {
    let stem = |path: &PathBuf| {
        path.file_stem()
            .map(|stem| stem.to_string_lossy().into_owned())
            .unwrap_or_default()
    };
    let kept: Vec<&PathBuf> = if wanted.is_empty() {
        files.iter().collect()
    } else {
        let mut kept = Vec::with_capacity(wanted.len());
        for name in wanted {
            let Some(path) = files.iter().find(|path| stem(path) == *name) else {
                let written: Vec<String> = files.iter().map(stem).collect();
                return Err(invalid(format!(
                    "{label} writes the stems {}, and no {name}",
                    written.join(", ")
                )));
            };
            kept.push(path);
        }
        kept
    };
    kept.into_iter()
        .map(|path| Output::kept(format!("{}.wav", stem(path)), "audio/wav", path))
        .collect()
}
