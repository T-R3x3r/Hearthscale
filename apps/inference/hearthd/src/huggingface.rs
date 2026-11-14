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

use crate::diffusion_families::Family;
use crate::fail::fail;
use crate::library::{Capabilities, Defaults, ModelFile, ModelRecord, Source};
use crate::recommend::UsualPart;

const REVISION: &str = "main";

#[derive(Clone, Deserialize)]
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

#[derive(Clone, Deserialize)]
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
fn write_token(token: &str) -> Result<()> {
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
fn write_token(token: &str) -> Result<()> {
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

pub fn save_token(token: &str) -> Result<()> {
    write_token(token)?;
    let mut cache = SOURCES.lock().unwrap();
    cache.generation += 1;
    cache.rows.clear();
    Ok(())
}

/// A request to Hugging Face, with the stored token where the read is the
/// person's and one is stored: a gated repository answers 401 without it,
/// and a public one is read the same either way.
fn authorized(http: &reqwest::Client, reach: Reach, url: &str) -> reqwest::RequestBuilder {
    let request = http.get(url).timeout(std::time::Duration::from_secs(20));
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
    /// A repository that states no task holds a diffusion model, as the layout
    /// of its first GGUF file tells.
    #[serde(skip)]
    holds_family: bool,
}

/// Whether a repository that states no task holds a diffusion model. Its tags and
/// its name do not say so for every repackaging, and a language model's layout is
/// none of the families'.
async fn gguf_holds_family(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    metadata: &Repository,
    entries: &[Entry],
) -> bool {
    if metadata.hub.pipeline_tag.is_some() {
        return false;
    }
    let Some(first) = entries.iter().find(|entry| {
        entry.path.ends_with(".gguf")
            && !hidden(entry)
            && weights_file(&entry.path)
            && !auxiliary_gguf(&entry.path)
    }) else {
        return false;
    };
    header_prefix(
        http,
        reach,
        repo,
        &metadata.sha,
        first,
        |bytes| crate::diffusion_families::of_gguf(bytes).map(|_| ()),
        INSPECTED,
    )
    .await
    .is_ok()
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
    if let Some(entry) = entries
        .iter()
        .find(|entry| !entry.path.split('/').all(crate::library::safe_segment))
    {
        return Err(fail(
            "invalid_request",
            format!("{repo} contains an unsafe asset path: {}", entry.path),
        ));
    }
    Ok((metadata, entries))
}

/// One companion a pull names for a role the repository lacks: a weights
/// file in any repository.
#[derive(serde::Deserialize)]
pub struct Companion {
    pub role: String,
    pub repo: String,
    pub file: String,
    pub installed: Option<InstalledCompanion>,
}

#[derive(Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledCompanion {
    pub model_id: String,
    pub path: String,
    pub source: Source,
    pub sha256: String,
    pub size_bytes: u64,
}

/// The record one repository file names: the file itself, the shard set it
/// belongs to or the projector beside it, each with the sha256 the listing
/// publishes, and the companions the pull names for the roles the
/// repository lacks.
#[allow(clippy::too_many_arguments)]
pub async fn record(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    file: &str,
    selected_projector: Option<&str>,
    companions: &[Companion],
    pipelines: Option<&[String]>,
    installed: &[ModelRecord],
    usual: &[UsualPart],
) -> Result<ModelRecord> {
    if (file.ends_with(".safetensors") || file.ends_with(".ckpt")) && !weights_file(file) {
        return Err(fail(
            "invalid_request",
            "Choose a complete weights file; a numbered tensor shard cannot be loaded on its own",
        ));
    }
    let Some((owner, repo_name)) = repo.split_once('/') else {
        return Err(fail(
            "model_unknown",
            format!("{repo} is not <owner>/<repository>"),
        ));
    };
    let (mut metadata, entries) = listing(http, reach, repo).await?;
    metadata.holds_family = gguf_holds_family(http, reach, repo, &metadata, &entries).await;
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
    let Some((engine, format, role)) = engine_of(file, repo, &metadata, &entries) else {
        if shard_stem(file).is_some() {
            return Err(fail(
                "invalid_request",
                "Choose a complete weights file; this runtime cannot load a numbered tensor shard",
            ));
        }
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
        mut missing,
        offers,
        adapter,
        family,
    } = assets(
        http,
        reach,
        named,
        &entries,
        engine,
        repo,
        &metadata.sha,
        metadata.hub.pipeline_tag.as_deref(),
        pipelines,
    )
    .await?;
    let role = if adapter.is_some() {
        "adapter"
    } else {
        family.map_or(role, Family::role)
    };
    let projectors = if engine == "llama.cpp" && matches!(role, "chat" | "utility" | "vision") {
        projector_choices(&entries, file)
    } else {
        Vec::new()
    };
    let projector = select_projector(&projectors, selected_projector)?;
    if let Some(projector) = projector {
        members.push((projector, "projector"));
    }
    let mut sources = if engine == crate::sd::ENGINE {
        let mut roles: Vec<String> = missing
            .iter()
            .chain(&offers)
            .copied()
            .chain(
                members
                    .iter()
                    .map(|(_, role)| *role)
                    .filter(|role| !matches!(*role, "weights" | "diffusion_model")),
            )
            .map(str::to_owned)
            .collect();
        roles.sort_unstable();
        roles.dedup();
        tokio::time::timeout(
            std::time::Duration::from_secs(60),
            companion_sources(http, reach, repo, &metadata.hub.tags, &roles),
        )
        .await
        .context("Hugging Face took too long to check this model's companions. Try again.")?
    } else {
        Sources::default()
    };
    if engine == crate::sd::ENGINE {
        for role in missing.iter().chain(&offers) {
            for entry in entries.iter().filter(|entry| {
                !hidden(entry) && fills(role, &entry.path) && suits(role, name_of(&entry.path))
            }) {
                component_source(&mut sources, repo, &metadata.sha, role, entry);
            }
        }
        for (entry, role) in &members {
            if *role != "weights" && *role != "diffusion_model" {
                component_source(&mut sources, repo, &metadata.sha, role, entry);
            }
        }
        if let Some(family) = family {
            add_usual(&mut sources, usual, family.name);
        }
        members.retain(|(_, role)| {
            if *role != "weights"
                && *role != "diffusion_model"
                && companions.iter().any(|companion| companion.role == *role)
            {
                missing.push(role);
                false
            } else {
                true
            }
        });
    }
    let mut files = Vec::new();
    let mut encoder_vision = false;
    for (entry, part) in &members {
        anyhow::ensure!(
            checked_encoder(
                http,
                reach,
                repo,
                &metadata.sha,
                entry,
                part,
                sources.configs.get(*part)
            )
            .await?,
            "{} does not match this model's {}",
            entry.path,
            role_label(part)
        );
        if *part == "llm" {
            let header = remote_encoder_header(http, reach, repo, &metadata.sha, entry).await?;
            encoder_vision |= contains_vision(&header, sources.configs.get(*part));
        }
        files.push(ModelFile {
            shared: false,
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
        let (file, vision) = companion_file(http, reach, companion, &sources, installed).await?;
        encoder_vision |= vision;
        files.push(file);
    }
    for role in &offers {
        if *role == "llm_vision" && encoder_vision {
            continue;
        }
        if let Some(companion) = companions.iter().find(|c| c.role == *role) {
            let (file, _) = companion_file(http, reach, companion, &sources, installed).await?;
            files.push(file);
        }
    }
    if encoder_vision {
        files.retain(|file| file.part != "llm_vision");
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
        installation: None,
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
        // An adapter repository's tasks describe its base model.
        capabilities: if role == "adapter" {
            Capabilities::default()
        } else {
            Capabilities {
                tasks: crate::model_tasks::declared(
                    metadata.hub.pipeline_tag.as_deref(),
                    &metadata.hub.tags,
                ),
                vision,
                tools,
                reasoning: reasoning.then(|| "on".to_owned()),
                speech: (role == "transcription").then(|| speech_of(&metadata.hub.card_data)),
                ..Capabilities::default()
            }
        },
        defaults: Defaults::default(),
        spec: None,
        triggers: if role == "adapter" {
            triggers(&metadata.hub.card_data)
        } else {
            Vec::new()
        },
        added_at: 0,
        family: None,
        license: None,
        identity: None,
        embedding: None,
        newer_bytes: None,
    })
}

pub fn is_language_code(code: &str) -> bool {
    (2..=3).contains(&code.len()) && code.bytes().all(|b| b.is_ascii_lowercase())
}

/// The short language codes among a card's or a file's words: `en` of
/// `en-US`, each once, in their order.
pub fn language_codes<'a>(words: impl Iterator<Item = &'a String>) -> Vec<String> {
    let mut codes = Vec::new();
    for word in words {
        let code = word
            .split(['-', '_'])
            .next()
            .unwrap_or_default()
            .to_ascii_lowercase();
        if is_language_code(&code) && !codes.contains(&code) {
            codes.push(code);
        }
    }
    codes
}

/// The quantisation `transcribe.cpp`'s authors measure a model at.
const MEASURED_QUANTISATION: &str = "q8_0";

/// The key of a card's speeds on the reference computer most like this Server.
const REFERENCE_SPEEDS: &str = if cfg!(target_os = "macos") {
    "rtf_m4_max"
} else {
    "rtf_ryzen_4750u"
};

/// The length of speech a card's speeds are told for, in seconds.
const SPOKEN_SECONDS: f64 = 30.0;

/// The number a score holds: its value at the measured quantisation, else the
/// first it names.
fn score_of(score: &serde_json::Value) -> Option<f64> {
    let scores = score.as_object()?;
    scores
        .get(MEASURED_QUANTISATION)
        .or_else(|| scores.values().next())
        .and_then(serde_json::Value::as_f64)
}

/// What a speech model's card states: the languages of its `language` field,
/// and what its `transcribe_cpp` section says was measured and what it can do.
fn speech_of(card: &serde_json::Value) -> crate::contract::SpeechFacts {
    let words: Vec<String> = match &card["language"] {
        serde_json::Value::String(one) => vec![one.clone()],
        serde_json::Value::Array(many) => many
            .iter()
            .filter_map(|word| word.as_str().map(str::to_owned))
            .collect(),
        _ => Vec::new(),
    };
    let section = &card["transcribe_cpp"];
    let seconds_on = |processor: bool| {
        section[REFERENCE_SPEEDS]
            .as_object()?
            .iter()
            .filter(|(backend, _)| (*backend == "cpu") == processor)
            .find_map(|(_, factor)| factor.as_f64().filter(|factor| *factor > 0.0))
            .map(|factor| SPOKEN_SECONDS / factor)
    };
    let mut facts = crate::contract::SpeechFacts {
        languages: language_codes(words.iter()),
        seconds: seconds_on(false),
        processor_seconds: seconds_on(true),
        translates: section["translate"].as_bool(),
        detects: section["lang_detect"].as_bool(),
        ..Default::default()
    };
    for (key, value) in section.as_object().into_iter().flatten() {
        if let Some(language) = key
            .strip_prefix("wer_fleurs_")
            .or_else(|| key.strip_prefix("cer_fleurs_"))
        {
            if let Some(error) = score_of(value) {
                facts.errors.insert(language.to_owned(), error);
            }
        }
    }
    facts
}

/// The file of a repository a press takes: the size its scores measure, where it
/// has one, and the first whose bytes publish a checksum.
fn file_to_take(candidates: &[Candidate]) -> Option<String> {
    let usable = || candidates.iter().filter(|candidate| candidate.verifiable);
    usable()
        .find(|candidate| {
            candidate
                .quantization
                .eq_ignore_ascii_case(MEASURED_QUANTISATION)
        })
        .or_else(|| usable().next())
        .map(|candidate| candidate.path.clone())
}

fn triggers(card: &serde_json::Value) -> Vec<String> {
    let words = &card["instance_prompt"];
    words
        .as_array()
        .map_or_else(|| vec![words], |list| list.iter().collect())
        .into_iter()
        .filter_map(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|words| !words.is_empty())
        .map(str::to_owned)
        .collect()
}

fn speaking(architecture: &str, installed: &[ModelRecord]) -> Vec<String> {
    installed
        .iter()
        .filter(|model| {
            model.engine == "llama.cpp"
                && !crate::library::is_auxiliary(model)
                && crate::library::present(model)
                && crate::loras::architecture(model).is_ok_and(|found| found == architecture)
        })
        .map(|model| model.id.clone())
        .collect()
}

fn fitting(changes: &[(u64, u64)], installed: &[ModelRecord]) -> Vec<String> {
    installed
        .iter()
        .filter(|model| {
            model.role == "image"
                && model.engine == crate::sd::ENGINE
                && crate::library::present(model)
                && crate::loras::shapes_fit(changes, model).unwrap_or_else(|error| {
                    tracing::warn!(model = %model.id, "Matching a LoRA adapter: {error:#}");
                    false
                })
        })
        .map(|model| model.id.clone())
        .collect()
}

/// A companion as the record carries it: pinned to its own repository's
/// commit, with the checksum that repository publishes.
async fn companion_file(
    http: &reqwest::Client,
    reach: Reach,
    companion: &Companion,
    sources: &Sources,
    installed: &[ModelRecord],
) -> Result<(ModelFile, bool)> {
    let config = sources.configs.get(&companion.role);
    let origin = sources.origins.get(&companion.role).map(String::as_str);
    let lineage = sources
        .lineage
        .get(&companion.role)
        .map(Vec::as_slice)
        .unwrap_or_default();
    if !fills(&companion.role, &companion.file) {
        return Err(fail(
            "invalid_request",
            format!(
                "Choose a complete {} file; {} cannot be loaded on its own",
                role_label(&companion.role),
                companion.file
            ),
        ));
    }
    if let Some(reference) = &companion.installed {
        let record = installed
            .iter()
            .find(|record| record.id == reference.model_id)
            .filter(|record| crate::library::present(record))
            .context("The selected installed companion is no longer available")?;
        let file = record
            .files
            .iter()
            .find(|file| file.path == reference.path)
            .context("The installed model does not contain the selected companion")?;
        let source = file.source.as_ref().unwrap_or(&record.source);
        anyhow::ensure!(
            reference.source.kind == source.kind
                && reference.source.repo == source.repo
                && reference.source.revision == source.revision
                && file.sha256.as_deref() == Some(reference.sha256.as_str())
                && reference.size_bytes == file.size_bytes,
            "The installed companion changed since it was selected; choose it again"
        );
        anyhow::ensure!(
            companion.file == file.path && companion.repo == source.repo && file.at.is_none(),
            "The installed companion reference does not match its source"
        );
        let header = local_encoder_header(record, file)?;
        if matches!(companion.role.as_str(), "llm" | "llm_vision" | "t5xxl") {
            anyhow::ensure!(
                usual_component(sources, &companion.role, file)
                    || encoder_matches(
                        &header,
                        &companion.role,
                        config,
                        file.path.ends_with(".gguf")
                    ),
                "The installed file does not match this model's {}",
                role_label(&companion.role)
            );
            anyhow::ensure!(
                known_component(sources, &companion.role, file)
                    || installed_origin(http, reach, source, origin, lineage).await?,
                "The installed encoder does not declare the selected origin"
            );
        } else {
            anyhow::ensure!(
                known_component(sources, &companion.role, file)
                    && (!matches!(companion.role.as_str(), "clip_l" | "clip_g")
                        || encoder_matches(
                            &header,
                            &companion.role,
                            config,
                            file.path.ends_with(".gguf")
                        )),
                "The installed file does not match this model's {}",
                role_label(&companion.role)
            );
        }
        let mut chosen = file.clone();
        chosen.source = Some(source.clone());
        chosen.part = companion.role.clone();
        chosen.at = None;
        return Ok((
            chosen,
            companion.role == "llm" && contains_vision(&header, config),
        ));
    }
    let listed;
    let (revision, entry, usual) = match usual_file(sources, companion) {
        Some((revision, entry)) => (revision.as_str(), entry, true),
        None => {
            listed = listing(http, reach, &companion.repo).await?;
            let (metadata, entries) = &listed;
            let Some(entry) = entries.iter().find(|e| e.path == companion.file) else {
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
            anyhow::ensure!(
                !matches!(companion.role.as_str(), "llm" | "llm_vision" | "t5xxl")
                    || origin == Some(companion.repo.as_str())
                    || !modified_encoder_release(&metadata.hub, config, origin, lineage),
                "{} declares modified encoder weights",
                companion.repo
            );
            (metadata.sha.as_str(), entry, false)
        }
    };
    // A file the api names for the family and role is taken as named.
    anyhow::ensure!(
        usual
            || checked_encoder(
                http,
                reach,
                &companion.repo,
                revision,
                entry,
                &companion.role,
                config
            )
            .await?,
        "{} does not match this model's {}",
        companion.file,
        role_label(&companion.role)
    );
    let vision = if companion.role == "llm" {
        let header = remote_encoder_header(http, reach, &companion.repo, revision, entry).await?;
        contains_vision(&header, config)
    } else {
        false
    };
    Ok((
        ModelFile {
            shared: false,
            source: Some(Source {
                kind: "huggingface".into(),
                repo: companion.repo.clone(),
                revision: revision.to_owned(),
            }),
            path: entry.path.clone(),
            part: companion.role.clone(),
            size_bytes: entry.size,
            sha256: Some(asset_sha256(http, reach, &companion.repo, revision, entry).await?),
            at: None,
        },
        vision,
    ))
}

fn local_encoder_header(record: &ModelRecord, file: &ModelFile) -> Result<EncoderHeader> {
    use std::io::Read;
    let input = std::fs::File::open(crate::library::file_path(&record.id, file))?;
    anyhow::ensure!(
        file.sha256.is_some() && input.metadata()?.len() == file.size_bytes,
        "The installed companion has no verified complete file"
    );
    let mut reader = std::io::BufReader::new(input.take(16 * 1024 * 1024));
    if file.path.ends_with(".gguf") {
        encoder_reader(&mut reader)
    } else if file.path.ends_with(".safetensors") {
        safetensors_encoder_reader(&mut reader)
    } else {
        anyhow::bail!("The installed companion has no supported tensor header")
    }
}

async fn installed_origin(
    http: &reqwest::Client,
    reach: Reach,
    source: &Source,
    origin: Option<&str>,
    lineage: &[String],
) -> Result<bool> {
    let Some(origin) = origin else {
        return Ok(false);
    };
    if source.kind != "huggingface" {
        return Ok(false);
    }
    if source.repo == origin {
        return Ok(true);
    }
    let row: SearchRow = authorized(
        http,
        reach,
        &format!(
            "https://huggingface.co/api/models/{}/revision/{}",
            source.repo, source.revision
        ),
    )
    .send()
    .await?
    .error_for_status()?
    .json()
    .await?;
    Ok(!modified_encoder(&row.tags, lineage)
        && row
            .tags
            .iter()
            .any(|tag| tag.eq_ignore_ascii_case(&format!("base_model:quantized:{origin}"))))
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
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub installed: Option<InstalledCompanion>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub contains_vision: Option<bool>,
    /// The licence the recommendations state for a usual part of a family.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub license: Option<crate::contract::ModelLicense>,
}

impl CompanionOption {
    fn new(repo: &str, entry: &Entry) -> Self {
        Self {
            repo: repo.to_owned(),
            path: entry.path.clone(),
            size_bytes: entry.size,
            verifiable: verifiable(entry),
            installed: None,
            contains_vision: None,
            license: None,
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

/// Whether a model's id is one `model_id` made: a download from a Hub search.
pub fn downloaded(id: &str) -> bool {
    id.rsplit_once('-').is_some_and(|(_, variant)| {
        variant.len() == 12 && variant.bytes().all(|byte| byte.is_ascii_hexdigit())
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

/// The architecture NeMo's converter names a speaker diarization GGUF.
const DIARIZATION_ARCHITECTURE: &str = "sortformer";

fn engine_of(
    path: &str,
    repo: &str,
    metadata: &Repository,
    entries: &[Entry],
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
    let video = video_task(metadata.hub.pipeline_tag.as_deref());
    let image = video
        || metadata.holds_family
        || image_task(metadata.hub.pipeline_tag.as_deref())
        || metadata.hub.tags.iter().any(|tag| {
            tag == "stable-diffusion"
                || tag == "diffusion-single-file"
                || (tag == "diffusers" && metadata.hub.pipeline_tag.is_none())
        });
    if image && path.ends_with(".gguf") && !weights_file(path) {
        return None;
    }
    // The role a repository's task gives a file whose header cannot be read;
    // a file's own layout has the last word on it.
    let diffusion = if video { "video" } else { "image" };
    // NeMo's converter names a speech recognition GGUF's architecture
    // `asr`, and a speaker diarization GGUF's `sortformer`.
    let architecture = architecture(metadata);
    // A safetensors adapter is told by its header, a GGUF one by its name.
    let companion_role = COMPANION_ROLES.iter().any(|role| suits(role, &name));
    let companion = companion_role
        || ["lora", "mmproj"]
            .iter()
            .any(|prefix| name.starts_with(prefix));
    match path.rsplit('.').next()? {
        // An audio.cpp GGUF's own header names its model.
        "gguf" if architecture == Some(crate::audiocpp::ARCHITECTURE) => None,
        "gguf" if image && companion => None,
        "gguf" if image => Some(("stable-diffusion.cpp", "gguf", diffusion)),
        "gguf" if architecture == Some("asr") => Some(("nemo-speech", "gguf", "transcription")),
        "gguf" if architecture == Some(DIARIZATION_ARCHITECTURE) => {
            Some(("nemo-speech", "gguf", "diarization"))
        }
        // Every other speech recognition GGUF holds its own network, which
        // `transcribe.cpp` reads by its header.
        "gguf" if metadata.hub.pipeline_tag.as_deref() == Some("automatic-speech-recognition") => {
            Some((crate::transcribe_host::ENGINE, "gguf", "transcription"))
        }
        "gguf" => gguf_role(&name, &repo, &metadata.hub).map(|role| ("llama.cpp", "gguf", role)),
        "safetensors" | "ckpt"
            if image
                && (!path.contains('/') || folder_of(path).ends_with("diffusion_models"))
                && !companion_role
                && weights_file(path) =>
        {
            Some((
                "stable-diffusion.cpp",
                if path.ends_with(".ckpt") {
                    "ckpt"
                } else {
                    "safetensors"
                },
                diffusion,
            ))
        }
        "bin"
            if name.starts_with("ggml-")
                && (repo.contains("whisper")
                    || metadata.hub.pipeline_tag.as_deref()
                        == Some("automatic-speech-recognition")) =>
        {
            Some(("whisper.cpp", "ggml", "transcription"))
        }
        "onnx" if whisper_encoder(path, entries) => Some(("sherpa-onnx", "onnx", "transcription")),
        "onnx" if voice_folder(path, entries) => Some(("sherpa-onnx", "onnx", "speech")),
        _ => None,
    }
}

/// A path within the folder another path lies in.
fn beside(path: &str, name: &str) -> String {
    match folder_of(path) {
        "" => name.to_owned(),
        folder => format!("{folder}/{name}"),
    }
}

/// Whether an ONNX file is the encoder of sherpa-onnx's Whisper layout: a
/// `<stem>-encoder` file beside its `<stem>-decoder` file and
/// `<stem>-tokens.txt`.
fn whisper_encoder(path: &str, entries: &[Entry]) -> bool {
    let Some((stem, _)) = name_of(path).split_once("-encoder") else {
        return false;
    };
    let decoder = path.replacen("-encoder", "-decoder", 1);
    let tokens = beside(path, &format!("{stem}-tokens.txt"));
    entries.iter().any(|entry| entry.path == decoder)
        && entries.iter().any(|entry| entry.path == tokens)
}

/// Whether an ONNX file lies in the folder of a sherpa-onnx voice, which
/// holds `tokens.txt` and the espeak-ng data its phonemes come from.
fn voice_folder(path: &str, entries: &[Entry]) -> bool {
    let tokens = beside(path, "tokens.txt");
    let data = beside(path, "espeak-ng-data/");
    entries.iter().any(|entry| entry.path == tokens)
        && entries.iter().any(|entry| entry.path.starts_with(&data))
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
    let header = header_prefix(
        http,
        reach,
        repo,
        revision,
        named,
        crate::gguf::header,
        INSPECTED,
    )
    .await?;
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
        let Ok(header) = header_prefix(
            http,
            reach,
            repo,
            revision,
            entry,
            crate::gguf::header,
            INSPECTED,
        )
        .await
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
            shared: false,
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
        installation: None,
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
        triggers: Vec::new(),
        added_at: 0,
        family: None,
        license: None,
        identity: None,
        embedding: None,
        newer_bytes: None,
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
            .map(|entry| {
                header_prefix(
                    http,
                    reach,
                    repo,
                    revision,
                    entry,
                    crate::gguf::header,
                    INSPECTED,
                )
            })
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
                fits: Vec::new(),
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
                family: None,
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
    // The Hub names one architecture for a whole repository, so a file with no
    // word of a drafter in its name may be the model the drafter serves.
    let drafter = name.is_empty() || name.contains("draft") || name.contains("flash");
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
    if (architecture == Some("dflash") && drafter) || identified("dflash") {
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
    adapter: Option<crate::loras::Changes>,
    /// The family its file's layout holds.
    family: Option<&'static crate::diffusion_families::Family>,
}

/// Whether a repository's task on the Hub is to make video.
fn video_task(pipeline: Option<&str>) -> bool {
    matches!(
        pipeline,
        Some("text-to-video" | "image-to-video" | "image-text-to-video")
    )
}

/// Whether a repository's task on the Hub is to draw pictures.
fn image_task(pipeline: Option<&str>) -> bool {
    matches!(pipeline, Some("text-to-image" | "image-to-image"))
}

/// What a file's part is called where a person reads or chooses it.
pub fn role_label(role: &str) -> &'static str {
    match role {
        "vae" => "VAE",
        "audio_vae" => "Audio VAE",
        "clip_vision" => "CLIP vision encoder",
        "embeddings_connectors" => "Embeddings connectors",
        "high_noise_diffusion_model" => "High-noise diffusion model",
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
/// has no naming convention and is found through its configuration.
const COMPANION_ROLES: [&str; 8] = [
    "vae",
    "audio_vae",
    "clip_vision",
    "embeddings_connectors",
    "high_noise_diffusion_model",
    "clip_l",
    "clip_g",
    "t5xxl",
];

/// Whether a file's name says it holds one network of a pair, by its noise
/// level, as a model's two networks are named; an adapter of one of them is
/// no network.
fn of_noise_level(name: &str, level: &str) -> bool {
    let plain = name.to_ascii_lowercase().replace(['-', '_', ' '], "");
    plain.contains(&format!("{level}noise")) && !filename_segment(name, "lora")
}

/// Whether a file's name says it fills a companion role.
fn suits(role: &str, name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    match role {
        "vae" => {
            (filename_segment(name, "vae") && !filename_segment(name, "audio"))
                || lower == "ae.safetensors"
        }
        "audio_vae" => filename_segment(name, "vae") && filename_segment(name, "audio"),
        "clip_vision" => lower.contains("clip_vision") || lower.contains("clip-vision"),
        "embeddings_connectors" => lower.contains("connector"),
        "high_noise_diffusion_model" => of_noise_level(name, "high"),
        "clip_l" => lower.contains("clip_l") || lower.contains("clip-l"),
        "clip_g" => lower.contains("clip_g") || lower.contains("clip-g"),
        "t5xxl" => {
            lower.starts_with("t5")
                || lower.contains("t5xxl")
                || filename_segment(name, "umt5")
                || filename_segment(name, "byt5")
        }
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

/// Whether a file holds standalone weights in a format sd-cli reads.
fn weights_file(path: &str) -> bool {
    let name = path.to_ascii_lowercase();
    let Some((stem, extension)) = name.rsplit_once('.') else {
        return false;
    };
    matches!(extension, "safetensors" | "gguf" | "ckpt") && numbered_shard_stem(stem).is_none()
}

/// `pipelines` is what the selected Python runtime exports, where one is
/// installed; a pipeline it lacks is refused before any download. `task` is
/// the repository's task on the Hub, which chooses between families that
/// share one network before a VAE is chosen.
#[allow(clippy::too_many_arguments)]
async fn assets<'a>(
    http: &reqwest::Client,
    reach: Reach,
    named: &'a Entry,
    entries: &'a [Entry],
    engine: &str,
    repo: &str,
    revision: &str,
    task: Option<&str>,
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
            adapter: None,
            family: None,
        });
    }
    let family = if engine == crate::sd::ENGINE {
        let read: fn(&[u8]) -> Result<Layout> = if named.path.ends_with(".gguf") {
            |bytes| {
                crate::diffusion_families::of_gguf(bytes).map(|family| Layout::Model(family, None))
            }
        } else if named.path.ends_with(".safetensors") {
            layout_of_safetensors
        } else {
            anyhow::bail!(
                "A model's family is read from the file header, which a .ckpt file does not have; choose the .safetensors or GGUF file"
            )
        };
        let (family, quantised) =
            match header_prefix(http, reach, repo, revision, named, read, INSPECTED).await? {
                Layout::Model(family, quantised) => (family, quantised),
                Layout::Adapter(changes) => {
                    return Ok(Assets {
                        members: vec![(named, "weights")],
                        missing: Vec::new(),
                        offers: Vec::new(),
                        adapter: Some(changes),
                        family: None,
                    })
                }
            };
        if let Some(range) = quantised {
            crate::diffusion_families::readable_quantisation(
                &bytes_of(http, reach, repo, revision, named, range).await?,
            )?;
        }
        Some(if image_task(task) {
            crate::diffusion_families::in_role(family, "image")
        } else {
            family
        })
    } else {
        None
    };
    let voice = if engine == "sherpa-onnx" && !whisper_encoder(&named.path, entries) {
        let tail = named.size.saturating_sub(crate::onnx::TAIL)..named.size;
        let tail = bytes_of(http, reach, repo, revision, named, tail).await?;
        Some(crate::audio::voice_part(&crate::onnx::model_type(&tail)?)?)
    } else {
        None
    };
    assets_with_family(named, entries, engine, voice, family)
}

/// The bytes of a range of a file.
async fn bytes_of(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    revision: &str,
    entry: &Entry,
    range: std::ops::Range<u64>,
) -> Result<Vec<u8>> {
    anyhow::ensure!(
        range.start < range.end && range.end <= entry.size,
        "The file ends before the bytes the Server reads"
    );
    let (start, end) = (range.start, range.end - 1);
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
    .header(reqwest::header::RANGE, format!("bytes={start}-{end}"))
    .header(reqwest::header::ACCEPT_ENCODING, "identity")
    .timeout(std::time::Duration::from_secs(30))
    .send()
    .await?
    .error_for_status()?;
    anyhow::ensure!(
        response.status() == reqwest::StatusCode::PARTIAL_CONTENT
            && response
                .headers()
                .get(reqwest::header::CONTENT_RANGE)
                .and_then(|header| header.to_str().ok())
                == Some(format!("bytes {start}-{end}/{}", entry.size).as_str()),
        "The model host did not answer the requested bytes of the file"
    );
    let length = (range.end - range.start) as usize;
    let mut bytes = Vec::with_capacity(length);
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        anyhow::ensure!(
            bytes.len() + chunk.len() <= length,
            "The response exceeds the requested bytes of the file"
        );
        bytes.extend_from_slice(&chunk);
    }
    anyhow::ensure!(
        bytes.len() == length,
        "Incomplete response for the requested bytes of the file"
    );
    Ok(bytes)
}

enum Layout {
    /// A model's family, and where its file keeps the settings of a layer
    /// ComfyUI quantised.
    Model(
        &'static crate::diffusion_families::Family,
        Option<std::ops::Range<u64>>,
    ),
    Adapter(crate::loras::Changes),
}

fn layout_of_safetensors(bytes: &[u8]) -> Result<Layout> {
    match crate::loras::of_safetensors(bytes)? {
        Some(changes) => Ok(Layout::Adapter(changes)),
        None => Ok(Layout::Model(
            crate::diffusion_families::of_safetensors(bytes)?,
            crate::diffusion_families::quantisation(bytes)?,
        )),
    }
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

#[derive(Debug)]
struct InvalidHeader;

impl std::fmt::Display for InvalidHeader {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("The model file has no supported complete header")
    }
}

impl std::error::Error for InvalidHeader {}

/// What `read` finds in a bounded prefix of a GGUF or safetensors file.
/// The most bytes a listing reads of a file's start to tell what it holds.
const INSPECTED: usize = 16 << 20;

/// The most bytes of a GGUF file's start that its header may take: the
/// tokenizer of a large vocabulary fills several tens of MiB.
const GGUF_HEADER_MOST: usize = 64 << 20;

/// Writes the file at `path` of a repository's revision to `into` as the
/// runtime's fit tool reads it: the whole header with its tensor directory,
/// and the rest of the file's length a hole, which takes no disk space.
pub(crate) async fn header_file(
    http: &reqwest::Client,
    repo: &str,
    revision: &str,
    path: &str,
    size: u64,
    into: &std::path::Path,
) -> Result<()> {
    let entry = Entry {
        kind: "file".to_owned(),
        path: path.to_owned(),
        size,
        lfs: None,
        oid: String::new(),
    };
    let header = header_prefix(
        http,
        Reach::Person,
        repo,
        revision,
        &entry,
        |bytes| {
            crate::gguf::tensors(&mut std::io::Cursor::new(bytes), |_, _| {})?;
            Ok(bytes.to_vec())
        },
        GGUF_HEADER_MOST,
    )
    .await?;
    let file = std::fs::File::create(into)?;
    hole(&file)?;
    file.set_len(size)?;
    std::io::Write::write_all(&mut &file, &header)?;
    Ok(())
}

/// Marks a file sparse, so a length set past its written bytes takes no
/// disk space; other systems leave such a hole by themselves.
#[cfg(windows)]
fn hole(file: &std::fs::File) -> Result<()> {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::System::Ioctl::FSCTL_SET_SPARSE;
    use windows_sys::Win32::System::IO::DeviceIoControl;
    let mut returned = 0u32;
    // SAFETY: the handle is the open file's own for the length of the call,
    // and the control code takes no input or output buffer.
    let done = unsafe {
        DeviceIoControl(
            file.as_raw_handle(),
            FSCTL_SET_SPARSE,
            std::ptr::null(),
            0,
            std::ptr::null_mut(),
            0,
            &mut returned,
            std::ptr::null_mut(),
        )
    };
    anyhow::ensure!(done != 0, "{}", std::io::Error::last_os_error());
    Ok(())
}

#[cfg(not(windows))]
fn hole(_: &std::fs::File) -> Result<()> {
    Ok(())
}

async fn header_prefix<T>(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    revision: &str,
    entry: &Entry,
    read: fn(&[u8]) -> Result<T>,
    most: usize,
) -> Result<T> {
    if entry.size < 24 {
        return Err(
            anyhow::anyhow!("The file is too short to hold a header").context(InvalidHeader)
        );
    }
    let path = entry
        .path
        .split('/')
        .map(urlencoding)
        .collect::<Vec<_>>()
        .join("/");
    let url = format!("https://huggingface.co/{repo}/resolve/{revision}/{path}");
    let limit = entry.size.min(most as u64) as usize;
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
        let mut next = start + HEADER_TRY;
        while let Some(chunk) = stream.next().await {
            let chunk = chunk?;
            anyhow::ensure!(
                prefix.len() + chunk.len() <= target,
                "The header response exceeds its requested range"
            );
            prefix.extend_from_slice(&chunk);
            if prefix.len() >= next && prefix.len() < target {
                if let Some(found) = header_in(read, &prefix)? {
                    return Ok(found);
                }
                next = prefix.len() + HEADER_TRY;
            }
        }
        anyhow::ensure!(prefix.len() == target, "Incomplete header response");
        if let Some(found) = header_in(read, &prefix)? {
            return Ok(found);
        }
        if target >= limit {
            return Err(anyhow::anyhow!(
                "The file's header is incomplete or exceeds the {} MiB inspection limit",
                most >> 20
            )
            .context(InvalidHeader));
        }
        target = (target * if target < 4 * 1024 * 1024 { 4 } else { 2 }).min(limit);
    }
}

/// The bytes a header read takes of a range before it reads the header
/// again: a range is read as it arrives, and the read ends once the header
/// is whole.
const HEADER_TRY: usize = 1 << 20;

/// What `read` finds in the bytes so far: none where they end before the
/// header does.
fn header_in<T>(read: fn(&[u8]) -> Result<T>, prefix: &[u8]) -> Result<Option<T>> {
    match read(prefix) {
        Ok(found) => Ok(Some(found)),
        Err(error)
            if error.chain().any(|cause| {
                cause
                    .downcast_ref::<std::io::Error>()
                    .is_some_and(|error| error.kind() == std::io::ErrorKind::UnexpectedEof)
            }) =>
        {
            Ok(None)
        }
        Err(error) => Err(error.context(InvalidHeader)),
    }
}

/// The files a model loads. `voice` is the part that a sherpa-onnx
/// voice's network fills, and none for the encoder of a Whisper layout.
fn assets_with_family<'a>(
    named: &'a Entry,
    entries: &'a [Entry],
    engine: &str,
    voice: Option<&'static str>,
    family: Option<&'static crate::diffusion_families::Family>,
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
        let Some(voice) = voice else {
            let decoder = named.path.replacen("-encoder", "-decoder", 1);
            let stem = name_of(&named.path).split("-encoder").next().unwrap();
            let tokens = unique(&|name| name == format!("{stem}-tokens.txt"), "tokens")?;
            return Ok(Assets {
                members: vec![
                    (named, "encoder"),
                    (required(&decoder)?, "decoder"),
                    (tokens, "tokens"),
                ],
                missing: Vec::new(),
                offers: Vec::new(),
                adapter: None,
                family: None,
            });
        };
        let tokens = unique(&|name| name == "tokens.txt", "tokens")?;
        let mut chosen = vec![(named, voice), (tokens, "tokens")];
        if voice == "kokoro" {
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
            adapter: None,
            family: None,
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
        // A model's low-noise network samples after a high-noise one of the
        // same layout, which only their names tell apart.
        let pair = (family.clip.is_some() && of_noise_level(name_of(&named.path), "low"))
            .then_some(&"high_noise_diffusion_model");
        for (&role, required) in roles
            .iter()
            .chain(pair)
            .map(|role| (role, true))
            .chain(family.offers.iter().map(|role| (role, false)))
        {
            let found: Vec<_> = siblings
                .iter()
                .copied()
                .filter(|entry| fills(role, &entry.path) && suits(role, name_of(&entry.path)))
                .collect();
            match found.as_slice() {
                _ if !required => offers.push(role),
                [one] => members.push((one, role)),
                _ => missing.push(role),
            }
        }
        return Ok(Assets {
            members,
            missing,
            offers,
            adapter: None,
            family: Some(family),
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
        adapter: None,
        family: None,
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
    pub speech: Option<crate::contract::SpeechFacts>,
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
/// keystroke; nothing here runs on a timer. Each of `languages` must be a
/// language the repository's card states.
pub async fn search(
    http: &reqwest::Client,
    reach: Reach,
    query: &str,
    sort: &str,
    task: &str,
    languages: &[String],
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
        "video" => vec!["pipeline_tag=text-to-video", "pipeline_tag=image-to-video"],
        "transcription" => vec![
            "pipeline_tag=automatic-speech-recognition&filter=gguf",
            "pipeline_tag=automatic-speech-recognition&filter=ggml",
            "pipeline_tag=automatic-speech-recognition&filter=onnx",
        ],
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
        "adapter" => vec![
            "filter=lora&pipeline_tag=text-to-image",
            "filter=lora&pipeline_tag=image-to-image",
            "filter=lora&filter=gguf",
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
            "pipeline_tag=text-to-video",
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
    // Speech models are chosen by language from a long list, so a search of
    // them names more than the first screen.
    let most = if task == "transcription" { 60 } else { 30 };
    let spoken: String = languages
        .iter()
        .map(|language| format!("&filter={}", urlencoding(language)))
        .collect();
    let requests = filters.into_iter().map(|filter| {
        let url = format!("https://huggingface.co/api/models?{filter}{spoken}{search}&limit={most}&sort={sort}&direction=-1&{EXPAND}");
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
    rows.truncate(most);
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
    let speech = (r.pipeline_tag.as_deref() == Some("automatic-speech-recognition"))
        .then(|| speech_of(&r.card_data));
    Found {
        identity,
        speech,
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
    let (rows, next) = relation_rows(http, reach, repo, relation, cursor).await?;
    Ok(Related {
        models: describe_rows(http, reach, rows).await,
        next,
    })
}

/// The repositories whose card names `repo` as their base model in the
/// relation, the most downloaded first, a page of 30 with the cursor of
/// the next.
async fn relation_rows(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    relation: &str,
    cursor: Option<&str>,
) -> Result<(Vec<SearchRow>, Option<String>)> {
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
    Ok((
        rows.into_iter()
            .filter(|row| row.tags.iter().any(|t| t.eq_ignore_ascii_case(&tag)))
            .collect(),
        next,
    ))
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
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fits: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    /// The name of the family the file's layout holds.
    #[serde(skip)]
    pub family: Option<&'static str>,
}

/// A companion role as a listing names it, before its options are found.
fn requirement(role: &str) -> Requirement {
    Requirement {
        role: role.to_owned(),
        label: role_label(role).to_owned(),
        options: Vec::new(),
        gated: None,
    }
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct Requirement {
    pub role: String,
    pub label: String,
    /// Files that fill the role, found in the model's family and, for a
    /// language model or T5 encoder, among the encoder's own releases; the
    /// first is the one a pull takes unless the user chooses another.
    pub options: Vec<CompanionOption>,
    /// A base or encoder repository whose files this caller cannot read.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub gated: Option<String>,
}

/// How many quantisations of a base model the companions are looked for in.
const QUANTIZED_RELATIVES: usize = 7;
/// How many repackagings of a base model as single files
/// (`diffusion-single-file`) the companions are looked for in.
const SINGLE_FILE_RELATIVES: usize = 4;
/// How many GGUF quantisations of an encoder's own model its weights are
/// looked for in.
const ENCODER_RELEASES: usize = 4;
/// How many repositories of one search an encoder's configuration is
/// compared with.
const ENCODER_SEARCH: usize = 10;
/// How long completed companion discovery is kept.
const SOURCES_KEPT: std::time::Duration = std::time::Duration::from_secs(60 * 60);

/// Where the companion roles of one model may be filled from.
#[derive(Clone, Default)]
struct Sources {
    options: HashMap<String, Vec<CompanionOption>>,
    files: HashMap<(String, String), (String, Entry)>,
    configs: HashMap<String, serde_json::Value>,
    origins: HashMap<String, String>,
    lineage: HashMap<String, Vec<String>>,
    /// The inaccessible base or encoder repository for each role.
    gated: HashMap<String, String>,
    /// The files the api names for each role of the families in hand, by
    /// family, in the api's order.
    usual: HashMap<String, HashMap<String, Vec<CompanionOption>>>,
}

#[derive(Default)]
struct SourceCache {
    generation: u64,
    rows: HashMap<String, (std::time::Instant, Sources)>,
}

static SOURCES: std::sync::LazyLock<std::sync::Mutex<SourceCache>> =
    std::sync::LazyLock::new(Default::default);

#[derive(Default)]
struct EncoderHeader {
    architecture: String,
    embedding: Vec<u64>,
    feed_forward: Vec<u64>,
    blocks: u64,
    vision_width: Option<u64>,
    vision_channels: Option<u64>,
    vision_output: Option<u64>,
    vision_blocks: u64,
    context: Option<u32>,
    rope_frequency_base: Option<f64>,
    standalone: bool,
    clip: bool,
}

fn clip_tensor(header: &mut EncoderHeader, name: &str, shape: &[u64]) {
    let name = name
        .strip_prefix("text_model.")
        .or_else(|| name.split_once(".text_model.").map(|(_, name)| name))
        .unwrap_or_else(|| name.strip_prefix("model.").unwrap_or(name));
    if matches!(
        name,
        "embeddings.token_embedding.weight" | "token_embedding.weight"
    ) {
        header.clip = true;
        header.embedding = shape.to_vec();
    }
    if matches!(
        name,
        "encoder.layers.0.mlp.fc1.weight" | "transformer.resblocks.0.mlp.c_fc.weight"
    ) {
        header.feed_forward = shape.to_vec();
    }
    if let Some(index) = name
        .strip_prefix("encoder.layers.")
        .or_else(|| name.strip_prefix("transformer.resblocks."))
        .and_then(|tail| tail.split('.').next())
        .and_then(|index| index.parse::<u64>().ok())
    {
        header.blocks = header.blocks.max(index.saturating_add(1));
    }
}

fn encoder_header(bytes: &[u8]) -> Result<EncoderHeader> {
    encoder_reader(&mut std::io::Cursor::new(bytes))
}

fn encoder_reader(reader: &mut impl std::io::Read) -> Result<EncoderHeader> {
    let mut header = EncoderHeader::default();
    let mut patch = None;
    let info = crate::gguf::inspect_reader(reader, |name, shape| {
        clip_tensor(&mut header, name, shape);
        match name {
            "token_embd.weight" => header.embedding = shape.to_vec(),
            "blk.0.ffn_up.weight" | "enc.blk.0.ffn_up.weight" => {
                header.feed_forward = shape.to_vec();
            }
            "v.patch_embd.weight" => {
                header.vision_width = shape.last().copied();
                header.vision_channels = shape.iter().rev().nth(1).copied();
            }
            "mm.2.weight" => header.vision_output = shape.last().copied(),
            "visual.patch_embed.proj.weight" if shape.len() == 4 => patch = Some(shape.to_vec()),
            _ => hub_named_tensor(&mut header, name, shape),
        }
        for (prefix, count) in [
            ("blk.", &mut header.blocks),
            ("v.blk.", &mut header.vision_blocks),
        ] {
            if let Some(index) = name
                .strip_prefix("enc.")
                .unwrap_or(name)
                .strip_prefix(prefix)
                .and_then(|tail| tail.split('.').next())
                .and_then(|index| index.parse::<u64>().ok())
            {
                *count = (*count).max(index.saturating_add(1));
            }
        }
    })?;
    // A GGUF holds four dimensions at most. A four-dimensional patch
    // embedding keeps its input channels before its width; sd-cli folds those
    // of a five-dimensional one into the width, after the frames.
    if let (Some(patch), Some(width)) = (patch, header.vision_width.filter(|width| *width > 0)) {
        header.vision_channels = if patch[3] == width {
            Some(patch[2])
        } else {
            (patch[3] % width == 0).then_some(patch[3] / width)
        };
    }
    if !info.architecture.is_empty() {
        header.architecture = info.architecture;
    }
    header.context = info.context_length;
    header.rope_frequency_base = info.rope_frequency_base;
    header.standalone = info.params > 0
        && info.split_count.unwrap_or(1) == 1
        && info.adapter_type.is_none()
        && info.general_type.as_deref() != Some("adapter")
        && info.draft_type.is_none();
    Ok(header)
}

/// What a tensor says of an encoder under its Hugging Face name, which a
/// safetensors file keeps, and a GGUF file sd-cli converted too.
fn hub_named_tensor(header: &mut EncoderHeader, name: &str, shape: &[u64]) {
    let name = name
        .strip_prefix("model.language_model.")
        .or_else(|| name.strip_prefix("model."))
        .unwrap_or(name);
    match name {
        "embed_tokens.weight" | "shared.weight" | "encoder.embed_tokens.weight" => {
            header.embedding = shape.to_vec()
        }
        "layers.0.mlp.up_proj.weight"
        | "encoder.block.0.layer.1.DenseReluDense.wi_1.weight"
        | "encoder.block.0.layer.1.DenseReluDense.wi.weight" => {
            header.feed_forward = shape.to_vec()
        }
        "visual.patch_embed.proj.weight" => {
            header.vision_width = shape.last().copied();
            header.vision_channels = shape.iter().rev().nth(1).copied();
        }
        "visual.blocks.0.norm1.weight" => header.vision_width = shape.first().copied(),
        "visual.merger.mlp.2.weight" | "visual.merger.linear_fc2.weight" => {
            header.vision_output = shape.last().copied()
        }
        _ => {}
    }
    for (prefix, count) in [
        ("layers.", &mut header.blocks),
        ("visual.blocks.", &mut header.vision_blocks),
    ] {
        if let Some(index) = name
            .strip_prefix(prefix)
            .and_then(|tail| tail.split('.').next())
            .and_then(|index| index.parse::<u64>().ok())
        {
            *count = (*count).max(index.saturating_add(1));
        }
    }
    if let Some(index) = name
        .strip_prefix("encoder.block.")
        .and_then(|tail| tail.split('.').next())
        .and_then(|index| index.parse::<u64>().ok())
    {
        header.architecture = "t5encoder".to_owned();
        header.blocks = header.blocks.max(index.saturating_add(1));
    }
}

fn safetensors_encoder_header(bytes: &[u8]) -> Result<EncoderHeader> {
    safetensors_encoder_reader(&mut std::io::Cursor::new(bytes))
}

fn safetensors_encoder_reader(reader: &mut impl std::io::Read) -> Result<EncoderHeader> {
    let mut header = EncoderHeader::default();
    crate::diffusion_families::safetensors(reader, |name, shape| {
        clip_tensor(&mut header, name, shape);
        hub_named_tensor(&mut header, name, shape);
    })?;
    header.standalone = header.blocks > 0 || header.vision_blocks > 0;
    Ok(header)
}

type HeaderCache = HashMap<String, (std::time::Instant, std::sync::Arc<EncoderHeader>)>;
static ENCODER_HEADERS: std::sync::LazyLock<std::sync::Mutex<HeaderCache>> =
    std::sync::LazyLock::new(Default::default);

async fn remote_encoder_header(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    revision: &str,
    entry: &Entry,
) -> Result<std::sync::Arc<EncoderHeader>> {
    let gguf = entry.path.ends_with(".gguf");
    let key = format!(
        "{}\n{repo}\n{revision}\n{}",
        reach == Reach::Person,
        entry.path
    );
    let kept = ENCODER_HEADERS
        .lock()
        .unwrap()
        .get(&key)
        .map(|(_, header)| header.clone());
    let header = match kept {
        Some(header) => header,
        None => {
            let header = std::sync::Arc::new(
                header_prefix(
                    http,
                    reach,
                    repo,
                    revision,
                    entry,
                    if gguf {
                        encoder_header
                    } else {
                        safetensors_encoder_header
                    },
                    INSPECTED,
                )
                .await?,
            );
            let mut cache = ENCODER_HEADERS.lock().unwrap();
            cache.retain(|_, (at, _)| at.elapsed() < SOURCES_KEPT);
            if cache.len() >= 512 {
                if let Some(oldest) = cache
                    .iter()
                    .min_by_key(|(_, (at, _))| *at)
                    .map(|(key, _)| key.clone())
                {
                    cache.remove(&oldest);
                }
            }
            cache.insert(key, (std::time::Instant::now(), header.clone()));
            header
        }
    };
    Ok(header)
}

async fn checked_encoder(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    revision: &str,
    entry: &Entry,
    role: &str,
    config: Option<&serde_json::Value>,
) -> Result<bool> {
    if !matches!(role, "llm" | "llm_vision" | "t5xxl" | "clip_l" | "clip_g") {
        return Ok(true);
    }
    if !entry.path.ends_with(".gguf") && !entry.path.ends_with(".safetensors") {
        return Ok(false);
    }
    let header = remote_encoder_header(http, reach, repo, revision, entry).await?;
    Ok(encoder_matches(
        &header,
        role,
        config,
        entry.path.ends_with(".gguf"),
    ))
}

fn encoder_matches(
    header: &EncoderHeader,
    role: &str,
    config: Option<&serde_json::Value>,
    gguf: bool,
) -> bool {
    if !header.standalone {
        return false;
    }
    if matches!(role, "clip_l" | "clip_g") {
        return header.clip
            && header.blocks > 0
            && header.embedding.first() == Some(&if role == "clip_l" { 768 } else { 1280 })
            && config.is_none_or(|config| {
                let Some(text) = text_fields(config) else {
                    return false;
                };
                let text = serde_json::Value::Object(text);
                text["num_hidden_layers"].as_u64() == Some(header.blocks)
                    && text["intermediate_size"]
                        .as_u64()
                        .is_none_or(|width| header.feed_forward.get(1) == Some(&width))
            });
    }
    if role == "llm_vision" {
        return (!gguf || header.architecture == "clip")
            && (!gguf || header.embedding.is_empty())
            && contains_vision(header, config);
    }
    if header.embedding.len() != 2
        || header.blocks == 0
        || (role == "t5xxl") != (header.architecture == "t5encoder")
        || header.architecture == "clip"
    {
        return false;
    }
    config.is_none_or(|config| {
        let Some(text) = text_fields(config) else {
            return false;
        };
        let text = serde_json::Value::Object(text);
        (!gguf || encoder_architecture(config).as_deref() == Some(header.architecture.as_str()))
            && text["hidden_size"]
                .as_u64()
                .or_else(|| text["d_model"].as_u64())
                == Some(header.embedding[0])
            && text["vocab_size"].as_u64() == Some(header.embedding[1])
            && text["num_hidden_layers"]
                .as_u64()
                .or_else(|| text["num_layers"].as_u64())
                == Some(header.blocks)
            && text["intermediate_size"]
                .as_u64()
                .or_else(|| text["d_ff"].as_u64())
                .is_none_or(|width| header.feed_forward.get(1) == Some(&width))
            && text["max_position_embeddings"]
                .as_u64()
                .is_none_or(|context| !gguf || header.context.map(u64::from) == Some(context))
            && text["rope_theta"]
                .as_f64()
                .or_else(|| text["rope_parameters"]["rope_theta"].as_f64())
                .is_none_or(|frequency| !gguf || header.rope_frequency_base == Some(frequency))
    })
}

fn contains_vision(header: &EncoderHeader, config: Option<&serde_json::Value>) -> bool {
    header.vision_width.is_some()
        && header.vision_blocks > 0
        && config.is_none_or(|config| {
            let Some(text) = text_fields(config) else {
                return false;
            };
            let vision = &config["vision_config"];
            vision["hidden_size"].as_u64() == header.vision_width
                && vision["in_channels"]
                    .as_u64()
                    .is_none_or(|channels| header.vision_channels == Some(channels))
                && vision["out_hidden_size"]
                    .as_u64()
                    .or_else(|| text.get("hidden_size").and_then(serde_json::Value::as_u64))
                    .is_some_and(|width| header.vision_output == Some(width))
                && vision["depth"]
                    .as_u64()
                    .or_else(|| vision["num_hidden_layers"].as_u64())
                    == Some(header.vision_blocks)
        })
}

fn denied<T>(read: &Result<T>) -> bool {
    read.as_ref()
        .err()
        .and_then(|error| error.downcast_ref::<reqwest::Error>())
        .and_then(|error| error.status())
        .is_some_and(|status| matches!(status.as_u16(), 401 | 403))
}

fn discovered<T>(read: Result<T>, complete: &mut bool) -> Option<T> {
    match read {
        Ok(value) => Some(value),
        Err(error) => {
            let status = error
                .downcast_ref::<reqwest::Error>()
                .and_then(|e| e.status());
            if crate::fail::code(&error) != "invalid_request"
                && !matches!(status.map(|s| s.as_u16()), Some(401 | 403 | 404))
            {
                *complete = false;
                tracing::debug!("Reading companion metadata: {error:#}");
            }
            None
        }
    }
}

fn base_model<'a>(repo: &'a str, tags: &'a [String]) -> &'a str {
    tags.iter()
        .filter_map(|tag| tag.strip_prefix("base_model:"))
        .find(|name| !name.contains(':'))
        .unwrap_or(repo)
}

/// The repositories a model's companions are looked for in: the base
/// model its card names, or the repository itself where it names none,
/// then the base's most downloaded quantisations and its repackagings as
/// single files, since a family that shares one set of weights shares
/// their companions. Answers the repositories: the base
/// first, then the relatives, the most downloaded first.
async fn family(
    http: &reqwest::Client,
    reach: Reach,
    base: &str,
    complete: &mut bool,
) -> Vec<String> {
    let (quantized, finetuned) = futures_util::future::join(
        relation_rows(http, reach, base, "quantized", None),
        relation_rows(http, reach, base, "finetune", None),
    )
    .await;
    let mut relatives = Vec::new();
    if let Some((rows, _)) = discovered(quantized, complete) {
        relatives.extend(rows.into_iter().take(QUANTIZED_RELATIVES));
    }
    if let Some((rows, _)) = discovered(finetuned, complete) {
        relatives.extend(
            rows.into_iter()
                .filter(|row| row.tags.iter().any(|tag| tag == "diffusion-single-file"))
                .take(SINGLE_FILE_RELATIVES),
        );
    }
    relatives.sort_by_key(|row| std::cmp::Reverse(row.downloads));
    let mut repos = vec![base.to_owned()];
    repos.extend(relatives.into_iter().map(|row| row.id));
    let mut seen = std::collections::HashSet::new();
    repos.retain(|member| seen.insert(member.clone()));
    repos
}

/// One part of a Diffusers pipeline a companion role takes: the folder its
/// files lie in within the family's repositories, and the configuration
/// that folder publishes.
struct Part {
    repo: String,
    role: &'static str,
    folder: String,
    config: Option<serde_json::Value>,
}

/// Local components declared by a standard or modular pipeline index. Modular
/// loading specifications describe components, not an executable image runtime.
async fn pipeline_parts(
    http: &reqwest::Client,
    reach: Reach,
    base: &str,
    listed: &[(String, String, Vec<Entry>)],
    complete: &mut bool,
) -> Vec<Part> {
    for (repo, revision, entries) in listed {
        let Some(entry) = ["modular_model_index.json", "model_index.json"]
            .iter()
            .find_map(|path| {
                entries
                    .iter()
                    .find(|entry| entry.path == *path && verifiable(entry))
            })
        else {
            continue;
        };
        let Some(index) = discovered(
            asset_json(http, reach, repo, revision, entry).await,
            complete,
        ) else {
            continue;
        };
        let Some(index) = index.as_object() else {
            continue;
        };
        if !index
            .get("_class_name")
            .and_then(serde_json::Value::as_str)
            .is_some_and(|class| class.ends_with("Pipeline"))
        {
            continue;
        }
        let mut parts = Vec::new();
        let mut consistent = true;
        for (name, value) in index.iter().filter(|(key, _)| !key.starts_with('_')) {
            let (Some(library), Some(class)) = (value[0].as_str(), value[1].as_str()) else {
                continue;
            };
            let folder = match value.get(2) {
                Some(spec) if spec.is_object() => {
                    if spec["pretrained_model_name_or_path"]
                        .as_str()
                        .is_none_or(|source| source != repo && source != base)
                    {
                        continue;
                    }
                    if spec
                        .get("type_hint")
                        .is_some_and(|hint| hint != &serde_json::json!([library, class]))
                    {
                        continue;
                    }
                    let Some(folder) = spec["subfolder"].as_str() else {
                        continue;
                    };
                    folder
                }
                None if entry.path == "model_index.json" => name.as_str(),
                _ => continue,
            };
            if folder.is_empty()
                || !folder.split('/').all(crate::library::safe_segment)
                || !entries.iter().any(|entry| folder_of(&entry.path) == folder)
            {
                continue;
            }
            let config_path = format!("{folder}/config.json");
            let config = match entries.iter().find(|entry| entry.path == config_path) {
                Some(entry) => discovered(
                    asset_json(http, reach, repo, revision, entry).await,
                    complete,
                ),
                None => None,
            };
            if let Some(role) = part_role(library, class, config.as_ref()) {
                if role == "llm"
                    && config.as_ref().is_some_and(|config| {
                        config["architectures"]
                            .as_array()
                            .is_some_and(|architectures| {
                                !architectures
                                    .iter()
                                    .any(|architecture| architecture.as_str() == Some(class))
                            })
                    })
                {
                    tracing::warn!(
                        repo,
                        folder,
                        class,
                        "Pipeline component class conflicts with its configuration"
                    );
                    consistent = false;
                    break;
                }
                if role != "tokenizer" && parts.iter().any(|part: &Part| part.role == role) {
                    tracing::warn!(
                        repo,
                        role,
                        "Pipeline declares multiple components for one companion role"
                    );
                    consistent = false;
                    break;
                }
                parts.push(Part {
                    repo: repo.clone(),
                    role,
                    folder: folder.to_owned(),
                    config,
                });
            }
        }
        if consistent && !parts.is_empty() {
            return parts;
        }
    }
    Vec::new()
}

/// The companion role a pipeline part fills, in sd-cli's vocabulary, by
/// the library and class the index names it with, and for a CLIP text
/// encoder by the width its configuration states.
fn part_role(
    library: &str,
    class: &str,
    config: Option<&serde_json::Value>,
) -> Option<&'static str> {
    match library {
        "diffusers" if class.starts_with("Autoencoder") => Some("vae"),
        "transformers" if class.contains("Tokenizer") || class.contains("Processor") => {
            Some("tokenizer")
        }
        "transformers" if class.starts_with("CLIPTextModel") => {
            match config?["hidden_size"].as_u64()? {
                768 => Some("clip_l"),
                1280 => Some("clip_g"),
                _ => None,
            }
        }
        "transformers" if class.starts_with("T5") || class.starts_with("UMT5") => Some("t5xxl"),
        "transformers"
            if config.is_some_and(|c| {
                c["vocab_size"].as_u64().is_some()
                    || c["text_config"]["vocab_size"].as_u64().is_some()
            }) =>
        {
            Some("llm")
        }
        _ => None,
    }
}

/// The one file a part's folder holds for its role, which is all sd-cli
/// reads for a role: its tokenizer's JSON, or its weights where they are
/// one file rather than a set of shards.
fn part_file<'a>(part: &Part, entries: &'a [Entry]) -> Option<&'a Entry> {
    let inside: Vec<&Entry> = entries
        .iter()
        .filter(|entry| folder_of(&entry.path) == part.folder && !hidden(entry))
        .collect();
    if part.role == "tokenizer" {
        return inside
            .into_iter()
            .find(|entry| name_of(&entry.path) == TOKENIZER);
    }
    if inside
        .iter()
        .any(|entry| entry.path.ends_with(".index.json"))
    {
        return None;
    }
    match inside
        .into_iter()
        .filter(|entry| weights_file(&entry.path))
        .collect::<Vec<_>>()
        .as_slice()
    {
        [one] => Some(one),
        _ => None,
    }
}

/// Whether a part's folder in a repository holds plain weights: its
/// configuration is published and names no `quantization_config`, which
/// marks weights packed by a Python quantisation library that sd-cli does
/// not read.
async fn plain_part(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    revision: &str,
    part: &Part,
    entries: &[Entry],
    complete: &mut bool,
) -> bool {
    if repo == part.repo {
        return part
            .config
            .as_ref()
            .is_some_and(|config| config.get("quantization_config").is_none());
    }
    let path = format!("{}/config.json", part.folder);
    let Some(entry) = entries.iter().find(|entry| entry.path == path) else {
        return false;
    };
    discovered(
        asset_json(http, reach, repo, revision, entry).await,
        complete,
    )
    .is_some_and(|config| {
        config.get("quantization_config").is_none()
            && part
                .config
                .as_ref()
                .is_some_and(|expected| same_part(expected, &config))
    })
}

fn same_part(left: &serde_json::Value, right: &serde_json::Value) -> bool {
    let fields = |value: &serde_json::Value| -> Option<serde_json::Map<String, serde_json::Value>> {
        Some(
            value
                .as_object()?
                .iter()
                .filter(|(key, _)| {
                    (!key.starts_with('_') || key.as_str() == "_class_name")
                        && !matches!(
                            key.as_str(),
                            "torch_dtype" | "dtype" | "transformers_version"
                        )
                })
                .map(|(key, value)| (key.clone(), value.clone()))
                .collect(),
        )
    };
    matches!((fields(left), fields(right)), (Some(a), Some(b)) if !a.is_empty() && a == b)
}

async fn asset_json(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    revision: &str,
    entry: &Entry,
) -> Result<serde_json::Value> {
    serde_json::from_slice(&asset_bytes(http, reach, repo, revision, entry).await?)
        .context("Reading a pipeline configuration")
}

/// Whether two configurations have the same model type, dimensions and
/// position encoding, including their text and vision models.
fn same_model(left: &serde_json::Value, right: &serde_json::Value) -> bool {
    right.get("quantization_config").is_none()
        && left["model_type"].is_string()
        && left["model_type"] == right["model_type"]
        && matches!((text_fields(left), text_fields(right)), (Some(a), Some(b)) if !a.is_empty() && a == b)
        && matches!(
            (model_fields(&left["vision_config"]), model_fields(&right["vision_config"])),
            (Some(a), Some(b)) if a == b
        )
}

fn text_fields(config: &serde_json::Value) -> Option<serde_json::Map<String, serde_json::Value>> {
    let mut fields = model_fields(config)?;
    if let Some(text) = config.get("text_config") {
        for (key, value) in model_fields(text)? {
            if fields.get(&key).is_some_and(|root| root != &value) {
                return None;
            }
            fields.insert(key, value);
        }
    }
    Some(fields)
}

fn model_fields(config: &serde_json::Value) -> Option<serde_json::Map<String, serde_json::Value>> {
    const KEYS: [&str; 26] = [
        "hidden_size",
        "num_hidden_layers",
        "intermediate_size",
        "num_attention_heads",
        "num_key_value_heads",
        "vocab_size",
        "d_model",
        "num_layers",
        "d_ff",
        "max_position_embeddings",
        "rope_theta",
        "rope_scaling",
        "rope_parameters",
        "head_dim",
        "hidden_act",
        "rms_norm_eps",
        "tie_word_embeddings",
        "attention_bias",
        "depth",
        "num_heads",
        "out_hidden_size",
        "patch_size",
        "spatial_merge_size",
        "temporal_patch_size",
        "num_position_embeddings",
        "deepstack_visual_indexes",
    ];
    let mut fields = serde_json::Map::new();
    for key in KEYS {
        let Some(mut value) = config.get(key).cloned() else {
            continue;
        };
        if key == "rope_scaling" {
            if let Some(rope) = value.as_object_mut() {
                let kind = |value: &serde_json::Value| match value.as_str() {
                    Some("mrope")
                        if rope
                            .get("mrope_section")
                            .is_some_and(serde_json::Value::is_array) =>
                    {
                        serde_json::json!("default")
                    }
                    _ => value.clone(),
                };
                let legacy = rope.get("type").map(kind);
                let current = rope.get("rope_type").map(kind);
                if matches!((&legacy, &current), (Some(a), Some(b)) if a != b) {
                    return None;
                }
                if let Some(kind) = current.or(legacy) {
                    rope.remove("type");
                    rope.insert("rope_type".to_owned(), kind);
                }
            }
        }
        fields.insert(key.to_owned(), value);
    }
    Some(fields)
}

/// A repository's own configuration, read at its newest revision.
async fn repo_config(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
) -> Result<serde_json::Value> {
    authorized(
        http,
        reach,
        &format!("https://huggingface.co/{repo}/resolve/{REVISION}/config.json"),
    )
    .timeout(std::time::Duration::from_secs(8))
    .send()
    .await?
    .error_for_status()?
    .json()
    .await
    .context("Reading a model's configuration")
}

/// A declared encoder origin takes precedence, then compatible releases from
/// the image base's publisher, then global matches, ordered by downloads.
async fn encoder_origin(
    http: &reqwest::Client,
    reach: Reach,
    publisher: &str,
    config: &serde_json::Value,
    complete: &mut bool,
    gated: &mut Option<String>,
) -> Option<String> {
    if let Some(named) = config["_name_or_path"].as_str().filter(|named| {
        named.split('/').count() == 2 && named.split('/').all(crate::library::safe_segment)
    }) {
        let read = repo_config(http, reach, named).await;
        if denied(&read) {
            *gated = Some(named.to_owned());
        }
        if discovered(read, complete).is_some_and(|origin| same_model(config, &origin)) {
            return Some(named.to_owned());
        }
    }
    let model_type = config["model_type"].as_str()?;
    let architecture = config["architectures"][0].as_str()?;
    for author in [Some(publisher), None] {
        let mut url =
            reqwest::Url::parse("https://huggingface.co/api/models").expect("the Hub URL is valid");
        url.query_pairs_mut()
            .append_pair("filter", model_type)
            .append_pair("sort", "downloads")
            .append_pair("direction", "-1")
            .append_pair("limit", "30")
            .append_pair("expand[]", "config")
            .append_pair("expand[]", "tags");
        if let Some(author) = author {
            url.query_pairs_mut().append_pair("author", author);
        }
        let read: Result<Vec<SearchRow>> = async {
            Ok(authorized(http, reach, url.as_str())
                .send()
                .await?
                .error_for_status()?
                .json()
                .await?)
        }
        .await;
        let Some(rows) = discovered(read, complete) else {
            continue;
        };
        for row in rows
            .into_iter()
            .filter(|row| {
                row.config["model_type"].as_str() == Some(model_type)
                    && row.config["architectures"][0].as_str() == Some(architecture)
                    && !adapter_encoder(&row.tags)
                    && !row
                        .tags
                        .iter()
                        .any(|tag| tag.starts_with("base_model:quantized:"))
            })
            .take(ENCODER_SEARCH)
        {
            if discovered(repo_config(http, reach, &row.id).await, complete)
                .is_some_and(|origin| same_model(config, &origin))
            {
                return Some(row.id);
            }
        }
    }
    None
}

fn adapter_encoder(tags: &[String]) -> bool {
    tags.iter().any(|tag| {
        matches!(tag.as_str(), "lora" | "qlora" | "peft")
            || ["base_model:adapter:", "base_model:merge:"]
                .iter()
                .any(|prefix| tag.starts_with(prefix))
    })
}

fn modified_encoder(tags: &[String], lineage: &[String]) -> bool {
    adapter_encoder(tags)
        || tags.iter().any(|tag| {
            tag.starts_with("base_model:finetune:")
                && !lineage
                    .iter()
                    .any(|ancestor| ancestor.eq_ignore_ascii_case(tag))
        })
}

fn modified_encoder_release(
    row: &SearchRow,
    config: Option<&serde_json::Value>,
    origin: Option<&str>,
    lineage: &[String],
) -> bool {
    let image = image_task(row.pipeline_tag.as_deref())
        || video_task(row.pipeline_tag.as_deref())
        || row.tags.iter().any(|tag| {
            matches!(
                tag.as_str(),
                "diffusers" | "diffusion-single-file" | "stable-diffusion"
            )
        });
    modified_encoder(&row.tags, lineage)
        && (!image
            || config.is_some_and(|config| {
                row.gguf
                    .as_ref()
                    .and_then(|gguf| gguf.architecture.as_ref())
                    == encoder_architecture(config).as_ref()
                    || row.config["model_type"] == config["model_type"]
            })
            || origin.is_some_and(|origin| {
                row.tags.iter().any(|tag| {
                    [
                        "base_model:finetune:",
                        "base_model:adapter:",
                        "base_model:merge:",
                    ]
                    .iter()
                    .any(|prefix| tag.eq_ignore_ascii_case(&format!("{prefix}{origin}")))
                })
            }))
}

fn encoder_architecture(config: &serde_json::Value) -> Option<String> {
    Some(match config["model_type"].as_str()? {
        "t5" | "umt5" => "t5encoder".to_owned(),
        "qwen2_5_vl" => "qwen2vl".to_owned(),
        other => other.replace('_', ""),
    })
}

/// The listings of an encoder's own releases: its origin and the origin's
/// most downloaded GGUF quantisations.
async fn encoder_releases(
    http: &reqwest::Client,
    reach: Reach,
    origin: &str,
    config: &serde_json::Value,
    complete: &mut bool,
    gated: &mut Option<String>,
    lineage: &mut Vec<String>,
) -> Vec<(String, String, Vec<Entry>)> {
    let (original, related) = futures_util::future::join(
        listing(http, reach, origin),
        relation_rows(http, reach, origin, "quantized", None),
    )
    .await;
    let mut listed = Vec::new();
    let mut total = None;
    if denied(&original) {
        *gated = Some(origin.to_owned());
    }
    if let Some((metadata, entries)) = discovered(original, complete) {
        *lineage = metadata
            .hub
            .tags
            .iter()
            .filter(|tag| tag.starts_with("base_model:finetune:"))
            .cloned()
            .collect();
        total = metadata.hub.safetensors["total"].as_u64();
        if entries.iter().any(hidden) {
            *gated = Some(origin.to_owned());
        }
        listed.push((origin.to_owned(), metadata.sha, entries));
    }
    let mut repos = Vec::new();
    if let Some((rows, _)) = discovered(related, complete) {
        repos.extend(
            rows.into_iter()
                .filter(|row| encoder_release(row, config, total, lineage))
                .take(ENCODER_RELEASES)
                .map(|row| row.id),
        );
    }
    let listings =
        futures_util::future::join_all(repos.iter().map(|repo| listing(http, reach, repo))).await;
    for (repo, read) in repos.into_iter().zip(listings) {
        if let Some((metadata, entries)) = discovered(read, complete) {
            listed.push((repo, metadata.sha, entries));
        }
    }
    listed
}

fn encoder_release(
    row: &SearchRow,
    config: &serde_json::Value,
    total: Option<u64>,
    lineage: &[String],
) -> bool {
    let Some(gguf) = row.gguf.as_ref() else {
        return false;
    };
    let Some(model_type) = config["model_type"].as_str() else {
        return false;
    };
    let architecture = encoder_architecture(config);
    // Encoder-only T5 and multimodal GGUFs exclude weights counted by the origin.
    let comparable = config.get("vision_config").is_none() && !matches!(model_type, "t5" | "umt5");
    !modified_encoder(&row.tags, lineage)
        && gguf.architecture == architecture
        && gguf
            .total
            .is_some_and(|params| params > 0 && (!comparable || total == Some(params)))
}

/// Whether a file of an encoder's own release fills a role: a GGUF of its
/// vision part for the vision projector, else a whole GGUF of its weights,
/// or the origin's own weights where they are one file.
fn release_fills(role: &str, entry: &Entry, origin: bool) -> bool {
    if !fills(role, &entry.path) {
        return false;
    }
    let gguf = entry.path.ends_with(".gguf");
    match role {
        "llm_vision" => gguf && filename_segment(&entry.path, "mmproj"),
        _ => {
            (gguf && !auxiliary_gguf(&entry.path)) || (origin && entry.path == "model.safetensors")
        }
    }
}

/// Adds a file to a role's options once.
fn offer(options: &mut HashMap<String, Vec<CompanionOption>>, role: &str, option: CompanionOption) {
    let list = options.entry(role.to_owned()).or_default();
    if !list
        .iter()
        .any(|known| known.repo == option.repo && known.path == option.path)
    {
        list.push(option);
    }
}

fn component_source(sources: &mut Sources, repo: &str, revision: &str, role: &str, entry: &Entry) {
    sources.files.insert(
        (repo.to_owned(), entry.path.clone()),
        (revision.to_owned(), entry.clone()),
    );
    // A model's own repository knows its companions best, ahead of its
    // family's other repositories.
    let list = sources.options.entry(role.to_owned()).or_default();
    list.retain(|known| known.repo != repo || known.path != entry.path);
    list.insert(0, CompanionOption::new(repo, entry));
}

/// Adds the files the api names for a family's roles, each once.
fn add_usual(sources: &mut Sources, parts: &[UsualPart], family: &str) {
    for part in parts
        .iter()
        .filter(|part| part.family == family && fills(&part.role, &part.path))
    {
        let entry = Entry {
            kind: "file".to_owned(),
            path: part.path.clone(),
            size: part.size_bytes,
            lfs: Some(Lfs {
                oid: part.sha256.clone(),
            }),
            oid: String::new(),
        };
        sources
            .files
            .entry((part.repo.clone(), part.path.clone()))
            .or_insert_with(|| (part.revision.clone(), entry.clone()));
        offer(
            sources.usual.entry(family.to_owned()).or_default(),
            &part.role,
            CompanionOption::new(&part.repo, &entry),
        );
    }
}

/// The revision and the file of a companion the api names.
fn usual_file<'a>(sources: &'a Sources, companion: &Companion) -> Option<&'a (String, Entry)> {
    sources
        .usual
        .values()
        .filter_map(|roles| roles.get(&companion.role))
        .flatten()
        .find(|option| option.repo == companion.repo && option.path == companion.file)
        .and_then(|option| {
            sources
                .files
                .get(&(option.repo.clone(), option.path.clone()))
        })
}

/// Whether an installed file is one of a role's options, by its size and checksum.
fn known_component(sources: &Sources, role: &str, file: &ModelFile) -> bool {
    sources
        .options
        .get(role)
        .into_iter()
        .flatten()
        .any(|option| same_file(sources, option, file))
        || usual_component(sources, role, file)
}

/// Whether an installed file is one the api names for a role.
fn usual_component(sources: &Sources, role: &str, file: &ModelFile) -> bool {
    sources
        .usual
        .values()
        .filter_map(|roles| roles.get(role))
        .flatten()
        .any(|option| same_file(sources, option, file))
}

fn same_file(sources: &Sources, option: &CompanionOption, file: &ModelFile) -> bool {
    sources
        .files
        .get(&(option.repo.clone(), option.path.clone()))
        .is_some_and(|(_, entry)| {
            entry.size == file.size_bytes
                && entry
                    .lfs
                    .as_ref()
                    .is_some_and(|lfs| file.sha256.as_deref() == Some(lfs.oid.as_str()))
        })
}

async fn prefer_installed(
    http: &reqwest::Client,
    reach: Reach,
    sources: &mut Sources,
    roles: &[String],
    installed: &[ModelRecord],
) {
    if roles.is_empty() {
        return;
    }
    let mut provenance = HashMap::new();
    for record in installed
        .iter()
        .filter(|record| crate::library::present(record))
    {
        for file in &record.files {
            if file.at.is_some()
                || file.sha256.is_none()
                || !(file.path.ends_with(".gguf") || file.path.ends_with(".safetensors"))
                || !weights_file(&file.path)
                || !(matches!(
                    file.part.as_str(),
                    "llm"
                        | "llm_vision"
                        | "t5xxl"
                        | "clip_l"
                        | "clip_g"
                        | "vae"
                        | "audio_vae"
                        | "clip_vision"
                        | "embeddings_connectors"
                ) || (record.engine == "llama.cpp"
                    && matches!(file.part.as_str(), "weights" | "projector")))
            {
                continue;
            }
            let source = file.source.as_ref().unwrap_or(&record.source);
            let header = match local_encoder_header(record, file) {
                Ok(header) => header,
                Err(error) => {
                    tracing::debug!(model = %record.id, path = %file.path, "Reading an installed companion: {error:#}");
                    continue;
                }
            };
            for role in roles {
                let known = known_component(sources, role, file);
                if matches!(role.as_str(), "llm" | "llm_vision" | "t5xxl") {
                    let config = sources.configs.get(role);
                    if config.is_none() && !known {
                        continue;
                    }
                    if !usual_component(sources, role, file)
                        && !encoder_matches(&header, role, config, file.path.ends_with(".gguf"))
                    {
                        continue;
                    }
                    if !known {
                        let origin = sources.origins.get(role).map(String::as_str);
                        let lineage = sources
                            .lineage
                            .get(role)
                            .map(Vec::as_slice)
                            .unwrap_or_default();
                        let key = (
                            source.repo.clone(),
                            source.revision.clone(),
                            origin.map(str::to_owned),
                        );
                        let compatible = match provenance.get(&key) {
                            Some(compatible) => *compatible,
                            None => {
                                let compatible = match installed_origin(
                                    http, reach, source, origin, lineage,
                                )
                                .await
                                {
                                    Ok(compatible) => compatible,
                                    Err(error) => {
                                        tracing::debug!(model = %record.id, path = %file.path, "Reading an installed encoder's origin: {error:#}");
                                        continue;
                                    }
                                };
                                provenance.insert(key, compatible);
                                compatible
                            }
                        };
                        if !compatible {
                            continue;
                        }
                    }
                } else if !known
                    || (matches!(role.as_str(), "clip_l" | "clip_g")
                        && !encoder_matches(
                            &header,
                            role,
                            sources.configs.get(role),
                            file.path.ends_with(".gguf"),
                        ))
                {
                    continue;
                }
                sources.options.entry(role.clone()).or_default().insert(
                    0,
                    CompanionOption {
                        repo: source.repo.clone(),
                        path: file.path.clone(),
                        size_bytes: file.size_bytes,
                        verifiable: true,
                        installed: Some(InstalledCompanion {
                            model_id: record.id.clone(),
                            path: file.path.clone(),
                            source: source.clone(),
                            sha256: file
                                .sha256
                                .clone()
                                .expect("installed companion has a checksum"),
                            size_bytes: file.size_bytes,
                        }),
                        contains_vision: (role == "llm")
                            .then_some(contains_vision(&header, sources.configs.get(role))),
                        license: None,
                    },
                );
            }
        }
    }
}

/// The files that fill each of the roles, in order of preference: the
/// family's files whose names say what they are, then the single files
/// the pipeline's parts keep in their folders, then, for a language model
/// or T5 encoder, the weights and vision projectors of the encoder's own
/// releases. A file whose checksum the Hub hides, as it does in a gated
/// repository this caller cannot read, is left out. A gated base is named
/// when a role is unresolved. Transient failures are never cached.
async fn companion_sources(
    http: &reqwest::Client,
    reach: Reach,
    repo: &str,
    tags: &[String],
    roles: &[String],
) -> Sources {
    if roles.is_empty() {
        return Sources::default();
    }
    let base = base_model(repo, tags);
    let key = format!("{}\n{base}\n{}", reach == Reach::Person, roles.join(","));
    let generation = {
        let cache = SOURCES.lock().unwrap();
        if let Some((_, kept)) = cache
            .rows
            .get(&key)
            .filter(|(at, _)| at.elapsed() < SOURCES_KEPT)
        {
            return kept.clone();
        }
        cache.generation
    };
    let mut complete = true;
    let repos = family(http, reach, base, &mut complete).await;
    let listings =
        futures_util::future::join_all(repos.iter().map(|member| listing(http, reach, member)))
            .await;
    let mut listed = Vec::new();
    let mut gated = HashMap::new();
    for (member, read) in repos.into_iter().zip(listings) {
        if member == base
            && (denied(&read)
                || read
                    .as_ref()
                    .is_ok_and(|(_, entries)| entries.iter().any(hidden)))
        {
            for role in roles {
                gated.insert(role.clone(), member.clone());
            }
        }
        if let Some((metadata, entries)) = discovered(read, &mut complete) {
            listed.push((member, metadata.sha, entries));
        }
    }
    let mut files = HashMap::new();
    let mut configs = HashMap::new();
    let mut origins = HashMap::new();
    let mut lineage = HashMap::new();
    let mut options: HashMap<String, Vec<CompanionOption>> = HashMap::new();
    for (member, revision, entries) in &listed {
        for entry in entries {
            files.insert(
                (member.clone(), entry.path.clone()),
                (revision.clone(), entry.clone()),
            );
        }
        for role in roles {
            let mut found: Vec<CompanionOption> = entries
                .iter()
                .filter(|entry| {
                    !hidden(entry) && fills(role, &entry.path) && suits(role, name_of(&entry.path))
                })
                .map(|entry| CompanionOption::new(member, entry))
                .collect();
            found.sort_by_key(|option| (!option.verifiable, option.path.clone()));
            for option in found {
                offer(&mut options, role, option);
            }
        }
    }
    let parts = pipeline_parts(http, reach, base, &listed, &mut complete).await;
    for part in &parts {
        if let Some(config) = &part.config {
            configs.insert(part.role.to_owned(), config.clone());
            if part.role == "llm" && config.get("vision_config").is_some() {
                configs.insert("llm_vision".to_owned(), config.clone());
            }
        }
    }
    for part in parts
        .iter()
        .filter(|part| roles.iter().any(|role| role == part.role))
    {
        for (member, revision, entries) in &listed {
            let Some(entry) = part_file(part, entries) else {
                continue;
            };
            if part.role == "tokenizer"
                || plain_part(http, reach, member, revision, part, entries, &mut complete).await
            {
                offer(&mut options, part.role, CompanionOption::new(member, entry));
            }
        }
    }
    for part in parts
        .iter()
        .filter(|part| matches!(part.role, "llm" | "t5xxl"))
    {
        let wanted: Vec<&String> = roles
            .iter()
            .filter(|role| *role == part.role || (part.role == "llm" && *role == "llm_vision"))
            .collect();
        let Some(config) = part.config.as_ref().filter(|_| !wanted.is_empty()) else {
            continue;
        };
        let mut encoder_gated = None;
        let origin = encoder_origin(
            http,
            reach,
            base.split('/').next().unwrap_or(base),
            config,
            &mut complete,
            &mut encoder_gated,
        )
        .await;
        tracing::debug!(repo = %part.repo, role = part.role, origin = ?origin, "Resolved pipeline encoder origin");
        if let Some(origin) = &origin {
            for role in &wanted {
                origins.insert((*role).clone(), origin.clone());
            }
        }
        let mut training = Vec::new();
        let releases = match origin.as_ref() {
            Some(origin) => {
                encoder_releases(
                    http,
                    reach,
                    origin,
                    config,
                    &mut complete,
                    &mut encoder_gated,
                    &mut training,
                )
                .await
            }
            None => Vec::new(),
        };
        for role in &wanted {
            lineage.insert((*role).clone(), training.clone());
        }
        if let Some(repo) = encoder_gated {
            for role in &wanted {
                gated.insert((*role).clone(), repo.clone());
            }
        }
        for (member, revision, entries) in releases {
            for role in &wanted {
                for entry in entries.iter().filter(|entry| {
                    !hidden(entry) && release_fills(role, entry, Some(&member) == origin.as_ref())
                }) {
                    files.insert(
                        (member.clone(), entry.path.clone()),
                        (revision.clone(), entry.clone()),
                    );
                    offer(&mut options, role, CompanionOption::new(&member, entry));
                }
            }
        }
    }
    let offered: std::collections::HashSet<_> = options
        .values()
        .flatten()
        .map(|option| (option.repo.clone(), option.path.clone()))
        .collect();
    files.retain(|key, _| offered.contains(key));
    let sources = Sources {
        options,
        files,
        configs,
        origins,
        lineage,
        gated,
        usual: HashMap::new(),
    };
    if complete
        && sources.gated.keys().all(|role| {
            sources
                .options
                .get(role)
                .is_some_and(|options| options.iter().any(|option| option.verifiable))
        })
    {
        let mut kept = SOURCES.lock().unwrap();
        if kept.generation == generation {
            kept.rows.retain(|_, (at, _)| at.elapsed() < SOURCES_KEPT);
            kept.rows
                .insert(key, (std::time::Instant::now(), sources.clone()));
        }
    }
    sources
}

/// A role's options for one candidate, the one a pull takes unless the
/// person chooses another first: the verifiable file in the candidate's
/// own quantisation, else, of the first repository that publishes a
/// verifiable file, the largest no larger than the candidate's own
/// weights, since a companion larger than the model it serves is rarely
/// worth its memory, else that repository's smallest.
fn ordered(
    options: &[CompanionOption],
    role: &str,
    quantization: &str,
    size: u64,
) -> Vec<CompanionOption> {
    let usable = || {
        options
            .iter()
            .enumerate()
            .filter(|(_, option)| option.verifiable)
    };
    let quant = quantization.to_ascii_lowercase();
    let chosen = usable()
        .find(|(_, option)| {
            option.installed.is_some()
                && !quant.is_empty()
                && name_of(&option.path).to_ascii_lowercase().contains(&quant)
        })
        .or_else(|| usable().find(|(_, option)| option.installed.is_some()))
        .or_else(|| {
            usable().find(|(_, option)| {
                !quant.is_empty() && name_of(&option.path).to_ascii_lowercase().contains(&quant)
            })
        })
        .or_else(|| {
            let (_, first) = usable().next()?;
            let same = || usable().filter(|(_, option)| option.repo == first.repo);
            // An encoder's releases differ in precision, and the largest that
            // fits beside the model reads best. A VAE's differ in what they
            // are for, each named by the words it adds to the plain one.
            if !matches!(role, "llm" | "llm_vision" | "t5xxl" | "clip_l" | "clip_g") {
                return same().min_by_key(|(_, option)| name_of(&option.path).len());
            }
            same()
                .filter(|(_, option)| option.size_bytes <= size)
                .max_by_key(|(_, option)| option.size_bytes)
                .or_else(|| same().min_by_key(|(_, option)| option.size_bytes))
        })
        .map(|(index, _)| index);
    let mut ordered = options.to_vec();
    if let Some(index) = chosen {
        let option = ordered.remove(index);
        ordered.insert(0, option);
    }
    ordered
}

/// The options of a role in the order a page offers them, the first one
/// checked against the role's encoder layout, unless `usual`: the api names
/// those files for the family and role, pruned or converted encoders among
/// them that hold less than the base model's own. A file whose header does
/// not read, and a usual part of the api that cannot be read at all, is
/// passed over for the next.
#[allow(clippy::too_many_arguments)]
async fn nominate(
    http: &reqwest::Client,
    reach: Reach,
    sources: &Sources,
    options: &[CompanionOption],
    role: &str,
    quantization: &str,
    size: u64,
    usual: bool,
) -> Result<Vec<CompanionOption>> {
    let mut options = ordered(options, role, quantization, size);
    let config = sources.configs.get(role);
    while let Some(option) = options.first().filter(|option| option.verifiable) {
        if option.installed.is_some() {
            break;
        }
        let (revision, entry) = &sources.files[&(option.repo.clone(), option.path.clone())];
        // None where the first option does not fill the role; else, for a
        // language model encoder, whether it holds its vision part.
        let read: Result<Option<Option<bool>>> = async {
            if !usual
                && !checked_encoder(http, reach, &option.repo, revision, entry, role, config)
                    .await?
            {
                return Ok(None);
            }
            if role != "llm" {
                return Ok(Some(None));
            }
            let header = remote_encoder_header(http, reach, &option.repo, revision, entry).await?;
            Ok(Some(Some(contains_vision(&header, config))))
        }
        .await;
        match read {
            Ok(Some(vision)) => {
                options[0].contains_vision = vision;
                break;
            }
            Ok(None) => {}
            Err(error) if usual || error.downcast_ref::<InvalidHeader>().is_some() => {
                tracing::warn!(repo = %option.repo, path = %option.path, "Skipping companion: {error:#}");
            }
            Err(error) => return Err(error),
        }
        options.remove(0);
        options = ordered(&options, role, quantization, size);
    }
    Ok(options)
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
    /// The path of the file a press takes, where one can be taken.
    pub file_to_take: Option<String>,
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
    installed: &[ModelRecord],
    usual: &[UsualPart],
) -> Result<Listing> {
    let (mut metadata, entries) = listing(http, reach, repo).await?;
    metadata.holds_family = gguf_holds_family(http, reach, repo, &metadata, &entries).await;
    let (_, repo_name) = repo
        .split_once('/')
        .context("Model repository must be <owner>/<repository>")?;
    let mut candidates = if architecture(&metadata) == Some(crate::audiocpp::ARCHITECTURE) {
        audiocpp_candidates(http, reach, repo, repo_name, &metadata.sha, &entries).await?
    } else {
        Vec::new()
    };
    for entry in &entries {
        let Some((engine, format, role)) = engine_of(&entry.path, repo, &metadata, &entries) else {
            continue;
        };
        let set = shard_stem(&entry.path);
        if set.is_some() && !entry.path.contains("-00001-of-") {
            continue;
        }
        let (mut members, missing, offers, adapter, family, reason) = match assets(
            http,
            reach,
            entry,
            &entries,
            engine,
            repo,
            &metadata.sha,
            metadata.hub.pipeline_tag.as_deref(),
            pipelines,
        )
        .await
        {
            Ok(assets) => (
                assets.members,
                assets.missing,
                assets.offers,
                assets.adapter,
                assets.family,
                None,
            ),
            Err(error) => (
                vec![(entry, "weights")],
                Vec::new(),
                Vec::new(),
                None,
                None,
                Some(error.root_cause().to_string()),
            ),
        };
        let role = if adapter.is_some() {
            "adapter"
        } else {
            family.map_or(role, Family::role)
        };
        let fits = match (&adapter, architecture(&metadata)) {
            (Some(changes), _) => fitting(changes, installed),
            (None, Some(named)) if role == "adapter" => speaking(named, installed),
            _ => Vec::new(),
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
            fits,
            reason,
            family: family.map(|family| family.name),
        });
    }
    candidates.sort_by_key(|candidate| candidate.size_bytes);
    let roles: Vec<String> = {
        let mut roles: Vec<String> = candidates
            .iter()
            .flat_map(|candidate| candidate.requires.iter().chain(&candidate.offers))
            .map(|need| need.role.clone())
            .chain(
                candidates
                    .iter()
                    .filter(|candidate| candidate.engine == crate::sd::ENGINE)
                    .flat_map(|candidate| &candidate.components)
                    .filter(|part| part.role != "projector")
                    .map(|part| part.role.clone()),
            )
            .collect();
        roles.sort_unstable();
        roles.dedup();
        roles
    };
    tokio::time::timeout(std::time::Duration::from_secs(60), async {
        let mut sources = companion_sources(http, reach, repo, &metadata.hub.tags, &roles).await;
        for role in &roles {
            for entry in entries.iter().filter(|entry| {
                !hidden(entry) && fills(role, &entry.path) && suits(role, name_of(&entry.path))
            }) {
                component_source(&mut sources, repo, &metadata.sha, role, entry);
            }
        }
        for component in candidates
            .iter()
            .filter(|candidate| candidate.engine == crate::sd::ENGINE)
            .flat_map(|candidate| &candidate.components)
        {
            if let Some(entry) = entries.iter().find(|entry| entry.path == component.path) {
                component_source(&mut sources, repo, &metadata.sha, &component.role, entry);
            }
        }
        let families: std::collections::BTreeSet<&str> = candidates
            .iter()
            .filter_map(|candidate| candidate.family)
            .collect();
        for family in families {
            add_usual(&mut sources, usual, family);
        }
        prefer_installed(http, reach, &mut sources, &roles, installed).await;
        for candidate in candidates
            .iter_mut()
            .filter(|candidate| candidate.engine == crate::sd::ENGINE)
        {
            candidate.components.retain(|component| {
                if sources
                    .options
                    .get(&component.role)
                    .is_some_and(|options| options.iter().any(|option| option.installed.is_some()))
                {
                    candidate.requires.push(requirement(&component.role));
                    if let Some(entry) = entries.iter().find(|entry| entry.path == component.path) {
                        candidate.size_bytes -= entry.size;
                    }
                    false
                } else {
                    true
                }
            });
            for need in candidate.requires.iter_mut().chain(&mut candidate.offers) {
                // A file in hand and the model's own repository's come first,
                // then the files the api names for the family, then the other
                // files found.
                let (ahead, found): (Vec<CompanionOption>, Vec<CompanionOption>) = sources
                    .options
                    .get(&need.role)
                    .into_iter()
                    .flatten()
                    .cloned()
                    .partition(|option| option.installed.is_some() || option.repo == repo);
                let named: Vec<CompanionOption> = candidate
                    .family
                    .and_then(|family| sources.usual.get(family))
                    .and_then(|roles| roles.get(&need.role))
                    .into_iter()
                    .flatten()
                    .cloned()
                    .collect();
                need.options = Vec::new();
                for (options, usual) in [(ahead, false), (named, true), (found, false)] {
                    let fresh: Vec<CompanionOption> = options
                        .into_iter()
                        .filter(|option| {
                            !need
                                .options
                                .iter()
                                .any(|known| known.repo == option.repo && known.path == option.path)
                        })
                        .collect();
                    need.options.extend(
                        nominate(
                            http,
                            reach,
                            &sources,
                            &fresh,
                            &need.role,
                            &candidate.quantization,
                            candidate.size_bytes,
                            usual,
                        )
                        .await?,
                    );
                }
                // A file the Server found or holds may be one the api names too.
                for option in &mut need.options {
                    option.license = usual
                        .iter()
                        .find(|part| part.repo == option.repo && part.path == option.path)
                        .and_then(|part| part.license.clone());
                }
                need.gated = if need.options.iter().any(|option| option.verifiable) {
                    None
                } else {
                    sources.gated.get(&need.role).cloned()
                };
            }
            let mut encoder_vision = false;
            for component in &candidate.components {
                if let Some(entry) = entries.iter().find(|entry| entry.path == component.path) {
                    let checked = checked_encoder(
                        http,
                        reach,
                        repo,
                        &metadata.sha,
                        entry,
                        &component.role,
                        sources.configs.get(&component.role),
                    )
                    .await;
                    let reason = match checked {
                        Ok(true) => None,
                        Ok(false) => Some(format!(
                            "{} does not match this model's {}",
                            component.path, component.label
                        )),
                        Err(error) if error.downcast_ref::<InvalidHeader>().is_some() => {
                            Some(format!("{}: {error:#}", component.path))
                        }
                        Err(error) => return Err(error),
                    };
                    if let Some(reason) = reason {
                        candidate.verifiable = false;
                        candidate.reason = Some(reason);
                    } else if component.role == "llm" {
                        let header =
                            remote_encoder_header(http, reach, repo, &metadata.sha, entry).await?;
                        encoder_vision |= contains_vision(&header, sources.configs.get("llm"));
                    }
                }
            }
            if encoder_vision {
                candidate.offers.retain(|need| need.role != "llm_vision");
            }
        }
        Ok::<(), anyhow::Error>(())
    })
    .await
    .context("Hugging Face took too long to find this model's companions. Try again.")??;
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
        file_to_take: file_to_take(&candidates),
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
            reasoning_levels: Vec::new(),
            reasoning_level: None,
            speech: None,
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
    numbered_shard_stem(path.strip_suffix(".gguf")?)
}

fn numbered_shard_stem(stem: &str) -> Option<String> {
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
                && weights_file(&e.path)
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
