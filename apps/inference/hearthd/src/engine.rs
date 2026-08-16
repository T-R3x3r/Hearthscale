//! The llama.cpp engine: a pinned release binary, downloaded and verified
//! once, then spawned as one `llama-server` child process per resident
//! model on a loopback-only ephemeral port.

use std::net::TcpListener;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::time::Duration;

use anyhow::{bail, Context, Result};

use crate::manifest::ManifestModel;
use crate::paths;
use crate::probe::{Backend, Probe};

const LLAMA_TAG: &str = "b10453";

struct Asset {
    url: &'static str,
    sha256: &'static str,
}

const CUDA_ASSETS: &[Asset] = &[
    Asset {
        url: "https://github.com/ggml-org/llama.cpp/releases/download/b10453/llama-b10453-bin-win-cuda-12.4-x64.zip",
        sha256: "84b863f70a8b4c2873e93385d0b208f24776ecd1b946a2cb6d5cda863d143c3d",
    },
    Asset {
        url: "https://github.com/ggml-org/llama.cpp/releases/download/b10453/cudart-llama-bin-win-cuda-12.4-x64.zip",
        sha256: "8c79a9b226de4b3cacfd1f83d24f962d0773be79f1e7b75c6af4ded7e32ae1d6",
    },
];

const VULKAN_ASSETS: &[Asset] = &[Asset {
    url: "https://github.com/ggml-org/llama.cpp/releases/download/b10453/llama-b10453-bin-win-vulkan-x64.zip",
    sha256: "123001c3e3918f29420f622431b06dfc5e09ef4d6aff366860d3fd5b9f3418d8",
}];

fn engine_dir(backend: Backend) -> PathBuf {
    let name = match backend {
        Backend::Cuda => format!("llama-{LLAMA_TAG}-cuda"),
        Backend::Vulkan => format!("llama-{LLAMA_TAG}-vulkan"),
    };
    paths::engines_dir().join(name)
}

fn server_exe(backend: Backend) -> PathBuf {
    engine_dir(backend).join("llama-server.exe")
}

/// Download and unzip the engine build for this backend if it is not
/// already installed. Zip entries land flat in the engine dir.
pub async fn ensure_installed(client: &reqwest::Client, backend: Backend) -> Result<()> {
    if server_exe(backend).exists() {
        return Ok(());
    }
    let assets = match backend {
        Backend::Cuda => CUDA_ASSETS,
        Backend::Vulkan => VULKAN_ASSETS,
    };
    let dir = engine_dir(backend);
    std::fs::create_dir_all(&dir)?;
    for asset in assets {
        let name = asset.url.rsplit('/').next().unwrap();
        let zip_path = dir.join(name);
        tracing::info!("downloading engine {name}");
        crate::download::fetch(client, asset.url, &zip_path, asset.sha256, |_| {}).await?;
        let dir = dir.clone();
        let zip_path2 = zip_path.clone();
        tokio::task::spawn_blocking(move || unzip_flat(&zip_path2, &dir)).await??;
        std::fs::remove_file(&zip_path)?;
    }
    if !server_exe(backend).exists() {
        bail!("engine install produced no llama-server.exe");
    }
    Ok(())
}

/// Extract every file in the archive into `dir`, dropping directory
/// structure — engine release zips are flat binaries plus DLLs.
pub fn unzip_flat(zip_path: &std::path::Path, dir: &std::path::Path) -> Result<()> {
    let mut archive = zip::ZipArchive::new(std::fs::File::open(zip_path)?)?;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        let Some(name) = entry.enclosed_name().and_then(|p| p.file_name().map(|f| f.to_owned()))
        else {
            continue;
        };
        if entry.is_dir() {
            continue;
        }
        let mut out = std::fs::File::create(dir.join(name))?;
        std::io::copy(&mut entry, &mut out)?;
    }
    Ok(())
}

pub struct EngineProcess {
    pub port: u16,
    child: Child,
}

impl EngineProcess {
    /// Spawn llama-server for one model and wait until its /health answers.
    pub async fn spawn(
        probe: Probe,
        model: &ManifestModel,
        client: &reqwest::Client,
    ) -> Result<EngineProcess> {
        let port = free_port()?;
        let gguf = paths::models_dir().join(&model.file);
        let child = Command::new(server_exe(probe.backend))
            .args([
                "-m",
                gguf.to_str().unwrap(),
                "-a",
                &model.id,
                "--host",
                "127.0.0.1",
                "--port",
                &port.to_string(),
                "-c",
                &model.context_length.to_string(),
                "-ngl",
                "999",
                "--jinja",
            ])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .context("spawning llama-server")?;

        let mut proc = EngineProcess { port, child };
        let health = format!("http://127.0.0.1:{port}/health");
        for _ in 0..600 {
            if let Some(status) = proc.child.try_wait()? {
                bail!("llama-server exited during startup: {status}");
            }
            if let Ok(resp) = client.get(&health).send().await {
                if resp.status().is_success() {
                    return Ok(proc);
                }
            }
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
        proc.kill();
        bail!("llama-server did not become healthy within 120s");
    }

    pub fn kill(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Drop for EngineProcess {
    fn drop(&mut self) {
        self.kill();
    }
}

/// Bind port 0, read the assigned port, release it. The tiny window before
/// llama-server rebinds it is accepted.
fn free_port() -> Result<u16> {
    Ok(TcpListener::bind("127.0.0.1:0")?.local_addr()?.port())
}
