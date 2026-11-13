//! Model records and directory-bound assets live in `<models>/<publisher>/<model>/`.
//! Standalone shared weights live in `<models>/.shared`, addressed by checksum.
//! The rows of the answer Hearthscale's api gave for this computer are the
//! offers; an offer whose files have not landed is a row all the same, so a
//! surface can offer the download.

use std::path::PathBuf;

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};

use crate::paths;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelFile {
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub shared: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source: Option<Source>,
    pub path: String,
    /// `weights`, `projector` or `shard`.
    pub part: String,
    pub size_bytes: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sha256: Option<String>,
    /// Where the file lies outside the library, in another app's folder:
    /// the Server reads it in place and never writes or removes it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub at: Option<PathBuf>,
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
    pub tasks: Vec<String>,
    pub vision: bool,
    pub tools: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reasoning: Option<String>,
    /// What a transcription model's card states, with what its file states
    /// over it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub speech: Option<crate::contract::SpeechFacts>,
    /// What a present GGUF's chat template does with a request's thinking,
    /// read again at each load of the library.
    #[serde(skip)]
    pub thinking: crate::thinking::Thinking,
}

impl Capabilities {
    /// Whether the model's chat template can think.
    pub fn thinks(&self) -> bool {
        self.reasoning
            .as_deref()
            .is_some_and(|value| value != "off")
    }
}

pub type Defaults = crate::model_settings::ModelSettings;

/// One model as `model.json` records it.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelRecord {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub installation: Option<Installation>,
    /// `<publisher>/<model>`, which is also the folder path.
    pub id: String,
    pub name: String,
    pub publisher: String,
    /// The task served by the engine adapter.
    #[serde(deserialize_with = "crate::contract::deserialize_catalog_role")]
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
    /// What the model spec in an audio.cpp model's GGUF header states.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spec: Option<crate::audiocpp::Spec>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub triggers: Vec<String>,
    #[serde(default)]
    pub added_at: u64,
    /// The family a present stable-diffusion.cpp model's main weights hold.
    #[serde(skip)]
    pub family: Option<&'static crate::diffusion_families::Family>,
    /// The licence the recommendation states.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub license: Option<crate::contract::ModelLicense>,
    /// Whose artwork the recommendation says the model wears.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub identity: Option<crate::contract::ModelIdentity>,
    /// How the recommendation writes an embedding model's inputs.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub embedding: Option<crate::contract::Embedding>,
    /// The bytes of the newer files the recommendation names for a model on
    /// disk.
    #[serde(skip)]
    pub newer_bytes: Option<u64>,
}

/// Identities of the approved selection and its verified output, committed with the record.
#[derive(Clone, Serialize, Deserialize)]
pub struct Installation {
    input: String,
    output: String,
}

/// The selected assets and provenance, independent of storage placement and metadata enrichment.
pub fn installation_identity(model: &ModelRecord) -> String {
    use sha2::{Digest, Sha256};
    let mut files: Vec<_> = model
        .files
        .iter()
        .map(|file| {
            (
                &file.path,
                &file.part,
                file.size_bytes,
                &file.sha256,
                file.source.as_ref().unwrap_or(&model.source),
                &file.at,
            )
        })
        .collect();
    files.sort_by(|a, b| a.0.cmp(b.0));
    let bytes = serde_json::to_vec(&(
        &model.id,
        &model.engine,
        &model.format,
        &model.role,
        &model.source,
        files,
    ))
    .expect("an installation identity serialises");
    hex::encode(Sha256::digest(bytes))
}

pub fn committed(model: &ModelRecord) -> bool {
    std::fs::read(record_file(&model.id))
        .ok()
        .and_then(|bytes| serde_json::from_slice::<ModelRecord>(&bytes).ok())
        .is_some_and(|installed| {
            let output = installation_identity(&installed);
            let input = installation_identity(model);
            (output == input
                || installed
                    .installation
                    .as_ref()
                    .is_some_and(|receipt| receipt.input == input && receipt.output == output))
                && validate(&installed).is_ok()
                && present(&installed)
        })
}

pub fn dir(id: &str) -> PathBuf {
    let mut dir = paths::models_dir();
    for segment in id.split('/') {
        dir.push(segment);
    }
    dir
}

pub fn file_path(id: &str, file: &ModelFile) -> PathBuf {
    file.at.clone().unwrap_or_else(|| {
        if file.shared {
            crate::shared_files::path(file)
        } else {
            dir(id).join(&file.path)
        }
    })
}

pub(crate) fn record_file(id: &str) -> PathBuf {
    dir(id).join("model.json")
}

/// The URL a file is fetched from, derived from the record's source.
pub fn file_url(record: &ModelRecord, file: &ModelFile) -> Result<String> {
    let source = file.source.as_ref().unwrap_or(&record.source);
    match source.kind.as_str() {
        "huggingface" => {
            let mut url = reqwest::Url::parse("https://huggingface.co/")?;
            {
                let mut segments = url
                    .path_segments_mut()
                    .map_err(|_| anyhow::anyhow!("invalid Hugging Face URL"))?;
                for segment in source.repo.split('/') {
                    segments.push(segment);
                }
                segments.push("resolve").push(&source.revision);
                for segment in file.path.split('/') {
                    segments.push(segment);
                }
            }
            Ok(url.into())
        }
        "github-release"
            if record.source.repo == crate::model_packs::REPO
                && record.source.revision == crate::model_packs::RELEASE
                && file.part == "archive"
                && safe_segment(&file.path) =>
        {
            Ok(format!(
                "https://github.com/{}/releases/download/{}/{}",
                record.source.repo, record.source.revision, file.path
            ))
        }
        "local" => bail!(
            "The local component {} is unavailable. Import its source file again, then retry.",
            file.path
        ),
        other => bail!("source type {other} has no download rule"),
    }
}

/// Whether the model record is committed and every asset is on disk.
pub fn present(record: &ModelRecord) -> bool {
    record_file(&record.id).is_file()
        && !record.files.is_empty()
        && !record.files.iter().any(|file| file.part == "archive")
        && record
            .files
            .iter()
            .all(|f| file_path(&record.id, f).exists())
}

/// A complete installed model's copy of the same checksummed asset.
pub fn reusable_file(models: &[ModelRecord], id: &str, file: &ModelFile) -> Option<PathBuf> {
    let digest = file.sha256.as_deref()?;
    models
        .iter()
        .filter(|model| present(model))
        .flat_map(|model| model.files.iter().map(move |asset| (model, asset)))
        .filter(|(_, asset)| {
            asset.size_bytes == file.size_bytes
                && asset
                    .sha256
                    .as_deref()
                    .is_some_and(|sha| sha.eq_ignore_ascii_case(digest))
        })
        .filter_map(|(model, asset)| {
            let path = file_path(&model.id, asset);
            if path == file_path(id, file) {
                return None;
            }
            path.metadata()
                .ok()
                .filter(|metadata| metadata.is_file() && metadata.len() == file.size_bytes)
                .map(|_| (asset.at.is_some(), path))
        })
        .min_by_key(|(external, _)| *external)
        .map(|(_, path)| path)
}

/// Whether a file holds a model's main weights: the weights file, a shard
/// of a shard set, or the diffusion model an image runtime loads beside
/// its encoders.
fn main_part(file: &ModelFile) -> bool {
    matches!(file.part.as_str(), "weights" | "shard" | "diffusion_model")
}

/// The weights file: the first shard of a shard set, or the one `weights`
/// part.
pub fn weights_path(record: &ModelRecord) -> Option<PathBuf> {
    record
        .files
        .iter()
        .find(|f| main_part(f))
        .map(|f| file_path(&record.id, f))
}

/// The main weights a runtime computes with, in MiB; every file of a
/// model that names no main part, as a pipeline of components does.
pub fn main_mib(record: &ModelRecord) -> u64 {
    if !record.files.iter().any(main_part) {
        return files_mib(record);
    }
    record
        .files
        .iter()
        .filter(|file| main_part(file))
        .map(|file| file.size_bytes)
        .sum::<u64>()
        / (1024 * 1024)
}

/// The weights a load reads from disk, in MiB: the weights file or every
/// shard of a shard set.
pub fn weights_mib(record: &ModelRecord) -> u64 {
    record
        .files
        .iter()
        .filter(|file| matches!(file.part.as_str(), "weights" | "shard"))
        .map(|file| file.size_bytes)
        .sum::<u64>()
        / (1024 * 1024)
}

/// Every file of a model, in MiB: what a media runtime reads for a job.
pub fn files_mib(record: &ModelRecord) -> u64 {
    record.files.iter().map(|file| file.size_bytes).sum::<u64>() / (1024 * 1024)
}

/// The memory a loaded projector takes, in MiB: its weights and buffers
/// take about a third more than its file.
pub fn projector_mib(record: &ModelRecord) -> u64 {
    record
        .files
        .iter()
        .filter(|file| file.part == "projector")
        .map(|file| file.size_bytes)
        .sum::<u64>()
        / (1024 * 1024)
        * 4
        / 3
}

pub fn projector_path(record: &ModelRecord) -> Option<PathBuf> {
    record
        .files
        .iter()
        .find(|f| f.part == "projector")
        .map(|f| file_path(&record.id, f))
}

pub fn gguf_info(record: &ModelRecord) -> Result<crate::gguf::GgufInfo> {
    let paths: Vec<PathBuf> = record
        .files
        .iter()
        .filter(|file| matches!(file.part.as_str(), "weights" | "shard"))
        .map(|file| file_path(&record.id, file))
        .collect();
    crate::gguf::inspect_files(&paths)
}

/// The name a model goes by wherever the person sees it: an offer's own
/// name; any other model's name, a Hub download's repository name or
/// an imported file's model name, without a trailing segment that names
/// its file format, words split on dashes and underscores. Where another
/// model of the library goes by the same name, its quantization goes
/// beside it, and where one of those has the same quantization too, its
/// publisher: the repository's owner, or "Local files" for an imported
/// file, numbered from the second one added where that is the same as
/// well. `curated` holds the ids of the offers.
pub fn label(record: &ModelRecord, library: &[ModelRecord], curated: &[String]) -> String {
    let named = |model: &ModelRecord| {
        if curated.contains(&model.id) {
            model.name.clone()
        } else {
            bare_name(&model.name, &model.format)
        }
    };
    let name = named(record);
    if curated.contains(&record.id) {
        return name;
    }
    let same: Vec<&ModelRecord> = library
        .iter()
        .filter(|other| other.id != record.id && named(other).eq_ignore_ascii_case(&name))
        .collect();
    if same.is_empty() {
        return name;
    }
    let quantized = if record.quantization.is_empty() {
        name
    } else {
        format!("{name} {}", record.quantization)
    };
    let same: Vec<&ModelRecord> = same
        .into_iter()
        .filter(|other| {
            other
                .quantization
                .eq_ignore_ascii_case(&record.quantization)
        })
        .collect();
    if same.is_empty() {
        return quantized;
    }
    let earlier = same
        .iter()
        .filter(|other| {
            other.publisher == record.publisher
                && (other.added_at, &other.id) < (record.added_at, &record.id)
        })
        .count();
    match earlier {
        0 => format!("{quantized} ({})", record.publisher),
        _ => format!("{quantized} ({} {})", record.publisher, earlier + 1),
    }
}

/// A model's name as people write it, from a repository's or a file's:
/// without a trailing segment that names its file format, words split on
/// dashes and underscores, each word as [`written`] gives it, the
/// instruction-tuned mark `it` after the first word left out, and a first
/// word the next one repeats, as a publisher's prefix does, left out.
pub fn bare_name(name: &str, format: &str) -> String {
    let suffix = format!("-{format}").to_lowercase();
    let bare: String = if name.to_lowercase().ends_with(&suffix) {
        let keep = name.chars().count() - suffix.chars().count();
        name.chars().take(keep).collect()
    } else {
        name.to_owned()
    };
    let words: Vec<&str> = bare
        .split(['-', '_', ' '])
        .filter(|word| !word.is_empty())
        .collect();
    words
        .iter()
        .enumerate()
        .filter(|&(index, word)| {
            let repeated = index == 0
                && words.get(1).is_some_and(|next| {
                    next.len() > word.len() && next.to_lowercase().starts_with(&word.to_lowercase())
                });
            !repeated && !(index > 0 && word.eq_ignore_ascii_case("it"))
        })
        .map(|(_, word)| written(word))
        .collect::<Vec<_>>()
        .join(" ")
}

/// One word of a model's name as people write it: a size such as `12b`,
/// `a3b` or `e4b`, a word of two letters and one of letters with no vowel,
/// such as `sdxl`, in capitals; any other word that starts in lower case,
/// such as `qwen2.5`, with a capital first letter. A single letter and a
/// word that holds a capital already stay as they are.
fn written(word: &str) -> String {
    let lower = word.to_ascii_lowercase();
    let count = lower.strip_prefix(['a', 'e']).unwrap_or(lower.as_str());
    let size = count
        .strip_suffix(['b', 'm', 'k'])
        .is_some_and(|number| !number.is_empty() && number.parse::<f64>().is_ok());
    if size {
        return word.to_ascii_uppercase();
    }
    let mut chars = word.chars();
    let Some(first) = chars.next().filter(char::is_ascii_lowercase) else {
        return word.to_owned();
    };
    if word.len() == 1 || word.chars().any(|ch| ch.is_uppercase() || !ch.is_ascii()) {
        return word.to_owned();
    }
    let letters = word.chars().all(|ch| ch.is_ascii_lowercase());
    if letters && (word.len() == 2 || !word.chars().any(|ch| "aeiou".contains(ch))) {
        return word.to_ascii_uppercase();
    }
    first.to_ascii_uppercase().to_string() + chars.as_str()
}

/// Auxiliary weights a target model's speculative decoding uses; never a
/// model of their own.
pub fn is_draft(record: &ModelRecord) -> bool {
    record.role.starts_with("draft-")
}

/// A LoRA adapter, which loads on its base model through the base's
/// settings; never a model of its own.
pub fn is_adapter(record: &ModelRecord) -> bool {
    record.role == "adapter"
}

/// Weights that load only beside another model: a draft or an adapter.
pub fn is_auxiliary(record: &ModelRecord) -> bool {
    is_draft(record) || is_adapter(record)
}

/// Whether a role is served by a language runtime: the chat roles, the
/// vector roles and the draft weights and adapters beside them.
pub fn text_role(role: &str) -> bool {
    matches!(
        role,
        "chat" | "utility" | "vision" | "embedding" | "rerank" | "adapter"
    ) || role.starts_with("draft-")
}

pub fn asset_path(record: &ModelRecord, part: &str) -> Option<PathBuf> {
    record
        .files
        .iter()
        .find(|file| file.part == part)
        .map(|file| file_path(&record.id, file))
}

pub fn validate(record: &ModelRecord) -> Result<()> {
    validate_structure(record, true)
}

pub(crate) fn validate_pending_import(record: &ModelRecord) -> Result<()> {
    anyhow::ensure!(
        record.source.kind == "local",
        "Import intent requires a local source"
    );
    validate_structure(record, false)
}

fn validate_structure(record: &ModelRecord, checksummed: bool) -> Result<()> {
    if is_draft(record) && (record.format != "gguf" || projector_path(record).is_some()) {
        bail!("Auxiliary draft models require GGUF language weights without a projector");
    }
    let segments: Vec<_> = record.id.split('/').collect();
    if segments.len() != 2
        || segments.iter().any(|segment| !safe_segment(segment))
        || matches!(
            segments[0].to_ascii_lowercase().as_str(),
            ".partial" | ".shared"
        )
    {
        bail!("invalid model identifier {}", record.id);
    }
    if record.files.is_empty() {
        bail!("{} has no model assets", record.id);
    }
    let mut seen = std::collections::BTreeSet::new();
    for file in &record.files {
        anyhow::ensure!(
            !file.shared || crate::shared_files::eligible(record, file),
            "Invalid shared asset {}",
            file.path
        );
        if let Some(source) = &file.source {
            let valid = match source.kind.as_str() {
                "huggingface" => {
                    source.repo.split('/').count() == 2
                        && source.repo.split('/').all(safe_segment)
                        && source.revision.len() == 40
                        && source.revision.bytes().all(|byte| byte.is_ascii_hexdigit())
                }
                "local" => {
                    source.repo.is_empty()
                        && source
                            .revision
                            .strip_prefix("local/")
                            .is_some_and(safe_segment)
                        && file.sha256.is_some()
                }
                _ => false,
            };
            anyhow::ensure!(valid, "Invalid component source");
        }
        if file.path.split('/').any(|segment| !safe_segment(segment))
            || !seen.insert(file.path.to_lowercase())
            || file.at.as_ref().is_some_and(|at| !at.is_absolute())
            || (checksummed && file.sha256.is_none() && file.at.is_none())
            || file.sha256.as_ref().is_some_and(|sha| {
                sha.len() != 64 || !sha.bytes().all(|byte| byte.is_ascii_hexdigit())
            })
        {
            bail!("invalid or duplicate asset {} in {}", file.path, record.id);
        }
    }
    Ok(())
}

pub fn safe_segment(segment: &str) -> bool {
    let stem = segment
        .split('.')
        .next()
        .unwrap_or(segment)
        .trim_end_matches(' ')
        .to_ascii_uppercase();
    let device = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || stem
            .strip_prefix("COM")
            .or_else(|| stem.strip_prefix("LPT"))
            .is_some_and(|number| matches!(number.as_bytes(), [b'1'..=b'9']));
    !segment.is_empty()
        && !device
        && segment != "."
        && segment != ".."
        && !segment.ends_with(['.', ' '])
        && !segment.chars().any(|c| {
            c.is_control() || matches!(c, '\\' | '/' | ':' | '<' | '>' | '"' | '|' | '?' | '*')
        })
}

/// Writes `model.json` for a record whose files are on disk, with what a
/// GGUF states about itself taken from the file: whether it is a LoRA
/// adapter, which a listing judges only by the file's name, and its
/// numbers.
pub fn write_record(record: ModelRecord) -> Result<ModelRecord> {
    commit_record(record, None)
}

/// Commits a pull's record. Files of the model's folder that the record it
/// replaces named and this one does not go with it; shared files stay for their
/// own collection.
pub(crate) fn install_record(requested: &ModelRecord, record: ModelRecord) -> Result<ModelRecord> {
    let replaced = std::fs::read(record_file(&record.id))
        .ok()
        .and_then(|bytes| serde_json::from_slice::<ModelRecord>(&bytes).ok());
    let written = commit_record(record, Some(installation_identity(requested)))?;
    for file in replaced.iter().flat_map(|old| &old.files) {
        let kept = written.files.iter().any(|new| new.path == file.path);
        if !kept && !file.shared && file.at.is_none() {
            if let Err(error) = std::fs::remove_file(file_path(&written.id, file)) {
                tracing::warn!(model = %written.id, "Removing a replaced file: {error}");
            }
        }
    }
    Ok(written)
}

fn commit_record(mut record: ModelRecord, input: Option<String>) -> Result<ModelRecord> {
    let _storage = crate::shared_files::lock();
    record.installation = None;
    validate(&record)?;
    if record.format == "gguf" && text_role(&record.role) && weights_path(&record).is_some() {
        let info = gguf_info(&record)?;
        if crate::local_import::lora_adapter(&info)? {
            // The repository's tasks describe the model an adapter adapts.
            record.role = "adapter".into();
            record.capabilities = Capabilities::default();
        } else if is_adapter(&record) {
            record.role = crate::local_import::language_role(&info)
                .context("This GGUF holds no language model of its own")?
                .into();
        }
        if is_draft(&record) {
            anyhow::ensure!(
                info.draft_type == Some(record.role.as_str()),
                "GGUF metadata does not identify the declared {} auxiliary model",
                record.role
            );
        } else if matches!(
            info.draft_type,
            Some("draft-eagle3" | "draft-dflash" | "draft-dspark")
        ) {
            bail!("These auxiliary GGUF weights cannot be imported as a standalone model");
        }
        let vector_role = match info.pooling_type {
            Some(4) => Some("rerank"),
            Some(1..=3) if record.role != "rerank" => Some("embedding"),
            _ if info.architecture == "gemma-embedding" => Some("embedding"),
            _ => None,
        };
        if let Some(role) = vector_role {
            anyhow::ensure!(record.role == role, "GGUF metadata identifies {role} weights, but the repository identifies {}; choose a correctly labelled model repository", record.role);
        }
        record.max_context_length = info.context_length;
        record.params = Some(info.params);
        enrich_capabilities(&mut record, &info);
    }
    with_speech(&mut record);
    if record.added_at == 0 {
        record.added_at = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
    }
    std::fs::create_dir_all(dir(&record.id))?;
    record.installation = input.map(|input| Installation {
        input,
        output: installation_identity(&record),
    });
    crate::atomic::write_json(&record_file(&record.id), &record)?;
    Ok(record)
}

/// Writes what is known of a model on the disk again. Its files and its
/// installation stay as they are, and a model not on the disk has nothing to write.
pub fn rewrite_capabilities(record: &ModelRecord) -> Result<()> {
    let file = record_file(&record.id);
    if !file.is_file() {
        return Ok(());
    }
    let _storage = crate::shared_files::lock();
    crate::atomic::write_json(&file, record)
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
                Ok(record) => match validate(&record) {
                    Ok(()) => out.push(record),
                    Err(e) => tracing::warn!("{}: {e}", path.display()),
                },
                Err(e) => tracing::warn!("{}: {e}", path.display()),
            }
        }
    }
    out
}

/// The library as the daemon sees it: the offers in their order, each replaced
/// by its `model.json` where one is on disk, then every record on disk no
/// offer names. An offer whose files are present but which has no record yet
/// gets one written. A record an offer names newer files for states their
/// bytes.
pub fn load(offers: &[ModelRecord]) -> Vec<ModelRecord> {
    if crate::models_folder::available().is_err() {
        return offers.to_vec();
    }
    let on_disk = scan();
    let mut rows: Vec<ModelRecord> = Vec::new();
    for curated in offers {
        match on_disk.iter().find(|r| r.id == curated.id) {
            Some(record) => {
                let mut record = record.clone();
                record.license = curated.license.clone();
                record.identity = curated.identity.clone();
                record.embedding = curated.embedding.clone();
                if !committed(curated) && curated.source.kind == record.source.kind {
                    let missing = curated
                        .files
                        .iter()
                        .filter(|file| !record.files.iter().any(|held| held.sha256 == file.sha256));
                    record.newer_bytes = Some(missing.map(|file| file.size_bytes).sum());
                }
                rows.push(record);
            }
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
    for record in &mut rows {
        with_family(record);
        if text_role(&record.role) && record.format == "gguf" && present(record) {
            match gguf_info(record) {
                Ok(info) => enrich_capabilities(record, &info),
                Err(error) => {
                    tracing::warn!(model = %record.id, "Reading model capabilities: {error}")
                }
            }
        }
        with_speech(record);
    }
    rows
}

/// Keeps the family of a present stable-diffusion.cpp image or video model,
/// read from the headers of its main weights and its VAE, and puts the
/// settings it starts from beneath the model's own defaults.
pub fn with_family(record: &mut ModelRecord) {
    if !matches!(record.role.as_str(), "image" | "video")
        || record.engine != crate::sd::ENGINE
        || !present(record)
    {
        return;
    }
    let Some(weights) = weights_path(record) else {
        return;
    };
    let vae = record
        .files
        .iter()
        .find(|file| file.part == "vae")
        .map(|file| file_path(&record.id, file));
    match crate::diffusion_families::of_files(&weights, vae.as_deref()) {
        Ok(family) => {
            record.family = Some(family);
            record.defaults.image = family.settings().with(&record.defaults.image);
            record.defaults.video = family.video_settings().with(&record.defaults.video);
        }
        Err(error) => tracing::warn!(model = %record.id, "Reading the model's family: {error:#}"),
    }
}

/// Puts what a present speech model's file states over what its card
/// states: a file has the last word on what it does.
fn with_speech(record: &mut ModelRecord) {
    if record.role != "transcription" || record.format != "gguf" || !present(record) {
        return;
    }
    match gguf_info(record) {
        Ok(info) => {
            let facts = record
                .capabilities
                .speech
                .get_or_insert_with(Default::default);
            let languages = crate::huggingface::language_codes(info.languages.iter());
            if !languages.is_empty() {
                facts.languages = languages;
            }
            facts.detects = info.detects.or(facts.detects);
            facts.translates = info.translates.or(facts.translates);
        }
        Err(error) => tracing::warn!(model = %record.id, "Reading the speech model: {error}"),
    }
}

fn enrich_capabilities(record: &mut ModelRecord, info: &crate::gguf::GgufInfo) {
    if !matches!(record.role.as_str(), "chat" | "utility" | "vision") {
        return;
    }
    record.capabilities.tools |= info.tools;
    if info.reasoning {
        record.capabilities.reasoning = Some("on".to_owned());
    }
    if let Some(template) = &info.chat_template {
        match crate::thinking::Thinking::of(template) {
            Ok(thinking) => record.capabilities.thinking = thinking,
            Err(error) => {
                tracing::warn!(model = %record.id, "Reading the chat template's thinking: {error:#}")
            }
        }
    }
}

pub fn part_path(file: &ModelFile) -> Option<PathBuf> {
    file.sha256
        .as_ref()
        .map(|sha| paths::partial_dir().join(format!("{sha}.part")))
}
