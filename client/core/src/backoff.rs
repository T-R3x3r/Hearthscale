//! Exponential backoff with jitter.
//!
//! Shared by the two things that retry: the broker socket ([`crate::link`]) and
//! the model downloader ([`crate::download`]). It lived in `link` first, which
//! made the downloader look like it depended on socket code.
//!
//! The jitter is the part that matters. Every device on a broker is
//! disconnected by the same deploy at the same instant, and an unjittered
//! schedule would have all of them reconnect in the same millisecond, on every
//! attempt.

use std::time::Duration;

#[derive(Debug, Clone, Copy)]
pub struct BackoffConfig {
    pub initial: Duration,
    pub max: Duration,
    /// Multiplier per attempt.
    pub factor: u32,
}

impl Default for BackoffConfig {
    fn default() -> Self {
        Self {
            initial: Duration::from_secs(1),
            // The broker shares a container set with the marketing site, so an
            // ordinary site deploy drops every device at once
            // (`SHORTCUTS.md` §2.1). Capping at 30 s keeps a fleet's reconnect
            // storm spread out while still being back within half a minute.
            max: Duration::from_secs(30),
            factor: 2,
        }
    }
}

/// Exponential backoff with jitter.
///
/// The jitter is the part that matters: every device on a broker is
/// disconnected by the same deploy at the same instant, and an unjittered
/// schedule would have all of them reconnect in the same millisecond, on
/// every attempt.
#[derive(Debug)]
pub struct Backoff {
    config: BackoffConfig,
    attempt: u32,
}

impl Backoff {
    pub fn new(config: BackoffConfig) -> Self {
        Self { config, attempt: 0 }
    }

    pub fn attempt(&self) -> u32 {
        self.attempt
    }

    /// The un-jittered delay for the current attempt. Separated out so the
    /// schedule can be asserted without a random source.
    pub fn base_delay(&self) -> Duration {
        let factor = self.config.factor.max(1);
        let multiplier = factor.saturating_pow(self.attempt.min(16));
        self.config.initial.saturating_mul(multiplier).min(self.config.max)
    }

    pub fn next_delay(&mut self) -> Duration {
        let base = self.base_delay();
        self.attempt = self.attempt.saturating_add(1);

        // ±20%, and never below 100 ms.
        let jitter = rand::random_range(0.8..1.2);
        let jittered = base.mul_f64(jitter);
        jittered.max(Duration::from_millis(100))
    }

    /// Called after a connection succeeds, so the next outage starts fast again.
    pub fn reset(&mut self) {
        self.attempt = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config() -> BackoffConfig {
        BackoffConfig { initial: Duration::from_secs(1), max: Duration::from_secs(30), factor: 2 }
    }

    #[test]
    fn backoff_doubles_up_to_the_cap() {
        let mut backoff = Backoff::new(config());
        let expected = [1, 2, 4, 8, 16, 30, 30, 30].map(Duration::from_secs);

        for (attempt, want) in expected.into_iter().enumerate() {
            assert_eq!(backoff.base_delay(), want, "wrong delay at attempt {attempt}");
            backoff.next_delay();
        }
    }

    #[test]
    fn backoff_never_overflows() {
        let mut backoff = Backoff::new(config());
        for _ in 0..1_000 {
            let delay = backoff.next_delay();
            assert!(delay <= Duration::from_secs(36), "jittered cap exceeded: {delay:?}");
        }
    }

    #[test]
    fn jitter_spreads_reconnects_out() {
        // The property that keeps a fleet from stampeding the broker after a
        // deploy: two devices retrying at the same attempt must not agree.
        let mut backoff = Backoff::new(config());
        for _ in 0..4 {
            backoff.next_delay();
        }

        let samples: Vec<Duration> = (0..32).map(|_| Backoff::new(config()).next_delay()).collect();
        let unique = samples.iter().collect::<std::collections::HashSet<_>>().len();
        assert!(unique > 1, "delays are identical across devices: {samples:?}");

        for delay in samples {
            assert!(
                delay >= Duration::from_millis(800) && delay <= Duration::from_millis(1_200),
                "first delay outside ±20%: {delay:?}"
            );
        }
    }

    #[test]
    fn a_successful_session_resets_the_schedule() {
        let mut backoff = Backoff::new(config());
        for _ in 0..5 {
            backoff.next_delay();
        }
        assert_eq!(backoff.base_delay(), Duration::from_secs(30));

        backoff.reset();
        assert_eq!(backoff.base_delay(), Duration::from_secs(1));
    }
}
