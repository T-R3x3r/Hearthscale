//! `hearthscale doctor`: the daemon and what it holds, in the window's
//! words: the listener, the live attachments, every app and its state, the
//! providers and what each kind runs on, this machine's engine, and the
//! one problem a data root can have on its own. Each check that reaches
//! another program ends at a wall, and a check that did not answer says so.

use std::future::Future;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::time::Duration;

use contract::app::AppRecord;
use contract::events::AttachedHello;
use contract::models::ModelsAnswer;
use hyper::Method;
use models::{LOOPBACK_PORT, read_inference_token};
use net::http::{client, request};
use serde::Deserialize;
use serde::de::DeserializeOwned;

use super::Outcome;
use super::attach::{Target, attach};
use super::client::Client;
use super::model::{choice_words, word};
use crate::paths::inference_data_root;

/// How long each check that reaches another program may take: the daemon
/// gives a provider five seconds to answer, and reaches them all at once.
const CHECK_WALL: Duration = Duration::from_secs(10);

/// One check under the wall; `unanswered` names the check that did not
/// answer within it.
async fn bounded<T>(
    unanswered: &str,
    check: impl Future<Output = Result<T, String>>,
) -> Result<T, String> {
    tokio::time::timeout(CHECK_WALL, check)
        .await
        .unwrap_or_else(|_| Err(format!("{unanswered} within {} s", CHECK_WALL.as_secs())))
}

/// One `GET` of the daemon under the wall.
async fn get<T: DeserializeOwned>(client: &Client, path: &str) -> Result<T, String> {
    bounded(&format!("the daemon did not answer GET {path}"), async {
        client
            .call(Method::GET, path, None)
            .await
            .map_err(String::from)
    })
    .await
}

/// One engine of `GET /control/health` on this machine's Server.
#[derive(Deserialize)]
struct EngineState {
    name: String,
    version: String,
    state: String,
    reason: Option<String>,
}

/// `GET /control/health`: the Server's version and its engines.
#[derive(Deserialize)]
struct HealthStatus {
    version: String,
    engines: Vec<EngineState>,
}

/// The Server's refusal body: `{ error: { message } }`.
#[derive(Deserialize)]
struct InferenceError {
    error: Option<InferenceMessage>,
}

#[derive(Deserialize)]
struct InferenceMessage {
    message: Option<String>,
}

/// The words a data root inside a synced folder is told by.
fn synced(data_root: &Path) -> bool {
    let shown = data_root.to_string_lossy().to_lowercase();
    ["dropbox", "onedrive", "google drive", "icloud"]
        .iter()
        .any(|name| shown.contains(name))
}

pub async fn doctor(data_root: PathBuf) -> Outcome {
    let attached = bounded(
        &format!("the daemon named in {} did not answer", data_root.display()),
        attach(&Target::local(data_root.clone())),
    )
    .await?;
    let outcome = report(&attached.client, &attached.url, &data_root).await;
    let _ = tokio::time::timeout(CHECK_WALL, attached.detach()).await;
    outcome
}

async fn report(client: &Client, url: &str, root: &Path) -> Outcome {
    let hello: AttachedHello = get(client, "/hello").await?;
    println!(
        "daemon {url}: api {}, seq {}, {} running",
        hello.hello.api,
        hello.seq,
        hello.running.len()
    );
    let sandbox = &hello.sandbox;
    println!(
        "fence: {}, keychain {}, port {}, {}",
        if sandbox.enforced {
            "enforced"
        } else {
            "not enforced"
        },
        word(&sandbox.tries.keychain),
        word(&sandbox.tries.port),
        sandbox.status
    );
    for attachment in &hello.attachments {
        println!(
            "attachment {}: commands {}",
            attachment.id, attachment.commands
        );
    }
    for environment in &hello.environments {
        let e = &environment.enforces;
        let reason = match e.reason.as_deref() {
            Some(reason) if !reason.is_empty() => format!(", {reason}"),
            _ => String::new(),
        };
        println!(
            "environment {}: files {}, network {}, children {}, listen {}{reason}",
            word(&environment.kind),
            e.files,
            e.network,
            e.children,
            e.listen
        );
    }
    let apps: Vec<AppRecord> = get(client, "/apps").await?;
    for app in &apps {
        let reason = app.reason.as_deref().filter(|r| !r.is_empty());
        let availability = if app.available {
            "available".to_string()
        } else {
            format!(
                "unavailable, {}",
                app.reason.as_deref().unwrap_or("undefined")
            )
        };
        let extra = match reason {
            Some(reason) if app.available => format!(", {reason}"),
            _ => String::new(),
        };
        let named = match app.manifest.version.as_str() {
            "" => app.id.clone(),
            version => format!("{}@{version}", app.id),
        };
        println!("{named}: {}, {availability}{extra}", word(&app.state));
    }
    let models: ModelsAnswer = get(client, "/models").await?;
    for provider in &models.providers {
        let count = models
            .cards
            .iter()
            .filter(|c| c.provider == provider.id)
            .count();
        let message = match provider.message.as_deref() {
            Some(message) if !message.is_empty() => format!(", {message}"),
            _ => String::new(),
        };
        println!(
            "provider {}: {}, {}, {count} cards{message}",
            provider.id,
            word(&provider.kind),
            word(&provider.status)
        );
    }
    for role in models.effective.0.keys() {
        println!("{role}: {}", choice_words(&models, role));
    }
    println!("{}", engine_line().await);
    if synced(root) {
        println!(
            "PROBLEM the data root {} sits inside a synced folder",
            root.display()
        );
        return Ok(ExitCode::FAILURE);
    }
    Ok(ExitCode::SUCCESS)
}

/// This machine's engine daemon: its version, each engine's state, and
/// where its log is.
async fn engine_line() -> String {
    let root = match inference_data_root() {
        Ok(root) => root,
        Err(e) => return format!("engine hearthd not answering ({e})"),
    };
    let log = root.join("logs").join("hearthd.log");
    let log = log.display();
    match bounded("no answer", health(&root)).await {
        Ok(Ok(health)) => {
            let engines: Vec<String> = health
                .engines
                .iter()
                .map(|e| {
                    let reason = match e.reason.as_deref() {
                        Some(reason) if !reason.is_empty() => format!(" ({reason})"),
                        _ => String::new(),
                    };
                    format!("{} {} {}{reason}", e.name, e.version, e.state)
                })
                .collect();
            format!(
                "engine hearthd {}: {}; log {log}",
                health.version,
                engines.join(", ")
            )
        }
        Ok(Err((status, said))) => {
            let said = said.map(|s| format!(": {s}")).unwrap_or_default();
            format!("engine hearthd answered HTTP {status}{said}; log {log}")
        }
        Err(e) => format!("engine hearthd not answering ({e}); log {log}"),
    }
}

/// The Server's health, or its refusal's status and words, or why it did
/// not answer: a request that got no answer fails in the words of Node's
/// fetch.
async fn health(root: &Path) -> Result<Result<HealthStatus, (u16, Option<String>)>, String> {
    let token = read_inference_token(root)?;
    let http = client()?;
    let answer = request(
        &http,
        Method::GET,
        &format!("http://127.0.0.1:{LOOPBACK_PORT}/control/health"),
        &[("authorization", format!("Bearer {token}"))],
        None,
    )
    .await
    .map_err(|_| "fetch failed".to_string())?;
    let status = answer.status;
    let ok = answer.ok();
    let bytes = answer.bytes(None).await?;
    if !ok {
        let said = serde_json::from_slice::<InferenceError>(&bytes)
            .ok()
            .and_then(|body| body.error)
            .and_then(|error| error.message)
            .filter(|message| !message.is_empty());
        return Ok(Err((status, said)));
    }
    serde_json::from_slice(&bytes)
        .map(Ok)
        .map_err(|e| e.to_string())
}
