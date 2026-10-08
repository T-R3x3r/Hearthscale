//! `bash` and `bash_wait`. `bash` runs a shell command in the session's
//! working folder, always mutating; a command still running after its
//! yield answers its output so far and its process number, and runs on in
//! the background, where `bash_wait` reads it, writes to its input and
//! stops it. Under the fence a command runs once, to its end, and writes
//! the session's read-write roots, the app's own data and what was allowed
//! in this conversation, reads the session's roots (all but the home root
//! where the fence does not reach it), and reaches the hosts allowed in
//! it, and every address while its app is at Full access. A host it meets
//! beyond those is held while the call waits for the command: at
//! Supervised a card asks, at Auto the reviewer decides, and what is
//! allowed reaches this command and the later ones of the conversation.
//! What else the fence kept it from is found by the answer that reports
//! its end, and decided the same way; what is allowed goes to the later
//! commands of the conversation, and the agent is told to run the command
//! again. The answer says what the command was kept from and that it may
//! have changed files before that. Without a fence, or at Bypass all
//! permissions, the command runs with the person's own access.

use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use ports::async_trait;
use ports::contract::authority::PermissionLevel;
use ports::contract::session::{Content, DecisionBy, MountMode, RootKind, SessionRoot};
use ports::policy::{Kept, Policy};
use ports::sandbox::{EveryHost, Folders, Owner, RunPolicy, Sandbox, Wrap};
use serde_json::{Value, json};
use toolkit::addresses::address_words;
use toolkit::paths::is_inside;

use crate::dispatch::{ToolRun, Violation};
use crate::processes::{Got, HostAsks, Proc, Spec};
use crate::roots::home;
use crate::tools::{
    Answer, Args, Body, Failure, Outcome, Tool, definition, number_arg, output_cap, string_arg,
};

const YIELD_DEFAULT_S: f64 = 10.0;
const YIELD_MAX_S: f64 = 30.0;
/// The longest `bash_wait` waits when it only reads.
const READ_MAX_S: f64 = 300.0;

/// What every command runs with: no pager, no colour.
const SHELL_ENV: [(&str, &str); 4] = [
    ("NO_COLOR", "1"),
    ("PAGER", "cat"),
    ("GIT_PAGER", "cat"),
    ("TERM", "dumb"),
];

/// What bash on Windows needs of a command and of a Windows path.
const ON_WINDOWS: &str = " The shell is bash on Windows: use bash commands such as rm, cp and ls, not cmd commands such as del or dir, and write Windows paths with forward slashes (C:/Users/…) or in quotes.";

/// The words a level is shown by.
fn level_label(level: PermissionLevel) -> &'static str {
    match level {
        PermissionLevel::Manual => "Supervised",
        PermissionLevel::Auto => "Auto",
        PermissionLevel::Skip => "Full access",
        PermissionLevel::Bypass => "Bypass all permissions",
    }
}

/// Whether a level allows everything below the floor with no card and no
/// review: Full access and Bypass all permissions.
fn at_full_access(level: PermissionLevel) -> bool {
    matches!(level, PermissionLevel::Skip | PermissionLevel::Bypass)
}

/// POSIX single-quoting, for a path inside a bash command.
fn shell_quote(arg: &str) -> String {
    format!("'{}'", arg.replace('\'', "'\\''"))
}

/// A failed command that names a Windows path with bare backslashes, which
/// bash reads as escapes, is told so beside its exit.
fn backslash_hint(command: &str) -> &'static str {
    if !cfg!(windows) {
        return "";
    }
    let mut bare = String::new();
    let mut quote: Option<char> = None;
    for c in command.chars() {
        match quote {
            Some(q) if c == q => quote = None,
            Some(_) => {}
            None if c == '\'' || c == '"' => quote = Some(c),
            None => bare.push(c),
        }
    }
    let chars: Vec<char> = bare.chars().collect();
    let windows_path = chars
        .windows(3)
        .any(|w| w[0].is_ascii_alphabetic() && w[1] == ':' && w[2] == '\\');
    if windows_path {
        " Bash reads a backslash as an escape: write Windows paths with forward slashes (C:/Users/…) or in quotes."
    } else {
        ""
    }
}

/// What the fence kept a run from, in words.
fn kept_from(paths: &[String], hosts: &[String]) -> String {
    paths
        .iter()
        .map(|p| format!("writing to {p}"))
        .chain(
            hosts
                .iter()
                .map(|h| format!("reaching {}", address_words(h))),
        )
        .collect::<Vec<_>>()
        .join(", ")
}

/// What became of a host the fence held a running command from, in words.
fn held_words(host: &str, verdict: &Violation, level: PermissionLevel) -> String {
    let host = address_words(host);
    match verdict {
        Violation::Allowed { decided_by, .. } => {
            let who = match decided_by {
                DecisionBy::Review => "The review allowed".to_string(),
                DecisionBy::Level => format!("{} allows", level_label(level)),
                _ => "The person allowed".to_string(),
            };
            format!("{who} reaching {host} for the rest of the conversation.")
        }
        Violation::Refused(reason) => {
            format!("The sandbox kept this command from reaching {host}. {reason}")
        }
    }
}

/// The decisions about the hosts the fence held a command from.
type Decided = Mutex<Vec<(String, Violation)>>;

/// Decides a host the fence holds a running command from; an allowed one
/// reaches the later commands of the conversation too.
async fn decide_host(run: &ToolRun, command: &str, host: String, decided: &Decided) -> bool {
    let verdict = run
        .violation(Kept {
            command: command.to_string(),
            paths: None,
            hosts: Some(vec![host.clone()]),
            stderr: None,
            running: true,
        })
        .await;
    let allowed = matches!(verdict, Violation::Allowed { .. });
    if allowed {
        run.harness().ports.sandbox.approve(
            &format!("session:{}", run.authority_session),
            &[],
            std::slice::from_ref(&host),
        );
    }
    decided
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .push((host, verdict));
    allowed
}

/// Waits for a command and answers it as the model reads it, deciding
/// each host the fence holds it from meanwhile.
async fn wait_and_reply(proc: &Arc<Proc>, yield_for: Duration, run: &ToolRun) -> Outcome {
    let decided = Decided::default();
    let got = run
        .harness()
        .answer_deciding(
            proc,
            yield_for,
            &run.signal,
            output_cap(run.context_tokens),
            |host| decide_host(run, &proc.command, host, &decided),
        )
        .await;
    let decided = decided.into_inner().unwrap_or_else(|e| e.into_inner());
    reply(proc, got, run, decided).await
}

fn seconds(elapsed: Duration) -> String {
    format!("{:.1} s", elapsed.as_secs_f64())
}

/// The label a command of an app runs under.
pub fn command_label(app: &str) -> String {
    format!("bash {app}")
}

/// The folders and hosts a command of one conversation reaches: the app's
/// own data, its roots and what was allowed in the conversation. The roots
/// the manifest names are the app's in every conversation; the rest belong
/// to the conversation. Where the fence does not reach the home folder, a
/// root that is the home folder or holds it is left out.
pub fn command_policy(
    sandbox: &dyn Sandbox,
    app: &str,
    conversation: &str,
    roots: &[SessionRoot],
    every_host: Option<EveryHost>,
) -> RunPolicy {
    let allowed = sandbox.approved_in(&format!("session:{conversation}"));
    let home = home();
    let reach: Vec<&SessionRoot> = if sandbox.reaches_home() {
        roots.iter().collect()
    } else {
        roots
            .iter()
            .filter(|r| !is_inside(&home, Path::new(&r.path)))
            .collect()
    };
    let (own, theirs): (Vec<&SessionRoot>, Vec<&SessionRoot>) = reach
        .into_iter()
        .partition(|r| r.kind == RootKind::Home || r.kind == RootKind::Workspace);
    let writable = |of: &[&SessionRoot]| {
        of.iter()
            .filter(|r| r.mode == MountMode::ReadWrite)
            .map(|r| r.path.clone().into())
            .collect::<Vec<std::path::PathBuf>>()
    };
    let mut own_write = vec![sandbox.app_data_dir().join(app)];
    own_write.extend(writable(&own));
    let mut their_write = writable(&theirs);
    their_write.extend(allowed.write);
    RunPolicy {
        folders: vec![
            Folders {
                owner: Owner::App(app.to_string()),
                write: own_write,
                read: own.iter().map(|r| r.path.clone().into()).collect(),
                create: Vec::new(),
            },
            Folders {
                owner: Owner::Conversation {
                    app: app.to_string(),
                    session: conversation.to_string(),
                },
                write: their_write,
                read: theirs.iter().map(|r| r.path.clone().into()).collect(),
                create: allowed.create,
            },
        ],
        hosts: allowed.hosts,
        every_host,
    }
}

/// An answer as the model reads it. A command that runs on: its number and
/// its output so far. One that ended: its output, the whole capture kept
/// when an answer left some out, what the fence held and kept it from,
/// and the exit in words; a failure or a stop fails the call.
async fn reply(
    proc: &Arc<Proc>,
    got: Got,
    run: &ToolRun,
    decided: Vec<(String, Violation)>,
) -> Outcome {
    let harness = run.harness();
    let held = decided
        .iter()
        .map(|(host, verdict)| held_words(host, verdict, run.level()))
        .collect::<Vec<_>>()
        .join(" ");
    let Some(end) = got.end else {
        let head = format!(
            "Process {} is running, {} so far; read it, answer what it asks or stop it with bash_wait.",
            proc.id().unwrap_or_default(),
            seconds(proc.since.elapsed())
        );
        let head = if held.is_empty() {
            head
        } else {
            format!("{head} {held}")
        };
        return Ok(Answer::text(if got.text.is_empty() {
            head
        } else {
            format!("{head}\n{}", got.text)
        }));
    };
    let mut content: Vec<Content> = Vec::new();
    let mut text = got.text;
    if !held.is_empty() {
        text = toolkit::js::trim(&format!("{text}\n\n{held}")).to_string();
    }
    if proc.cut() && proc.keep() {
        content.push(run.spill(&harness.capture(proc), "output.txt", "text/plain")?);
        text.push_str("\n[The whole output is kept as an asset.]");
    }
    let unreported = proc.report();
    let kept = if unreported && end.stopped.is_none() {
        proc.violations()
    } else {
        None
    };
    if let Some(kept) = &kept {
        if !kept.reads.is_empty() {
            text = toolkit::js::trim(&format!(
                "{text}\n\nThe sandbox kept this command from reading {}. Read files outside the session's folders with read, grep and find.",
                kept.reads.join(", ")
            ))
            .to_string();
        }
        if !kept.platform.is_empty() {
            text = toolkit::js::trim(&format!(
                "{text}\n\nThe sandbox kept this command from reaching {}, the port of Hearthscale itself, which no command reaches.",
                kept.platform.join(", ")
            ))
            .to_string();
        }
        if !kept.paths.is_empty() || !kept.hosts.is_empty() {
            let verdict = run
                .violation(Kept {
                    command: proc.command.clone(),
                    paths: (!kept.paths.is_empty()).then(|| kept.paths.clone()),
                    hosts: (!kept.hosts.is_empty()).then(|| kept.hosts.clone()),
                    stderr: Some(kept.lines.join("\n")),
                    running: false,
                })
                .await;
            let again = "run the command again if it still needs it.";
            let then = match verdict {
                Violation::Refused(reason) => reason,
                Violation::Allowed {
                    decided_by,
                    lasting,
                } => {
                    harness.ports.sandbox.approve(
                        &format!("session:{}", run.authority_session),
                        &kept.paths,
                        &kept.hosts,
                    );
                    match decided_by {
                        DecisionBy::Review => {
                            format!(
                                "The review allowed this for the rest of the conversation: {again}"
                            )
                        }
                        DecisionBy::Level => format!(
                            "{} allows this for the rest of the conversation: {again}",
                            level_label(run.level())
                        ),
                        _ if lasting => format!(
                            "The person allowed this from now on, in later conversations too: {again}"
                        ),
                        _ => format!(
                            "The person allowed this for the rest of the conversation: {again}"
                        ),
                    }
                }
            };
            text = toolkit::js::trim(&format!(
                "{text}\n\nThe sandbox kept this command from {}. It ran to its end, so it may have changed files before that. {then}",
                kept_from(&kept.paths, &kept.hosts)
            ))
            .to_string();
        }
    }
    let status = match (&end.stopped, end.code) {
        (Some(stopped), _) => format!("The command was stopped: {stopped}."),
        (None, Some(0)) => "Exit code 0.".to_string(),
        (None, code) => format!(
            "Exit code {}.{}",
            code.map_or_else(|| "null".into(), |c| c.to_string()),
            backslash_hint(&proc.command)
        ),
    };
    let left = if end.left_behind {
        " It left processes running, which ended with it: run a long command as it is, and it runs on in the background."
    } else {
        ""
    };
    let lead = if text.is_empty() {
        String::new()
    } else {
        format!("{text}\n\n")
    };
    content.insert(
        0,
        Content::Text {
            text: format!("{lead}{status}{left}"),
        },
    );
    harness.close_command(proc);
    if end.stopped.is_some() || end.code != Some(0) {
        return Err(Failure::Content(content));
    }
    Ok(Answer {
        content,
        ..Answer::default()
    })
}

/// Seconds from an argument, within bounds.
fn wait_of(args: &Args, most: f64) -> Result<Duration, String> {
    let s = number_arg(args, "yield_s")?.unwrap_or(YIELD_DEFAULT_S);
    Ok(Duration::from_secs_f64(s.clamp(0.0, most)))
}

struct Bash;

#[async_trait]
impl Body for Bash {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let command = string_arg(args, "command", true)?;
        let timeout = number_arg(args, "timeout")?
            .filter(|t| *t > 0.0)
            .map(Duration::from_secs_f64);
        let harness = run.harness().clone();
        let sandbox = harness.ports.sandbox.clone();
        let asks = HostAsks::new();
        let build = async {
            let mut spec = if !sandbox.enforced() || run.level() == PermissionLevel::Bypass {
                // Git Bash on Windows names the command's process group,
                // which the Windows tree loses once a process it started
                // outlives its parent.
                let group = if cfg!(windows) {
                    let file = harness.group_file(&run.session, &run.call);
                    format!(
                        "printf '%s' \"$$\" > {}\n",
                        shell_quote(&file.to_string_lossy().replace('\\', "/"))
                    )
                } else {
                    String::new()
                };
                Spec {
                    argv: vec![
                        sandbox.bash()?.to_string_lossy().into_owned(),
                        "-c".into(),
                        format!("{group}{command}"),
                    ],
                    env: None,
                    extra: SHELL_ENV
                        .iter()
                        .map(|(k, v)| (k.to_string(), v.to_string()))
                        .collect(),
                    command: command.clone(),
                    timeout: None,
                    fenced: None,
                    asks: None,
                }
            } else {
                let policy: Arc<dyn Policy> = harness.ports.policy.clone();
                let app = run.app.clone();
                let every_host: EveryHost = Arc::new(move || at_full_access(policy.level(&app)));
                let wrapped = sandbox
                    .wrap(
                        &command,
                        Wrap {
                            cwd: run.cwd.clone(),
                            policy: command_policy(
                                &*sandbox,
                                &run.app,
                                &run.authority_session,
                                &run.roots,
                                Some(every_host),
                            ),
                            label: command_label(&run.app),
                            on_wait: Some(progress_of(run)),
                            ask_host: Some(asks.ask_host()),
                            env: SHELL_ENV
                                .iter()
                                .map(|(k, v)| (k.to_string(), v.to_string()))
                                .collect(),
                        },
                    )
                    .await?;
                Spec {
                    argv: wrapped.argv,
                    env: Some(wrapped.env),
                    extra: Vec::new(),
                    command: command.clone(),
                    timeout: None,
                    fenced: Some(wrapped.run),
                    asks: Some(asks.clone()),
                }
            };
            spec.timeout = timeout;
            Ok(spec)
        };
        let proc = harness.start_command(run, build).await?;
        wait_and_reply(&proc, wait_of(args, YIELD_MAX_S)?, run).await
    }
}

/// Words the fence shows while it waits, as the call's output.
fn progress_of(run: &ToolRun) -> ports::sandbox::OnWait {
    let harness = run.harness().clone();
    let session = run.session.clone();
    let call = run.call.clone();
    Arc::new(move |output: &str| {
        harness
            .ports
            .outlet
            .emit(ports::contract::events::PlatformEvent::RunOutput {
                session: session.clone(),
                call_id: call.clone(),
                output: output.to_string(),
            });
    })
}

struct BashWait;

#[async_trait]
impl Body for BashWait {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let Some(id) = number_arg(args, "process")? else {
            return Err("\"process\" is required".into());
        };
        let harness = run.harness().clone();
        let proc = (id >= 0.0 && id.fract() == 0.0)
            .then(|| harness.command_of(&run.session, id as u64))
            .flatten();
        let Some(proc) = proc else {
            let ended = (id >= 0.0 && id.fract() == 0.0)
                .then(|| harness.command_ended(&run.session, id as u64))
                .flatten();
            return match ended {
                Some(words) => Ok(Answer::text(words)),
                None => Err(format!(
                    "there is no process {} in this conversation",
                    crate::tools::number_text(id)
                )
                .into()),
            };
        };
        let input = match args.get("input") {
            Some(Value::String(s)) => s.clone(),
            _ => String::new(),
        };
        let stop = args.get("stop") == Some(&Value::Bool(true));
        if stop {
            harness.stop_command(&proc, "stopped by the agent").await;
        } else if !input.is_empty() {
            let line = if input.ends_with('\n') {
                input.clone()
            } else {
                format!("{input}\n")
            };
            harness.write_command(&proc, &line).await?;
        }
        let reading = input.is_empty() && !stop;
        wait_and_reply(
            &proc,
            wait_of(args, if reading { READ_MAX_S } else { YIELD_MAX_S })?,
            run,
        )
        .await
    }
}

pub fn bash_tools(sandbox: &dyn Sandbox) -> Vec<Tool> {
    let on_windows = if cfg!(windows) { ON_WINDOWS } else { "" };
    let no_home = if sandbox.reaches_home() {
        ""
    } else {
        " In the sandbox a command reaches the session's folders but not the home folder: read files elsewhere with read, grep and find."
    };
    vec![
        Tool::core(
            definition(
                "bash",
                &format!(
                    "Runs a bash command in the session's working folder and answers its output with the exit code. A command still running after yield_s seconds keeps running in the background and answers its output so far with its process number; bash_wait then reads it, answers what it asks on its input, or stops it. So to start a long command without waiting for it, run it as it is with a small yield_s: never add &, nohup or a redirect of its output to a file, since what a command leaves running ends with it. A timeout kills the command after that many seconds, so leave it out for a command that should run to its end. Prefer read, grep and find for files.{on_windows}{no_home}"
                ),
                json!({
                    "type": "object",
                    "properties": {
                        "command": { "type": "string", "description": "The bash command" },
                        "yield_s": {
                            "type": "number",
                            "description": format!("Seconds to wait for the end before answering; the command keeps running after that (default {YIELD_DEFAULT_S}, at most {YIELD_MAX_S})"),
                        },
                        "timeout": {
                            "type": "number",
                            "description": "Seconds after which the command is killed, also while it runs in the background; leave it out unless the command must be killed",
                        },
                    },
                    "required": ["command"],
                }),
            ),
            "Run a command",
            true,
            true,
            Bash,
        ),
        Tool::core(
            definition(
                "bash_wait",
                "Reads a command that runs in the background: answers its output since the last answer, and its exit code once it has ended. input writes a line to its standard input, as the answer to what it asks; stop ends it with every process under it.",
                json!({
                    "type": "object",
                    "properties": {
                        "process": { "type": "number", "description": "The process number bash answered" },
                        "input": { "type": "string", "description": "A line for its standard input" },
                        "stop": { "type": "boolean", "description": "End the command" },
                        "yield_s": {
                            "type": "number",
                            "description": format!("Seconds to wait for more output or the end (default {YIELD_DEFAULT_S}; at most {READ_MAX_S} when only reading, else {YIELD_MAX_S})"),
                        },
                    },
                    "required": ["process"],
                }),
            ),
            "Read a command",
            false,
            false,
            BashWait,
        ),
    ]
}
