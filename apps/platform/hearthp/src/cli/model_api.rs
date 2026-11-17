//! `hearthscale model-api [on | off | new-token]`: the model API's switch,
//! address and token, and the models it serves; `on` and `off` turn it on
//! and off, and `new-token` replaces the token.
//!
//! `hearthscale launch <tool> [--model <id>] [-- <arguments>]`: starts a
//! coding tool of `models::CODING_TOOLS` in the working folder on a model
//! the model API serves, turning the model API on first where it is off.
//! The tool reads the address, the token and the model from its
//! environment and its command line alone, so no file of the tool changes
//! and the tool started on its own keeps the person's own setup. The tool
//! shares the terminal, and the command ends with the tool's exit code.

use std::io::{IsTerminal, Write};
use std::path::PathBuf;
use std::process::ExitCode;

use contract::model_api::{ModelApiLaunch, ModelApiModel, ModelApiState};
use hyper::Method;
use models::{CODING_TOOLS, CodingTool, coding_tool};
use serde_json::json;

use super::Outcome;
use super::attach::{Target, with_daemon};
use super::client::Client;
use super::terminal::printable;

/// The section that says how to install each coding tool.
const INSTALL_PAGE: &str = "https://hearthscale.com/docs/app/extend/coding-tools#install";

/// The program a tool runs as, on the path: on Windows the first one with
/// an extension of `PATHEXT`, since a package manager can put a script for
/// another shell, with no extension, beside it.
fn tool_program(tool: &CodingTool) -> Option<PathBuf> {
    let mut found = which::which_all(tool.word).ok()?;
    if !cfg!(windows) {
        return found.next();
    }
    let runs = std::env::var("PATHEXT").unwrap_or_default().to_lowercase();
    found.find(|program| {
        program
            .extension()
            .and_then(|extension| extension.to_str())
            .is_some_and(|extension| {
                runs.split(';')
                    .any(|listed| listed.strip_prefix('.') == Some(&extension.to_lowercase()))
            })
    })
}

async fn read_state(client: &Client) -> Result<ModelApiState, String> {
    Ok(client.call(Method::GET, "/model-api", None).await?)
}

async fn switched(client: &Client, on: bool) -> Result<ModelApiState, String> {
    Ok(client
        .call(Method::PUT, "/model-api", Some(&json!({ "on": on })))
        .await?)
}

/// The state as the command prints it: the switch with the address, or
/// with why the port does not listen where a problem keeps it closed, the
/// token, and each model with its id and the tokens one request of it may
/// hold.
fn print_state(state: &ModelApiState) {
    match (state.on, &state.problem) {
        (true, Some(problem)) => println!("on, not listening: {}", printable(problem)),
        (true, None) => println!("on at {}", state.address),
        (false, Some(problem)) => println!("off: {}", printable(problem)),
        (false, None) => println!("off"),
    }
    if let Some(token) = &state.token {
        println!("token {token}");
    }
    if state.models.is_empty() {
        if state.problem.is_none() {
            println!("no model is ready on a Hearthscale Server this device uses");
        }
        return;
    }
    println!("models:");
    for model in &state.models {
        let window = model
            .context_tokens
            .map(|tokens| format!(", {tokens} tokens"))
            .unwrap_or_default();
        println!(
            "  {}: {}, {}{window}",
            printable(&model.id),
            printable(&model.name),
            printable(&model.device)
        );
    }
}

pub async fn model_api(data_root: PathBuf, verb: Option<String>) -> Outcome {
    with_daemon(&Target::local(data_root), |client| async move {
        let state = match verb.as_deref() {
            None => read_state(&client).await?,
            Some("on") => switched(&client, true).await?,
            Some("off") => switched(&client, false).await?,
            Some("new-token") => client.call(Method::POST, "/model-api/token", None).await?,
            Some(_) => return Err("usage: hearthscale model-api [on | off | new-token]".into()),
        };
        print_state(&state);
        Ok(if state.problem.is_some() {
            ExitCode::FAILURE
        } else {
            ExitCode::SUCCESS
        })
    })
    .await
}

/// The model a person picks by its number among those the model API
/// serves, asked in the terminal.
async fn pick(models: &[ModelApiModel]) -> Result<ModelApiModel, String> {
    if models.is_empty() {
        return Err("no model is ready on a Hearthscale Server this device uses".into());
    }
    if !std::io::stdin().is_terminal() || !std::io::stdout().is_terminal() {
        return Err(
            "name a model with --model <id>; `hearthscale model-api` lists the models".into(),
        );
    }
    for (n, model) in models.iter().enumerate() {
        println!(
            "  {}  {}, {}",
            n + 1,
            printable(&model.name),
            printable(&model.device)
        );
    }
    print!("model number: ");
    let _ = std::io::stdout().flush();
    let line = tokio::task::spawn_blocking(|| {
        let mut line = String::new();
        std::io::stdin().read_line(&mut line).map(|_| line)
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())?;
    let answer = line.trim();
    answer
        .parse::<usize>()
        .ok()
        .and_then(|n| n.checked_sub(1))
        .and_then(|at| models.get(at))
        .cloned()
        .ok_or_else(|| format!("no model is numbered \"{}\"", printable(answer)))
}

/// Why the model API does not serve a model by the id a command names, in
/// the platform's words: it gave out no such id, or the model's device is
/// off or does not answer now.
async fn unserved(client: &Client, tool: &CodingTool, id: &str) -> String {
    let query: String = url::form_urlencoded::Serializer::new(String::new())
        .append_pair("tool", tool.word)
        .append_pair("model", id)
        .finish();
    match client
        .call::<ModelApiLaunch>(Method::GET, &format!("/model-api/launch?{query}"), None)
        .await
    {
        Err(failure) => printable(&String::from(failure)),
        Ok(_) => format!(
            "The model API does not serve \"{}\" now. `hearthscale model-api` lists the models it serves.",
            printable(id)
        ),
    }
}

/// The model API on, with the address, the token and the model a tool
/// starts on: the model the command names, else the one the person picks.
async fn prepared(
    data_root: PathBuf,
    tool: &CodingTool,
    model: Option<String>,
) -> Result<(String, String, ModelApiModel), String> {
    with_daemon(&Target::local(data_root), |client| async move {
        let mut state = read_state(&client).await?;
        if !state.on || state.problem.is_some() {
            state = switched(&client, true).await?;
            if let Some(problem) = &state.problem {
                return Err(printable(problem));
            }
            println!("the model API is now on at {}", state.address);
        }
        let token = state
            .token
            .clone()
            .ok_or("the model API holds no token; run `hearthscale model-api new-token`")?;
        let model = match model {
            Some(id) => match state.models.iter().find(|m| m.id == id) {
                Some(model) => model.clone(),
                None => return Err(unserved(&client, tool, &id).await),
            },
            None => pick(&state.models).await?,
        };
        Ok((state.address, token, model))
    })
    .await
}

/// The tool's program, set up for the model API by its entry of the table:
/// the variables it gets set and those kept from it left out, the token in
/// the environment alone, and the arguments before the person's own.
fn command(
    tool: &CodingTool,
    program: &std::path::Path,
    address: &str,
    token: &str,
    model: &ModelApiModel,
) -> tokio::process::Command {
    let no_proxy: Vec<String> = ["NO_PROXY", "no_proxy"]
        .into_iter()
        .filter_map(|name| std::env::var(name).ok())
        .collect();
    let launch = tool.launch(address, &model.id, model.context_tokens, token, &no_proxy);
    let mut command = tokio::process::Command::new(program);
    for name in tool.cleared {
        command.env_remove(name);
    }
    command.envs(launch.env).args(launch.args);
    command
}

/// The exit code a command ends with for the tool's: the tool's own where
/// one byte holds it; on Unix, 128 and the number of the signal that ended
/// it, as a shell gives it; else a failure.
fn exit_code(status: std::process::ExitStatus) -> ExitCode {
    #[cfg(unix)]
    if let Some(signal) = std::os::unix::process::ExitStatusExt::signal(&status) {
        return u8::try_from(128 + signal).map_or(ExitCode::FAILURE, ExitCode::from);
    }
    match status.code().map(u8::try_from) {
        Some(Ok(code)) => ExitCode::from(code),
        _ => ExitCode::FAILURE,
    }
}

pub async fn launch(
    data_root: PathBuf,
    tool: String,
    model: Option<String>,
    rest: Vec<String>,
) -> Outcome {
    let tool = coding_tool(&tool).ok_or_else(|| {
        let words: Vec<&str> = CODING_TOOLS.iter().map(|tool| tool.word).collect();
        format!(
            "no coding tool \"{}\"; `hearthscale launch` starts {}",
            printable(&tool),
            words.join(", ")
        )
    })?;
    let program = tool_program(tool).ok_or_else(|| {
        format!(
            "{} is not installed on this device. To install it, see {INSTALL_PAGE}",
            tool.name
        )
    })?;
    let (address, token, model) = prepared(data_root, tool, model).await?;
    // A Ctrl-C in the shared terminal is the tool's to answer: this
    // command takes it from before the tool starts, and waits for the tool
    // to end rather than ending before it.
    let mut interrupts = Interrupts::new()?;
    let mut child = command(tool, &program, &address, &token, &model)
        .args(&rest)
        .spawn()
        .map_err(|e| format!("{} did not start: {e}", program.display()))?;
    let status = loop {
        tokio::select! {
            status = child.wait() => break status.map_err(|e| e.to_string())?,
            () = interrupts.next() => {}
        }
    };
    Ok(exit_code(status))
}

/// The terminal's interrupts to this command, taken from the moment it is
/// made, so none ends the command while its tool runs.
struct Interrupts {
    #[cfg(unix)]
    signal: tokio::signal::unix::Signal,
    #[cfg(windows)]
    signal: tokio::signal::windows::CtrlC,
}

impl Interrupts {
    fn new() -> Result<Interrupts, String> {
        #[cfg(unix)]
        let signal = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::interrupt());
        #[cfg(windows)]
        let signal = tokio::signal::windows::ctrl_c();
        Ok(Interrupts {
            signal: signal.map_err(|e| e.to_string())?,
        })
    }

    async fn next(&mut self) {
        self.signal.recv().await;
    }
}
