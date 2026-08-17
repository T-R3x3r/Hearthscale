//! The dev bundle manifest, embedded at compile time. Real tier bundles
//! become centrally updated downloads later; the embedded one is the
//! placeholder dev bundle, not a tier decision.

use serde::Deserialize;

use crate::contract::{ModelInfo, TierBundle};

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub tier: String,
    pub version: String,
    pub models: Vec<ManifestModel>,
}

#[derive(Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Engine {
    Llama,
    Sd,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestModel {
    pub id: String,
    /// Human name shown in every surface; the id stays the API handle.
    pub name: String,
    pub role: String,
    pub engine: Engine,
    pub tool_call_format: String,
    pub context_length: u32,
    pub file: String,
    pub url: String,
    pub sha256: String,
    pub size_bytes: u64,
    /// Estimated total VRAM at load (weights + KV cache + compute buffers);
    /// the residency planner budgets with this, it is not measured.
    pub vram_bytes: u64,
}

pub fn load() -> Manifest {
    serde_json::from_str(include_str!("../manifest.json")).expect("embedded manifest is valid")
}

/// A plugin's manifest, reduced to what the inference plane consumes: the
/// models it declares. Everything else in the file belongs to the apps.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PluginManifestFile {
    id: String,
    #[serde(default)]
    models: Vec<PluginModelEntry>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PluginModelEntry {
    id: String,
    url: String,
    sha256: String,
    bytes: u64,
    engine: String,
    context_length: u32,
    vram_bytes: u64,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    tool_call_format: Option<String>,
}

/// Models declared by installed plugins, namespaced `plugin:<id>/<model>`.
/// They are never router targets; only the declaring plugin's harnesses
/// request them. A folder that fails to parse is reported and skipped.
pub fn plugin_models(plugins_dir: &std::path::Path) -> Vec<ManifestModel> {
    let Ok(folders) = std::fs::read_dir(plugins_dir) else {
        return Vec::new();
    };
    let mut models = Vec::new();
    for folder in folders.flatten() {
        let path = folder.path().join("manifest.json");
        let Ok(text) = std::fs::read_to_string(&path) else {
            continue;
        };
        let parsed: PluginManifestFile =
            match serde_json::from_str(text.trim_start_matches('\u{feff}')) {
                Ok(parsed) => parsed,
                Err(e) => {
                    tracing::warn!("plugin manifest {}: {e}", path.display());
                    continue;
                }
            };
        for m in parsed.models {
            let engine = match m.engine.as_str() {
                "llama" | "llama-server" => Engine::Llama,
                "sd" | "stable-diffusion" => Engine::Sd,
                other => {
                    tracing::warn!("plugin {}: unknown engine \"{other}\"", parsed.id);
                    continue;
                }
            };
            // The stored file keeps the URL's extension so engine tooling
            // that inspects names still recognizes the format.
            let extension = m.url.rsplit('/').next().and_then(|f| f.rsplit_once('.')).map(|(_, e)| e);
            let file = match extension {
                Some(e) => format!("plugin-{}-{}.{e}", parsed.id, m.id),
                None => format!("plugin-{}-{}", parsed.id, m.id),
            };
            models.push(ManifestModel {
                id: format!("plugin:{}/{}", parsed.id, m.id),
                name: m.name.unwrap_or_else(|| format!("{} · {}", parsed.id, m.id)),
                role: "plugin".to_string(),
                engine,
                tool_call_format: m.tool_call_format.unwrap_or_else(|| "none".to_string()),
                context_length: m.context_length,
                file,
                url: m.url,
                sha256: m.sha256,
                size_bytes: m.bytes,
                vram_bytes: m.vram_bytes,
            });
        }
    }
    models
}

impl Manifest {
    pub fn model(&self, id: &str) -> Option<&ManifestModel> {
        self.models.iter().find(|m| m.id == id)
    }

    pub fn bundle(&self) -> TierBundle {
        TierBundle {
            tier: self.tier.clone(),
            version: self.version.clone(),
            models: self
                .models
                .iter()
                .map(|m| ModelInfo {
                    id: m.id.clone(),
                    name: m.name.clone(),
                    role: m.role.clone(),
                    tool_call_format: m.tool_call_format.clone(),
                    context_length: m.context_length,
                })
                .collect(),
        }
    }
}
