//! Fetching model weights: resumable, verified, and safe to interrupt.
//!
//! A 5 GB download over a home connection will be interrupted — by sleep, by
//! Wi-Fi, by the user quitting. Three properties make that survivable:
//!
//! 1. Bytes land in `<model>.gguf.part`, and the real filename only ever
//!    appears via `rename` **after** verification. A `.gguf` in the models
//!    directory is therefore always complete and always correct, so nothing
//!    downstream needs to re-check it.
//! 2. A restart resumes with `Range` from wherever the `.part` stopped.
//! 3. The SHA-256 in the catalog is checked before promotion. A resumed
//!    transfer that stitched together two different upstream files fails here
//!    rather than at `llama-server` load time, where the error would be
//!    "invalid GGUF magic" and mean nothing to anyone.
//! 4. **It retries by itself.** Resuming only helps if something calls it a
//!    second time. Fetching Qwen3-14B on 2026-07-26 died at 90% with a
//!    transport error, and a manual re-run finished in seconds — all the
//!    expensive machinery worked and only the loop was missing
//!    (`SHORTCUTS.md` §8.6b). A stall is treated the same way: no bytes for
//!    `idle_timeout` ends the attempt so the retry can resume it, rather than
//!    hanging forever on a connection that will never speak again (§8.6).

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use tokio::fs;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

use crate::backoff::{Backoff, BackoffConfig};
use crate::catalog::CatalogModel;

#[derive(Debug, thiserror::Error)]
pub enum DownloadError {
    #[error("http error fetching {url}: {source}")]
    Http { url: String, source: reqwest::Error },
    #[error("unexpected status {status} fetching {url}")]
    Status { url: String, status: u16 },
    #[error("io error on {path}: {source}")]
    Io { path: PathBuf, source: std::io::Error },
    #[error("{id} downloaded {actual} bytes, catalog says {expected}")]
    SizeMismatch { id: String, expected: u64, actual: u64 },
    #[error("{id} failed checksum: expected {expected}, got {actual}")]
    ChecksumMismatch { id: String, expected: String, actual: String },
    #[error("{url} sent no data for {after:?}")]
    Stalled { url: String, after: std::time::Duration },
    #[error("giving up on {url} after {attempts} attempts; last error: {last}")]
    Exhausted { url: String, attempts: u32, last: Box<DownloadError> },
}

impl DownloadError {
    /// Is another attempt worth making?
    ///
    /// Deliberately narrow. A dropped connection, a stall, a 5xx or a 429 are
    /// all "the network or the origin is having a moment". A 404 is not, and
    /// neither is a full disk — retrying those just delays the real message.
    ///
    /// Checksum and size failures are excluded on purpose. `verify` deletes the
    /// `.part`, so a retry would re-download the whole file from scratch; for a
    /// 9 GB model that is a very expensive way to repeat a failure that usually
    /// means the upstream file changed.
    fn is_retryable(&self) -> bool {
        match self {
            Self::Http { .. } | Self::Stalled { .. } => true,
            Self::Status { status, .. } => *status >= 500 || *status == 429,
            Self::Io { .. }
            | Self::SizeMismatch { .. }
            | Self::ChecksumMismatch { .. }
            | Self::Exhausted { .. } => false,
        }
    }
}

/// Emitted often enough to animate a progress bar; the caller decides how to
/// throttle it for a UI.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DownloadProgress {
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    /// 0 on the first try. Non-zero means the transfer dropped and resumed, so
    /// a UI can say "reconnecting" instead of appearing to stall.
    pub attempt: u32,
    /// Smoothed transfer rate. `0` until there is enough of a sample to mean
    /// anything, which a UI should render as nothing rather than as "0 B/s".
    pub bytes_per_second: u64,
}

impl DownloadProgress {
    pub fn fraction(&self) -> f64 {
        if self.total_bytes == 0 {
            return 0.0;
        }
        (self.downloaded_bytes as f64 / self.total_bytes as f64).clamp(0.0, 1.0)
    }

    /// Seconds left at the current rate, or `None` while the rate is unknown
    /// or the transfer is done.
    pub fn eta_seconds(&self) -> Option<u64> {
        let remaining = self.total_bytes.checked_sub(self.downloaded_bytes)?;
        if remaining == 0 || self.bytes_per_second == 0 {
            return None;
        }
        Some(remaining / self.bytes_per_second)
    }
}

/// Turns a running byte count into a rate a human can read.
///
/// Two obvious approaches both read badly. Bytes-since-the-last-chunk swings
/// between zero and enormous, because chunks arrive in bursts and a progress
/// bar updating per chunk would show noise. Total-bytes-over-total-elapsed is
/// stable but stale: after a connection halves in speed it takes minutes to
/// reflect it, so the number is confidently wrong exactly when the user is
/// looking at it to decide whether something is stuck.
///
/// So: sample on a fixed interval and smooth with an exponential moving
/// average. The interval keeps the divisor meaningful, and the average tracks
/// a real change within a few seconds without chasing every burst.
///
/// One of these lives per attempt, so a resume starts a fresh measurement
/// rather than averaging across the gap where nothing was transferring.
#[derive(Debug)]
struct RateMeter {
    last_sample: Instant,
    bytes_at_last_sample: u64,
    /// `None` until a full interval has been measured. That is also what makes
    /// the rate 0 for the first half-second of a transfer — a "0 B/s" on
    /// screen while it spins up looks like a failure to start.
    smoothed: Option<f64>,
}

impl RateMeter {
    /// Long enough that a burst of chunks does not produce a wild divisor,
    /// short enough that the first number appears while the user is still
    /// looking at the screen.
    const SAMPLE_EVERY: Duration = Duration::from_millis(500);
    /// Weight on the newest sample. Reacts to a genuine change in a handful of
    /// samples while still ignoring one anomalous burst.
    const ALPHA: f64 = 0.3;

    fn new(bytes_already_present: u64) -> Self {
        Self::new_at(bytes_already_present, Instant::now())
    }

    fn new_at(bytes_already_present: u64, now: Instant) -> Self {
        Self { last_sample: now, bytes_at_last_sample: bytes_already_present, smoothed: None }
    }

    /// Feed the running total; get back the current rate in bytes per second.
    fn update(&mut self, downloaded_bytes: u64) -> u64 {
        self.update_at(downloaded_bytes, Instant::now())
    }

    /// The clock is a parameter so the smoothing can be tested against exact
    /// intervals instead of by sleeping, which is both slow and flaky on a
    /// loaded machine.
    fn update_at(&mut self, downloaded_bytes: u64, now: Instant) -> u64 {
        let elapsed = now.duration_since(self.last_sample);
        if elapsed < Self::SAMPLE_EVERY {
            return self.rate();
        }

        // Saturating because a restarted attempt can hand back a smaller total
        // than the previous one — that is a reset, not negative throughput.
        let delta = downloaded_bytes.saturating_sub(self.bytes_at_last_sample);
        let sample = delta as f64 / elapsed.as_secs_f64();
        self.smoothed = Some(match self.smoothed {
            Some(previous) => Self::ALPHA * sample + (1.0 - Self::ALPHA) * previous,
            None => sample,
        });
        self.last_sample = now;
        self.bytes_at_last_sample = downloaded_bytes;
        self.rate()
    }

    fn rate(&self) -> u64 {
        self.smoothed.map(|rate| rate.max(0.0) as u64).unwrap_or(0)
    }
}

/// How hard to try before giving up.
#[derive(Debug, Clone, Copy)]
pub struct DownloadPolicy {
    /// Consecutive failed attempts before surfacing the error.
    pub max_attempts: u32,
    /// No bytes for this long ends the attempt. Not a total timeout — a 9 GB
    /// download is legitimately long, and capping the whole transfer would
    /// punish a slow connection for being slow.
    pub idle_timeout: Duration,
    pub backoff: BackoffConfig,
}

impl Default for DownloadPolicy {
    fn default() -> Self {
        Self {
            // Enough to ride out a flaky few minutes; few enough that a
            // genuinely dead origin is reported rather than retried all day.
            max_attempts: 6,
            idle_timeout: Duration::from_secs(60),
            backoff: BackoffConfig::default(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct Downloader {
    client: reqwest::Client,
    policy: DownloadPolicy,
}

impl Default for Downloader {
    fn default() -> Self {
        Self::new()
    }
}

impl Downloader {
    pub fn new() -> Self {
        Self { client: reqwest::Client::new(), policy: DownloadPolicy::default() }
    }

    pub fn with_client(client: reqwest::Client) -> Self {
        Self { client, policy: DownloadPolicy::default() }
    }

    pub fn with_policy(mut self, policy: DownloadPolicy) -> Self {
        self.policy = policy;
        self
    }

    /// Where a model's weights live once complete.
    pub fn destination(models_dir: &Path, model: &CatalogModel) -> PathBuf {
        models_dir.join(model.file_name())
    }

    /// Download `model` into `models_dir`, resuming any partial transfer.
    ///
    /// Returns immediately if the model is already present: the file's mere
    /// existence is the proof, because nothing else can create it (see the
    /// module docs).
    pub async fn fetch(
        &self,
        model: &CatalogModel,
        models_dir: &Path,
        on_progress: &mut (dyn FnMut(DownloadProgress) + Send),
    ) -> Result<PathBuf, DownloadError> {
        let final_path = Self::destination(models_dir, model);
        if fs::try_exists(&final_path).await.unwrap_or(false) {
            on_progress(DownloadProgress {
                downloaded_bytes: model.size_bytes,
                total_bytes: model.size_bytes,
                attempt: 0,
                // Nothing was transferred, so there is no rate to report.
                bytes_per_second: 0,
            });
            return Ok(final_path);
        }

        fs::create_dir_all(models_dir)
            .await
            .map_err(|source| DownloadError::Io { path: models_dir.to_owned(), source })?;

        let part_path = final_path.with_extension("gguf.part");
        let mut backoff = Backoff::new(self.policy.backoff);

        for attempt in 0..self.policy.max_attempts {
            // Re-read the `.part` each time: the point of retrying is to pick
            // up from wherever the last attempt got to, so progress survives
            // even when several attempts in a row drop early.
            let already = match fs::metadata(&part_path).await {
                Ok(meta) => meta.len(),
                Err(_) => 0,
            };

            // A `.part` at or past the full size is not resumable — it is
            // evidence of a changed upstream file or a corrupt local one. Start
            // over rather than try to reason about it.
            let resume_from = if already >= model.size_bytes { 0 } else { already };
            if resume_from == 0 && already > 0 {
                fs::remove_file(&part_path)
                    .await
                    .map_err(|source| DownloadError::Io { path: part_path.clone(), source })?;
            }

            match self.stream_to_part(model, &part_path, resume_from, attempt, on_progress).await {
                Ok(()) => break,
                Err(error) => {
                    let last = attempt + 1 == self.policy.max_attempts;
                    if last || !error.is_retryable() {
                        return Err(if error.is_retryable() {
                            DownloadError::Exhausted {
                                url: model.url.clone(),
                                attempts: self.policy.max_attempts,
                                last: Box::new(error),
                            }
                        } else {
                            error
                        });
                    }
                    tracing::warn!(%error, attempt = attempt + 1, "download attempt failed; resuming");
                    tokio::time::sleep(backoff.next_delay()).await;
                }
            }
        }

        self.verify(model, &part_path).await?;

        // Atomic within a filesystem: no observer ever sees a partial .gguf.
        fs::rename(&part_path, &final_path)
            .await
            .map_err(|source| DownloadError::Io { path: final_path.clone(), source })?;

        Ok(final_path)
    }

    async fn stream_to_part(
        &self,
        model: &CatalogModel,
        part_path: &Path,
        resume_from: u64,
        attempt: u32,
        on_progress: &mut (dyn FnMut(DownloadProgress) + Send),
    ) -> Result<(), DownloadError> {
        let mut request = self.client.get(&model.url);
        if resume_from > 0 {
            request = request.header(reqwest::header::RANGE, format!("bytes={resume_from}-"));
        }

        let response = request
            .send()
            .await
            .map_err(|source| DownloadError::Http { url: model.url.clone(), source })?;

        let status = response.status();
        if !status.is_success() {
            return Err(DownloadError::Status { url: model.url.clone(), status: status.as_u16() });
        }

        // Asking to resume and getting 200 means the server ignored the range
        // — Hugging Face honours it, but a proxy in front of a corporate
        // network may not. Appending to the .part would corrupt it, so restart.
        let appending = resume_from > 0 && status == reqwest::StatusCode::PARTIAL_CONTENT;
        let mut written = if appending { resume_from } else { 0 };

        let mut file = if appending {
            fs::OpenOptions::new()
                .append(true)
                .open(part_path)
                .await
                .map_err(|source| DownloadError::Io { path: part_path.to_owned(), source })?
        } else {
            fs::File::create(part_path)
                .await
                .map_err(|source| DownloadError::Io { path: part_path.to_owned(), source })?
        };

        // Seeded with what is already on disk so a resumed transfer does not
        // count the bytes it inherited as throughput.
        let mut meter = RateMeter::new(written);

        on_progress(DownloadProgress {
            downloaded_bytes: written,
            total_bytes: model.size_bytes,
            attempt,
            bytes_per_second: 0,
        });

        let mut stream = response.bytes_stream();
        loop {
            // Bounded per chunk, not per transfer: an origin that stops sending
            // mid-file otherwise leaves this awaiting forever, which the user
            // reads as a frozen progress bar with no error and no retry.
            let next = tokio::time::timeout(self.policy.idle_timeout, stream.next()).await;
            let chunk = match next {
                Ok(Some(chunk)) => chunk
                    .map_err(|source| DownloadError::Http { url: model.url.clone(), source })?,
                Ok(None) => break,
                Err(_) => {
                    return Err(DownloadError::Stalled {
                        url: model.url.clone(),
                        after: self.policy.idle_timeout,
                    })
                }
            };

            file.write_all(&chunk)
                .await
                .map_err(|source| DownloadError::Io { path: part_path.to_owned(), source })?;
            written += chunk.len() as u64;
            on_progress(DownloadProgress {
                downloaded_bytes: written,
                total_bytes: model.size_bytes,
                attempt,
                bytes_per_second: meter.update(written),
            });
        }

        file.flush()
            .await
            .map_err(|source| DownloadError::Io { path: part_path.to_owned(), source })?;

        Ok(())
    }

    /// Size first (cheap, and catches the common truncation), then the hash.
    ///
    /// The `.part` is deleted on failure. Keeping it would make the next
    /// attempt resume from a file already known to be wrong, which never
    /// recovers.
    async fn verify(&self, model: &CatalogModel, part_path: &Path) -> Result<(), DownloadError> {
        let discard = |err: DownloadError| async move {
            let _ = fs::remove_file(part_path).await;
            err
        };

        let actual_size = match fs::metadata(part_path).await {
            Ok(meta) => meta.len(),
            Err(source) => {
                return Err(DownloadError::Io { path: part_path.to_owned(), source });
            }
        };
        if actual_size != model.size_bytes {
            return Err(discard(DownloadError::SizeMismatch {
                id: model.id.clone(),
                expected: model.size_bytes,
                actual: actual_size,
            })
            .await);
        }

        let actual_hash = sha256_file(part_path).await?;
        if actual_hash != model.sha256 {
            return Err(discard(DownloadError::ChecksumMismatch {
                id: model.id.clone(),
                expected: model.sha256.clone(),
                actual: actual_hash,
            })
            .await);
        }

        Ok(())
    }
}

/// Streamed in 1 MiB chunks — these files do not fit in memory twice.
pub async fn sha256_file(path: &Path) -> Result<String, DownloadError> {
    let mut file = fs::File::open(path)
        .await
        .map_err(|source| DownloadError::Io { path: path.to_owned(), source })?;

    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 1024 * 1024];
    loop {
        let read = file
            .read(&mut buffer)
            .await
            .map_err(|source| DownloadError::Io { path: path.to_owned(), source })?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }

    Ok(hex::encode(hasher.finalize()))
}

#[cfg(test)]
mod tests {
    use super::*;

    const MIB: u64 = 1024 * 1024;

    /// The first half-second reports nothing rather than zero, so a UI can
    /// show "starting" instead of a rate that looks like a stall.
    #[test]
    fn no_rate_until_a_full_interval_has_passed() {
        let start = Instant::now();
        let mut meter = RateMeter::new_at(0, start);

        assert_eq!(meter.update_at(4 * MIB, start + Duration::from_millis(100)), 0);
        assert_eq!(meter.update_at(8 * MIB, start + Duration::from_millis(499)), 0);
        assert!(meter.update_at(10 * MIB, start + Duration::from_millis(500)) > 0);
    }

    #[test]
    fn reports_a_steady_rate_for_a_steady_transfer() {
        let start = Instant::now();
        let mut meter = RateMeter::new_at(0, start);

        // 10 MiB/s, sampled every second for five seconds.
        let mut rate = 0;
        for second in 1..=5 {
            rate = meter.update_at(second * 10 * MIB, start + Duration::from_secs(second));
        }

        let observed = rate as f64 / MIB as f64;
        assert!((observed - 10.0).abs() < 0.5, "expected ~10 MiB/s, got {observed:.2}");
    }

    /// The whole reason for smoothing rather than dividing totals: a
    /// connection that halves should be visible in seconds, not minutes.
    #[test]
    fn tracks_a_real_slowdown_within_a_few_samples() {
        let start = Instant::now();
        let mut meter = RateMeter::new_at(0, start);

        let mut total = 0;
        for second in 1..=5 {
            total = second * 20 * MIB;
            meter.update_at(total, start + Duration::from_secs(second));
        }

        let mut rate = 0;
        for second in 6..=12 {
            total += 5 * MIB;
            rate = meter.update_at(total, start + Duration::from_secs(second));
        }

        let observed = rate as f64 / MIB as f64;
        assert!(observed < 8.0, "should have converged towards 5 MiB/s, still at {observed:.2}");
    }

    /// A resumed attempt seeds the meter with the bytes already on disk. Those
    /// were not transferred now, and counting them would report a rate several
    /// hundred times the real one at the exact moment the user is wondering
    /// whether the resume worked.
    #[test]
    fn inherited_bytes_are_not_counted_as_throughput() {
        let start = Instant::now();
        let mut meter = RateMeter::new_at(900 * MIB, start);

        let rate = meter.update_at(910 * MIB, start + Duration::from_secs(1));

        let observed = rate as f64 / MIB as f64;
        assert!((observed - 10.0).abs() < 0.5, "expected ~10 MiB/s, got {observed:.2}");
    }

    /// A restarted attempt can hand back a smaller total than the last one.
    #[test]
    fn a_reset_total_does_not_produce_a_nonsense_rate() {
        let start = Instant::now();
        let mut meter = RateMeter::new_at(0, start);

        meter.update_at(500 * MIB, start + Duration::from_secs(1));
        let rate = meter.update_at(10 * MIB, start + Duration::from_secs(2));

        assert!(rate < 500 * MIB, "a backwards total must not read as throughput");
    }

    #[test]
    fn eta_is_withheld_until_there_is_a_rate() {
        let unknown = DownloadProgress {
            downloaded_bytes: MIB,
            total_bytes: 100 * MIB,
            attempt: 0,
            bytes_per_second: 0,
        };
        assert_eq!(unknown.eta_seconds(), None);

        let known = DownloadProgress { bytes_per_second: 10 * MIB, ..unknown };
        assert_eq!(known.eta_seconds(), Some(9));

        let done = DownloadProgress { downloaded_bytes: 100 * MIB, ..known };
        assert_eq!(done.eta_seconds(), None);
    }
}
