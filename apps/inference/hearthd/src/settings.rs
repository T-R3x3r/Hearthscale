//! The daemon's settings, one JSON file under the data root. A missing file
//! is the defaults; a PATCH writes the merged set back.

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use crate::paths;

#[derive(Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
pub struct Settings {
    /// How long a model a turn loaded stays resident after its last request.
    pub keep_alive_seconds: u64,
    /// How many models may be resident at once; the router's `--models-max`.
    pub max_loaded: u32,
    /// The RAM the engine keeps evicted prompt caches in, in MiB.
    pub cache_ram_mib: u32,
    /// How long a render waits for running turns before it yields its place.
    pub render_gate_seconds: u64,
    pub render_mode: RenderMode,
    pub fit_target_mib: u32,
    pub fit_min_context: u32,
    /// The model with vision support that describes images for a text-only
    /// chat model, or null.
    pub vision_model: Option<String>,
    /// Whether a generation request loads the model it names. With it off,
    /// a request for a model that is not resident is refused and the models
    /// this host serves are the ones a person loaded.
    pub jit: bool,
    pub verbose_logs: bool,
    pub redact_logs: bool,
}

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RenderMode {
    Parallel,
    Exclusive,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            keep_alive_seconds: 600,
            max_loaded: 2,
            cache_ram_mib: 8192,
            render_gate_seconds: 120,
            render_mode: RenderMode::Parallel,
            fit_target_mib: 1536,
            fit_min_context: 4096,
            vision_model: None,
            jit: true,
            verbose_logs: false,
            redact_logs: true,
        }
    }
}

impl Settings {
    pub fn validate(&self) -> Result<()> {
        for (wrong, message) in [
            (
                !(1..=128).contains(&self.max_loaded),
                "Models loaded at once must be 1 to 128",
            ),
            (
                self.fit_min_context == 0,
                "Minimum automatic context must be greater than zero",
            ),
            (
                self.render_gate_seconds == 0,
                "Render wait must be greater than zero",
            ),
        ] {
            if wrong {
                return Err(crate::fail::fail("invalid_config", message));
            }
        }
        if [
            self.cache_ram_mib,
            self.fit_min_context,
            self.fit_target_mib,
        ]
        .iter()
        .any(|value| *value > i32::MAX as u32)
        {
            return Err(crate::fail::fail(
                "invalid_config",
                "Runtime memory and context values must fit a signed 32-bit integer",
            ));
        }
        Ok(())
    }
}

pub fn load() -> Result<Settings> {
    match std::fs::read_to_string(paths::settings_file()) {
        Ok(text) => {
            let settings: Settings =
                serde_json::from_str(&text).context("Reading inference settings")?;
            settings.validate()?;
            Ok(settings)
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Settings::default()),
        Err(e) => Err(e.into()),
    }
}

pub fn save(settings: &Settings) -> Result<()> {
    let path = paths::settings_file();
    let temporary = path.with_extension("json.tmp");
    std::fs::write(&temporary, serde_json::to_vec_pretty(settings)?)?;
    std::fs::rename(temporary, path)?;
    Ok(())
}
