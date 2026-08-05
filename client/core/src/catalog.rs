//! Which models exist, and which one this Mac should run.
//!
//! **The catalog is fetched from the API**, at `GET /api/catalog`. It was
//! compiled into the binary until 2026-07-26 (decision 1 in
//! `docs/mvp/04-macos-client.md`, since reversed), which meant a new model
//! needed a client release to reach anyone.
//!
//! Three properties make that safe to depend on:
//!
//! 1. **The last good catalog is cached on disk.** `run()` asks for a
//!    recommendation on every start, not just the first, so a purely remote
//!    catalog would let an API outage stop a Mac that has been serving happily
//!    for weeks. The cache means an outage costs freshness, not availability.
//! 2. **Everything is re-validated on arrival** ([`Catalog::validate`]). The
//!    catalog names URLs the client downloads and hashes it trusts, so it is a
//!    security boundary. "It came from our own API" is not a reason to skip
//!    checking that a URL is `https` and a digest is 64 hex characters.
//! 3. **Nothing is shipped in the installer.** There is no embedded fallback,
//!    so there is exactly one copy of this list in the world and no way for a
//!    stale compiled-in one to quietly win.

use std::path::Path;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tokio::fs;

use crate::protocol::{InstalledModel, ToolSupport};

#[derive(Debug, thiserror::Error)]
pub enum CatalogError {
    #[error("catalog is not valid JSON: {0}")]
    Malformed(#[from] serde_json::Error),
    #[error("no model in the catalog fits {available_bytes} bytes of memory")]
    NothingFits { available_bytes: u64 },
    #[error("no model with id {0}")]
    UnknownModel(String),
    #[error("catalog from {source_name} is not usable: {problems}")]
    Invalid { source_name: String, problems: String },
    #[error("could not fetch the catalog from {url}: {source}")]
    Fetch { url: String, source: reqwest::Error },
    #[error("catalog request to {url} returned {status}")]
    Status { url: String, status: u16 },
    #[error("no catalog available: the API could not be reached and nothing is cached")]
    Unavailable,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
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
    /// `tool_support` comes from the running engine, not the catalog — the
    /// caller has probed the model actually in memory.
    pub fn to_installed(&self, tool_support: ToolSupport) -> InstalledModel {
        InstalledModel {
            id: self.id.clone(),
            name: self.name.clone(),
            tool_support,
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

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Catalog {
    pub version: u32,
    #[serde(default)]
    pub models: Vec<CatalogModel>,
}

impl Catalog {
    /// Every invariant the rest of the client assumes, checked against a
    /// catalog that arrived over the network.
    ///
    /// These used to be assertions in this module's tests, which was fine
    /// while the only catalog was compiled in and a violation could not
    /// survive CI. Now the data is remote, so the same rules have to hold at
    /// runtime — a bad or hostile catalog otherwise points the downloader at
    /// an arbitrary URL and tells it what hash to expect.
    ///
    /// Reports every problem at once. Finding out about a malformed digest
    /// only after fixing a bad URL, one redeploy at a time, is miserable.
    pub fn validate(&self, source_name: &str) -> Result<(), CatalogError> {
        let mut problems: Vec<String> = Vec::new();

        if self.models.is_empty() {
            // Parses fine, then strands every Mac on `NothingFits`, which
            // reads as "your Mac is too small" rather than "the list is empty".
            problems.push("contains no models".to_owned());
        }

        let mut seen: Vec<&str> = Vec::new();
        for model in &self.models {
            let id = model.id.as_str();
            if id.is_empty() {
                problems.push("a model has an empty id".to_owned());
            }
            if seen.contains(&id) {
                problems.push(format!("duplicate model id {id}"));
            }
            seen.push(id);

            // The id becomes a filename in the models directory.
            if id.contains('/') || id.contains('\\') || id.contains("..") {
                problems.push(format!("{id} is not safe to use as a filename"));
            }
            if model.name.is_empty() {
                problems.push(format!("{id} has an empty name"));
            }
            if !model.url.starts_with("https://") {
                problems.push(format!("{id} is not served over TLS"));
            }
            if model.sha256.len() != 64
                || !model.sha256.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
            {
                // download.rs compares digests as strings, so an uppercase or
                // truncated one fails every download with a mismatch rather
                // than being rejected here where the cause is obvious.
                problems.push(format!("{id} has a malformed sha256"));
            }
            if model.size_bytes == 0 {
                problems.push(format!("{id} has no size"));
            }
            if model.context_length == 0 {
                problems.push(format!("{id} has no context length"));
            }
            if model.min_memory_bytes <= model.size_bytes {
                problems.push(format!("{id} claims to fit in less memory than its weights occupy"));
            }
        }

        if problems.is_empty() {
            Ok(())
        } else {
            Err(CatalogError::Invalid {
                source_name: source_name.to_owned(),
                problems: problems.join("; "),
            })
        }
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

/// What the API sends back. The envelope matches the rest of `/api/*`.
#[derive(Debug, Deserialize)]
struct CatalogResponse {
    catalog: Catalog,
}

/// Fetches the catalog, with the last good one on disk as the safety net.
///
/// Deliberately not a trait. There used to be a `CatalogSource` trait here as
/// the seam for exactly this change; the change has now happened, and one
/// concrete loader with a fallback is easier to reason about than an
/// abstraction over a single implementation. Tests build a [`Catalog`]
/// directly and hand it to `Daemon::with_catalog`.
pub struct CatalogLoader {
    client: reqwest::Client,
    url: String,
    cache_path: std::path::PathBuf,
}

impl CatalogLoader {
    /// Short on purpose. This runs before the window appears, so a slow or
    /// captive network must not hold the app on a blank screen — after this
    /// long, whatever is cached is a better answer than waiting.
    const TIMEOUT: Duration = Duration::from_secs(10);

    pub fn new(url: impl Into<String>, cache_path: impl Into<std::path::PathBuf>) -> Self {
        Self { client: reqwest::Client::new(), url: url.into(), cache_path: cache_path.into() }
    }

    /// The network first, then the cache.
    ///
    /// A failed fetch is a warning rather than an error as long as something
    /// is cached, because the alternative — refusing to start because a
    /// catalog is a few hours stale — is a worse failure than the staleness.
    pub async fn load(&self) -> Result<Catalog, CatalogError> {
        match self.fetch().await {
            Ok(catalog) => {
                // Written after validation, so the cache can only ever hold a
                // catalog that was good when it arrived.
                if let Err(error) = self.write_cache(&catalog).await {
                    tracing::warn!(%error, "could not cache the catalog; continuing");
                }
                Ok(catalog)
            }
            Err(error) => {
                tracing::warn!(%error, "catalog fetch failed; falling back to the cached copy");
                match self.read_cache().await {
                    Some(catalog) => {
                        tracing::info!(path = %self.cache_path.display(), "using the cached catalog");
                        Ok(catalog)
                    }
                    // The original error is the useful one on a first run: it
                    // says the API could not be reached, not merely that no
                    // cache exists.
                    None if matches!(error, CatalogError::Invalid { .. }) => Err(error),
                    None => Err(CatalogError::Unavailable),
                }
            }
        }
    }

    async fn fetch(&self) -> Result<Catalog, CatalogError> {
        let response = self
            .client
            .get(&self.url)
            .timeout(Self::TIMEOUT)
            .send()
            .await
            .map_err(|source| CatalogError::Fetch { url: self.url.clone(), source })?;

        let status = response.status();
        if !status.is_success() {
            return Err(CatalogError::Status { url: self.url.clone(), status: status.as_u16() });
        }

        let body: CatalogResponse = response
            .json()
            .await
            .map_err(|source| CatalogError::Fetch { url: self.url.clone(), source })?;

        body.catalog.validate(&self.url)?;
        Ok(body.catalog)
    }

    async fn write_cache(&self, catalog: &Catalog) -> std::io::Result<()> {
        if let Some(parent) = self.cache_path.parent() {
            fs::create_dir_all(parent).await?;
        }
        // Via a temporary file: a half-written cache from a crash mid-write
        // would be indistinguishable from a corrupt one on the next start.
        let temporary = self.cache_path.with_extension("json.tmp");
        fs::write(&temporary, serde_json::to_vec_pretty(catalog)?).await?;
        fs::rename(&temporary, &self.cache_path).await
    }

    /// `None` for every failure — missing, unreadable, corrupt or no longer
    /// valid. A cache is an optimisation, so anything wrong with it means
    /// "there isn't one", never an error of its own.
    async fn read_cache(&self) -> Option<Catalog> {
        let raw = fs::read(&self.cache_path).await.ok()?;
        let catalog: Catalog = serde_json::from_slice(&raw).ok()?;
        match catalog.validate("the cached catalog") {
            Ok(()) => Some(catalog),
            Err(error) => {
                tracing::warn!(%error, "ignoring the cached catalog");
                None
            }
        }
    }

    /// Only for tests and `hearthd`, which both need to read a cache without
    /// touching the network.
    pub async fn cached_only(cache_path: &Path) -> Option<Catalog> {
        Self::new(String::new(), cache_path).read_cache().await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const GIB: u64 = 1024 * 1024 * 1024;

    fn model(id: &str, min_memory: u64, size: u64) -> CatalogModel {
        CatalogModel {
            id: id.to_owned(),
            name: format!("Model {id}"),
            quant: "Q4_K_M".to_owned(),
            context_length: 32_768,
            size_bytes: size,
            sha256: "a".repeat(64),
            url: format!("https://example.invalid/{id}.gguf"),
            min_memory_bytes: min_memory,
        }
    }

    /// The same three tiers the API serves, built here so the suite stays
    /// hermetic — nothing should reach the network to find out which model a
    /// 10 GB GPU is offered. Floors are *inference memory* (VRAM, or a share
    /// of unified memory), matching `catalog-data.ts`.
    fn catalog() -> Catalog {
        Catalog {
            version: 1,
            models: vec![
                model("qwen3-4b-q4_k_m", 6 * GIB, 2_497_280_256),
                model("qwen2.5-7b-instruct-q4_k_m", 8 * GIB, 4_683_074_240),
                model("qwen2.5-14b-instruct-q4_k_m", 24 * GIB, 8_988_110_976),
            ],
        }
    }

    /// The tier boundaries are the whole point of the catalog, so they are
    /// asserted exactly — including one byte either side of each threshold.
    #[test]
    fn recommends_the_largest_model_that_fits() {
        let catalog = catalog();

        let cases: [(u64, &str); 8] = [
            (6 * GIB, "qwen3-4b-q4_k_m"),
            (8 * GIB - 1, "qwen3-4b-q4_k_m"),
            (8 * GIB, "qwen2.5-7b-instruct-q4_k_m"),
            (10 * GIB, "qwen2.5-7b-instruct-q4_k_m"), // an RTX 3080
            (24 * GIB - 1, "qwen2.5-7b-instruct-q4_k_m"),
            (24 * GIB, "qwen2.5-14b-instruct-q4_k_m"),
            (64 * GIB, "qwen2.5-14b-instruct-q4_k_m"),
            (128 * GIB, "qwen2.5-14b-instruct-q4_k_m"),
        ];

        for (memory, expected) in cases {
            let model = catalog
                .recommend(memory)
                .unwrap_or_else(|err| panic!("{memory} bytes should get a recommendation: {err}"));
            assert_eq!(model.id, expected, "wrong recommendation for {memory} bytes");
        }
    }

    #[test]
    fn refuses_to_recommend_when_nothing_fits() {
        let err = catalog().recommend(4 * GIB).expect_err("4 GiB fits nothing we ship");
        assert!(matches!(err, CatalogError::NothingFits { .. }));
    }

    #[test]
    fn recommendation_ignores_catalog_order() {
        let reversed = Catalog { version: 1, models: catalog().models.into_iter().rev().collect() };
        assert_eq!(reversed.recommend(16 * GIB).unwrap().id, "qwen2.5-7b-instruct-q4_k_m");
    }

    #[test]
    fn installed_shape_carries_the_optional_fields() {
        let model = catalog()
            .require("qwen2.5-7b-instruct-q4_k_m")
            .unwrap()
            .to_installed(ToolSupport::Native);
        assert_eq!(model.context_length, Some(32_768));
        assert!(model.size_bytes.is_some());
        assert_eq!(model.tool_support, ToolSupport::Native);
    }

    #[test]
    fn unknown_model_is_an_error_not_a_panic() {
        assert!(matches!(
            catalog().require("llama-99b"),
            Err(CatalogError::UnknownModel(id)) if id == "llama-99b"
        ));
    }

    #[test]
    fn a_well_formed_catalog_validates() {
        catalog().validate("test").expect("the shape the API serves must pass");
    }

    /// Each of these used to be a test-only assertion over the compiled-in
    /// file. Now the data arrives over the network, so each is a rule enforced
    /// at runtime — and each one, unenforced, is a way for a bad or hostile
    /// catalog to reach the downloader.
    /// A named way to break one entry, so the table below reads as a list of
    /// attacks rather than as a type signature.
    type Corruption = (&'static str, fn(&mut CatalogModel));

    #[test]
    fn rejects_a_catalog_that_could_do_harm() {
        let cases: [Corruption; 6] = [
            ("plaintext url", |m| m.url = "http://example.invalid/x.gguf".to_owned()),
            ("uppercase digest", |m| m.sha256 = "A".repeat(64)),
            ("truncated digest", |m| m.sha256 = "abc".to_owned()),
            ("path traversal in the id", |m| m.id = "../../etc/passwd".to_owned()),
            ("zero size", |m| m.size_bytes = 0),
            ("weights larger than the memory claimed", |m| m.min_memory_bytes = m.size_bytes),
        ];

        for (name, break_it) in cases {
            let mut catalog = catalog();
            break_it(&mut catalog.models[0]);
            assert!(catalog.validate("test").is_err(), "a catalog with a {name} must be rejected",);
        }
    }

    #[test]
    fn rejects_an_empty_catalog() {
        // Parses fine, and then every Mac is told nothing fits it.
        let empty = Catalog { version: 1, models: Vec::new() };
        assert!(empty.validate("test").is_err());
    }

    #[test]
    fn rejects_duplicate_ids() {
        let mut catalog = catalog();
        catalog.models[1].id = catalog.models[0].id.clone();
        assert!(catalog.validate("test").is_err());
    }

    /// Every problem at once, so a broken catalog takes one round trip to fix
    /// rather than one redeploy per mistake.
    #[test]
    fn reports_every_problem_together() {
        let mut catalog = catalog();
        catalog.models[0].url = "http://example.invalid/x.gguf".to_owned();
        catalog.models[1].sha256 = "nope".to_owned();

        let Err(CatalogError::Invalid { problems, .. }) = catalog.validate("test") else {
            panic!("expected an Invalid error");
        };
        assert!(problems.contains("not served over TLS"), "{problems}");
        assert!(problems.contains("malformed sha256"), "{problems}");
    }
}
