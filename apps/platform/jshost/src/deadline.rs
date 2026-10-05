//! A time limit that stands still while what it covers waits on the
//! person: a card, or a call that waits for one.

use std::future::Future;
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};

use tokio::sync::watch;

struct Clock {
    spent: Duration,
    /// When the clock last ran on, while nothing holds it.
    since: Option<Instant>,
    holds: u32,
}

pub struct Deadline {
    limit: Duration,
    clock: Mutex<Clock>,
    changed: watch::Sender<u64>,
}

impl Deadline {
    pub fn new(ms: u64) -> Deadline {
        Deadline {
            limit: Duration::from_millis(ms),
            clock: Mutex::new(Clock {
                spent: Duration::ZERO,
                since: Some(Instant::now()),
                holds: 0,
            }),
            changed: watch::channel(0).0,
        }
    }

    pub fn ms(&self) -> u128 {
        self.limit.as_millis()
    }

    fn clock(&self) -> std::sync::MutexGuard<'_, Clock> {
        self.clock.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The time left, or none while something holds the clock.
    fn left(&self) -> Option<Duration> {
        let clock = self.clock();
        let since = clock.since?;
        Some(self.limit.saturating_sub(clock.spent + since.elapsed()))
    }

    fn hold_on(&self) {
        let mut clock = self.clock();
        if clock.holds == 0
            && let Some(since) = clock.since.take()
        {
            clock.spent += since.elapsed();
        }
        clock.holds += 1;
        drop(clock);
        self.changed.send_modify(|v| *v += 1);
    }

    fn let_go(&self) {
        let mut clock = self.clock();
        clock.holds = clock.holds.saturating_sub(1);
        if clock.holds == 0 {
            clock.since = Some(Instant::now());
        }
        drop(clock);
        self.changed.send_modify(|v| *v += 1);
    }

    /// Runs `work` with the clock standing still.
    pub async fn hold<T>(&self, work: impl Future<Output = T>) -> T {
        struct Held<'a>(&'a Deadline);
        impl Drop for Held<'_> {
            fn drop(&mut self) {
                self.0.let_go();
            }
        }
        self.hold_on();
        let _held = Held(self);
        work.await
    }

    /// Resolves once the limit is spent.
    pub async fn expired(&self) {
        let mut changed = self.changed.subscribe();
        loop {
            changed.borrow_and_update();
            match self.left() {
                Some(left) if left.is_zero() => return,
                Some(left) => {
                    tokio::select! {
                        () = tokio::time::sleep(left) => {}
                        _ = changed.changed() => {}
                    }
                }
                None => {
                    let _ = changed.changed().await;
                }
            }
        }
    }
}
