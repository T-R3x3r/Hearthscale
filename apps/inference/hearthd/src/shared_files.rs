//! Immutable standalone weights shared by checksum. Directory-bound runtime
//! assets keep their layout. Records and download intents own shared files;
//! an interrupted copy cannot replace an owner's only verified copy.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use anyhow::{Context, Result};

use crate::library::{self, ModelFile, ModelRecord};
use crate::paths;

static MUTATIONS: Mutex<()> = Mutex::new(());

pub(crate) fn lock() -> MutexGuard<'static, ()> {
    MUTATIONS.lock().unwrap()
}

fn extension(file: &ModelFile) -> Option<&str> {
    Path::new(&file.path)
        .extension()?
        .to_str()
        .filter(|extension| {
            extension.eq_ignore_ascii_case("gguf") || extension.eq_ignore_ascii_case("safetensors")
        })
}

pub fn eligible(model: &ModelRecord, file: &ModelFile) -> bool {
    file.at.is_none()
        && file
            .sha256
            .as_ref()
            .is_some_and(|sha| sha.len() == 64 && sha.bytes().all(|byte| byte.is_ascii_hexdigit()))
        && extension(file).is_some()
        && !model.files.iter().any(|asset| asset.part == "shard")
        && (model.engine == crate::sd::ENGINE
            || (model.format == "gguf" && library::text_role(&model.role)))
}

pub fn prepare(model: &mut ModelRecord) {
    let shared: Vec<_> = model
        .files
        .iter()
        .map(|file| eligible(model, file))
        .collect();
    for (file, shared) in model.files.iter_mut().zip(shared) {
        file.shared = shared;
    }
}

pub fn path(file: &ModelFile) -> PathBuf {
    paths::shared_files_dir().join(format!(
        "{}.{}",
        file.sha256
            .as_deref()
            .expect("shared asset has a checksum")
            .to_ascii_lowercase(),
        extension(file)
            .expect("shared asset has a standalone format")
            .to_ascii_lowercase()
    ))
}

/// The caller has verified the shared file and holds its hash lock.
pub fn share_owners(models: &[ModelRecord], file: &ModelFile) -> Result<()> {
    if !file.shared {
        return Ok(());
    }
    let matches = |model: &ModelRecord, asset: &ModelFile| {
        !asset.shared
            && eligible(model, asset)
            && asset.size_bytes == file.size_bytes
            && asset
                .sha256
                .as_deref()
                .zip(file.sha256.as_deref())
                .is_some_and(|(a, b)| a.eq_ignore_ascii_case(b))
            && extension(asset).map(str::to_ascii_lowercase)
                == extension(file).map(str::to_ascii_lowercase)
    };
    let _storage = lock();
    for model in models
        .iter()
        .filter(|model| model.files.iter().any(|asset| matches(model, asset)))
    {
        let record_path = library::record_file(&model.id);
        let mut current: ModelRecord = serde_json::from_slice(&std::fs::read(&record_path)?)?;
        library::validate(&current)?;
        let owned: Vec<_> = current
            .files
            .iter()
            .enumerate()
            .filter(|(_, asset)| matches(&current, asset))
            .map(|(index, _)| index)
            .collect();
        if owned.is_empty() {
            continue;
        }
        for index in owned {
            current.files[index].shared = true;
        }
        crate::atomic::write_json(&record_path, &current)?;
    }
    Ok(())
}

/// Unlike discovery, collection must stop on an unreadable ownership record.
fn records() -> Result<Vec<ModelRecord>> {
    let mut records = Vec::new();
    for publisher in std::fs::read_dir(paths::models_dir())? {
        let publisher = publisher?;
        anyhow::ensure!(
            !publisher.file_type()?.is_symlink(),
            "Cannot collect shared files through a symbolic publisher directory"
        );
        if !publisher.file_type()?.is_dir()
            || matches!(
                publisher
                    .file_name()
                    .to_string_lossy()
                    .to_ascii_lowercase()
                    .as_str(),
                ".partial" | ".shared"
            )
        {
            continue;
        }
        for model in std::fs::read_dir(publisher.path())? {
            let model = model?;
            anyhow::ensure!(
                !model.file_type()?.is_symlink(),
                "Cannot collect shared files through a symbolic model directory"
            );
            if !model.file_type()?.is_dir() {
                continue;
            }
            let record_path = model.path().join("model.json");
            let bytes = match std::fs::read(&record_path) {
                Ok(bytes) => bytes,
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
                Err(error) => {
                    return Err(error).with_context(|| format!("reading {}", record_path.display()))
                }
            };
            let record: ModelRecord = serde_json::from_slice(&bytes)
                .with_context(|| format!("reading {}", record_path.display()))?;
            library::validate(&record)?;
            // On a case-insensitive file system an id may differ in case from
            // the folder it lives in, so the check compares the files themselves.
            let declared = std::fs::canonicalize(library::record_file(&record.id)).ok();
            anyhow::ensure!(
                declared.is_some() && declared == std::fs::canonicalize(&record_path).ok(),
                "Model record {} is outside its declared directory",
                record_path.display()
            );
            records.push(record);
        }
    }
    Ok(records)
}

/// Called with exclusive file access and the mutation lock, with every durable download intent.
pub fn collect(intents: &[ModelRecord]) -> Result<()> {
    let records = records()?;
    let referenced: BTreeSet<_> = records
        .iter()
        .chain(intents)
        .flat_map(|model| model.files.iter())
        .filter(|file| file.shared)
        .map(path)
        .collect();
    for model in &records {
        for file in model.files.iter().filter(|file| file.shared) {
            let redundant = library::dir(&model.id).join(&file.path);
            if redundant.try_exists()? {
                let sha = file
                    .sha256
                    .as_deref()
                    .context("Shared file has no checksum")?;
                if crate::download::file_sha256(&path(file))?.eq_ignore_ascii_case(sha)
                    && crate::download::file_sha256(&redundant)?.eq_ignore_ascii_case(sha)
                {
                    if let Err(error) = std::fs::remove_file(&redundant) {
                        tracing::warn!(
                            "Removing redundant model file {}: {error}",
                            redundant.display()
                        );
                    }
                }
            }
        }
    }
    let entries = match std::fs::read_dir(paths::shared_files_dir()) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error.into()),
    };
    for entry in entries {
        let entry = entry?;
        let path = entry.path();
        let known = path
            .file_stem()
            .and_then(|stem| stem.to_str())
            .is_some_and(|stem| {
                stem.len() == 64 && stem.bytes().all(|byte| byte.is_ascii_hexdigit())
            })
            && path
                .extension()
                .and_then(|ext| ext.to_str())
                .is_some_and(|ext| matches!(ext, "gguf" | "safetensors"));
        if known && entry.file_type()?.is_file() && !referenced.contains(&path) {
            std::fs::remove_file(&path)
                .with_context(|| format!("removing unreferenced shared file {}", path.display()))?;
        }
    }
    Ok(())
}

/// Runs before downloads resume, when no copy can still be writing.
pub fn discard_interrupted_copies() -> Result<()> {
    let entries = match std::fs::read_dir(paths::shared_files_dir()) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error.into()),
    };
    for entry in entries {
        let entry = entry?;
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let parts: Vec<_> = name.split('.').collect();
        if matches!(parts.as_slice(), [hash, nonce, "copy"] if hash.len() == 64 && nonce.len() == 16 && hash.bytes().chain(nonce.bytes()).all(|byte| byte.is_ascii_hexdigit()))
            && entry.file_type()?.is_file()
        {
            std::fs::remove_file(entry.path())?;
        }
    }
    Ok(())
}
