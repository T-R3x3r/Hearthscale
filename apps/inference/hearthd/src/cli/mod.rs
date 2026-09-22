//! The `hearthd` command line. Every verb but `run` and `id` asks the
//! daemon running on this computer over its local plane, so the command
//! line and the dashboard do one thing in one way: a grant taken here
//! ends the peer's connection, a plan approved here is the plan the
//! window would have approved.

use anyhow::Result;
use clap::{Parser, Subcommand};
use serde_json::{json, Value};

use hearthd::{client, contract::LOOPBACK_PORT, daemon, iroh_srv};

mod account;
mod huggingface;
mod models;
mod out;
mod peers;
mod plans;
mod runtimes;
mod service;

#[derive(Parser)]
#[command(
    name = "hearthd",
    version,
    about = "Hearthscale Server: the inference daemon and its command line",
    subcommand_negates_reqs = true
)]
pub struct Cli {
    #[command(subcommand)]
    command: Option<Command>,
}

#[derive(Subcommand)]
enum Command {
    /// Run the daemon in this terminal (the default).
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
    /// The runtimes that run the models.
    Runtimes {
        #[command(subcommand)]
        command: runtimes::Command,
    },
    /// Installations waiting on this computer's decision.
    Plans {
        #[command(subcommand)]
        command: plans::Command,
    },
    /// The computers allowed to reach this Server over iroh.
    Peers {
        #[command(subcommand)]
        command: peers::Command,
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
    match Cli::parse().command.unwrap_or_else(default_run) {
        #[cfg(windows)]
        Command::Run { hidden } => serve(hidden).await,
        #[cfg(not(windows))]
        Command::Run {} => serve().await,
        Command::Status { json } => status(json).await,
        Command::Stop => {
            post("/local/quit", Value::Null).await?;
            println!("The inference server is stopping.");
            Ok(())
        }
        Command::Service { command } => service::run(command),
        Command::Logs { lines, follow } => logs(lines, follow).await,
        Command::Models { command } => models::run(command).await,
        Command::Runtimes { command } => runtimes::run(command).await,
        Command::Plans { command } => plans::run(command).await,
        Command::Peers { command } => peers::run(command).await,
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

/// What a bare `hearthd` runs.
fn default_run() -> Command {
    Command::Run {
        #[cfg(windows)]
        hidden: false,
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
    out::masthead(
        &format!("Hearthscale Server {}", env!("CARGO_PKG_VERSION")),
        &[out::dim(&format!("Starting on 127.0.0.1:{LOOPBACK_PORT}…"))],
    );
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
        out::dim("hearthd status · hearthd models list · hearthd --help · Ctrl-C stops it")
    );
    println!();
    tokio::select! {
        _ = tokio::signal::ctrl_c() => {}
        _ = daemon.state.quit.notified() => {}
    }
    daemon.shutdown().await;
    Ok(())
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
    let (host, models, account, peers, plans) = tokio::try_join!(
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
            "peers": peers,
            "plans": plans["plans"],
        }));
    }

    out::masthead(
        &format!("Hearthscale Server {}", text(&host["version"])),
        &[out::dim(&format!("Serving on 127.0.0.1:{LOOPBACK_PORT}"))],
    );
    out::field("Endpoint", text(&host["endpointId"]));
    let memory = host["memoryMib"].as_u64().unwrap_or_default() * 1024 * 1024;
    out::field(
        "Machine",
        &format!(
            "{} tier · {} memory",
            text(&host["tier"]),
            out::bytes(memory)
        ),
    );
    for device in host["devices"].as_array().into_iter().flatten() {
        let free = device["freeMib"].as_u64().unwrap_or_default() * 1024 * 1024;
        let total = device["totalMib"].as_u64().unwrap_or_default() * 1024 * 1024;
        out::field(
            "Device",
            &format!(
                "{} — {} free of {}",
                text(&device["name"]),
                out::bytes(free),
                out::bytes(total)
            ),
        );
    }
    for (index, engine) in host["engines"].as_array().into_iter().flatten().enumerate() {
        let state = match text(&engine["state"]) {
            "running" => out::good("running"),
            "failed" => out::bad("failed"),
            other => out::dim(other),
        };
        let reason = engine["reason"]
            .as_str()
            .map(|r| format!(" {}", out::dim(&format!("— {r}"))))
            .unwrap_or_default();
        out::field(
            if index == 0 { "Runtimes" } else { "" },
            &format!(
                "{} {}  {state}{reason}",
                text(&engine["name"]),
                out::dim(text(&engine["version"]))
            ),
        );
    }

    let rows = models["models"].as_array().cloned().unwrap_or_default();
    let installed = rows
        .iter()
        .filter(|m| text(&m["state"]) != "absent")
        .count();
    let loaded: Vec<&Value> = rows.iter().filter(|m| m["instance"].is_object()).collect();
    out::field(
        "Models",
        &format!("{installed} installed · {} loaded", loaded.len()),
    );
    for model in loaded {
        let instance = &model["instance"];
        let idle = instance["idleSeconds"]
            .as_u64()
            .map(|s| format!(" · idle {}", out::seconds(s)))
            .unwrap_or_else(|| " · working".into());
        out::field(
            "",
            &format!(
                "{} {}",
                text(&model["id"]),
                out::dim(&format!(
                    "{} context{idle}",
                    instance["contextLength"].as_u64().unwrap_or_default()
                ))
            ),
        );
    }

    out::field(
        "Account",
        if account["linked"].as_bool().unwrap_or_default() {
            "linked"
        } else {
            "not linked"
        },
    );
    let connected = peers.as_array().map(Vec::len).unwrap_or_default();
    out::field(
        "Peers",
        &match connected {
            0 => "none connected".to_owned(),
            1 => "1 connected".to_owned(),
            n => format!("{n} connected"),
        },
    );
    let waiting = plans["plans"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|plan| matches!(text(&plan["state"]), "prepared" | "awaiting_approval"))
        .count();
    if waiting > 0 {
        out::field(
            "Plans",
            &out::warn(&format!(
                "{waiting} waiting for a decision — hearthd plans list"
            )),
        );
    }
    println!();
    Ok(())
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
    let millis = entry["time"].as_u64().unwrap_or_default();
    let day = millis / 1000 % 86_400;
    let clock = format!("{:02}:{:02}:{:02}", day / 3600, day % 3600 / 60, day % 60);
    let level = match text(&entry["level"]) {
        "ERROR" => out::bad("ERROR"),
        "WARN" => out::warn("WARN "),
        level => out::dim(&format!("{level:<5}")),
    };
    let fields = entry["fields"].as_object();
    let message = fields
        .and_then(|f| f.get("message"))
        .map(|m| text(m).to_owned())
        .unwrap_or_default();
    let rest: Vec<String> = fields
        .into_iter()
        .flatten()
        .filter(|(key, _)| key.as_str() != "message")
        .map(|(key, value)| out::dim(&format!("{key}={}", text(value))))
        .collect();
    println!(
        "{} {level} {message}{}",
        out::dim(&clock),
        if rest.is_empty() {
            String::new()
        } else {
            format!(" {}", rest.join(" "))
        }
    );
}
