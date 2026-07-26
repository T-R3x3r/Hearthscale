//! Downloader behaviour, against a real socket.
//!
//! These run over loopback HTTP rather than a mocked client because the things
//! worth testing — `Range` handling, resume, atomic promotion — are all
//! properties of the conversation, not of our call sites.

mod support;

use std::path::Path;

use hearth_core::catalog::CatalogModel;
use hearth_core::download::{DownloadError, Downloader};
use support::{deterministic_body, sha256_hex, RangeSupport, TestServer};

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

#[tokio::test]
async fn reports_a_missing_object_as_a_status_error() {
    let dir = tempfile::tempdir().unwrap();
    // Nothing is listening on this port.
    let model = model("http://127.0.0.1:1/missing.gguf".into(), b"unused");

    let error = Downloader::new()
        .fetch(&model, dir.path(), &mut |_| {})
        .await
        .expect_err("a dead origin must not hang or panic");

    assert!(matches!(error, DownloadError::Http { .. }), "got {error:?}");
}
