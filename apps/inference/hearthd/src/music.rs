//! Music generation through the managed Diffusers runtime: the settings a
//! request may carry, the job it becomes on the render queue, and the
//! worker call that runs it.

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use crate::{
    fail::fail,
    render::{Input, Job},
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
                    .is_none_or(|v| v.is_finite() && (1.0..=300.0).contains(&v)),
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

pub async fn submit(
    state: &SharedState,
    model_id: &str,
    lyrics: String,
    instructions: String,
    config: MusicConfig,
) -> Result<String> {
    if instructions.trim().is_empty() || instructions.len() > 16000 {
        return Err(fail(
            "invalid_request",
            "Music instructions must contain 1–16000 bytes",
        ));
    }
    if lyrics.len() > 16000 {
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
        if model.role != "music" || model.engine != "diffusers" {
            return Err(fail("invalid_request", "This model has no music adapter"));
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
            model.id,
            instructions,
            Input::Music { lyrics, config },
        ))
    }
}

pub async fn generate(
    state: &SharedState,
    id: &str,
    model: &str,
    prompt: String,
    lyrics: String,
    config: MusicConfig,
) -> Result<Vec<u8>> {
    let record = state.model(model).context("Music model is missing")?;
    let spec = state
        .engines
        .lock()
        .unwrap()
        .selected_row(&record.engine)
        .context("Music runtime is missing")?
        .spec
        .clone();
    let request = serde_json::json!({"task": "music", "model": crate::library::dir(model), "prompt": prompt, "lyrics": lyrics, "config": config});
    let state = state.clone();
    let id = id.to_owned();
    let model = model.to_owned();
    tokio::task::spawn_blocking(move || {
        crate::managed_python::generate(
            &spec,
            request,
            || state.renders.cancelled(&id),
            |progress| state.renders.progress(&state, &id, progress),
            |phase| tracing::info!(job_id = id, model, phase, "Music worker"),
        )
    })
    .await?
}
