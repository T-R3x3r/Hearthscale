//! The model library on disk: `<data>/models/<publisher>/<model>/` holds a
//! model's files beside its `model.json`, which is the row and its
//! defaults. The release's `catalog.json` in the bundle root names the
//! curated set; a curated row whose files have not landed is a row all the
//! same, so a surface can offer the download.

use std::collections::BTreeMap;
use std::path::PathBuf;

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};

use crate::paths;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelFile {
    pub path: String,
    /// `weights`, `projector` or `shard`.
    pub part: String,
    pub size_bytes: u64,
    pub sha256: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Source {
    #[serde(rename = "type")]
    pub kind: String,
    pub repo: String,
    pub revision: String,
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Capabilities {
    pub vision: bool,
    pub tools: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reasoning: Option<String>,
}

/// The catalogue's own load settings for a model: the layer under the
/// user's per-model default and above the engine's own defaults.
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Defaults {
    pub load: crate::load::LoadConfig,
}

/// One model as `model.json` records it.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelRecord {
    /// `<publisher>/<model>`, which is also the folder path.
    pub id: String,
    pub name: String,
    pub publisher: String,
    /// `chat`, `utility`, `vision` or `image`.
    pub role: String,
    pub engine: String,
    pub format: String,
    pub quantization: String,
    pub files: Vec<ModelFile>,
    pub source: Source,
    /// What the weights support, read from the file's own metadata.
    #[serde(default)]
    pub max_context_length: Option<u32>,
    /// The raw parameter count the file states, or null.
    #[serde(default)]
    pub params: Option<u64>,
    #[serde(default)]
    pub capabilities: Capabilities,
    #[serde(default)]
    pub defaults: Defaults,
    #[serde(default)]
    pub pinned: bool,
    #[serde(default)]
    pub added_at: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub catalog_version: String,
    /// Tier name → the curated ids a machine of that size is offered,
    /// which is what its first run downloads.
    pub tiers: BTreeMap<String, Vec<String>>,
    pub models: Vec<ModelRecord>,
}

pub fn catalog() -> Result<Catalog> {
    let path = paths::catalog_file();
    let text = std::fs::read_to_string(&path)
        .with_context(|| format!("reading the catalogue at {}", path.display()))?;
    serde_json::from_str(&text).with_context(|| format!("parsing {}", path.display()))
}

pub fn dir(id: &str) -> PathBuf {
    let mut dir = paths::models_dir();
    for segment in id.split('/') {
        dir.push(segment);
    }
    dir
}

pub fn file_path(id: &str, file: &ModelFile) -> PathBuf {
    dir(id).join(&file.path)
}

fn record_file(id: &str) -> PathBuf {
    dir(id).join("model.json")
}

/// The URL a file is fetched from, derived from the record's source.
pub fn file_url(record: &ModelRecord, file: &ModelFile) -> Result<String> {
    match record.source.kind.as_str() {
        "huggingface" => Ok(format!(
            "https://huggingface.co/{}/resolve/{}/{}",
            record.source.repo, record.source.revision, file.path
        )),
        other => bail!("source type {other} has no download rule"),
    }
}

/// Whether every file of the record is on disk.
pub fn present(record: &ModelRecord) -> bool {
    record
        .files
        .iter()
        .all(|f| file_path(&record.id, f).exists())
}

/// The weights file: the first shard of a shard set, or the one `weights`
/// part.
pub fn weights_path(record: &ModelRecord) -> Option<PathBuf> {
    record
        .files
        .iter()
        .find(|f| f.part == "weights" || f.part == "shard")
        .map(|f| file_path(&record.id, f))
}

pub fn projector_path(record: &ModelRecord) -> Option<PathBuf> {
    record
        .files
        .iter()
        .find(|f| f.part == "projector")
        .map(|f| file_path(&record.id, f))
}

/// Writes `model.json` for a record whose files are on disk, with the
/// numbers a GGUF states about itself filled in from the file.
pub fn write_record(mut record: ModelRecord) -> Result<ModelRecord> {
    if record.format == "gguf" {
        if let Some(weights) = weights_path(&record) {
            let info = crate::gguf::inspect(&weights)?;
            record.max_context_length = info.context_length;
            record.params = Some(info.params);
        }
    }
    if record.added_at == 0 {
        record.added_at = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
    }
    std::fs::create_dir_all(dir(&record.id))?;
    std::fs::write(
        record_file(&record.id),
        serde_json::to_string_pretty(&record).expect("record serialises"),
    )?;
    Ok(record)
}

/// Every `model.json` under the models directory.
pub fn scan() -> Vec<ModelRecord> {
    let mut out = Vec::new();
    let root = paths::models_dir();
    let Ok(publishers) = std::fs::read_dir(&root) else {
        return out;
    };
    for publisher in publishers.flatten() {
        let Ok(models) = std::fs::read_dir(publisher.path()) else {
            continue;
        };
        for model in models.flatten() {
            let path = model.path().join("model.json");
            let Ok(text) = std::fs::read_to_string(&path) else {
                continue;
            };
            // A record written by hand on Windows often starts with a byte
            // order mark, which is not JSON.
            match serde_json::from_str::<ModelRecord>(text.trim_start_matches('\u{feff}')) {
                Ok(record) => out.push(record),
                Err(e) => tracing::warn!("{}: {e}", path.display()),
            }
        }
    }
    out
}

/// The library as the daemon sees it: the catalogue's rows, each replaced
/// by its `model.json` where one is on disk, then every record on disk the
/// catalogue does not name. A curated row whose files are present but
/// which has no record yet gets one written.
pub fn load(catalog: &Catalog) -> Vec<ModelRecord> {
    let on_disk = scan();
    let mut rows: Vec<ModelRecord> = Vec::new();
    for curated in &catalog.models {
        match on_disk.iter().find(|r| r.id == curated.id) {
            Some(record) => rows.push(record.clone()),
            None if present(curated) => match write_record(curated.clone()) {
                Ok(record) => rows.push(record),
                Err(e) => {
                    tracing::warn!("{}: {e:#}", curated.id);
                    rows.push(curated.clone());
                }
            },
            None => rows.push(curated.clone()),
        }
    }
    for record in on_disk {
        if !rows.iter().any(|r| r.id == record.id) {
            rows.push(record);
        }
    }
    rows
}

pub fn part_path(file: &ModelFile) -> PathBuf {
    paths::partial_dir().join(format!("{}.part", file.sha256))
}
