//! One memory budget for the whole computer. Each loaded model claims a
//! part of every graphics device and of system memory; the probe reads
//! what the system has free; and a new load gets one decision: load as it
//! is, unload idle models first, take less of the graphics card, wait for
//! busy models, or refuse. The runtime still places the layers itself,
//! inside the budget the decision gives it.

pub mod media;
pub mod plan;
pub mod probe;

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use crate::settings::Settings;
use probe::Snapshot;

/// What a loaded model holds, in MiB.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Claim {
    /// Graphics memory, by device id.
    pub devices: BTreeMap<String, u64>,
    /// System memory the process holds once loaded: its buffers, the
    /// weights left in system memory and the runtime's own memory.
    pub host_mib: u64,
    /// System memory the process may still fill as it serves: its prompt
    /// cache and the saved states of its slots.
    pub growth_mib: u64,
    /// The system reported what the process held once the model loaded;
    /// before, the sizes are the plan.
    pub measured: bool,
}

/// The memory settings as the broker applies them, in MiB.
#[derive(Clone, Copy)]
pub struct Limits {
    /// Graphics memory kept free for other programs on a device of its own.
    pub reserve_mib: u64,
    /// The most graphics memory models may take on one device.
    pub device_limit_mib: Option<u64>,
    /// System memory kept free for the system and other programs.
    pub system_reserve_mib: u64,
    /// What the system can still commit that is kept for other programs.
    pub commit_reserve_mib: u64,
    /// The most system memory models may take.
    pub system_limit_mib: Option<u64>,
    /// The most models loaded at once.
    pub max_loaded: Option<usize>,
    /// What other programs hold refuses no load and stops no job.
    pub all_memory: bool,
}

/// The graphics memory the Server keeps free for other programs where the
/// person set none: desktops and browsers take graphics memory as they go,
/// and Windows' driver answers a full device by moving memory to the much
/// slower system memory.
const GRAPHICS_RESERVE_MIB: u64 = 512;

/// The system memory the Server keeps free for other programs, beside what
/// they hold now, which is not free in any case.
const SYSTEM_RESERVE_MIB: u64 = 1024;

/// What the system can still commit that the Server keeps for other
/// programs, in MiB. A program that cannot commit fails its allocation
/// rather than slowing the computer, and Windows grows a page file it
/// manages on demand beyond what the Server counts on.
const COMMIT_RESERVE_MIB: u64 = 1024;

/// The same limits without the ones the person set on graphics and system
/// memory, to tell whether those are what holds a load or a job back.
pub fn unlimited(limits: &Limits) -> Limits {
    Limits {
        device_limit_mib: None,
        system_limit_mib: None,
        ..*limits
    }
}

pub fn limits(settings: &Settings) -> Limits {
    let all = settings.all_memory;
    let unless_all = |mib: u64| if all { 0 } else { mib };
    Limits {
        reserve_mib: unless_all(settings.reserve_mib.map_or(GRAPHICS_RESERVE_MIB, u64::from)),
        device_limit_mib: settings.device_limit_mib.filter(|_| !all).map(u64::from),
        system_reserve_mib: unless_all(SYSTEM_RESERVE_MIB),
        commit_reserve_mib: unless_all(COMMIT_RESERVE_MIB),
        system_limit_mib: settings.system_limit_mib.filter(|_| !all).map(u64::from),
        max_loaded: settings.max_loaded.map(|n| n as usize),
        all_memory: all,
    }
}

/// A loaded model or a running media job, as the broker weighs it.
#[derive(Clone)]
pub struct Holder {
    pub id: String,
    pub name: String,
    pub claim: Claim,
    /// A request streams through it.
    pub busy: bool,
    /// The person keeps it loaded.
    pub pinned: bool,
    /// An embedding or ranking model, which gives way to the others once
    /// idle.
    pub beside: bool,
    pub idle_seconds: u64,
    pub resident_seconds: u64,
    /// The weights a reload reads from disk, in MiB.
    pub weights_mib: u64,
    /// What loading it again costs: the seconds its last load took, else
    /// its weights over the read speed this computer's loads have shown,
    /// else, before any load was measured, its weights in MiB.
    pub reload_cost: f64,
    /// System memory its process holds now, as the system reports it; none
    /// where the system names no process for it.
    pub held_mib: Option<u64>,
    /// What a media job's or a starting engine's process may still commit
    /// beyond what it commits now, in MiB; none takes what it may still
    /// fill of system memory.
    pub uncommitted_mib: Option<u64>,
}

impl Holder {
    /// System memory the holder holds now: what the system reports, else
    /// its claim less what it may still fill.
    fn held(&self) -> u64 {
        self.held_mib.unwrap_or(self.claim.host_mib)
    }

    /// System memory the holder may still take beyond what it holds now.
    fn unfilled(&self) -> u64 {
        match self.held_mib {
            Some(held) => (self.claim.host_mib + self.claim.growth_mib).saturating_sub(held),
            None => self.claim.growth_mib,
        }
    }

    /// What the holder may still commit beyond what it commits now.
    fn uncommitted(&self) -> u64 {
        self.uncommitted_mib.unwrap_or_else(|| self.unfilled())
    }

    /// What the holder frees on `device` as it lets go.
    fn frees_on(&self, device: &str) -> u64 {
        self.claim.devices.get(device).copied().unwrap_or(0)
    }

    /// What the holder frees of system memory as it lets go: what it holds
    /// there, and its memory on unified devices.
    fn frees_system(&self, snapshot: &Snapshot) -> u64 {
        self.held() + unified(snapshot, &self.claim.devices)
    }

    /// What the holder frees of what Windows can still commit as it lets
    /// go: what it holds in system memory and on graphics devices of their
    /// own.
    fn frees_commit(&self, snapshot: &Snapshot) -> u64 {
        self.held() + on_devices(snapshot, &self.claim.devices)
    }
}

/// Memory on unified devices, which the system counts as its own.
fn unified(snapshot: &Snapshot, devices: &BTreeMap<String, u64>) -> u64 {
    devices
        .iter()
        .filter(|(device, _)| snapshot.device(device).is_some_and(|d| d.unified))
        .map(|(_, mib)| mib)
        .sum()
}

/// Memory on graphics devices of their own, which Windows also charges to
/// the commit.
fn on_devices(snapshot: &Snapshot, devices: &BTreeMap<String, u64>) -> u64 {
    devices
        .iter()
        .filter(|(device, _)| !snapshot.device(device).is_some_and(|d| d.unified))
        .map(|(_, mib)| mib)
        .sum()
}

/// What a load needs: on each device, all the runtime would put there
/// given room; in system memory, what stays there wherever the layers go,
/// and what the runtime may still fill as it serves.
#[derive(Clone, Debug)]
pub struct Need {
    pub devices: BTreeMap<String, u64>,
    pub host_mib: u64,
    pub growth_mib: u64,
    /// The weights a load reads from disk, in MiB, which weighs it against
    /// the models it could push out.
    pub weights_mib: u64,
    /// What the process commits, its graphics memory included, where
    /// earlier jobs measured it: a runtime may commit far more than it
    /// touches. None counts what it holds in system memory and on the
    /// graphics devices.
    pub commit_mib: Option<u64>,
    /// The load takes its place beside the models loaded: it waits for none
    /// of them, takes what the graphics devices have left, and unloads only
    /// idle models not in use, where the count of models or system memory
    /// leaves it no other room.
    pub beside: bool,
}

impl Need {
    /// What the devices leave to system memory under a budget: what each
    /// is planned with beyond what it gives.
    pub fn spill_mib(&self, budget: &BTreeMap<String, u64>) -> u64 {
        self.devices
            .iter()
            .map(|(device, mib)| mib.saturating_sub(budget.get(device).copied().unwrap_or(0)))
            .sum()
    }
}

#[derive(Debug, PartialEq)]
pub enum Decision {
    /// Load with at most this much on each device; what does not fit goes
    /// to system memory. The models named in `evict` unload first.
    Load {
        budget: BTreeMap<String, u64>,
        evict: Vec<String>,
        /// Why the budget is smaller than the model would take on an
        /// empty computer, where it is.
        shrunk: Option<&'static str>,
        /// System memory still free beside the load once it holds all it
        /// may take, in MiB: within the models' share, what the system has
        /// free, and on Windows what it can still commit.
        room_mib: u64,
    },
    /// Busy models and jobs hold what the load needs, and it fits once
    /// they finish; it waits for them.
    Wait {
        reason: String,
    },
    /// Other programs hold the memory the load needs.
    Crowded(Crowded),
    Refuse {
        reason: String,
    },
}

/// A load other programs crowd out, as it stands once every model and job
/// of the Server's that can let go has.
#[derive(Debug, PartialEq)]
pub struct Crowded {
    /// What the load needs of the pool that stops it.
    pub need_mib: u64,
    /// What that pool has for it.
    pub free_mib: u64,
    /// What the Server keeps of that pool for other programs.
    pub kept_mib: u64,
    /// The pool is what Windows can still commit, RAM and page file
    /// together, which counts graphics memory as well; else it is the
    /// system memory free.
    pub commit: bool,
    /// What the load would take of the devices as they stand.
    pub graphics_mib: u64,
    /// What it would take of system memory beside what it may still fill.
    pub system_mib: u64,
}

impl Crowded {
    /// The words of the refusal: what the load needs, for what `what`
    /// names where it names something, which limit stops it, what is free
    /// under that limit, and what the person does about it.
    pub fn words(&self, name: &str, what: &str) -> String {
        let what = if what.is_empty() {
            String::new()
        } else {
            format!(" {what}")
        };
        let short = amount(self.need_mib.saturating_sub(self.free_mib));
        let free = if self.free_mib == 0 {
            "nothing".to_owned()
        } else {
            amount(self.free_mib)
        };
        let kept = amount(self.kept_mib);
        if self.commit {
            let parts = if self.graphics_mib > 0 {
                format!(
                    "{}: {} of graphics memory and {} of system memory",
                    amount(self.graphics_mib + self.system_mib),
                    amount(self.graphics_mib),
                    amount(self.system_mib)
                )
            } else {
                format!("{} of system memory", amount(self.system_mib))
            };
            format!(
                "{name} takes {parts}{what}, and Windows must commit about {} for it, its \
                 graphics memory included. Windows' commit limit, RAM and page file together, \
                 leaves {free} for it now, beside the {kept} kept for other \
                 programs. Close other programs to free {short}, give Windows a larger page \
                 file by freeing space on its disk or setting a larger size, or choose a \
                 smaller model.",
                amount(self.need_mib)
            )
        } else {
            format!(
                "{name} needs about {} of system memory{what}, and the device has {free} \
                 free for it now, beside the {kept} kept free for other programs. \
                 Close other programs to free {short}, or choose a smaller model.",
                amount(self.need_mib)
            )
        }
    }
}

/// The context a request needs, as the words of a refusal name it.
pub fn context_words(tokens: u32) -> String {
    format!(
        "for the {} tokens of context the request needs",
        grouped(tokens.into())
    )
}

/// A model loaded less recently than this is unloaded before a model loaded
/// within it, so two models that do not fit together do not take turns.
const SETTLE_SECONDS: u64 = 60;

/// A model used within this long is likely to be used again at once, as a
/// chat model is between the steps of one turn: a smaller load puts its
/// layers in system memory rather than unload it.
pub(crate) const RECENT_SECONDS: u64 = 120;

/// A shrunk load keeps at least this share of the graphics memory it would
/// have on an empty computer, else it waits for the memory to come free.
const SHRINK_FLOOR: (u64, u64) = (1, 2);

/// A model in use: one that answers a request, or answered one within
/// `RECENT_SECONDS`.
fn in_use(holder: &Holder) -> bool {
    holder.busy || holder.idle_seconds < RECENT_SECONDS
}

/// Why the models that stay loaded stay, as the words of a refusal name
/// it.
fn staying<'a>(stay: impl Iterator<Item = &'a Holder>) -> &'static str {
    let (kept, used) = stay.fold((false, false), |(kept, used), holder| {
        (kept || holder.pinned, used || !holder.pinned)
    });
    match (kept, used) {
        (true, false) => "kept loaded",
        (false, true) => "in use",
        _ => "in use or kept loaded",
    }
}

pub fn decide(
    snapshot: &Snapshot,
    limits: &Limits,
    holders: &[Holder],
    need: &Need,
    name: &str,
) -> Decision {
    let pools = Pools {
        snapshot,
        limits,
        holders,
    };
    let best = pools.best(need);
    let floor = pools.system_need(need, &best);
    if floor > pools.system_cap() {
        return Decision::Refuse {
            reason: beyond_cap(name, floor, need, snapshot, limits),
        };
    }
    // Every load leaves the models the person keeps loaded, and a load
    // beside the others also leaves every model in use and waits for none.
    let stays = |h: &Holder| h.pinned || (need.beside && in_use(h));
    let evictable: Vec<&Holder> = holders.iter().filter(|h| !h.busy && !stays(h)).collect();
    // A count the person set comes first: the least recently used idle
    // models make room for the new one.
    let mut required: BTreeSet<&str> = BTreeSet::new();
    if let Some(max) = limits.max_loaded {
        let over = (holders.len() + 1).saturating_sub(max);
        let mut by_use = evictable.clone();
        by_use.sort_by_key(|h| std::cmp::Reverse(h.idle_seconds));
        if by_use.len() < over {
            return wait_or_refuse(
                holders.iter().filter(|h| h.busy && !stays(h)),
                &format!(
                    "Models loaded at once allows no more models beside the ones {}. \
                     Let one of them unload, then try again.",
                    staying(holders.iter().filter(|h| stays(h)))
                ),
            );
        }
        required.extend(by_use.iter().take(over).map(|h| h.id.as_str()));
    }
    if pools.fits(need, &best, &required) {
        return pools.load(need, best, required, None);
    }
    let short = pools.short(need, &best);
    // A load beside the others takes what the graphics devices have left
    // rather than unload a model for them.
    if need.beside {
        let left = pools.within_devices(need, &best, &required);
        if pools.fits(need, &left, &required) {
            let held = holders
                .iter()
                .any(|h| !required.contains(h.id.as_str()) && pools.frees(h, &short));
            let cause = if held {
                "other models hold the rest"
            } else {
                "other programs use the rest"
            };
            return pools.load(need, left, required, Some(cause));
        }
    }
    // Idle models unload in the order that frees the most for the least
    // reload, those loaded a moment ago last.
    let protected =
        |h: &Holder| h.weights_mib > need.weights_mib && h.idle_seconds < RECENT_SECONDS;
    let mut order: Vec<&Holder> = evictable
        .iter()
        .copied()
        .filter(|h| !required.contains(h.id.as_str()) && pools.frees(h, &short))
        .collect();
    order.sort_by(|a, b| {
        let settled = |h: &Holder| h.resident_seconds >= SETTLE_SECONDS;
        settled(b)
            .cmp(&settled(a))
            .then_with(|| pools.score(b, &short).total_cmp(&pools.score(a, &short)))
    });
    let (open, kept_back): (Vec<&Holder>, Vec<&Holder>) =
        order.iter().copied().partition(|h| !protected(h));
    if let Some(chosen) = pools.enough(need, &best, &required, &open) {
        return pools.load(need, best, chosen, None);
    }
    // Busy, kept, or larger and just used, models hold the rest: the load
    // takes what is left of the graphics card once every other idle model
    // that frees some has gone.
    let mut chosen = required.clone();
    chosen.extend(open.iter().map(|h| h.id.as_str()));
    let smaller = pools.within_devices(need, &best, &chosen);
    let kept: u64 = smaller.values().sum();
    let full: u64 = best.values().sum();
    // A busy model or job the load must leave in place is never waited
    // for: the load takes what is left beside it.
    let busy: Vec<&Holder> = holders
        .iter()
        .filter(|h| h.busy && !stays(h) && pools.frees(h, &short))
        .collect();
    let enough = kept * SHRINK_FLOOR.1 >= full * SHRINK_FLOOR.0 || busy.is_empty();
    if enough && pools.fits(need, &smaller, &chosen) {
        let held = holders
            .iter()
            .any(|h| (h.busy || stays(h) || protected(h)) && pools.frees(h, &short));
        let cause = if held {
            "other models in use hold the rest"
        } else {
            "other programs use the rest"
        };
        return pools.load(need, smaller, chosen, Some(cause));
    }
    // System memory cannot take what the graphics card leaves, or too
    // little of the card is left: the larger idle models go too.
    let all: Vec<&Holder> = open.iter().chain(kept_back.iter()).copied().collect();
    if let Some(chosen) = pools.enough(need, &best, &required, &all) {
        return pools.load(need, best, chosen, None);
    }
    // The card cannot take the whole load even once every idle model has
    // gone: the load takes what is left of it then.
    let mut idle_gone = required.clone();
    idle_gone.extend(all.iter().map(|h| h.id.as_str()));
    let smaller = pools.within_devices(need, &best, &idle_gone);
    let kept: u64 = smaller.values().sum();
    let held = holders
        .iter()
        .any(|h| (h.busy || stays(h)) && pools.frees(h, &short));
    let cause = if held {
        "other models in use hold the rest"
    } else {
        "other programs use the rest"
    };
    if kept * SHRINK_FLOOR.1 >= full * SHRINK_FLOOR.0 || busy.is_empty() {
        if let Some(chosen) = pools.enough(need, &smaller, &required, &all) {
            return pools.load(need, smaller, chosen, Some(cause));
        }
    }
    // Busy models and jobs hold the rest: the load waits for them where it
    // fits once they finish and every idle model has gone.
    let mut gone = idle_gone.clone();
    gone.extend(busy.iter().map(|h| h.id.as_str()));
    let budget = pools.within_devices(need, &best, &gone);
    if !busy.is_empty() && pools.fits(need, &budget, &gone) {
        let names: Vec<&str> = busy.iter().map(|h| h.name.as_str()).collect();
        return Decision::Wait {
            reason: format!("Waiting for {} to finish", names.join(" and ")),
        };
    }
    // With all memory given to models the system decides: past what it can
    // hold, the runtime's allocation fails.
    if limits.all_memory {
        let shrunk = (kept < full).then_some(cause);
        return pools.load(need, smaller, idle_gone, shrunk);
    }
    let staying_holders: Vec<&Holder> = holders
        .iter()
        .filter(|h| stays(h) && pools.frees(h, &short))
        .collect();
    if !staying_holders.is_empty() {
        return Decision::Refuse {
            reason: format!(
                "Models {} hold the memory it needs. Let one of them unload, then try again.",
                staying(staying_holders.into_iter())
            ),
        };
    }
    // What still blocks once every model and job that can let go has: the
    // memory other programs hold, or the share the person gives models. Of
    // system memory and the commit, the one it lacks more of is named.
    let system = pools.system_need(need, &budget);
    let free = pools.system_free(&gone);
    let graphics = on_devices(snapshot, &budget);
    let held = system - need.growth_mib;
    let mut crowded =
        (system > free && system <= pools.system_available(&gone)).then_some(Crowded {
            need_mib: system,
            free_mib: free,
            kept_mib: limits.system_reserve_mib,
            commit: false,
            graphics_mib: graphics,
            system_mib: held,
        });
    if let Some(commit) = pools.commit_free(&gone) {
        let total = pools.commit_need(need, &budget);
        let lacks = crowded.as_ref().map_or(0, |crowded| {
            crowded.need_mib.saturating_sub(crowded.free_mib)
        });
        if total > commit && total - commit > lacks {
            crowded = Some(Crowded {
                need_mib: total,
                free_mib: commit,
                kept_mib: limits.commit_reserve_mib,
                commit: true,
                graphics_mib: graphics,
                system_mib: held,
            });
        }
    }
    if let Some(crowded) = crowded {
        return Decision::Crowded(crowded);
    }
    if system > pools.system_cap() {
        return Decision::Refuse {
            reason: beyond_cap(name, system, need, snapshot, limits),
        };
    }
    // Models and jobs that stay hold what the load lacks. The limits the
    // person set refuse it where the broker would take it without them.
    let limited = (limits.device_limit_mib.is_some() || limits.system_limit_mib.is_some())
        && !matches!(
            decide(snapshot, &unlimited(limits), holders, need, name),
            Decision::Refuse { .. }
        );
    Decision::Refuse {
        reason: if limited {
            format!(
                "{name} needs more memory than other models and jobs leave free, within the limits \
                 in Model defaults. Raise the limits, or choose a smaller model."
            )
        } else {
            format!(
                "{name} needs more memory than other models and jobs leave free in the memory this \
                 device gives models now. Choose a smaller model."
            )
        },
    }
}

/// The words of a load that needs more system memory than models may take
/// at all: past the limit the person set in Model defaults where that limit
/// is the bound and the computer gives more, else past what this computer
/// gives models. A load with a part on a graphics card needs it besides
/// that part.
fn beyond_cap(
    name: &str,
    need_mib: u64,
    need: &Need,
    snapshot: &Snapshot,
    limits: &Limits,
) -> String {
    let total = snapshot.system.total_mib;
    let given = total.saturating_sub(limits.system_reserve_mib);
    let besides = if need.devices.values().any(|mib| *mib > 0) {
        " besides the graphics card"
    } else {
        ""
    };
    let needs = format!(
        "{name} needs about {} of system memory{besides}",
        amount(need_mib)
    );
    match limits
        .system_limit_mib
        .filter(|limit| *limit < given && need_mib <= given)
    {
        Some(limit) => format!(
            "{needs}, more than the {} limit in Model defaults allows. Raise the limit, or \
             choose a smaller model.",
            amount(limit)
        ),
        None => format!(
            "{needs}, more than this device can give models from its {}. Choose a smaller \
             model.",
            amount(total)
        ),
    }
}

/// Why this computer cannot hold a model of `model_mib` by the rule of
/// `roomy`, in words that name the model and what the person does about it:
/// the memory limits set in Model defaults, where the model fits without
/// them, else the computer's own memory. None where it fits.
pub fn cramped_words(
    snapshot: &Snapshot,
    limits: &Limits,
    model_mib: u64,
    name: &str,
) -> Option<String> {
    if roomy(snapshot, limits, model_mib) {
        return None;
    }
    let need = amount(model_mib);
    Some(if roomy(snapshot, &unlimited(limits), model_mib) {
        format!(
            "{name} needs about {need}, more than the memory limits in the Server's Model defaults leave for models. Raise those limits to use it."
        )
    } else {
        format!(
            "{name} needs about {need}, more than this device can give it while half of the memory stays free for other programs. Choose it by name to use it anyway, or choose a smaller model."
        )
    })
}

/// Whether this computer holds a model of `model_mib` and still leaves half
/// of its system memory to the person's programs, the system and the
/// platform: what the graphics devices may give models, by their total
/// memory less what other programs keep there, takes the model first, and
/// the rest takes at most half of the system's total memory, within the
/// person's own limit. Free memory plays no part, so the answer is the same
/// at every start of one computer.
fn roomy(snapshot: &Snapshot, limits: &Limits, model_mib: u64) -> bool {
    let pools = Pools {
        snapshot,
        limits,
        holders: &[],
    };
    let devices: u64 = snapshot
        .devices
        .iter()
        .filter(|device| !device.unified)
        .map(|device| pools.device_cap(&device.id))
        .sum();
    let half = snapshot.system.total_mib / 2;
    let share = limits
        .system_limit_mib
        .map_or(half, |limit| half.min(limit));
    model_mib.saturating_sub(devices) <= share
}

/// Whether this computer holds what a load takes once loaded, by the rule
/// of `roomy`.
pub fn holds_load(snapshot: &Snapshot, limits: &Limits, need: &Need) -> bool {
    roomy(
        snapshot,
        limits,
        need.devices.values().sum::<u64>() + need.host_mib,
    )
}

/// What a load takes with nothing else loaded, in MiB: on the graphics
/// devices what each may give models, and in system memory what stays
/// there and what the devices leave to it, beside what it may still fill.
pub fn alone(snapshot: &Snapshot, limits: &Limits, need: &Need) -> (u64, u64) {
    let pools = Pools {
        snapshot,
        limits,
        holders: &[],
    };
    let best = pools.best(need);
    (
        on_devices(snapshot, &best),
        pools.system_need(need, &best) - need.growth_mib,
    )
}

/// What a new load could take now without unloading anything, in MiB.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Headroom {
    /// By device id.
    pub devices: BTreeMap<String, u64>,
    /// System memory: within the models' share, what the system has free
    /// less what loaded models may still fill, and on Windows what it can
    /// still commit.
    pub system_mib: u64,
}

/// What each graphics device gives models with nothing else on it, in MiB:
/// its memory less what is kept free for other programs, within the
/// person's limit.
pub fn capacity(snapshot: &Snapshot, limits: &Limits) -> BTreeMap<String, u64> {
    let pools = Pools {
        snapshot,
        limits,
        holders: &[],
    };
    snapshot
        .devices
        .iter()
        .map(|device| (device.id.clone(), pools.device_cap(&device.id)))
        .collect()
}

pub fn headroom(snapshot: &Snapshot, limits: &Limits, holders: &[Holder]) -> Headroom {
    let pools = Pools {
        snapshot,
        limits,
        holders,
    };
    let none = BTreeSet::new();
    Headroom {
        devices: snapshot
            .devices
            .iter()
            .map(|device| (device.id.clone(), pools.device_available(&device.id, &none)))
            .collect(),
        system_mib: pools.room(&none),
    }
}

/// The memory as it stands once the holders `gone` picks have let go, and
/// the holders that stay: what those held is free again on each device, in
/// system memory and in what the system can still commit, as `decide`
/// counts a holder it unloads.
pub fn without(
    snapshot: &Snapshot,
    holders: &[Holder],
    gone: impl Fn(&Holder) -> bool,
) -> (Snapshot, Vec<Holder>) {
    let (left, staying): (Vec<&Holder>, Vec<&Holder>) =
        holders.iter().partition(|holder| gone(holder));
    let mut after = snapshot.clone();
    for device in &mut after.devices {
        device.free_mib += left
            .iter()
            .map(|holder| holder.frees_on(&device.id))
            .sum::<u64>();
    }
    after.system.available_mib += left
        .iter()
        .map(|holder| holder.frees_system(snapshot))
        .sum::<u64>();
    if let Some(commit) = after.system.commit_mib.as_mut() {
        *commit += left
            .iter()
            .map(|holder| holder.frees_commit(snapshot))
            .sum::<u64>();
    }
    (after, staying.into_iter().cloned().collect())
}

/// The ceiling a media job runs under: its plan's part of system memory
/// and of the commit, under a budget on the graphics devices; the share of
/// system memory models may take that the other models and jobs leave;
/// and, of RAM and of the commit, what the Server keeps free and what the
/// other models and jobs may still take beyond what they hold.
pub fn job_ceiling(
    snapshot: &Snapshot,
    limits: &Limits,
    holders: &[Holder],
    need: &Need,
    budget: &BTreeMap<String, u64>,
) -> crate::job::Ceiling {
    let pools = Pools {
        snapshot,
        limits,
        holders,
    };
    let none = BTreeSet::new();
    let (_, unfilled) = pools.split(&none, Holder::unfilled);
    let (_, uncommitted) = pools.split(&none, Holder::uncommitted);
    let (share_mib, floor_mib, commit_floor_mib) = if limits.all_memory {
        (u64::MAX, 0, 0)
    } else {
        (
            pools.system_available(&none),
            limits.system_reserve_mib + unfilled,
            limits.commit_reserve_mib + uncommitted,
        )
    };
    crate::job::Ceiling {
        resident_mib: pools.system_need(need, budget) - need.growth_mib,
        commit_mib: pools.commit_need(need, budget),
        share_mib,
        floor_mib,
        commit_floor_mib,
        shows: Default::default(),
    }
}

/// A wait for the busy models that hold the memory, by name, or the
/// refusal where none is busy.
fn wait_or_refuse<'a>(busy: impl Iterator<Item = &'a Holder>, refusal: &str) -> Decision {
    let names: Vec<&str> = busy.map(|h| h.name.as_str()).collect();
    if names.is_empty() {
        return Decision::Refuse {
            reason: refusal.to_owned(),
        };
    }
    Decision::Wait {
        reason: format!("Waiting for {} to finish", names.join(" and ")),
    }
}

/// The pools a load is short of: graphics devices by id, and system
/// memory.
struct Short {
    devices: BTreeSet<String>,
    system: bool,
}

/// The memory pools as the ledger and the probe see them.
struct Pools<'a> {
    snapshot: &'a Snapshot,
    limits: &'a Limits,
    holders: &'a [Holder],
}

impl Pools<'_> {
    fn load(
        &self,
        need: &Need,
        budget: BTreeMap<String, u64>,
        evict: BTreeSet<&str>,
        shrunk: Option<&'static str>,
    ) -> Decision {
        let system = self.system_need(need, &budget);
        let mut room = self
            .system_available(&evict)
            .min(self.system_free(&evict))
            .saturating_sub(system);
        if let Some(commit) = self.commit_free(&evict) {
            room = room.min(commit.saturating_sub(self.commit_need(need, &budget)));
        }
        Decision::Load {
            budget,
            evict: evict.into_iter().map(str::to_owned).collect(),
            shrunk,
            room_mib: room,
        }
    }

    /// What a device may give models at most: its memory less what other
    /// programs keep, within the person's limit.
    fn device_cap(&self, device: &str) -> u64 {
        let Some(memory) = self.snapshot.device(device) else {
            return 0;
        };
        let reserve = if memory.unified {
            0
        } else {
            self.limits.reserve_mib
        };
        let cap = memory.total_mib.saturating_sub(reserve);
        self.limits
            .device_limit_mib
            .map_or(cap, |limit| cap.min(limit))
    }

    /// What a device can give a new load once the models in `gone` have
    /// unloaded: the smaller of what the system reports free and what the
    /// ledger leaves of the cap.
    fn device_available(&self, device: &str, gone: &BTreeSet<&str>) -> u64 {
        let Some(memory) = self.snapshot.device(device) else {
            return 0;
        };
        let (freed, held) = self.split(gone, |holder| holder.frees_on(device));
        let reserve = if memory.unified {
            0
        } else {
            self.limits.reserve_mib
        };
        (memory.free_mib + freed)
            .saturating_sub(reserve)
            .min(self.device_cap(device).saturating_sub(held))
    }

    /// A budget within what each device can give once the models in `gone`
    /// have unloaded.
    fn within_devices(
        &self,
        need: &Need,
        best: &BTreeMap<String, u64>,
        gone: &BTreeSet<&str>,
    ) -> BTreeMap<String, u64> {
        need.devices
            .keys()
            .map(|device| {
                let mib = best.get(device).copied().unwrap_or(0);
                (device.clone(), mib.min(self.device_available(device, gone)))
            })
            .collect()
    }

    /// What system memory can give models at most.
    fn system_cap(&self) -> u64 {
        let cap = self
            .snapshot
            .system
            .total_mib
            .saturating_sub(self.limits.system_reserve_mib);
        self.limits
            .system_limit_mib
            .map_or(cap, |limit| cap.min(limit))
    }

    /// What the ledger leaves of the models' share of system memory once
    /// the models in `gone` have unloaded.
    fn system_available(&self, gone: &BTreeSet<&str>) -> u64 {
        let (_, held) = self.split(gone, |holder| self.system_share(&holder.claim));
        self.system_cap().saturating_sub(held)
    }

    /// What system memory has free now once the models in `gone` have
    /// unloaded, less what stays free and what the models that stay may
    /// still fill.
    fn system_free(&self, gone: &BTreeSet<&str>) -> u64 {
        let (freed, _) = self.split(gone, |holder| holder.frees_system(self.snapshot));
        let (_, unfilled) = self.split(gone, Holder::unfilled);
        (self.snapshot.system.available_mib + freed)
            .saturating_sub(self.limits.system_reserve_mib + unfilled)
    }

    /// What the system can still commit once the models in `gone` have
    /// unloaded, less what stays free and what the models and jobs that
    /// stay may still commit. Windows charges every program's graphics memory to the
    /// commit as well; other systems state no commit, and answer none.
    fn commit_free(&self, gone: &BTreeSet<&str>) -> Option<u64> {
        let commit = self.snapshot.system.commit_mib?;
        let (freed, _) = self.split(gone, |holder| holder.frees_commit(self.snapshot));
        let (_, uncommitted) = self.split(gone, Holder::uncommitted);
        Some((commit + freed).saturating_sub(self.limits.commit_reserve_mib + uncommitted))
    }

    /// The system memory a new load can take now: the least of the
    /// models' share, what is free and what can be committed.
    fn room(&self, gone: &BTreeSet<&str>) -> u64 {
        let room = self.system_available(gone).min(self.system_free(gone));
        self.commit_free(gone)
            .map_or(room, |commit| room.min(commit))
    }

    /// What a claim takes of system memory, its unified devices included.
    fn system_share(&self, claim: &Claim) -> u64 {
        claim.host_mib + claim.growth_mib + unified(self.snapshot, &claim.devices)
    }

    /// The part of the holders in `gone`, and the part of the rest.
    fn split(&self, gone: &BTreeSet<&str>, part: impl Fn(&Holder) -> u64) -> (u64, u64) {
        self.holders.iter().fold((0, 0), |(freed, held), holder| {
            let mib = part(holder);
            if gone.contains(holder.id.as_str()) {
                (freed + mib, held)
            } else {
                (freed, held + mib)
            }
        })
    }

    /// The budget a load takes on an empty computer.
    fn best(&self, need: &Need) -> BTreeMap<String, u64> {
        need.devices
            .iter()
            .map(|(device, mib)| (device.clone(), (*mib).min(self.device_cap(device))))
            .collect()
    }

    /// System memory a load takes under a budget: what stays there anyway,
    /// what it may still fill, what the devices leave to it, and a unified
    /// device's own part.
    fn system_need(&self, need: &Need, budget: &BTreeMap<String, u64>) -> u64 {
        let unified: u64 = need
            .devices
            .keys()
            .filter(|device| self.snapshot.device(device).is_some_and(|d| d.unified))
            .map(|device| budget.get(device).copied().unwrap_or(0))
            .sum();
        need.host_mib + need.growth_mib + need.spill_mib(budget) + unified
    }

    /// What a load charges to the system's commit under a budget: what it
    /// holds in system memory and on the graphics devices, or what its
    /// process was measured to commit where that is more.
    fn commit_need(&self, need: &Need, budget: &BTreeMap<String, u64>) -> u64 {
        let held = self.system_need(need, budget) + on_devices(self.snapshot, budget);
        need.commit_mib.map_or(held, |commit| commit.max(held))
    }

    fn fits(&self, need: &Need, budget: &BTreeMap<String, u64>, gone: &BTreeSet<&str>) -> bool {
        let system = self.system_need(need, budget);
        budget
            .iter()
            .all(|(device, mib)| *mib <= self.device_available(device, gone))
            && system <= self.system_available(gone)
            && system <= self.system_free(gone)
            && self
                .commit_free(gone)
                .is_none_or(|commit| self.commit_need(need, budget) <= commit)
    }

    /// The pools a load's full budget does not fit as memory stands.
    fn short(&self, need: &Need, budget: &BTreeMap<String, u64>) -> Short {
        let none = BTreeSet::new();
        let system = self.system_need(need, budget);
        Short {
            devices: budget
                .iter()
                .filter(|(device, mib)| **mib > self.device_available(device, &none))
                .map(|(device, _)| device.clone())
                .collect(),
            system: system > self.system_available(&none).min(self.system_free(&none))
                || self
                    .commit_free(&none)
                    .is_some_and(|commit| self.commit_need(need, budget) > commit),
        }
    }

    /// Whether unloading a holder frees memory on a pool the load is short
    /// of.
    fn frees(&self, holder: &Holder, short: &Short) -> bool {
        self.freed(holder, short) > 0
    }

    /// What unloading a holder frees on the pools the load is short of.
    fn freed(&self, holder: &Holder, short: &Short) -> u64 {
        let devices: u64 = short
            .devices
            .iter()
            .filter_map(|device| holder.claim.devices.get(device))
            .sum();
        let system = if short.system {
            self.system_share(&holder.claim)
        } else {
            0
        };
        devices + system
    }

    /// Longer idle, more freed and a cheaper reload unload first.
    fn score(&self, holder: &Holder, short: &Short) -> f64 {
        (holder.idle_seconds.max(1) as f64) * self.freed(holder, short) as f64
            / holder.reload_cost.max(f64::MIN_POSITIVE)
    }

    /// The fewest of the candidates, taken in their order, whose unloading
    /// lets the load fit beside the ones already required: those taken first
    /// that the load fits without stay.
    fn enough<'b>(
        &self,
        need: &Need,
        budget: &BTreeMap<String, u64>,
        required: &BTreeSet<&'b str>,
        candidates: &[&'b Holder],
    ) -> Option<BTreeSet<&'b str>> {
        let mut chosen = required.clone();
        for holder in candidates {
            chosen.insert(holder.id.as_str());
            if !self.fits(need, budget, &chosen) {
                continue;
            }
            for earlier in candidates.iter().rev() {
                let id = earlier.id.as_str();
                if !chosen.contains(id) || required.contains(id) {
                    continue;
                }
                chosen.remove(id);
                if !self.fits(need, budget, &chosen) {
                    chosen.insert(id);
                }
            }
            return Some(chosen);
        }
        None
    }
}

/// An amount of memory as the person reads it: in GB to one decimal, and in
/// MB below a tenth of a GB, which one decimal of a GB shows as nothing.
pub fn amount(mib: u64) -> String {
    if mib * 10 < 1024 {
        format!("{mib} MB")
    } else {
        format!("{:.1} GB", mib as f64 / 1024.0)
    }
}

/// A count as the person reads it, with thousands separated.
pub fn grouped(count: u64) -> String {
    let digits = count.to_string();
    let mut out = String::new();
    for (index, digit) in digits.chars().enumerate() {
        if index > 0 && (digits.len() - index).is_multiple_of(3) {
            out.push(',');
        }
        out.push(digit);
    }
    out
}

/// One decision the broker took, as the Memory view lists it.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    /// Unix seconds.
    pub at: u64,
    pub text: String,
}

/// The decisions the Memory view shows, newest last.
#[derive(Default)]
pub struct Journal(std::sync::Mutex<std::collections::VecDeque<Entry>>);

impl Journal {
    const KEPT: usize = 20;

    /// Records a decision; the same words as the newest entry within a
    /// minute are that decision again, from another request for the model.
    pub fn note(&self, text: String) {
        let now = crate::clock::unix_now();
        let mut entries = self.0.lock().unwrap();
        if entries
            .back()
            .is_some_and(|last| last.text == text && now.saturating_sub(last.at) < 60)
        {
            return;
        }
        tracing::info!("memory: {text}");
        if entries.len() == Self::KEPT {
            entries.pop_front();
        }
        entries.push_back(Entry { at: now, text });
    }

    pub fn entries(&self) -> Vec<Entry> {
        self.0.lock().unwrap().iter().cloned().collect()
    }
}
