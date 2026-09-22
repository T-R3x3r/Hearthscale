//! The `hearthd` command line, and the dashboard it opens with no verb.
//! Every verb but `run`, `id` and `service` asks the daemon running on
//! this computer over its local plane, so the terminal and the Server's
//! window do one thing in one way: a grant taken here ends the peer's
//! connection, a plan approved here is the plan the window would have
//! approved.

use anyhow::Result;
use clap::{Parser, Subcommand};
use serde_json::{json, Value};

use hearthd::{client, contract::LOOPBACK_PORT, daemon, iroh_srv};

use out::{cell, span, Span, Tone};

mod access;
mod account;
mod dashboard;
mod huggingface;
mod models;
mod out;
mod requests;
mod runtime;
mod service;

#[derive(Parser)]
#[command(
    name = "hearthd",
    version,
    about = "Hearthscale Server: the inference daemon and its command line",
    after_help = "With no command, hearthd opens the dashboard: the Server on one screen, driven with the arrow keys.",
    subcommand_negates_reqs = true
)]
pub struct Cli {
    #[command(subcommand)]
    command: Option<Command>,
}

#[derive(Subcommand)]
enum Command {
    /// Run the daemon in this terminal.
    Run {
        /// Run with no console window, as the entry that starts the
        /// Server when you sign in does.
        #[cfg(windows)]
        #[arg(long)]
        hidden: bool,
    },
    /// What this Server is doing.
    Status {
        /// Print the daemon's own documents.
        #[arg(long)]
        json: bool,
    },
    /// Stop the daemon running on this computer.
    Stop,
    /// Starting the Server with this computer.
    Service {
        #[command(subcommand)]
        command: service::Command,
    },
    /// What the daemon has logged. Times are UTC.
    Logs {
        /// How many of the most recent lines to print.
        #[arg(short = 'n', long, default_value_t = 40)]
        lines: usize,
        /// Keep printing as lines arrive.
        #[arg(short, long)]
        follow: bool,
    },
    /// The models on this computer.
    Models {
        #[command(subcommand)]
        command: models::Command,
    },
    /// The runtime builds that run the models.
    Runtime {
        #[command(subcommand)]
        command: runtime::Command,
    },
    /// Installations asked of this Server, and the decision each waits on.
    Requests {
        #[command(subcommand)]
        command: requests::Command,
    },
    /// The computers that reach this Server over iroh, and the answers
    /// that allow them.
    Access {
        /// Print the daemon's own documents.
        #[arg(long)]
        json: bool,
        #[command(subcommand)]
        command: Option<access::Command>,
    },
    /// This computer's Hearthscale account.
    Account {
        #[command(subcommand)]
        command: Option<account::Command>,
    },
    /// The Hugging Face token a gated repository asks for.
    Huggingface {
        #[command(subcommand)]
        command: Option<huggingface::Command>,
    },
    /// Print this device's endpoint id (--client for the dialing identity).
    Id {
        #[arg(long)]
        client: bool,
    },
    /// Handshake with a device (loopback, or --node for iroh).
    Hello {
        #[arg(long)]
        node: Option<String>,
    },
    /// Send one chat prompt and stream the answer.
    Chat {
        #[arg(long)]
        node: Option<String>,
        #[arg(long, default_value = "hearthscale/qwen3-4b")]
        model: String,
        prompt: String,
    },
}

pub async fn run() -> Result<()> {
    inquire::set_global_render_config(out::prompts());
    let Some(command) = Cli::parse().command else {
        return dashboard::run().await;
    };
    match command {
        #[cfg(windows)]
        Command::Run { hidden } => serve(hidden).await,
        #[cfg(not(windows))]
        Command::Run {} => serve().await,
        Command::Status { json } => status(json).await,
        Command::Stop => {
            println!("{}", stop().await?);
            Ok(())
        }
        Command::Service { command } => service::run(command),
        Command::Logs { lines, follow } => logs(lines, follow).await,
        Command::Models { command } => models::run(command).await,
        Command::Runtime { command } => runtime::run(command).await,
        Command::Requests { command } => requests::run(command).await,
        Command::Access { json, command } => access::run(command, json).await,
        Command::Account { command } => account::run(command).await,
        Command::Huggingface { command } => huggingface::run(command).await,
        Command::Id { client } => {
            let key = if client {
                iroh_srv::client_secret_key()?
            } else {
                iroh_srv::secret_key()?
            };
            println!("{}", key.public());
            Ok(())
        }
        Command::Hello { node } => client::hello(node.as_deref()).await,
        Command::Chat {
            node,
            model,
            prompt,
        } => client::chat(node.as_deref(), &model, &prompt).await,
    }
}

/// Windows draws a console window for a console program, which the
/// person who signed in never asked to see.
#[cfg(windows)]
fn hide_console() {
    use windows_sys::Win32::System::Console::GetConsoleWindow;
    use windows_sys::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_HIDE};
    let window = unsafe { GetConsoleWindow() };
    if !window.is_null() {
        unsafe { ShowWindow(window, SW_HIDE) };
    }
}

/// The daemon itself, until Ctrl-C or a `stop` from another terminal.
async fn serve(#[cfg(windows)] hidden: bool) -> Result<()> {
    #[cfg(windows)]
    if hidden {
        hide_console();
    }
    if client::running().await? {
        println!("hearthd is already running on http://127.0.0.1:{LOOPBACK_PORT}");
        return Ok(());
    }
    starting();
    hearthd::log::init(true)?;
    let daemon = daemon::start().await?;
    let running = daemon
        .state
        .engine_states()
        .await
        .iter()
        .filter(|engine| engine.state == hearthd::contract::EngineRunState::Running)
        .count();
    let models = daemon
        .state
        .models()
        .iter()
        .filter(|model| hearthd::library::present(model))
        .count();
    println!();
    println!(
        "{} Serving on http://127.0.0.1:{LOOPBACK_PORT} · {} · {models} models",
        out::good("✓"),
        if running == 0 {
            "the runtimes this computer needs are downloading".to_owned()
        } else {
            format!("{running} runtimes")
        }
    );
    println!(
        "{}",
        out::dim("hearthd in another terminal opens the dashboard · Ctrl-C stops it")
    );
    println!();
    tokio::select! {
        _ = tokio::signal::ctrl_c() => {}
        _ = daemon.state.quit.notified() => {}
    }
    daemon.shutdown().await;
    Ok(())
}

/// The mark and the address, while the daemon starts in this process.
fn starting() {
    out::masthead(
        &format!("Hearthscale Server {}", env!("CARGO_PKG_VERSION")),
        &[out::dim(&format!("Starting on 127.0.0.1:{LOOPBACK_PORT}…"))],
    );
}

/// Asks the daemon on this computer to shut down.
async fn stop() -> Result<String> {
    post("/local/quit", Value::Null).await?;
    Ok("The inference server is stopping.".to_owned())
}

/// One request to the daemon on this computer.
async fn ask(method: &str, path: &str, body: Value) -> Result<Value> {
    client::loopback(method, path, body).await.map_err(|error| {
        if client::refused(&error) {
            anyhow::anyhow!(
                "No inference server is running on this computer. Start one with `hearthd run`."
            )
        } else {
            error
        }
    })
}

pub(crate) async fn get(path: &str) -> Result<Value> {
    ask("GET", path, Value::Null).await
}

pub(crate) async fn post(path: &str, body: Value) -> Result<Value> {
    ask("POST", path, body).await
}

pub(crate) async fn delete(path: &str) -> Result<Value> {
    ask("DELETE", path, Value::Null).await
}

pub(crate) fn print_json(value: &Value) -> Result<()> {
    println!("{}", serde_json::to_string_pretty(value)?);
    Ok(())
}

/// The string a JSON field holds, or an empty one where it holds nothing.
pub(crate) fn text(value: &Value) -> &str {
    value.as_str().unwrap_or_default()
}

async fn status(json: bool) -> Result<()> {
    let (host, models, account, connected, requests) = tokio::try_join!(
        get("/local/host"),
        get("/control/models"),
        get("/local/account"),
        get("/local/peers"),
        get("/local/plans"),
    )?;
    if json {
        return print_json(&json!({
            "server": host,
            "models": models,
            "account": account,
            "connected": connected,
            "requests": requests["plans"],
        }));
    }
    out::masthead(
        &format!("Hearthscale Server {}", text(&host["version"])),
        &[out::dim(&format!("Serving on 127.0.0.1:{LOOPBACK_PORT}"))],
    );
    for (label, line) in summary(&host, &models, &account, &connected, &requests) {
        out::field(label, &out::painted(&line));
    }
    println!();
    Ok(())
}

/// The Server at a glance, as `status` prints it and the dashboard's
/// overview shows it: the machine, its runtimes, the models loaded, the
/// account, the computers connected and the requests that wait.
fn summary(
    host: &Value,
    models: &Value,
    account: &Value,
    connected: &Value,
    requests: &Value,
) -> Vec<(&'static str, Vec<Span>)> {
    let mib = |value: &Value| out::bytes(value.as_u64().unwrap_or_default() * 1024 * 1024);
    let mut lines = vec![
        ("Endpoint", cell(text(&host["endpointId"]))),
        (
            "Machine",
            cell(format!(
                "{} tier · {} memory",
                text(&host["tier"]),
                mib(&host["memoryMib"])
            )),
        ),
    ];
    for device in host["devices"].as_array().into_iter().flatten() {
        lines.push((
            "Device",
            cell(format!(
                "{} — {} free of {}",
                text(&device["name"]),
                mib(&device["freeMib"]),
                mib(&device["totalMib"])
            )),
        ));
    }
    for (index, engine) in host["engines"].as_array().into_iter().flatten().enumerate() {
        let mut line = vec![
            span(format!("{} ", text(&engine["name"])), Tone::Plain),
            span(text(&engine["version"]), Tone::Dim),
            span("  ", Tone::Plain),
            match text(&engine["state"]) {
                "running" => span("running", Tone::Good),
                "failed" => span("failed", Tone::Bad),
                other => span(other, Tone::Dim),
            },
        ];
        if let Some(reason) = engine["reason"].as_str() {
            line.push(span(format!(" — {reason}"), Tone::Dim));
        }
        lines.push((if index == 0 { "Runtimes" } else { "" }, line));
    }

    let rows = models["models"].as_array().cloned().unwrap_or_default();
    let installed = rows.iter().filter(|m| models::removable(m)).count();
    let loaded: Vec<&Value> = rows.iter().filter(|m| models::unloadable(m)).collect();
    lines.push((
        "Models",
        cell(format!("{installed} installed · {} loaded", loaded.len())),
    ));
    for model in loaded {
        let instance = &model["instance"];
        let idle = instance["idleSeconds"]
            .as_u64()
            .map(|s| format!(" · idle {}", out::seconds(s)))
            .unwrap_or_else(|| " · working".into());
        lines.push((
            "",
            vec![
                span(format!("{} ", text(&model["id"])), Tone::Plain),
                span(
                    format!(
                        "{} context{idle}",
                        instance["contextLength"].as_u64().unwrap_or_default()
                    ),
                    Tone::Dim,
                ),
            ],
        ));
    }

    lines.push((
        "Account",
        cell(if account["linked"].as_bool().unwrap_or_default() {
            "linked"
        } else {
            "not linked"
        }),
    ));
    lines.push((
        "Connected",
        cell(
            match connected.as_array().map(Vec::len).unwrap_or_default() {
                0 => "no other computer".to_owned(),
                1 => "1 computer".to_owned(),
                n => format!("{n} computers"),
            },
        ),
    ));
    let waiting = requests["plans"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|request| requests::in_state(request, requests::ASKED))
        .count();
    if waiting > 0 {
        lines.push((
            "Requests",
            vec![span(
                format!("{waiting} from other computers waiting for you"),
                Tone::Warn,
            )],
        ));
    }
    lines
}

async fn logs(lines: usize, follow: bool) -> Result<()> {
    let first = get("/local/logs?after=0").await?;
    let entries = first["entries"].as_array().cloned().unwrap_or_default();
    for entry in entries.iter().skip(entries.len().saturating_sub(lines)) {
        print_entry(entry);
    }
    if !follow {
        return Ok(());
    }
    let mut cursor = first["cursor"].as_u64().unwrap_or_default();
    loop {
        tokio::time::sleep(std::time::Duration::from_secs(1)).await;
        let next = get(&format!("/local/logs?after={cursor}")).await?;
        for entry in next["entries"].as_array().into_iter().flatten() {
            print_entry(entry);
        }
        cursor = next["cursor"].as_u64().unwrap_or(cursor);
    }
}

fn print_entry(entry: &Value) {
    println!("{}", out::painted(&log_line(entry)));
}

/// A log entry on one line: its time in UTC, its level, its message and
/// its fields.
fn log_line(entry: &Value) -> Vec<Span> {
    let millis = entry["time"].as_u64().unwrap_or_default();
    let day = millis / 1000 % 86_400;
    let clock = format!("{:02}:{:02}:{:02} ", day / 3600, day % 3600 / 60, day % 60);
    let level = match text(&entry["level"]) {
        "ERROR" => span("ERROR", Tone::Bad),
        "WARN" => span("WARN ", Tone::Warn),
        level => span(format!("{level:<5}"), Tone::Dim),
    };
    let fields = entry["fields"].as_object();
    let message = fields
        .and_then(|f| f.get("message"))
        .map(|m| text(m).to_owned())
        .unwrap_or_default();
    let mut line = vec![
        span(clock, Tone::Dim),
        level,
        span(format!(" {message}"), Tone::Plain),
    ];
    for (key, value) in fields.into_iter().flatten() {
        if key != "message" {
            line.push(span(format!(" {key}={}", text(value)), Tone::Dim));
        }
    }
    line
}
