//! What a load needs in memory, from the fit tool beside the selected
//! llama.cpp build, and what the Server sets from it once the broker has
//! given the load its budget: the memory `--fit` leaves free on each
//! device, so the engine places its layers inside the budget; the batch
//! size of a mixture-of-experts model whose experts stay in system memory;
//! and the RAM the engine may keep prompt caches in.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::{Context, Result};

use crate::engines::Device;
use crate::fail::fail;
use crate::load::LoadConfig;
use crate::memory::Need;

/// The fit tool of the build whose `llama-server` this is.
pub fn tool(server: &Path) -> PathBuf {
    server.with_file_name(format!("llama-fit-params{}", std::env::consts::EXE_SUFFIX))
}

/// What one device would hold with every layer on it.
struct DeviceNeed {
    id: String,
    /// The model, its context and its compute buffers, in MiB.
    need_mib: u64,
    compute_mib: u64,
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
    /// The build's devices as it sees them at the estimate, its own free
    /// figure included.
    pub listed: Vec<Device>,
}

/// A model file the build's fit tool could not read at all: a tensor type,
/// a file format or an architecture that build does not know. The words
/// are the tool's own.
#[derive(Debug)]
pub struct Unreadable(pub String);

impl std::fmt::Display for Unreadable {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for Unreadable {}

/// Asks the build's fit tool what the model takes under these engine
/// arguments, and the build what its devices hold now. A file the build
/// cannot read fails as [`Unreadable`].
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
        let reason = crate::diagnostics::reason(&stderr);
        if stderr.contains("error loading model") {
            // The tool's error lines, which name what the build does not
            // know before the loader gives up.
            let errors: Vec<&str> = stderr
                .lines()
                .map(str::trim)
                .filter(|line| line.contains(" E "))
                .collect();
            return Err(anyhow::Error::new(Unreadable(errors.join(" "))));
        }
        return Err(fail(
            "engine_failed",
            format!("The memory estimate failed: {reason}"),
        ));
    }
    parse(&String::from_utf8_lossy(&output.stdout), &stderr, devices?)
}

/// Reads the tool's `<device> <model> <context> <compute>` lines, in MiB,
/// and the physical batch its verbose log states.
fn parse(stdout: &str, stderr: &str, listed: Vec<Device>) -> Result<Estimate> {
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
        anyhow::ensure!(
            listed.iter().any(|device| device.id == name),
            "The runtime lists no device {name}"
        );
        devices.push(DeviceNeed {
            id: name.to_owned(),
            need_mib: model + context + compute,
            compute_mib: compute,
        });
    }
    Ok(Estimate {
        devices,
        host_weights_mib,
        host_buffers_mib,
        ubatch,
        listed,
    })
}

/// What the plan weighs beside the estimate.
pub struct Load {
    /// The weights files, in MiB.
    pub weights_mib: u64,
    /// The projector's memory, in MiB, and whether it goes to a device.
    pub projector_mib: u64,
    pub projector_on_device: bool,
    /// Whether the model is a mixture of experts.
    pub mixture: bool,
    /// Whether the load config states a batch size of its own.
    pub batch_set: bool,
}

impl Estimate {
    /// What the load needs: every layer on the devices the estimate names,
    /// the projector on the first of them, and in system memory what stays
    /// there wherever the layers go.
    pub fn need(&self, load: &Load) -> Need {
        let mut devices: BTreeMap<String, u64> = self
            .devices
            .iter()
            .map(|d| (d.id.clone(), d.need_mib))
            .collect();
        // With no device the tool counts only part of the weights it keeps
        // in system memory; there, all of them stay.
        let mut host_mib = if self.devices.is_empty() {
            self.host_weights_mib.max(load.weights_mib)
        } else {
            self.host_weights_mib
        } + self.host_buffers_mib;
        match self.devices.first() {
            Some(first) if load.projector_on_device => {
                *devices
                    .get_mut(&first.id)
                    .expect("the first device is listed") += load.projector_mib;
            }
            _ => host_mib += load.projector_mib,
        }
        Need {
            devices,
            host_mib,
            weights_mib: load.weights_mib,
            floor: BTreeMap::new(),
        }
    }
}

/// What a load takes from the estimate and its budget.
pub struct Plan {
    /// Weights and buffers that stay in system memory, in MiB.
    pub host_mib: u64,
    /// The size the Server gives `batch-size` and `ubatch-size`.
    pub batch: Option<u32>,
    /// The RAM the engine may keep prompt caches in, in MiB.
    pub cache_ram_mib: u32,
    /// What `--fit` leaves free on each device the build lists, in its
    /// order, in the build's own view of free memory.
    pub fit_target: Vec<u64>,
}

/// The batch sizes a mixture-of-experts model may take, largest first.
const BATCHES: [u32; 3] = [4096, 2048, 1024];

/// `listed` is the build's devices as it sees them just before the load,
/// which the memory `--fit` leaves free is stated against.
pub fn plan(
    estimate: &Estimate,
    load: &Load,
    budget: &BTreeMap<String, u64>,
    listed: &[Device],
    system_available_mib: u64,
    cache_ram_limit_mib: Option<u32>,
) -> Plan {
    let need = estimate.need(load);
    let given = |id: &str| budget.get(id).copied().unwrap_or(0);
    let spill: u64 = need
        .devices
        .iter()
        .map(|(id, mib)| mib.saturating_sub(given(id)))
        .sum();
    // Experts left in system memory cross to the device once per physical
    // batch while a prompt is read, so a larger batch reads a prompt
    // several times faster. Its compute buffers take at most a quarter of
    // the budget on each device, and push that much more of the experts
    // off it.
    let ubatch = u64::from(estimate.ubatch);
    let batch = if load.mixture && !load.batch_set && spill > 0 {
        BATCHES.into_iter().find(|&batch| {
            u64::from(batch) > ubatch
                && estimate
                    .devices
                    .iter()
                    .all(|d| d.compute_mib * u64::from(batch) / ubatch <= given(&d.id) / 4)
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
    let host_mib = need.host_mib + spill + growth;
    // The prompt cache takes at most half of what stays available once the
    // model is in memory; the person's programs keep the other half.
    let half = system_available_mib.saturating_sub(host_mib) / 2;
    let cache_ram_mib = cache_ram_limit_mib.map_or(half, |limit| half.min(u64::from(limit)));
    let fit_target = listed
        .iter()
        .filter(|device| !device.id.starts_with("CPU"))
        .map(|device| device.free_mib.saturating_sub(given(&device.id)))
        .collect();
    Plan {
        host_mib,
        batch,
        cache_ram_mib: cache_ram_mib.min(i32::MAX as u64) as u32,
        fit_target,
    }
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
