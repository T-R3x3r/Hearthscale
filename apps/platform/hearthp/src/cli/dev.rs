//! `hearthscale dev [dir]`: builds a project into a folder outside it,
//! dev-links that folder into the running daemon, and rebuilds it on every
//! change of a file's content or name until the command ends, outside the
//! folders no package carries. A build that changes no file of the folder
//! writes nothing, so the daemon links the app again only when its package
//! changed. The first link of a path raises the `app.dev` card; the command
//! asks it here, in the terminal, until a window answers it first, and with
//! no terminal on its input leaves it to a window.

use std::io::IsTerminal;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::time::Duration;

use contract::app::AppRecord;
use contract::events::{AttachedHello, PlatformEvent};
use contract::session::{Ask, AskKind, CoreAskKind};
use hyper::Method;
use notify::event::ModifyKind;
use notify::{EventKind, RecursiveMode, Watcher};
use serde_json::{Value, json};
use tokio::sync::{mpsc, watch};
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;
use toolkit::files::node_words;

use super::Outcome;
use super::attach::{Attached, Target, attach};
use super::client::{Client, Failure};
use super::model::word;
use super::pack::{build_folder, build_package, passed_over};
use super::terminal::{answer, confirm, open_card};

/// How long the sources stay still before a rebuild.
const SETTLE: Duration = Duration::from_millis(300);

/// Asks the link card in the terminal and answers it with the person's
/// word.
fn ask_card(client: &Client, card: &Ask) -> JoinHandle<()> {
    let (client, id) = (client.clone(), card.id.clone());
    let question = format!(
        "Link {} as an app on this daemon?",
        card.facts.path.as_deref().unwrap_or_default()
    );
    tokio::spawn(async move {
        let allow = confirm(&question).await;
        let _ = answer(&client, &id, allow.then_some("yes")).await;
    })
}

/// Asks the link card the daemon raises for the build folder until a
/// window answers it first, and prints each change of the app once the
/// command has said that it watches.
async fn follow(
    client: Client,
    app: String,
    built: String,
    mut events: mpsc::UnboundedReceiver<PlatformEvent>,
    mut watching: watch::Receiver<bool>,
) {
    let mut asking: Option<(String, JoinHandle<()>)> = None;
    while let Some(event) = events.recv().await {
        match event {
            PlatformEvent::AskChanged | PlatformEvent::Resync => {
                let card = open_card(&client, |ask| {
                    ask.kind == AskKind::Core(CoreAskKind::AppDev)
                        && ask.facts.path.as_deref() == Some(built.as_str())
                })
                .await;
                // A card a window answered, or that closed, is asked no
                // more.
                let asked = asking.as_ref().map(|(id, _)| id.clone());
                if asked.is_some()
                    && asked != card.as_ref().map(|c| c.id.clone())
                    && let Some((_, question)) = asking.take()
                    && !question.is_finished()
                {
                    question.abort();
                    if std::io::stdin().is_terminal() {
                        println!();
                    }
                }
                if let (None, Some(card)) = (&asking, card) {
                    asking = Some((card.id.clone(), ask_card(&client, &card)));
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

/// Whether an event of the watch on the sources may change the package: a
/// change of a file's content or name, outside the folders no package
/// carries. Windows tells a change of content from one of a file's
/// attributes by no kind of its own, so a build that changes nothing
/// writes nothing.
fn moves_package(event: &notify::Event, source: &Path) -> bool {
    let kind = matches!(
        event.kind,
        EventKind::Create(_)
            | EventKind::Remove(_)
            | EventKind::Modify(ModifyKind::Data(_) | ModifyKind::Name(_) | ModifyKind::Any)
    );
    kind && event.paths.iter().any(|path| {
        path.strip_prefix(source).is_ok_and(|inside| {
            !inside
                .components()
                .any(|part| passed_over(&part.as_os_str().to_string_lossy()))
        })
    })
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

    // A change of the sources rebuilds the linked folder; the daemon's own
    // watch tells an update from a prompt edit.
    let (changed, mut changes) = mpsc::unbounded_channel::<()>();
    let root = source.to_path_buf();
    let mut watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
        if event.is_ok_and(|e| moves_package(&e, &root)) {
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
                Ok(true) => println!("rebuilt"),
                Ok(false) => {}
                Err(e) => eprintln!("build failed: {e}"),
            }
            if changes.try_recv().is_err() {
                break;
            }
        }
    }
}
