//! The plan of a language model's load: the context it gets, what it takes
//! on each device and in system memory there, and the broker's decision
//! against the memory as it stands. A load follows the plan, and the
//! catalogue shows the same plan before it.

use std::collections::BTreeMap;

use super::probe::Snapshot;
use super::{
    amount, capacity, decide, grouped, headroom, unlimited, without, Decision, Holder, Limits, Need,
};
use crate::fit::{Estimate, Load};

/// What a plan weighs besides the estimate.
#[derive(Clone, Copy)]
pub struct Inputs<'a> {
    pub snapshot: &'a Snapshot,
    pub limits: &'a Limits,
    pub holders: &'a [Holder],
    /// The graphics memory a runtime's process takes of its own on each
    /// device, beside its buffers, as loads measured it.
    pub contexts: &'a BTreeMap<String, u64>,
    /// The system memory the runtime takes of its own, beside its buffers,
    /// as loads measured it.
    pub base_mib: u64,
    /// The context checkpoints each slot keeps where the person set a
    /// count; the plan sets one otherwise.
    pub checkpoints: Option<u32>,
    /// The tokens the build leaves at least between two checkpoints of a
    /// slot.
    pub spacing: u32,
    /// The shortest context a load may take.
    pub least_context: u32,
    /// The model's longest context.
    pub most_context: Option<u32>,
    /// The context the settings ask for; none lets the plan take the
    /// longest that fits the graphics devices, as the runtime would.
    pub asked: Option<u32>,
}

/// One plan.
pub struct Planned {
    /// The estimate at the planned context.
    pub estimate: Estimate,
    pub context: u32,
    /// The checkpoints each slot keeps, where the plan sets the count.
    pub checkpoints: Option<u32>,
    pub need: Need,
    pub decision: Decision,
    /// The context is shorter than the settings ask for because of the
    /// limits the person set in Model defaults, not only the memory free.
    pub limited: bool,
}

/// Plans a load from an estimate at any context: the context the settings
/// ask for, or the longest whose every layer fits the graphics devices;
/// shorter, down to the shortest a load may take, where the broker would
/// not load it at that length.
pub fn plan(estimate: &Estimate, load: &Load, inputs: &Inputs, name: &str) -> Planned {
    let mut planned = fitted(estimate, load, inputs, name);
    let limits = inputs.limits;
    if inputs.asked.is_some_and(|asked| asked > planned.context)
        && (limits.device_limit_mib.is_some() || limits.system_limit_mib.is_some())
    {
        let free = Inputs {
            limits: &unlimited(limits),
            ..*inputs
        };
        planned.limited = fitted(estimate, load, &free, name).context > planned.context;
    }
    planned
}

/// Whether the Server's other models and jobs that are not kept loaded
/// hold a load `plan` planned to a shorter context or less of the graphics
/// devices than it takes once they have let go.
pub fn held_back(
    estimate: &Estimate,
    load: &Load,
    inputs: &Inputs,
    planned: &Planned,
    name: &str,
) -> bool {
    if !matches!(planned.decision, Decision::Load { .. })
        || inputs.holders.iter().all(|holder| holder.pinned)
    {
        return false;
    }
    let (snapshot, kept) = without(inputs.snapshot, inputs.holders, |holder| !holder.pinned);
    let alone = Inputs {
        snapshot: &snapshot,
        holders: &kept,
        ..*inputs
    };
    let alone = fitted(estimate, load, &alone, name);
    alone.context > planned.context || graphics(&alone) > graphics(planned)
}

/// What a planned load is given of the graphics devices, in MiB.
fn graphics(planned: &Planned) -> u64 {
    match &planned.decision {
        Decision::Load { budget, .. } => budget.values().sum(),
        _ => 0,
    }
}

fn fitted(estimate: &Estimate, load: &Load, inputs: &Inputs, name: &str) -> Planned {
    // An estimate with no context asked for holds the model's own, which
    // the runtime would take where the devices hold it.
    let most = inputs.most_context.map_or(estimate.context_tokens, |most| {
        most.min(estimate.context_tokens)
    });
    let least = inputs.least_context.min(inputs.asked.unwrap_or(most));
    // What the graphics devices give a load beside the runtime's own memory
    // there, from what each gives models.
    let less_own = |devices: BTreeMap<String, u64>| -> BTreeMap<String, u64> {
        devices
            .into_iter()
            .map(|(device, mib)| {
                let own = inputs.contexts.get(&device).copied().unwrap_or(0);
                (device, mib.saturating_sub(own))
            })
            .collect()
    };
    // What the graphics devices give once the holders in `gone` have let go.
    let room = |gone: &[String]| {
        let (snapshot, holders) = without(inputs.snapshot, inputs.holders, |holder| {
            gone.contains(&holder.id)
        });
        less_own(headroom(&snapshot, inputs.limits, &holders).devices)
    };
    let whole = |room: &BTreeMap<String, u64>, tokens: u32| {
        estimate
            .at_context(tokens)
            .need(load)
            .devices
            .iter()
            .all(|(device, mib)| *mib <= room.get(device).copied().unwrap_or(0))
    };
    // The longest context whose every layer fits `room`.
    let fitting = |room: &BTreeMap<String, u64>| {
        (estimate.longest_on_devices(load, room, least, most) / CELLS * CELLS).max(least)
    };
    let longest = |gone: &[String]| fitting(&room(gone));
    // An idle embedding or ranking model gives way: the window counts the
    // room it holds, and the load unloads it where it needs that room.
    let yielding: Vec<String> = inputs
        .holders
        .iter()
        .filter(|holder| holder.beside && !holder.busy && !holder.pinned)
        .map(|holder| holder.id.clone())
        .collect();
    let everyone: Vec<String> = inputs.holders.iter().map(|h| h.id.clone()).collect();
    // Where no window keeps every layer on the graphics devices, the load
    // takes the window it gets with no other model loaded, else, where other
    // programs leave too little even then, on devices with nothing else on
    // them; what the devices cannot hold goes to system memory, and the
    // window shortens only where system memory cannot hold it either.
    let start = inputs.asked.unwrap_or_else(|| {
        let now = room(&yielding);
        if whole(&now, least) {
            return fitting(&now);
        }
        let alone = room(&everyone);
        if whole(&alone, least) {
            return fitting(&alone);
        }
        fitting(&less_own(capacity(inputs.snapshot, inputs.limits)))
    });
    let at = |tokens: u32| at_context(estimate, tokens, load, inputs, name);
    let first = at(start);
    // A load that unloads idle models first takes the room they leave,
    // where that unloads no other model and keeps every layer on the
    // graphics devices.
    if let (
        None,
        Decision::Load {
            evict,
            shrunk: None,
            ..
        },
    ) = (inputs.asked, &first.decision)
    {
        let longer = longest(evict);
        if longer > start {
            let grown = at(longer);
            if matches!(
                &grown.decision,
                Decision::Load { evict: more, shrunk: None, .. }
                    if more.iter().all(|id| evict.contains(id))
            ) {
                return grown;
            }
        }
    }
    if matches!(
        first.decision,
        Decision::Load { .. } | Decision::Wait { .. }
    ) || start <= least
    {
        return first;
    }
    // The longest shorter context the broker loads.
    let (mut low, mut high) = (least, start);
    let shortest = at(low);
    if !matches!(
        shortest.decision,
        Decision::Load { .. } | Decision::Wait { .. }
    ) {
        return shortest;
    }
    let mut found = shortest;
    while high - low > CELLS {
        let middle = low + (high - low) / 2;
        let planned = at(middle);
        if matches!(
            planned.decision,
            Decision::Load { .. } | Decision::Wait { .. }
        ) {
            low = middle;
            found = planned;
        } else {
            high = middle;
        }
    }
    let whole = (found.context / CELLS * CELLS).max(least);
    if whole == found.context {
        found
    } else {
        at(whole)
    }
}

/// The runtime allocates its attention cache in steps of this many tokens.
const CELLS: u32 = 256;

fn at_context(
    estimate: &Estimate,
    tokens: u32,
    load: &Load,
    inputs: &Inputs,
    name: &str,
) -> Planned {
    let estimate = if tokens == estimate.context_tokens {
        estimate.clone()
    } else {
        estimate.at_context(tokens)
    };
    let mut need = estimate.need(load);
    for (device, mib) in need.devices.iter_mut() {
        *mib += inputs.contexts.get(device).copied().unwrap_or(0);
    }
    need.host_mib += inputs.base_mib;
    // A slot keeps a checkpoint at least every `spacing` tokens of its
    // context, and the task it serves adds up to three of its own: at its
    // start, at its last message and near its end. Each saves the slot's
    // own state. A checkpoint only spares reading a prompt again, so where
    // the plan sets the count and memory is short, the slot keeps fewer,
    // down to the one at its last message, before the context shortens.
    let mut checkpoints = (estimate.state_mib > 0).then(|| {
        inputs
            .checkpoints
            .unwrap_or_else(|| tokens.div_ceil(inputs.spacing.max(1)) + 3)
    });
    let weigh = |need: &mut Need, count: Option<u32>| {
        need.growth_mib = count.map_or(0, |count| estimate.state_mib * u64::from(count));
        decide(inputs.snapshot, inputs.limits, inputs.holders, need, name)
    };
    let mut decision = weigh(&mut need, checkpoints);
    while inputs.checkpoints.is_none()
        && checkpoints.is_some_and(|count| count > 1)
        && !matches!(decision, Decision::Load { .. } | Decision::Wait { .. })
    {
        checkpoints = checkpoints.map(|count| count - 1);
        decision = weigh(&mut need, checkpoints);
    }
    Planned {
        estimate,
        context: tokens,
        checkpoints: checkpoints.filter(|_| inputs.checkpoints.is_none()),
        need,
        decision,
        limited: false,
    }
}

/// What a planned load takes once loaded, in MiB: on the graphics devices,
/// in system memory, and what it may still fill as it serves.
pub struct Takes {
    pub graphics_mib: u64,
    pub system_mib: u64,
    pub growth_mib: u64,
}

/// The plan in words: what the load takes at its context, or why it cannot
/// start now and what the person does about it. `asked` is the context the
/// settings ask for.
pub fn words(name: &str, planned: &Planned, takes: &Takes, asked: Option<u32>) -> String {
    match &planned.decision {
        Decision::Load { .. } | Decision::Wait { .. } => {
            let parts = if takes.graphics_mib > 0 {
                format!(
                    "{} of graphics memory and {} of system memory",
                    amount(takes.graphics_mib),
                    amount(takes.system_mib)
                )
            } else {
                format!("{} of system memory", amount(takes.system_mib))
            };
            let context = match asked.filter(|asked| *asked > planned.context) {
                Some(asked) => format!(
                    "{} of the {} tokens of context it is set to, as {}",
                    grouped(planned.context.into()),
                    grouped(asked.into()),
                    if planned.limited {
                        "the limits in Model defaults allow"
                    } else {
                        "memory allows now"
                    }
                ),
                None => format!("{} tokens of context", grouped(planned.context.into())),
            };
            let growth = if takes.growth_mib > 0 {
                format!(
                    " It may fill up to {} more as it keeps conversations ready.",
                    amount(takes.growth_mib)
                )
            } else {
                String::new()
            };
            let wait = match &planned.decision {
                Decision::Wait { reason } => format!(" {reason}."),
                _ => String::new(),
            };
            format!(
                "Takes {}: {parts}, at {context}.{growth}{wait}",
                amount(takes.graphics_mib + takes.system_mib)
            )
        }
        Decision::Crowded(crowded) => crowded.words(
            name,
            &format!("at {} tokens of context", grouped(planned.context.into())),
        ),
        Decision::Refuse { reason } => reason.clone(),
    }
}
