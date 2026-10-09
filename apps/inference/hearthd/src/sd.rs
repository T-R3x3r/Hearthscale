//! The stable-diffusion.cpp family on the job shape: the selected `sd-cli`
//! run once per render — the model loads, renders, exits — with its
//! sampling progress read off its own output as it runs.

use std::path::{Path, PathBuf};

use anyhow::{Context, Result};

use crate::memory::probe::Peak;

pub struct RenderArgs {
    pub exe: PathBuf,
    pub weights: PathBuf,
    pub files: Vec<(String, PathBuf)>,
    pub prompt: String,
    pub input: crate::render::ImageInput,
    /// The graphics memory the memory broker gave the render, in MiB.
    pub budget_mib: Option<u64>,
    /// The most system memory the render's process may hold, in MiB.
    pub ceiling_mib: u64,
}

/// Renders one image and answers PNG bytes with the most memory the
/// engine held. `on_progress` receives the sampling fraction as the engine
/// prints it. Blocks on the child; call it from a blocking task.
pub fn generate(
    args: RenderArgs,
    cancelled: impl Fn() -> bool,
    mut on_progress: impl FnMut(f64) + Send,
) -> Result<(Vec<u8>, Peak)> {
    let out = std::env::temp_dir().join(format!(
        "hearthscale-render-{}.png",
        hex::encode(rand::random::<[u8; 6]>())
    ));
    let input = &args.input;
    let mut command = std::process::Command::new(&args.exe);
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
    // With no placement of the person's own, the engine places each part
    // inside the budget itself; its automatic placement overrides the
    // person's, so it runs only without one.
    if let Some(budget) = args
        .budget_mib
        .filter(|_| placements.is_empty() && !input.offload_to_cpu)
    {
        command
            .arg("--auto-fit")
            .arg("--max-vram")
            .arg(format!("{:.2}", budget as f64 / 1024.0));
    }
    command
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
        ]);
    // Progress lines look like `|=====>    | 6/20 - 4.9it/s`, separated by
    // carriage returns while a bar is redrawn. Loading draws bars of its
    // own in MB/s whose totals can equal the step count; only the bar in
    // iterations counting the sampling steps is progress.
    let steps = input.steps;
    let finished = crate::job::run(
        "stable-diffusion.cpp",
        command,
        None,
        args.ceiling_mib,
        cancelled,
        move |line| {
            if let Some(fraction) = progress_of(line, steps) {
                on_progress(fraction);
            }
        },
    );
    let png = finished.and_then(|output| {
        let png = std::fs::read(&out).context("reading the rendered image")?;
        Ok((png, output.peak))
    });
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
