//! The `hearthd` command line, and the dashboard it opens with no verb.
//! Every verb but `run`, `id`, `token`, `service`, and `hello` or `chat`
//! with `--node`, asks the daemon running on this computer over its local
//! plane, so the terminal and the Server's window do one thing in one way:
//! a grant taken here ends the peer's connection, a plan approved here is
//! the plan the window would have approved.

use anyhow::{Context, Result};
use clap::{Parser, Subcommand};
use serde::de::{DeserializeOwned, IgnoredAny};
use serde::Serialize;
use serde_json::{json, Value};

use hearthd::contract::{EngineRunState, ModelCatalog, LOOPBACK_PORT};
use hearthd::diagnostics::{Entry, Page};
use hearthd::server::{Account, Connection, Host, Plans};
use hearthd::server_update::{Package, Shown};
use hearthd::{client, daemon, iroh_srv};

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
mod telemetry;

#[derive(Parser)]
#[command(
    name = "hearthd",
    version,
    about = "Hearthscale Server: the inference daemon and its command line",
    after_help = "With no command, hearthd opens the dashboard: the Server on one screen, driven with the arrow keys."
)]
struct Cli {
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
        /// Serve the setup page on this address, such as 0.0.0.0:7285, for
        /// a computer with no screen: it links the Server to your account,
        /// or allows the first computer that manages it.
        #[arg(long, value_name = "ADDRESS")]
        setup: Option<std::net::SocketAddr>,
    },
    /// Install the newest version of this Server.
    Update {
        /// Only check whether a newer version is available.
        #[arg(long)]
        check: bool,
    },
    /// What this Server is doing.
    Status {
        /// Print the daemon's own documents.
        #[arg(long)]
        json: bool,
    },
    /// Stop the daemon running on this computer.
    Stop,
    /// Starting the Server when you sign in.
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
    /// The computers that reach this Server, and the answers that allow
    /// them.
    #[command(args_conflicts_with_subcommands = true)]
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
    /// Whether this Server shares usage data, and what it sends: its usage
    /// events and a weekly report of how models ran here.
    Telemetry {
        #[command(subcommand)]
        command: Option<telemetry::Command>,
    },
    /// Print this device's endpoint id (--client for the dialing identity).
    Id {
        #[arg(long)]
        client: bool,
    },
    /// Print the token a request to the local API carries.
    Token,
    /// Handshake with a device (loopback, or --node for iroh).
    Hello {
        #[arg(long)]
        node: Option<String>,
    },
    /// Send one chat prompt and stream the answer.
    Chat {
        #[arg(long)]
        node: Option<String>,
        #[arg(long)]
        model: String,
        prompt: String,
    },
}

pub async fn run() -> Result<()> {
    // A Windows console draws colour codes only once asked to.
    #[cfg(windows)]
    crossterm::ansi_support::supports_ansi();
    inquire::set_global_render_config(out::prompts());
    let Some(command) = Cli::parse().command else {
        return dashboard::run().await;
    };
    match command {
        #[cfg(windows)]
        Command::Run { hidden, setup } => serve(hidden, setup).await,
        #[cfg(not(windows))]
        Command::Run { setup } => serve(setup).await,
        Command::Status { json } => status(json).await,
        Command::Update { check } => update(check).await,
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
        Command::Telemetry { command } => telemetry::run(command).await,
        Command::Id { client } => {
            let key = if client {
                iroh_srv::client_secret_key()?
            } else {
                iroh_srv::secret_key()?
            };
            println!("{}", key.public());
            Ok(())
        }
        Command::Token => {
            println!("{}", hearthd::token::token()?);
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

/// The daemon itself, until Ctrl-C or a `stop` from another terminal, with
/// the setup page where `setup` names its address.
async fn serve(#[cfg(windows)] hidden: bool, setup: Option<std::net::SocketAddr>) -> Result<()> {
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
    let daemon = daemon::start(Package::of_command()).await?;
    let fetching = daemon
        .state
        .engines
        .lock()
        .unwrap()
        .pending()
        .iter()
        .any(|spec| spec.is_default);
    let running = daemon
        .state
        .engine_states()
        .await
        .iter()
        .filter(|engine| engine.state == EngineRunState::Running)
        .count();
    let models = daemon
        .state
        .models()
        .iter()
        .filter(|model| hearthd::library::present(model))
        .count();
    println!();
    println!(
        "{} Serving {} on http://127.0.0.1:{LOOPBACK_PORT}, {}",
        out::good("✓"),
        out::count(models, "model"),
        if fetching {
            "the runtimes this computer needs are downloading".to_owned()
        } else {
            format!("{} running", out::count(running, "runtime"))
        }
    );
    println!(
        "{}",
        out::dim("hearthd in another terminal opens the dashboard, and Ctrl-C stops it")
    );
    if let Some(address) = setup {
        hearthd::setup::serve(
            daemon.state.clone(),
            daemon.endpoint.id().to_string(),
            address,
        )
        .await?;
        if !hearthd::link::has_manager() {
            println!(
                "To set up this Server, open port {} of this computer in a browser, or run `hearthd account link`.",
                address.port()
            );
        }
    }
    println!();
    tokio::select! {
        _ = tokio::signal::ctrl_c() => {}
        _ = terminated() => {}
        _ = daemon.state.quit.notified() => {}
    }
    daemon.shutdown().await;
    if let Some(exe) = daemon.state.server_update.restart() {
        hearthd::server_update::restart(&exe)?;
    }
    Ok(())
}

/// SIGTERM, which a service manager or a container runtime sends to stop
/// the daemon, ends it as Ctrl-C does.
#[cfg(unix)]
async fn terminated() {
    use tokio::signal::unix::{signal, SignalKind};
    match signal(SignalKind::terminate()) {
        Ok(mut term) => {
            term.recv().await;
        }
        Err(_) => std::future::pending().await,
    }
}

#[cfg(not(unix))]
async fn terminated() {
    std::future::pending().await
}

/// The mark and the address, while the daemon starts in this process.
fn starting() {
    out::masthead(
        &format!("Hearthscale Server {}", env!("CARGO_PKG_VERSION")),
        vec![vec![span(
            format!("Starting on 127.0.0.1:{LOOPBACK_PORT}…"),
            Tone::Dim,
        )]],
    );
}

/// Asks the daemon on this computer to shut down.
async fn stop() -> Result<String> {
    post::<IgnoredAny>("/local/quit", Value::Null).await?;
    Ok("The inference server is stopping.".to_owned())
}

/// One request to the daemon on this computer, its answer read as `T`.
async fn ask<T: DeserializeOwned>(method: &str, path: &str, body: Value) -> Result<T> {
    let answer = client::loopback(method, path, body)
        .await
        .map_err(|error| {
            if client::refused(&error) {
                anyhow::anyhow!(
                    "No inference server is running on this computer. Start one with `hearthd run`."
                )
            } else {
                error
            }
        })?;
    serde_json::from_value(answer).with_context(|| format!("reading the answer to {path}"))
}

pub(crate) async fn get<T: DeserializeOwned>(path: &str) -> Result<T> {
    ask("GET", path, Value::Null).await
}

pub(crate) async fn post<T: DeserializeOwned>(path: &str, body: Value) -> Result<T> {
    ask("POST", path, body).await
}

pub(crate) async fn put<T: DeserializeOwned>(path: &str, body: Value) -> Result<T> {
    ask("PUT", path, body).await
}

pub(crate) async fn delete(path: &str) -> Result<()> {
    ask::<IgnoredAny>("DELETE", path, Value::Null).await?;
    Ok(())
}

pub(crate) fn print_json(value: &impl Serialize) -> Result<()> {
    println!("{}", serde_json::to_string_pretty(value)?);
    Ok(())
}

async fn status(json: bool) -> Result<()> {
    let (host, catalog, account, connected, requests, update) = tokio::try_join!(
        get::<Host>("/local/host"),
        get::<ModelCatalog>("/control/models"),
        get::<Account>("/local/account"),
        get::<Vec<Connection>>("/local/peers"),
        get::<Plans>("/local/plans"),
        get::<Shown>("/local/server-update"),
    )?;
    if json {
        return print_json(&json!({
            "server": host,
            "models": catalog,
            "account": account,
            "connected": connected,
            "requests": requests.plans,
            "update": update,
        }));
    }
    out::masthead(
        &format!("Hearthscale Server {}", host.version),
        vec![vec![span(
            format!("Serving on 127.0.0.1:{LOOPBACK_PORT}"),
            Tone::Dim,
        )]],
    );
    for (label, line) in summary(&host, &catalog, &account, &connected, &requests, &update) {
        out::field(label, &out::painted(&line));
    }
    println!();
    Ok(())
}

/// The Server at a glance, as `status` prints it and the dashboard's
/// overview shows it: the machine, its runtimes, the models loaded, the
/// account, the computers connected and the requests that wait.
fn summary(
    host: &Host,
    catalog: &ModelCatalog,
    account: &Account,
    connected: &[Connection],
    plans: &Plans,
    update: &Shown,
) -> Vec<(&'static str, Vec<Span>)> {
    let mib = |mib: u64| out::bytes(mib * 1024 * 1024);
    let mut lines = vec![
        ("Endpoint", cell(host.endpoint_id.clone())),
        ("Machine", cell(format!("{} memory", mib(host.memory_mib)))),
    ];
    for device in &host.devices {
        lines.push((
            "Device",
            cell(format!(
                "{} — {} free of {}",
                device.name,
                mib(device.free_mib),
                mib(device.total_mib)
            )),
        ));
    }
    for (index, engine) in host.engines.iter().enumerate() {
        let mut line = vec![
            span(format!("{} ", engine.name), Tone::Plain),
            span(engine.version.clone(), Tone::Dim),
            span("  ", Tone::Plain),
            match engine.state {
                EngineRunState::Running => span("running", Tone::Good),
                EngineRunState::Failed => span("failed", Tone::Bad),
                EngineRunState::Stopped => span("stopped", Tone::Dim),
            },
        ];
        if let Some(reason) = &engine.reason {
            line.push(span(format!(" — {reason}"), Tone::Dim));
        }
        lines.push((if index == 0 { "Runtimes" } else { "" }, line));
    }

    let installed = catalog
        .models
        .iter()
        .filter(|model| models::installed(model))
        .count();
    let loaded: Vec<_> = catalog
        .models
        .iter()
        .filter_map(|model| Some((model, model.instance.as_ref()?)))
        .collect();
    lines.push((
        "Models",
        cell(format!("{installed} installed, {} loaded", loaded.len())),
    ));
    for (model, instance) in loaded {
        let idle = match instance.idle_seconds {
            Some(seconds) => format!(", idle {}", out::seconds(seconds)),
            None => ", working".to_owned(),
        };
        lines.push((
            "",
            vec![
                span(format!("{} ", model.id), Tone::Plain),
                span(
                    match instance.context_length {
                        Some(context) => format!("{context} context{idle}"),
                        None => idle.trim_start_matches(", ").to_owned(),
                    },
                    Tone::Dim,
                ),
            ],
        ));
    }

    lines.push((
        "Account",
        cell(if account.linked {
            "linked"
        } else {
            "not linked"
        }),
    ));
    lines.push((
        "Connected",
        cell(match connected.len() {
            0 => "no other computer".to_owned(),
            n => out::count(n, "computer"),
        }),
    ));
    let waiting = plans
        .plans
        .iter()
        .filter(|plan| requests::asked(plan))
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
    if let Some(available) = &update.available {
        let how = match update.package {
            Package::Archive => "`hearthd update` installs it",
            Package::Container => "pull the newer image",
            Package::Window => "update in the Server window",
            Package::Client => "Hearthscale installs it",
        };
        lines.push((
            "Update",
            vec![span(
                format!("{} is available: {how}", available.version),
                Tone::Warn,
            )],
        ));
    }
    lines
}

/// Installs the newer version over this Server and waits until it serves
/// again.
async fn update(check: bool) -> Result<()> {
    let shown: Shown = post("/local/server-update/check", Value::Null).await?;
    let Some(available) = shown.available else {
        println!(
            "Hearthscale Server {} is the newest version.",
            shown.version
        );
        return Ok(());
    };
    if check {
        println!("Hearthscale Server {} is available.", available.version);
        return Ok(());
    }
    post::<IgnoredAny>("/local/server-update/install", Value::Null).await?;
    println!("Updating to {}…", available.version);
    loop {
        tokio::time::sleep(std::time::Duration::from_secs(1)).await;
        match get::<Shown>("/local/server-update").await {
            Ok(now) if now.version == available.version => break,
            Ok(Shown {
                error: Some(error), ..
            }) => anyhow::bail!(error),
            _ => {}
        }
    }
    println!(
        "{} Hearthscale Server {} is running.",
        out::good("✓"),
        available.version
    );
    Ok(())
}

async fn logs(lines: usize, follow: bool) -> Result<()> {
    let first: Page = get("/local/logs?after=0").await?;
    for entry in first
        .entries
        .iter()
        .skip(first.entries.len().saturating_sub(lines))
    {
        println!("{}", out::painted(&log_line(entry)));
    }
    if !follow {
        return Ok(());
    }
    let mut cursor = first.cursor;
    loop {
        tokio::time::sleep(std::time::Duration::from_secs(1)).await;
        let next: Page = get(&format!("/local/logs?after={cursor}")).await?;
        for entry in &next.entries {
            println!("{}", out::painted(&log_line(entry)));
        }
        cursor = next.cursor;
    }
}

/// A log entry on one line: its time in UTC, its level, its message and
/// its fields.
fn log_line(entry: &Entry) -> Vec<Span> {
    let level = match entry.level.as_str() {
        "ERROR" => span("ERROR", Tone::Bad),
        "WARN" => span("WARN ", Tone::Warn),
        level => span(format!("{level:<5}"), Tone::Dim),
    };
    let mut line = vec![
        span(
            format!("{} ", hearthd::log::clock(entry.time / 1000)),
            Tone::Dim,
        ),
        level,
        span(
            format!(
                " {}",
                entry.fields.get("message").map_or("", String::as_str)
            ),
            Tone::Plain,
        ),
    ];
    for (key, value) in &entry.fields {
        if key != "message" {
            line.push(span(format!(" {key}={value}"), Tone::Dim));
        }
    }
    line
}
