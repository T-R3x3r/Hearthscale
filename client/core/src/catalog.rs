//! Which models exist, and which one this Mac should run.
//!
//! The catalog is compiled in (`catalog.json`) — decision 1 in
//! `docs/mvp/04-macos-client.md`. No endpoint serves one, the MVP ships three
//! models, and an API for that would be infrastructure without a user. The
//! accepted cost is that a new model needs a client release.
//!
//! [`CatalogSource`] is the seam where a remote catalog would arrive later, so
//! callers never learn where the list came from.

use serde::Deserialize;

use crate::protocol::InstalledModel;

/// Raw catalog, as embedded at build time.
const EMBEDDED: &str = include_str!("catalog.json");

#[derive(Debug, thiserror::Error)]
pub enum CatalogError {
    #[error("catalog is not valid JSON: {0}")]
    Malformed(#[from] serde_json::Error),
    #[error("no model in the catalog fits {available_bytes} bytes of memory")]
    NothingFits { available_bytes: u64 },
    #[error("no model with id {0}")]
    UnknownModel(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogModel {
    /// Wire identifier — what `inference.request.model` carries and what the
    /// web app's picker shows as the value.
    pub id: String,
    pub name: String,
    pub quant: String,
    pub context_length: u32,
    /// Exact byte length of the download; the downloader treats a mismatch as
    /// a failure rather than a warning.
    pub size_bytes: u64,
    pub sha256: String,
    pub url: String,
    /// Least unified memory this model is usable on. The weights are roughly
    /// half of it — the rest is the KV cache at full context plus whatever
    /// macOS and the user's browser are already holding.
    pub min_memory_bytes: u64,
}

impl CatalogModel {
    /// The subset of a catalog entry that goes over the wire in `device.hello`.
    pub fn to_installed(&self) -> InstalledModel {
        InstalledModel {
            id: self.id.clone(),
            name: self.name.clone(),
            context_length: Some(self.context_length),
            size_bytes: Some(self.size_bytes),
        }
    }

    /// Local filename. Derived from the id so two catalog entries can never
    /// collide in the models directory.
    pub fn file_name(&self) -> String {
        format!("{}.gguf", self.id)
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct Catalog {
    pub version: u32,
    #[serde(default)]
    pub models: Vec<CatalogModel>,
}

/// Where a catalog comes from. Only [`Catalog::embedded`] implements it today;
/// a remote source is post-MVP and slots in here.
pub trait CatalogSource: Send + Sync {
    fn catalog(&self) -> Result<Catalog, CatalogError>;
}

impl Catalog {
    pub fn embedded() -> Result<Self, CatalogError> {
        Ok(serde_json::from_str(EMBEDDED)?)
    }

    pub fn get(&self, id: &str) -> Option<&CatalogModel> {
        self.models.iter().find(|model| model.id == id)
    }

    pub fn require(&self, id: &str) -> Result<&CatalogModel, CatalogError> {
        self.get(id).ok_or_else(|| CatalogError::UnknownModel(id.to_owned()))
    }

    /// The largest model this machine can run.
    ///
    /// Ordering is by `min_memory_bytes` rather than by catalog position, so
    /// adding an entry out of order cannot silently change what a given Mac is
    /// offered.
    pub fn recommend(&self, memory_bytes: u64) -> Result<&CatalogModel, CatalogError> {
        self.models
            .iter()
            .filter(|model| model.min_memory_bytes <= memory_bytes)
            .max_by_key(|model| model.min_memory_bytes)
            .ok_or(CatalogError::NothingFits { available_bytes: memory_bytes })
    }
}

/// The compiled-in catalog as a [`CatalogSource`].
#[derive(Debug, Default, Clone, Copy)]
pub struct EmbeddedCatalog;

impl CatalogSource for EmbeddedCatalog {
    fn catalog(&self) -> Result<Catalog, CatalogError> {
        Catalog::embedded()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const GIB: u64 = 1024 * 1024 * 1024;

    fn catalog() -> Catalog {
        Catalog::embedded().expect("the embedded catalog must parse — it ships in the binary")
    }

    #[test]
    fn embedded_catalog_is_well_formed() {
        let catalog = catalog();
        assert_eq!(catalog.version, 1);
        assert!(!catalog.models.is_empty());

        for model in &catalog.models {
            assert!(!model.id.is_empty(), "id feeds installedModelSchema, which requires min(1)");
            assert!(!model.name.is_empty());
            assert_eq!(model.sha256.len(), 64, "{} has a malformed sha256", model.id);
            assert!(
                model.sha256.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()),
                "{} sha256 must be lowercase hex — download.rs compares strings",
                model.id
            );
            assert!(model.url.starts_with("https://"), "{} must download over TLS", model.id);
            assert!(model.size_bytes > 0);
            assert!(
                model.min_memory_bytes > model.size_bytes,
                "{} claims to fit in less memory than the weights occupy",
                model.id
            );
        }
    }

    #[test]
    fn model_ids_are_unique() {
        let catalog = catalog();
        let mut ids: Vec<&str> = catalog.models.iter().map(|m| m.id.as_str()).collect();
        ids.sort_unstable();
        let count = ids.len();
        ids.dedup();
        assert_eq!(ids.len(), count, "duplicate model id in the catalog");
    }

    /// The tier boundaries are the whole point of the catalog, so they are
    /// asserted exactly — including one byte either side of each threshold.
    #[test]
    fn recommends_the_largest_model_that_fits() {
        let catalog = catalog();

        let cases: [(u64, &str); 8] = [
            (8 * GIB, "qwen3-4b-q4_k_m"),
            (16 * GIB - 1, "qwen3-4b-q4_k_m"),
            (16 * GIB, "qwen3-8b-q4_k_m"),
            (24 * GIB, "qwen3-8b-q4_k_m"),
            (32 * GIB - 1, "qwen3-8b-q4_k_m"),
            (32 * GIB, "qwen3-14b-q4_k_m"),
            (64 * GIB, "qwen3-14b-q4_k_m"),
            (128 * GIB, "qwen3-14b-q4_k_m"),
        ];

        for (memory, expected) in cases {
            let model = catalog.recommend(memory).unwrap_or_else(|err| {
                panic!("{memory} bytes should get a recommendation: {err}")
            });
            assert_eq!(model.id, expected, "wrong recommendation for {memory} bytes");
        }
    }

    #[test]
    fn refuses_to_recommend_when_nothing_fits() {
        let catalog = catalog();
        let err = catalog.recommend(4 * GIB).expect_err("4 GiB fits nothing we ship");
        assert!(matches!(err, CatalogError::NothingFits { .. }));
    }

    #[test]
    fn recommendation_ignores_catalog_order() {
        // Same three tiers, listed largest-first.
        let reversed = Catalog {
            version: 1,
            models: catalog().models.into_iter().rev().collect(),
        };
        assert_eq!(reversed.recommend(16 * GIB).unwrap().id, "qwen3-8b-q4_k_m");
    }

    #[test]
    fn installed_shape_carries_the_optional_fields() {
        let model = catalog().require("qwen3-8b-q4_k_m").unwrap().to_installed();
        assert_eq!(model.name, "Qwen3 8B");
        assert_eq!(model.context_length, Some(32_768));
        assert!(model.size_bytes.is_some());
    }

    #[test]
    fn unknown_model_is_an_error_not_a_panic() {
        assert!(matches!(
            catalog().require("llama-99b"),
            Err(CatalogError::UnknownModel(id)) if id == "llama-99b"
        ));
    }
}
