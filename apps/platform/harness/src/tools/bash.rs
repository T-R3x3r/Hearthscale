//! `bash`, `bash_wait` and `python`. `python` runs a piece of Python code as
//! `bash` runs a command, the code read from a quoted here-document that no
//! shell expands. `bash` runs a shell command in the session's
//! working folder, always mutating; a command still running after its
//! yield answers its output so far and its process number, and runs on in
//! the background, where `bash_wait` reads it, writes to its input and
//! stops it. Under the fence a command runs once, to its end, and writes
//! the session's read-write roots, the app's own data and what was allowed
//! in this conversation, reads the session's roots, and reaches the hosts
//! allowed in it, and every address while its app is at Full access. A host it meets
//! beyond those is held while the call waits for the command: at
//! Supervised a card asks, and a yes reaches this command alone; at Auto
//! the reviewer decides, and what it allows reaches the later commands of
//! the conversation too. What else the fence kept it from is found by the
//! answer that reports its end, and decided the same way: a yes on the
//! card reaches the next run of the same command, a folder the card grants
//! reaches the later commands as a root, and what the review or the level
//! allows reaches the later commands of the conversation; the agent is
//! told to run the command again. The answer says what the command was
//! kept from and that it may have changed files before that. Without a
//! fence, or at Bypass all permissions, the command runs with the person's
//! own access.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use ports::async_trait;
use ports::contract::authority::PermissionLevel;
use ports::contract::session::{Content, DecisionBy, MountMode, RootKind, SessionRoot};
use ports::policy::{Kept, Policy};
use ports::sandbox::{EveryHost, Folders, RunPolicy, Sandbox, Wrap, made_words};
use serde_json::{Value, json};
use toolkit::addresses::address_words;

use crate::dispatch::{Allowance, ToolRun, Violation};
use crate::processes::{Exit, Got, HostAsks, Proc, Spec};
use crate::roots::slashed;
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

/// The same, in short.
const ON_WINDOWS_BRIEF: &str =
    " The shell is bash on Windows: use rm, cp and ls, and write paths with forward slashes.";

/// POSIX single-quoting, for a path inside a bash command.
fn shell_quote(arg: &str) -> String {
    format!("'{}'", arg.replace('\'', "'\\''"))
}

/// A command with its quoted stretches left out.
fn unquoted(command: &str) -> String {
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
    bare
}

/// A failed command that names a Windows path with bare backslashes, which
/// bash reads as escapes, is told so beside its exit.
fn backslash_hint(command: &str) -> &'static str {
    if !cfg!(windows) {
        return "";
    }
    let chars: Vec<char> = unquoted(command).chars().collect();
    let windows_path = chars
        .windows(3)
        .any(|w| w[0].is_ascii_alphabetic() && w[1] == ':' && w[2] == '\\');
    if windows_path {
        " Bash reads a backslash as an escape: write Windows paths with forward slashes (C:/Users/…) or in quotes."
    } else {
        ""
    }
}

/// The words of a command as bash splits them, quotes removed: a quoted
/// stretch stays in its word, and white space, an operator, a backtick or
/// `=` ends one.
fn shell_words(command: &str) -> Vec<String> {
    let mut words = Vec::new();
    let mut word = String::new();
    let mut quote: Option<char> = None;
    for c in command.chars() {
        match quote {
            Some(q) if c == q => quote = None,
            Some(_) => word.push(c),
            None if c == '\'' || c == '"' => quote = Some(c),
            None if c.is_whitespace() || ";|&<>()`=".contains(c) => {
                if !word.is_empty() {
                    words.push(std::mem::take(&mut word));
                }
            }
            None => word.push(c),
        }
    }
    if !word.is_empty() {
        words.push(word);
    }
    words
}

/// One line for each root handle a command names as a path, with the path
/// the handle stands for: a handle that starts a path word, bare, after
/// `./` or after `/`, where nothing of that name exists from the folder the
/// command starts in; and a folder's or a file's handle anywhere in a path
/// word that names nothing existing, since no real folder bears such a
/// name. The words do not depend on the exit, because a command that hides
/// its errors still named a path that is not there.
fn handle_words(command: &str, roots: &[SessionRoot], cwd: &std::path::Path) -> String {
    let mut named: Vec<&SessionRoot> = Vec::new();
    for word in shell_words(command) {
        let top = word
            .strip_prefix("./")
            .or_else(|| word.strip_prefix('/'))
            .unwrap_or(&word);
        let first = top.split(['/', '\\']).next().unwrap_or_default();
        let lead = &word[..word.len() - top.len() + first.len()];
        if !cwd.join(lead).exists() {
            named.extend(roots.iter().find(|r| r.handle == first));
        }
        if !cwd.join(&word).exists() {
            named.extend(word.split(['/', '\\']).filter_map(|part| {
                roots.iter().find(|r| {
                    r.handle == part
                        && matches!(r.kind, RootKind::Folder | RootKind::File | RootKind::Skill)
                })
            }));
        }
    }
    let mut seen = std::collections::HashSet::new();
    named.retain(|r| seen.insert(r.handle.as_str()));
    named
        .iter()
        .map(|r| {
            format!(
                "\"{}\" is a root handle, not a path: in bash, use its path \"{}\".",
                r.handle,
                slashed(&r.path)
            )
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// One line for each tool the model can call that a failed command names
/// as its program, where no program bears that name: the shell answered
/// that it found no program of the name (exit 127), or the command's first
/// line writes the tool as a call, `name(…)`, which bash cannot run. Only
/// the first line, since the lines after it may be a here-document's text.
/// A tool of the agent's own list is called as it is; one beyond it,
/// through tool_call.
fn tool_words(
    command: &str,
    output: &str,
    code: i32,
    own: &[String],
    deferred: &[String],
) -> String {
    let words = shell_words(command);
    let bare = unquoted(command.lines().next().unwrap_or_default());
    let named = |name: &&String| {
        let not_found =
            code == 127 && words.contains(name) && output.contains(&format!(": {name}: "));
        let called = bare.match_indices(&format!("{name}(")).any(|(at, call)| {
            bare[..at]
                .chars()
                .next_back()
                .is_none_or(|c| c.is_whitespace() || ";|&(`".contains(c))
                && !bare[at + call.len()..].starts_with(')')
        });
        not_found || called
    };
    own.iter()
        .filter(named)
        .map(|name| format!("\"{name}\" is a tool, not a program: call it as a tool, not in bash."))
        .chain(deferred.iter().filter(named).map(|name| {
            format!(
                "\"{name}\" is a tool, not a program: call it with tool_call, by its name, not in bash."
            )
        }))
        .collect::<Vec<_>>()
        .join("\n")
}

/// The line for a fenced command that names `~` or `$HOME`, which in the
/// fence are a new folder of the command alone: what they are, and the
/// path of the person's home folder where the session reaches it.
fn home_words(command: &str, roots: &[SessionRoot]) -> Option<String> {
    let named = command.contains("$HOME")
        || command.contains("${HOME}")
        || shell_words(command)
            .iter()
            .any(|w| w == "~" || w.starts_with("~/"));
    if !named {
        return None;
    }
    let here = "In this sandbox, ~ and $HOME are a new folder of this command alone, not the person's home folder.";
    Some(match roots.iter().find(|r| r.kind == RootKind::Home) {
        Some(home) => format!(
            "{here} The person's home folder is \"{}\".",
            slashed(&home.path)
        ),
        None => here.to_string(),
    })
}

/// What became of a host the fence held a running command from, in words.
fn held_words(host: &str, verdict: &Violation, level: PermissionLevel) -> String {
    let host = address_words(host);
    match verdict {
        Violation::Allowed {
            allowance: Allowance::Once,
            ..
        } => format!("The person allowed this command to reach {host}."),
        Violation::Allowed { decided_by, .. } => {
            let who = match decided_by {
                DecisionBy::Review => "The review allowed".to_string(),
                DecisionBy::Level => format!("{} allows", level.label()),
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

/// Decides a host the fence holds a running command from; one the person
/// allows reaches this command alone, and one the review or the level
/// allows reaches the later commands of the conversation too.
async fn decide_host(run: &ToolRun, proc: &Proc, host: String, decided: &Decided) -> bool {
    let verdict = run
        .violation(
            &proc.tool,
            Kept {
                command: proc.given.clone(),
                paths: None,
                hosts: Some(vec![host.clone()]),
                stderr: None,
                running: true,
            },
        )
        .await;
    let allowed = matches!(verdict, Violation::Allowed { .. });
    if let Violation::Allowed { allowance, .. } = &verdict
        && *allowance != Allowance::Once
    {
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

/// Waits for a command and answers it as the model reads it, with `note`
/// beside its output, deciding each host the fence holds it from
/// meanwhile.
async fn wait_and_reply(
    proc: &Arc<Proc>,
    yield_for: Duration,
    run: &ToolRun,
    note: &str,
) -> Outcome {
    let decided = Decided::default();
    let got = run
        .harness()
        .answer_deciding(proc, yield_for, &run.signal, output_cap(run.room), |host| {
            decide_host(run, proc, host, &decided)
        })
        .await;
    let decided = decided.into_inner().unwrap_or_else(|e| e.into_inner());
    reply(proc, got, run, decided, note).await
}

fn seconds(elapsed: Duration) -> String {
    format!("{:.1} s", elapsed.as_secs_f64())
}

/// How the fence names one command of a conversation, run again: the tool
/// that runs it and what that call was given.
fn run_of(tool: &str, given: &str) -> String {
    format!("{tool}:{given}")
}

/// The folders and hosts a command of one conversation reaches: the app's
/// own data, its roots, what was allowed in the conversation, and what
/// this command, `run`, was allowed once.
fn command_policy(
    sandbox: &dyn Sandbox,
    app: &str,
    conversation: &str,
    run: &str,
    roots: &[SessionRoot],
    every_host: EveryHost,
) -> RunPolicy {
    let scope = format!("session:{conversation}");
    let allowed = sandbox.approved_in(&scope);
    let once = sandbox.take_once(&scope, run);
    let mut write = vec![sandbox.app_data_dir().join(app)];
    write.extend(
        roots
            .iter()
            .filter(|r| r.mode == MountMode::ReadWrite)
            .map(|r| std::path::PathBuf::from(&r.path)),
    );
    write.extend(allowed.write);
    write.extend(once.write);
    RunPolicy {
        folders: Folders {
            write,
            read: roots.iter().map(|r| r.path.clone().into()).collect(),
        },
        hosts: allowed.hosts.into_iter().chain(once.hosts).collect(),
        every_host: Some(every_host),
    }
}

/// An answer as the model reads it. A command that runs on: its number and
/// its output so far. One that ended: its output, the whole capture kept
/// when an answer left some out, what the fence held and kept it from,
/// and the exit in words; a failure or a stop fails the call. `note`
/// stands beside the output in both.
async fn reply(
    proc: &Arc<Proc>,
    got: Got,
    run: &ToolRun,
    decided: Vec<(String, Violation)>,
    note: &str,
) -> Outcome {
    let harness = run.harness();
    let held = decided
        .iter()
        .map(|(host, verdict)| held_words(host, verdict, run.level()))
        .collect::<Vec<_>>()
        .join(" ");
    let output = if note.is_empty() {
        got.text
    } else {
        toolkit::js::trim(&format!("{}\n\n{note}", got.text)).to_string()
    };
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
        return Ok(Answer::text(if output.is_empty() {
            head
        } else {
            format!("{head}\n{output}")
        }));
    };
    let mut content: Vec<Content> = Vec::new();
    let mut text = output;
    if let Exit::Code(code) = end.exit
        && code != 0
    {
        let (own, deferred) = harness.tools_seen(&run.session, &run.app);
        let others = |names: Vec<String>| -> Vec<String> {
            names
                .into_iter()
                .filter(|name| name != run.tool_name())
                .collect()
        };
        let words = tool_words(&proc.command, &text, code, &others(own), &others(deferred));
        if !words.is_empty() {
            text = toolkit::js::trim(&format!("{text}\n\n{words}")).to_string();
        }
    }
    if !held.is_empty() {
        text = toolkit::js::trim(&format!("{text}\n\n{held}")).to_string();
    }
    if proc.cut() && proc.keep() {
        content.push(run.spill(&harness.capture(proc), "output.txt", "text/plain")?);
        text.push_str("\n[The whole output is kept as an asset.]");
    }
    let unreported = proc.report();
    let kept = if unreported && matches!(end.exit, Exit::Code(_)) {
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
            let shown = Kept {
                command: proc.given.clone(),
                paths: (!kept.paths.is_empty()).then(|| kept.paths.clone()),
                hosts: (!kept.hosts.is_empty()).then(|| kept.hosts.clone()),
                stderr: Some(kept.lines.join("\n")),
                running: false,
            };
            let words = shown.words();
            let verdict = run.violation(&proc.tool, shown).await;
            let again = "run the command again if it still needs it.";
            let then = match verdict {
                Violation::Refused(reason) => reason,
                Violation::Allowed {
                    decided_by,
                    allowance,
                } => {
                    let sandbox = &harness.ports.sandbox;
                    let scope = format!("session:{}", run.authority_session);
                    let made = match allowance {
                        Allowance::Conversation => {
                            sandbox.approve(&scope, &kept.paths, &kept.hosts)
                        }
                        Allowance::Once | Allowance::Grant { .. } => sandbox.approve_once(
                            &scope,
                            &run_of(&proc.tool, &proc.given),
                            &kept.paths,
                            &kept.hosts,
                        ),
                    };
                    let allowed = match (allowance, decided_by) {
                        (Allowance::Once, _) => "The person allowed this once, for one more run of the same command: run it again, unchanged, if it still needs it.".to_string(),
                        (Allowance::Grant { lasting: true }, _) => format!(
                            "The person allowed this from now on, in later conversations too: {again}"
                        ),
                        (Allowance::Grant { lasting: false }, _) => format!(
                            "The person allowed this for the rest of the conversation: {again}"
                        ),
                        (Allowance::Conversation, DecisionBy::Level) => format!(
                            "{} allows this for the rest of the conversation: {again}",
                            run.level().label()
                        ),
                        (Allowance::Conversation, _) => format!(
                            "The review allowed this for the rest of the conversation: {again}"
                        ),
                    };
                    format!("{allowed}{}", made_words(&made))
                }
            };
            text = toolkit::js::trim(&format!(
                "{text}\n\nThe sandbox kept this command from {words}. It ran to its end, so it may have changed files before that. {then}"
            ))
            .to_string();
        }
    }
    let status = match &end.exit {
        Exit::Stopped(stopped) => format!("The command was stopped: {stopped}."),
        Exit::Code(0) => "Exit code 0.".to_string(),
        Exit::Code(code) => format!("Exit code {code}.{}", backslash_hint(&proc.command)),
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
    if !matches!(end.exit, Exit::Code(0)) {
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
        // A timeout too long for a `Duration` sets none.
        let timeout = number_arg(args, "timeout")?
            .filter(|t| *t > 0.0)
            .and_then(|t| Duration::try_from_secs_f64(t).ok());
        let proc = start(&command, &command, timeout, run).await?;
        let home = (!unfenced(run))
            .then(|| home_words(&command, &run.roots))
            .flatten();
        let note = [Some(handle_words(&command, &run.roots, &run.cwd)), home]
            .into_iter()
            .flatten()
            .filter(|line| !line.is_empty())
            .collect::<Vec<_>>()
            .join("\n");
        wait_and_reply(&proc, wait_of(args, YIELD_MAX_S)?, run, &note).await
    }
}

/// Whether a command of this call runs with the person's own access.
fn unfenced(run: &ToolRun) -> bool {
    !run.harness().ports.sandbox.enforced() || run.level() == PermissionLevel::Bypass
}

/// Starts a command of this call, which was given `given`: fenced, or with
/// the person's own access.
async fn start(
    command: &str,
    given: &str,
    timeout: Option<Duration>,
    run: &ToolRun,
) -> Result<Arc<Proc>, String> {
    let command = command.to_string();
    let given = given.to_string();
    let harness = run.harness().clone();
    let sandbox = harness.ports.sandbox.clone();
    let asks = HostAsks::new();
    let unfenced = unfenced(run);
    let build = async {
        let spec = if unfenced {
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
            let shell = sandbox.unfenced(Some(&run.app)).await?;
            let mut env = shell.env;
            env.extend(SHELL_ENV.iter().map(|(k, v)| ((*k).into(), (*v).into())));
            Spec {
                argv: vec![
                    shell.bash.to_string_lossy().into_owned(),
                    "-c".into(),
                    format!("{group}{command}"),
                ],
                env,
                command: command.clone(),
                given: given.clone(),
                timeout,
                fenced: None,
                asks: None,
            }
        } else {
            let policy: Arc<dyn Policy> = harness.ports.policy.clone();
            let app = run.app.clone();
            let every_host: EveryHost = Arc::new(move || policy.level(&app).at_full_access());
            let wrapped = sandbox
                .wrap(
                    &command,
                    Wrap {
                        cwd: run.cwd.clone(),
                        policy: command_policy(
                            &*sandbox,
                            &run.app,
                            &run.authority_session,
                            &run_of(run.tool_name(), &given),
                            &run.roots,
                            every_host,
                        ),
                        ask_host: Some(asks.ask_host()),
                        env: SHELL_ENV
                            .iter()
                            .map(|(k, v)| (k.to_string(), v.to_string()))
                            .collect(),
                        python: Some(run.app.clone()),
                    },
                )
                .await?;
            Spec {
                argv: wrapped.argv,
                env: wrapped.env,
                command: command.clone(),
                given: given.clone(),
                timeout,
                fenced: Some(wrapped.run),
                asks: Some(asks.clone()),
            }
        };
        Ok(spec)
    };
    harness.start_command(run, build).await
}

struct Python;

#[async_trait]
impl Body for Python {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let code = string_arg(args, "code", true)?;
        let mut end = format!("PYTHON_{}", toolkit::ids::random_hex(4));
        while code.lines().any(|line| line == end) {
            end = format!("PYTHON_{}", toolkit::ids::random_hex(4));
        }
        let command = format!("python - <<'{end}'\n{code}\n{end}");
        let proc = start(&command, &code, None, run).await?;
        wait_and_reply(&proc, Duration::from_secs_f64(YIELD_DEFAULT_S), run, "").await
    }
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
            "",
        )
        .await
    }
}

pub fn bash_tools() -> Vec<Tool> {
    let (on_windows, on_windows_brief) = if cfg!(windows) {
        (ON_WINDOWS, ON_WINDOWS_BRIEF)
    } else {
        ("", "")
    };
    vec![
        Tool::core(
            definition(
                "bash",
                &format!(
                    "Runs a bash command and answers its output with the exit code. It starts in the folder where the roots list says your bash commands start; name folders by their paths, never by root handles. A command still running after yield_s seconds keeps running in the background and answers its output so far with its process number; bash_wait then reads it, answers what it asks on its input, or stops it. So to start a long command without waiting for it, run it as it is with a small yield_s: never add &, nohup or a redirect of its output to a file, since what a command leaves running ends with it. A timeout kills the command after that many seconds, so leave it out for a command that should run to its end. Prefer read, grep and find for files.{on_windows}"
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
        )
        .brief(format!("Runs a bash command and answers its output and exit code. It starts in the folder where the roots list says your commands start; name folders by their paths, never by root handles. A command still running after yield_s seconds goes on in the background and bash_wait reads it, so never add &, nohup or a redirect to a file.{on_windows_brief}")),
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
        )
        .brief("Reads a command that runs in the background: its new output, and its exit code once it has ended. input answers what it asks; stop ends it."),
        Tool::core(
            definition(
                "python",
                &format!(
                    "Runs Python code in a new process and answers what it prints with the exit code. It starts in the folder where the roots list says your bash commands start: save the files you make there, and print the results you need. Nothing is kept from one call to the next. numpy, pandas, matplotlib, pillow, openpyxl, xlsxwriter, python-docx, python-pptx, pypdf, pdfplumber, requests and beautifulsoup4 are installed; install another package with pip through bash. Code still running after {YIELD_DEFAULT_S} seconds keeps running in the background and answers its process number; bash_wait then reads it or stops it."
                ),
                json!({
                    "type": "object",
                    "properties": {
                        "code": { "type": "string", "description": "The Python code" },
                    },
                    "required": ["code"],
                }),
            ),
            "Run Python",
            true,
            true,
            Python,
        )
        .brief(format!("Runs Python code in a new process and answers what it prints. It starts in the folder where the roots list says your commands start: save files there and print the results you need. pandas, numpy, matplotlib, openpyxl, python-docx, python-pptx, pypdf and pdfplumber are installed. Code still running after {YIELD_DEFAULT_S} seconds goes on in the background and bash_wait reads it.")),
    ]
}
