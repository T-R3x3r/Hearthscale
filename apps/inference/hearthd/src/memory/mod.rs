//! One memory budget for the whole computer. Each loaded model claims a
//! part of every graphics device and of system memory; the probe reads
//! what the system has free; and a new load gets one decision: load as it
//! is, unload idle models first, take less of the graphics card, wait for
//! busy models, or refuse. The runtime still places the layers itself,
//! inside the budget the decision gives it.

pub mod probe;

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use crate::settings::Settings;
use probe::{Snapshot, SystemMemory};

/// What a loaded model holds, in MiB.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Claim {
    /// Graphics memory, by device id.
    pub devices: BTreeMap<String, u64>,
    /// System memory the engine allocated as it loaded. The prompt cache it
    /// fills later is not in it: what the cache takes shows in the system's
    /// own free figure.
    pub host_mib: u64,
    /// The runtime reported these sizes once the model loaded; before, they
    /// are the estimate.
    pub measured: bool,
}

/// The memory settings as the broker applies them, in MiB.
pub struct Limits {
    /// Graphics memory kept free for other programs on a device of its own.
    pub reserve_mib: u64,
    /// The most graphics memory models may take on one device.
    pub device_limit_mib: Option<u64>,
    /// System memory kept free for the system and other programs.
    pub system_reserve_mib: u64,
    /// The most system memory models may take.
    pub system_limit_mib: Option<u64>,
    /// The most models loaded at once.
    pub max_loaded: Option<usize>,
}

/// The graphics memory the Server keeps free for other programs where the
/// person set none: Windows' desktop and browsers take graphics memory as
/// they go, and its driver answers a full device by moving memory to the
/// much slower system memory.
fn automatic_reserve_mib() -> u64 {
    if cfg!(windows) {
        1536
    } else {
        1024
    }
}

pub fn limits(settings: &Settings, system: &SystemMemory) -> Limits {
    Limits {
        reserve_mib: settings
            .reserve_mib
            .map_or_else(automatic_reserve_mib, u64::from),
        device_limit_mib: settings.device_limit_mib.map(u64::from),
        system_reserve_mib: (system.total_mib / 10).max(2048),
        system_limit_mib: settings.system_limit_mib.map(u64::from),
        max_loaded: settings.max_loaded.map(|n| n as usize),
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
    pub idle_seconds: u64,
    pub resident_seconds: u64,
    /// The weights a reload reads from disk, in MiB.
    pub weights_mib: u64,
    /// What loading it again costs: the seconds its last load took, else
    /// its weights over the read speed this computer's loads have shown,
    /// else, before any load was measured, its weights in MiB.
    pub reload_cost: f64,
}

/// What a load needs: on each device, all the runtime would put there
/// given room; in system memory, what stays there wherever the layers go.
#[derive(Clone, Debug)]
pub struct Need {
    pub devices: BTreeMap<String, u64>,
    pub host_mib: u64,
    /// The weights a load reads from disk, in MiB, which weighs it against
    /// the models it could push out.
    pub weights_mib: u64,
    /// The least a device must give for the runtime to use it at all, by
    /// device id: a media runtime computes on the device whatever part of
    /// its weights stays in system memory. None for a runtime that can run
    /// on system memory alone.
    pub floor: BTreeMap<String, u64>,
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
        /// What the load takes of system memory beyond what is free now,
        /// in MiB, which the system finds by moving other programs'
        /// memory to disk.
        short_mib: u64,
    },
    /// Busy models hold what the load needs; it waits for them.
    Wait {
        reason: String,
    },
    Refuse {
        reason: String,
    },
}

/// A model loaded less recently than this is unloaded before a model loaded
/// within it, so two models that do not fit together do not take turns.
const SETTLE_SECONDS: u64 = 60;

/// A model used within this long is likely to be used again at once, as a
/// chat model is between the steps of one turn: a smaller load puts its
/// layers in system memory rather than unload it.
const RECENT_SECONDS: u64 = 120;

/// A shrunk load keeps at least this share of the graphics memory it would
/// have on an empty computer, else it waits for the memory to come free.
const SHRINK_FLOOR: (u64, u64) = (1, 2);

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
            reason: format!(
                "{name} needs about {} of system memory besides the graphics card, more \
                 than this computer can give models from its {}. Choose a smaller model.",
                gigabytes(floor),
                gigabytes(snapshot.system.total_mib)
            ),
        };
    }
    let evictable: Vec<&Holder> = holders.iter().filter(|h| !h.busy && !h.pinned).collect();
    // A count the person set comes first: the least recently used idle
    // models make room for the new one.
    let mut required: BTreeSet<&str> = BTreeSet::new();
    if let Some(max) = limits.max_loaded {
        let over = (holders.len() + 1).saturating_sub(max);
        let mut by_use = evictable.clone();
        by_use.sort_by_key(|h| std::cmp::Reverse(h.idle_seconds));
        if by_use.len() < over {
            return wait_or_refuse(
                holders.iter().filter(|h| h.busy),
                "Every loaded model is kept loaded, and no more may load at once. \
                 Let one of them unload, then try again.",
            );
        }
        required.extend(by_use.iter().take(over).map(|h| h.id.as_str()));
    }
    if pools.fits(need, &best, &required) {
        return pools.load(need, best, required, None);
    }
    let short = pools.short(need, &best);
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
    let smaller: BTreeMap<String, u64> = best
        .iter()
        .map(|(device, mib)| {
            (
                device.clone(),
                (*mib).min(pools.device_available(device, &chosen)),
            )
        })
        .collect();
    let kept: u64 = smaller.values().sum();
    let full: u64 = best.values().sum();
    let busy: Vec<&Holder> = holders
        .iter()
        .filter(|h| h.busy && pools.frees(h, &short))
        .collect();
    let enough = kept * SHRINK_FLOOR.1 >= full * SHRINK_FLOOR.0 || busy.is_empty();
    let usable = smaller
        .iter()
        .all(|(device, mib)| *mib >= need.floor.get(device).copied().unwrap_or(0));
    if enough && usable && pools.fits(need, &smaller, &chosen) {
        let held = holders
            .iter()
            .any(|h| (h.busy || h.pinned || protected(h)) && pools.frees(h, &short));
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
    let refusal = if holders.iter().any(|h| h.pinned && pools.frees(h, &short)) {
        "Models kept loaded hold the memory it needs. Let one of them unload, then try again."
            .to_owned()
    } else {
        format!(
            "{name} does not fit in the memory models may use. Raise the limits in Model \
             defaults, or choose a smaller model."
        )
    };
    wait_or_refuse(busy.into_iter(), &refusal)
}

/// Whether this computer holds a model of `model_mib` and still leaves half
/// of its system memory to the person's programs, the system and the
/// platform: what the graphics devices may give models, by their total
/// memory less what other programs keep there, takes the model first, and
/// the rest takes at most half of the system's total memory, within the
/// person's own limit. Free memory plays no part, so the answer is the same
/// at every start of one computer.
pub fn roomy(snapshot: &Snapshot, limits: &Limits, model_mib: u64) -> bool {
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

/// What a new load could take now without unloading anything and without
/// the system moving other programs' memory to disk, in MiB.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Headroom {
    /// By device id.
    pub devices: BTreeMap<String, u64>,
    pub system_mib: u64,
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
        system_mib: pools.system_available(&none).min(pools.system_free(&none)),
    }
}

impl Headroom {
    /// Whether a load fits as it is, every layer where it wants to be.
    pub fn holds(&self, need: &Need, snapshot: &Snapshot) -> bool {
        let unified: u64 = need
            .devices
            .iter()
            .filter(|(device, _)| snapshot.device(device).is_some_and(|d| d.unified))
            .map(|(_, mib)| mib)
            .sum();
        need.devices
            .iter()
            .all(|(device, mib)| *mib <= self.devices.get(device).copied().unwrap_or(0))
            && need.host_mib + unified <= self.system_mib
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
        let short_mib = self
            .system_need(need, &budget)
            .saturating_sub(self.system_free(&evict));
        Decision::Load {
            budget,
            evict: evict.into_iter().map(str::to_owned).collect(),
            shrunk,
            short_mib,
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
        let (freed, held) = self.split(gone, |claim| {
            claim.devices.get(device).copied().unwrap_or(0)
        });
        let reserve = if memory.unified {
            0
        } else {
            self.limits.reserve_mib
        };
        (memory.free_mib + freed)
            .saturating_sub(reserve)
            .min(self.device_cap(device).saturating_sub(held))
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

    /// What system memory can give a new load once the models in `gone`
    /// have unloaded: what the ledger leaves of the cap. Other programs'
    /// memory is not a limit here: past what is free now, the system moves
    /// it to disk, which is slow and which the decision reports, but not
    /// the failure a full graphics card is.
    fn system_available(&self, gone: &BTreeSet<&str>) -> u64 {
        let (_, held) = self.split(gone, |claim| self.system_share(claim));
        self.system_cap().saturating_sub(held)
    }

    /// What system memory has free now once the models in `gone` have
    /// unloaded, within what the system can still commit, less what stays
    /// free.
    fn system_free(&self, gone: &BTreeSet<&str>) -> u64 {
        let (freed, _) = self.split(gone, |claim| self.system_share(claim));
        let system = &self.snapshot.system;
        let free = system.commit_mib.map_or(system.available_mib, |commit| {
            commit.min(system.available_mib)
        });
        (free + freed).saturating_sub(self.limits.system_reserve_mib)
    }

    /// What a claim takes of system memory, its unified devices included.
    fn system_share(&self, claim: &Claim) -> u64 {
        claim.host_mib
            + claim
                .devices
                .iter()
                .filter(|(device, _)| self.snapshot.device(device).is_some_and(|d| d.unified))
                .map(|(_, mib)| mib)
                .sum::<u64>()
    }

    /// The part of the holders' claims in `gone`, and the part of the rest.
    fn split(&self, gone: &BTreeSet<&str>, part: impl Fn(&Claim) -> u64) -> (u64, u64) {
        self.holders.iter().fold((0, 0), |(freed, held), holder| {
            let mib = part(&holder.claim);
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
    /// what the devices leave to it, and a unified device's own part.
    fn system_need(&self, need: &Need, budget: &BTreeMap<String, u64>) -> u64 {
        need.host_mib
            + need
                .devices
                .iter()
                .map(|(device, mib)| {
                    let given = budget.get(device).copied().unwrap_or(0);
                    let unified = self.snapshot.device(device).is_some_and(|d| d.unified);
                    mib.saturating_sub(given) + if unified { given } else { 0 }
                })
                .sum::<u64>()
    }

    fn fits(&self, need: &Need, budget: &BTreeMap<String, u64>, gone: &BTreeSet<&str>) -> bool {
        budget
            .iter()
            .all(|(device, mib)| *mib <= self.device_available(device, gone))
            && self.system_need(need, budget) <= self.system_available(gone)
    }

    /// The pools a load's full budget does not fit as memory stands.
    fn short(&self, need: &Need, budget: &BTreeMap<String, u64>) -> Short {
        let none = BTreeSet::new();
        Short {
            devices: budget
                .iter()
                .filter(|(device, mib)| **mib > self.device_available(device, &none))
                .map(|(device, _)| device.clone())
                .collect(),
            system: self.system_need(need, budget) > self.system_available(&none),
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

pub fn gigabytes(mib: u64) -> String {
    format!("{:.1} GB", mib as f64 / 1024.0)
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
