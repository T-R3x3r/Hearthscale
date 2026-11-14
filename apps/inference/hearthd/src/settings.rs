//! The daemon's settings, one JSON file under the data root. A missing file
//! is the defaults; a PATCH writes the merged set back. A memory setting
//! left empty is sized by the Server.

use std::path::PathBuf;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use crate::paths;

#[derive(Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
pub struct Settings {
    /// How long a model a turn loaded stays resident after its last request.
    pub keep_alive_seconds: u64,
    /// The most models resident at once; empty lets memory decide.
    pub max_loaded: Option<u32>,
    /// The most RAM one model may keep processed prompts in, in MiB; empty
    /// gives it half of the system memory left once it is loaded.
    pub cache_ram_mib: Option<u32>,
    /// How long a render waits for running turns before it yields its place.
    pub render_gate_seconds: u64,
    pub render_mode: RenderMode,
    /// Graphics memory kept free on each device for other programs, in MiB.
    pub reserve_mib: Option<u32>,
    /// The most graphics memory models may take on one device, in MiB.
    pub device_limit_mib: Option<u32>,
    /// The most system memory models may take, in MiB.
    pub system_limit_mib: Option<u32>,
    /// Models may take all of the computer's memory: nothing is kept free and
    /// no limit above applies.
    pub all_memory: bool,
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
    /// Whether a runtime on a default build moves to the faster build the
    /// engine set names for the device's graphics card once setup is done.
    pub upgrade_runtimes: bool,
    /// Where the models live; empty is the folder in the data root. Only a
    /// move of the models (`models_folder`) changes it.
    pub models_folder: Option<PathBuf>,
}

/// How the jobs that compute on a graphics device share the computer with
/// language models.
#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RenderMode {
    /// The memory broker gives each job a budget beside the loaded models.
    Automatic,
    /// A job waits for running turns and unloads every language model.
    Exclusive,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            keep_alive_seconds: 600,
            max_loaded: None,
            cache_ram_mib: None,
            render_gate_seconds: 120,
            render_mode: RenderMode::Automatic,
            reserve_mib: None,
            device_limit_mib: None,
            system_limit_mib: None,
            all_memory: false,
            fit_min_context: 4096,
            vision_model: None,
            jit: true,
            verbose_logs: false,
            redact_logs: true,
            upgrade_runtimes: true,
            models_folder: None,
        }
    }
}

impl Settings {
    pub fn validate(&self) -> Result<()> {
        for (wrong, message) in [
            (
                self.max_loaded.is_some_and(|n| !(1..=128).contains(&n)),
                "Models loaded at once must be 1 to 128",
            ),
            (
                self.device_limit_mib == Some(0) || self.system_limit_mib == Some(0),
                "A memory limit must be greater than zero",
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
            Some(self.fit_min_context),
            self.reserve_mib,
            self.device_limit_mib,
            self.system_limit_mib,
        ]
        .iter()
        .flatten()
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

/// Writes the settings a person changed from the defaults; a missing key
/// reads as its default, so a default a later release changes applies.
pub fn save(settings: &Settings) -> Result<()> {
    let defaults = serde_json::to_value(Settings::default())?;
    let mut value = serde_json::to_value(settings)?;
    if let Some(object) = value.as_object_mut() {
        object.retain(|key, v| defaults.get(key) != Some(v));
    }
    crate::atomic::write_json(&paths::settings_file(), &value)
}
