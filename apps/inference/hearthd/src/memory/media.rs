//! The plan of a media job: what its process takes on the graphics device
//! and in system memory for its model and its request, read from what the
//! processes of earlier jobs held, and the broker's decision on it. A job
//! follows the plan, and the catalogue shows the same plan before it.
//!
//! A job's process holds its model's weights, the runtime's own memory, and
//! what its request makes it compute, which grows with the request's size:
//! an image's pixels, the seconds of audio it hears or of a clip it writes,
//! the characters of text it reads aloud. What earlier jobs of the same
//! build and model held at each size is the plan, in all and on the
//! graphics device: at a size measured before, what the latest job of that
//! size held; between and past the sizes measured, the growth `Growth`
//! describes. A model none of whose jobs has been measured takes its
//! weights and the most that the build's other models of the kind held
//! beyond theirs at the request's size, by the same growth; the first job
//! of a build plans its weights alone.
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
use super::{alone, amount, crowded_words, decide, Decision, Holder, Limits, Need};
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
}

/// What a plan weighs besides the request.
pub struct Inputs<'a> {
    pub snapshot: &'a Snapshot,
    pub limits: &'a Limits,
    pub holders: &'a [Holder],
    pub history: &'a History,
    pub build: &'a str,
    pub model: &'a str,
    pub weights_mib: u64,
    /// Another model's weights in MiB, by id, where the library holds it.
    pub weights_of: &'a dyn Fn(&str) -> Option<u64>,
    /// The graphics device an image or music job computes on; none runs it
    /// on the CPU.
    pub device: Option<&'a str>,
}

/// What a job takes for its request, in MiB.
struct Takes {
    graphics_mib: u64,
    system_mib: u64,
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
            system_mib: self.need.host_mib,
        }
    }
}

/// Plans a job: whole, or for an image whose way of drawing is not settled
/// and whose whole picture does not get all its graphics memory now, in
/// tiles where that loads or waits.
pub fn plan(request: &Request, inputs: &Inputs, name: &str) -> Planned {
    let at = |tiled: bool| at(request, tiled, inputs, name);
    match request.tiled {
        Some(tiled) => at(tiled),
        None => {
            let whole = at(false);
            let all_given = match &whole.decision {
                Decision::Load { budget, .. } => whole
                    .need
                    .devices
                    .iter()
                    .all(|(device, mib)| budget.get(device).copied().unwrap_or(0) >= *mib),
                _ => false,
            };
            if all_given {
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
    let (devices, host_mib) = match inputs.device.filter(|_| on_device(request.kind)) {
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
    };
    let decision = decide(inputs.snapshot, inputs.limits, inputs.holders, &need, name);
    Planned {
        tiled,
        need,
        decision,
    }
}

/// An image or music job computes on a graphics device; speech and
/// transcription on the CPU.
fn on_device(kind: Kind) -> bool {
    matches!(kind, Kind::Image | Kind::Music)
}

/// What a job of a kind takes beside its weights before any job of its
/// build was measured, as first jobs measured it: Whisper Tiny held
/// 684 MiB for 74 of weights, SD-Turbo 3.0 GB for 1.9.
fn first_share_mib(kind: Kind) -> u64 {
    match kind {
        Kind::Transcription => 610,
        Kind::Image => 1126,
        _ => 0,
    }
}

/// What the job takes, from its own model's jobs, else from the build's
/// other models of the kind, else its weights and the share a first job of
/// its kind takes beside them; never less than a job of its size or less
/// that was stopped held.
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
    let first = inputs.weights_mib + first_share_mib(request.kind);
    let total =
        estimate(|took| Some(took.graphics_mib.unwrap_or(0) + took.system_mib)).unwrap_or(first);
    if !on_device(request.kind) {
        return Takes {
            graphics_mib: 0,
            system_mib: total,
        };
    }
    let graphics = estimate(|took| took.graphics_mib)
        .unwrap_or(first)
        .min(total);
    Takes {
        graphics_mib: graphics,
        system_mib: total - graphics,
    }
}

/// How a job's memory grows with the size of its request. An image's
/// grows faster than its pixels, up to their square as attention over the
/// picture grows. Audio, a clip and text grow with their length, and may
/// grow faster at first and slower later: a runtime holds the longest
/// stretch it works on at once beside all it has heard or written.
struct Growth {
    image: bool,
}

impl Growth {
    fn of(kind: Kind) -> Self {
        Self {
            image: kind == Kind::Image,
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
                planned.need.host_mib + wanted.saturating_sub(given),
                true,
            )
        }
        Decision::Wait { .. } => {
            let (graphics, system) = alone(snapshot, limits, &planned.need);
            (graphics, system, true)
        }
        Decision::Crowded {
            graphics_mib,
            system_mib,
            ..
        } => (*graphics_mib, *system_mib, false),
        Decision::Refuse { .. } => {
            let (graphics, system) = alone(snapshot, limits, &planned.need);
            (graphics, system, false)
        }
    };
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
            let tiles = if planned.tiled && request.tiled.is_none() {
                " It draws the picture in tiles, as memory allows now."
            } else {
                ""
            };
            format!("Takes {parts}, for {}.{tiles}", request.about)
        }
        Decision::Crowded {
            need_mib,
            free_mib,
            commit,
            ..
        } => crowded_words(name, *need_mib, *free_mib, *commit, None),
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
