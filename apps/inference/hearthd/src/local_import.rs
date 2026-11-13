//! Native-selected GGUF files copied into managed storage without changing the source.

use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::gguf::{self, GgufInfo};
use crate::library::{self, Capabilities, ModelFile, ModelRecord, Source};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Request {
    pub path: PathBuf,
    pub projector: Option<PathBuf>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Asset {
    path: PathBuf,
    filename: String,
    size: u64,
    modified_nanos: u128,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Sources {
    assets: Vec<Asset>,
}

impl Sources {
    pub fn validate(&self, model: &ModelRecord) -> Result<()> {
        library::validate_pending_import(model)?;
        anyhow::ensure!(
            self.assets.len() == model.files.len(),
            "Import source manifest is incomplete"
        );
        for (asset, file) in self.assets.iter().zip(&model.files) {
            anyhow::ensure!(
                asset.path.is_absolute()
                    && asset.filename == file.path
                    && asset.size == file.size_bytes,
                "Import source manifest does not match its managed assets"
            );
        }
        Ok(())
    }
}

fn snapshot(path: &Path) -> Result<(u64, u128)> {
    let metadata = std::fs::metadata(path).context("Reading selected file")?;
    metadata_snapshot(&metadata)
}

fn metadata_snapshot(metadata: &std::fs::Metadata) -> Result<(u64, u128)> {
    anyhow::ensure!(metadata.is_file(), "Select a regular GGUF file");
    let modified = metadata
        .modified()?
        .duration_since(std::time::UNIX_EPOCH)?
        .as_nanos();
    Ok((metadata.len(), modified))
}

fn selected(path: &Path) -> Result<PathBuf> {
    anyhow::ensure!(
        path.is_absolute(),
        "An absolute local file path is required"
    );
    let path = std::fs::canonicalize(path).context("Opening selected file")?;
    anyhow::ensure!(
        path.extension()
            .is_some_and(|extension| extension.eq_ignore_ascii_case("gguf")),
        "Select a GGUF model file"
    );
    snapshot(&path)?;
    Ok(path)
}

/// The family and role a GGUF belongs to, read from its metadata; an
/// image checkpoint is told from a language model by its tensor layout.
fn task(info: &GgufInfo, path: &Path) -> Result<(&'static str, &'static str)> {
    if lora_adapter(info)? {
        return Ok(("llama.cpp", "adapter"));
    }
    anyhow::ensure!(
        info.general_type
            .as_deref()
            .is_none_or(|kind| kind == "model"),
        "This GGUF contains an auxiliary component, not model weights"
    );
    if info.architecture == "clip" {
        bail!("This file is a multimodal projector. Choose its language model first and add this file as the projector");
    }
    // NeMo's converter names a speech recognition GGUF's architecture `asr`
    // and a speaker diarization GGUF's `sortformer`, and its runtime reads
    // the model from one file.
    if let Some(role) = match info.architecture.as_str() {
        "asr" => Some("transcription"),
        "sortformer" => Some("diarization"),
        _ => None,
    } {
        anyhow::ensure!(
            info.split_count.unwrap_or(1) == 1,
            "A NeMo speech GGUF must be one file"
        );
        return Ok(("nemo-speech", role));
    }
    if info.stt {
        anyhow::ensure!(
            info.split_count.unwrap_or(1) == 1,
            "A transcribe.cpp GGUF must be one file"
        );
        return Ok((crate::transcribe_host::ENGINE, "transcription"));
    }
    if let Some(role @ ("draft-eagle3" | "draft-dflash" | "draft-dspark")) = info.draft_type {
        return Ok(("llama.cpp", role));
    }
    if info.mtp_sidecar {
        return Ok(("llama.cpp", "draft-mtp"));
    }
    if let Some(outputs) = info.classifier_outputs {
        anyhow::ensure!(
            outputs == 1,
            "This GGUF is a multi-label classifier, which is not a reranker or chat model"
        );
    }
    if let Some(role) = language_role(info) {
        return Ok(("llama.cpp", role));
    }
    match crate::diffusion_families::of_file(path) {
        Ok(family) if family.complete() => Ok((crate::sd::ENGINE, "image")),
        Ok(family) => bail!("This {} GGUF loads beside separate encoder and VAE files. Import a complete image checkpoint", family.name),
        Err(_) => bail!("The GGUF metadata does not identify a supported language model, draft, embedding, reranker, or complete image checkpoint"),
    }
}

/// Whether a GGUF holds a LoRA adapter of a language model, as its
/// metadata states; an adapter of any other kind is refused.
pub(crate) fn lora_adapter(info: &GgufInfo) -> Result<bool> {
    if info.general_type.as_deref() != Some("adapter") {
        return Ok(false);
    }
    anyhow::ensure!(
        info.adapter_type.as_deref() == Some("lora") && !info.architecture.is_empty(),
        "This GGUF holds an adapter that is not a LoRA of a language model"
    );
    Ok(true)
}

/// The role a GGUF of language weights serves in the llama.cpp runtime: a
/// reranker, an embedding model or a chat model; none for anything else,
/// such as a draft, a projector or a diffusion checkpoint.
pub(crate) fn language_role(info: &GgufInfo) -> Option<&'static str> {
    if info.draft_type.is_some() || info.mtp_sidecar || info.architecture == "clip" {
        return None;
    }
    if info.classifier_outputs == Some(1) || info.pooling_type == Some(4) {
        return Some("rerank");
    }
    if info.classifier_outputs.is_some() {
        return None;
    }
    if matches!(info.pooling_type, Some(1..=3))
        || info.causal_attention == Some(false)
        || matches!(
            info.architecture.as_str(),
            "bert" | "nomic-bert" | "nomic-bert-moe" | "jina-bert-v2" | "gemma-embedding"
        )
    {
        return Some("embedding");
    }
    (!info.architecture.is_empty()
        && info.has_token_embeddings
        && info.block_count.is_some_and(|count| count > 0))
    .then_some("chat")
}

fn shards(path: &Path, info: &GgufInfo) -> Result<Vec<PathBuf>> {
    let count = info.split_count.unwrap_or(1);
    anyhow::ensure!((1..=1024).contains(&count), "Invalid GGUF shard count");
    if count == 1 {
        return Ok(vec![path.to_owned()]);
    }
    anyhow::ensure!(
        info.split_no == Some(0),
        "Select the first GGUF shard to import the complete model"
    );
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .context("Model filename must be Unicode")?;
    let suffix = format!("-00001-of-{count:05}.gguf");
    let stem = name
        .strip_suffix(&suffix)
        .context("Split GGUF files must use their numbered shard filenames")?;
    let folder = path.parent().context("Selected file has no directory")?;
    let mut files = vec![path.to_owned()];
    for index in 1..count {
        let sibling =
            selected(&folder.join(format!("{stem}-{:05}-of-{count:05}.gguf", index + 1)))?;
        let metadata =
            gguf::inspect(&sibling).with_context(|| format!("Reading shard {}", index + 1))?;
        anyhow::ensure!(
            metadata.split_count == Some(count)
                && metadata.split_no == Some(index)
                && (metadata.architecture.is_empty() || metadata.architecture == info.architecture),
            "GGUF shard {} does not belong to the selected shard set",
            index + 1
        );
        files.push(sibling);
    }
    Ok(files)
}

pub fn prepare(request: Request) -> Result<(ModelRecord, Sources)> {
    let path = selected(&request.path)?;
    let first = gguf::inspect(&path).context("Reading selected GGUF metadata")?;
    let sources = shards(&path, &first)?;
    let info = gguf::inspect_files(&sources).context("Reading complete GGUF metadata")?;
    let (engine, role) = task(&info, &path)?;
    let split = sources.len() > 1;
    let mut paths: Vec<(PathBuf, &str)> = sources
        .into_iter()
        .map(|path| (path, if split { "shard" } else { "weights" }))
        .collect();
    if let Some(projector) = request.projector {
        anyhow::ensure!(
            engine == "llama.cpp" && role == "chat",
            "A projector can only accompany a language model"
        );
        let projector = selected(&projector)?;
        anyhow::ensure!(
            !paths.iter().any(|(path, _)| path == &projector),
            "The model and projector must be different files"
        );
        let metadata = gguf::inspect(&projector).context("Reading projector GGUF metadata")?;
        anyhow::ensure!(
            metadata.architecture == "clip" && metadata.split_count.unwrap_or(1) == 1,
            "The selected companion is not a single-file multimodal projector GGUF"
        );
        paths.push((projector, "projector"));
    }
    let name = info
        .name
        .as_deref()
        .filter(|name| !name.trim().is_empty())
        .map(str::to_owned)
        .unwrap_or_else(|| {
            path.file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned()
        });
    anyhow::ensure!(
        name.len() <= 1024 && !name.chars().any(char::is_control),
        "The GGUF has an invalid model name"
    );
    let id = format!("local/{}", hex::encode(rand::random::<[u8; 12]>()));
    let mut files = Vec::new();
    let mut assets = Vec::new();
    for (path, part) in paths {
        let mut filename = path
            .file_name()
            .context("Selected file has no filename")?
            .to_str()
            .context("Filename must be Unicode")?
            .to_owned();
        if files
            .iter()
            .any(|file: &ModelFile| file.path.eq_ignore_ascii_case(&filename))
        {
            filename = format!("projector-{filename}");
        }
        anyhow::ensure!(
            library::safe_segment(&filename),
            "The selected filename cannot be stored safely"
        );
        let (size, modified_nanos) = snapshot(&path)?;
        files.push(ModelFile {
            shared: false,
            source: None,
            path: filename.clone(),
            part: part.to_owned(),
            size_bytes: size,
            sha256: None,
            at: None,
        });
        assets.push(Asset {
            path,
            filename,
            size,
            modified_nanos,
        });
    }
    let model = ModelRecord {
        installation: None,
        id: id.clone(),
        name,
        publisher: "Local files".to_owned(),
        role: role.to_owned(),
        engine: engine.to_owned(),
        format: "gguf".to_owned(),
        quantization: gguf::quantization(info.file_type)
            .unwrap_or_default()
            .to_owned(),
        capabilities: Capabilities {
            vision: files.iter().any(|file| file.part == "projector"),
            ..Default::default()
        },
        files,
        source: Source {
            kind: "local".to_owned(),
            repo: String::new(),
            revision: id,
        },
        max_context_length: info.context_length,
        params: Some(info.params),
        defaults: Default::default(),
        spec: None,
        triggers: Vec::new(),
        added_at: 0,
        family: None,
        license: None,
        identity: None,
        embedding: None,
        newer_bytes: None,
    };
    let sources = Sources { assets };
    sources.validate(&model)?;
    Ok((model, sources))
}

pub fn copy(
    mut model: ModelRecord,
    sources: &Sources,
    cancel: &AtomicBool,
    mut progress: impl FnMut(u64),
) -> Result<Option<ModelRecord>> {
    sources.validate(&model)?;
    let mut completed = 0;
    for (asset, file) in sources.assets.iter().zip(&mut model.files) {
        if cancel.load(Ordering::Acquire) {
            return Ok(None);
        }
        anyhow::ensure!(
            snapshot(&asset.path)? == (asset.size, asset.modified_nanos),
            "The selected source file changed. Choose it again to start a new import"
        );
        let destination = library::file_path(&model.id, file);
        std::fs::create_dir_all(
            destination
                .parent()
                .context("Import destination has no folder")?,
        )?;
        let staged = destination.with_extension("gguf.import");
        let result = (|| -> Result<Option<String>> {
            let mut source = std::fs::File::open(&asset.path).context("Opening import source")?;
            anyhow::ensure!(
                metadata_snapshot(&source.metadata()?)? == (asset.size, asset.modified_nanos),
                "The selected source file changed. Choose it again to start a new import"
            );
            let mut output =
                std::fs::File::create(&staged).context("Creating managed import file")?;
            let mut hash = Sha256::new();
            let mut bytes = 0;
            let mut buffer = vec![0; 1024 * 1024];
            loop {
                if cancel.load(Ordering::Acquire) {
                    return Ok(None);
                }
                let count = source.read(&mut buffer)?;
                if count == 0 {
                    break;
                }
                output.write_all(&buffer[..count])?;
                hash.update(&buffer[..count]);
                bytes += count as u64;
                progress(completed + bytes);
            }
            anyhow::ensure!(
                bytes == asset.size
                    && snapshot(&asset.path)? == (asset.size, asset.modified_nanos)
                    && metadata_snapshot(&source.metadata()?)?
                        == (asset.size, asset.modified_nanos),
                "The source file changed during import. Choose it again"
            );
            output.sync_all()?;
            drop(output);
            gguf::inspect(&staged).context("Verifying copied GGUF")?;
            if cancel.load(Ordering::Acquire) {
                return Ok(None);
            }
            std::fs::rename(&staged, &destination).context("Promoting imported asset")?;
            Ok(Some(hex::encode(hash.finalize())))
        })();
        if staged.exists() {
            let _ = std::fs::remove_file(&staged);
        }
        let Some(checksum) = result? else {
            return Ok(None);
        };
        file.sha256 = Some(checksum);
        completed += asset.size;
    }
    let info = library::gguf_info(&model)?;
    let weights = library::weights_path(&model).context("Imported model has no weights")?;
    let (engine, role) = task(&info, &weights)?;
    anyhow::ensure!(
        engine == model.engine && role == model.role,
        "The GGUF model changed during import. Choose its source again"
    );
    Ok(Some(model))
}
