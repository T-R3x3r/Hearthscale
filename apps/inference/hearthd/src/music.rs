//! Music generation through the managed Diffusers runtime: the settings a
//! request may carry, the music adapter's input, the job it becomes on the
//! render queue, and the worker call that runs it.

use anyhow::{Context, Result};
use futures_util::future::BoxFuture;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};

use crate::{
    adapters::{defaults, object, typed, Published},
    fail::fail,
    library::ModelRecord,
    render::{Input, Job, Made, Output, Priority},
    state::SharedState,
};

#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
pub struct MusicConfig {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_seconds: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub steps: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub guidance_scale: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub seed: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub offload: Option<String>,
}

impl MusicConfig {
    pub fn is_empty(&self) -> bool {
        self == &Self::default()
    }
    pub fn with(&self, over: &Self) -> Self {
        Self {
            duration_seconds: over.duration_seconds.or(self.duration_seconds),
            steps: over.steps.or(self.steps),
            guidance_scale: over.guidance_scale.or(self.guidance_scale),
            seed: over.seed.or(self.seed),
            offload: over.offload.clone().or_else(|| self.offload.clone()),
        }
    }
    pub fn validate(&self) -> Result<()> {
        for (wrong, message) in [
            (
                !self
                    .duration_seconds
                    .is_none_or(|v| v.is_finite() && (1.0..=LONGEST_SECONDS).contains(&v)),
                "Music duration must be 1–300 seconds",
            ),
            (
                !self.steps.is_none_or(|v| (1..=100).contains(&v)),
                "Music diffusion steps must be 1–100",
            ),
            (
                !self
                    .guidance_scale
                    .is_none_or(|v| v.is_finite() && (0.0..=20.0).contains(&v)),
                "Music guidance must be 0–20",
            ),
            (
                !self
                    .offload
                    .as_deref()
                    .is_none_or(|v| matches!(v, "none" | "model" | "group")),
                "Music offload must be none, model or group",
            ),
        ] {
            if wrong {
                return Err(fail("invalid_config", message));
            }
        }
        Ok(())
    }
}

/// The longest clip a request may ask for, in seconds.
pub(crate) const LONGEST_SECONDS: f64 = 300.0;

/// A music request's size in seconds, and the request in the plan's words.
/// A request that sets no length is planned as the longest one may ask
/// for, since the pipeline chooses its own.
pub fn size(config: &MusicConfig) -> (u64, String) {
    match config.duration_seconds {
        Some(seconds) => {
            let seconds = seconds.ceil() as u64;
            (
                seconds,
                format!("a clip of {}", crate::clock::duration_words(seconds)),
            )
        }
        None => {
            let seconds = LONGEST_SECONDS as u64;
            (
                seconds,
                format!("a clip of up to {}", crate::clock::duration_words(seconds)),
            )
        }
    }
}

/// The longest description and lyrics, in bytes.
pub(crate) const LONGEST_TEXT_BYTES: usize = 16000;

/// The input of a music job on a model the Diffusers worker runs, each
/// field's default the model's saved settings.
pub fn input(
    model: &ModelRecord,
    settings: &crate::model_settings::ModelSettings,
    _: &Published,
) -> Option<Value> {
    if model.role != "music" || model.engine != "diffusers" {
        return None;
    }
    let mut properties = Map::new();
    properties.insert(
        "prompt".into(),
        json!({ "type": "string", "minLength": 1, "maxLength": LONGEST_TEXT_BYTES, "description": "The music: its genre, tempo, instruments, mood and vocals." }),
    );
    properties.insert(
        "seconds".into(),
        json!({ "type": "number", "minimum": 1, "maximum": LONGEST_SECONDS, "description": "The longest the music may run, in seconds." }),
    );
    properties.insert(
        "lyrics".into(),
        json!({ "type": "string", "maxLength": LONGEST_TEXT_BYTES, "description": "The words to sing, each section tag such as [verse] on its own line." }),
    );
    properties.insert(
        "seed".into(),
        json!({ "type": "integer", "minimum": 0, "maximum": u32::MAX }),
    );
    let mut schema = object(properties, &["prompt"], Map::new());
    let music = &settings.music;
    defaults(
        &mut schema,
        [
            ("seconds", music.duration_seconds.map(|v| json!(v))),
            ("seed", music.seed.map(|v| json!(v))),
        ],
    );
    Some(schema)
}

/// A music job's input, as the adapter's schema states it.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct MusicJob {
    prompt: String,
    seconds: Option<f64>,
    lyrics: Option<String>,
    seed: Option<u32>,
}

pub fn queue<'a>(
    state: &'a SharedState,
    requester: &'a str,
    model: &'a str,
    input: Value,
    priority: Priority,
) -> BoxFuture<'a, Result<String>> {
    Box::pin(async move {
        let job: MusicJob = typed(input)?;
        submit(
            state,
            requester,
            model,
            priority,
            job.lyrics.unwrap_or_default(),
            job.prompt,
            MusicConfig {
                duration_seconds: job.seconds,
                seed: job.seed,
                ..Default::default()
            },
        )
        .await
    })
}

pub async fn submit(
    state: &SharedState,
    requester: &str,
    model_id: &str,
    priority: Priority,
    lyrics: String,
    instructions: String,
    config: MusicConfig,
) -> Result<String> {
    if instructions.trim().is_empty() || instructions.len() > LONGEST_TEXT_BYTES {
        return Err(fail(
            "invalid_request",
            "Music instructions must contain 1–16000 bytes",
        ));
    }
    if lyrics.len() > LONGEST_TEXT_BYTES {
        return Err(fail("invalid_request", "Music lyrics exceed 16000 bytes"));
    }
    if lyrics.lines().any(|line| {
        line.starts_with('[')
            && line
                .split_once(']')
                .is_some_and(|(_, tail)| !tail.trim().is_empty())
    }) {
        return Err(fail(
            "invalid_request",
            "Put each music section tag on its own line, with lyrics on the following line",
        ));
    }
    {
        let _plan = state.residency.lock().await;
        let model = state
            .model(model_id)
            .ok_or_else(|| fail("model_unknown", format!("No model named {model_id}")))?;
        if model.role != "music" {
            return Err(fail("invalid_request", "This model makes no music"));
        }
        if model.engine != "diffusers" {
            return Err(fail(
                "invalid_request",
                format!(
                    "{} makes music only as a music job, on POST /control/renders",
                    state.label(&model)
                ),
            ));
        }
        if !crate::library::present(&model) {
            return Err(fail(
                "model_unavailable",
                format!("Download {model_id} before using it"),
            ));
        }
        state
            .engines
            .lock()
            .unwrap()
            .selected_binary(&model.engine)?;
        let config = state.resolved_settings(&model).music.with(&config);
        config.validate()?;
        state.renders.submit(Job::new(
            requester,
            model.id,
            instructions,
            Input::Music { lyrics, config },
            priority,
        ))
    }
}

/// Graphics memory the music worker takes beside the components it keeps
/// on the device: PyTorch's context and one component's activations.
const WORKING_MIB: u64 = 1536;

/// PyTorch's CUDA context, which its allocator does not count: the cap the
/// worker holds PyTorch to is the budget less this.
const CONTEXT_MIB: u64 = 512;

/// How the worker keeps components on the device within a budget, in MiB:
/// all of them where they fit, one whole component at a time where the
/// largest fits, else leaf by leaf.
fn offload_for(record: &crate::library::ModelRecord, budget_mib: u64) -> &'static str {
    let mut components: std::collections::BTreeMap<&str, u64> = Default::default();
    for file in &record.files {
        let component = file.path.split('/').next().unwrap_or(&file.path);
        *components.entry(component).or_insert(0) += file.size_bytes / (1024 * 1024);
    }
    let total: u64 = components.values().sum();
    let largest = components.values().copied().max().unwrap_or(0);
    if total + WORKING_MIB <= budget_mib {
        "none"
    } else if largest + WORKING_MIB <= budget_mib {
        "model"
    } else {
        "group"
    }
}

/// Runs a music job under the memory broker's grant. The worker holds
/// PyTorch to the graphics memory the grant gives, and where the person
/// chose no memory mode the Server chooses one that fits it; the worker's
/// memory is held to the grant's ceiling.
pub async fn generate(
    state: &SharedState,
    id: &str,
    model: &str,
    prompt: String,
    lyrics: String,
    mut config: MusicConfig,
    grant: &crate::state::Grant,
) -> Result<(Made, crate::memory::probe::Peak)> {
    let budget_mib = grant.budget_mib();
    let ceiling = grant.ceiling.clone();
    let record = state.model(model).context("Music model is missing")?;
    let spec = state
        .engines
        .lock()
        .unwrap()
        .selected_row(&record.engine)
        .context("Music runtime is missing")?
        .spec
        .clone();
    if let Some(budget) = budget_mib {
        if config.offload.is_none() {
            config.offload = Some(offload_for(&record, budget).to_owned());
        }
        tracing::info!(
            job_id = id,
            "music worker within {budget} MiB of graphics memory, memory mode {}",
            config.offload.as_deref().unwrap_or("group")
        );
    }
    let allocator_mib = budget_mib.map(|budget| budget.saturating_sub(CONTEXT_MIB));
    let request = serde_json::json!({"task": "music", "model": crate::library::dir(model), "prompt": prompt, "lyrics": lyrics, "config": config, "budgetMib": allocator_mib});
    let state = state.clone();
    let id = id.to_owned();
    let model = model.to_owned();
    let (wav, peak) = tokio::task::spawn_blocking(move || {
        crate::managed_python::generate(
            &spec,
            request,
            ceiling,
            || state.renders.cancelled(&id),
            |progress| state.renders.progress(&state, &id, progress),
            |phase| {
                tracing::info!(job_id = id, model, phase, "Music worker");
                state.renders.phase(&state, &id, phase);
            },
        )
    })
    .await??;
    Ok((
        Made::one(Output::written("music.wav", "audio/wav", &wav)?),
        peak,
    ))
}
