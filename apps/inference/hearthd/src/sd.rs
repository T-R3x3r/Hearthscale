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
    pub files: Vec<(String, PathBuf)>,
    pub prompt: String,
    pub negative: String,
    pub width: u32,
    pub height: u32,
    pub steps: u32,
    pub seed: i64,
    pub cfg_scale: Option<f64>,
    pub sampler: Option<String>,
    pub scheduler: Option<String>,
    pub offload_to_cpu: bool,
    pub clip_on_cpu: bool,
    pub vae_on_cpu: bool,
    pub vae_tiling: bool,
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
    let weight_arg = if args.files.iter().any(|(part, _)| part == "diffusion_model") {
        "--diffusion-model"
    } else {
        "-m"
    };
    for (part, path) in &args.files {
        let option = match part.as_str() {
            "clip_l" => "--clip_l",
            "clip_g" => "--clip_g",
            "t5xxl" => "--t5xxl",
            "vae" => "--vae",
            "llm" => "--llm",
            _ => continue,
        };
        command.arg(option).arg(path);
    }
    if let Some(scale) = args.cfg_scale {
        command.arg("--cfg-scale").arg(scale.to_string());
    }
    if let Some(sampler) = &args.sampler {
        command.arg("--sampling-method").arg(sampler);
    }
    if let Some(scheduler) = &args.scheduler {
        command.arg("--scheduler").arg(scheduler);
    }
    for (enabled, option) in [
        (args.offload_to_cpu, "--offload-to-cpu"),
        (args.clip_on_cpu, "--clip-on-cpu"),
        (args.vae_on_cpu, "--vae-on-cpu"),
        (args.vae_tiling, "--vae-tiling"),
    ] {
        if enabled {
            command.arg(option);
        }
    }
    let mut child = command
        .current_dir(args.exe.parent().unwrap_or(Path::new(".")))
        .args([
            weight_arg,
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
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .context("spawning sd-cli")?;
    crate::supervise::adopt(&child);
    let pid = child.id();
    on_spawn(pid);
    let stderr = child.stderr.take();
    let errors = std::thread::spawn(move || {
        let mut tail = Vec::new();
        if let Some(mut stream) = stderr {
            let mut buffer = [0u8; 4096];
            while let Ok(n) = stream.read(&mut buffer) {
                if n == 0 {
                    break;
                }
                crate::diagnostics::runtime(
                    "stable-diffusion.cpp",
                    &String::from_utf8_lossy(&buffer[..n]),
                );
                tail.extend_from_slice(&buffer[..n]);
                if tail.len() > 65536 {
                    tail.drain(..tail.len() - 65536);
                }
            }
        }
        String::from_utf8_lossy(&tail).into_owned()
    });

    // Progress lines look like `|=====>    | 6/20 - 4.9it/s`, separated by
    // carriage returns while a bar is redrawn. Loading and decoding draw
    // bars of their own; only the bar counting the sampling steps is
    // progress.
    let mut output_tail = Vec::new();
    let status = (|| -> Result<std::process::ExitStatus> {
        let mut stdout = child.stdout.take().context("sd-cli stdout")?;
        let mut buffer = Vec::new();
        let mut chunk = [0u8; 4096];
        loop {
            let n = stdout.read(&mut chunk)?;
            if n == 0 {
                break;
            }
            output_tail.extend_from_slice(&chunk[..n]);
            if output_tail.len() > 65536 {
                output_tail.drain(..output_tail.len() - 65536);
            }
            buffer.extend_from_slice(&chunk[..n]);
            while let Some(cut) = buffer.iter().position(|b| *b == b'\r' || *b == b'\n') {
                let line = String::from_utf8_lossy(&buffer[..cut]).to_string();
                buffer.drain(..=cut);
                crate::diagnostics::runtime("stable-diffusion.cpp", &line);
                if let Some(fraction) = progress_of(&line, args.steps) {
                    on_progress(fraction);
                }
            }
        }
        Ok(child.wait()?)
    })();
    if status.is_err() {
        crate::supervise::kill(pid);
        let _ = child.wait();
    }
    let stderr = errors.join().unwrap_or_default();
    crate::supervise::release(pid);
    let status = match status {
        Ok(status) => status,
        Err(error) => {
            let _ = std::fs::remove_file(&out);
            return Err(error.context("reading sd-cli output"));
        }
    };
    if !status.success() {
        let _ = std::fs::remove_file(&out);
        bail!(
            "sd-cli exited with {status}: {}\n{}",
            String::from_utf8_lossy(&output_tail).trim(),
            stderr.trim()
        );
    }
    let png = std::fs::read(&out).context("reading the rendered image");
    let _ = std::fs::remove_file(&out);
    png
}

fn progress_of(line: &str, steps: u32) -> Option<f64> {
    let rest = line.rsplit('|').next()?.trim();
    let (done, total) = rest.split_once('/')?;
    let done: u32 = done.trim().parse().ok()?;
    let total: u32 = total.split_whitespace().next()?.parse().ok()?;
    (total == steps).then_some(done as f64 / total as f64)
}
