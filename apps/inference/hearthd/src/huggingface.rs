//! The Hugging Face repository listing, which is where a discovered file's
//! sha256 comes from: `GET /api/models/<repo>/tree/<revision>` states one
//! entry per file, and a file stored in LFS publishes its sha256 as
//! `lfs.oid`. A file that publishes none is refused before a byte is
//! written, with `checksum_unavailable` and the file name.
//!
//! Which engine runs a file is decided by its extension, and the set a
//! pull covers by its name: a numbered shard brings its whole set, and a
//! sibling whose name starts with `mmproj` is the projector that goes with
//! the weights.

use anyhow::{Context, Result};
use serde::Deserialize;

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

async fn listing(http: &reqwest::Client, repo: &str) -> Result<Vec<Entry>> {
    let url = format!("https://huggingface.co/api/models/{repo}/tree/{REVISION}?recursive=1");
    let resp = authorized(http, &url)
        .send()
        .await
        .with_context(|| format!("reading the file listing of {repo}"))?;
    if !resp.status().is_success() {
        return Err(fail(
            "model_unknown",
            format!("{repo} answered {} for its file listing", resp.status()),
        ));
    }
    let entries: Vec<Entry> = resp.json().await.context("parsing the file listing")?;
    Ok(entries.into_iter().filter(|e| e.kind == "file").collect())
}

/// The record one repository file names: the file itself, the shard set it
/// belongs to or the projector beside it, each with the sha256 the listing
/// publishes.
pub async fn record(http: &reqwest::Client, repo: &str, file: &str) -> Result<ModelRecord> {
    let Some((owner, repo_name)) = repo.split_once('/') else {
        return Err(fail(
            "model_unknown",
            format!("{repo} is not <owner>/<repository>"),
        ));
    };
    let entries = listing(http, repo).await?;
    let Some(named) = entries.iter().find(|e| e.path == file) else {
        return Err(fail(
            "model_unknown",
            format!("{repo} publishes no file named {file}"),
        ));
    };
    let Some((engine, format)) = engine_of(file) else {
        return Err(fail(
            "engine_absent",
            format!(
                "no engine runs a .{} file",
                file.rsplit('.').next().unwrap_or_default()
            ),
        ));
    };
    if named.lfs.is_none() {
        return Err(unverifiable(&named.path));
    }

    let shard_set = shard_stem(file);
    let mut chosen: Vec<(&Entry, &str)> = Vec::new();
    match &shard_set {
        Some(stem) => {
            let mut shards: Vec<&Entry> = entries
                .iter()
                .filter(|e| shard_stem(&e.path).as_ref() == Some(stem))
                .collect();
            shards.sort_by(|a, b| a.path.cmp(&b.path));
            chosen.extend(shards.into_iter().map(|e| (e, "shard")));
        }
        None => {
            chosen.push((named, "weights"));
            if let Some(projector) = projector(&entries, file) {
                chosen.push((projector, "projector"));
            }
        }
    }

    let mut files = Vec::new();
    for (entry, part) in &chosen {
        let Some(lfs) = entry.lfs.as_ref() else {
            return Err(unverifiable(&entry.path));
        };
        files.push(ModelFile {
            path: entry.path.clone(),
            part: (*part).to_string(),
            size_bytes: entry.size,
            sha256: lfs.oid.clone(),
        });
    }
    let vision = chosen.iter().any(|(_, part)| *part == "projector");
    let slug = repo_name.to_lowercase();
    Ok(ModelRecord {
        id: format!(
            "{}/{}",
            owner.to_lowercase(),
            slug.strip_suffix("-gguf").unwrap_or(&slug)
        ),
        name: repo_name.to_string(),
        publisher: owner.to_string(),
        role: if format == "gguf" { "chat" } else { "image" }.to_string(),
        engine: engine.to_string(),
        format: format.to_string(),
        quantization: quantization(shard_set.as_deref().unwrap_or(file)),
        files,
        source: Source {
            kind: "huggingface".to_string(),
            repo: repo.to_string(),
            revision: REVISION.to_string(),
        },
        max_context_length: None,
        params: None,
        capabilities: Capabilities {
            vision,
            tools: false,
            reasoning: None,
        },
        defaults: Defaults::default(),
        pinned: false,
        added_at: 0,
    })
}

/// Which engine kind runs a file, decided by its extension and by nothing
/// else, with the format the record states beside it.
fn engine_of(path: &str) -> Option<(&'static str, &'static str)> {
    match path.rsplit('.').next().unwrap_or_default() {
        "gguf" => Some(("llama.cpp", "gguf")),
        "safetensors" => Some(("stable-diffusion.cpp", "safetensors")),
        "ckpt" => Some(("stable-diffusion.cpp", "ckpt")),
        _ => None,
    }
}

/// One repository the listing names, with what Hugging Face states about
/// it: who published it, the model it quantises, how it is used, and what
/// its GGUF header says about its size, its architecture and its window.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Found {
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

#[derive(Deserialize)]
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
}

/// What an `expand[]` query names, so the answer carries the fields the
/// listing shows and nothing the default answer would add.
const EXPAND: &str = "expand[]=author&expand[]=downloads&expand[]=likes&expand[]=gated\
&expand[]=lastModified&expand[]=pipeline_tag&expand[]=tags&expand[]=gguf";

/// The GGUF repositories a listing names: the ones a query matches, or
/// with no query the whole set, in the order `sort` asks for — `trending`,
/// `downloads`, `likes` or `updated`. The query is the user's own
/// keystroke; nothing here runs on a timer.
pub async fn search(http: &reqwest::Client, query: &str, sort: &str) -> Result<Vec<Found>> {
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
    let url = format!(
        "https://huggingface.co/api/models?filter=gguf{search}&limit=30&sort={sort}&direction=-1&{EXPAND}"
    );
    let resp = authorized(http, &url)
        .send()
        .await
        .context("searching Hugging Face")?;
    if !resp.status().is_success() {
        return Err(fail(
            "upstream_unavailable",
            format!("Hugging Face answered {} for that search", resp.status()),
        ));
    }
    let rows: Vec<SearchRow> = resp.json().await.context("parsing the search answer")?;
    Ok(rows
        .into_iter()
        .map(|r| {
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
            let template = r
                .gguf
                .as_ref()
                .and_then(|g| g.chat_template.as_deref())
                .unwrap_or_default();
            let tagged = |word: &str| r.tags.iter().any(|t| t.eq_ignore_ascii_case(word));
            Found {
                vision: r.pipeline_tag.as_deref() == Some("image-text-to-text")
                    || tagged("vision")
                    || tagged("multimodal"),
                tools: template.contains("tool"),
                reasoning: template.contains("think")
                    || tagged("thinking")
                    || tagged("reasoning"),
                repo: r.id,
                author,
                base_model,
                downloads: r.downloads,
                likes: r.likes,
                gated: r.gated.as_bool() != Some(false) && !r.gated.is_null(),
                updated_at: r.last_modified,
                pipeline: r.pipeline_tag,
                architecture: r.gguf.as_ref().and_then(|g| g.architecture.clone()),
                params: r.gguf.as_ref().and_then(|g| g.total),
                context_length: r.gguf.as_ref().and_then(|g| g.context_length),
            }
        })
        .collect())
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
    let Some(first) = lines.next() else { return text };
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
    pub path: String,
    pub quantization: String,
    /// Every byte the pull writes for this file, its set and its projector.
    pub size_bytes: u64,
    pub engine: String,
    /// Whether every byte of it publishes a checksum; a pull refuses the
    /// rest by name rather than downloading them unverified.
    pub verifiable: bool,
    pub projector: bool,
}

/// What a repository holds: the files an engine on this machine could run,
/// and how many files it publishes in all — a repository whose whole
/// listing yields no candidate is one no engine here runs.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listing {
    pub repo: String,
    pub files: usize,
    pub candidates: Vec<Candidate>,
}

/// The quantisations and files of one repository, as Discover lists them.
pub async fn candidates(http: &reqwest::Client, repo: &str) -> Result<Listing> {
    let entries = listing(http, repo).await?;
    let mut candidates = Vec::new();
    for entry in &entries {
        let Some((engine, _)) = engine_of(&entry.path) else {
            continue;
        };
        // A projector rides with its weights, and an importance matrix is
        // a quantiser's input, not a model.
        let name = name_of(&entry.path);
        if name.starts_with("mmproj") || name.starts_with("imatrix") {
            continue;
        }
        let set = shard_stem(&entry.path);
        let members: Vec<&Entry> = match &set {
            Some(stem) => {
                // Only the first shard names the set; the rest ride with it.
                if !entry.path.contains("-00001-of-") {
                    continue;
                }
                entries
                    .iter()
                    .filter(|e| shard_stem(&e.path).as_ref() == Some(stem))
                    .collect()
            }
            None => {
                let mut members = vec![entry];
                members.extend(projector(&entries, &entry.path));
                members
            }
        };
        candidates.push(Candidate {
            path: entry.path.clone(),
            quantization: quantization(set.as_deref().unwrap_or(&entry.path)),
            size_bytes: members.iter().map(|e| e.size).sum(),
            engine: engine.to_string(),
            verifiable: members.iter().all(|e| e.lfs.is_some()),
            projector: set.is_none() && members.len() > 1,
        });
    }
    candidates.sort_by(|a, b| a.size_bytes.cmp(&b.size_bytes));
    Ok(Listing {
        repo: repo.to_string(),
        files: entries.len(),
        candidates,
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

/// The name a shard set shares, for a file named `…-00001-of-000NN.gguf`.
fn shard_stem(path: &str) -> Option<String> {
    let stem = path.strip_suffix(".gguf")?;
    let (rest, total) = stem.rsplit_once('-')?;
    let (rest, of) = rest.rsplit_once('-')?;
    let (head, index) = rest.rsplit_once('-')?;
    let numbered = |s: &str| s.len() == 5 && s.bytes().all(|b| b.is_ascii_digit());
    (of == "of" && numbered(index) && numbered(total)).then(|| head.to_string())
}

/// The projector that goes with a weights file: the first sibling in its
/// own folder whose name starts with `mmproj`.
fn projector<'a>(entries: &'a [Entry], file: &str) -> Option<&'a Entry> {
    let folder = file.rsplit_once('/').map(|(dir, _)| dir).unwrap_or("");
    let mut siblings: Vec<&Entry> = entries
        .iter()
        .filter(|e| {
            e.path != file
                && e.path.rsplit_once('/').map(|(dir, _)| dir).unwrap_or("") == folder
                && name_of(&e.path).starts_with("mmproj")
        })
        .collect();
    siblings.sort_by(|a, b| a.path.cmp(&b.path));
    siblings.into_iter().next()
}

/// The quantisation a file name states, or nothing where its last token
/// names none.
fn quantization(file: &str) -> String {
    let stem = file.strip_suffix(".gguf").unwrap_or(file);
    let token = name_of(stem).rsplit(['-', '.']).next().unwrap_or("").to_uppercase();
    let named = ["Q", "IQ", "F", "BF"]
        .iter()
        .any(|prefix| token.starts_with(prefix));
    if named && token.bytes().any(|b| b.is_ascii_digit()) {
        token
    } else {
        String::new()
    }
}
