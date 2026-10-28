//! The alarms of the time triggers, kept in `alarms.json` so they outlive
//! the backend that set them and the platform's restarts. One task fires
//! each alarm at its time, starting its app's backend when it is stopped.
//! The task reads the clock at least every 30 seconds, so a time missed
//! while the computer slept fires once soon after it wakes, and a time
//! missed while the platform was stopped fires once when it starts. An
//! alarm with `every` keeps a fixed schedule: it comes due at its first
//! time plus whole multiples of `every` minutes, the first after it fired,
//! so the times missed fire once and the schedule goes on. Any other alarm
//! goes once it fired. An alarm whose app cannot run now waits until it
//! can.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use chrono::{DateTime, SecondsFormat, TimeDelta, Utc};
use contract::app::AlarmFire;
use contract::backend::{Alarm, AlarmRequest};
use ports::Log;
use serde::{Deserialize, Serialize};
use tokio::sync::Notify;
use toolkit::ids::random_hex;

use super::{Triggers, declares, read_kept, write_kept};

/// The longest the clock goes unread.
const POLL: Duration = Duration::from_secs(30);

/// The most alarms one app keeps.
const MOST_ALARMS: usize = 1000;

/// The most an alarm's data takes, as JSON.
const DATA_BYTES: usize = 4 * 1024;

/// The longest `every`: a year of minutes.
const MOST_EVERY: u32 = 366 * 24 * 60;

#[derive(Clone, Serialize, Deserialize)]
struct Kept {
    app: String,
    /// Where the schedule of an alarm with `every` starts: its first time.
    from: String,
    #[serde(flatten)]
    alarm: Alarm,
}

pub(super) struct Alarms {
    file: PathBuf,
    kept: Mutex<Vec<Kept>>,
    /// Wakes the clock's task when an alarm or an app changed.
    changed: Arc<Notify>,
}

/// A time as the alarms write it.
fn written(time: DateTime<Utc>) -> String {
    time.to_rfc3339_opts(SecondsFormat::Millis, true)
}

/// The first time of a schedule after now: its start plus a whole
/// multiple of `every` minutes.
fn next_on(from: DateTime<Utc>, every: u32, now: DateTime<Utc>) -> DateTime<Utc> {
    let step = i64::from(every) * 60_000;
    let gone = (now - from).num_milliseconds().max(0);
    from + TimeDelta::milliseconds((gone / step + 1) * step)
}

/// A time the alarms wrote.
fn read(time: &str) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(time)
        .ok()
        .map(|t| t.with_timezone(&Utc))
}

impl Alarms {
    pub(super) fn open(data_root: &Path, log: &dyn Log) -> Self {
        let file = data_root.join("alarms.json");
        let kept = read_kept(&file, log, "every alarm is gone");
        Alarms {
            file,
            kept: Mutex::new(kept),
            changed: Arc::new(Notify::new()),
        }
    }

    fn kept(&self) -> MutexGuard<'_, Vec<Kept>> {
        self.kept.lock().unwrap_or_else(|e| e.into_inner())
    }
}

impl Triggers {
    fn save_alarms(&self, kept: &[Kept]) -> Result<(), String> {
        write_kept(&self.alarms.file, &kept)
    }

    /// Sets an alarm of one of the app's time triggers.
    pub fn alarm_set(&self, app: &str, request: AlarmRequest) -> Result<Alarm, String> {
        let declared = self
            .catalogue
            .record(app)
            .is_some_and(|r| declares(&r, &request.trigger, "time"));
        if !declared {
            return Err(format!(
                "the manifest declares no time trigger \"{}\"",
                request.trigger
            ));
        }
        if request
            .every
            .is_some_and(|every| every == 0 || every > MOST_EVERY)
        {
            return Err(format!(
                "\"every\" is a whole number of minutes from 1 to {MOST_EVERY}"
            ));
        }
        let now = Utc::now();
        let at = match (&request.at, request.every) {
            (Some(at), _) => DateTime::parse_from_rfc3339(at)
                .map_err(|_| {
                    format!("\"at\" is not an ISO time with its offset, such as 2026-01-31T09:00:00Z: {at}")
                })?
                .with_timezone(&Utc),
            (None, Some(every)) => now + TimeDelta::minutes(i64::from(every)),
            (None, None) => return Err("an alarm names \"at\", \"every\" or both".into()),
        };
        if let Some(data) = &request.data {
            let size = serde_json::to_vec(data).map_err(|e| e.to_string())?.len();
            if size > DATA_BYTES {
                return Err("an alarm's \"data\" takes at most 4 KiB as JSON".into());
            }
        }
        let alarm = Alarm {
            id: random_hex(8),
            trigger: request.trigger,
            at: written(at),
            every: request.every,
            data: request.data,
        };
        let mut kept = self.alarms.kept();
        if kept.iter().filter(|k| k.app == app).count() >= MOST_ALARMS {
            return Err(format!("an app keeps at most {MOST_ALARMS} alarms"));
        }
        kept.push(Kept {
            app: app.to_string(),
            from: alarm.at.clone(),
            alarm: alarm.clone(),
        });
        self.save_alarms(&kept)?;
        drop(kept);
        self.alarms.changed.notify_one();
        Ok(alarm)
    }

    /// Clears one of the app's alarms; answers whether there was one.
    pub fn alarm_clear(&self, app: &str, id: &str) -> Result<bool, String> {
        let mut kept = self.alarms.kept();
        let before = kept.len();
        kept.retain(|k| !(k.app == app && k.alarm.id == id));
        if kept.len() == before {
            return Ok(false);
        }
        self.save_alarms(&kept)?;
        Ok(true)
    }

    /// The app's alarms, the soonest first.
    pub fn alarm_list(&self, app: &str) -> Vec<Alarm> {
        let mut alarms: Vec<Alarm> = self
            .alarms
            .kept()
            .iter()
            .filter(|k| k.app == app)
            .map(|k| k.alarm.clone())
            .collect();
        alarms.sort_by_key(|a| read(&a.at));
        alarms
    }

    /// Keeps the alarms of the apps and triggers `keep` names.
    pub(super) fn alarms_retain(&self, keep: impl Fn(&str, &str) -> bool) {
        let mut kept = self.alarms.kept();
        let before = kept.len();
        kept.retain(|k| keep(&k.app, &k.alarm.trigger));
        if kept.len() != before
            && let Err(e) = self.save_alarms(&kept)
        {
            self.log.write("triggers", ports::LogLevel::Error, &e);
        }
        drop(kept);
        self.alarms.changed.notify_one();
    }

    /// Fires the alarms that are due and whose apps can run, each once;
    /// answers how long the clock's task may wait before it reads the
    /// clock again.
    fn fire_alarms(&self) -> Duration {
        let now = Utc::now();
        let runnable = |app: &str| self.catalogue.runnable(app).is_none();
        let mut due = Vec::new();
        let mut kept = self.alarms.kept();
        kept.retain_mut(|k| {
            let Some(at) = read(&k.alarm.at) else {
                return false;
            };
            if at > now || !runnable(&k.app) {
                return true;
            }
            due.push(k.clone());
            match (k.alarm.every, read(&k.from)) {
                (Some(every), Some(from)) => {
                    k.alarm.at = written(next_on(from, every, now));
                    true
                }
                _ => false,
            }
        });
        if !due.is_empty()
            && let Err(e) = self.save_alarms(&kept)
        {
            self.log.write("triggers", ports::LogLevel::Error, &e);
        }
        let next = kept
            .iter()
            .filter(|k| runnable(&k.app))
            .filter_map(|k| read(&k.alarm.at))
            .min();
        drop(kept);
        for Kept { app, alarm, .. } in due {
            let data = AlarmFire {
                alarm: alarm.id,
                data: alarm.data,
            };
            match serde_json::to_value(data) {
                Ok(data) => self.deliver(&app, &alarm.trigger, "time", data),
                Err(e) => self.warn(&app, &format!("an alarm did not fire: {e}")),
            }
        }
        next.map_or(POLL, |next| {
            (next - now).to_std().unwrap_or(Duration::ZERO).min(POLL)
        })
    }

    /// Runs the alarms' clock: it fires what is due, then waits until the
    /// next alarm, a change, or the longest wait.
    pub(super) fn run_alarms(&self) {
        let me = self.me.clone();
        let changed = self.alarms.changed.clone();
        tokio::spawn(async move {
            loop {
                let Some(triggers) = me.upgrade() else {
                    return;
                };
                let wait = triggers.fire_alarms();
                drop(triggers);
                tokio::select! {
                    _ = tokio::time::sleep(wait) => {}
                    _ = changed.notified() => {}
                }
            }
        });
    }
}
