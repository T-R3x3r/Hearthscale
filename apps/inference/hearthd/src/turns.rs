//! The order of chat requests on one model. A request a person waits on
//! runs at once. A `batch` request waits for the model's other batch
//! request and for every request a person waits on to end, so the work an
//! app does on its own never takes the model from a person.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError};

use tokio::sync::{Notify, OwnedSemaphorePermit, Semaphore};

#[derive(Default)]
pub struct Turns {
    models: Mutex<HashMap<String, Arc<Gate>>>,
}

struct Gate {
    /// The requests a person waits on that run now.
    people: Mutex<usize>,
    /// Told once no request a person waits on runs.
    idle: Notify,
    batch: Arc<Semaphore>,
}

/// One running request's place in its model's order, held until the
/// request's answer ends.
pub struct Turn {
    gate: Arc<Gate>,
    batch: Option<OwnedSemaphorePermit>,
}

impl Turns {
    fn gate(&self, model: &str) -> Arc<Gate> {
        self.models
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .entry(model.to_string())
            .or_insert_with(|| {
                Arc::new(Gate {
                    people: Mutex::new(0),
                    idle: Notify::new(),
                    batch: Arc::new(Semaphore::new(1)),
                })
            })
            .clone()
    }

    /// The turn of a request on a model, once it may run.
    pub async fn begin(&self, model: &str, batch: bool) -> Turn {
        let gate = self.gate(model);
        if !batch {
            *gate.people.lock().unwrap_or_else(PoisonError::into_inner) += 1;
            return Turn { gate, batch: None };
        }
        let permit = gate
            .batch
            .clone()
            .acquire_owned()
            .await
            .expect("a model's batch semaphore is never closed");
        loop {
            let idle = gate.idle.notified();
            if *gate.people.lock().unwrap_or_else(PoisonError::into_inner) == 0 {
                break;
            }
            idle.await;
        }
        Turn {
            gate,
            batch: Some(permit),
        }
    }
}

impl Drop for Turn {
    fn drop(&mut self) {
        if self.batch.is_some() {
            return;
        }
        let mut people = self
            .gate
            .people
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        *people -= 1;
        if *people == 0 {
            self.gate.idle.notify_waiters();
        }
    }
}
