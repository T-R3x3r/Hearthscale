//! The Hugging Face repository listing, which is where a discovered file's
//! sha256 comes from: large files publish an LFS digest, and small assets
//! are verified against their Git blob identifiers before their SHA-256
//! digests are recorded.
//!
//! An adapter is chosen from the repository task and its asset layout.
//! Downloads pin a repository commit and verify LFS hashes or Git blobs.

use std::collections::HashMap;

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

/// Whose read of Hugging Face a request is. The person's own, on this
/// computer, presents the token they stored, which reaches their private
/// repositories and the gated ones they accepted. An app's or a paired
/// computer's presents none and reaches what is public alone.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Reach {
    Person,
    Public,
}

/// A request to Hugging Face, with the stored token where the read is the
/// person's and one is stored: a gated repository answers 401 without it,
/// and a public one is read the same either way.
fn authorized(http: &reqwest::Client, reach: Reach, url: &str) -> reqwest::RequestBuilder {
    let request = http.get(url);
    match (reach, stored_token()) {
        (Reach::Person, Some(token)) => request.bearer_auth(token),
        _ => request,
    }
}

pub(crate) async fn identity_metadata(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
) -> Result<serde_json::Value> {
    authorized(
        http,
        reach,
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

/// The picture the Hub shows for a user or an organisation. None where
/// the Hub names none, or names one off its own `https:` hosts, of a type
/// the Server does not keep, or larger than it keeps.
pub(crate) async fn publisher_picture(
    http: &reqwest::Client,
    reach: Reach,
    owner: &str,
) -> Result<Option<crate::publisher_pictures::Picture>> {
    use crate::publisher_pictures::{Picture, MAX_BYTES, TYPES};
    let mut named = None;
    for kind in ["organizations", "users"] {
        let answer = authorized(
            http,
            reach,
            &format!("https://huggingface.co/api/{kind}/{owner}/avatar"),
        )
        .timeout(std::time::Duration::from_secs(8))
        .send()
        .await?;
        if answer.status() == reqwest::StatusCode::NOT_FOUND {
            continue;
        }
        let answer: serde_json::Value = answer
            .error_for_status()?
            .json()
            .await
            .context("Reading a publisher's picture address")?;
        named = answer["avatarUrl"].as_str().map(str::to_owned);
        break;
    }
    let Some(named) = named else {
        return Ok(None);
    };
    let url = reqwest::Url::parse("https://huggingface.co/")?.join(&named)?;
    if url.scheme() != "https"
        || !url
            .host_str()
            .is_some_and(|host| host == "huggingface.co" || host.ends_with(".huggingface.co"))
    {
        return Ok(None);
    }
    let mut answer = authorized(http, reach, url.as_str())
        .header(reqwest::header::ACCEPT, TYPES.join(", "))
        .timeout(std::time::Duration::from_secs(8))
        .send()
        .await?;
    if answer.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    answer = answer.error_for_status()?;
    let Some(media_type) = answer
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(';').next())
        .map(|value| value.trim().to_ascii_lowercase())
        .filter(|value| TYPES.contains(&value.as_str()))
    else {
        return Ok(None);
    };
    if answer
        .content_length()
        .is_some_and(|length| length > MAX_BYTES as u64)
    {
        return Ok(None);
    }
    let mut bytes = Vec::new();
    while let Some(part) = answer.chunk().await? {
        if bytes.len() + part.len() > MAX_BYTES {
            return Ok(None);
        }
        bytes.extend_from_slice(&part);
    }
    Ok((!bytes.is_empty()).then_some(Picture { media_type, bytes }))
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

async fn listing(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
) -> Result<(Repository, Vec<Entry>)> {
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
    let metadata: Repository = authorized(
        http,
        reach,
        &format!("https://huggingface.co/api/models/{repo}"),
    )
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
        let response = authorized(http, reach, &url)
            .send()
            .await?
            .error_for_status()?;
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

/// One companion a pull names for a role the repository lacks: a weights
/// file in any repository.
#[derive(serde::Deserialize)]
pub struct Companion {
    pub role: String,
    pub repo: String,
    pub file: String,
}

/// The record one repository file names: the file itself, the shard set it
/// belongs to or the projector beside it, each with the sha256 the listing
/// publishes, and the companions the pull names for the roles the
/// repository lacks.
pub async fn record(
    http: &reqwest::Client,
    repo: &str,
    file: &str,
    selected_projector: Option<&str>,
    companions: &[Companion],
    pipelines: Option<&[String]>,
) -> Result<ModelRecord> {
    let Some((owner, repo_name)) = repo.split_once('/') else {
        return Err(fail(
            "model_unknown",
            format!("{repo} is not <owner>/<repository>"),
        ));
    };
    let reach = Reach::Person;
    let (metadata, entries) = listing(http, reach, repo).await?;
    let Some(named) = entries.iter().find(|e| e.path == file) else {
        return Err(fail(
            "model_unknown",
            format!("{repo} publishes no file named {file}"),
        ));
    };
    if file.ends_with(".gguf") && architecture(&metadata) == Some(crate::audiocpp::ARCHITECTURE) {
        if selected_projector.is_some() || !companions.is_empty() {
            return Err(fail(
                "invalid_request",
                "An audio.cpp model takes no companion files",
            ));
        }
        return audiocpp_record(http, reach, repo, metadata, &entries, named).await;
    }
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
        missing,
        offers,
    } = assets(
        http,
        reach,
        named,
        &entries,
        engine,
        repo,
        &metadata.sha,
        pipelines,
    )
    .await?;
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
            sha256: Some(asset_sha256(http, reach, repo, &metadata.sha, entry).await?),
            at: None,
        });
    }
    for role in &missing {
        let Some(companion) = companions.iter().find(|c| c.role == *role) else {
            return Err(fail(
                "invalid_request",
                format!(
                    "Choose the {} this model loads beside its weights",
                    role_label(role)
                ),
            ));
        };
        files.push(companion_file(http, reach, companion).await?);
    }
    for role in &offers {
        if let Some(companion) = companions.iter().find(|c| c.role == *role) {
            files.push(companion_file(http, reach, companion).await?);
        }
    }
    if let Some(extra) = companions
        .iter()
        .find(|c| !missing.iter().chain(&offers).any(|role| c.role == *role))
    {
        return Err(fail(
            "invalid_request",
            format!("This model takes no {} companion", role_label(&extra.role)),
        ));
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
        reach,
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
        name: model_name(repo_name, shard_set.as_deref().unwrap_or(file), format),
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
        defaults: Defaults::default(),
        spec: None,
        added_at: 0,
    })
}

/// A companion as the record carries it: pinned to its own repository's
/// commit, with the checksum that repository publishes.
async fn companion_file(
    http: &reqwest::Client,
    reach: Reach,
    companion: &Companion,
) -> Result<ModelFile> {
    let (metadata, entries) = listing(http, reach, &companion.repo).await?;
    let Some(entry) = entries
        .iter()
        .find(|e| e.path == companion.file && fills(&companion.role, &e.path))
    else {
        return Err(fail(
            "invalid_request",
            format!(
                "{} publishes no {} file named {}",
                companion.repo,
                role_label(&companion.role),
                companion.file
            ),
        ));
    };
    Ok(ModelFile {
        source: Some(Source {
            kind: "huggingface".into(),
            repo: companion.repo.clone(),
            revision: metadata.sha.clone(),
        }),
        path: entry.path.clone(),
        part: companion.role.clone(),
        size_bytes: entry.size,
        sha256: Some(asset_sha256(http, reach, &companion.repo, &metadata.sha, entry).await?),
        at: None,
    })
}

/// A file that can fill a companion role: where it is, how big it is,
/// and whether its checksum is published.
#[derive(Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanionOption {
    pub repo: String,
    pub path: String,
    pub size_bytes: u64,
    pub verifiable: bool,
}

impl CompanionOption {
    fn new(repo: &str, entry: &Entry) -> Self {
        Self {
            repo: repo.to_owned(),
            path: entry.path.clone(),
            size_bytes: entry.size,
            verifiable: verifiable(entry),
        }
    }
}

/// Every file of a repository a companion role could be filled from, the
/// ones whose names fit the role first, without the files whose checksums
/// the Hub hides.
pub async fn companion_files(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    role: &str,
) -> Result<Vec<CompanionOption>> {
    let (_, entries) = listing(http, reach, repo).await?;
    let mut files: Vec<(bool, CompanionOption)> = entries
        .iter()
        .filter(|entry| !hidden(entry) && fills(role, &entry.path))
        .map(|entry| {
            (
                suits(role, name_of(&entry.path)),
                CompanionOption::new(repo, entry),
            )
        })
        .collect();
    files.sort_by_key(|(fits, file)| (!fits, file.path.clone()));
    Ok(files.into_iter().map(|(_, file)| file).collect())
}

/// The name a repository file's model goes by: the repository's own name,
/// or, where the file is a model of its own rather than one quantisation
/// of the repository's model, that name with the file's stem after it.
fn model_name(repo_name: &str, file: &str, format: &str) -> String {
    let stem = name_of(file);
    let stem = stem.rsplit_once('.').map_or(stem, |(stem, _)| stem);
    let quant = quantization(file);
    let stem = if quant.is_empty() {
        stem.to_owned()
    } else {
        stem.trim_end_matches(['-', '_', '.'])
            .strip_suffix(&quant)
            .map(|rest| rest.trim_end_matches(['-', '_', '.']))
            .unwrap_or(stem)
            .to_owned()
    };
    let compact = |value: &str| {
        value
            .to_ascii_lowercase()
            .split(|ch: char| !ch.is_ascii_alphanumeric())
            .filter(|part| !part.is_empty() && *part != format && *part != "gguf")
            .collect::<Vec<_>>()
            .join("")
    };
    let (name, repo) = (compact(&stem), compact(repo_name));
    if name.is_empty() || repo.contains(&name) || name.contains(&repo) {
        return repo_name.to_owned();
    }
    let stem = stem
        .strip_prefix(&format!("{format}-"))
        .or_else(|| stem.strip_prefix(&format!("{format}_")))
        .unwrap_or(&stem);
    format!("{repo_name} {stem}")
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

/// The architecture NeMo's converter names a speaker diarization GGUF.
const DIARIZATION_ARCHITECTURE: &str = "sortformer";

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
    // NeMo's converter names a speech recognition GGUF's architecture
    // `asr`, and a speaker diarization GGUF's `sortformer`.
    let architecture = architecture(metadata);
    let companion = COMPANION_ROLES.iter().any(|role| suits(role, &name))
        || ["lora", "mmproj"]
            .iter()
            .any(|prefix| name.starts_with(prefix));
    match path.rsplit('.').next()? {
        // An audio.cpp GGUF's own header names its model.
        "gguf" if architecture == Some(crate::audiocpp::ARCHITECTURE) => None,
        "gguf" if image && companion => None,
        "gguf" if image => Some(("stable-diffusion.cpp", "gguf", "image")),
        "gguf" if architecture == Some("asr") => Some(("nemo-speech", "gguf", "transcription")),
        "gguf" if architecture == Some(DIARIZATION_ARCHITECTURE) => {
            Some(("nemo-speech", "gguf", "diarization"))
        }
        "gguf" => gguf_role(&name, &repo, &metadata.hub).map(|role| ("llama.cpp", "gguf", role)),
        "safetensors" | "ckpt" if image && !path.contains('/') && !companion => Some((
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

/// The architecture the repository's GGUF metadata states.
fn architecture(metadata: &Repository) -> Option<&str> {
    metadata
        .hub
        .gguf
        .as_ref()
        .and_then(|gguf| gguf.architecture.as_deref())
}

/// The folder a repository path lies in, empty at the root.
fn folder_of(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(folder, _)| folder)
}

/// The spec an audio.cpp GGUF states, or for a component GGUF that
/// carries none, the spec of the GGUF in its folder whose packages name
/// it.
async fn audiocpp_spec(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    revision: &str,
    named: &Entry,
    entries: &[Entry],
) -> Result<crate::audiocpp::Carried> {
    let header = header_prefix(http, reach, repo, revision, named, crate::gguf::header).await?;
    if header.architecture != crate::audiocpp::ARCHITECTURE {
        return Err(fail(
            "engine_absent",
            format!("{} is not an audio.cpp model", name_of(&named.path)),
        ));
    }
    if let Some(text) = header.spec {
        return crate::audiocpp::carried(&text);
    }
    let folder = folder_of(&named.path);
    for entry in entries.iter().filter(|entry| {
        entry.path != named.path
            && entry.path.ends_with(".gguf")
            && folder_of(&entry.path) == folder
    }) {
        let Ok(header) =
            header_prefix(http, reach, repo, revision, entry, crate::gguf::header).await
        else {
            continue;
        };
        let Some(text) = header
            .spec
            .filter(|_| header.architecture == crate::audiocpp::ARCHITECTURE)
        else {
            continue;
        };
        let carried = crate::audiocpp::carried(&text)?;
        if carried
            .packages
            .iter()
            .any(|package| package.files.contains(&named.path))
        {
            return Ok(carried);
        }
    }
    Err(fail(
        "model_unknown",
        format!(
            "No GGUF beside {} carries its model spec",
            name_of(&named.path)
        ),
    ))
}

/// The record of the audio.cpp model a repository GGUF belongs to: the
/// one package of its spec that holds the file, with every file of the
/// package, named after the file the package goes by.
async fn audiocpp_record(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    metadata: Repository,
    entries: &[Entry],
    named: &Entry,
) -> Result<ModelRecord> {
    let (owner, repo_name) = repo
        .split_once('/')
        .context("Model repository must be <owner>/<repository>")?;
    let carried = audiocpp_spec(http, reach, repo, &metadata.sha, named, entries).await?;
    let holding: Vec<usize> = carried
        .packages
        .iter()
        .enumerate()
        .filter(|(_, package)| package.files.contains(&named.path))
        .map(|(index, _)| index)
        .collect();
    let index = match holding.as_slice() {
        [] => {
            return Err(fail(
                "model_unknown",
                format!(
                    "{} is in none of the packages its model spec names",
                    named.path
                ),
            ))
        }
        [one] => *one,
        many => {
            return Err(fail(
                "invalid_request",
                format!(
                    "{} belongs to {} packages of this model; name the file of one of them: {}",
                    name_of(&named.path),
                    many.len(),
                    many.iter()
                        .map(|index| carried.canonical(*index))
                        .collect::<Vec<_>>()
                        .join(", ")
                ),
            ))
        }
    };
    let Some(role) = crate::audiocpp::role(&carried.spec.tasks) else {
        return Err(fail(
            "engine_absent",
            format!(
                "The Server runs no {} model",
                carried.spec.tasks.join(" or ")
            ),
        ));
    };
    let package = &carried.packages[index];
    let part = if package.files.len() == 1 {
        "weights"
    } else {
        "component"
    };
    let mut files = Vec::with_capacity(package.files.len());
    for path in &package.files {
        let entry = entries
            .iter()
            .find(|entry| entry.path == *path)
            .with_context(|| format!("model requires missing asset {path}"))?;
        files.push(ModelFile {
            source: None,
            path: path.clone(),
            part: part.to_owned(),
            size_bytes: entry.size,
            sha256: Some(asset_sha256(http, reach, repo, &metadata.sha, entry).await?),
            at: None,
        });
    }
    if let Err(error) = crate::model_identity::resolve(
        http,
        reach,
        repo,
        Some((&metadata.hub.tags, &metadata.hub.card_data)),
    )
    .await
    {
        tracing::debug!("Resolving downloaded model publisher: {error:#}");
    }
    crate::model_identity::persist();
    let canonical = carried.canonical(index);
    Ok(ModelRecord {
        id: model_id(repo, canonical, None)?,
        name: carried
            .name
            .clone()
            .unwrap_or_else(|| model_name(repo_name, canonical, "gguf")),
        publisher: owner.to_string(),
        role: role.to_owned(),
        engine: crate::audiocpp::ENGINE.to_owned(),
        format: "gguf".to_owned(),
        quantization: package
            .precision
            .as_deref()
            .map_or_else(|| quantization(canonical), str::to_ascii_uppercase),
        files,
        source: Source {
            kind: "huggingface".to_string(),
            repo: repo.to_string(),
            revision: metadata.sha,
        },
        max_context_length: None,
        params: None,
        capabilities: Capabilities::default(),
        defaults: Defaults::default(),
        spec: Some(carried.spec),
        added_at: 0,
    })
}

/// The audio.cpp models of a repository, one candidate for each package
/// of a spec its GGUFs carry whose files the repository holds and whose
/// role an adapter runs. The headers are read a folder at a time, each
/// round the GGUFs no spec read so far names.
async fn audiocpp_candidates(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    repo_name: &str,
    revision: &str,
    entries: &[Entry],
) -> Result<Vec<Candidate>> {
    use futures_util::stream;
    let ggufs: Vec<&Entry> = entries
        .iter()
        .filter(|entry| entry.path.ends_with(".gguf"))
        .collect();
    let mut specs: Vec<crate::audiocpp::Carried> = Vec::new();
    let mut read = std::collections::HashSet::new();
    loop {
        let mut folders = std::collections::HashSet::new();
        let next: Vec<&Entry> = ggufs
            .iter()
            .copied()
            .filter(|entry| {
                !read.contains(&entry.path)
                    && !specs.iter().any(|carried| {
                        carried
                            .packages
                            .iter()
                            .any(|package| package.files.contains(&entry.path))
                    })
            })
            .filter(|entry| folders.insert(folder_of(&entry.path)))
            .collect();
        if next.is_empty() {
            break;
        }
        let reads: Vec<_> = next
            .iter()
            .copied()
            .map(|entry| header_prefix(http, reach, repo, revision, entry, crate::gguf::header))
            .collect();
        let headers: Vec<Result<crate::gguf::Header>> =
            stream::iter(reads).buffered(8).collect().await;
        for (entry, header) in next.iter().zip(headers) {
            read.insert(entry.path.clone());
            let Ok(header) = header else { continue };
            if header.architecture != crate::audiocpp::ARCHITECTURE {
                continue;
            }
            if let Some(Ok(carried)) = header.spec.as_deref().map(crate::audiocpp::carried) {
                specs.push(carried);
            }
        }
    }
    let mut candidates: Vec<Candidate> = Vec::new();
    for carried in &specs {
        let Some(role) = crate::audiocpp::role(&carried.spec.tasks) else {
            continue;
        };
        for (index, package) in carried.packages.iter().enumerate() {
            let Some(members) = package
                .files
                .iter()
                .map(|path| entries.iter().find(|entry| entry.path == *path))
                .collect::<Option<Vec<&Entry>>>()
            else {
                continue;
            };
            let canonical = carried.canonical(index);
            if candidates
                .iter()
                .any(|candidate| candidate.path == canonical)
            {
                continue;
            }
            candidates.push(Candidate {
                id: model_id(repo, canonical, None)?,
                name: crate::library::bare_name(
                    &carried
                        .name
                        .clone()
                        .unwrap_or_else(|| model_name(repo_name, canonical, "gguf")),
                    "gguf",
                ),
                path: canonical.to_owned(),
                quantization: package
                    .precision
                    .as_deref()
                    .map_or_else(|| quantization(canonical), str::to_ascii_uppercase),
                size_bytes: members.iter().map(|entry| entry.size).sum(),
                engine: crate::audiocpp::ENGINE.to_owned(),
                verifiable: members.iter().all(|entry| verifiable(entry)),
                components: members
                    .iter()
                    .filter(|entry| entry.path != canonical)
                    .map(|entry| Component {
                        role: "component".to_owned(),
                        label: role_label("component").to_owned(),
                        path: entry.path.clone(),
                    })
                    .collect(),
                requires: Vec::new(),
                offers: Vec::new(),
                projector: false,
                projector_options: Vec::new(),
                role: role.to_owned(),
                format: "gguf".to_owned(),
                reason: None,
            });
        }
    }
    Ok(candidates)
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
    // A repository's name and tags describe all its files, so only the
    // file's own name marks an adapter; a merged LoRA is a whole model.
    if filename_segment(name, "lora") && !filename_segment(name, "merged") {
        return Some("adapter");
    }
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
    // A multimodal model whose GGUF llama.cpp runs answers in text.
    match task {
        Some(
            "text-generation"
            | "image-text-to-text"
            | "audio-text-to-text"
            | "any-to-any"
            | "text2text-generation",
        ) => Some("chat"),
        Some(_) => None,
        None => architecture
            .filter(|value| !value.is_empty())
            .map(|_| "chat"),
    }
}

/// The files one named file pulls with it, each with the part it plays,
/// the companion roles the repository does not supply, which a pull names
/// from wherever the user found them, and the roles the model loads where
/// a pull names a file for them.
struct Assets<'a> {
    members: Vec<(&'a Entry, &'static str)>,
    missing: Vec<&'static str>,
    offers: Vec<&'static str>,
}

/// What a file's part is called where a person reads or chooses it.
pub fn role_label(role: &str) -> &'static str {
    match role {
        "vae" => "VAE",
        "clip_l" => "CLIP-L text encoder",
        "clip_g" => "CLIP-G text encoder",
        "t5xxl" => "T5-XXL text encoder",
        "llm" => "Language model text encoder",
        "llm_vision" => "Language model vision projector",
        "tokenizer" => "Text encoder tokenizer",
        "projector" => "Vision projector",
        "shard" => "Shard",
        "component" => "Component",
        "encoder" => "Encoder",
        "decoder" => "Decoder",
        "tokens" => "Tokens",
        "voices" => "Voices",
        "phonemes" => "Phoneme data",
        "lexicon" => "Lexicon",
        _ => "Includes",
    }
}

/// The companion roles a file's name can claim; a language-model encoder
/// has no naming convention and is always chosen by hand.
const COMPANION_ROLES: [&str; 4] = ["vae", "clip_l", "clip_g", "t5xxl"];

/// Whether a file's name says it fills a companion role.
fn suits(role: &str, name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    match role {
        "vae" => filename_segment(name, "vae") || lower == "ae.safetensors",
        "clip_l" => lower.contains("clip_l") || lower.contains("clip-l"),
        "clip_g" => lower.contains("clip_g") || lower.contains("clip-g"),
        "t5xxl" => lower.starts_with("t5") || lower.contains("t5xxl"),
        "tokenizer" => name == TOKENIZER,
        "llm_vision" => filename_segment(name, "mmproj"),
        _ => false,
    }
}

/// Whether a file can fill a companion role at all: a tokenizer's JSON for
/// the tokenizer, else weights in a format sd-cli reads.
fn fills(role: &str, path: &str) -> bool {
    match role {
        "tokenizer" => name_of(path) == TOKENIZER,
        _ => weights_file(path),
    }
}

/// The file a tokenizer companion is.
const TOKENIZER: &str = "tokenizer.json";

/// Whether a file holds weights in a format sd-cli reads.
fn weights_file(path: &str) -> bool {
    let name = path.to_ascii_lowercase();
    name.ends_with(".safetensors") || name.ends_with(".gguf") || name.ends_with(".ckpt")
}

/// `pipelines` is what the selected Python runtime exports, where one is
/// installed; a pipeline it lacks is refused before any download.
#[allow(clippy::too_many_arguments)]
async fn assets<'a>(
    http: &reqwest::Client,
    reach: Reach,
    named: &'a Entry,
    entries: &'a [Entry],
    engine: &str,
    repo: &str,
    revision: &str,
    pipelines: Option<&[String]>,
) -> Result<Assets<'a>> {
    if engine == "diffusers" {
        return Ok(Assets {
            members: modular_pipeline_assets(
                http, reach, named, entries, repo, revision, pipelines,
            )
            .await?,
            missing: Vec::new(),
            offers: Vec::new(),
        });
    }
    let family = if engine == crate::sd::ENGINE {
        let read = if named.path.ends_with(".gguf") {
            crate::image_families::of_gguf
        } else if named.path.ends_with(".safetensors") {
            crate::image_families::of_safetensors
        } else {
            anyhow::bail!(
                "The Server tells an image model's family from its file's header, which a .ckpt file does not have; choose its .safetensors or GGUF file"
            )
        };
        Some(header_prefix(http, reach, repo, revision, named, read).await?)
    } else {
        None
    };
    assets_with_family(named, entries, engine, repo, family)
}

/// Every file a Diffusers modular pipeline loads from its own repository:
/// the index and each declared component's folder. A component that lives
/// in another repository, a component folder without a configuration, an
/// incomplete shard set, or any Python beside the weights refuses the
/// model: nothing here runs code a repository ships.
async fn modular_pipeline_assets<'a>(
    http: &reqwest::Client,
    reach: Reach,
    named: &'a Entry,
    entries: &'a [Entry],
    repo: &str,
    revision: &str,
    pipelines: Option<&[String]>,
) -> Result<Vec<(&'a Entry, &'static str)>> {
    let index: serde_json::Value =
        serde_json::from_slice(&asset_bytes(http, reach, repo, revision, named).await?)?;
    let index = index
        .as_object()
        .context("Pipeline index must be an object")?;
    let class = index["_class_name"]
        .as_str()
        .filter(|s| !s.is_empty())
        .context("Pipeline index names no pipeline class")?;
    if let Some(pipelines) = pipelines {
        anyhow::ensure!(
            pipelines.iter().any(|name| name == class),
            "The selected music runtime has no {class} pipeline"
        );
    }
    anyhow::ensure!(
        !entries
            .iter()
            .any(|entry| entry.path.ends_with(".py") || entry.path == "modular_config.json"),
        "This repository ships code beside its weights, which is never run"
    );
    let mut chosen = vec![(named, "pipeline")];
    for (component, value) in index.iter().filter(|(key, _)| !key.starts_with('_')) {
        let spec = &value[2];
        anyhow::ensure!(
            value[0].is_string()
                && value[1].is_string()
                && spec["pretrained_model_name_or_path"] == repo
                && spec["subfolder"].as_str().is_some_and(|folder| {
                    !folder.is_empty() && folder.split('/').all(crate::library::safe_segment)
                }),
            "Component {component} does not load from this repository"
        );
        let prefix = format!("{}/", spec["subfolder"].as_str().unwrap_or_default());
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
        anyhow::ensure!(
            files.iter().any(|file| file.path.ends_with(".json")),
            "Missing {component} configuration"
        );
        for file in &files {
            if file.path.ends_with(".safetensors.index.json") {
                let shard_index: serde_json::Value =
                    serde_json::from_slice(&asset_bytes(http, reach, repo, revision, file).await?)?;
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

/// What `read` finds in the start of a repository's GGUF or safetensors
/// file, fetched in bounded byte ranges that grow while the part it reads
/// runs past them.
async fn header_prefix<T>(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    revision: &str,
    entry: &Entry,
    read: fn(&[u8]) -> Result<T>,
) -> Result<T> {
    anyhow::ensure!(entry.size >= 24, "The file is too short to hold a header");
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
        let response = authorized(http, reach, &url)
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
            "The model host did not honor a bounded header request"
        );
        let expected = format!("bytes {start}-{}/{}", target - 1, entry.size);
        anyhow::ensure!(
            response
                .headers()
                .get(reqwest::header::CONTENT_RANGE)
                .and_then(|header| header.to_str().ok())
                == Some(expected.as_str()),
            "The model host returned an unexpected byte range"
        );
        let mut stream = response.bytes_stream();
        while let Some(chunk) = stream.next().await {
            let chunk = chunk?;
            anyhow::ensure!(
                prefix.len() + chunk.len() <= target,
                "The header response exceeds its requested range"
            );
            prefix.extend_from_slice(&chunk);
        }
        anyhow::ensure!(prefix.len() == target, "Incomplete header response");
        match read(&prefix) {
            Ok(found) => return Ok(found),
            Err(error)
                if error.chain().any(|cause| {
                    cause
                        .downcast_ref::<std::io::Error>()
                        .is_some_and(|error| error.kind() == std::io::ErrorKind::UnexpectedEof)
                }) =>
            {
                anyhow::ensure!(
                    target < limit,
                    "The file's header is incomplete or exceeds the 4 MiB inspection limit"
                );
                target = (target * 4).min(limit);
            }
            Err(error) => return Err(error),
        }
    }
}

fn assets_with_family<'a>(
    named: &'a Entry,
    entries: &'a [Entry],
    engine: &str,
    repo: &str,
    family: Option<&'static crate::image_families::Family>,
) -> Result<Assets<'a>> {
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
            return Ok(Assets {
                members: vec![
                    (named, "encoder"),
                    (required(&decoder)?, "decoder"),
                    (tokens, "tokens"),
                ],
                missing: Vec::new(),
                offers: Vec::new(),
            });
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
        return Ok(Assets {
            members: chosen,
            missing: Vec::new(),
            offers: Vec::new(),
        });
    }
    if let Some(family) = family {
        let roles = family.companions;
        let mut members = vec![(
            named,
            if roles.is_empty() {
                "weights"
            } else {
                "diffusion_model"
            },
        )];
        let mut missing = Vec::new();
        let mut offers = Vec::new();
        for (&role, required) in roles
            .iter()
            .map(|role| (role, true))
            .chain(family.offers.iter().map(|role| (role, false)))
        {
            let found: Vec<_> = siblings
                .iter()
                .copied()
                .filter(|entry| suits(role, name_of(&entry.path)))
                .collect();
            match found.as_slice() {
                [one] => members.push((one, role)),
                _ if required => missing.push(role),
                _ => offers.push(role),
            }
        }
        return Ok(Assets {
            members,
            missing,
            offers,
        });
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
    Ok(Assets {
        members: chosen,
        missing: Vec::new(),
        offers: Vec::new(),
    })
}

fn verifiable(entry: &Entry) -> bool {
    entry.lfs.as_ref().is_some_and(|lfs| {
        lfs.oid.len() == 64 && lfs.oid.bytes().all(|byte| byte.is_ascii_hexdigit())
    }) || (entry.size <= 16 * 1024 * 1024
        && entry.oid.len() == 40
        && entry.oid.bytes().all(|byte| byte.is_ascii_hexdigit()))
}

/// Whether the Hub hid a stored file's checksum, which it does for every
/// file of a gated repository the caller has no access to.
fn hidden(entry: &Entry) -> bool {
    entry
        .lfs
        .as_ref()
        .is_some_and(|lfs| !lfs.oid.bytes().all(|byte| byte.is_ascii_hexdigit()))
}

async fn asset_sha256(
    http: &reqwest::Client,
    reach: Reach,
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
        asset_bytes(http, reach, repo, revision, entry).await?,
    )))
}

async fn asset_bytes(
    http: &reqwest::Client,
    reach: Reach,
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
        reach,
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
#[derive(serde::Serialize, serde::Deserialize)]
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
    reach: Reach,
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
        "diarization" => vec![
            "filter=gguf&filter=speaker-diarization",
            "filter=gguf&pipeline_tag=voice-activity-detection",
        ],
        "separation" => vec![
            "filter=gguf&filter=source-separation",
            "filter=gguf&pipeline_tag=audio-to-audio",
        ],
        "speech" => vec!["pipeline_tag=text-to-speech"],
        "music" => vec![
            "pipeline_tag=text-to-audio&filter=diffusers",
            "pipeline_tag=text-to-audio&filter=gguf",
        ],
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
    } else if !query.is_empty()
        && matches!(task, "embedding" | "rerank" | "diarization" | "separation")
    {
        filters.push("filter=gguf");
    }
    // A diarization or separation search keeps the repositories whose GGUF
    // a runtime here runs as that kind: NeMo-Speech's speaker diarization,
    // and audio.cpp, whose files the listing reads for a separation model.
    let architecture = match task {
        "diarization" => Some(DIARIZATION_ARCHITECTURE),
        "separation" => Some(crate::audiocpp::ARCHITECTURE),
        _ => None,
    };
    let requests = filters.into_iter().map(|filter| {
        let url = format!("https://huggingface.co/api/models?{filter}{search}&limit=30&sort={sort}&direction=-1&{EXPAND}");
        async move {
            let resp = authorized(http, reach, &url).send().await.context("searching Hugging Face")?;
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
            if architecture.is_some()
                && row.gguf.as_ref().and_then(|g| g.architecture.as_deref()) != architecture
            {
                continue;
            }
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
    Ok(describe_rows(http, reach, rows).await)
}

async fn describe_rows(http: &reqwest::Client, reach: Reach, rows: Vec<SearchRow>) -> Vec<Found> {
    use futures_util::{stream, StreamExt};
    let rows = stream::iter(rows)
        .map(|row| describe(http, reach, row))
        .buffered(6)
        .collect()
        .await;
    crate::model_identity::persist();
    rows
}

async fn describe(http: &reqwest::Client, reach: Reach, r: SearchRow) -> Found {
    let identity =
        match crate::model_identity::resolve(http, reach, &r.id, Some((&r.tags, &r.card_data)))
            .await
        {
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
    reach: Reach,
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
    let response = authorized(http, reach, url.as_str())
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
            reach,
            rows.into_iter()
                .filter(|row| row.tags.iter().any(|t| t.eq_ignore_ascii_case(&tag)))
                .collect(),
        )
        .await,
        next,
    })
}

/// A repository's model card, as the markdown after its front matter.
pub async fn readme(http: &reqwest::Client, reach: Reach, repo: &str) -> Result<String> {
    let url = format!("https://huggingface.co/{repo}/raw/{REVISION}/README.md");
    let resp = authorized(http, reach, &url)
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
#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Candidate {
    pub id: String,
    /// The name the pulled model goes by where no other model of the
    /// library shares it, as `library::label` names it.
    pub name: String,
    pub path: String,
    pub quantization: String,
    /// Every byte the pull writes for this file, its set and its projector.
    pub size_bytes: u64,
    pub engine: String,
    /// Whether every byte of it publishes a checksum; a pull refuses the
    /// rest by name rather than downloading them unverified.
    pub verifiable: bool,
    /// The files the repository supplies beside the weights.
    pub components: Vec<Component>,
    /// The companion roles the repository does not supply; a pull names a
    /// file for each.
    pub requires: Vec<Requirement>,
    /// The companion roles the model loads where a pull names a file for
    /// them, which the repository does not supply.
    pub offers: Vec<Requirement>,
    pub projector: bool,
    pub projector_options: Vec<ProjectorOption>,
    pub role: String,
    pub format: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

/// A companion role as a listing names it, before its options are found.
fn requirement(role: &str) -> Requirement {
    Requirement {
        role: role.to_owned(),
        label: role_label(role).to_owned(),
        options: Vec::new(),
    }
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct Requirement {
    pub role: String,
    pub label: String,
    /// Files that fill the role, found in the model's family; the first
    /// is the one a pull takes unless the user chooses another.
    pub options: Vec<CompanionOption>,
}

/// The repositories a model's companions are looked for in: the base
/// model its card names, then the most downloaded quantisations of that
/// base, since a family that shares one set of weights shares their
/// companions. The model's own repository is not among them.
async fn family(http: &reqwest::Client, reach: Reach, repo: &str, tags: &[String]) -> Vec<String> {
    let Some(base) = tags
        .iter()
        .filter_map(|t| t.strip_prefix("base_model:"))
        .find(|rest| !rest.contains(':'))
    else {
        return Vec::new();
    };
    let mut repos = vec![base.to_owned()];
    if let Ok(related) = related(http, reach, base, "quantized", None).await {
        repos.extend(related.models.into_iter().map(|found| found.repo));
    }
    repos.retain(|candidate| candidate != repo);
    repos.truncate(8);
    repos
}

/// The files of the family that fill each of the roles, in the family's
/// order, with verifiable files first within a repository. A file whose
/// checksum the Hub hides, as it does in a gated repository this caller
/// cannot read, is left out.
async fn companion_options(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    tags: &[String],
    roles: &[String],
) -> HashMap<String, Vec<CompanionOption>> {
    let mut options: HashMap<String, Vec<CompanionOption>> = HashMap::new();
    if roles.is_empty() {
        return options;
    }
    let repos = family(http, reach, repo, tags).await;
    let listings =
        futures_util::future::join_all(repos.iter().map(|member| listing(http, reach, member)))
            .await;
    for (member, listed) in repos.iter().zip(listings) {
        let Ok((_, entries)) = listed else {
            continue;
        };
        for role in roles {
            let mut found: Vec<CompanionOption> = entries
                .iter()
                .filter(|entry| {
                    !hidden(entry) && fills(role, &entry.path) && suits(role, name_of(&entry.path))
                })
                .map(|entry| CompanionOption::new(member, entry))
                .collect();
            found.sort_by_key(|option| (!option.verifiable, option.path.clone()));
            options.entry(role.clone()).or_default().extend(found);
        }
    }
    options
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct Component {
    pub role: String,
    pub label: String,
    pub path: String,
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectorOption {
    pub path: String,
    pub id: String,
    pub size_bytes: u64,
    pub verifiable: bool,
}

/// What a repository holds: the files an engine on this machine could run,
/// how many files it publishes in all — a repository whose whole listing
/// yields no candidate is one no engine here runs — and every file a pull
/// of another repository's model can name as a companion.
#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Listing {
    pub repo: String,
    pub model: Found,
    pub files: usize,
    pub candidates: Vec<Candidate>,
    pub companions: Vec<CompanionOption>,
    pub capabilities: crate::contract::CatalogCapabilities,
}

/// The quantisations and files of one repository, as Discover lists them.
pub async fn candidates(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    pipelines: Option<&[String]>,
) -> Result<Listing> {
    let (metadata, entries) = listing(http, reach, repo).await?;
    let (_, repo_name) = repo
        .split_once('/')
        .context("Model repository must be <owner>/<repository>")?;
    let mut candidates = if architecture(&metadata) == Some(crate::audiocpp::ARCHITECTURE) {
        audiocpp_candidates(http, reach, repo, repo_name, &metadata.sha, &entries).await?
    } else {
        Vec::new()
    };
    for entry in &entries {
        let Some((engine, format, role)) = engine_of(&entry.path, repo, &metadata) else {
            continue;
        };
        let set = shard_stem(&entry.path);
        if set.is_some() && !entry.path.contains("-00001-of-") {
            continue;
        }
        let (mut members, missing, offers, reason) = match assets(
            http,
            reach,
            entry,
            &entries,
            engine,
            repo,
            &metadata.sha,
            pipelines,
        )
        .await
        {
            Ok(assets) => (assets.members, assets.missing, assets.offers, None),
            Err(error) => (
                vec![(entry, "weights")],
                Vec::new(),
                Vec::new(),
                Some(error.to_string()),
            ),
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
        candidates.push(Candidate {
            id: model_id(
                repo,
                &entry.path,
                selected.map(|projector| projector.path.as_str()),
            )?,
            name: crate::library::bare_name(
                &model_name(repo_name, set.as_deref().unwrap_or(&entry.path), format),
                format,
            ),
            path: entry.path.clone(),
            quantization: quantization(set.as_deref().unwrap_or(&entry.path)),
            size_bytes: members.iter().map(|(e, _)| e.size).sum::<u64>(),
            components: members
                .iter()
                .filter(|(e, part)| e.path != entry.path && *part != "projector")
                .map(|(e, part)| Component {
                    role: (*part).to_owned(),
                    label: role_label(part).to_owned(),
                    path: e.path.clone(),
                })
                .collect(),
            requires: missing.iter().map(|role| requirement(role)).collect(),
            offers: offers.iter().map(|role| requirement(role)).collect(),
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
    let roles: Vec<String> = {
        let mut roles: Vec<String> = candidates
            .iter()
            .flat_map(|candidate| candidate.requires.iter().chain(&candidate.offers))
            .map(|need| need.role.clone())
            .collect();
        roles.sort_unstable();
        roles.dedup();
        roles
    };
    let options = companion_options(http, reach, repo, &metadata.hub.tags, &roles).await;
    for candidate in &mut candidates {
        for need in candidate.requires.iter_mut().chain(&mut candidate.offers) {
            need.options = options.get(&need.role).cloned().unwrap_or_default();
        }
    }
    let (vision, tools, reasoning) = features(
        metadata.hub.gguf.as_ref(),
        &metadata.hub.config,
        &metadata.hub.tags,
        metadata.hub.pipeline_tag.as_deref(),
    );
    let tasks =
        crate::model_tasks::declared(metadata.hub.pipeline_tag.as_deref(), &metadata.hub.tags);
    let mut model = describe(http, reach, metadata.hub).await;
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
        companions: entries
            .iter()
            .filter(|entry| weights_file(&entry.path) || name_of(&entry.path) == TOKENIZER)
            .map(|entry| CompanionOption::new(repo, entry))
            .collect(),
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

/// The quantisation token after a filename separator, in the file's own
/// spelling.
fn quantization(file: &str) -> String {
    let stem = file
        .strip_suffix(".gguf")
        .or_else(|| file.strip_suffix(".bin"))
        .unwrap_or(file);
    let raw = name_of(stem);
    let name = raw.to_ascii_uppercase();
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
            return raw[offset..].to_owned();
        }
    }
    String::new()
}
