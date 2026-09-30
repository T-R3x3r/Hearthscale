//! What a load needs in memory, from the fit tool beside the selected
//! llama.cpp build, and what the Server sets from it before the engine
//! loads: the batch size of a mixture-of-experts model whose experts stay
//! in system memory, the RAM the engine may keep prompt caches in, and a
//! refusal for a model this computer cannot hold. The engine still places
//! the layers itself with `--fit`, which counts the projector exactly.

use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::{Context, Result};

use crate::engines::{Device, Memory};
use crate::fail::fail;
use crate::load::LoadConfig;

/// The fit tool of the build whose `llama-server` this is.
pub fn tool(server: &Path) -> PathBuf {
    server.with_file_name(format!("llama-fit-params{}", std::env::consts::EXE_SUFFIX))
}

/// What one device would hold with every layer on it, and what it has.
struct DeviceNeed {
    /// The model, its context and its compute buffers, in MiB.
    need_mib: u64,
    compute_mib: u64,
    free_mib: u64,
    total_mib: u64,
}

/// The fit tool's estimate for one set of engine arguments.
pub struct Estimate {
    devices: Vec<DeviceNeed>,
    /// The weights that stay in system memory wherever the layers go, in
    /// MiB.
    host_weights_mib: u64,
    /// The context and compute buffers in system memory, in MiB.
    host_buffers_mib: u64,
    /// The physical batch the compute buffers were measured at.
    ubatch: u32,
}

/// Asks the build's fit tool what the model takes under these engine
/// arguments, and the build what its devices hold now.
pub async fn estimate(server: &Path, weights: &Path, args: &[String]) -> Result<Estimate> {
    let exe = tool(server);
    let mut command = tokio::process::Command::new(&exe);
    command
        .kill_on_drop(true)
        .current_dir(exe.parent().unwrap_or(Path::new(".")))
        .arg("-m")
        .arg(weights)
        .args(args)
        .args(["--fit-print", "on", "--verbose"]);
    crate::supervise::hidden(&mut command);
    let (output, devices) = tokio::join!(
        tokio::time::timeout(Duration::from_secs(30), command.output()),
        crate::engines::list_devices(server),
    );
    let output = output
        .map_err(|_| fail("engine_failed", "The memory estimate exceeded 30 seconds"))?
        .context("running the fit tool")?;
    let stderr = String::from_utf8_lossy(&output.stderr);
    if !output.status.success() {
        return Err(fail(
            "engine_failed",
            format!(
                "The memory estimate failed: {}",
                crate::diagnostics::reason(&stderr)
            ),
        ));
    }
    parse(&String::from_utf8_lossy(&output.stdout), &stderr, &devices?)
}

/// Reads the tool's `<device> <model> <context> <compute>` lines, in MiB,
/// and the physical batch its verbose log states.
fn parse(stdout: &str, stderr: &str, listed: &[Device]) -> Result<Estimate> {
    let ubatch = stderr
        .lines()
        .find_map(|line| {
            line.split("n_ubatch")
                .nth(1)?
                .trim_start()
                .strip_prefix('=')?
                .trim()
                .parse::<u32>()
                .ok()
        })
        .context("The memory estimate states no batch size")?;
    let mut devices = Vec::new();
    let mut host_weights_mib = 0;
    let mut host_buffers_mib = 0;
    for line in stdout.lines() {
        let fields: Vec<&str> = line.split_whitespace().collect();
        let [name, model, context, compute] = fields[..] else {
            continue;
        };
        let [model, context, compute] = [model, context, compute].map(|value| {
            value
                .parse::<u64>()
                .context("The memory estimate is not a number")
        });
        let (model, context, compute) = (model?, context?, compute?);
        if name == "Host" {
            host_weights_mib = model;
            host_buffers_mib = context + compute;
            continue;
        }
        let device = listed
            .iter()
            .find(|device| device.id == name)
            .with_context(|| format!("The runtime lists no device {name}"))?;
        devices.push(DeviceNeed {
            need_mib: model + context + compute,
            compute_mib: compute,
            free_mib: device.free_mib,
            total_mib: device.total_mib,
        });
    }
    Ok(Estimate {
        devices,
        host_weights_mib,
        host_buffers_mib,
        ubatch,
    })
}

/// What the plan weighs beside the estimate.
pub struct Load<'a> {
    pub name: &'a str,
    /// The weights files, in MiB.
    pub weights_mib: u64,
    /// The projector's memory, in MiB, and whether it goes to a device.
    pub projector_mib: u64,
    pub projector_on_device: bool,
    /// The memory `--fit` leaves free on each device, in MiB.
    pub fit_target_mib: u64,
    /// Whether the model is a mixture of experts.
    pub mixture: bool,
    /// Whether the load config states a batch size of its own.
    pub batch_set: bool,
    pub memory: Memory,
    /// The most RAM the settings give a model's prompt caches, in MiB.
    pub cache_ram_mib: u32,
}

/// What a load takes from the estimate.
pub struct Plan {
    /// Weights and buffers that stay in system memory, in MiB.
    pub host_mib: u64,
    /// The size the Server gives `batch-size` and `ubatch-size`.
    pub batch: Option<u32>,
    /// The RAM the engine may keep prompt caches in, in MiB.
    pub cache_ram_mib: u32,
}

/// The batch sizes a mixture-of-experts model may take, largest first.
const BATCHES: [u32; 3] = [4096, 2048, 1024];

pub fn plan(estimate: &Estimate, load: &Load) -> Result<Plan> {
    anyhow::ensure!(
        load.memory.total_mib > 0,
        "The system reports no physical memory"
    );
    let room: u64 = estimate
        .devices
        .iter()
        .map(|d| d.free_mib.saturating_sub(load.fit_target_mib))
        .sum();
    let mut need: u64 = estimate.devices.iter().map(|d| d.need_mib).sum();
    // With no device the tool counts only part of the weights it keeps in
    // system memory; there, all of them stay.
    let host_weights = if estimate.devices.is_empty() {
        estimate.host_weights_mib.max(load.weights_mib)
    } else {
        estimate.host_weights_mib
    };
    let mut host = host_weights + estimate.host_buffers_mib;
    if load.projector_on_device && !estimate.devices.is_empty() {
        need += load.projector_mib;
    } else {
        host += load.projector_mib;
    }
    let spill = need.saturating_sub(room);
    // Experts left in system memory cross to the device once per physical
    // batch while a prompt is read, so a larger batch reads a prompt
    // several times faster. Its compute buffers take at most a quarter of
    // each device, and push that much more of the experts off it.
    let ubatch = u64::from(estimate.ubatch);
    let batch = if load.mixture && !load.batch_set && spill > 0 {
        BATCHES.into_iter().find(|&batch| {
            u64::from(batch) > ubatch
                && estimate
                    .devices
                    .iter()
                    .all(|d| d.compute_mib * u64::from(batch) / ubatch <= d.total_mib / 4)
        })
    } else {
        None
    };
    let growth: u64 = batch.map_or(0, |batch| {
        estimate
            .devices
            .iter()
            .map(|d| d.compute_mib * (u64::from(batch) - ubatch) / ubatch)
            .sum()
    });
    let host_mib = host + spill + growth;
    // Past three quarters of the machine's memory, the system and the
    // person's programs would page.
    if host_mib > load.memory.total_mib * 3 / 4 {
        return Err(fail(
            "model_unavailable",
            format!(
                "{} needs about {} of system memory besides the graphics card, \
                 more than this computer can spare from its {}. Choose a smaller model.",
                load.name,
                gigabytes(host_mib),
                gigabytes(load.memory.total_mib)
            ),
        ));
    }
    // The prompt cache takes at most half of what stays available once the
    // model is in memory; the person's programs keep the other half.
    let cache_ram_mib = (load.memory.available_mib.saturating_sub(host_mib) / 2)
        .min(u64::from(load.cache_ram_mib)) as u32;
    Ok(Plan {
        host_mib,
        batch,
        cache_ram_mib,
    })
}

fn gigabytes(mib: u64) -> String {
    format!("{:.1} GB", mib as f64 / 1024.0)
}

impl Plan {
    /// The config with the batch size the plan sets.
    pub fn apply(&self, config: LoadConfig) -> LoadConfig {
        match self.batch {
            Some(batch) => LoadConfig {
                eval_batch_size: Some(batch),
                micro_batch_size: Some(batch),
                ..config
            },
            None => config,
        }
    }
}
