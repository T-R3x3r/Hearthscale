//! The Hugging Face repository listing, which is where a discovered file's
//! sha256 comes from: large files publish an LFS digest, and small assets
//! are verified against their Git blob identifiers before their SHA-256
//! digests are recorded.
//!
//! An adapter is chosen from the repository task and its asset layout.
//! Downloads pin a repository commit and verify LFS hashes or Git blobs.

use anyhow::{Context, Result};
use futures_util::StreamExt;
use serde::Deserialize;
use sha2::{Digest, Sha256};

use crate::fail::fail;
use crate::library::{Capabilities, Defaults, ModelFile, ModelRecord, Source};

const REVISION: &str = "main";

#[derive(Deserialize)]
struct Entry {
    #[serde(rename = "type")]
    kind: String,
    path: String,
    #[serde(default)]
    size: u64,
    #[serde(default)]
    lfs: Option<Lfs>,
    #[serde(default)]
    oid: String,
}

#[derive(Deserialize)]
struct Lfs {
    /// The file's sha256, which the repository publishes for LFS content.
    oid: String,
}

/// The token a gated repository needs, held by the operating system and
/// answered to no caller: the keychain on Windows and macOS, and on Linux
/// an owner-only file under the data root, the same split the install's
/// own bearer token takes.
#[cfg(target_os = "linux")]
pub fn stored_token() -> Option<String> {
    std::fs::read_to_string(crate::paths::data_dir().join("hf-token"))
        .ok()
        .map(|text| text.trim().to_string())
        .filter(|text| !text.is_empty())
}

#[cfg(target_os = "linux")]
pub fn save_token(token: &str) -> Result<()> {
    use std::os::unix::fs::PermissionsExt;
    let path = crate::paths::data_dir().join("hf-token");
    if token.is_empty() {
        if path.exists() {
            std::fs::remove_file(&path).context("removing the Hugging Face token file")?;
        }
        return Ok(());
    }
    std::fs::write(&path, token).context("writing the Hugging Face token file")?;
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))?;
    Ok(())
}

#[cfg(not(target_os = "linux"))]
fn entry() -> Result<keyring::Entry> {
    keyring::Entry::new("hearthscale", "huggingface-token").context("keychain entry")
}

#[cfg(not(target_os = "linux"))]
pub fn stored_token() -> Option<String> {
    entry()
        .ok()?
        .get_password()
        .ok()
        .filter(|token| !token.is_empty())
}

#[cfg(not(target_os = "linux"))]
pub fn save_token(token: &str) -> Result<()> {
    let entry = entry()?;
    if token.is_empty() {
        return match entry.delete_credential() {
            Err(keyring::Error::NoEntry) => Ok(()),
            other => other.context("clearing the Hugging Face token"),
        };
    }
    entry
        .set_password(token)
        .context("writing the Hugging Face token to the keychain")
}

/// Every request to Hugging Face carries the stored token where there is
/// one: a gated repository answers 401 without it, and a public one is
/// read the same either way.
fn authorized(http: &reqwest::Client, url: &str) -> reqwest::RequestBuilder {
    let request = http.get(url);
    match stored_token() {
        Some(token) => request.bearer_auth(token),
        None => request,
    }
}

pub(crate) async fn identity_metadata(
    http: &reqwest::Client,
    repo: &str,
) -> Result<serde_json::Value> {
    authorized(
        http,
        &format!("https://huggingface.co/api/models/{repo}?expand[]=tags&expand[]=cardData"),
    )
    .timeout(std::time::Duration::from_secs(8))
    .send()
    .await?
    .error_for_status()?
    .json()
    .await
    .context("Reading publisher metadata")
}

/// The address the answer's `Link` header names as the next page.
fn next_link(response: &reqwest::Response) -> Option<String> {
    response
        .headers()
        .get("link")?
        .to_str()
        .ok()?
        .split(',')
        .find(|link| link.contains("rel=\"next\""))?
        .split('<')
        .nth(1)?
        .split('>')
        .next()
        .map(str::to_owned)
}

#[derive(Deserialize)]
struct Repository {
    sha: String,
    #[serde(flatten)]
    hub: SearchRow,
}

async fn listing(http: &reqwest::Client, repo: &str) -> Result<(Repository, Vec<Entry>)> {
    let parts: Vec<_> = repo.split('/').collect();
    anyhow::ensure!(
        parts.len() == 2
            && parts.iter().all(|part| {
                crate::library::safe_segment(part)
                    && part
                        .bytes()
                        .all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte))
            }),
        "invalid repository identifier"
    );
    let metadata: Repository =
        authorized(http, &format!("https://huggingface.co/api/models/{repo}"))
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
    anyhow::ensure!(
        metadata.sha.len() == 40 && metadata.sha.bytes().all(|b| b.is_ascii_hexdigit()),
        "repository publishes no commit identifier"
    );
    let prefix = format!(
        "https://huggingface.co/api/models/{repo}/tree/{}/",
        metadata.sha
    );
    let mut url = format!(
        "https://huggingface.co/api/models/{repo}/tree/{}?recursive=1&limit=1000",
        metadata.sha
    );
    let mut entries = Vec::new();
    loop {
        let response = authorized(http, &url).send().await?.error_for_status()?;
        let next = next_link(&response);
        entries.extend(
            response
                .json::<Vec<Entry>>()
                .await?
                .into_iter()
                .filter(|entry| entry.kind == "file"),
        );
        anyhow::ensure!(
            entries.len() <= 20000,
            "repository contains too many assets"
        );
        match next {
            Some(next) => {
                let expected = prefix.trim_end_matches('/');
                anyhow::ensure!(
                    next.starts_with(&format!("{expected}?")),
                    "unexpected repository pagination address"
                );
                url = next;
            }
            None => break,
        }
    }
    anyhow::ensure!(
        entries
            .iter()
            .all(|e| e.path.split('/').all(crate::library::safe_segment)),
        "repository contains an unsafe asset path"
    );
    Ok((metadata, entries))
}

/// The record one repository file names: the file itself, the shard set it
/// belongs to or the projector beside it, each with the sha256 the listing
/// publishes.
pub async fn record(
    http: &reqwest::Client,
    repo: &str,
    file: &str,
    selected_projector: Option<&str>,
) -> Result<ModelRecord> {
    let Some((owner, repo_name)) = repo.split_once('/') else {
        return Err(fail(
            "model_unknown",
            format!("{repo} is not <owner>/<repository>"),
        ));
    };
    let (metadata, entries) = listing(http, repo).await?;
    let Some(named) = entries.iter().find(|e| e.path == file) else {
        return Err(fail(
            "model_unknown",
            format!("{repo} publishes no file named {file}"),
        ));
    };
    let Some((engine, format, role)) = engine_of(file, repo, &metadata) else {
        return Err(fail(
            "engine_absent",
            format!(
                "no engine runs a .{} file",
                file.rsplit('.').next().unwrap_or_default()
            ),
        ));
    };
    let shard_set = shard_stem(file);
    let Assets {
        mut members,
        qwen21,
    } = assets(http, named, &entries, engine, repo, &metadata.sha).await?;
    let projectors = if engine == "llama.cpp" && matches!(role, "chat" | "utility" | "vision") {
        projector_choices(&entries, file)
    } else {
        Vec::new()
    };
    let projector = select_projector(&projectors, selected_projector)?;
    if let Some(projector) = projector {
        members.push((projector, "projector"));
    }
    let mut files = Vec::new();
    for (entry, part) in &members {
        files.push(ModelFile {
            source: None,
            path: entry.path.clone(),
            part: part.to_string(),
            size_bytes: entry.size,
            sha256: Some(asset_sha256(http, repo, &metadata.sha, entry).await?),
        });
    }
    let mut defaults = Defaults::default();
    if qwen21 {
        files.extend(qwen21_components(http).await?);
        defaults.image.width = Some(1024);
        defaults.image.height = Some(1024);
        defaults.image.cfg_scale = Some(6.0);
        defaults.image.sampler = Some("euler".into());
        defaults.image.offload_to_cpu = Some(true);
        defaults.image.vae_tiling = Some(true);
    }
    let vision = projector.is_some();
    let (_, tools, reasoning) = features(
        metadata.hub.gguf.as_ref(),
        &metadata.hub.config,
        &metadata.hub.tags,
        metadata.hub.pipeline_tag.as_deref(),
    );
    if let Err(error) = crate::model_identity::resolve(
        http,
        repo,
        Some((&metadata.hub.tags, &metadata.hub.card_data)),
    )
    .await
    {
        tracing::debug!("Resolving downloaded model publisher: {error:#}");
    }
    crate::model_identity::persist();
    Ok(ModelRecord {
        id: model_id(repo, file, projector.map(|entry| entry.path.as_str()))?,
        name: if engine == "whisper.cpp" {
            whisper_name(file).unwrap_or_else(|| repo_name.to_string())
        } else {
            repo_name.to_string()
        },
        publisher: owner.to_string(),
        role: role.to_string(),
        engine: engine.to_string(),
        format: format.to_string(),
        quantization: quantization(shard_set.as_deref().unwrap_or(file)),
        files,
        source: Source {
            kind: "huggingface".to_string(),
            repo: repo.to_string(),
            revision: metadata.sha,
        },
        max_context_length: None,
        params: None,
        capabilities: Capabilities {
            tasks: crate::model_tasks::declared(
                metadata.hub.pipeline_tag.as_deref(),
                &metadata.hub.tags,
            ),
            vision,
            tools,
            reasoning: reasoning.then(|| "on".to_owned()),
        },
        defaults,
        pinned: false,
        added_at: 0,
    })
}

fn model_id(repo: &str, file: &str, projector: Option<&str>) -> Result<String> {
    let (owner, name) = repo
        .split_once('/')
        .context("Model repository must be <owner>/<repository>")?;
    let shard_set = shard_stem(file);
    let mut identity = Sha256::new();
    identity.update(shard_set.as_deref().unwrap_or(file).as_bytes());
    if let Some(projector) = projector {
        identity.update([0]);
        identity.update(projector.as_bytes());
    }
    let variant = hex::encode(identity.finalize());
    Ok(format!(
        "{owner}/{}-{}",
        name.to_lowercase(),
        &variant[..12]
    ))
}

fn engine_of(
    path: &str,
    repo: &str,
    metadata: &Repository,
) -> Option<(&'static str, &'static str, &'static str)> {
    let name = name_of(path).to_lowercase();
    if path.ends_with(".gguf") && auxiliary_gguf(path) {
        return None;
    }
    let repo = repo.to_lowercase();
    if path == "modular_model_index.json"
        && metadata.hub.pipeline_tag.as_deref() == Some("text-to-audio")
    {
        return Some(("diffusers", "diffusers", "music"));
    }
    let image = matches!(
        metadata.hub.pipeline_tag.as_deref(),
        Some("text-to-image" | "image-to-image")
    ) || metadata.hub.tags.iter().any(|tag| {
        tag == "stable-diffusion" || (tag == "diffusers" && metadata.hub.pipeline_tag.is_none())
    });
    match path.rsplit('.').next()? {
        "gguf" if image => Some(("stable-diffusion.cpp", "gguf", "image")),
        "gguf" => gguf_role(&name, &repo, &metadata.hub).map(|role| ("llama.cpp", "gguf", role)),
        "safetensors" | "ckpt" if image && !path.contains('/') => Some((
            "stable-diffusion.cpp",
            if path.ends_with(".ckpt") {
                "ckpt"
            } else {
                "safetensors"
            },
            "image",
        )),
        "bin"
            if name.starts_with("ggml-")
                && (repo.contains("whisper")
                    || metadata.hub.pipeline_tag.as_deref()
                        == Some("automatic-speech-recognition")) =>
        {
            Some(("whisper.cpp", "ggml", "transcription"))
        }
        "onnx" if repo.contains("whisper") && name.contains("-encoder") => {
            Some(("sherpa-onnx", "onnx", "transcription"))
        }
        "onnx" if repo.contains("kokoro") || repo.contains("vits") || repo.contains("piper") => {
            Some(("sherpa-onnx", "onnx", "speech"))
        }
        _ => None,
    }
}

fn gguf_role(name: &str, repo: &str, metadata: &SearchRow) -> Option<&'static str> {
    let task = metadata.pipeline_tag.as_deref();
    let tagged = |tag: &str| task == Some(tag) || metadata.tags.iter().any(|value| value == tag);
    let architecture = metadata
        .gguf
        .as_ref()
        .and_then(|gguf| gguf.architecture.as_deref());
    let identified =
        |kind: &str| filename_segment(name, kind) || filename_segment(repo, kind) || tagged(kind);
    if architecture == Some("eagle3") || identified("eagle3") {
        return Some("draft-eagle3");
    }
    if identified("dspark") {
        return Some("draft-dspark");
    }
    if architecture == Some("dflash") || identified("dflash") {
        return Some("draft-dflash");
    }
    if identified("mtp") {
        return Some("draft-mtp");
    }
    if tagged("draft-model") || tagged("speculative-draft") || identified("draft") {
        return None;
    }
    let reranker = repo.contains("rerank")
        || name.contains("rerank")
        || tagged("reranker")
        || tagged("cross-encoder")
        || tagged("reranking")
        || tagged("text-ranking");
    if reranker {
        return (tagged("text-classification")
            || tagged("text-ranking")
            || tagged("reranking")
            || tagged("reranker")
            || tagged("cross-encoder"))
        .then_some("rerank");
    }
    if matches!(
        task,
        Some("text-classification" | "token-classification" | "fill-mask")
    ) {
        return None;
    }
    if tagged("sentence-similarity")
        || tagged("feature-extraction")
        || tagged("sentence-transformers")
        || matches!(
            architecture,
            Some("gemma-embedding" | "nomic-bert" | "nomic-bert-moe" | "jina-bert-v2")
        )
    {
        return Some("embedding");
    }
    if name.contains("embed") || repo.contains("embed") || architecture == Some("bert") {
        return None;
    }
    match task {
        Some("text-generation" | "image-text-to-text" | "text2text-generation") => Some("chat"),
        Some(_) => None,
        None => architecture
            .filter(|value| !value.is_empty())
            .map(|_| "chat"),
    }
}

/// The files one named file pulls with it, each with the part it plays.
/// Qwen Image 2.1 weights also need the encoder and VAE from their own
/// repositories, which `qwen21_components` names.
struct Assets<'a> {
    members: Vec<(&'a Entry, &'static str)>,
    qwen21: bool,
}

async fn assets<'a>(
    http: &reqwest::Client,
    named: &'a Entry,
    entries: &'a [Entry],
    engine: &str,
    repo: &str,
    revision: &str,
) -> Result<Assets<'a>> {
    if engine == "diffusers" {
        return Ok(Assets {
            members: music_assets(http, named, entries, repo, revision).await?,
            qwen21: false,
        });
    }
    let layout = if engine == "stable-diffusion.cpp" && named.path.ends_with(".gguf") {
        Some(image_gguf_layout(http, repo, revision, named).await?)
    } else {
        None
    };
    Ok(Assets {
        members: assets_with_layout(named, entries, engine, repo, layout)?,
        qwen21: matches!(layout, Some(crate::gguf::ImageLayout::Qwen21)),
    })
}

async fn qwen21_components(http: &reqwest::Client) -> Result<Vec<ModelFile>> {
    let mut files = Vec::new();
    for (repo, path, part) in [
        (
            "Comfy-Org/Qwen-Image-2.1",
            "vae/qwen_image_2.1_vae_bf16.safetensors",
            "vae",
        ),
        (
            "Qwen/Qwen3-VL-8B-Instruct-GGUF",
            "Qwen3VL-8B-Instruct-Q4_K_M.gguf",
            "llm",
        ),
    ] {
        let (metadata, entries) = listing(http, repo).await?;
        let entry = entries
            .iter()
            .find(|e| e.path == path)
            .context("Required Qwen Image 2.1 component is absent")?;
        files.push(ModelFile {
            path: path.into(),
            part: part.into(),
            size_bytes: entry.size,
            sha256: Some(asset_sha256(http, repo, &metadata.sha, entry).await?),
            source: Some(Source {
                kind: "huggingface".into(),
                repo: repo.into(),
                revision: metadata.sha,
            }),
        });
    }
    Ok(files)
}

async fn music_assets<'a>(
    http: &reqwest::Client,
    named: &'a Entry,
    entries: &'a [Entry],
    repo: &str,
    revision: &str,
) -> Result<Vec<(&'a Entry, &'static str)>> {
    let index: serde_json::Value =
        serde_json::from_slice(&asset_bytes(http, repo, revision, named).await?)?;
    anyhow::ensure!(
        index["_class_name"] == "MiniMaxMusic3ModularPipeline"
            && index["_blocks_class_name"] == "MiniMaxMusic3Blocks",
        "This modular audio pipeline has no installed adapter"
    );
    let components = [
        (
            "condition_encoder",
            "diffusers",
            "MiniMaxMusic3ConditionEncoder",
            true,
        ),
        ("language_model", "transformers", "Qwen3ForCausalLM", true),
        (
            "rvq_depth_decoder",
            "diffusers",
            "MiniMaxMusic3RVQDepthDecoder",
            true,
        ),
        (
            "scheduler",
            "diffusers",
            "FlowMatchEulerDiscreteScheduler",
            false,
        ),
        ("tokenizer", "transformers", "Qwen2Tokenizer", false),
        (
            "transformer",
            "diffusers",
            "MiniMaxMusic3Transformer1DModel",
            true,
        ),
        ("vocoder", "diffusers", "MiniMaxMusic3Vocoder", true),
    ];
    anyhow::ensure!(index.as_object().context("Pipeline index must be an object")?.keys().all(|key| key.starts_with('_') || components.iter().any(|(name, _, _, _)| key == name)), "Music pipeline declares an unsupported component");
    let mut chosen = vec![(named, "pipeline")];
    for (component, library, class, weights) in components {
        let value = &index[component];
        anyhow::ensure!(
            value[0] == library
                && value[1] == class
                && value[2]["subfolder"] == component
                && value[2]["pretrained_model_name_or_path"] == repo
                && value[2]["type_hint"][0] == library
                && value[2]["type_hint"][1] == class,
            "Unsupported or external music component {component}"
        );
        let prefix = format!("{component}/");
        let files: Vec<_> = entries
            .iter()
            .filter(|entry| {
                entry.path.starts_with(&prefix)
                    && matches!(
                        entry.path.rsplit('.').next(),
                        Some("json" | "safetensors" | "txt" | "model" | "jinja")
                    )
            })
            .collect();
        let required_config = match component {
            "tokenizer" => "tokenizer_config.json",
            "scheduler" => "scheduler_config.json",
            _ => "config.json",
        };
        anyhow::ensure!(
            files
                .iter()
                .any(|file| file.path == format!("{prefix}{required_config}")),
            "Missing {component} configuration"
        );
        if weights {
            anyhow::ensure!(
                files.iter().any(|file| file.path.ends_with(".safetensors")),
                "Missing {component} safetensors"
            );
        }
        for file in &files {
            if file.path.ends_with(".safetensors.index.json") {
                let shard_index: serde_json::Value =
                    serde_json::from_slice(&asset_bytes(http, repo, revision, file).await?)?;
                let map = shard_index["weight_map"]
                    .as_object()
                    .context("Invalid safetensors shard index")?;
                anyhow::ensure!(
                    !map.is_empty()
                        && map
                            .values()
                            .all(|value| value.as_str().is_some_and(|name| files
                                .iter()
                                .any(|file| file.path == format!("{prefix}{name}")))),
                    "Missing {component} weight shards"
                );
            }
        }
        chosen.extend(files.into_iter().map(|file| (file, "component")));
    }
    Ok(chosen)
}

async fn image_gguf_layout(
    http: &reqwest::Client,
    repo: &str,
    revision: &str,
    entry: &Entry,
) -> Result<crate::gguf::ImageLayout> {
    anyhow::ensure!(entry.size >= 24, "GGUF file is too short");
    let path = entry
        .path
        .split('/')
        .map(urlencoding)
        .collect::<Vec<_>>()
        .join("/");
    let url = format!("https://huggingface.co/{repo}/resolve/{revision}/{path}");
    let limit = entry.size.min(4 * 1024 * 1024) as usize;
    let mut target = limit.min(256 * 1024);
    let mut prefix = Vec::new();
    loop {
        let start = prefix.len();
        let response = authorized(http, &url)
            .header(
                reqwest::header::RANGE,
                format!("bytes={start}-{}", target - 1),
            )
            .header(reqwest::header::ACCEPT_ENCODING, "identity")
            .timeout(std::time::Duration::from_secs(30))
            .send()
            .await?
            .error_for_status()?;
        anyhow::ensure!(
            response.status() == reqwest::StatusCode::PARTIAL_CONTENT,
            "The model host did not honor a bounded GGUF header request"
        );
        let expected = format!("bytes {start}-{}/{}", target - 1, entry.size);
        anyhow::ensure!(
            response
                .headers()
                .get(reqwest::header::CONTENT_RANGE)
                .and_then(|header| header.to_str().ok())
                == Some(expected.as_str()),
            "The model host returned an unexpected GGUF byte range"
        );
        let mut stream = response.bytes_stream();
        while let Some(chunk) = stream.next().await {
            let chunk = chunk?;
            anyhow::ensure!(
                prefix.len() + chunk.len() <= target,
                "GGUF header response exceeds its requested range"
            );
            prefix.extend_from_slice(&chunk);
        }
        anyhow::ensure!(prefix.len() == target, "Incomplete GGUF header response");
        match crate::gguf::image_layout(&prefix) {
            Ok(layout) => return Ok(layout),
            Err(error)
                if error.chain().any(|cause| {
                    cause
                        .downcast_ref::<std::io::Error>()
                        .is_some_and(|error| error.kind() == std::io::ErrorKind::UnexpectedEof)
                }) =>
            {
                anyhow::ensure!(
                    target < limit,
                    "The GGUF tensor directory is incomplete or exceeds the 4 MiB inspection limit"
                );
                target = (target * 4).min(limit);
            }
            Err(error) => return Err(error),
        }
    }
}

fn assets_with_layout<'a>(
    named: &'a Entry,
    entries: &'a [Entry],
    engine: &str,
    repo: &str,
    layout: Option<crate::gguf::ImageLayout>,
) -> Result<Vec<(&'a Entry, &'static str)>> {
    let folder = named
        .path
        .rsplit_once('/')
        .map(|(folder, _)| folder)
        .unwrap_or("");
    let siblings: Vec<_> = entries
        .iter()
        .filter(|entry| {
            entry
                .path
                .rsplit_once('/')
                .map(|(dir, _)| dir)
                .unwrap_or("")
                == folder
        })
        .collect();
    let required = |path: &str| {
        entries
            .iter()
            .find(|entry| entry.path == path)
            .with_context(|| format!("model requires missing asset {path}"))
    };
    let unique = |predicate: &dyn Fn(&str) -> bool, description: &str| -> Result<&'a Entry> {
        let choices: Vec<_> = siblings
            .iter()
            .copied()
            .filter(|e| predicate(name_of(&e.path)))
            .collect();
        anyhow::ensure!(
            choices.len() == 1,
            "model requires one unambiguous {description} asset; found {}",
            choices.len()
        );
        Ok(choices[0])
    };
    if engine == "sherpa-onnx" {
        if name_of(&named.path).contains("-encoder") {
            let decoder = named.path.replacen("-encoder", "-decoder", 1);
            let stem = name_of(&named.path).split("-encoder").next().unwrap();
            let tokens = unique(
                &|name| name == format!("{stem}-tokens.txt"),
                "Whisper tokens",
            )?;
            return Ok(vec![
                (named, "encoder"),
                (required(&decoder)?, "decoder"),
                (tokens, "tokens"),
            ]);
        }
        let tokens = unique(&|name| name == "tokens.txt", "tokens")?;
        let kokoro = repo.to_lowercase().contains("kokoro");
        let mut chosen = vec![
            (named, if kokoro { "kokoro" } else { "vits" }),
            (tokens, "tokens"),
        ];
        if kokoro {
            chosen.push((unique(&|name| name == "voices.bin", "voices")?, "voices"));
        }
        let data_prefix = if folder.is_empty() {
            "espeak-ng-data/".to_owned()
        } else {
            format!("{folder}/espeak-ng-data/")
        };
        chosen.extend(
            entries
                .iter()
                .filter(|entry| entry.path.starts_with(&data_prefix))
                .map(|entry| (entry, "phonemes")),
        );
        anyhow::ensure!(
            chosen.iter().any(|(_, role)| *role == "phonemes"),
            "speech model requires its espeak-ng-data directory"
        );
        chosen.extend(
            siblings
                .iter()
                .copied()
                .filter(|entry| {
                    name_of(&entry.path).starts_with("lexicon") && entry.path.ends_with(".txt")
                })
                .map(|entry| (entry, "lexicon")),
        );
        return Ok(chosen);
    }
    if engine == "stable-diffusion.cpp" {
        if matches!(layout, Some(crate::gguf::ImageLayout::Qwen21)) {
            return Ok(vec![(named, "diffusion_model")]);
        }
        let name = name_of(&named.path).to_lowercase();
        anyhow::ensure!(
            !["clip", "t5", "vae", "lora", "mmproj"]
                .iter()
                .any(|prefix| name.starts_with(prefix)),
            "select diffusion weights, not a companion file"
        );
        let separate = match layout {
            Some(crate::gguf::ImageLayout::Complete) => false,
            Some(
                crate::gguf::ImageLayout::Flux
                | crate::gguf::ImageLayout::Sd3
                | crate::gguf::ImageLayout::Qwen21,
            ) => true,
            None => {
                repo.to_lowercase().contains("flux")
                    || name.starts_with("diffusion")
                    || name.starts_with("unet")
            }
        };
        let mut chosen = vec![(
            named,
            if separate {
                "diffusion_model"
            } else {
                "weights"
            },
        )];
        if separate {
            let vae = unique(&|n| n.starts_with("vae") || n == "ae.safetensors", "VAE")?;
            let clip = unique(
                &|n| n.starts_with("clip_l") || n.starts_with("clip-l"),
                "CLIP-L",
            )?;
            let t5 = unique(&|n| n.starts_with("t5"), "T5 text encoder")?;
            chosen.extend([(vae, "vae"), (clip, "clip_l"), (t5, "t5xxl")]);
            if matches!(layout, Some(crate::gguf::ImageLayout::Sd3))
                || siblings
                    .iter()
                    .any(|entry| name_of(&entry.path).starts_with("clip_g"))
            {
                chosen.push((unique(&|n| n.starts_with("clip_g"), "CLIP-G")?, "clip_g"));
            }
        }
        return Ok(chosen);
    }
    let chosen = if let Some(stem) = shard_stem(&named.path) {
        let mut shards: Vec<_> = entries
            .iter()
            .filter(|e| shard_stem(&e.path).as_ref() == Some(&stem))
            .collect();
        shards.sort_by(|a, b| a.path.cmp(&b.path));
        let (_, total) = shard_numbers(&named.path).context("invalid model shard name")?;
        anyhow::ensure!(
            total > 0 && shards.len() == total as usize,
            "model shard set is incomplete"
        );
        anyhow::ensure!(
            shards.iter().enumerate().all(|(index, entry)| {
                shard_numbers(&entry.path) == Some((index as u32 + 1, total))
            }),
            "model shard set has inconsistent numbering"
        );
        shards
            .into_iter()
            .map(|entry| (entry, "shard"))
            .collect::<Vec<_>>()
    } else {
        vec![(named, "weights")]
    };
    Ok(chosen)
}

fn verifiable(entry: &Entry) -> bool {
    entry.lfs.as_ref().is_some_and(|lfs| {
        lfs.oid.len() == 64 && lfs.oid.bytes().all(|byte| byte.is_ascii_hexdigit())
    }) || (entry.size <= 16 * 1024 * 1024
        && entry.oid.len() == 40
        && entry.oid.bytes().all(|byte| byte.is_ascii_hexdigit()))
}

async fn asset_sha256(
    http: &reqwest::Client,
    repo: &str,
    revision: &str,
    entry: &Entry,
) -> Result<String> {
    if let Some(lfs) = &entry.lfs {
        anyhow::ensure!(
            lfs.oid.len() == 64 && lfs.oid.bytes().all(|b| b.is_ascii_hexdigit()),
            "invalid asset checksum"
        );
        return Ok(lfs.oid.clone());
    }
    if !verifiable(entry) {
        return Err(unverifiable(&entry.path));
    }
    Ok(hex::encode(Sha256::digest(
        asset_bytes(http, repo, revision, entry).await?,
    )))
}

async fn asset_bytes(
    http: &reqwest::Client,
    repo: &str,
    revision: &str,
    entry: &Entry,
) -> Result<Vec<u8>> {
    anyhow::ensure!(
        verifiable(entry) && entry.size <= 16 * 1024 * 1024,
        "Model metadata is too large or has no checksum"
    );
    let path = entry
        .path
        .split('/')
        .map(urlencoding)
        .collect::<Vec<_>>()
        .join("/");
    let response = authorized(
        http,
        &format!("https://huggingface.co/{repo}/resolve/{revision}/{path}"),
    )
    .send()
    .await?
    .error_for_status()?;
    let mut bytes = Vec::new();
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        anyhow::ensure!(
            (bytes.len() + chunk.len()) as u64 <= entry.size,
            "asset exceeds its published size: {}",
            entry.path
        );
        bytes.extend_from_slice(&chunk);
    }
    anyhow::ensure!(
        bytes.len() as u64 == entry.size,
        "asset size changed for {}",
        entry.path
    );
    if let Some(lfs) = &entry.lfs {
        anyhow::ensure!(
            hex::encode(Sha256::digest(&bytes)) == lfs.oid,
            "Metadata SHA-256 mismatch for {}",
            entry.path
        );
        return Ok(bytes);
    }
    let mut git = sha1::Sha1::new();
    git.update(format!("blob {}\0", bytes.len()).as_bytes());
    git.update(&bytes);
    anyhow::ensure!(
        hex::encode(git.finalize()) == entry.oid,
        "Git blob checksum mismatch for {}",
        entry.path
    );
    Ok(bytes)
}

/// One repository the listing names, with what Hugging Face states about
/// it: who published it, the model it quantises, how it is used, and what
/// its GGUF header says about its size, its architecture and its window.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    pub identity: crate::contract::ModelIdentity,
    pub formats: Vec<String>,
    pub tasks: Vec<String>,
    pub repo: String,
    pub author: String,
    /// The repository the weights were quantised from, where the card
    /// names one; the maker's own repository more often than not.
    pub base_model: Option<String>,
    pub downloads: u64,
    pub likes: u64,
    /// A gated repository needs the stored token before its files are read.
    pub gated: bool,
    pub updated_at: Option<String>,
    pub pipeline: Option<String>,
    pub architecture: Option<String>,
    pub params: Option<u64>,
    pub context_length: Option<u64>,
    pub vision: bool,
    pub tools: bool,
    pub reasoning: bool,
}

#[derive(Clone, Deserialize)]
struct Gguf {
    #[serde(default)]
    total: Option<u64>,
    #[serde(default)]
    architecture: Option<String>,
    #[serde(default)]
    context_length: Option<u64>,
    #[serde(default)]
    chat_template: Option<String>,
}

#[derive(Deserialize)]
struct SearchRow {
    id: String,
    #[serde(default, rename = "trendingScore")]
    trending_score: f64,
    #[serde(default)]
    author: Option<String>,
    #[serde(default)]
    downloads: u64,
    #[serde(default)]
    likes: u64,
    #[serde(default)]
    gated: serde_json::Value,
    #[serde(default, rename = "lastModified")]
    last_modified: Option<String>,
    #[serde(default, rename = "pipeline_tag")]
    pipeline_tag: Option<String>,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default)]
    gguf: Option<Gguf>,
    #[serde(default)]
    config: serde_json::Value,
    #[serde(default, rename = "cardData")]
    card_data: serde_json::Value,
    #[serde(default)]
    safetensors: serde_json::Value,
}

/// What an `expand[]` query names, so the answer carries the fields the
/// listing shows and nothing the default answer would add.
const EXPAND: &str = "expand[]=author&expand[]=downloads&expand[]=likes&expand[]=gated\
&expand[]=lastModified&expand[]=pipeline_tag&expand[]=tags&expand[]=gguf&expand[]=config&expand[]=trendingScore&expand[]=cardData&expand[]=safetensors";

/// The GGUF repositories a listing names: the ones a query matches, or
/// with no query the whole set, in the order `sort` asks for — `trending`,
/// `downloads`, `likes` or `updated`. The query is the user's own
/// keystroke; nothing here runs on a timer.
pub async fn search(
    http: &reqwest::Client,
    query: &str,
    sort: &str,
    task: &str,
) -> Result<Vec<Found>> {
    let sort = match sort {
        "downloads" => "downloads",
        "likes" => "likes",
        "updated" => "lastModified",
        _ => "trendingScore",
    };
    let search = if query.is_empty() {
        String::new()
    } else {
        format!("&search={}", urlencoding(query))
    };
    let mut filters: Vec<&str> = match task {
        "" | "text" => vec!["filter=gguf"],
        "image" => vec!["pipeline_tag=text-to-image"],
        "transcription" => vec!["pipeline_tag=automatic-speech-recognition"],
        "speech" => vec!["pipeline_tag=text-to-speech"],
        "music" => vec!["pipeline_tag=text-to-audio&filter=diffusers"],
        "embedding" => vec![
            "filter=gguf&pipeline_tag=feature-extraction",
            "filter=gguf&pipeline_tag=sentence-similarity",
        ],
        "rerank" => vec![
            "filter=gguf&pipeline_tag=text-classification",
            "filter=gguf&pipeline_tag=text-ranking",
            "filter=gguf&filter=reranker",
        ],
        "draft" => vec![
            "filter=gguf&search=eagle3",
            "filter=gguf&search=dflash",
            "filter=gguf&search=dspark",
            "filter=gguf&search=mtp",
        ],
        "all" => vec![
            "filter=gguf",
            "pipeline_tag=text-to-image&filter=diffusers",
            "pipeline_tag=text-to-audio&filter=diffusers",
            "filter=ggml",
            "filter=onnx&pipeline_tag=text-to-speech",
            "filter=onnx&pipeline_tag=automatic-speech-recognition",
        ],
        _ => return Err(fail("invalid_request", "unknown model task")),
    };
    if !query.is_empty() && task == "draft" {
        filters = vec!["filter=gguf"];
    } else if !query.is_empty() && matches!(task, "embedding" | "rerank") {
        filters.push("filter=gguf");
    }
    let requests = filters.into_iter().map(|filter| {
        let url = format!("https://huggingface.co/api/models?{filter}{search}&limit=30&sort={sort}&direction=-1&{EXPAND}");
        async move {
            let resp = authorized(http, &url).send().await.context("searching Hugging Face")?;
            if !resp.status().is_success() {
                return Err(fail("upstream_unavailable", format!("Hugging Face answered {} for that search", resp.status())));
            }
            resp.json::<Vec<SearchRow>>().await.context("parsing the search answer")
        }
    });
    let mut rows = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for answer in futures_util::future::join_all(requests).await {
        for row in answer? {
            if matches!(task, "embedding" | "rerank" | "text" | "" | "draft") {
                let role = gguf_role("", &row.id.to_lowercase(), &row);
                let expected = if matches!(task, "" | "text") {
                    "chat"
                } else {
                    task
                };
                if if task == "draft" {
                    !role.is_some_and(|role| role.starts_with("draft-"))
                } else {
                    role != Some(expected)
                } {
                    continue;
                }
            }
            if seen.insert(row.id.clone()) {
                rows.push(row);
            }
        }
    }
    match sort {
        "downloads" => rows.sort_by_key(|row| std::cmp::Reverse(row.downloads)),
        "likes" => rows.sort_by_key(|row| std::cmp::Reverse(row.likes)),
        "lastModified" => rows.sort_by(|left, right| right.last_modified.cmp(&left.last_modified)),
        _ => rows.sort_by(|left, right| right.trending_score.total_cmp(&left.trending_score)),
    }
    rows.truncate(30);
    Ok(describe_rows(http, rows).await)
}

async fn describe_rows(http: &reqwest::Client, rows: Vec<SearchRow>) -> Vec<Found> {
    use futures_util::{stream, StreamExt};
    let rows = stream::iter(rows)
        .map(|row| describe(http, row))
        .buffered(6)
        .collect()
        .await;
    crate::model_identity::persist();
    rows
}

async fn describe(http: &reqwest::Client, r: SearchRow) -> Found {
    let identity =
        match crate::model_identity::resolve(http, &r.id, Some((&r.tags, &r.card_data))).await {
            Ok(identity) => identity,
            Err(error) => {
                tracing::debug!(repo = r.id, "Resolving publisher identity: {error:#}");
                crate::model_identity::hub(&r.id)
            }
        };
    let author = r
        .author
        .unwrap_or_else(|| r.id.split('/').next().unwrap_or_default().to_string());
    // A `base_model:<repo>` tag names the source; the relation
    // tags (`base_model:quantized:<repo>`) repeat it with a verb.
    let base_model = r
        .tags
        .iter()
        .filter_map(|t| t.strip_prefix("base_model:"))
        .find(|rest| !rest.contains(':'))
        .map(str::to_string);
    let (vision, tools, reasoning) = features(
        r.gguf.as_ref(),
        &r.config,
        &r.tags,
        r.pipeline_tag.as_deref(),
    );
    Found {
        identity,
        formats: [
            "gguf",
            "ggml",
            "safetensors",
            "mlx",
            "onnx",
            "pytorch",
            "tf",
            "flax",
            "coreml",
            "diffusers",
        ]
        .into_iter()
        .filter(|format| r.tags.iter().any(|tag| tag.eq_ignore_ascii_case(format)))
        .map(str::to_owned)
        .collect(),
        tasks: crate::model_tasks::declared(r.pipeline_tag.as_deref(), &r.tags),
        vision,
        tools,
        reasoning,
        repo: r.id,
        author,
        base_model,
        downloads: r.downloads,
        likes: r.likes,
        gated: r.gated.as_bool() != Some(false) && !r.gated.is_null(),
        updated_at: r.last_modified,
        pipeline: r.pipeline_tag,
        architecture: r
            .gguf
            .as_ref()
            .and_then(|g| g.architecture.clone())
            .or_else(|| r.config["model_type"].as_str().map(str::to_owned))
            .or_else(|| r.config["architectures"][0].as_str().map(str::to_owned)),
        params: r
            .gguf
            .as_ref()
            .and_then(|g| g.total)
            .or_else(|| r.safetensors["total"].as_u64())
            .filter(|value| *value > 0),
        context_length: r
            .gguf
            .as_ref()
            .and_then(|g| g.context_length)
            .or_else(|| r.config["max_position_embeddings"].as_u64())
            .or_else(|| {
                r.config
                    .pointer("/text_config/max_position_embeddings")
                    .and_then(serde_json::Value::as_u64)
            }),
    }
}

fn features(
    gguf: Option<&Gguf>,
    config: &serde_json::Value,
    tags: &[String],
    pipeline: Option<&str>,
) -> (bool, bool, bool) {
    let template = gguf
        .and_then(|value| value.chat_template.as_deref())
        .unwrap_or_default();
    let tokenizer = config
        .pointer("/tokenizer_config/chat_template")
        .map(serde_json::Value::to_string)
        .unwrap_or_default();
    let (tools, reasoning) =
        crate::gguf::template_capabilities(&format!("{template}\n{tokenizer}"));
    let tagged = |word: &str| tags.iter().any(|tag| tag.eq_ignore_ascii_case(word));
    (
        matches!(
            pipeline,
            Some(
                "image-text-to-text"
                    | "image-to-text"
                    | "visual-question-answering"
                    | "document-question-answering"
            )
        ) || tagged("vision")
            || ["<image>", "<|image", "<|vision_start|>", "[IMG]"]
                .iter()
                .any(|mark| template.contains(mark) || tokenizer.contains(mark)),
        tools || tagged("tool-use") || tagged("function-calling"),
        reasoning || tagged("thinking") || tagged("reasoning"),
    )
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Related {
    models: Vec<Found>,
    next: Option<String>,
}

pub async fn related(
    http: &reqwest::Client,
    repo: &str,
    relation: &str,
    cursor: Option<&str>,
) -> Result<Related> {
    anyhow::ensure!(
        ["quantized", "finetune", "adapter", "merge"].contains(&relation),
        "Unknown model relationship"
    );
    anyhow::ensure!(
        repo.split('/').count() == 2 && repo.split('/').all(crate::library::safe_segment),
        "Invalid repository"
    );
    let tag = format!("base_model:{relation}:{repo}");
    let mut url = reqwest::Url::parse("https://huggingface.co/api/models")?;
    url.query_pairs_mut()
        .append_pair("filter", &tag)
        .append_pair("limit", "30")
        .append_pair("sort", "downloads")
        .append_pair("direction", "-1");
    for (key, value) in
        reqwest::Url::parse(&format!("https://huggingface.co/?{EXPAND}"))?.query_pairs()
    {
        url.query_pairs_mut().append_pair(&key, &value);
    }
    if let Some(cursor) = cursor {
        anyhow::ensure!(cursor.len() <= 8192, "Invalid pagination cursor");
        url.query_pairs_mut().append_pair("cursor", cursor);
    }
    let response = authorized(http, url.as_str())
        .send()
        .await?
        .error_for_status()?;
    let next = next_link(&response)
        .and_then(|url| reqwest::Url::parse(&url).ok())
        .and_then(|url| {
            url.query_pairs()
                .find(|(key, _)| key == "cursor")
                .map(|(_, value)| value.into_owned())
        });
    let rows = response.json::<Vec<SearchRow>>().await?;
    Ok(Related {
        models: describe_rows(
            http,
            rows.into_iter()
                .filter(|row| row.tags.iter().any(|t| t.eq_ignore_ascii_case(&tag)))
                .collect(),
        )
        .await,
        next,
    })
}

/// A repository's model card, as the markdown after its front matter.
pub async fn readme(http: &reqwest::Client, repo: &str) -> Result<String> {
    let url = format!("https://huggingface.co/{repo}/raw/{REVISION}/README.md");
    let resp = authorized(http, &url)
        .send()
        .await
        .with_context(|| format!("reading the card of {repo}"))?;
    if !resp.status().is_success() {
        return Err(fail(
            "model_unknown",
            format!("{repo} answered {} for its card", resp.status()),
        ));
    }
    let text = resp.text().await.context("reading the card")?;
    Ok(strip_front_matter(&text).to_string())
}

/// The text after a leading `---` block, or the whole text without one.
fn strip_front_matter(text: &str) -> &str {
    let mut lines = text.split_inclusive('\n');
    let Some(first) = lines.next() else {
        return text;
    };
    if first.trim_end_matches(['\r', '\n']) != "---" {
        return text;
    }
    let mut offset = first.len();
    for line in lines {
        offset += line.len();
        if line.trim_end_matches(['\r', '\n']) == "---" {
            return text[offset..].trim_start_matches(['\r', '\n']);
        }
    }
    text
}

/// Percent-encodes what a query string cannot carry raw.
fn urlencoding(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char)
            }
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

/// One file of a repository a pull can name: the whole shard set where it
/// is a numbered shard, and the weights with the projector beside them
/// where there is one.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Candidate {
    pub id: String,
    pub path: String,
    pub quantization: String,
    /// Every byte the pull writes for this file, its set and its projector.
    pub size_bytes: u64,
    pub engine: String,
    /// Whether every byte of it publishes a checksum; a pull refuses the
    /// rest by name rather than downloading them unverified.
    pub verifiable: bool,
    pub components: Vec<String>,
    pub projector: bool,
    pub projector_options: Vec<ProjectorOption>,
    pub role: String,
    pub format: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectorOption {
    pub path: String,
    pub id: String,
    pub size_bytes: u64,
    pub verifiable: bool,
}

/// What a repository holds: the files an engine on this machine could run,
/// and how many files it publishes in all — a repository whose whole
/// listing yields no candidate is one no engine here runs.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listing {
    pub repo: String,
    pub model: Found,
    pub files: usize,
    pub candidates: Vec<Candidate>,
    pub capabilities: crate::contract::CatalogCapabilities,
}

/// The quantisations and files of one repository, as Discover lists them.
pub async fn candidates(http: &reqwest::Client, repo: &str) -> Result<Listing> {
    let (metadata, entries) = listing(http, repo).await?;
    let mut candidates = Vec::new();
    // The Qwen Image 2.1 companions are read once for every candidate that
    // needs them; a failed read is each of those candidates' reason.
    let mut qwen21_companions: Option<std::result::Result<Vec<ModelFile>, String>> = None;
    for entry in &entries {
        let Some((engine, format, role)) = engine_of(&entry.path, repo, &metadata) else {
            continue;
        };
        let set = shard_stem(&entry.path);
        if set.is_some() && !entry.path.contains("-00001-of-") {
            continue;
        }
        let (mut members, qwen21, mut reason) =
            match assets(http, entry, &entries, engine, repo, &metadata.sha).await {
                Ok(assets) => (assets.members, assets.qwen21, None),
                Err(error) => (vec![(entry, "weights")], false, Some(error.to_string())),
            };
        let projectors = if engine == "llama.cpp" && matches!(role, "chat" | "utility" | "vision") {
            projector_choices(&entries, &entry.path)
        } else {
            Vec::new()
        };
        let selected = (projectors.len() == 1).then(|| projectors[0]);
        if let Some(projector) = selected {
            members.push((projector, "projector"));
        }
        let projector_options = if projectors.len() > 1 {
            projectors
                .iter()
                .map(|projector| {
                    Ok(ProjectorOption {
                        path: projector.path.clone(),
                        id: model_id(repo, &entry.path, Some(&projector.path))?,
                        size_bytes: projector.size,
                        verifiable: verifiable(projector),
                    })
                })
                .collect::<Result<Vec<_>>>()?
        } else {
            Vec::new()
        };
        let mut components = Vec::new();
        if qwen21 {
            let companions = match &qwen21_companions {
                Some(companions) => companions,
                None => qwen21_companions.insert(
                    qwen21_components(http)
                        .await
                        .map_err(|error| error.to_string()),
                ),
            };
            match companions {
                Ok(files) => components = files.clone(),
                Err(error) => reason = reason.or_else(|| Some(error.clone())),
            }
        }
        candidates.push(Candidate {
            id: model_id(
                repo,
                &entry.path,
                selected.map(|projector| projector.path.as_str()),
            )?,
            path: entry.path.clone(),
            quantization: quantization(set.as_deref().unwrap_or(&entry.path)),
            size_bytes: members.iter().map(|(e, _)| e.size).sum::<u64>()
                + components.iter().map(|file| file.size_bytes).sum::<u64>(),
            components: components
                .iter()
                .map(|file| format!("{}: {}", file.part, file.path))
                .collect(),
            engine: engine.to_string(),
            verifiable: reason.is_none() && members.iter().all(|(e, _)| verifiable(e)),
            projector: !projectors.is_empty(),
            projector_options,
            role: role.to_owned(),
            format: format.to_owned(),
            reason,
        });
    }
    candidates.sort_by_key(|candidate| candidate.size_bytes);
    let (vision, tools, reasoning) = features(
        metadata.hub.gguf.as_ref(),
        &metadata.hub.config,
        &metadata.hub.tags,
        metadata.hub.pipeline_tag.as_deref(),
    );
    let tasks =
        crate::model_tasks::declared(metadata.hub.pipeline_tag.as_deref(), &metadata.hub.tags);
    let mut model = describe(http, metadata.hub).await;
    for entry in &entries {
        let path = entry.path.to_ascii_lowercase();
        let format = if path.ends_with(".gguf") {
            Some("gguf")
        } else if path.ends_with(".safetensors") {
            Some("safetensors")
        } else if path.ends_with(".onnx") {
            Some("onnx")
        } else if path.ends_with(".mlmodel") {
            Some("coreml")
        } else if path.ends_with(".tflite") {
            Some("tflite")
        } else if path.starts_with("pytorch_model") && path.ends_with(".bin") {
            Some("pytorch")
        } else {
            None
        };
        if let Some(format) = format {
            if !model.formats.iter().any(|known| known == format) {
                model.formats.push(format.into());
            }
        }
    }
    crate::model_identity::persist();
    Ok(Listing {
        repo: repo.to_string(),
        files: entries.len(),
        candidates,
        capabilities: crate::contract::CatalogCapabilities {
            tasks,
            vision,
            tools,
            reasoning,
        },
        model,
    })
}

fn unverifiable(path: &str) -> anyhow::Error {
    fail(
        "checksum_unavailable",
        format!(
            "{} publishes no checksum, so its bytes are never written",
            name_of(path)
        ),
    )
}

fn name_of(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

fn filename_segment(path: &str, segment: &str) -> bool {
    name_of(path)
        .split(|ch: char| !ch.is_ascii_alphanumeric())
        .any(|part| part.eq_ignore_ascii_case(segment))
}

fn auxiliary_gguf(path: &str) -> bool {
    ["mmproj", "imatrix"]
        .iter()
        .any(|segment| filename_segment(path, segment))
}

/// The name a shard set shares, for a file named `…-00001-of-000NN.gguf`.
fn shard_stem(path: &str) -> Option<String> {
    let stem = path.strip_suffix(".gguf")?;
    let (rest, total) = stem.rsplit_once('-')?;
    let (rest, of) = rest.rsplit_once('-')?;
    let (head, index) = rest.rsplit_once('-')?;
    let numbered = |s: &str| s.len() == 5 && s.bytes().all(|b| b.is_ascii_digit());
    (of == "of" && numbered(index) && numbered(total)).then(|| head.to_string())
}

fn shard_numbers(path: &str) -> Option<(u32, u32)> {
    let stem = path.strip_suffix(".gguf")?;
    let (head, total) = stem.rsplit_once("-of-")?;
    let (_, index) = head.rsplit_once('-')?;
    Some((index.parse().ok()?, total.parse().ok()?))
}

fn projector_choices<'a>(entries: &'a [Entry], file: &str) -> Vec<&'a Entry> {
    let folder = file.rsplit_once('/').map(|(dir, _)| dir).unwrap_or("");
    entries
        .iter()
        .filter(|e| {
            e.path != file
                && e.path.rsplit_once('/').map(|(dir, _)| dir).unwrap_or("") == folder
                && filename_segment(&e.path, "mmproj")
                && e.path.ends_with(".gguf")
        })
        .collect()
}

fn select_projector<'a>(
    options: &[&'a Entry],
    selected: Option<&str>,
) -> Result<Option<&'a Entry>> {
    match selected {
        Some(path) => options
            .iter()
            .copied()
            .find(|entry| entry.path == path)
            .map(Some)
            .ok_or_else(|| {
                fail(
                    "invalid_request",
                    "The selected vision projector is not an eligible companion of this model",
                )
            }),
        None if options.len() > 1 => Err(fail(
            "invalid_request",
            "Choose a vision projector before downloading this model",
        )),
        None => Ok(options.first().copied()),
    }
}

/// The model a whisper.cpp weights file holds, from its `ggml-<size>[.en][-tdrz][-q…].bin`
/// name: one repository publishes every size, so the repository name alone
/// does not tell them apart.
fn whisper_name(file: &str) -> Option<String> {
    let stem = name_of(file)
        .to_ascii_lowercase()
        .strip_prefix("ggml-")?
        .strip_suffix(".bin")?
        .to_owned();
    let stem = match stem.rsplit_once('-') {
        Some((name, quant)) if quant.starts_with('q') => name.to_owned(),
        _ => stem,
    };
    let (stem, diarization) = match stem.strip_suffix("-tdrz") {
        Some(name) => (name, true),
        None => (stem.as_str(), false),
    };
    let (stem, english) = match stem.strip_suffix(".en") {
        Some(name) => (name, true),
        None => (stem, false),
    };
    let variant = match stem {
        "tiny" => "Tiny",
        "base" => "Base",
        "small" => "Small",
        "medium" => "Medium",
        "large" => "Large",
        "large-v1" => "Large v1",
        "large-v2" => "Large v2",
        "large-v3" => "Large v3",
        "large-v3-turbo" => "Large v3 Turbo",
        _ => return None,
    };
    let mut name = format!("Whisper {variant}");
    if english {
        name.push_str(" English");
    }
    if diarization {
        name.push_str(" TinyDiarize");
    }
    Some(name)
}

/// The quantisation suffix after a filename separator, preserving its underscores.
fn quantization(file: &str) -> String {
    let stem = file
        .strip_suffix(".gguf")
        .or_else(|| file.strip_suffix(".bin"))
        .unwrap_or(file);
    let name = name_of(stem).to_ascii_uppercase();
    for (offset, _) in name.char_indices() {
        if offset > 0 && !matches!(name.as_bytes()[offset - 1], b'-' | b'.' | b'_') {
            continue;
        }
        let token = &name[offset..];
        let quant = token.strip_prefix("UD-").unwrap_or(token);
        if ["IQ", "BF", "MXFP", "NVFP", "TQ", "Q", "F"]
            .iter()
            .filter_map(|prefix| quant.strip_prefix(prefix))
            .any(|rest| {
                rest.as_bytes().first().is_some_and(u8::is_ascii_digit)
                    && rest
                        .bytes()
                        .all(|ch| ch.is_ascii_alphanumeric() || ch == b'_')
            })
        {
            return token.to_owned();
        }
    }
    String::new()
}
