//! The llama.cpp engine: the selected `llama-server` spawned as one child
//! process per resident model on a loopback-only ephemeral port.

use std::net::TcpListener;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::time::Duration;

use anyhow::{bail, Context, Result};

use crate::manifest::ManifestModel;
use crate::paths;

pub struct EngineProcess {
    pub port: u16,
    child: Child,
}

impl EngineProcess {
    /// Spawn llama-server for one model and wait until its /health answers.
    pub async fn spawn(
        exe: &Path,
        model: &ManifestModel,
        client: &reqwest::Client,
    ) -> Result<EngineProcess> {
        let port = free_port()?;
        let gguf = paths::models_dir().join(&model.file);
        let child = Command::new(exe)
            .current_dir(exe.parent().unwrap_or(Path::new(".")))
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
