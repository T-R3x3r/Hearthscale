//! `hearthscale model-api [on | off | new-token]`: the model API's switch,
//! address and token, and the models it serves; `on` and `off` turn it on
//! and off, and `new-token` replaces the token.
//!
//! `hearthscale launch <claude | codex> [--model <id>] [-- <arguments>]`:
//! starts a coding tool in the working folder on a model the model API
//! serves, turning the model API on first where it is off. The tool reads
//! the address, the token and the model from its environment and its
//! command line alone, so no file of the tool changes and the tool started
//! on its own keeps the person's own setup. The tool shares the terminal,
//! and the command ends with the tool's exit code.

use std::io::{IsTerminal, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use contract::model_api::{CodingTool, ModelApiLaunch, ModelApiModel, ModelApiState};
use hyper::Method;
use models::tool_program;
use serde_json::json;

use super::Outcome;
use super::attach::{Target, with_daemon};
use super::client::Client;
use super::terminal::printable;

/// The section that says how to install each coding tool.
const INSTALL_PAGE: &str = "https://hearthscale.com/docs/app/extend/coding-tools#install";

/// The provider a Codex started on the model API runs on, defined on its
/// command line.
const CODEX_PROVIDER: &str = "hearthscale";

/// The variable a Codex started on the model API reads the token from.
const CODEX_TOKEN: &str = "HEARTHSCALE_MODEL_API_TOKEN";

const LAUNCH_USAGE: &str =
    "usage: hearthscale launch <claude | codex> [--model <id>] [-- <arguments>]";

/// A tool's name as its maker writes it.
fn tool_name(tool: CodingTool) -> &'static str {
    match tool {
        CodingTool::Claude => "Claude Code",
        CodingTool::Codex => "Codex",
    }
}

async fn read_state(client: &Client) -> Result<ModelApiState, String> {
    Ok(client.call(Method::GET, "/model-api", None).await?)
}

async fn switched(client: &Client, on: bool) -> Result<ModelApiState, String> {
    Ok(client
        .call(Method::PUT, "/model-api", Some(&json!({ "on": on })))
        .await?)
}

/// The state as the command prints it: the switch with the address, why
/// the port does not listen, the token, and each model with its id and
/// the tokens one request of it may hold.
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
        println!("no model is ready on a Hearthscale Server this device uses");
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
async fn unserved(client: &Client, tool: CodingTool, id: &str) -> String {
    let query: String = url::form_urlencoded::Serializer::new(String::new())
        .append_pair("tool", tool.program())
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
    tool: CodingTool,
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

/// A value as a TOML string, which Codex reads a `-c` value as.
fn toml_string(value: &str) -> String {
    serde_json::to_string(value).expect("a string serialises")
}

/// The variables of Claude Code that send its requests elsewhere, name
/// another model, or carry another credential or header: each one the
/// person set is kept from it.
const CLAUDE_KEPT_OUT: [&str; 19] = [
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_CUSTOM_HEADERS",
    "ANTHROPIC_UNIX_SOCKET",
    "ANTHROPIC_SMALL_FAST_MODEL",
    "ANTHROPIC_DEFAULT_MODEL",
    "ANTHROPIC_CUSTOM_MODEL_OPTION",
    "CLAUDE_CODE_API_BASE_URL",
    "CLAUDE_CODE_USE_BEDROCK",
    "CLAUDE_CODE_USE_VERTEX",
    "CLAUDE_CODE_USE_FOUNDRY",
    "CLAUDE_CODE_USE_ANTHROPIC_AWS",
    "CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD",
    "CLAUDE_CODE_USE_MANTLE",
    "CLAUDE_CODE_USE_GATEWAY",
    "CLAUDE_CODE_SUBAGENT_MODEL",
    "CLAUDE_CODE_SUBAGENT_MODEL_FORCE",
    "CLAUDE_CODE_WORKFLOW_SUBAGENT_MODEL",
    "CLAUDE_CODE_AUTO_MODE_MODEL",
    "CLAUDE_CODE_BG_CLASSIFIER_MODEL",
];

/// The variables that set Claude Code on the model API and a model of it,
/// the token aside: the address, the model under every name Claude Code
/// gives a model, and the model's context as its window.
fn claude_variables(address: &str, model: &ModelApiModel) -> Vec<(&'static str, String)> {
    let id = model.id.as_str();
    let mut set = vec![
        ("ANTHROPIC_BASE_URL", address.to_string()),
        ("ANTHROPIC_MODEL", id.to_string()),
        ("ANTHROPIC_DEFAULT_FABLE_MODEL", id.to_string()),
        ("ANTHROPIC_DEFAULT_OPUS_MODEL", id.to_string()),
        ("ANTHROPIC_DEFAULT_SONNET_MODEL", id.to_string()),
        ("ANTHROPIC_DEFAULT_HAIKU_MODEL", id.to_string()),
    ];
    if let Some(tokens) = model.context_tokens {
        set.push(("CLAUDE_CODE_MAX_CONTEXT_TOKENS", tokens.to_string()));
    }
    set
}

/// The tool's program, set up for the model API: Claude Code by its
/// environment and the same variables in its `--settings`, whose `env`
/// wins over the `env` of the person's own settings files, with every
/// variable that would send it elsewhere left out of the one and empty in
/// the other; Codex by a provider its command line defines and selects,
/// which wins over the person's own configuration and profiles. The token
/// is the one credential each sends, and only the environment carries it:
/// every user of a device may read a process's arguments. Each tool takes
/// the model's context as its window, so it compacts a conversation before
/// the Server refuses it.
fn command(
    tool: CodingTool,
    program: &Path,
    address: &str,
    token: &str,
    model: &ModelApiModel,
) -> tokio::process::Command {
    let mut command = tokio::process::Command::new(program);
    let id = model.id.as_str();
    match tool {
        CodingTool::Claude => {
            let mut env = serde_json::Map::new();
            for name in CLAUDE_KEPT_OUT {
                command.env_remove(name);
                env.insert(name.into(), json!(""));
            }
            for (name, value) in claude_variables(address, model) {
                command.env(name, &value);
                env.insert(name.into(), json!(value));
            }
            command
                .env("ANTHROPIC_AUTH_TOKEN", token)
                .arg("--settings")
                .arg(json!({ "env": env }).to_string())
                .arg("--model")
                .arg(id);
        }
        CodingTool::Codex => {
            let provider = format!("model_providers.{CODEX_PROVIDER}");
            let base_url = format!("{address}/v1");
            for (key, value) in [
                ("name", "Hearthscale"),
                ("base_url", base_url.as_str()),
                ("wire_api", "responses"),
                ("env_key", CODEX_TOKEN),
            ] {
                command
                    .arg("-c")
                    .arg(format!("{provider}.{key}={}", toml_string(value)));
            }
            command
                .arg("-c")
                .arg(format!("model_provider={}", toml_string(CODEX_PROVIDER)));
            if let Some(tokens) = model.context_tokens {
                command
                    .arg("-c")
                    .arg(format!("model_context_window={tokens}"));
            }
            command.arg("-m").arg(id).env(CODEX_TOKEN, token);
        }
    }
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
    let tool = CodingTool::named(&tool).ok_or(LAUNCH_USAGE)?;
    let program = tool_program(tool).ok_or_else(|| {
        format!(
            "{} is not installed on this device. To install it, see {INSTALL_PAGE}",
            tool_name(tool)
        )
    })?;
    let (address, token, model) = prepared(data_root, tool, model).await?;
    let mut child = command(tool, &program, &address, &token, &model)
        .args(&rest)
        .spawn()
        .map_err(|e| format!("{} did not start: {e}", program.display()))?;
    // A Ctrl-C in the shared terminal is the tool's to answer: this
    // command waits for the tool to end rather than ending before it.
    let status = loop {
        tokio::select! {
            status = child.wait() => break status.map_err(|e| e.to_string())?,
            _ = tokio::signal::ctrl_c() => {}
        }
    };
    Ok(exit_code(status))
}
