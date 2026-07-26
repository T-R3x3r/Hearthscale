//! Downloader behaviour, against a real socket.
//!
//! These run over loopback HTTP rather than a mocked client because the things
//! worth testing — `Range` handling, resume, atomic promotion — are all
//! properties of the conversation, not of our call sites.

mod support;

use std::path::Path;

use std::time::Duration;

use hearth_core::backoff::BackoffConfig;
use hearth_core::catalog::CatalogModel;
use hearth_core::download::{DownloadError, DownloadPolicy, Downloader};
use support::{deterministic_body, sha256_hex, FlakyServer, RangeSupport, TestServer};

fn model(url: String, body: &[u8]) -> CatalogModel {
    CatalogModel {
        id: "test-model".into(),
        name: "Test Model".into(),
        quant: "Q4_K_M".into(),
        context_length: 4096,
        size_bytes: body.len() as u64,
        sha256: sha256_hex(body),
        url,
        min_memory_bytes: 8 * 1024 * 1024 * 1024,
    }
}

fn part_path(dir: &Path) -> std::path::PathBuf {
    dir.join("test-model.gguf.part")
}

fn final_path(dir: &Path) -> std::path::PathBuf {
    dir.join("test-model.gguf")
}

#[tokio::test]
async fn downloads_verifies_and_promotes() {
    let body = deterministic_body(200_000);
    let server = TestServer::start(body.clone(), RangeSupport::Honour).await;
    let dir = tempfile::tempdir().unwrap();
    let model = model(server.url("/model.gguf"), &body);

    let mut seen = Vec::new();
    let path = Downloader::new()
        .fetch(&model, dir.path(), &mut |progress| seen.push(progress))
        .await
        .expect("download succeeds");

    assert_eq!(path, final_path(dir.path()));
    assert_eq!(std::fs::read(&path).unwrap(), body);
    assert!(!part_path(dir.path()).exists(), ".part must be gone once promoted");

    let last = seen.last().expect("progress was reported");
    assert_eq!(last.downloaded_bytes, body.len() as u64);
    assert_eq!(last.fraction(), 1.0);
}

#[tokio::test]
async fn resumes_from_a_partial_file() {
    let body = deterministic_body(200_000);
    let server = TestServer::start(body.clone(), RangeSupport::Honour).await;
    let dir = tempfile::tempdir().unwrap();
    let model = model(server.url("/model.gguf"), &body);

    // A previous run that stopped 50 000 bytes in.
    std::fs::write(part_path(dir.path()), &body[..50_000]).unwrap();

    Downloader::new()
        .fetch(&model, dir.path(), &mut |_| {})
        .await
        .expect("resumed download succeeds");

    assert_eq!(std::fs::read(final_path(dir.path())).unwrap(), body);
    assert_eq!(
        server.range_headers(),
        vec!["bytes=50000-".to_string()],
        "must ask for the remainder, not the whole file"
    );
}

#[tokio::test]
async fn restarts_when_the_server_ignores_range() {
    let body = deterministic_body(120_000);
    let server = TestServer::start(body.clone(), RangeSupport::Ignore).await;
    let dir = tempfile::tempdir().unwrap();
    let model = model(server.url("/model.gguf"), &body);

    std::fs::write(part_path(dir.path()), &body[..40_000]).unwrap();

    Downloader::new()
        .fetch(&model, dir.path(), &mut |_| {})
        .await
        .expect("falls back to a full download");

    // The bug this guards: appending a 200 response onto the existing .part
    // yields 160 000 bytes that pass no check but look plausible until load.
    assert_eq!(std::fs::read(final_path(dir.path())).unwrap(), body);
}

#[tokio::test]
async fn rejects_a_bad_checksum_and_discards_the_part() {
    let body = deterministic_body(80_000);
    let server = TestServer::start(body.clone(), RangeSupport::Honour).await;
    let dir = tempfile::tempdir().unwrap();

    let mut model = model(server.url("/model.gguf"), &body);
    model.sha256 = "0".repeat(64);

    let error = Downloader::new()
        .fetch(&model, dir.path(), &mut |_| {})
        .await
        .expect_err("a wrong checksum must fail");

    assert!(matches!(error, DownloadError::ChecksumMismatch { .. }), "got {error:?}");
    assert!(!final_path(dir.path()).exists(), "a failed download must not be promoted");
    assert!(
        !part_path(dir.path()).exists(),
        "keeping the bad .part would make every retry resume from it"
    );
}

#[tokio::test]
async fn rejects_a_truncated_file() {
    let body = deterministic_body(80_000);
    let server = TestServer::start(body.clone(), RangeSupport::Honour).await;
    let dir = tempfile::tempdir().unwrap();

    let mut model = model(server.url("/model.gguf"), &body);
    model.size_bytes = body.len() as u64 + 1_000;

    let error = Downloader::new()
        .fetch(&model, dir.path(), &mut |_| {})
        .await
        .expect_err("a short file must fail");

    assert!(matches!(error, DownloadError::SizeMismatch { .. }), "got {error:?}");
}

#[tokio::test]
async fn skips_a_model_that_is_already_present() {
    let body = deterministic_body(50_000);
    let server = TestServer::start(body.clone(), RangeSupport::Honour).await;
    let dir = tempfile::tempdir().unwrap();
    let model = model(server.url("/model.gguf"), &body);

    std::fs::write(final_path(dir.path()), &body).unwrap();

    let mut seen = Vec::new();
    Downloader::new()
        .fetch(&model, dir.path(), &mut |progress| seen.push(progress))
        .await
        .expect("an existing model is a no-op");

    assert_eq!(server.request_count(), 0, "must not re-fetch weights already on disk");
    assert_eq!(seen.last().unwrap().fraction(), 1.0, "UI still needs to be told it is done");
}

#[tokio::test]
async fn discards_a_part_that_is_already_too_long() {
    let body = deterministic_body(60_000);
    let server = TestServer::start(body.clone(), RangeSupport::Honour).await;
    let dir = tempfile::tempdir().unwrap();
    let model = model(server.url("/model.gguf"), &body);

    // Evidence of a changed upstream file. Resuming from here can only fail.
    std::fs::write(part_path(dir.path()), deterministic_body(90_000)).unwrap();

    Downloader::new()
        .fetch(&model, dir.path(), &mut |_| {})
        .await
        .expect("starts over rather than resuming");

    assert_eq!(std::fs::read(final_path(dir.path())).unwrap(), body);
    assert!(server.range_headers().is_empty(), "an over-long part is not resumable");
}

/// A dead origin is retried — a refused connection looks the same as a network
/// blip — and then reported as having run out of attempts rather than hanging.
#[tokio::test]
async fn a_dead_origin_is_retried_then_reported() {
    let dir = tempfile::tempdir().unwrap();
    // Nothing is listening on this port.
    let model = model("http://127.0.0.1:1/missing.gguf".into(), b"unused");

    let error = Downloader::new()
        .with_policy(fast_policy())
        .fetch(&model, dir.path(), &mut |_| {})
        .await
        .expect_err("a dead origin must not hang or panic");

    match error {
        DownloadError::Exhausted { attempts, last, .. } => {
            assert_eq!(attempts, 3);
            assert!(matches!(*last, DownloadError::Http { .. }), "got {last:?}");
        }
        other => panic!("expected Exhausted wrapping Http, got {other:?}"),
    }
}

// ---------- Retry and stall recovery (SHORTCUTS §8.6, §8.6b) ----------

/// The failure that actually happened, in miniature: the transfer drops
/// part-way and nothing calls it again. The resume machinery was already
/// correct; only the loop was missing.
#[tokio::test]
async fn a_dropped_connection_is_retried_and_resumed() {
    let body = deterministic_body(150_000);
    let server = FlakyServer::start(body.clone(), 2).await; // first two attempts die early
    let dir = tempfile::tempdir().unwrap();
    let model = model(server.url("/model.gguf"), &body);

    let mut attempts_seen = 0;
    let path = Downloader::new()
        .with_policy(fast_policy())
        .fetch(&model, dir.path(), &mut |p| attempts_seen = attempts_seen.max(p.attempt))
        .await
        .expect("a flaky origin should still produce the file");

    assert_eq!(std::fs::read(&path).unwrap(), body, "the stitched file must be byte-correct");
    assert_eq!(server.request_count(), 3, "two failures then a success");
    assert!(attempts_seen > 0, "progress should report which attempt it is on");

    // The point of retrying: each attempt continues rather than starting over.
    let ranges = server.range_headers();
    assert_eq!(ranges.len(), 2, "attempts after the first must resume: {ranges:?}");
    assert!(ranges.iter().all(|r| r != "bytes=0-"), "resumed from the start: {ranges:?}");
}

/// A stall is not a drop: the socket stays open and simply goes quiet, so
/// without a per-chunk deadline this waits forever and the user sees a frozen
/// progress bar with no error.
#[tokio::test]
async fn a_stalled_transfer_times_out_and_is_retried() {
    let body = deterministic_body(80_000);
    let addr = support::start_stalling_server(body.clone()).await;
    let dir = tempfile::tempdir().unwrap();
    let model = model(format!("http://{addr}/model.gguf"), &body);

    let policy = DownloadPolicy {
        max_attempts: 2,
        idle_timeout: Duration::from_millis(300),
        backoff: BackoffConfig {
            initial: Duration::from_millis(10),
            max: Duration::from_millis(20),
            factor: 2,
        },
    };

    let started = std::time::Instant::now();
    let error = Downloader::new()
        .with_policy(policy)
        .fetch(&model, dir.path(), &mut |_| {})
        .await
        .expect_err("a server that never speaks again must not hang");

    // Bounded by the idle timeout, not by the absence of one.
    assert!(started.elapsed() < Duration::from_secs(10), "took {:?}", started.elapsed());
    match error {
        DownloadError::Exhausted { last, attempts, .. } => {
            assert_eq!(attempts, 2);
            assert!(matches!(*last, DownloadError::Stalled { .. }), "got {last:?}");
        }
        other => panic!("expected Exhausted wrapping Stalled, got {other:?}"),
    }
}

/// Retrying a 404 just delays the real message.
#[tokio::test]
async fn a_permanent_failure_is_not_retried() {
    let addr = support::start_failing_server("HTTP/1.1 404 Not Found", "no such object").await;
    let dir = tempfile::tempdir().unwrap();
    let model = model(format!("http://{addr}/missing.gguf"), b"unused");

    let error = Downloader::new()
        .with_policy(fast_policy())
        .fetch(&model, dir.path(), &mut |_| {})
        .await
        .expect_err("a 404 must fail");

    assert!(
        matches!(error, DownloadError::Status { status: 404, .. }),
        "a 404 should surface as itself, not as Exhausted: {error:?}"
    );
}

/// Giving up has to happen eventually, and say so clearly.
#[tokio::test]
async fn it_gives_up_after_the_attempt_budget() {
    let body = deterministic_body(90_000);
    let server = FlakyServer::start(body.clone(), 99).await; // never succeeds
    let dir = tempfile::tempdir().unwrap();
    let model = model(server.url("/model.gguf"), &body);

    let error = Downloader::new()
        .with_policy(fast_policy())
        .fetch(&model, dir.path(), &mut |_| {})
        .await
        .expect_err("an origin that always drops must eventually fail");

    match error {
        DownloadError::Exhausted { attempts, .. } => assert_eq!(attempts, 3),
        other => panic!("expected Exhausted, got {other:?}"),
    }
    assert_eq!(server.request_count(), 3, "exactly the budget, no more");
}

/// Short delays so the tests are quick; the shipped defaults are minutes.
fn fast_policy() -> DownloadPolicy {
    DownloadPolicy {
        max_attempts: 3,
        idle_timeout: Duration::from_secs(5),
        backoff: BackoffConfig {
            initial: Duration::from_millis(10),
            max: Duration::from_millis(50),
            factor: 2,
        },
    }
}
