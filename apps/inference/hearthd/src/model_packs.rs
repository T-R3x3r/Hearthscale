//! The curated speech packs: three sherpa-onnx voices, each one archive of
//! sherpa-onnx's `tts-models` release, listed with the checksum GitHub
//! publishes and unpacked into the library once the archive has landed.

use std::path::{Component, Path};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};

use crate::library::{self, Capabilities, Defaults, ModelFile, ModelRecord, Source};

pub const REPO: &str = "k2-fsa/sherpa-onnx";
pub const RELEASE: &str = "tts-models";
const PACKS: [(&str, &str, &str); 3] = [
    (
        "kokoro-int8-multi-lang-v1_1",
        "Kokoro Multilingual",
        "Natural speech with 103 voices for English and Chinese.",
    ),
    (
        "kokoro-int8-en-v0_19",
        "Kokoro English",
        "Compact English speech synthesis with a choice of voices.",
    ),
    (
        "vits-piper-en_US-amy-low-int8",
        "Amy English",
        "A small, fast American English voice for speech synthesis.",
    ),
];

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pack {
    pub id: String,
    pub name: String,
    pub description: String,
    pub engine: String,
    pub format: String,
    pub role: String,
    pub quantization: String,
    pub size_bytes: u64,
    pub filename: String,
    pub sha256: String,
}

#[derive(Deserialize)]
struct Release {
    assets: Vec<ReleaseAsset>,
}

#[derive(Deserialize)]
struct ReleaseAsset {
    name: String,
    size: u64,
    digest: Option<String>,
    browser_download_url: String,
}

type CatalogCache = Mutex<Option<(Instant, Vec<Pack>)>>;
static CACHE: OnceLock<CatalogCache> = OnceLock::new();

pub async fn list(client: &reqwest::Client) -> Result<Vec<Pack>> {
    let cache = CACHE.get_or_init(|| Mutex::new(None));
    if let Some((at, packs)) = cache.lock().unwrap().as_ref() {
        if at.elapsed() < Duration::from_secs(900) {
            return Ok(packs.clone());
        }
    }
    let release: Release = client
        .get(format!(
            "https://api.github.com/repos/{REPO}/releases/tags/{RELEASE}"
        ))
        .header(reqwest::header::USER_AGENT, "Hearthscale")
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .timeout(Duration::from_secs(30))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let mut packs = Vec::new();
    for (stem, name, description) in PACKS {
        let filename = format!("{stem}.tar.bz2");
        let asset = release
            .assets
            .iter()
            .find(|asset| asset.name == filename)
            .with_context(|| format!("The speech catalogue no longer publishes {name}"))?;
        let expected_url =
            format!("https://github.com/{REPO}/releases/download/{RELEASE}/{filename}");
        if asset.browser_download_url != expected_url || asset.size == 0 {
            bail!("{name} has an invalid release download");
        }
        let hash = asset
            .digest
            .as_deref()
            .and_then(|digest| digest.strip_prefix("sha256:"))
            .filter(|hash| hash.len() == 64 && hash.bytes().all(|ch| ch.is_ascii_hexdigit()))
            .with_context(|| format!("{name} has no published SHA-256 checksum"))?;
        packs.push(Pack {
            id: format!("sherpa-onnx/{stem}"),
            name: name.into(),
            description: description.into(),
            engine: "sherpa-onnx".into(),
            format: "onnx".into(),
            role: "speech".into(),
            quantization: "int8".into(),
            size_bytes: asset.size,
            filename,
            sha256: hash.to_ascii_lowercase(),
        });
    }
    *cache.lock().unwrap() = Some((Instant::now(), packs.clone()));
    Ok(packs)
}

pub async fn record(client: &reqwest::Client, id: &str) -> Result<ModelRecord> {
    let pack = list(client)
        .await?
        .into_iter()
        .find(|pack| pack.id == id)
        .context("unknown speech model pack")?;
    Ok(ModelRecord {
        installation: None,
        id: pack.id,
        name: pack.name,
        publisher: "sherpa-onnx".into(),
        role: pack.role,
        engine: pack.engine,
        format: pack.format,
        quantization: pack.quantization,
        files: vec![ModelFile {
            shared: false,
            source: None,
            path: pack.filename,
            part: "archive".into(),
            size_bytes: pack.size_bytes,
            sha256: Some(pack.sha256),
            at: None,
        }],
        source: Source {
            kind: "github-release".into(),
            repo: REPO.into(),
            revision: RELEASE.into(),
        },
        max_context_length: None,
        params: None,
        capabilities: Capabilities::default(),
        defaults: Defaults::default(),
        spec: None,
        triggers: Vec::new(),
        added_at: 0,
        family: None,
        license: None,
        identity: None,
        newer_bytes: None,
    })
}

pub fn unpack(mut model: ModelRecord, cancel: &AtomicBool) -> Result<Option<ModelRecord>> {
    library::validate(&model)?;
    let stem = model
        .id
        .strip_prefix("sherpa-onnx/")
        .filter(|stem| PACKS.iter().any(|(known, _, _)| known == stem))
        .context("unknown speech model pack")?;
    if model.source.kind != "github-release"
        || model.source.repo != REPO
        || model.source.revision != RELEASE
        || model.files.len() != 1
        || model.files[0].part != "archive"
        || model.files[0].path != format!("{stem}.tar.bz2")
    {
        bail!("invalid speech model pack record");
    }
    let archive = library::file_path(&model.id, &model.files[0]);
    if Some(crate::download::file_sha256(&archive)?) != model.files[0].sha256 {
        bail!("speech model pack does not match its published checksum");
    }
    let staging = crate::paths::partial_dir()
        .join(format!("pack-{}", hex::encode(rand::random::<[u8; 8]>())));
    std::fs::create_dir_all(&staging)?;
    let result = expand(&archive, stem, &staging, cancel);
    let files = match result {
        Ok(Some(files)) => files,
        other => {
            remove_staging(&staging)?;
            return other.map(|_| None);
        }
    };
    if cancel.load(Ordering::Relaxed) {
        remove_staging(&staging)?;
        return Ok(None);
    }
    let destination = library::dir(&model.id);
    for file in &files {
        let source = staging.join(&file.path);
        let target = destination.join(&file.path);
        std::fs::create_dir_all(target.parent().context("model asset has no directory")?)?;
        std::fs::rename(source, target)?;
    }
    remove_staging(&staging)?;
    model.files = files;
    library::validate(&model)?;
    std::fs::remove_file(archive)?;
    Ok(Some(model))
}

fn expand(
    archive: &Path,
    stem: &str,
    staging: &Path,
    cancel: &AtomicBool,
) -> Result<Option<Vec<ModelFile>>> {
    let reader = bzip2::read::BzDecoder::new(std::fs::File::open(archive)?);
    let mut archive = tar::Archive::new(reader);
    let mut files = Vec::new();
    let mut seen = std::collections::BTreeSet::new();
    let is_kokoro = stem.starts_with("kokoro-");
    for entry in archive.entries()? {
        if cancel.load(Ordering::Relaxed) {
            return Ok(None);
        }
        let mut entry = entry?;
        if entry.header().entry_type().is_dir() {
            continue;
        }
        if !entry.header().entry_type().is_file() {
            bail!("speech model pack contains a link or unsupported archive entry");
        }
        let path = entry.path()?.into_owned();
        let relative = path
            .strip_prefix(stem)
            .context("speech archive has an unexpected package root")?;
        if relative
            .components()
            .any(|part| !matches!(part, Component::Normal(_)))
        {
            bail!("speech archive contains an unsafe asset path");
        }
        let path = relative
            .to_str()
            .context("speech archive contains a non-UTF-8 asset path")?
            .replace('\\', "/");
        if path
            .split('/')
            .any(|segment| !library::safe_segment(segment))
            || !seen.insert(path.to_lowercase())
        {
            bail!("speech archive contains an invalid or duplicate asset path");
        }
        let size_bytes = entry.header().size()?;
        let free = fs4::available_space(staging)?;
        if free < size_bytes.saturating_add(16 * 1024 * 1024) {
            bail!("Not enough disk space to unpack this speech model");
        }
        let target = staging.join(&path);
        std::fs::create_dir_all(target.parent().context("model asset has no directory")?)?;
        let mut output = std::fs::File::create(&target)?;
        if std::io::copy(&mut entry, &mut output)? != size_bytes {
            bail!("speech archive contains a truncated asset");
        }
        drop(output);
        let basename = relative
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("");
        let part = if path.starts_with("espeak-ng-data/") {
            "phonemes"
        } else if path.ends_with(".onnx") {
            if is_kokoro {
                "kokoro"
            } else {
                "vits"
            }
        } else if basename == "voices.bin" {
            "voices"
        } else if basename == "tokens.txt" {
            "tokens"
        } else if basename.starts_with("lexicon") && basename.ends_with(".txt") {
            "lexicon"
        } else {
            "resource"
        };
        files.push(ModelFile {
            shared: false,
            source: None,
            path,
            part: part.into(),
            size_bytes,
            sha256: Some(crate::download::file_sha256(&target)?),
            at: None,
        });
    }
    let required = if is_kokoro {
        vec!["kokoro", "voices", "tokens", "phonemes"]
    } else {
        vec!["vits", "tokens", "phonemes"]
    };
    for part in required {
        if !files.iter().any(|file| file.part == part) {
            bail!("speech model pack is missing {part}");
        }
    }
    files.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(Some(files))
}

fn remove_staging(staging: &Path) -> Result<()> {
    let root = crate::paths::partial_dir().canonicalize()?;
    let resolved = staging.canonicalize()?;
    if resolved == root || !resolved.starts_with(root) {
        bail!("speech staging directory is outside the models directory");
    }
    std::fs::remove_dir_all(resolved)?;
    Ok(())
}
