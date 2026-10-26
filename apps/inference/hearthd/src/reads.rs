//! What the builds of each server family make of the library. The selected
//! build reads a model with its fit tool before every load; a file it
//! cannot read at all (a tensor type, a format or an architecture that
//! build does not know) is listed as unavailable, in words that name the
//! family's build that can read it or say where another build is added,
//! instead of being offered as if it could run. Each present model is read
//! once for each set of its family's builds and its settings: at start, and
//! after every change of the library, the engines or the settings. That
//! read's estimate is kept, and the catalogue plans the model's load from
//! it.

use std::collections::HashMap;
use std::sync::Mutex;

use anyhow::Result;
use tokio::sync::broadcast::error::RecvError;

use crate::contract::ControlEvent;
use crate::engines::{self, Compat, EngineSpec, Engines, Shape};
use crate::fail::fail;
use crate::fit::{self, Estimate, Unreadable};
use crate::library::{self, ModelRecord};
use crate::load::{self, LoadConfig};
use crate::state::{AppState, SharedState};

/// The builds of one family a verdict holds for, by selection name: the
/// selected one and every other installed one that runs here.
#[derive(Clone, PartialEq)]
pub struct Builds {
    selected: String,
    others: Vec<String>,
}

/// The specs of a family's builds, as a read takes them.
struct Family {
    selected: EngineSpec,
    others: Vec<EngineSpec>,
}

impl Family {
    /// The family's selected build and its other usable builds; the coded
    /// failure of a family with no usable build selected.
    fn of(engines: &Engines, kind: &str) -> Result<Family> {
        engines.selected_binary(kind)?;
        let selected = engines
            .selected_row(kind)
            .expect("a selected binary has its row")
            .spec
            .clone();
        let name = engines::selection_name(&selected);
        let others = engines
            .rows
            .iter()
            .filter(|row| {
                row.spec.engine == kind
                    && row.installed
                    && row.status.state == Compat::Compatible
                    && engines::selection_name(&row.spec) != name
            })
            .map(|row| row.spec.clone())
            .collect();
        Ok(Family { selected, others })
    }

    fn builds(&self) -> Builds {
        Builds {
            selected: engines::selection_name(&self.selected),
            others: self.others.iter().map(engines::selection_name).collect(),
        }
    }
}

/// The builds a family's verdicts hold for now, or none while the family
/// has no usable build selected.
pub fn builds(engines: &Engines, kind: &str) -> Option<Builds> {
    Family::of(engines, kind).ok().map(|family| family.builds())
}

struct Verdict {
    builds: Builds,
    /// Why the model cannot run on those builds; none where the selected
    /// one read it.
    refusal: Option<String>,
}

/// The estimate a survey made of a model under its own settings.
struct Surveyed {
    builds: Builds,
    args: Vec<String>,
    estimate: Estimate,
}

/// Every model's last verdict, and the estimate of its last survey, by
/// model id.
#[derive(Default)]
pub struct Reads(
    Mutex<HashMap<String, Verdict>>,
    Mutex<HashMap<String, Surveyed>>,
);

impl Reads {
    /// Why a model cannot run on its family's builds as they are, where the
    /// selected build could not read it.
    pub fn refusal(&self, model: &str, builds: &Builds) -> Option<String> {
        self.0
            .lock()
            .unwrap()
            .get(model)
            .filter(|verdict| verdict.builds == *builds)
            .and_then(|verdict| verdict.refusal.clone())
    }

    /// The estimate the survey made of a model under these engine
    /// arguments with these builds.
    pub fn surveyed(&self, model: &str, builds: &Builds, args: &[String]) -> Option<Estimate> {
        self.1
            .lock()
            .unwrap()
            .get(model)
            .filter(|kept| kept.builds == *builds && kept.args == args)
            .map(|kept| kept.estimate.clone())
    }

    /// Whether the survey read a model with these builds and arguments: a
    /// refusal holds for every argument.
    fn has(&self, model: &str, builds: &Builds, args: &[String]) -> bool {
        self.refusal(model, builds).is_some() || self.surveyed(model, builds, args).is_some()
    }

    fn keep(&self, model: &str, kept: Surveyed) {
        self.1.lock().unwrap().insert(model.to_owned(), kept);
    }

    /// Keeps a verdict; answers whether the listing reads otherwise now.
    fn record(&self, model: &str, builds: Builds, refusal: Option<String>) -> bool {
        let mut verdicts = self.0.lock().unwrap();
        let before = verdicts.get(model).and_then(|v| v.refusal.clone());
        let changed = before != refusal;
        verdicts.insert(model.to_owned(), Verdict { builds, refusal });
        changed
    }
}

/// The words of a model the selected build cannot read: the family's build
/// that can, by its acceleration and its name as the Runtime page lists
/// them, or that no installed build can, and where the forks that bring
/// other builds are added. The words read the same in the Server window,
/// in the dashboard and on the command line, so they name the window as
/// the one place a fork is added.
fn refusal(kind: &str, reader: Option<&EngineSpec>) -> String {
    match reader {
        Some(reader) => format!(
            "Needs the {} build {} of {kind}: choose it on the Server's Runtime page.",
            reader.gpu.framework, reader.build
        ),
        None => format!(
            "Needs another {kind} build: none installed here can read it. A fork may have \
             one, and forks are added on the Runtime page of the Server window."
        ),
    }
}

/// The selected build's estimate of what a model takes under these engine
/// arguments. A model that build cannot read is refused as
/// `model_unavailable`, in the words the listing shows, and the verdict is
/// kept for the listing either way.
pub async fn estimate(state: &AppState, model: &ModelRecord, args: &[String]) -> Result<Estimate> {
    let family = Family::of(&state.engines.lock().unwrap(), &model.engine)?;
    let builds = family.builds();
    if let Some(words) = state.reads.refusal(&model.id, &builds) {
        return Err(fail("model_unavailable", words));
    }
    let weights = library::weights_path(model).ok_or_else(|| {
        fail(
            "model_unavailable",
            format!("{} has no weights file", model.id),
        )
    })?;
    let read = fit::estimate(&engines::binary(&family.selected), &weights, args).await;
    let words = match &read {
        Ok(_) => None,
        Err(error) => {
            let Some(Unreadable(tool)) = error.downcast_ref::<Unreadable>() else {
                return read;
            };
            tracing::warn!(
                model = %model.id,
                build = %builds.selected,
                "the build cannot read the model: {tool}"
            );
            let mut reader = None;
            for other in &family.others {
                if fit::estimate(&engines::binary(other), &weights, &[])
                    .await
                    .is_ok()
                {
                    reader = Some(other);
                    break;
                }
            }
            Some(refusal(&model.engine, reader))
        }
    };
    if state.reads.record(&model.id, builds, words.clone()) {
        state.events.control(ControlEvent::CatalogChanged);
    }
    match words {
        Some(words) => Err(fail("model_unavailable", words)),
        None => read,
    }
}

/// Reads every present model of a server family that its family's builds
/// have not read yet, at start and after each change of the library or the
/// engines. A read waits for the load under way, so no load meets another
/// process on its devices.
pub async fn run(state: SharedState) {
    let mut changes = state.events.control.subscribe();
    loop {
        survey(&state).await;
        loop {
            match changes.recv().await {
                Ok(ControlEvent::CatalogChanged | ControlEvent::EngineState { .. })
                | Err(RecvError::Lagged(_)) => break,
                Ok(_) => {}
                Err(RecvError::Closed) => return,
            }
        }
    }
}

async fn survey(state: &AppState) {
    let library = state.models();
    for model in &library {
        if library::is_auxiliary(model) || !library::present(model) {
            continue;
        }
        let config = state.resolved_config(model, &LoadConfig::default());
        let Ok(args) = load::estimate_args(&config, model, &library) else {
            continue;
        };
        let unread = {
            let engines = state.engines.lock().unwrap();
            if engines.shape_of(&model.engine) == Some(Shape::Server) {
                builds(&engines, &model.engine)
                    .filter(|builds| !state.reads.has(&model.id, builds, &args))
            } else {
                None
            }
        };
        let Some(builds) = unread else {
            continue;
        };
        let _load = state.loads.lock().await;
        match estimate(state, model, &args).await {
            Ok(estimate) => {
                state.reads.keep(
                    &model.id,
                    Surveyed {
                        builds,
                        args,
                        estimate,
                    },
                );
                state.events.control(ControlEvent::CatalogChanged);
            }
            Err(error) => tracing::debug!(model = %model.id, "reading the model: {error:#}"),
        }
    }
}
