//! The events apps offer one another. An app offers each in
//! `capabilities.events`, with the schema of its data, and its backend
//! publishes it with `ctx.events.publish`. Every enabled app that can run
//! and declares an `event` trigger naming that app and event hears it:
//! the trigger starts its backend when it is stopped and reaches its
//! `ctx.triggers.on(name)`. An app that is not installed, not enabled or
//! cannot run hears nothing. An app publishes at most 50 events a second;
//! one past that is refused in words.

use std::time::{Duration, Instant};

use contract::app::{AppState, EventFire, TriggerDeclaration};
use serde_json::Value;
use toolkit::js;
use toolkit::schemas::schema_problem;

use super::Triggers;

/// The most one event's data takes, as JSON.
const DATA_BYTES: usize = 64 * 1024;

/// The most events one app publishes in a second.
const EVENTS_A_SECOND: u32 = 50;

impl Triggers {
    /// Publishes one of an app's offered events, its data held to the
    /// offer's schema, to every app whose trigger hears it.
    pub fn publish(&self, from: &str, event: &str, data: Value) -> Result<(), String> {
        let Some(manifest) = self.catalogue.manifest(from) else {
            return Err(format!("no app \"{from}\" is installed"));
        };
        let offer = manifest
            .capabilities
            .iter()
            .flat_map(|c| c.events.iter().flatten())
            .find(|e| e.name == event)
            .ok_or_else(|| format!("{} offers no event \"{event}\"", manifest.name))?;
        if js::stringify(&data).len() > DATA_BYTES {
            return Err(format!(
                "an event carries at most {} KiB of data",
                DATA_BYTES / 1024
            ));
        }
        if let Some(problem) = schema_problem(&offer.data, &data, "the data") {
            return Err(problem);
        }
        {
            let mut published = self.published();
            let (since, count) = published
                .entry(from.to_string())
                .or_insert((Instant::now(), 0));
            if since.elapsed() >= Duration::from_secs(1) {
                *since = Instant::now();
                *count = 0;
            }
            if *count >= EVENTS_A_SECOND {
                return Err(format!(
                    "an app publishes at most {EVENTS_A_SECOND} events a second"
                ));
            }
            *count += 1;
        }
        let fire = EventFire {
            app: from.to_string(),
            event: event.to_string(),
            data,
        };
        let fire = serde_json::to_value(&fire).map_err(|e| e.to_string())?;
        for record in self.catalogue.records() {
            if record.state != AppState::Enabled || !record.available {
                continue;
            }
            for trigger in record.manifest.triggers.iter().flatten() {
                if let TriggerDeclaration::Event {
                    name,
                    app,
                    event: heard,
                } = trigger
                    && app == from
                    && heard == event
                {
                    self.deliver(&record.id, name, trigger.kind(), fire.clone());
                }
            }
        }
        Ok(())
    }
}
