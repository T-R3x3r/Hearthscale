//! `hearthscale sandbox status|setup`: the fence's probe, both tries
//! printed, and the one elevated step that provisions the Windows sandbox
//! account and its network fence. Runs alone; a running daemon on the same
//! root is asked for its own report instead of probing a second time.

use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::Arc;

use authority::secrets::KeychainStore;
use axum::Router;
use contract::events::{AttachedHello, SandboxReport};
use contract::names::BOOTSTRAP_ACCOUNT;
use fence::{Fence, FenceOptions};
use hyper::Method;
use jshost::worker::Worker;
use tokio_util::sync::CancellationToken;
use toolkit::ids::random_hex;

use super::Outcome;
use super::attach::{Target, with_daemon};
use super::model::word;
use crate::discovery::read_discovery;
use crate::log::LocalLog;
use crate::paths::{deny_read_roots, worker_program};

/// The probe of this machine's fence with no daemon up: a listener of the
/// command's own answers the port try in the platform's place, and a
/// credential of its own the keychain try, so each try reaches something
/// outside the fence and proves the fence inside it, also on a data root
/// no daemon has started on.
async fn probe_alone(data_root: &Path) -> Result<SandboxReport, String> {
    let service = format!("hearthscale-probe ({})", data_root.display());
    let credential = KeychainStore::new(service.clone());
    credential
        .set(BOOTSTRAP_ACCOUNT, &random_hex(16))
        .map_err(|e| e.to_string())?;
    let report = probe_with(data_root, service).await;
    credential
        .delete(BOOTSTRAP_ACCOUNT)
        .map_err(|e| format!("the keychain did not let go of the probe's credential ({e})"))?;
    report
}

async fn probe_with(data_root: &Path, keychain_service: String) -> Result<SandboxReport, String> {
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let stand_in = CancellationToken::new();
    let stop = stand_in.clone();
    let served = tokio::spawn(async move {
        let answer = Router::new().fallback(|| async { "{}" });
        let _ = axum::serve(listener, answer)
            .with_graceful_shutdown(async move { stop.cancelled().await })
            .await;
    });
    let worker = worker_program().map_err(|e| e.to_string())?;
    let fence = Fence::new(FenceOptions {
        data_root: data_root.to_path_buf(),
        deny_read: deny_read_roots(data_root),
        app_data_dir: data_root.join("app-data"),
        keychain_service,
        daemon_port: port,
        host: Worker::probe(&worker),
        log: Arc::new(LocalLog::new(&data_root.join("logs"))),
    });
    let report = fence.probe().await;
    fence.close();
    stand_in.cancel();
    let _ = served.await;
    Ok(report)
}

pub async fn sandbox(data_root: PathBuf, verb: Option<String>) -> Outcome {
    match verb.as_deref() {
        Some("setup") => {
            let (cancelled, status) = fence::setup().await?;
            println!("{status}");
            return Ok(if cancelled {
                ExitCode::FAILURE
            } else {
                ExitCode::SUCCESS
            });
        }
        None | Some("status") => {}
        Some(_) => return Err("usage: hearthscale sandbox <status | setup>".into()),
    }
    let report = if read_discovery(&data_root).is_some() {
        with_daemon(&Target::local(data_root.clone()), |client| async move {
            let hello: AttachedHello = client.call(Method::GET, "/hello", None).await?;
            Ok(hello.sandbox)
        })
        .await?
    } else {
        probe_alone(&data_root).await?
    };
    println!(
        "keychain try: {}, port try: {}",
        word(&report.tries.keychain),
        word(&report.tries.port)
    );
    println!("{}", report.status);
    Ok(if report.enforced {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    })
}
