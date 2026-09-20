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
    pub input: crate::render::ImageInput,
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
    let input = &args.input;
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
    if let Some(scale) = input.cfg_scale {
        command.arg("--cfg-scale").arg(scale.to_string());
    }
    if let Some(sampler) = &input.sampler {
        command.arg("--sampling-method").arg(sampler);
    }
    if let Some(scheduler) = &input.scheduler {
        command.arg("--scheduler").arg(scheduler);
    }
    for (enabled, option) in [
        (input.offload_to_cpu, "--offload-to-cpu"),
        (input.vae_tiling, "--vae-tiling"),
    ] {
        if enabled {
            command.arg(option);
        }
    }
    let placements: Vec<&str> = [(input.clip_on_cpu, "te=cpu"), (input.vae_on_cpu, "vae=cpu")]
        .into_iter()
        .filter_map(|(on, assignment)| on.then_some(assignment))
        .collect();
    if !placements.is_empty() {
        command.arg("--backend").arg(placements.join(","));
    }
    let mut child = command
        .current_dir(args.exe.parent().unwrap_or(Path::new(".")))
        .args([
            weight_arg,
            args.weights.to_str().unwrap_or(""),
            "-p",
            &args.prompt,
            "-n",
            &input.negative,
            "-o",
            out.to_str().unwrap_or(""),
            "-W",
            &input.width.to_string(),
            "-H",
            &input.height.to_string(),
            "--steps",
            &input.steps.to_string(),
            "-s",
            &input.seed.to_string(),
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
    // carriage returns while a bar is redrawn. Loading draws bars of its
    // own in MB/s whose totals can equal the step count; only the bar in
    // iterations counting the sampling steps is progress.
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
                if let Some(fraction) = progress_of(&line, input.steps) {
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
    if !rest.contains("it/s") && !rest.contains("s/it") {
        return None;
    }
    let (done, total) = rest.split_once('/')?;
    let done: u32 = done.trim().parse().ok()?;
    let total: u32 = total.split_whitespace().next()?.parse().ok()?;
    (total == steps).then_some(done as f64 / total as f64)
}
