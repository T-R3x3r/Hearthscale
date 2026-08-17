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

/// An OpenAI-compatible cloud upstream a plugin declares. The key is never
/// in the manifest: the user delivers it to /control/provider/key and it
/// lives in this machine's OS keychain under `key_ref`.
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderDecl {
    pub id: String,
    pub base_url: String,
    pub key_ref: String,
    pub models: Vec<String>,
}

/// A plugin's manifest, reduced to what the inference plane consumes: the
/// models and providers it declares. Everything else belongs to the apps.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PluginManifestFile {
    id: String,
    #[serde(default)]
    models: Vec<PluginModelEntry>,
    #[serde(default)]
    providers: Vec<ProviderDecl>,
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

/// The enabled plugin ids, from the machine-shared plugins.json that
/// lives beside the plugins folder.
pub fn enabled_plugins(plugins_dir: &std::path::Path) -> Vec<String> {
    plugins_dir
        .parent()
        .and_then(|shared| std::fs::read_to_string(shared.join("plugins.json")).ok())
        .and_then(|text| {
            serde_json::from_str::<serde_json::Value>(text.trim_start_matches('\u{feff}')).ok()
        })
        .and_then(|v| serde_json::from_value(v.get("enabled")?.clone()).ok())
        .unwrap_or_default()
}

/// Models and providers declared by installed plugins. Models are
/// namespaced `plugin:<id>/<model>`, provider models `cloud:<provider>/<model>`;
/// neither is ever a router target. A folder that fails to parse is
/// reported and skipped.
pub fn plugin_extensions(
    plugins_dir: &std::path::Path,
) -> (Vec<ManifestModel>, Vec<ProviderDecl>) {
    let Ok(folders) = std::fs::read_dir(plugins_dir) else {
        return (Vec::new(), Vec::new());
    };
    // Only enabled plugins contribute.
    let enabled = enabled_plugins(plugins_dir);
    let mut models = Vec::new();
    let mut providers = Vec::new();
    for folder in folders.flatten() {
        if !enabled.iter().any(|id| folder.file_name().to_str() == Some(id)) {
            continue;
        }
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
        providers.extend(parsed.providers);
    }
    (models, providers)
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
                    location: None,
                })
                .collect(),
        }
    }
}
