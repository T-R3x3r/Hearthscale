//! The order of requests on the Server. A request a person waits on runs at
//! once. A `batch` request waits for its model's other batch request and,
//! as its `Yield` says, for every request a person waits on, on its model
//! or on any model, to end, so the work an app does on its own never takes
//! a model, or the Server, from a person.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError};

use tokio::sync::{Notify, OwnedSemaphorePermit, Semaphore};

/// What a batch request waits for beside its model's other batch request:
/// the requests a person waits on, on its own model or on any model.
#[derive(Clone, Copy)]
pub enum Yield {
    Model,
    Server,
}

#[derive(Default)]
pub struct Turns {
    models: Mutex<HashMap<String, Arc<Gate>>>,
    /// The requests a person waits on, on any model.
    server: Arc<People>,
}

struct Gate {
    people: Arc<People>,
    batch: Arc<Semaphore>,
}

/// The requests a person waits on that run now.
#[derive(Default)]
struct People {
    running: Mutex<usize>,
    /// Told once none runs.
    idle: Notify,
}

impl People {
    fn enter(&self) {
        *self.running.lock().unwrap_or_else(PoisonError::into_inner) += 1;
    }

    fn leave(&self) {
        let mut running = self.running.lock().unwrap_or_else(PoisonError::into_inner);
        *running -= 1;
        if *running == 0 {
            self.idle.notify_waiters();
        }
    }

    async fn gone(&self) {
        loop {
            let idle = self.idle.notified();
            if *self.running.lock().unwrap_or_else(PoisonError::into_inner) == 0 {
                return;
            }
            idle.await;
        }
    }
}

/// One running request's place in the order, held until the request's
/// answer ends.
pub struct Turn {
    /// The counts a request a person waits on stands in.
    people: Vec<Arc<People>>,
    _batch: Option<OwnedSemaphorePermit>,
}

impl Turns {
    fn gate(&self, model: &str) -> Arc<Gate> {
        self.models
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .entry(model.to_string())
            .or_insert_with(|| {
                Arc::new(Gate {
                    people: Arc::default(),
                    batch: Arc::new(Semaphore::new(1)),
                })
            })
            .clone()
    }

    /// The turn of a request on a model, once it may run: a batch request
    /// names what it yields to, a request a person waits on names nothing.
    pub async fn begin(&self, model: &str, batch: Option<Yield>) -> Turn {
        let gate = self.gate(model);
        let Some(yields) = batch else {
            let people = vec![gate.people.clone(), self.server.clone()];
            for count in &people {
                count.enter();
            }
            return Turn {
                people,
                _batch: None,
            };
        };
        let permit = gate
            .batch
            .clone()
            .acquire_owned()
            .await
            .expect("a model's batch semaphore is never closed");
        match yields {
            Yield::Model => gate.people.gone().await,
            Yield::Server => self.server.gone().await,
        }
        Turn {
            people: Vec::new(),
            _batch: Some(permit),
        }
    }
}

impl Drop for Turn {
    fn drop(&mut self) {
        for count in &self.people {
            count.leave();
        }
    }
}
