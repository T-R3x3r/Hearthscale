//! The stable-diffusion.cpp engine: a pinned release binary run once per
//! image request. No resident process — the model loads, renders, exits.
//! CUDA only; image generation on other backends waits for a real need.

use std::path::PathBuf;
use std::process::Command;

use anyhow::{bail, Context, Result};

use crate::manifest::ManifestModel;
use crate::paths;
use crate::probe::{Backend, Probe};

const SD_TAG: &str = "master-820-de298c2";

struct Asset {
    url: &'static str,
    sha256: &'static str,
}

const CUDA_ASSETS: &[Asset] = &[
    Asset {
        url: "https://github.com/leejet/stable-diffusion.cpp/releases/download/master-820-de298c2/sd-master-de298c2-bin-win-cuda12-x64.zip",
        sha256: "b76a8e8515f8c558a8cac38fadbfd9c2ea49b720c79277e392222beae2f7ea68",
    },
    Asset {
        url: "https://github.com/leejet/stable-diffusion.cpp/releases/download/master-820-de298c2/cudart-sd-bin-win-cu12-x64.zip",
        sha256: "fe20366827d357c00797eebb58244dddab7fd9a348d70090c3871004c320f38d",
    },
];

fn engine_dir() -> PathBuf {
    paths::engines_dir().join(format!("sd-{SD_TAG}-cuda"))
}

/// The release zip's executable name has drifted between builds; take
/// whatever sd*.exe the archive delivered.
fn sd_exe() -> Result<PathBuf> {
    for entry in std::fs::read_dir(engine_dir())?.flatten() {
        let name = entry.file_name().to_string_lossy().to_lowercase();
        if name.starts_with("sd") && name.ends_with(".exe") {
            return Ok(entry.path());
        }
    }
    bail!("no sd executable in {}", engine_dir().display());
}

pub async fn ensure_installed(client: &reqwest::Client, backend: Backend) -> Result<()> {
    if !matches!(backend, Backend::Cuda) {
        tracing::warn!("image generation is CUDA-only for now; skipping sd engine");
        return Ok(());
    }
    if sd_exe().is_ok() {
        return Ok(());
    }
    let dir = engine_dir();
    std::fs::create_dir_all(&dir)?;
    for asset in CUDA_ASSETS {
        let name = asset.url.rsplit('/').next().unwrap();
        let zip_path = dir.join(name);
        tracing::info!("downloading engine {name}");
        crate::download::fetch(client, asset.url, &zip_path, asset.sha256, |_| {}).await?;
        let dir = dir.clone();
        let zip_path2 = zip_path.clone();
        tokio::task::spawn_blocking(move || crate::engine::unzip_flat(&zip_path2, &dir)).await??;
        std::fs::remove_file(&zip_path)?;
    }
    sd_exe().map(|_| ())
}

/// Render one image and return PNG bytes. Blocks a worker thread for the
/// whole run (model load + sampling); the caller serializes requests.
pub async fn generate(
    _probe: Probe,
    model: &ManifestModel,
    prompt: &str,
    width: u32,
    height: u32,
) -> Result<Vec<u8>> {
    let exe = sd_exe().context("sd engine is not installed (CUDA only)")?;
    let weights = paths::models_dir().join(&model.file);
    let out = std::env::temp_dir().join(format!("hearthscale-{}.png", std::process::id()));

    let exe2 = exe.clone();
    let prompt = prompt.to_string();
    let out2 = out.clone();
    let status = tokio::task::spawn_blocking(move || {
        Command::new(exe2)
            .args([
                "-m",
                weights.to_str().unwrap(),
                "-p",
                &prompt,
                "-o",
                out2.to_str().unwrap(),
                "-W",
                &width.to_string(),
                "-H",
                &height.to_string(),
                "--steps",
                "20",
                "--type",
                "f16",
            ])
            .status()
    })
    .await??;

    if !status.success() {
        bail!("sd exited with {status}");
    }
    let png = std::fs::read(&out).context("reading rendered image")?;
    let _ = std::fs::remove_file(&out);
    Ok(png)
}
