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
