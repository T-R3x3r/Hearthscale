//! The downloadable runtime builds: each native family's newest GitHub
//! releases, from its upstream repository and the forks the user added,
//! read for the assets of this host, and the managed Python runtime's
//! pinned uv, each as an engine row with its checksum.

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};

use crate::engines::{Asset, Cpu, EngineSpec, Gpu};

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    draft: bool,
    assets: Vec<ReleaseAsset>,
}

#[derive(Deserialize)]
struct ReleaseAsset {
    name: String,
    browser_download_url: String,
    size: u64,
    digest: Option<String>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct CatalogFailure {
    pub engine: String,
    pub error: String,
}

pub struct CatalogRefresh {
    pub engines: Vec<EngineSpec>,
    pub failures: Vec<CatalogFailure>,
    /// The `(family, repository)` sources read with no failure.
    pub read: Vec<(String, String)>,
}

#[derive(Serialize, Deserialize)]
pub struct RefreshSummary {
    pub added: usize,
    pub total: usize,
    pub failures: Vec<CatalogFailure>,
}

/// Reads every source's releases: `(family, repository)` pairs as
/// `Engines::sources` lists them, the managed Python runtime's being its
/// pinned uv.
pub async fn discover(client: &reqwest::Client, sources: Vec<(String, String)>) -> CatalogRefresh {
    let futures = sources.into_iter().map(|(engine, repo)| async move {
        let result = if engine == "diffusers" {
            crate::managed_python::discover(client).await
        } else {
            releases(client, &engine, &repo).await
        };
        (engine, repo, result)
    });
    let mut engines = Vec::new();
    let mut failures = Vec::new();
    let mut read = Vec::new();
    for (engine, repo, result) in futures_util::future::join_all(futures).await {
        match result {
            Ok(rows) => {
                engines.extend(rows);
                read.push((engine, repo));
            }
            Err(error) => failures.push(CatalogFailure {
                engine,
                error: format!("{repo}: {error:#}"),
            }),
        }
    }
    CatalogRefresh {
        engines,
        failures,
        read,
    }
}

/// A GitHub answer that succeeded, or the words of its refusal: where
/// GitHub limits this computer's reads, the local time the limit ends.
pub fn github(response: reqwest::Response) -> Result<reqwest::Response> {
    let status = response.status();
    let header = |name: &str| {
        response
            .headers()
            .get(name)
            .and_then(|value| value.to_str().ok())
    };
    if matches!(status.as_u16(), 403 | 429) && header("x-ratelimit-remaining") == Some("0") {
        let lifts = header("x-ratelimit-reset")
            .and_then(|reset| reset.parse::<i64>().ok())
            .and_then(|reset| chrono::DateTime::from_timestamp(reset, 0))
            .map(|reset| {
                format!(
                    "; try again after {}",
                    reset.with_timezone(&chrono::Local).format("%H:%M")
                )
            })
            .unwrap_or_default();
        bail!("GitHub limits reads from this computer{lifts}");
    }
    Ok(response.error_for_status()?)
}

/// The builds one repository's newest releases carry for this host, in
/// the family's layout.
pub async fn releases(
    client: &reqwest::Client,
    engine: &str,
    repo: &str,
) -> Result<Vec<EngineSpec>> {
    let template = crate::engines::family_template(engine)
        .with_context(|| format!("the release ships no {engine} row"))?;
    let response = client
        .get(format!(
            "https://api.github.com/repos/{repo}/releases?per_page=12"
        ))
        .header(reqwest::header::USER_AGENT, "Hearthscale")
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .timeout(std::time::Duration::from_secs(30))
        .send()
        .await?;
    let response = github(response).context("reading releases")?;
    let releases: Vec<Release> = response.json().await?;
    let mut rows = Vec::new();
    let mut builds = 0;
    for release in releases.into_iter().filter(|release| !release.draft) {
        if !valid_tag(&release.tag_name) {
            continue;
        }
        let before = rows.len();
        for asset in &release.assets {
            let Some((platform, arch, backend)) = classify(engine, &release.tag_name, &asset.name)
            else {
                continue;
            };
            if (platform, arch) != crate::engines::host() {
                continue;
            }
            let Ok(primary) = verified_asset(asset, repo, &release.tag_name) else {
                continue;
            };
            let mut assets = vec![primary];
            if engine == "llama.cpp" && backend.starts_with("cuda-") {
                let Some(suffix) = asset.name.split_once("-bin-").map(|(_, suffix)| suffix) else {
                    continue;
                };
                let companion = release.assets.iter().find(|candidate| {
                    candidate.name.starts_with("cudart-llama-")
                        && candidate.name.ends_with(&format!("-bin-{suffix}"))
                });
                let Some(companion) = companion else {
                    continue;
                };
                let Ok(companion) = verified_asset(companion, repo, &release.tag_name) else {
                    continue;
                };
                assets.push(companion);
            }
            if engine == "audio.cpp" && backend.starts_with("cuda") {
                let companion_name = asset.name.replacen("-bin-", "-cudart-", 1);
                let Some(companion) = release
                    .assets
                    .iter()
                    .find(|candidate| candidate.name == companion_name)
                else {
                    continue;
                };
                let Ok(companion) = verified_asset(companion, repo, &release.tag_name) else {
                    continue;
                };
                assets.push(companion);
            }
            if engine == "stable-diffusion.cpp" && backend == "cuda12" {
                let Some(companion) = release
                    .assets
                    .iter()
                    .find(|candidate| candidate.name == "cudart-sd-bin-win-cu12-x64.zip")
                else {
                    continue;
                };
                let Ok(companion) = verified_asset(companion, repo, &release.tag_name) else {
                    continue;
                };
                assets.push(companion);
            }
            let framework = if backend.starts_with("cuda") {
                "CUDA"
            } else if backend.starts_with("rocm") {
                "ROCm"
            } else {
                match backend.as_str() {
                    "vulkan" => "Vulkan",
                    "metal" => "Metal",
                    _ => "CPU",
                }
            };
            rows.push(EngineSpec {
                name: row_name(engine, platform, arch, &backend),
                engine: engine.into(),
                shape: template.shape,
                build: release.tag_name.clone(),
                repo: repo.into(),
                platform: platform.into(),
                cpu: Cpu { arch: arch.into() },
                gpu: Gpu {
                    make: match framework {
                        "CUDA" => Some("NVIDIA".into()),
                        "ROCm" => Some("AMD".into()),
                        _ => None,
                    },
                    framework: framework.into(),
                },
                formats: template.formats.clone(),
                roles: template.roles.clone(),
                is_default: false,
                path: format!("{engine}-{}-{platform}-{arch}-{backend}", release.tag_name),
                assets,
            });
        }
        if rows.len() > before {
            builds += 1;
            if builds == 3 {
                break;
            }
        }
    }
    Ok(rows)
}

fn valid_tag(tag: &str) -> bool {
    !tag.is_empty()
        && tag.len() <= 100
        && tag
            .bytes()
            .all(|ch| ch.is_ascii_alphanumeric() || b".-_".contains(&ch))
}

fn verified_asset(asset: &ReleaseAsset, repo: &str, tag: &str) -> Result<Asset> {
    let expected = format!("https://github.com/{repo}/releases/download/{tag}/");
    if !asset.browser_download_url.starts_with(&expected)
        || asset.browser_download_url[expected.len()..] != asset.name
        || asset.size == 0
    {
        bail!("release asset has an invalid download address or length");
    }
    let hash = asset
        .digest
        .as_deref()
        .and_then(|digest| digest.strip_prefix("sha256:"));
    let Some(hash) =
        hash.filter(|hash| hash.len() == 64 && hash.bytes().all(|ch| ch.is_ascii_hexdigit()))
    else {
        bail!("release asset has no published SHA-256 digest");
    };
    Ok(Asset {
        url: asset.browser_download_url.clone(),
        sha256: hash.to_ascii_lowercase(),
        bytes: asset.size,
        libraries: Vec::new(),
    })
}

/// A build's name: its family, host and backend.
fn row_name(engine: &str, platform: &str, arch: &str, backend: &str) -> String {
    format!("{engine}-{platform}-{arch}-{backend}")
}

/// The name discovery gives a build of a native family, as its first
/// release asset's file name reads in the family's release layout; none
/// for another family or an asset the layout does not name.
pub fn release_name(spec: &EngineSpec) -> Option<String> {
    if !native(&spec.engine) {
        return None;
    }
    let file = spec.assets.first()?.url.rsplit('/').next()?;
    let (platform, arch, backend) = classify(&spec.engine, &spec.build, file)?;
    Some(row_name(&spec.engine, platform, arch, &backend))
}

/// Whether a family's builds are GitHub releases in a layout `classify`
/// reads.
pub fn native(engine: &str) -> bool {
    matches!(
        engine,
        "llama.cpp"
            | "stable-diffusion.cpp"
            | "whisper.cpp"
            | "sherpa-onnx"
            | "audio.cpp"
            | crate::transcribe_host::ENGINE
    )
}

/// The host and backend an asset is built for, read from its name in the
/// family's release layout; a llama.cpp asset is `llama-<tag>-bin-<host>`
/// and an audio.cpp asset `audio-<tag>-bin-<host>` whatever the tag, which
/// is what lets a fork's release read the same.
fn classify(engine: &str, tag: &str, name: &str) -> Option<(&'static str, &'static str, String)> {
    match engine {
        "llama.cpp" => {
            let tail = name
                .strip_prefix("llama-")?
                .strip_prefix(tag)?
                .strip_prefix("-bin-")?;
            if tail == "macos-arm64.tar.gz" {
                return Some(("darwin", "arm64", "metal".into()));
            }
            let (platform, tail, extension) = if let Some(tail) = tail.strip_prefix("win-") {
                ("win32", tail, ".zip")
            } else {
                ("linux", tail.strip_prefix("ubuntu-")?, ".tar.gz")
            };
            let tail = tail.strip_suffix(extension)?;
            let (backend, arch) = match tail.rsplit_once('-') {
                Some((backend, "x64")) => (backend, "x64"),
                Some((backend, "arm64")) => (backend, "arm64"),
                None if tail == "x64" => ("cpu", "x64"),
                _ => return None,
            };
            if platform == "linux" && arch != "x64" {
                return None;
            }
            if !matches!(backend, "cpu" | "vulkan")
                && !backend.strip_prefix("cuda-").is_some_and(version)
                && !backend.strip_prefix("rocm-").is_some_and(version)
            {
                return None;
            }
            Some((platform, arch, backend.into()))
        }
        "stable-diffusion.cpp" => {
            if !name.starts_with("sd-master-") {
                return None;
            }
            let (_, tail) = name.split_once("-bin-")?;
            if tail.starts_with("Darwin-") && tail.ends_with("-arm64.zip") {
                return Some(("darwin", "arm64", "metal".into()));
            }
            if let Some(tail) = tail.strip_prefix("win-") {
                let backend = tail.strip_suffix("-x64.zip")?;
                if !matches!(backend, "cpu" | "vulkan" | "cuda12")
                    && !backend.strip_prefix("rocm-").is_some_and(version)
                {
                    return None;
                }
                return Some(("win32", "x64", backend.into()));
            }
            if tail.starts_with("Linux-Ubuntu-") {
                let (_, backend) = tail.split_once("-x86_64")?;
                let backend = backend.strip_suffix(".zip")?.trim_start_matches('-');
                return match backend {
                    "" => Some(("linux", "x64", "cpu".into())),
                    "vulkan" => Some(("linux", "x64", "vulkan".into())),
                    other if other.strip_prefix("rocm-").is_some_and(version) => {
                        Some(("linux", "x64", other.into()))
                    }
                    _ => None,
                };
            }
            None
        }
        "whisper.cpp" => match name {
            "whisper-bin-x64.zip" => Some(("win32", "x64", "cpu".into())),
            "whisper-bin-win-cpu-arm64.zip" => Some(("win32", "arm64", "cpu".into())),
            "whisper-bin-ubuntu-x64.tar.gz" => Some(("linux", "x64", "cpu".into())),
            _ => None,
        },
        "audio.cpp" => {
            let tail = name
                .strip_prefix("audio-")?
                .strip_prefix(tag)?
                .strip_prefix("-bin-")?;
            let (platform, tail) = if let Some(tail) = tail.strip_prefix("windows-") {
                ("win32", tail.strip_suffix(".zip")?)
            } else if let Some(tail) = tail.strip_prefix("ubuntu-") {
                ("linux", tail.strip_suffix(".tar.gz")?)
            } else {
                (
                    "darwin",
                    tail.strip_prefix("macos-")?.strip_suffix(".tar.gz")?,
                )
            };
            let (arch, backend) = tail.split_once('-')?;
            let arch = match arch {
                "x64" => "x64",
                "arm64" => "arm64",
                _ => return None,
            };
            // A Windows or Linux x64 CPU or Vulkan build other than the
            // portable one is compiled for the processor of the machine that
            // built it, and stops with an illegal instruction on many others.
            // A CUDA build picks its processor code when it starts.
            let backend = match (platform, arch, backend.strip_suffix("-portable")) {
                ("win32" | "linux", "x64", Some(portable)) => portable,
                ("win32" | "linux", "x64", None) if !backend.starts_with("cuda") => return None,
                _ => backend,
            };
            if !matches!(backend, "cpu" | "vulkan" | "metal")
                && !backend.strip_prefix("cuda").is_some_and(version)
            {
                return None;
            }
            Some((platform, arch, backend.into()))
        }
        crate::transcribe_host::ENGINE => {
            let tail = name
                .strip_prefix("transcribe-native-")?
                .strip_suffix(".tar.gz")?;
            let (release, tail) = tail.split_once('-')?;
            if !version(release) {
                return None;
            }
            match tail {
                "windows-x86_64-cpu-vulkan" => Some(("win32", "x64", "vulkan".into())),
                "linux-x86_64-cpu-vulkan" => Some(("linux", "x64", "vulkan".into())),
                "macos-arm64-metal" => Some(("darwin", "arm64", "metal".into())),
                _ => None,
            }
        }
        "sherpa-onnx" => {
            let tail = name.strip_prefix("sherpa-onnx-v")?;
            let (release, tail) = tail.split_once('-')?;
            if !version(release) {
                return None;
            }
            // A Windows build with the C++ runtime linked in (MT) loads
            // only system libraries; an MD build needs the Visual C++
            // runtime installed, and stops on a computer whose copy is
            // missing or of the wrong architecture.
            match tail {
                "win-x64-shared-MT-Release.tar.bz2" => Some(("win32", "x64", "cpu".into())),
                "win-arm64-shared-MT-Release.tar.bz2" => Some(("win32", "arm64", "cpu".into())),
                "osx-arm64-shared.tar.bz2" => Some(("darwin", "arm64", "cpu".into())),
                "linux-x64-shared.tar.bz2" => Some(("linux", "x64", "cpu".into())),
                _ => None,
            }
        }
        _ => None,
    }
}

fn version(value: &str) -> bool {
    !value.is_empty() && value.bytes().all(|ch| ch.is_ascii_digit() || ch == b'.')
}
