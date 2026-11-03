//! The dashboard outlives inference. Each daemon run owns its executor so
//! shutdown drops every listener and background task before another start.
//! A Server the desktop owns runs with its window hidden, so a run that
//! fails ends the process with a failure: the desktop reads the reason from
//! the log, and restarts it or names it.

use std::io::BufRead;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tokio::sync::mpsc;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    Starting,
    Running,
    Stopping,
    Stopped,
    Failed,
}

#[derive(Clone, Serialize)]
pub struct Snapshot {
    pub phase: Phase,
    error: Option<String>,
    /// The Server starts again on its own after it stops: the desktop owns
    /// it with "Start Server automatically" on.
    automatic: bool,
}

enum Command {
    Start,
    Stop,
    Exit,
}

pub struct Lifecycle {
    snapshot: Mutex<Snapshot>,
    commands: mpsc::UnboundedSender<Command>,
    automatic: AtomicBool,
    exiting: AtomicBool,
    owned: bool,
    app: AppHandle,
}

impl Lifecycle {
    pub fn launch(app: AppHandle, owned: bool, automatic: bool, start: bool) -> Arc<Self> {
        let (tx, mut rx) = mpsc::unbounded_channel();
        let host = Arc::new(Self {
            snapshot: Mutex::new(Snapshot {
                phase: Phase::Stopped,
                error: None,
                automatic: owned && automatic,
            }),
            commands: tx,
            automatic: AtomicBool::new(owned && automatic),
            exiting: AtomicBool::new(false),
            owned,
            app,
        });
        let runner = host.clone();
        std::thread::spawn(move || {
            let mut code = 0;
            while let Some(command) = rx.blocking_recv() {
                match command {
                    Command::Exit => break,
                    Command::Stop => continue,
                    Command::Start => {}
                }
                if runner.exiting.load(Ordering::Acquire) {
                    break;
                }
                let result = match tokio::runtime::Runtime::new() {
                    Ok(runtime) => {
                        let result = runtime.block_on(runner.serve(&mut rx));
                        drop(runtime);
                        result
                    }
                    Err(error) => Err(error.into()),
                };
                if runner.exiting.load(Ordering::Acquire) {
                    break;
                }
                match result {
                    Ok(again) => {
                        runner.set(Phase::Stopped, None);
                        if again || runner.automatic.load(Ordering::Acquire) {
                            let _ = runner.start();
                        }
                    }
                    Err(error) => {
                        tracing::error!("Server lifecycle failed: {error:#}");
                        if runner.owned {
                            code = 1;
                            break;
                        }
                        runner.set(Phase::Failed, Some(format!("{error:#}")));
                    }
                }
            }
            runner.app.exit(code);
        });
        if start {
            let _ = host.start();
        }
        if owned {
            let owner = host.clone();
            std::thread::spawn(move || {
                for line in std::io::stdin().lock().lines() {
                    let Ok(line) = line else { break };
                    match serde_json::from_str::<serde_json::Value>(&line) {
                        Ok(value) if value["start"] == true => {
                            let _ = owner.start();
                        }
                        Ok(value) if value["automatic"].is_boolean() => {
                            let on = value["automatic"].as_bool().unwrap();
                            owner.automatic.store(on, Ordering::Release);
                            let Snapshot { phase, error, .. } = owner.snapshot();
                            owner.set(phase, error);
                            if on {
                                let _ = owner.start();
                            }
                        }
                        _ => tracing::warn!("invalid Server ownership command"),
                    }
                }
                tracing::info!("desktop ownership pipe closed");
                owner.exit();
            });
        }
        host
    }

    fn set(&self, phase: Phase, error: Option<String>) {
        tracing::info!(?phase, "Server state");
        let snapshot = Snapshot {
            phase,
            error,
            automatic: self.automatic.load(Ordering::Acquire),
        };
        *self.snapshot.lock().unwrap() = snapshot.clone();
        let _ = self.app.emit("server-state", snapshot);
    }

    pub fn snapshot(&self) -> Snapshot {
        self.snapshot.lock().unwrap().clone()
    }

    pub fn start(&self) -> Result<(), String> {
        self.request(
            &[Phase::Stopped, Phase::Failed],
            Phase::Starting,
            Command::Start,
        )
    }

    pub fn stop(&self) -> Result<(), String> {
        self.request(&[Phase::Running], Phase::Stopping, Command::Stop)
    }

    pub async fn stopped(&self) -> Result<(), String> {
        let _ = self.stop();
        loop {
            match self.snapshot().phase {
                Phase::Stopped | Phase::Failed => return Ok(()),
                Phase::Starting => {
                    return Err("The Server is starting. Update it once it runs.".into())
                }
                Phase::Running | Phase::Stopping => {
                    tokio::time::sleep(Duration::from_millis(100)).await
                }
            }
        }
    }

    fn request(&self, allowed: &[Phase], phase: Phase, command: Command) -> Result<(), String> {
        let mut snapshot = self.snapshot.lock().unwrap();
        if !allowed.contains(&snapshot.phase) || self.exiting.load(Ordering::Acquire) {
            return Err("The Server is already changing state.".into());
        }
        self.commands
            .send(command)
            .map_err(|_| "Server control is unavailable.")?;
        *snapshot = Snapshot {
            phase,
            error: None,
            automatic: self.automatic.load(Ordering::Acquire),
        };
        let _ = self.app.emit("server-state", snapshot.clone());
        Ok(())
    }

    pub fn exit(&self) {
        self.exiting.store(true, Ordering::Release);
        let _ = self.commands.send(Command::Exit);
    }

    async fn serve(&self, commands: &mut mpsc::UnboundedReceiver<Command>) -> anyhow::Result<bool> {
        if hearthd::client::running().await? {
            tracing::info!("attached to the running daemon");
            self.set(Phase::Running, None);
            loop {
                tokio::select! {
                    command = commands.recv() => match command {
                        Some(Command::Exit) | None => {
                            if !self.owned {
                                hearthd::client::loopback("POST", "/local/quit", serde_json::Value::Null).await?;
                            }
                            return Ok(false);
                        }
                        Some(Command::Stop) => {
                            hearthd::client::loopback("POST", "/local/quit", serde_json::Value::Null).await?;
                        }
                        Some(Command::Start) => {}
                    },
                    _ = tokio::time::sleep(Duration::from_secs(1)) => {
                        if !hearthd::client::running().await? {
                            return Ok(false);
                        }
                    }
                }
            }
        }
        let package = if hearthd::paths::in_client() {
            hearthd::server_update::Package::Client
        } else {
            hearthd::server_update::Package::Window
        };
        let daemon = hearthd::daemon::start(package, false).await?;
        tokio::spawn(crate::raise_requests(
            self.app.clone(),
            daemon.state.clone(),
        ));
        self.set(Phase::Running, None);
        tokio::select! {
            _ = daemon.state.quitting() => {}
            _ = async {
                while let Some(command) = commands.recv().await {
                    if matches!(command, Command::Stop | Command::Exit) { break; }
                }
            } => {}
        }
        self.set(Phase::Stopping, None);
        daemon.shutdown().await;
        let again = daemon.state.restart.lock().unwrap().take().is_some();
        Ok(again)
    }
}

#[tauri::command]
pub fn server_status(host: tauri::State<'_, Arc<Lifecycle>>) -> Snapshot {
    host.snapshot()
}

#[tauri::command]
pub fn start_server(host: tauri::State<'_, Arc<Lifecycle>>) -> Result<(), String> {
    host.start()
}

#[tauri::command]
pub fn shutdown_server(host: tauri::State<'_, Arc<Lifecycle>>) -> Result<(), String> {
    host.stop()
}
