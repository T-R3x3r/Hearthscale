//! `hearthp`: the platform daemon.
//!
//!   hearthscale serve [--data-root <dir>] [--port <n>] [--dev]   run the daemon

mod boot;
mod discovery;
mod events;
mod format;
mod log;
mod paths;
mod server;

use std::collections::HashMap;
use std::io::Write;
use std::path::Path;
use std::process::ExitCode;

use authority::paths::resolve;

use crate::boot::BootError;

const USAGE: &str = "usage: hearthscale <serve [--data-root <dir>] [--port <n>] [--dev]>";

/// The switches that take no value.
const SWITCHES: [&str; 1] = ["dev"];

/// The `--name value` pairs, the switches and the positional words of a
/// command line; a `--switch` takes no value.
struct Args {
    flags: HashMap<String, String>,
    switches: Vec<String>,
    words: Vec<String>,
}

fn parse_args(argv: &[String]) -> Result<Args, String> {
    let mut args = Args {
        flags: HashMap::new(),
        switches: Vec::new(),
        words: Vec::new(),
    };
    let mut i = 0;
    while i < argv.len() {
        let arg = &argv[i];
        if let Some(name) = arg.strip_prefix("--") {
            if SWITCHES.contains(&name) {
                args.switches.push(name.to_string());
            } else {
                match argv.get(i + 1) {
                    Some(value) if !value.starts_with("--") => {
                        args.flags.insert(name.to_string(), value.clone());
                        i += 1;
                    }
                    _ => return Err(format!("{arg} needs a value")),
                }
            }
        } else {
            args.words.push(arg.clone());
        }
        i += 1;
    }
    Ok(args)
}

fn serve(argv: &[String]) -> Result<ExitCode, String> {
    let args = parse_args(argv)?;
    if !args.words.is_empty() {
        return Err(USAGE.into());
    }
    let port = match args.flags.get("port") {
        None => 0,
        Some(text) => text
            .parse::<u16>()
            .map_err(|_| format!("--port {text} is not a port"))?,
    };
    let data_root = match args.flags.get("data-root") {
        Some(dir) => resolve(Path::new(dir)),
        None => paths::platform_data_root()?,
    };
    let dev = args.switches.iter().any(|s| s == "dev");
    let runtime = tokio::runtime::Runtime::new().map_err(|e| e.to_string())?;
    runtime.block_on(async move {
        let mut daemon = match boot::start(&data_root, port, dev).await {
            Ok(daemon) => daemon,
            Err(BootError::Busy(holder)) => {
                eprintln!("refused: {holder}");
                return Ok(ExitCode::FAILURE);
            }
            Err(BootError::Failed(message)) => return Err(message),
        };
        println!("hearthp listening on 127.0.0.1:{}", daemon.port);
        println!("data root {}", daemon.data_root.display());
        tokio::select! {
            _ = tokio::signal::ctrl_c() => println!("closing"),
            _ = daemon.shutdown.recv() => {}
        }
        daemon.close().await;
        let _ = std::io::stdout().flush();
        std::process::exit(0);
    })
}

fn main() -> ExitCode {
    let argv: Vec<String> = std::env::args().skip(1).collect();
    let help = |a: &String| a == "--help" || a == "-h";
    let Some(command) = argv.first() else {
        println!("{USAGE}");
        return ExitCode::SUCCESS;
    };
    if command == "help" || argv.iter().any(help) {
        println!("{USAGE}");
        return ExitCode::SUCCESS;
    }
    let outcome = match command.as_str() {
        "serve" => serve(&argv[1..]),
        _ => {
            println!("{USAGE}");
            return ExitCode::FAILURE;
        }
    };
    match outcome {
        Ok(code) => code,
        Err(message) => {
            eprintln!("{message}");
            ExitCode::FAILURE
        }
    }
}
