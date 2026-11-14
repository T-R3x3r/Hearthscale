//! The managed Python runtime: a pinned uv installs a private interpreter
//! and the hash-locked Diffusers environment beside it, and the bundled
//! worker script runs each music job in it as a child process.

use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::{Context, Result};
use sha2::{Digest, Sha256};

use crate::engines::{Asset, Cpu, EngineSpec, Gpu};

pub const WORKER: &str = include_str!("../runtimes/diffusers.py");
const PYTHON: &str = "3.12.12";
const UV: &str = "0.13.7";
/// The repository the pinned uv is released from.
pub const REPO: &str = "astral-sh/uv";

fn requirements(platform: &str) -> Result<&'static str> {
    match platform {
        "win32" => Ok(include_str!("../runtimes/diffusers-windows-cuda.txt")),
        "linux" => Ok(include_str!("../runtimes/diffusers-linux-cuda.txt")),
        _ => anyhow::bail!("Diffusers CUDA supports Windows and Linux x64"),
    }
}

fn build(platform: &str) -> Result<String> {
    let digest = hex::encode(Sha256::digest(requirements(platform)?.as_bytes()));
    Ok(format!("0.40.0-{}", &digest[..8]))
}

pub fn validate(spec: &EngineSpec) -> Result<()> {
    anyhow::ensure!(
        spec.cpu.arch == "x64" && spec.gpu.framework == "CUDA",
        "Unsupported Python runtime backend"
    );
    anyhow::ensure!(
        spec.build == build(&spec.platform)?,
        "This Diffusers dependency lock is not supported by this Server build"
    );
    Ok(())
}

/// The pinned uv's archive for each host the runtime runs on, with the
/// SHA-256 and the length its release publishes.
const ARCHIVES: [(&str, &str, &str, u64); 2] = [
    (
        "win32",
        "uv-x86_64-pc-windows-msvc.zip",
        "0cdc5b38fe5a8168ed6a25814f5ba43c21d313dd3187314fccb37b7cec46e021",
        15_236_317,
    ),
    (
        "linux",
        "uv-x86_64-unknown-linux-gnu.tar.gz",
        "c5221ff41b7892bfc223543883600125f6a47fe845093e0f5bdff4f359196d83",
        16_671_812,
    ),
];

/// The runtime's build for each host it runs on, as this Server ships it.
pub fn rows() -> Vec<EngineSpec> {
    ARCHIVES
        .iter()
        .map(|&(platform, archive, sha256, bytes)| {
            let build = build(platform).expect("each host with an archive has a lock");
            EngineSpec {
                name: format!("diffusers-{platform}-x64-cuda130"),
                engine: "diffusers".into(),
                shape: crate::engines::Shape::Job,
                build: build.clone(),
                repo: REPO.into(),
                platform: platform.into(),
                cpu: Cpu { arch: "x64".into() },
                gpu: Gpu {
                    make: Some("NVIDIA".into()),
                    framework: "CUDA".into(),
                },
                formats: vec!["diffusers".into()],
                roles: vec!["music".into()],
                is_default: false,
                upgrade: false,
                path: format!("diffusers-{build}-{platform}-x64-cuda130"),
                assets: vec![Asset {
                    url: format!("https://github.com/{REPO}/releases/download/{UV}/{archive}"),
                    sha256: sha256.into(),
                    bytes,
                    libraries: Vec::new(),
                }],
            }
        })
        .collect()
}

pub fn python(root: &Path) -> PathBuf {
    root.join("env").join(if cfg!(windows) {
        "Scripts/python.exe"
    } else {
        "bin/python"
    })
}

pub async fn install(spec: &EngineSpec, staging: &Path) -> Result<()> {
    validate(spec)?;
    std::fs::write(
        staging.join("requirements.txt"),
        requirements(&spec.platform)?,
    )?;
    let uv = staging.join(format!("uv{}", std::env::consts::EXE_SUFFIX));
    let mut venv = uv_command(&uv);
    venv.args([
        "venv",
        "--python",
        PYTHON,
        "--managed-python",
        "--relocatable",
    ])
    .arg(staging.join("env"));
    execute(venv, "Preparing Python").await?;
    let mut sync = uv_command(&uv);
    sync.args([
        "pip",
        "sync",
        "--require-hashes",
        "--only-binary",
        ":all:",
        "--index",
        "https://download.pytorch.org/whl/cu130",
        "--index-strategy",
        "unsafe-best-match",
        "--python",
    ])
    .arg(python(staging))
    .arg(staging.join("requirements.txt"));
    execute(sync, "Installing Diffusers and CUDA dependencies").await?;
    Ok(())
}

fn uv_command(uv: &Path) -> tokio::process::Command {
    let mut command = tokio::process::Command::new(uv);
    command
        .args(["--no-config", "--no-progress"])
        .env(
            "UV_PYTHON_INSTALL_DIR",
            crate::paths::data_dir().join("python"),
        )
        .env(
            "UV_CACHE_DIR",
            crate::paths::data_dir().join("python-cache"),
        )
        .env_remove("PYTHONPATH")
        .env_remove("PYTHONHOME")
        .env_remove("VIRTUAL_ENV")
        .kill_on_drop(true);
    crate::supervise::hidden(&mut command);
    command
}

async fn execute(mut command: tokio::process::Command, operation: &str) -> Result<()> {
    let output = tokio::time::timeout(Duration::from_secs(3600), command.output())
        .await
        .with_context(|| format!("{operation} exceeded one hour"))??;
    anyhow::ensure!(
        output.status.success(),
        "{operation}: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    Ok(())
}

/// Runs the worker once for one request: the request as a file, the
/// audio as a file, progress and phase as JSON lines on stdout, its
/// memory held to `ceiling`. Blocks on the child; call it from a
/// blocking task.
pub fn generate(
    spec: &EngineSpec,
    mut request: serde_json::Value,
    ceiling: crate::job::Ceiling,
    cancelled: impl Fn() -> bool,
    mut on_progress: impl FnMut(f64) + Send,
    mut on_phase: impl FnMut(&str) + Send,
) -> Result<(Vec<u8>, crate::memory::probe::Peak)> {
    let folder = tempfile::Builder::new()
        .prefix("hearthscale-music-")
        .tempdir()?;
    let output = folder.path().join("output.wav");
    request["output"] = serde_json::to_value(&output)?;
    let input = folder.path().join("request.json");
    std::fs::write(&input, serde_json::to_vec(&request)?)?;
    let mut command = std::process::Command::new(crate::engines::binary(spec));
    command.args(["-I", "-c", WORKER]).arg(input);
    // The worker names its own failure on a JSON line before it exits,
    // which is a better account than the exit code.
    let mut worker_error = None::<String>;
    let finished = crate::job::run("diffusers", command, None, ceiling, cancelled, |line| {
        if let Ok(value) = serde_json::from_str::<serde_json::Value>(line) {
            if let Some(phase) = value["phase"].as_str() {
                on_phase(phase);
            }
            if let Some(error) = value["error"].as_str() {
                worker_error = Some(error.chars().take(4096).collect());
            }
            if let Some(progress) = value["progress"]
                .as_f64()
                .filter(|p| (0.0..=1.0).contains(p))
            {
                on_progress(progress);
            }
        }
    });
    let finished = match finished {
        Ok(finished) => finished,
        Err(error) => {
            return Err(match worker_error {
                Some(reason) if !error.is::<crate::job::Outgrew>() => {
                    crate::fail::fail("engine_failed", format!("Diffusers failed: {reason}"))
                }
                _ => error,
            })
        }
    };
    anyhow::ensure!(
        std::fs::metadata(&output)?.len() <= 64 * 1024 * 1024,
        "Generated audio exceeds 64 MB"
    );
    let wav = std::fs::read(output)?;
    anyhow::ensure!(
        wav.starts_with(b"RIFF") && wav.get(8..12) == Some(b"WAVE"),
        "Music worker returned invalid WAV audio"
    );
    Ok((wav, finished.peak))
}
