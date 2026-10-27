//! `hearthscale dev [dir]`: builds a project into a folder outside it,
//! dev-links that folder into the running daemon, and rebuilds it on every
//! change until the command ends. The first link of a path raises the
//! `app.dev` card; the command answers it here, in the terminal, when no
//! window does first.

use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::time::Duration;

use contract::app::AppRecord;
use contract::events::{AttachedHello, PlatformEvent};
use contract::session::{AskKind, CoreAskKind};
use hyper::Method;
use notify::{EventKind, RecursiveMode, Watcher};
use serde_json::{Value, json};
use tokio::sync::{mpsc, watch};
use tokio_util::sync::CancellationToken;
use toolkit::files::node_words;

use super::Outcome;
use super::attach::{Attached, Target, attach};
use super::client::{Client, Failure};
use super::model::word;
use super::pack::{build_folder, build_package};
use super::terminal::{answer, confirm, open_card};

/// How long the sources stay still before a rebuild.
const SETTLE: Duration = Duration::from_millis(300);

/// Answers the link card the daemon raises for the build folder, unless a
/// window answers it first, and prints each change of the app once the
/// command has said that it watches.
async fn follow(
    client: Client,
    app: String,
    built: String,
    mut events: mpsc::UnboundedReceiver<PlatformEvent>,
    mut watching: watch::Receiver<bool>,
) {
    while let Some(event) = events.recv().await {
        match event {
            PlatformEvent::AskChanged => {
                let card = open_card(&client, |ask| {
                    ask.kind == AskKind::Core(CoreAskKind::AppDev)
                        && ask.facts.path.as_deref() == Some(built.as_str())
                })
                .await;
                if let Some(card) = card {
                    let allow = confirm(format!(
                        "Link {} as an app on this daemon? [y/N] ",
                        card.facts.path.as_deref().unwrap_or_default()
                    ))
                    .await;
                    let _ = answer(&client, &card.id, allow.then_some("yes")).await;
                }
            }
            PlatformEvent::AppChanged {
                id, state, reason, ..
            } if id == app => {
                if watching.wait_for(|on| *on).await.is_err() {
                    return;
                }
                let reason = match reason.as_deref() {
                    Some(reason) if !reason.is_empty() => format!(" ({reason})"),
                    _ => String::new(),
                };
                println!("{id}: {}{reason}", word(&state));
            }
            _ => {}
        }
    }
}

/// The id the project's manifest names.
fn project_id(source: &Path) -> Result<String, String> {
    let file = source.join("app.json");
    let text = std::fs::read_to_string(&file).map_err(|e| node_words(&e, "open", &file))?;
    let manifest: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    match manifest.get("id") {
        Some(Value::String(id)) => Ok(id.clone()),
        _ => Err(format!("{} holds no app.json with an id", source.display())),
    }
}

/// Builds and links once; a refusal of the daemon says so.
async fn link(client: &Client, source: &Path, built: &Path) -> Result<AppRecord, String> {
    build_package(source, built).await?;
    let path = built.to_string_lossy();
    client
        .call(Method::POST, "/apps/dev", Some(&json!({ "path": path })))
        .await
        .map_err(|failure| match failure {
            Failure::Refused(words) => format!("the daemon refused the link: {words}"),
            Failure::Transport(words) => words,
        })
}

pub async fn dev(data_root: PathBuf, source: PathBuf) -> Outcome {
    let app = project_id(&source)?;
    let built = build_folder(&source, "dev");
    let attached = attach(&Target::local(data_root)).await?;
    let outcome = run(&attached, &app, &source, &built).await;
    attached.detach().await;
    outcome
}

async fn run(attached: &Attached, app: &str, source: &Path, built: &Path) -> Outcome {
    let client = &attached.client;
    let stop = CancellationToken::new();
    let hello: AttachedHello = client.call(Method::GET, "/hello", None).await?;
    let events = client.events(hello.seq, stop.clone()).await;
    let (watching, watched) = watch::channel(false);
    tokio::spawn(follow(
        client.clone(),
        app.to_string(),
        built.to_string_lossy().into_owned(),
        events,
        watched,
    ));
    let linked = link(client, source, built).await;
    let record = match linked {
        Ok(record) => record,
        Err(words) => {
            stop.cancel();
            return Err(words);
        }
    };
    println!(
        "linked {}@{} from {}",
        record.id,
        record.revision,
        built.display()
    );

    // Every change to the sources rebuilds the linked folder; the daemon's
    // own watch tells an update from a prompt edit.
    let (changed, mut changes) = mpsc::unbounded_channel::<()>();
    let mut watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
        if event.is_ok_and(|e| !matches!(e.kind, EventKind::Access(_))) {
            let _ = changed.send(());
        }
    })
    .map_err(|e| e.to_string())?;
    watcher
        .watch(source, RecursiveMode::Recursive)
        .map_err(|e| e.to_string())?;
    println!("watching {}; press Ctrl-C to stop", source.display());
    let _ = watching.send(true);
    loop {
        tokio::select! {
            _ = tokio::signal::ctrl_c() => {
                stop.cancel();
                return Ok(ExitCode::SUCCESS);
            }
            change = changes.recv() => {
                if change.is_none() {
                    stop.cancel();
                    return Ok(ExitCode::SUCCESS);
                }
            }
        }
        // The sources settle before the build, and a change while it runs
        // brings one more.
        loop {
            while tokio::time::timeout(SETTLE, changes.recv())
                .await
                .is_ok_and(|c| c.is_some())
            {}
            match build_package(source, built).await {
                Ok(()) => println!("rebuilt"),
                Err(e) => eprintln!("build failed: {e}"),
            }
            if changes.try_recv().is_err() {
                break;
            }
        }
    }
}
