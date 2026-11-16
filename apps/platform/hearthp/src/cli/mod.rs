//! The command line: the words each command takes, read with clap, and
//! the command they run. A wrong word prints the usage line; a command
//! that fails prints its reason on standard error and exits with 1.
//!
//!   hearthscale serve [--data-root <dir>] [--port <n>] [--dev]   run the daemon
//!   hearthscale stop                                     drain and stop the daemon
//!   hearthscale doctor                                   the daemon, its apps, providers and engine
//!   hearthscale authority                                tail the authority log
//!   hearthscale cards [<card> <option>|no]               the open cards; answer one
//!   hearthscale model role <kind> [card]                 read or set the card a kind runs on
//!   hearthscale model-api [on|off|new-token]             the model API's switch, address, token and models
//!   hearthscale launch <claude|codex> [--model <id>] [-- <arguments>]
//!                                                        a coding tool in this folder on the model API
//!   hearthscale level [app] [level] [--confirm]          read or set an app's permission level
//!   hearthscale account [link|unlink|cancel]             the account link and the account's computers
//!   hearthscale connector login <id>                     sign an http connector in with no window
//!   hearthscale app login <app>                          sign an app in to its service with no window
//!   hearthscale chat <text>                              one completion on the chat role
//!   hearthscale dev [dir]                                build and dev-link a project, rebuilding on change
//!   hearthscale logs [app]                               follow the daemon's local log
//!   hearthscale pack [dir]                               the release zips, the tag and the consent facts
//!   hearthscale publish [dir]                            pack, tag, push and create the GitHub release
//!   hearthscale import <dir>                             the app.json of an OpenAI app's folder
//!   hearthscale sandbox [status]                         the fence's probe
//!   hearthscale fsck                                     check and repair a data root, alone
//!   hearthscale backup <file>                            the profile and the shared settings, alone
//!   hearthscale restore [--replace] <file>               a backup into this computer, alone
//!   hearthscale pair [endpoint id]                       pair with a computer; alone, the pairings
//!   hearthscale unpair <computer>                        forget a paired computer on both sides
//!
//! `hearthscale --on <computer> <command>` runs `stop`, `authority`,
//! `cards`, `model`, `level`, `account`, `connector`, `app` or `chat` on
//! a computer this one drives.

mod account;
mod app;
mod attach;
mod authority;
mod browser;
mod bundle;
mod cards;
mod chat;
mod client;
mod connector;
mod dev;
mod doctor;
mod fsck;
mod import;
mod level;
mod logs;
mod model;
mod model_api;
mod pack;
mod pair;
mod profile;
mod publish;
mod sandbox;
mod serve;
mod terminal;
mod theme;

use std::future::Future;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use clap::error::{ContextKind, ContextValue, ErrorKind};
use clap::{Args, Parser, Subcommand};
use toolkit::paths::resolve;

use crate::paths::{platform_data_root, shared_root};
use attach::Target;

pub const USAGE: &str = "usage: hearthscale <serve [--data-root <dir>] [--port <n>] [--dev] | stop | doctor | authority | cards [<card> <option>|no] | model role <kind> [card] | model-api [on|off|new-token] | launch <claude|codex> [--model <id>] [-- <arguments>] | level [app] [level] [--confirm] | account [link|unlink|cancel] | connector login <id> | app login <app> | chat <text> | dev [dir] | logs [app] | pack [dir] | publish [dir] | import <dir> | sandbox [status] | fsck | backup <file> | restore [--replace] <file> | pair [endpoint id] | unpair <device>>, or --on <device> <command>";

#[derive(Parser)]
#[command(
    name = "hearthscale",
    disable_help_flag = true,
    disable_help_subcommand = true,
    disable_version_flag = true
)]
struct Line {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    Serve(ServeArgs),
    Stop,
    Doctor,
    Authority,
    Cards {
        #[arg(trailing_var_arg = true, allow_hyphen_values = true)]
        words: Vec<String>,
    },
    Model {
        #[arg(trailing_var_arg = true, allow_hyphen_values = true)]
        words: Vec<String>,
    },
    ModelApi {
        verb: Option<String>,
    },
    Launch(LaunchArgs),
    Level(LevelArgs),
    Account {
        verb: Option<String>,
    },
    Connector {
        #[arg(trailing_var_arg = true, allow_hyphen_values = true)]
        words: Vec<String>,
    },
    App {
        #[arg(trailing_var_arg = true, allow_hyphen_values = true)]
        words: Vec<String>,
    },
    Chat {
        #[arg(trailing_var_arg = true, allow_hyphen_values = true)]
        words: Vec<String>,
    },
    Dev {
        dir: Option<PathBuf>,
    },
    Logs {
        app: Option<String>,
    },
    Pack {
        dir: Option<PathBuf>,
    },
    Publish {
        dir: Option<PathBuf>,
    },
    Import {
        #[arg(trailing_var_arg = true, allow_hyphen_values = true)]
        dirs: Vec<PathBuf>,
    },
    Sandbox {
        verb: Option<String>,
    },
    Fsck,
    Backup {
        file: PathBuf,
    },
    Restore {
        file: PathBuf,
        #[arg(long)]
        replace: bool,
    },
    Pair {
        endpoint_id: Option<String>,
    },
    Unpair {
        computer: String,
    },
}

#[derive(Args)]
#[command(args_override_self = true)]
pub struct ServeArgs {
    #[arg(long = "data-root", value_name = "dir")]
    data_root: Option<PathBuf>,
    #[arg(long, value_name = "n", allow_negative_numbers = true)]
    port: Option<String>,
    #[arg(long)]
    dev: bool,
}

#[derive(Args)]
#[command(args_override_self = true)]
struct LaunchArgs {
    tool: String,
    #[arg(long, value_name = "id")]
    model: Option<String>,
    /// The words after `--`, which the tool takes as they are.
    #[arg(last = true, allow_hyphen_values = true)]
    rest: Vec<String>,
}

#[derive(Args)]
#[command(args_override_self = true)]
struct LevelArgs {
    app: Option<String>,
    level: Option<String>,
    #[arg(long)]
    confirm: bool,
}

/// The names of the commands, so a word that names none prints the usage
/// as an answer rather than as a refusal.
const COMMANDS: [&str; 24] = [
    "serve",
    "stop",
    "doctor",
    "authority",
    "cards",
    "model",
    "model-api",
    "launch",
    "level",
    "account",
    "connector",
    "app",
    "chat",
    "dev",
    "logs",
    "pack",
    "publish",
    "import",
    "sandbox",
    "fsck",
    "backup",
    "restore",
    "pair",
    "unpair",
];

/// The commands `--on` runs on a paired computer: those that only talk to
/// its daemon.
const DRIVEN: [&str; 9] = [
    "stop",
    "authority",
    "cards",
    "model",
    "level",
    "account",
    "connector",
    "app",
    "chat",
];

/// What a command answers: its exit code, or the reason it failed.
pub type Outcome = Result<ExitCode, String>;

/// The words of a refused command line: an option missing its value is
/// named, and any other wrong word prints the usage.
fn refusal(error: &clap::Error) -> String {
    let missing = matches!(error.kind(), ErrorKind::InvalidValue)
        && matches!(error.get(ContextKind::InvalidValue), Some(ContextValue::String(v)) if v.is_empty());
    match error.get(ContextKind::InvalidArg) {
        Some(ContextValue::String(arg)) if missing => {
            let flag = arg.split_whitespace().next().unwrap_or(arg);
            format!("{flag} needs a value")
        }
        _ => USAGE.into(),
    }
}

pub fn run(mut argv: Vec<String>) -> ExitCode {
    let on = match argv.first().map(String::as_str) {
        Some("--on") if argv.len() > 1 => {
            let computer = argv[1].clone();
            argv.drain(..2);
            Some(computer)
        }
        Some("--on") => return failed("--on needs a value".into()),
        _ => None,
    };
    if on.is_some()
        && !argv
            .first()
            .is_some_and(|word| DRIVEN.contains(&word.as_str()))
    {
        return failed(format!(
            "--on runs one of {} on a paired device",
            DRIVEN.join(", ")
        ));
    }
    // A chat's text may hold the word "help", so only the switches count
    // among a command's words, and none of the words after `--`, which a
    // command hands on as they are.
    let first = argv.first().map(String::as_str);
    let asks_help = argv
        .iter()
        .take_while(|a| *a != "--")
        .any(|a| a == "--help" || a == "-h");
    if first.is_none_or(|word| word == "help") || asks_help {
        println!("{USAGE}");
        return ExitCode::SUCCESS;
    }
    if !first.is_some_and(|word| COMMANDS.contains(&word)) {
        println!("{USAGE}");
        return ExitCode::FAILURE;
    }
    let line = match Line::try_parse_from(std::iter::once("hearthscale".to_string()).chain(argv)) {
        Ok(line) => line,
        Err(error) => return failed(refusal(&error)),
    };
    let outcome = match line.command {
        Command::Serve(args) => serve::serve(args),
        // A question a window answered first still waits for a line of
        // standard input on a thread of its own; the command ends without
        // waiting for it.
        command => match runtime() {
            Ok(runtime) => {
                let outcome = runtime.block_on(dispatch(command, on));
                runtime.shutdown_background();
                outcome
            }
            Err(words) => Err(words),
        },
    };
    match outcome {
        Ok(code) => code,
        Err(words) => failed(words),
    }
}

fn failed(words: String) -> ExitCode {
    eprintln!("{words}");
    ExitCode::FAILURE
}

/// The runtime a command runs on: one thread, which the bundler's client
/// needs, and plenty for a command's few requests.
fn runtime() -> Result<tokio::runtime::Runtime, String> {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(|e| e.to_string())
}

/// A folder a command names, absolute; the working folder when it names
/// none.
fn folder(dir: Option<PathBuf>) -> PathBuf {
    resolve(dir.as_deref().unwrap_or(Path::new(".")))
}

/// Runs a client command after it reads the data root.
async fn with_root<F, Fut>(run: F) -> Outcome
where
    F: FnOnce(PathBuf) -> Fut,
    Fut: Future<Output = Outcome>,
{
    run(platform_data_root()?).await
}

/// Runs a client command on the daemon `on` names, or on this computer's.
async fn with_target<F, Fut>(on: Option<String>, run: F) -> Outcome
where
    F: FnOnce(Target) -> Fut,
    Fut: Future<Output = Outcome>,
{
    let data_root = platform_data_root()?;
    run(Target { data_root, on }).await
}

async fn dispatch(command: Command, on: Option<String>) -> Outcome {
    match command {
        Command::Serve(_) => unreachable!("serve runs on its own runtime"),
        Command::Stop => with_target(on, attach::stop).await,
        Command::Doctor => with_root(doctor::doctor).await,
        Command::Authority => with_target(on, authority::authority).await,
        Command::Cards { words } => with_target(on, |target| cards::cards(target, words)).await,
        Command::Model { words } => {
            let (Some("role"), Some(kind)) = (
                words.first().map(String::as_str),
                words.get(1).filter(|k| !k.is_empty()),
            ) else {
                return Err("usage: hearthscale model role <kind> [card]".into());
            };
            let card = words.get(2).cloned();
            let kind = kind.clone();
            with_target(on, |target| model::role(target, kind, card)).await
        }
        Command::ModelApi { verb } => with_root(|root| model_api::model_api(root, verb)).await,
        Command::Launch(args) => {
            with_root(|root| model_api::launch(root, args.tool, args.model, args.rest)).await
        }
        Command::Level(args) => {
            with_target(on, |target| {
                level::level(target, args.app, args.level, args.confirm)
            })
            .await
        }
        Command::Account { verb } => with_target(on, |target| account::account(target, verb)).await,
        Command::Connector { words } => {
            let (Some("login"), Some(id)) = (
                words.first().map(String::as_str),
                words.get(1).filter(|id| !id.is_empty()),
            ) else {
                return Err("usage: hearthscale connector login <id>".into());
            };
            let id = id.clone();
            with_target(on, |target| connector::login(target, id)).await
        }
        Command::App { words } => {
            let (Some("login"), Some(app)) = (
                words.first().map(String::as_str),
                words.get(1).filter(|app| !app.is_empty()),
            ) else {
                return Err("usage: hearthscale app login <app>".into());
            };
            let app = app.clone();
            with_target(on, |target| app::login(target, app)).await
        }
        Command::Chat { words } => {
            let text = words.join(" ");
            with_target(on, |target| chat::chat(target, text)).await
        }
        Command::Dev { dir } => {
            let source = folder(dir);
            with_root(|root| dev::dev(root, source)).await
        }
        Command::Logs { app } => with_root(|root| logs::logs(root, app)).await,
        Command::Pack { dir } => pack::pack_folder(&folder(dir))
            .await
            .map(|_| ExitCode::SUCCESS),
        Command::Publish { dir } => publish::publish(&folder(dir)).await,
        Command::Import { dirs } => {
            let [dir] = dirs.as_slice() else {
                return Err("usage: hearthscale import <dir>".into());
            };
            import::import(&resolve(dir)).await
        }
        Command::Sandbox { verb } => with_root(|root| sandbox::sandbox(root, verb)).await,
        Command::Fsck => fsck::fsck(&platform_data_root()?),
        Command::Backup { file } => {
            profile::backup(&platform_data_root()?, &shared_root()?, &resolve(&file))
        }
        Command::Restore { file, replace } => profile::restore(
            &platform_data_root()?,
            &shared_root()?,
            &resolve(&file),
            replace,
        ),
        Command::Pair { endpoint_id: None } => with_root(pair::list).await,
        Command::Pair {
            endpoint_id: Some(id),
        } => with_root(|root| pair::pair(root, id)).await,
        Command::Unpair { computer } => with_root(|root| pair::unpair(root, computer)).await,
    }
}
