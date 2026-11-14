//! The plan of a media job: what its process takes on the graphics device,
//! touches of system memory and commits, for its model and its request,
//! read from what the processes of earlier jobs held, and the broker's
//! decision on it. A job follows the plan, and the catalogue shows the same
//! plan before it.
//!
//! A job's process holds its model's weights, the runtime's own memory, and
//! what its request makes it compute, which grows with the request's size:
//! an image's pixels, a video's pixels over all its frames, the seconds of
//! audio it hears or of a clip it writes, the characters of text it reads
//! aloud. A runtime may commit several
//! times the memory it touches, so the two are planned apart: what it
//! touches against the memory free, what it commits against what the
//! system can still commit. What earlier jobs of the same build and model
//! held at each size is the plan, in all, on the graphics device and in
//! the commit: at a size measured before, what the latest job of that size
//! held; between and past the sizes measured, the growth `Growth`
//! describes. A model none of whose jobs on the build has been measured
//! takes the most its jobs held on the family's other builds, else its
//! weights and the most that the build's other models of the kind held
//! beyond theirs at the request's size, by the same growth. The first job
//! of a build plans, where it computes on a graphics device, its main
//! weights there and the rest of its files in system memory: a runtime
//! keeps its encoders and other parts there where the device has no room
//! for them beside its main weights and the work it computes with, and
//! what the device does not give of the main weights goes there too. The
//! bytes the build's files hold on disk are in system memory as well, and
//! it commits what it holds. Such a job is refused only where it would not
//! fit with all its weights on the device either, or, on a runtime that
//! reads weights from disk as it computes, with none of them in system
//! memory, so a model is never refused before a job of it has been
//! measured. A runtime that puts all
//! of a job on one backend keeps nothing in system memory beside the
//! device: where the device does not give such a job all it needs, the job
//! computes on the processor instead.
//!
//! One job cannot show which part of what it held grows with its request,
//! so the growth past the sizes measured comes only from two sizes: the
//! model's own, else the build's other models'. A job's process is held to
//! what the computer can give it while it runs (`crate::job`), and a job
//! stopped there tells that its size needs more than it held: a request of
//! that size or more is planned at least at that, until a job of that size
//! or more runs to its end.

use std::collections::BTreeMap;

use super::probe::Snapshot;
use super::{alone, amount, decide, Decision, Holder, Limits, Need};
use crate::contract::MemoryPlan;
use crate::measurements::{Record, Took};
use crate::render::Kind;

/// The jobs of one build, kind and model, drawn whole or in tiles.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Key {
    pub build: String,
    pub kind: String,
    pub model: String,
    pub tiled: bool,
}

/// What the latest job of one size held: all it needed where it ran to its
/// end, and less than it needed where the Server stopped it for holding
/// more than the computer could give it.
#[derive(Clone, Copy)]
struct Point {
    took: Took,
    ended: bool,
}

/// What the latest measured job of each request size held, by key.
#[derive(Default)]
pub struct History(BTreeMap<Key, BTreeMap<u64, Point>>);

impl History {
    /// The jobs the measurement record holds that ran to their end or were
    /// stopped for their memory.
    pub fn read() -> Self {
        let mut history = Self::default();
        for record in crate::measurements::since(0) {
            if let Record::Job {
                job,
                model,
                build,
                units,
                tiled,
                ok,
                measured: Some(took),
                ..
            } = record
            {
                history.learn(
                    Key {
                        build,
                        kind: job,
                        model,
                        tiled,
                    },
                    units,
                    took,
                    ok,
                );
            }
        }
        history
    }

    /// Adds what a job held. A job that ran to its end shows that every
    /// size up to its own fits, so the stops at those sizes go.
    pub fn learn(&mut self, key: Key, units: u64, took: Took, ended: bool) {
        let points = self.0.entry(key).or_default();
        if ended {
            points.retain(|size, point| point.ended || *size > units);
        }
        points.insert(units, Point { took, ended });
    }
}

/// What a job's request asks of its runtime.
pub struct Request {
    pub kind: Kind,
    /// The request's size in the units its memory grows with.
    pub units: u64,
    /// The request as the plan's words name it, such as "a picture of 512
    /// by 512".
    pub about: String,
    /// How an image is drawn where that is settled: in tiles because the
    /// person chose so, or whole because the family draws no tiles. None
    /// lets the plan draw an image in tiles where the whole picture does
    /// not get the graphics memory it needs now.
    pub tiled: Option<bool>,
    pub adapters_mib: u64,
}

/// What a plan weighs besides the request.
pub struct Inputs<'a> {
    pub snapshot: &'a Snapshot,
    pub limits: &'a Limits,
    pub holders: &'a [Holder],
    pub history: &'a History,
    pub build: &'a str,
    /// The bytes the build's files hold on disk, in MiB.
    pub build_mib: u64,
    pub model: &'a str,
    pub weights_mib: u64,
    /// Of the weights, the main ones its runtime computes with on a device.
    pub main_mib: u64,
    /// Another model's weights in MiB, by id, where the library holds it.
    pub weights_of: &'a dyn Fn(&str) -> Option<u64>,
    /// The graphics device a job of a kind that computes on one uses; none
    /// runs it on the CPU.
    pub device: Option<&'a str>,
    /// The runtime puts all of a job on one backend, so a job the device
    /// does not give all it needs there computes on the processor.
    pub whole: bool,
    /// The runtime keeps weights on disk where memory has no room for them,
    /// and reads them as it computes.
    pub reads_disk: bool,
}

/// What a job takes for its request, in MiB.
struct Takes {
    graphics_mib: u64,
    system_mib: u64,
    /// What it commits, where earlier jobs measured it.
    commit_mib: Option<u64>,
    /// For a job nothing measured, what it takes with all its weights on
    /// the device and the build's files in system memory.
    all_on_device: Option<(u64, u64)>,
    /// For a job of a model its own jobs never measured, on a runtime that
    /// reads weights from disk, what it takes with its main weights on the
    /// device and only the build's files in system memory, the least it
    /// can take.
    on_disk: Option<(u64, u64)>,
}

/// One plan.
pub struct Planned {
    pub tiled: bool,
    pub need: Need,
    pub decision: Decision,
}

impl Planned {
    /// What the plan has the job take, as its measurement record states it.
    pub fn took(&self) -> Took {
        Took {
            graphics_mib: (!self.need.devices.is_empty()).then(|| self.need.devices.values().sum()),
            resident_mib: self.need.host_mib,
            commit_mib: self.need.commit_mib,
        }
    }
}

/// Plans a job: on the device, or for a runtime that puts all of a job on
/// one backend and does not get all it needs on the device now, on the
/// processor where that loads or waits.
pub fn plan(request: &Request, inputs: &Inputs, name: &str) -> Planned {
    let on_device = placed(request, inputs, name);
    if !inputs.whole
        || on_device.need.devices.is_empty()
        || all_given(&on_device)
        || matches!(on_device.decision, Decision::Wait { .. })
    {
        return on_device;
    }
    let on_processor = placed(
        request,
        &Inputs {
            device: None,
            ..*inputs
        },
        name,
    );
    if matches!(
        on_processor.decision,
        Decision::Load { .. } | Decision::Wait { .. }
    ) {
        on_processor
    } else {
        on_device
    }
}

/// Whether the broker loads a plan with all it needs on each device.
fn all_given(planned: &Planned) -> bool {
    match &planned.decision {
        Decision::Load { budget, .. } => planned
            .need
            .devices
            .iter()
            .all(|(device, mib)| budget.get(device).copied().unwrap_or(0) >= *mib),
        _ => false,
    }
}

/// Plans a job where its inputs place it: whole, or for an image whose way
/// of drawing is not settled and whose whole picture does not get all its
/// graphics memory now, in tiles where that loads or waits.
fn placed(request: &Request, inputs: &Inputs, name: &str) -> Planned {
    let at = |tiled: bool| at(request, tiled, inputs, name);
    match request.tiled {
        Some(tiled) => at(tiled),
        None => {
            let whole = at(false);
            if all_given(&whole) {
                return whole;
            }
            let tiled = at(true);
            if matches!(
                tiled.decision,
                Decision::Load { .. } | Decision::Wait { .. }
            ) {
                tiled
            } else {
                whole
            }
        }
    }
}

fn at(request: &Request, tiled: bool, inputs: &Inputs, name: &str) -> Planned {
    let takes = takes(request, tiled, inputs);
    let planned = weigh(request, tiled, inputs, name, &takes);
    // A job nothing measured is refused only where it cannot run the least
    // way it can take either, so its first run measures it.
    [takes.all_on_device, takes.on_disk]
        .into_iter()
        .flatten()
        .fold(planned, |planned, (graphics_mib, system_mib)| {
            if !matches!(
                planned.decision,
                Decision::Crowded(_) | Decision::Refuse { .. }
            ) {
                return planned;
            }
            let least = Takes {
                graphics_mib,
                system_mib,
                commit_mib: None,
                all_on_device: None,
                on_disk: None,
            };
            weigh(request, tiled, inputs, name, &least)
        })
}

/// The broker's decision on a job that takes `takes`.
fn weigh(request: &Request, tiled: bool, inputs: &Inputs, name: &str, takes: &Takes) -> Planned {
    let (devices, host_mib) = match inputs.device.filter(|_| request.kind.on_device()) {
        Some(device) => (
            BTreeMap::from([(device.to_owned(), takes.graphics_mib)]),
            takes.system_mib,
        ),
        None => (BTreeMap::new(), takes.graphics_mib + takes.system_mib),
    };
    let need = Need {
        devices,
        host_mib,
        growth_mib: 0,
        weights_mib: inputs.weights_mib,
        commit_mib: takes.commit_mib,
        beside: false,
    };
    let decision = decide(inputs.snapshot, inputs.limits, inputs.holders, &need, name);
    Planned {
        tiled,
        need,
        decision,
    }
}

/// What the job takes, from its own model's jobs on the build, else the
/// most its model's jobs held on the family's other builds, else from the
/// build's other models of the kind, else its main weights on the device
/// where it computes there and its other files and the build's in system
/// memory; never less than a job of its size or less that was stopped
/// held.
fn takes(request: &Request, tiled: bool, inputs: &Inputs) -> Takes {
    let kind = request.kind.name();
    let key = |model: &str, tiled: bool| Key {
        build: inputs.build.to_owned(),
        kind: kind.to_owned(),
        model: model.to_owned(),
        tiled,
    };
    let history = &inputs.history.0;
    let ended = |points: &BTreeMap<u64, Point>| -> Vec<(u64, Took)> {
        points
            .iter()
            .filter(|(_, point)| point.ended)
            .map(|(units, point)| (*units, point.took))
            .collect()
    };
    let mine = history.get(&key(inputs.model, tiled));
    // Tiles never take more than the whole picture.
    let own = [
        mine,
        tiled
            .then(|| history.get(&key(inputs.model, false)))
            .flatten(),
    ]
    .into_iter()
    .flatten()
    .map(ended)
    .find(|points| !points.is_empty());
    let stopped: Vec<Took> = mine
        .map(|points| {
            points
                .range(..=request.units)
                .filter(|(_, point)| !point.ended)
                .map(|(_, point)| point.took)
                .collect()
        })
        .unwrap_or_default();
    // A model belongs to one family, so its jobs on another build ran on
    // another build of its family.
    let elsewhere: Vec<Vec<(u64, Took)>> = history
        .iter()
        .filter(|(other, _)| {
            other.build != inputs.build
                && other.kind == kind
                && other.model == inputs.model
                && other.tiled == tiled
        })
        .map(|(_, points)| ended(points))
        .collect();
    let others: Vec<(u64, Vec<(u64, Took)>)> = history
        .iter()
        .filter(|(other, _)| {
            other.build == inputs.build && other.kind == kind && other.model != inputs.model
        })
        .filter_map(|(other, points)| Some(((inputs.weights_of)(&other.model)?, ended(points))))
        .collect();
    let growth = Growth::of(request.kind);
    let estimate = |read: fn(&Took) -> Option<u64>| {
        let series = |points: &[(u64, Took)]| -> Vec<(u64, u64)> {
            points
                .iter()
                .filter_map(|(units, took)| Some((*units, read(took)?)))
                .collect()
        };
        let hint = others
            .iter()
            .filter_map(|(_, points)| growth.last(&series(points)))
            .reduce(f64::max);
        let planned = own
            .as_deref()
            .and_then(|points| growth.at(&series(points), request.units, hint))
            .or_else(|| {
                elsewhere
                    .iter()
                    .filter_map(|points| growth.at(&series(points), request.units, hint))
                    .max()
            })
            .or_else(|| {
                others
                    .iter()
                    .filter_map(|(other_weights, points)| {
                        let beyond: Vec<(u64, u64)> = series(points)
                            .into_iter()
                            .map(|(units, mib)| (units, mib.saturating_sub(*other_weights)))
                            .collect();
                        growth.at(&beyond, request.units, hint)
                    })
                    .max()
                    .map(|beyond| inputs.weights_mib + beyond)
            });
        let held = stopped.iter().filter_map(read).max();
        planned.max(held)
    };
    let on_device = request.kind.on_device() && inputs.device.is_some();
    let main = if on_device { inputs.main_mib } else { 0 };
    let never_measured = own.is_none() && elsewhere.iter().all(Vec::is_empty);
    let on_disk = (inputs.reads_disk && never_measured).then_some((main, inputs.build_mib));
    let Some(total) = estimate(|took| Some(took.graphics_mib.unwrap_or(0) + took.resident_mib))
    else {
        return Takes {
            graphics_mib: main,
            system_mib: inputs.build_mib + inputs.weights_mib.saturating_sub(main),
            commit_mib: None,
            all_on_device: on_device.then_some((inputs.weights_mib, inputs.build_mib)),
            on_disk,
        };
    };
    let commit_mib = estimate(|took| took.commit_mib);
    if !request.kind.on_device() {
        return Takes {
            graphics_mib: 0,
            system_mib: total,
            commit_mib,
            all_on_device: None,
            on_disk,
        };
    }
    // A job measured while the device had no room for its main weights
    // held them in system memory; with room, the runtime puts them on the
    // device, so the plan does too, and the broker leaves to system memory
    // what the device does not give.
    let graphics = estimate(|took| took.graphics_mib)
        .map_or(inputs.weights_mib, |mib| mib.max(inputs.main_mib))
        .min(total);
    Takes {
        graphics_mib: graphics,
        system_mib: total - graphics,
        commit_mib,
        all_on_device: None,
        on_disk,
    }
}

/// How a job's memory grows with the size of its request. A generated
/// image's or video's grows faster than its pixels, up to their square as
/// attention over them grows. A picture to enlarge grows with its pixels, and
/// audio, a clip and text with their length, and may grow faster at first
/// and slower later: a runtime holds the longest stretch it works on at
/// once beside all it has heard or written.
struct Growth {
    image: bool,
}

impl Growth {
    fn of(kind: Kind) -> Self {
        Self {
            image: matches!(kind, Kind::Image | Kind::Video),
        }
    }

    /// A size as the growth runs: its square for an image.
    fn scale(&self, units: u64) -> f64 {
        let units = units as f64;
        if self.image {
            units * units
        } else {
            units
        }
    }

    /// The memory at `units`, from points sorted by size, never less than
    /// a smaller size held: at a size measured before, what it held;
    /// between two sizes, for an image the line through them, which lies
    /// above a need that grows faster than its size, and otherwise what
    /// the larger held; below the smallest, what the smallest held; past
    /// the largest, the growth between its two largest sizes goes on.
    /// Past one size alone, `hint`, the build's other models' steepest
    /// growth, goes on from it, and with no hint it holds what that size
    /// held: one size cannot show which part of it grows.
    fn at(&self, points: &[(u64, u64)], units: u64, hint: Option<f64>) -> Option<u64> {
        let below = points.iter().rev().find(|(size, _)| *size <= units);
        let above = points.iter().find(|(size, _)| *size >= units);
        Some(match (below, above) {
            (Some(&(size, mib)), _) if size == units => mib,
            (Some(&(low, low_mib)), Some(&(high, high_mib))) if self.image => {
                let share = (units - low) as f64 / (high - low) as f64;
                low_mib + (high_mib.saturating_sub(low_mib) as f64 * share).ceil() as u64
            }
            (Some(&(_, low_mib)), Some(&(_, high_mib))) => low_mib.max(high_mib),
            (None, Some(&(_, mib))) => mib,
            (Some(&(size, mib)), None) => {
                let slope = self.last(points).or(hint).unwrap_or(0.0);
                mib + (slope * (self.scale(units) - self.scale(size))).ceil() as u64
            }
            (None, None) => return None,
        })
    }

    /// The growth between the two largest sizes, per unit of the scaled
    /// size; none from fewer than two sizes.
    fn last(&self, points: &[(u64, u64)]) -> Option<f64> {
        let [.., (low, low_mib), (high, high_mib)] = points else {
            return None;
        };
        Some(high_mib.saturating_sub(*low_mib) as f64 / (self.scale(*high) - self.scale(*low)))
    }
}

/// The plan as the catalogue, the dashboard and the picker show it: what
/// the job takes as memory stands, or why it cannot start now and what the
/// person does about it.
pub fn memory(
    name: &str,
    request: &Request,
    planned: &Planned,
    snapshot: &Snapshot,
    limits: &Limits,
) -> MemoryPlan {
    let (graphics_mib, system_mib, ready) = match &planned.decision {
        Decision::Load { budget, .. } => {
            let given: u64 = budget.values().sum();
            let wanted: u64 = planned.need.devices.values().sum();
            (
                given.min(wanted),
                planned.need.host_mib + planned.need.spill_mib(budget),
                true,
            )
        }
        Decision::Wait { .. } => {
            let (graphics, system) = alone(snapshot, limits, &planned.need);
            (graphics, system, true)
        }
        Decision::Crowded(crowded) => (crowded.graphics_mib, crowded.system_mib, false),
        Decision::Refuse { .. } => {
            let (graphics, system) = alone(snapshot, limits, &planned.need);
            (graphics, system, false)
        }
    };
    let about = format!("for {}", request.about);
    let words = match &planned.decision {
        Decision::Load { .. } | Decision::Wait { .. } => {
            let parts = if graphics_mib > 0 {
                format!(
                    "{}: {} of graphics memory and {} of system memory",
                    amount(graphics_mib + system_mib),
                    amount(graphics_mib),
                    amount(system_mib)
                )
            } else {
                format!("{} of system memory", amount(system_mib))
            };
            let tiles = match request.kind {
                _ if !planned.tiled || request.tiled.is_some() => "",
                Kind::Video => " It draws the frames in tiles, as memory allows now.",
                _ => " It draws the picture in tiles, as memory allows now.",
            };
            let commits = match planned
                .need
                .commit_mib
                .filter(|commit| *commit > graphics_mib + system_mib)
            {
                Some(commit) => format!(
                    " Windows commits about {} for it, its graphics memory included.",
                    amount(commit)
                ),
                None => String::new(),
            };
            let wait = match &planned.decision {
                Decision::Wait { reason } => format!(" {reason}."),
                _ => String::new(),
            };
            format!("Takes {parts}, {about}.{commits}{tiles}{wait}")
        }
        Decision::Crowded(crowded) => crowded.words(name, &about),
        Decision::Refuse { reason } => reason.clone(),
    };
    MemoryPlan {
        graphics_mib,
        system_mib,
        growth_mib: 0,
        takes: amount(graphics_mib + system_mib),
        context_tokens: None,
        ready,
        words,
    }
}
