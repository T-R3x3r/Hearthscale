//! The daemon's settings, one JSON file under the data root. A missing file
//! is the defaults; a PATCH writes the merged set back.

use serde::{Deserialize, Serialize};

use crate::paths;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// How long a model a turn loaded stays resident after its last request.
    pub keep_alive_seconds: u64,
    /// How many models may be resident at once; the router's `--models-max`.
    pub max_loaded: u32,
    /// The RAM the engine keeps evicted prompt caches in, in MiB.
    pub cache_ram_mib: u32,
    /// How long a render waits for running turns before it yields its place.
    pub render_gate_seconds: u64,
    /// The `role: "vision"` model that describes images for a text-only
    /// chat model, or null.
    pub vision_model: Option<String>,
    /// Whether a generation request loads the model it names. With it off,
    /// a request for a model that is not resident is refused and the models
    /// this host serves are the ones a person loaded.
    pub jit: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            keep_alive_seconds: 600,
            max_loaded: 2,
            cache_ram_mib: 8192,
            render_gate_seconds: 120,
            vision_model: None,
            jit: true,
        }
    }
}

pub fn load() -> Settings {
    std::fs::read_to_string(paths::settings_file())
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

pub fn save(settings: &Settings) {
    if let Err(e) = std::fs::write(
        paths::settings_file(),
        serde_json::to_string_pretty(settings).expect("settings serialise"),
    ) {
        tracing::error!("writing settings.json failed: {e}");
    }
}
