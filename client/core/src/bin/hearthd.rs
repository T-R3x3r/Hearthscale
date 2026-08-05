//! `hearthd` — the Hearth daemon, headless.
//!
//! A development and integration-test surface for `client/core`, not a shipped
//! product: it exists so the whole device side can be paired, run and debugged
//! before the Tauri shell exists, and so the broker integration test has
//! something to drive. The user-facing `hearth` CLI is roadmap
//! (`docs/mvp/00-overview.md`).

use std::path::PathBuf;
use std::sync::Arc;

use clap::{Parser, Subcommand};
use hearth_core::catalog::{Catalog, CatalogLoader};
use hearth_core::config::Config;
use hearth_core::daemon::{Daemon, DaemonError, DaemonEvent, Outcome};
use hearth_core::download::Downloader;
use hearth_core::hardware::HardwareProbe;
use hearth_core::pairing::PairingEvent;
use hearth_core::storage::{DeviceCredentials, MemoryStore, TokenStore};
use tokio::sync::{mpsc, oneshot};
use uuid::Uuid;

#[derive(Parser)]
#[command(name = "hearthd", about = "Hearth device daemon", version)]
struct Cli {
    /// Broker origin. Overrides HEARTH_BROKER_URL.
    #[arg(long, global = true)]
    broker_url: Option<String>,

    /// Web app origin, where the pairing code is entered.
    #[arg(long, global = true)]
    app_url: Option<String>,

    /// Data directory for model weights.
    #[arg(long, global = true)]
    data_dir: Option<PathBuf>,

    /// Path to the `llama-server` sidecar.
    #[arg(long, global = true)]
    engine_binary: Option<PathBuf>,

    /// Keep credentials in memory instead of the Keychain. For testing against
    /// a local broker without disturbing a real pairing.
    #[arg(long, global = true)]
    ephemeral: bool,

    /// Run with this device token instead of the stored credentials — for a
    /// local broker whose device row was seeded directly. Implies --ephemeral,
    /// so the real pairing is never touched.
    #[arg(long, global = true)]
    token: Option<String>,

    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Pair this Mac with a Hearthscale account.
    Pair,
    /// Serve inference until stopped.
    Run,
    /// Fetch a model's weights and stop.
    ///
    /// `run` downloads before it connects, so a first run is invisible in the
    /// web app until 9 GB has arrived. This pre-fetches instead, and is
    /// resumable — re-run it after an interruption.
    Download {
        /// Catalog id. Defaults to the recommendation for this Mac.
        #[arg(long)]
        model: Option<String>,
    },
    /// Show what this Mac is, what it would run, and whether it is paired.
    Status,
    /// List the compiled-in model catalog.
    Models,
    /// Forget the local credentials.
    ///
    /// Local only — this does not tell the broker anything. Unpair from the
    /// web app to actually revoke the device.
    Unpair,
    /// Manage what the agent may touch (`agent/policy.json`).
    ///
    /// The allowlist starts empty on purpose: until a folder is granted, the
    /// agent can read nothing. Phase 2's `request_directory` flow will grow it
    /// from inside a conversation; this is the direct route.
    #[command(subcommand)]
    Agent(AgentCommand),
}

#[derive(Subcommand)]
enum AgentCommand {
    /// Let the agent read files under a folder.
    Grant {
        path: String,
        /// Also let it create and change files there.
        #[arg(long)]
        write: bool,
    },
    /// Remove a granted folder.
    Revoke { path: String },
    /// Show the granted folders.
    Folders,
    /// Connect to the configured MCP servers and show their status and tools.
    Mcp,
    /// Show what the agent has been told to remember.
    ///
    /// Pruning is a user action, like granting a folder: the agent can add a
    /// note through a consent card, and only a human at the machine can
    /// remove one.
    Memory {
        /// Clear every recorded note.
        #[arg(long)]
        forget: bool,
    },
    /// Show the installed skills, and any that could not be loaded.
    Skills,
}

#[tokio::main]
async fn main() -> std::process::ExitCode {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "hearth_core=info,hearthd=info".into()),
        )
        .init();

    match run().await {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("error: {error}");
            std::process::ExitCode::FAILURE
        }
    }
}

async fn run() -> Result<(), DaemonError> {
    let cli = Cli::parse();
    let config = build_config(&cli)?;

    let store: Arc<dyn TokenStore> = match &cli.token {
        Some(token) => Arc::new(MemoryStore::seeded(DeviceCredentials {
            device_id: Uuid::new_v4(),
            device_token: token.clone(),
        })),
        None if cli.ephemeral => Arc::new(MemoryStore::new()),
        None => hearth_core::system_store(),
    };
    let probe: Arc<dyn HardwareProbe> = hearth_core::system_probe();

    match cli.command {
        Command::Models => print_models(&config).await,
        Command::Status => print_status(&config, store.as_ref(), probe.as_ref()).await,
        Command::Unpair => {
            store.clear()?;
            println!("Local credentials cleared.");
            println!("The broker still knows this device — unpair it at {}", config.app_url);
            Ok(())
        }
        Command::Pair => {
            let daemon = Daemon::new(config, store, probe).await?;
            let credentials = daemon.pair(&mut print_pairing_event).await?;
            println!("\n  Paired. Device id {}", credentials.device_id);
            println!("  Run `hearthd run` to bring it online.");
            Ok(())
        }
        Command::Run => serve(config, store, probe).await,
        Command::Download { model } => download(&config, probe.as_ref(), model.as_deref()).await,
        Command::Agent(AgentCommand::Mcp) => {
            mcp_status(&config, probe.as_ref()).await;
            Ok(())
        }
        Command::Agent(AgentCommand::Skills) => {
            skills_status(&config, probe.as_ref()).await;
            Ok(())
        }
        Command::Agent(command) => {
            agent_command(&config, command);
            Ok(())
        }
    }
}

/// Connect like the daemon would, wait for every server to settle (or 15 s),
/// and print what a turn would see. The tool budget depends on the loaded
/// model's window, so this asks the catalog which model this machine runs —
/// the same answer the daemon uses — and falls back to the conservative
/// floor when neither catalog nor cache is reachable.
async fn mcp_status(config: &Config, probe: &dyn HardwareProbe) {
    use hearth_core::agent::mcp::{McpConfig, McpHub, ServerState};

    let mcp_path = config.agent_mcp_path();
    let parsed = McpConfig::load(&mcp_path);
    if parsed.servers.is_empty() {
        println!("No MCP servers configured (or the file is invalid).");
        println!("Add servers to {}", mcp_path.display());
        return;
    }

    let context_length = model_context_length(config, probe).await;

    let natives: Vec<String> = hearth_core::agent::tools::Registry::new()
        .names()
        .iter()
        .map(|name| name.to_string())
        .collect();
    let hub = McpHub::start(parsed, natives);

    let deadline = tokio::time::Instant::now() + std::time::Duration::from_secs(15);
    loop {
        let settled = hub
            .statuses(context_length)
            .iter()
            .all(|status| !matches!(status.state, ServerState::Connecting));
        if settled || tokio::time::Instant::now() >= deadline {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(200)).await;
    }

    for status in hub.statuses(context_length) {
        let line = match &status.state {
            ServerState::Disabled => "disabled".to_owned(),
            ServerState::Connecting => {
                "still connecting (15 s) — is the server reachable?".to_owned()
            }
            ServerState::Failed { error } => format!("failed: {error}"),
            ServerState::Ready => match &status.skipped {
                Some(reason) => format!("ready, but skipped — {reason}"),
                None => format!("ready — {} tool(s)", status.tools.len()),
            },
        };
        println!("{}: {line}", status.name);
        for tool in &status.tools {
            println!("    {tool}");
        }
        for refusal in &status.refused {
            println!("    refused {refusal}");
        }
    }
    hub.shutdown();
}

/// What the daemon would load on this machine, and how wide its window is.
/// Both the tool budget and the skills index budget are shares of it, so a
/// status command that guessed would report a trim the daemon never makes.
async fn model_context_length(config: &Config, probe: &dyn HardwareProbe) -> Option<u32> {
    match (load_catalog(config).await, probe.inference_memory_bytes()) {
        (Ok(catalog), Ok(budget)) => {
            catalog.recommend(budget).ok().map(|model| model.context_length)
        }
        _ => {
            println!("(catalog unreachable — budget shown for the smallest window)\n");
            None
        }
    }
}

/// What a turn would see in the prompt: every skill that loaded, every
/// directory that did not, and whether the index fits.
async fn skills_status(config: &Config, probe: &dyn HardwareProbe) {
    use hearth_core::agent::skills::SkillSet;

    let dir = config.agent_skills_dir();
    let set = SkillSet::discover(&dir);
    if set.skills().is_empty() && set.skipped().is_empty() {
        println!("No skills installed.");
        println!("Add one as {}{}<name>{}SKILL.md", dir.display(), SEP, SEP);
        return;
    }

    for skill in set.skills() {
        println!("{}", skill.name);
        println!("    {}", skill.description);
    }
    // A skill that silently fails to load is indistinguishable from one the
    // model chose not to use, so every skip prints its reason.
    for skipped in set.skipped() {
        println!("{} — skipped: {}", skipped.dir, skipped.reason);
    }

    if let Some(note) = set.index(model_context_length(config, probe).await).note {
        println!("\n{note}");
    }
}

/// The platform's path separator, for the one place a path is composed in
/// prose rather than by `Path::join`.
const SEP: char = std::path::MAIN_SEPARATOR;

fn agent_command(config: &Config, command: AgentCommand) {
    use hearth_core::agent::policy::Policy;

    let path = config.agent_policy_path();
    let mut policy = Policy::load(&path);

    match command {
        AgentCommand::Grant { path: folder, write } => match policy.grant_folder(&folder, write) {
            Ok(()) => match policy.save(&path) {
                Ok(()) => println!(
                    "Granted. The agent can now {} files under {folder}.",
                    if write { "read and write" } else { "read" }
                ),
                Err(error) => eprintln!("could not write {}: {error}", path.display()),
            },
            Err(reason) => eprintln!("not granted: {reason}"),
        },
        AgentCommand::Revoke { path: folder } => {
            policy.revoke_folder(&folder);
            match policy.save(&path) {
                Ok(()) => println!("Revoked."),
                Err(error) => eprintln!("could not write {}: {error}", path.display()),
            }
        }
        // Async, so intercepted in `run()` before this sync helper.
        AgentCommand::Mcp => unreachable!("mcp is handled in run()"),
        AgentCommand::Memory { forget } => {
            let memory_path = config.agent_memory_path();
            if forget {
                match hearth_core::agent::memory::forget(&memory_path) {
                    Ok(()) => println!("Forgotten. The agent starts the next conversation blank."),
                    Err(error) => eprintln!("could not clear {}: {error}", memory_path.display()),
                }
                return;
            }
            let memory = hearth_core::agent::memory::Memory::load(&memory_path);
            if memory.is_empty() {
                println!("Nothing remembered yet.");
                println!("The agent records notes with your approval, as you work.");
            } else {
                println!("{}", memory.text());
                println!("\n{}", memory_path.display());
                println!("Clear it with `hearthd agent memory --forget`.");
            }
        }
        // Async, so intercepted in `run()` before this sync helper.
        AgentCommand::Skills => unreachable!("skills is handled in run()"),
        AgentCommand::Folders => {
            if policy.folders().is_empty() {
                println!("No folders granted. The agent cannot read anything yet.");
                println!("Grant one with `hearthd agent grant <absolute path>`.");
            } else {
                for folder in policy.folders() {
                    println!(
                        "{} ({})",
                        folder.path.display(),
                        if folder.write { "read + write" } else { "read-only" }
                    );
                }
            }
        }
    }
}

async fn download(
    config: &Config,
    probe: &dyn HardwareProbe,
    model_id: Option<&str>,
) -> Result<(), DaemonError> {
    let catalog = load_catalog(config).await?;
    let model = match model_id {
        Some(id) => catalog.require(id)?,
        None => catalog.recommend(probe.inference_memory_bytes()?)?,
    };

    let target = Downloader::destination(&config.models_dir(), model);
    println!("{} ({})", model.name, model.id);
    println!("  {:.1} GB → {}", gigabytes(model.size_bytes), target.display());

    // Coarse steps: this fires per network chunk, and 9 GB of near-identical
    // lines is not progress reporting.
    let mut last_percent = u32::MAX;
    let mut last_attempt = 0;
    let path = Downloader::new()
        .fetch(model, &config.models_dir(), &mut |progress| {
            // A resume is worth saying out loud: otherwise the percentage
            // appears to stall and then jump, with no explanation.
            if progress.attempt != last_attempt {
                last_attempt = progress.attempt;
                println!("  connection dropped — resuming (attempt {})", progress.attempt + 1);
            }
            let percent = (progress.fraction() * 100.0).floor() as u32;
            if percent != last_percent && percent.is_multiple_of(5) {
                last_percent = percent;
                println!(
                    "  {percent}% ({:.1}/{:.1} GB)",
                    gigabytes(progress.downloaded_bytes),
                    gigabytes(progress.total_bytes)
                );
            }
        })
        .await?;

    println!("\n  Verified and ready: {}", path.display());
    Ok(())
}

fn build_config(cli: &Cli) -> Result<Config, DaemonError> {
    let mut config = Config::from_env()?;
    if let Some(url) = &cli.broker_url {
        config.broker_url = url.trim_end_matches('/').to_owned();
    }
    if let Some(url) = &cli.app_url {
        config.app_url = url.trim_end_matches('/').to_owned();
    }
    if let Some(dir) = &cli.data_dir {
        config.data_dir = dir.clone();
    }
    if let Some(binary) = &cli.engine_binary {
        config.engine_binary = binary.clone();
        // A human picked it; backend selection stands aside.
        config.engine_binary_explicit = true;
    }
    Ok(config)
}

async fn serve(
    config: Config,
    store: Arc<dyn TokenStore>,
    probe: Arc<dyn HardwareProbe>,
) -> Result<(), DaemonError> {
    let daemon = Daemon::new(config, store, probe).await?;

    let (events_tx, mut events_rx) = mpsc::channel(256);
    let (shutdown_tx, shutdown_rx) = oneshot::channel();

    tokio::spawn(async move {
        // Every catchable "please stop", not just Ctrl-C. On Unix, `SIGTERM`
        // is what `pkill`, `killall`, a logout and a Lightsail-style container
        // stop all send; on Windows, console close and system shutdown arrive
        // as control events with a few seconds' grace. Routing them through
        // the graceful path is what stops a multi-gigabyte `llama-server`
        // being orphaned (`SHORTCUTS.md` §8.19).
        //
        // `SIGKILL`/`taskkill /F` cannot be caught by anyone; the pid file
        // swept at startup (and the job object, on Windows) is the backstop.
        #[cfg(unix)]
        let reason = {
            use tokio::signal::unix::{signal, SignalKind};

            let mut terminate = match signal(SignalKind::terminate()) {
                Ok(stream) => stream,
                Err(error) => {
                    eprintln!("warning: cannot listen for SIGTERM: {error}");
                    return;
                }
            };

            tokio::select! {
                result = tokio::signal::ctrl_c() => result.is_ok().then_some("interrupt"),
                _ = terminate.recv() => Some("terminate"),
            }
        };

        #[cfg(windows)]
        let reason = {
            use tokio::signal::windows::{ctrl_break, ctrl_close, ctrl_shutdown};

            let (Ok(mut brk), Ok(mut close), Ok(mut shutdown)) =
                (ctrl_break(), ctrl_close(), ctrl_shutdown())
            else {
                eprintln!("warning: cannot listen for console control events");
                return;
            };

            tokio::select! {
                result = tokio::signal::ctrl_c() => result.is_ok().then_some("interrupt"),
                _ = brk.recv() => Some("break"),
                _ = close.recv() => Some("console close"),
                _ = shutdown.recv() => Some("shutdown"),
            }
        };

        if let Some(reason) = reason {
            println!("\nStopping ({reason})…");
            let _ = shutdown_tx.send(());
        }
    });

    let printer = tokio::spawn(async move {
        while let Some(event) = events_rx.recv().await {
            print_daemon_event(&event);
        }
    });

    let outcome = daemon.run(events_tx, shutdown_rx).await?;
    printer.abort();

    match outcome {
        Outcome::ShutDown => Ok(()),
        Outcome::Replaced => {
            // The token is still valid — another copy of Hearth is simply
            // using it. Retrying would take the device back from it and start
            // the flap this exists to prevent.
            println!("Another copy of Hearth took this device over. This one has stopped.");
            Ok(())
        }
        Outcome::Revoked => {
            // Decision 3: park, do not reconnect. The shell shows a tray
            // "signed out" state here; headless, saying so and exiting is the
            // equivalent — the important half is that nothing retries.
            println!("This device was unpaired from your account. Credentials have been cleared.");
            println!("Run `hearthd pair` to connect it again.");
            Ok(())
        }
    }
}

async fn print_models(config: &Config) -> Result<(), DaemonError> {
    let catalog = load_catalog(config).await?;
    println!("Catalog v{} — {} models\n", catalog.version, catalog.models.len());

    for model in &catalog.models {
        println!("  {}", model.id);
        println!("    {} · {} · {} context", model.name, model.quant, model.context_length);
        println!(
            "    {:.1} GB download · needs {:.0} GB memory",
            gigabytes(model.size_bytes),
            gigabytes(model.min_memory_bytes)
        );
    }
    Ok(())
}

/// The catalog, fetched or cached.
///
/// Shared by the commands that only want to look at it. Each is a one-shot
/// CLI invocation, so there is nothing to keep it in.
async fn load_catalog(config: &Config) -> Result<Catalog, DaemonError> {
    Ok(CatalogLoader::new(config.catalog_url(), config.catalog_cache_path()).load().await?)
}

async fn print_status(
    config: &Config,
    store: &dyn TokenStore,
    probe: &dyn HardwareProbe,
) -> Result<(), DaemonError> {
    let hardware = probe.probe()?;
    println!("Hardware");
    println!("  {} · {:.0} GB unified memory", hardware.chip, gigabytes(hardware.memory_bytes));
    if let Some(name) = probe.suggested_device_name() {
        println!("  Device name: {name}");
    }

    println!("\nBroker");
    println!("  {}", config.broker_url);
    println!("  {}", config.device_socket_url()?);

    println!("\nPairing");
    match store.load()? {
        Some(credentials) => println!("  Paired · device {}", credentials.device_id),
        None => println!("  Not paired · run `hearthd pair`"),
    }

    let catalog = load_catalog(config).await?;
    println!("\nModel");
    match catalog.recommend(probe.inference_memory_bytes()?) {
        Ok(model) => {
            let weights = Downloader::destination(&config.models_dir(), model);
            println!("  Recommended: {} ({})", model.name, model.id);
            println!(
                "  Weights: {} {}",
                weights.display(),
                if weights.exists() { "· present" } else { "· not downloaded" }
            );
        }
        Err(error) => println!("  {error}"),
    }

    println!("\nEngine");
    match &config.engine_root {
        Some(root) if !config.engine_binary_explicit => {
            println!("  Backend root: {}", root.display());
            // The candidate order and offload `run` would use.
            for candidate in hearth_core::engine::backend::candidates(config) {
                println!(
                    "  {} · {} · gpu layers {}",
                    candidate.backend,
                    candidate.binary.display(),
                    candidate.gpu_layers_label()
                );
            }
        }
        _ => {
            println!(
                "  {} {}",
                config.engine_binary.display(),
                if config.engine_binary.exists() { "· present" } else { "· missing" }
            );
        }
    }

    Ok(())
}

fn print_pairing_event(event: DaemonEvent) {
    let DaemonEvent::Pairing(event) = event else { return };

    match event {
        PairingEvent::CodeIssued { code, verification_url, .. } => {
            println!("\n  Go to {verification_url}");
            println!("  Enter this code: {code}\n");
            println!("  Waiting…");
        }
        PairingEvent::StillWaiting => {}
        PairingEvent::Throttled { retry_after } => {
            println!("  Broker asked us to slow down; retrying in {retry_after:?}");
        }
    }
}

fn print_daemon_event(event: &DaemonEvent) {
    match event {
        DaemonEvent::Download { model, progress } => {
            // Coarse steps only: this fires per network chunk, and a scrolling
            // log of 40 000 near-identical lines is not progress reporting.
            let percent = (progress.fraction() * 100.0).floor() as u32;
            if progress.downloaded_bytes == progress.total_bytes || percent.is_multiple_of(5) {
                println!(
                    "  downloading {model}: {percent}% ({:.1}/{:.1} GB)",
                    gigabytes(progress.downloaded_bytes),
                    gigabytes(progress.total_bytes)
                );
            }
        }
        DaemonEvent::ModelReady { model } => println!("  model ready: {model}"),
        DaemonEvent::EngineStarted { port } => {
            println!("  llama-server listening on 127.0.0.1:{port}");
        }
        DaemonEvent::Connected => println!("  connected to the broker — this Mac is online"),
        DaemonEvent::Disconnected { reason } => println!("  disconnected: {reason}"),
        DaemonEvent::Reconnecting { attempt, retry_in } => {
            println!("  reconnecting (attempt {attempt}) in {retry_in:?}");
        }
        DaemonEvent::RequestStarted { request_id } => println!("  → request {request_id}"),
        DaemonEvent::RequestFinished { request_id, finish_reason } => {
            println!("  ← request {request_id} finished ({finish_reason:?})");
        }
        DaemonEvent::RequestFailed { request_id, code, message } => {
            println!("  ← request {request_id} failed [{code}] {message}");
        }
        DaemonEvent::EngineCrashed { retry_in } => {
            println!("  llama-server exited — going offline, restarting in {retry_in:?}");
        }
        DaemonEvent::EngineFailed { error, retry_in } => {
            println!("  llama-server failed to start ({error}); retrying in {retry_in:?}");
        }
        DaemonEvent::State(state) => println!("  state: {state:?}"),
        DaemonEvent::Pairing(_) => {}
    }
}

/// Decimal GB, matching how storage and downloads are labelled everywhere else.
fn gigabytes(bytes: u64) -> f64 {
    bytes as f64 / 1_000_000_000.0
}
