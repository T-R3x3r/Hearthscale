//! The model files other apps keep on this computer: LM Studio, Ollama,
//! Msty, the Hugging Face and llama.cpp caches, Jan and GPT4All. The
//! Server lists their GGUF language models and runs one where it lies,
//! with no copy and no server of the other app; it never writes or removes
//! a file there. Ollama and Msty keep a model as a blob their manifests
//! name; the others keep `.gguf` files in their folders.

use std::path::{Path, PathBuf};

use anyhow::{Context, Result};
use serde::Serialize;

use crate::gguf;
use crate::library::{self, Capabilities, ModelFile, ModelRecord, Source};

/// How deep a folder walk goes below an app's model folder.
const DEPTH: usize = 6;

/// The source kind of a library row that runs another app's file in place.
const SOURCE: &str = "elsewhere";

/// One model file another app keeps.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    /// The app that keeps it, by the name the person knows it by.
    pub app: &'static str,
    pub path: PathBuf,
    pub name: String,
    pub size_bytes: u64,
    /// The library row that runs it in place, once one does.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub linked: Option<String>,
}

/// A folder an environment variable names, else the fallback.
fn named_or(var: &str, fallback: PathBuf) -> PathBuf {
    std::env::var_os(var).map_or(fallback, PathBuf::from)
}

/// The folder an app keeps its data in by the system's own rule: the
/// roaming application data on Windows, Application Support on a Mac, the
/// XDG data or configuration home on Linux.
fn app_dir(home: &Path, name: &str, config: bool) -> PathBuf {
    #[cfg(windows)]
    {
        let _ = config;
        named_or("APPDATA", home.join("AppData").join("Roaming")).join(name)
    }
    #[cfg(target_os = "macos")]
    {
        let _ = config;
        home.join("Library").join("Application Support").join(name)
    }
    #[cfg(target_os = "linux")]
    {
        if config {
            named_or("XDG_CONFIG_HOME", home.join(".config")).join(name)
        } else {
            named_or("XDG_DATA_HOME", home.join(".local").join("share")).join(name)
        }
    }
}

/// The folder an app keeps its caches in by the system's own rule.
fn cache_dir(home: &Path, name: &str) -> PathBuf {
    #[cfg(windows)]
    {
        named_or("LOCALAPPDATA", home.join("AppData").join("Local")).join(name)
    }
    #[cfg(target_os = "macos")]
    {
        home.join("Library").join("Caches").join(name)
    }
    #[cfg(target_os = "linux")]
    {
        named_or("XDG_CACHE_HOME", home.join(".cache")).join(name)
    }
}

/// The Hugging Face hub cache, where `huggingface_hub` keeps it on every
/// system: `HF_HUB_CACHE`, else `hub` under `HF_HOME`, else
/// `huggingface/hub` under `XDG_CACHE_HOME` or `~/.cache`.
fn hugging_face_hub(home: &Path) -> PathBuf {
    let cache = named_or("XDG_CACHE_HOME", home.join(".cache"));
    let hf_home = named_or("HF_HOME", cache.join("huggingface"));
    named_or("HF_HUB_CACHE", hf_home.join("hub"))
}

/// GPT4All keeps its models in the local application data on Windows.
fn gpt4all_dir(home: &Path) -> PathBuf {
    #[cfg(windows)]
    {
        named_or("LOCALAPPDATA", home.join("AppData").join("Local"))
            .join("nomic.ai")
            .join("GPT4All")
    }
    #[cfg(not(windows))]
    {
        app_dir(home, "nomic.ai", false).join("GPT4All")
    }
}

/// LM Studio's home: the folder its pointer file names, else `.lmstudio`.
fn lm_studio_models(home: &Path) -> PathBuf {
    let pointer = std::fs::read_to_string(home.join(".lmstudio-home-pointer"))
        .ok()
        .map(|text| PathBuf::from(text.trim()))
        .filter(|path| path.is_absolute());
    pointer
        .unwrap_or_else(|| home.join(".lmstudio"))
        .join("models")
}

/// Every `.gguf` file below a folder, a few levels deep.
fn gguf_files(root: &Path, depth: usize, into: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(root) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            if depth > 0 {
                gguf_files(&path, depth - 1, into);
            }
        } else if path
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("gguf"))
        {
            into.push(path);
        }
    }
}

/// The models an Ollama store holds: each manifest under `manifests/`
/// names its model blob, by digest, under `blobs/`; the name is the
/// manifest's own, as `name:tag`.
fn ollama_store(store: &Path) -> Vec<(PathBuf, String)> {
    let mut manifests = Vec::new();
    let mut walk = vec![(store.join("manifests"), 0usize)];
    while let Some((dir, depth)) = walk.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() && depth < DEPTH {
                walk.push((path, depth + 1));
            } else if path.is_file() {
                manifests.push(path);
            }
        }
    }
    manifests
        .into_iter()
        .filter_map(|manifest| {
            let text = std::fs::read_to_string(&manifest).ok()?;
            let json: serde_json::Value = serde_json::from_str(&text).ok()?;
            let digest = json["layers"].as_array()?.iter().find_map(|layer| {
                (layer["mediaType"] == "application/vnd.ollama.image.model")
                    .then(|| layer["digest"].as_str())
                    .flatten()
            })?;
            let blob = store.join("blobs").join(digest.replace(':', "-"));
            let tag = manifest.file_name()?.to_string_lossy().into_owned();
            let model = manifest
                .parent()?
                .file_name()?
                .to_string_lossy()
                .into_owned();
            Some((blob, format!("{model}:{tag}")))
        })
        .collect()
}

/// Every language model file the other apps keep, with the app and the
/// name it shows under; a file two apps share is listed once.
fn candidates() -> Result<Vec<(&'static str, PathBuf, Option<String>)>> {
    let home = crate::paths::home().context(
        "The Server cannot look for other apps' models: the system names no home folder",
    )?;
    let home = home.as_path();
    let mut found: Vec<(&'static str, PathBuf, Option<String>)> = Vec::new();
    let walked = |app: &'static str, root: PathBuf, found: &mut Vec<_>| {
        let mut files = Vec::new();
        gguf_files(&root, DEPTH, &mut files);
        found.extend(files.into_iter().map(|path| (app, path, None)));
    };
    walked("LM Studio", lm_studio_models(home), &mut found);
    walked("Hugging Face", hugging_face_hub(home), &mut found);
    walked(
        "llama.cpp",
        named_or("LLAMA_CACHE", cache_dir(home, "llama.cpp")),
        &mut found,
    );
    let jan = app_dir(home, "Jan", false).join("data");
    walked("Jan", jan.join("llamacpp").join("models"), &mut found);
    walked("Jan", jan.join("models"), &mut found);
    walked("GPT4All", gpt4all_dir(home), &mut found);
    let ollama = named_or("OLLAMA_MODELS", home.join(".ollama").join("models"));
    for (app, store) in [
        ("Ollama", ollama),
        ("Msty", app_dir(home, "Msty", true).join("models")),
    ] {
        found.extend(
            ollama_store(&store)
                .into_iter()
                .map(|(blob, name)| (app, blob, Some(name))),
        );
    }
    let mut seen = std::collections::HashSet::new();
    found.retain(|(_, path, _)| std::fs::canonicalize(path).is_ok_and(|real| seen.insert(real)));
    Ok(found)
}

/// What a file holds, when it is a language model the Server runs: its
/// metadata, read from the file itself.
fn language_model(path: &Path) -> Option<gguf::GgufInfo> {
    let info = gguf::inspect(path).ok()?;
    let model = info
        .general_type
        .as_deref()
        .is_none_or(|kind| kind == "model");
    let first = info.split_count.unwrap_or(1) == 1;
    (model && first && crate::local_import::language_role(&info).is_some()).then_some(info)
}

/// A candidate file as the library lists it, where it is a language
/// model the Server runs.
fn listed(
    app: &'static str,
    path: PathBuf,
    named: Option<String>,
    library: &[ModelRecord],
) -> Option<Found> {
    let info = language_model(&path)?;
    let size_bytes = std::fs::metadata(&path).ok()?.len();
    let name = named
        .or(info.name)
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| {
            path.file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned()
        });
    let linked = library
        .iter()
        .find(|model| {
            model
                .files
                .iter()
                .any(|f| f.at.as_deref() == Some(path.as_path()))
        })
        .map(|model| model.id.clone());
    Some(Found {
        app,
        path,
        name,
        size_bytes,
        linked,
    })
}

/// Every language model the other apps keep, each with the library row
/// that runs it in place, where one does.
pub fn found(library: &[ModelRecord]) -> Result<Vec<Found>> {
    Ok(candidates()?
        .into_iter()
        .filter_map(|(app, path, named)| listed(app, path, named, library))
        .collect())
}

/// The language model another app keeps at `path`, where one does.
pub fn at(path: &Path, library: &[ModelRecord]) -> Result<Option<Found>> {
    Ok(candidates()?
        .into_iter()
        .find(|(_, candidate, _)| candidate == path)
        .and_then(|(app, path, named)| listed(app, path, named, library)))
}

/// The library row of a model another app keeps, which reads its file in
/// place; `library::write_record` fills what the file's metadata states.
/// A path the runtime's preset cannot carry is refused.
pub fn record(found: &Found) -> Result<ModelRecord> {
    crate::load::preset_line("model", &found.path.to_string_lossy()).map_err(|_| {
        anyhow::anyhow!(
            "The Server cannot run this file in place: its path holds a # or ; character, a line break, or a space at its start or end"
        )
    })?;
    let info =
        language_model(&found.path).context("This file is not a language model the Server runs")?;
    let filename = found
        .path
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| library::safe_segment(name))
        .context("The file's name cannot name a library file")?
        .to_owned();
    let id = format!("local/{}", hex::encode(rand::random::<[u8; 12]>()));
    Ok(ModelRecord {
        installation: None,
        id: id.clone(),
        name: found.name.clone(),
        publisher: found.app.to_owned(),
        role: crate::local_import::language_role(&info)
            .context("This file is not a language model the Server runs")?
            .to_owned(),
        engine: "llama.cpp".to_owned(),
        format: "gguf".to_owned(),
        quantization: gguf::quantization(info.file_type)
            .unwrap_or_default()
            .to_owned(),
        capabilities: Capabilities::default(),
        files: vec![ModelFile {
            shared: false,
            source: None,
            path: filename,
            part: "weights".to_owned(),
            size_bytes: found.size_bytes,
            sha256: None,
            at: Some(found.path.clone()),
        }],
        source: Source {
            kind: SOURCE.to_owned(),
            repo: found.app.to_owned(),
            revision: id,
        },
        max_context_length: None,
        params: None,
        defaults: Default::default(),
        spec: None,
        triggers: Vec::new(),
        added_at: 0,
        family: None,
        license: None,
        identity: None,
        embedding: None,
        newer_bytes: None,
    })
}

/// Whether a library row runs another app's file in place.
pub fn linked(record: &ModelRecord) -> bool {
    record.source.kind == SOURCE
}

/// Why a row that runs another app's file in place can neither run nor
/// download once that app no longer keeps the file, in words that name the
/// app, the path and what the person does about it.
pub fn gone(record: &ModelRecord) -> String {
    let paths: Vec<String> = record
        .files
        .iter()
        .filter_map(|file| file.at.as_ref())
        .map(|at| at.display().to_string())
        .collect();
    format!(
        "{} no longer keeps this model's file at {}, and the Server cannot download it. Delete the model from the Server's My models.",
        record.publisher,
        paths.join(", ")
    )
}
