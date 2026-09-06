//! The stable-diffusion.cpp engine: the selected `sd-cli` run once per
//! image request. No resident process — the model loads, renders, exits.

use std::path::Path;
use std::process::Command;

use anyhow::{bail, Context, Result};

use crate::manifest::ManifestModel;
use crate::paths;

/// Render one image and return PNG bytes. Blocks a worker thread for the
/// whole run (model load + sampling); the caller serializes requests.
pub async fn generate(
    exe: &Path,
    model: &ManifestModel,
    prompt: &str,
    width: u32,
    height: u32,
) -> Result<Vec<u8>> {
    let weights = paths::models_dir().join(&model.file);
    let out = std::env::temp_dir().join(format!("hearthscale-{}.png", std::process::id()));

    let exe = exe.to_path_buf();
    let prompt = prompt.to_string();
    let out2 = out.clone();
    let status = tokio::task::spawn_blocking(move || {
        Command::new(&exe)
            .current_dir(exe.parent().unwrap_or(Path::new(".")))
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
        bail!("sd-cli exited with {status}");
    }
    let png = std::fs::read(&out).context("reading rendered image")?;
    let _ = std::fs::remove_file(&out);
    Ok(png)
}
