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
const UV: &str = "0.12.17";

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

pub async fn discover(client: &reqwest::Client) -> Result<Vec<EngineSpec>> {
    let (platform, arch) = crate::engines::host();
    if arch != "x64" || !matches!(platform, "win32" | "linux") {
        return Ok(Vec::new());
    }
    let archive = if platform == "win32" {
        "uv-x86_64-pc-windows-msvc.zip"
    } else {
        "uv-x86_64-unknown-linux-gnu.tar.gz"
    };
    let release: serde_json::Value = client
        .get(format!(
            "https://api.github.com/repos/astral-sh/uv/releases/tags/{UV}"
        ))
        .header(reqwest::header::USER_AGENT, "Hearthscale")
        .timeout(Duration::from_secs(30))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let asset = release["assets"]
        .as_array()
        .context("uv release has no assets")?
        .iter()
        .find(|asset| asset["name"].as_str() == Some(archive))
        .context("uv release has no compatible archive")?;
    let sha256 = asset["digest"]
        .as_str()
        .and_then(|s| s.strip_prefix("sha256:"))
        .context("uv release has no SHA-256 digest")?;
    let url = format!("https://github.com/astral-sh/uv/releases/download/{UV}/{archive}");
    anyhow::ensure!(
        asset["browser_download_url"].as_str() == Some(&url),
        "uv archive URL does not match its release"
    );
    let build = build(platform)?;
    Ok(vec![EngineSpec {
        name: format!("diffusers-{platform}-{arch}-cuda130"),
        engine: "diffusers".into(),
        build: build.clone(),
        upstream_tag: "0.40.0".into(),
        platform: platform.into(),
        cpu: Cpu { arch: arch.into() },
        gpu: Gpu {
            make: Some("NVIDIA".into()),
            framework: "CUDA".into(),
        },
        formats: vec!["diffusers".into()],
        roles: vec!["music".into()],
        is_default: false,
        path: format!("diffusers-{build}-{platform}-{arch}-cuda130"),
        assets: vec![Asset {
            url,
            sha256: sha256.into(),
            bytes: asset["size"].as_u64().context("uv archive has no size")?,
            libraries: Vec::new(),
        }],
    }])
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

pub fn generate(
    spec: &EngineSpec,
    mut request: serde_json::Value,
    on_spawn: impl FnOnce(u32),
    mut on_progress: impl FnMut(f64),
    mut on_phase: impl FnMut(&str),
) -> Result<Vec<u8>> {
    use std::io::{BufRead, Read};
    use std::process::Stdio;
    let folder = tempfile::Builder::new()
        .prefix("hearthscale-music-")
        .tempdir()?;
    let output = folder.path().join("output.wav");
    request["output"] = serde_json::to_value(&output)?;
    let input = folder.path().join("request.json");
    std::fs::write(&input, serde_json::to_vec(&request)?)?;
    let mut command = std::process::Command::new(crate::engines::binary(spec));
    crate::supervise::group(&mut command);
    let mut child = command
        .args(["-I", "-c", WORKER])
        .arg(input)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .context("Starting Diffusers")?;
    let pid = child.id();
    crate::supervise::adopt(&child);
    on_spawn(pid);
    let stderr = child.stderr.take().context("Diffusers stderr")?;
    let errors = std::thread::spawn(move || {
        let mut reader = stderr;
        let mut tail = Vec::new();
        let mut chunk = [0; 4096];
        while let Ok(count) = reader.read(&mut chunk) {
            if count == 0 {
                break;
            }
            crate::diagnostics::runtime("diffusers", &String::from_utf8_lossy(&chunk[..count]));
            tail.extend_from_slice(&chunk[..count]);
            if tail.len() > 65536 {
                tail.drain(..tail.len() - 65536);
            }
        }
        String::from_utf8_lossy(&tail).into_owned()
    });
    let mut worker_error = None;
    let result = (|| -> Result<std::process::ExitStatus> {
        let stdout = child.stdout.take().context("Diffusers stdout")?;
        for line in std::io::BufReader::new(stdout).lines() {
            let line = line?;
            if let Ok(value) = serde_json::from_str::<serde_json::Value>(&line) {
                if let Some(phase) = value["phase"].as_str() {
                    on_phase(phase);
                }
                if let Some(error) = value["error"].as_str() {
                    worker_error = Some(error.chars().take(4096).collect::<String>());
                }
                if let Some(progress) = value["progress"]
                    .as_f64()
                    .filter(|p| (0.0..=1.0).contains(p))
                {
                    on_progress(progress);
                }
            }
        }
        Ok(child.wait()?)
    })();
    if result.is_err() {
        crate::supervise::kill(pid);
        let _ = child.wait();
    }
    let error = errors.join().unwrap_or_default();
    crate::supervise::release(pid);
    let status = result?;
    if !status.success() {
        // A worker that died without its own error line leaves what it
        // last wrote as the only account of why.
        let last_line = error
            .lines()
            .rev()
            .map(str::trim)
            .find(|line| !line.is_empty())
            .unwrap_or_default();
        anyhow::bail!(
            "Diffusers failed: {}",
            worker_error
                .unwrap_or_else(|| format!("The music worker exited with {status}: {last_line}"))
        );
    }
    anyhow::ensure!(
        std::fs::metadata(&output)?.len() <= 64 * 1024 * 1024,
        "Generated audio exceeds 64 MB"
    );
    let wav = std::fs::read(output)?;
    anyhow::ensure!(
        wav.starts_with(b"RIFF") && wav.get(8..12) == Some(b"WAVE"),
        "Music worker returned invalid WAV audio"
    );
    Ok(wav)
}
