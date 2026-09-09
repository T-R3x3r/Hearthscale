//! The stable-diffusion.cpp engine: the selected `sd-cli` run once per
//! render. No resident process — the model loads, renders, exits. Its
//! sampling progress is read off its own output as it runs.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Stdio;

use anyhow::{bail, Context, Result};

pub struct RenderArgs {
    pub exe: PathBuf,
    pub weights: PathBuf,
    pub prompt: String,
    pub negative: String,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub seed: i64,
}

/// Renders one image and answers PNG bytes. `on_spawn` receives the
/// child's pid so a cancel can end it; `on_progress` receives the sampling
/// fraction as the engine prints it. Blocks on the child; call it from a
/// blocking task.
pub fn generate(
    args: RenderArgs,
    on_spawn: impl FnOnce(u32),
    mut on_progress: impl FnMut(f64),
) -> Result<Vec<u8>> {
    let out = std::env::temp_dir().join(format!(
        "hearthscale-render-{}.png",
        hex::encode(rand::random::<[u8; 6]>())
    ));
    let mut command = std::process::Command::new(&args.exe);
    crate::supervise::group(&mut command);
    let mut child = command
        .current_dir(args.exe.parent().unwrap_or(Path::new(".")))
        .args([
            "-m",
            args.weights.to_str().unwrap_or(""),
            "-p",
            &args.prompt,
            "-n",
            &args.negative,
            "-o",
            out.to_str().unwrap_or(""),
            "-W",
            &args.width.to_string(),
            "-H",
            &args.height.to_string(),
            "--steps",
            &args.steps.to_string(),
            "-s",
            &args.seed.to_string(),
            "--type",
            "f16",
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .context("spawning sd-cli")?;
    crate::supervise::adopt(&child);
    let pid = child.id();
    on_spawn(pid);

    // Progress lines look like `|=====>    | 6/20 - 4.9it/s`, separated by
    // carriage returns while a bar is redrawn. Loading and decoding draw
    // bars of their own; only the bar counting the sampling steps is
    // progress.
    let mut stdout = child.stdout.take().context("sd-cli stdout")?;
    let mut buffer = Vec::new();
    let mut chunk = [0u8; 4096];
    loop {
        let n = stdout.read(&mut chunk)?;
        if n == 0 {
            break;
        }
        buffer.extend_from_slice(&chunk[..n]);
        while let Some(cut) = buffer.iter().position(|b| *b == b'\r' || *b == b'\n') {
            let line = String::from_utf8_lossy(&buffer[..cut]).to_string();
            buffer.drain(..=cut);
            if let Some(fraction) = progress_of(&line, args.steps) {
                on_progress(fraction);
            }
        }
    }
    let status = child.wait()?;
    crate::supervise::release(pid);
    if !status.success() {
        let _ = std::fs::remove_file(&out);
        bail!("sd-cli exited with {status}");
    }
    let png = std::fs::read(&out).context("reading the rendered image")?;
    let _ = std::fs::remove_file(&out);
    Ok(png)
}

fn progress_of(line: &str, steps: u32) -> Option<f64> {
    let rest = line.rsplit('|').next()?.trim();
    let (done, total) = rest.split_once('/')?;
    let done: u32 = done.trim().parse().ok()?;
    let total: u32 = total.split_whitespace().next()?.parse().ok()?;
    (total == steps).then_some(done as f64 / total as f64)
}
