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

/// What one device would hold with every layer on it, in MiB.
#[derive(Clone)]
struct DeviceNeed {
    id: String,
    model_mib: u64,
    context_mib: u64,
    compute_mib: u64,
}

impl DeviceNeed {
    fn need_mib(&self) -> u64 {
        self.model_mib + self.context_mib + self.compute_mib
    }
}

/// The fit tool's estimate for one set of engine arguments.
#[derive(Clone)]
pub struct Estimate {
    devices: Vec<DeviceNeed>,
    /// The weights that stay in system memory wherever the layers go, in
    /// MiB.
    host_weights_mib: u64,
    /// The context and the compute buffers in system memory, in MiB.
    host_context_mib: u64,
    host_compute_mib: u64,
    /// The context length the estimate holds, for every slot together.
    pub context_tokens: u32,
    /// The part of the context that grows with its length, in MiB: the
    /// attention cache of the layers that see the whole context.
    kv_mib: u64,
    /// The part each sequence keeps for itself, for every sequence, in MiB:
    /// the recurrent state and the sliding-window cache. A context
    /// checkpoint saves one sequence's part.
    pub state_mib: u64,
    /// Whether the model is a mixture of experts.
    mixture: bool,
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

/// The loader's words for what a build decides: an architecture, a tensor
/// type, a file version or a tokenizer it does not know. Another build may
/// read such a file. A file the loader cannot open, or finds cut short or
/// missing a part, reads no better in another build.
const UNKNOWN_TO_THE_BUILD: [&str; 4] = [
    "unknown model architecture",
    "invalid ggml type",
    "only supports up to version",
    "unknown pre-tokenizer type",
];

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
        if UNKNOWN_TO_THE_BUILD
            .iter()
            .any(|words| stderr.contains(words))
        {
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
/// and from its verbose log the physical batch, the context length and the
/// sizes of the attention cache and of the per-sequence state.
fn parse(stdout: &str, stderr: &str, listed: Vec<Device>) -> Result<Estimate> {
    let stated = |key: &str| {
        stderr.lines().find_map(|line| {
            line.split(key)
                .nth(1)?
                .trim_start()
                .strip_prefix('=')?
                .trim()
                .parse::<u32>()
                .ok()
        })
    };
    let ubatch = stated("n_ubatch").context("The memory estimate states no batch size")?;
    let context_tokens = stated("n_ctx ").context("The memory estimate states no context")?;
    let mixture = stated("n_expert ").is_some_and(|experts| experts > 0);
    // A model with a sliding window states two attention caches, each after
    // the line that creates it; the window's cache is per sequence.
    let size = |line: &str| -> Option<u64> {
        let (_, rest) = line.split_once(" size = ")?;
        let mib: f64 = rest.split_whitespace().next()?.parse().ok()?;
        Some(mib.ceil() as u64)
    };
    let (mut kv_mib, mut state_mib, mut window) = (0, 0, false);
    for line in stderr.lines() {
        if line.contains("SWA KV cache") {
            window = !line.contains("non-SWA");
        } else if line.contains("llama_kv_cache: size = ") {
            let mib = size(line).context("The memory estimate's cache size is not a number")?;
            if window {
                state_mib += mib;
            } else {
                kv_mib += mib;
            }
        } else if line.contains("llama_memory_recurrent: size = ") {
            state_mib += size(line).context("The memory estimate's state size is not a number")?;
        }
    }
    let mut devices = Vec::new();
    let (mut host_weights_mib, mut host_context_mib, mut host_compute_mib) = (0, 0, 0);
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
            (host_weights_mib, host_context_mib, host_compute_mib) = (model, context, compute);
            continue;
        }
        anyhow::ensure!(
            listed.iter().any(|device| device.id == name),
            "The runtime lists no device {name}"
        );
        devices.push(DeviceNeed {
            id: name.to_owned(),
            model_mib: model,
            context_mib: context,
            compute_mib: compute,
        });
    }
    Ok(Estimate {
        devices,
        host_weights_mib,
        host_context_mib,
        host_compute_mib,
        context_tokens,
        kv_mib,
        state_mib,
        mixture,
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
    /// The LoRA adapters' files, in MiB, which the estimate does not count.
    pub adapters_mib: u64,
    /// Whether the load config states a batch size of its own.
    pub batch_set: bool,
    /// Whether the load takes its place beside the models loaded, as an
    /// embedding or ranking model's does.
    pub beside: bool,
}

impl Estimate {
    /// The compute buffers the runtime takes on a device it uses, however
    /// few of the layers it holds there, in MiB.
    pub fn compute_mib(&self, device: &str) -> u64 {
        self.devices
            .iter()
            .find(|need| need.id == device)
            .map_or(0, |need| need.compute_mib)
    }

    /// The estimate at another context length: the attention cache grows
    /// and shrinks with it, on each device in the share of the context it
    /// holds there, and the per-sequence state stays.
    pub fn at_context(&self, tokens: u32) -> Estimate {
        let context: u64 =
            self.host_context_mib + self.devices.iter().map(|d| d.context_mib).sum::<u64>();
        let scale = |mib: u64| {
            if context == 0 || self.context_tokens == 0 {
                return mib;
            }
            let kv = mib * self.kv_mib.min(context) / context;
            mib - kv + kv * u64::from(tokens) / u64::from(self.context_tokens)
        };
        Estimate {
            devices: self
                .devices
                .iter()
                .map(|d| DeviceNeed {
                    context_mib: scale(d.context_mib),
                    ..d.clone()
                })
                .collect(),
            host_context_mib: scale(self.host_context_mib),
            context_tokens: tokens,
            kv_mib: self.kv_mib * u64::from(tokens) / u64::from(self.context_tokens.max(1)),
            ..self.clone()
        }
    }

    /// The longest context, from `least` up to `most` tokens, whose every
    /// layer, and the projector, fits each device within `room`; `least`
    /// where none does.
    pub fn longest_on_devices(
        &self,
        load: &Load,
        room: &BTreeMap<String, u64>,
        least: u32,
        most: u32,
    ) -> u32 {
        let fits = |tokens: u32| {
            self.at_context(tokens)
                .need(load)
                .devices
                .iter()
                .all(|(id, mib)| *mib <= room.get(id).copied().unwrap_or(0))
        };
        let (mut low, mut high) = (least, most.max(least));
        if fits(high) {
            return high;
        }
        while high - low > 256 {
            let middle = low + (high - low) / 2;
            if fits(middle) {
                low = middle;
            } else {
                high = middle;
            }
        }
        low
    }

    /// What the load needs: every layer on the devices the estimate names,
    /// the projector and the LoRA adapters on the first of them, and in
    /// system memory what stays there wherever the layers go.
    pub fn need(&self, load: &Load) -> Need {
        let mut devices: BTreeMap<String, u64> = self
            .devices
            .iter()
            .map(|d| (d.id.clone(), d.need_mib()))
            .collect();
        // With no device the tool counts only part of the weights it keeps
        // in system memory; there, all of them stay.
        let mut host_mib = if self.devices.is_empty() {
            self.host_weights_mib.max(load.weights_mib)
        } else {
            self.host_weights_mib
        } + self.host_context_mib
            + self.host_compute_mib;
        match self.devices.first() {
            Some(first) if load.projector_on_device => {
                *devices
                    .get_mut(&first.id)
                    .expect("the first device is listed") += load.projector_mib;
            }
            _ => host_mib += load.projector_mib,
        }
        match self.devices.first() {
            Some(first) => {
                *devices
                    .get_mut(&first.id)
                    .expect("the first device is listed") += load.adapters_mib;
            }
            None => host_mib += load.adapters_mib,
        }
        Need {
            devices,
            host_mib,
            growth_mib: 0,
            weights_mib: load.weights_mib + load.adapters_mib,
            commit_mib: None,
            beside: load.beside,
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
/// which the memory `--fit` leaves free is stated against. `room_mib` is
/// the system memory the broker leaves free beside the load; `cache` says
/// whether the model keeps a prompt cache at all.
pub fn plan(
    estimate: &Estimate,
    load: &Load,
    budget: &BTreeMap<String, u64>,
    listed: &[Device],
    room_mib: u64,
    cache: bool,
    cache_ram_limit_mib: Option<u32>,
) -> Plan {
    let need = estimate.need(load);
    let given = |id: &str| budget.get(id).copied().unwrap_or(0);
    let spill = need.spill_mib(budget);
    // Experts left in system memory cross to the device once per physical
    // batch while a prompt is read, so a larger batch reads a prompt
    // several times faster. Its compute buffers take at most a quarter of
    // the budget on each device, and push that much more of the experts
    // off it.
    let ubatch = u64::from(estimate.ubatch);
    let batch = if estimate.mixture && !load.batch_set && spill > 0 {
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
    // The prompt cache takes at most half of what stays free beside the
    // load; the person's programs keep the other half.
    let half = room_mib.saturating_sub(growth) / 2;
    let cache_ram_mib = if cache {
        cache_ram_limit_mib.map_or(half, |limit| half.min(u64::from(limit)))
    } else {
        0
    };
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
