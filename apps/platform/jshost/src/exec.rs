//! A backend's programs: one argv run to its end under the fence, inside
//! the app's data and read-write mounts and what was allowed in the
//! conversation the call runs in, or for the app outside any, reaching
//! those hosts, the backend's own from a body that may send data out, and
//! every address while its level is Full access. What the fence kept a
//! program from is decided at its level when it ends; what is allowed goes
//! to the later programs of the same scope. The programs of an app at
//! Bypass all permissions run outside the fence, with the person's own
//! access. A deleted conversation and the end of the backend stop its
//! programs.

use std::ffi::OsString;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use consent::ladder::{kept_floor, landed, review_refusal};
use contract::authority::PermissionLevel;
use contract::principal::PrincipalRef;
use contract::session::{AskFacts, AskKind, AskOption, CoreAskKind};
use fence::runs::{Watch, find_bash, run, shell_quote};
use fence::{Folders, RunPolicy, WrapOptions, app_owner, conversation_owner};
use futures_util::FutureExt;
use futures_util::future::{BoxFuture, Shared};
use ports::CancellationToken;
use ports::policy::Kept;
use serde_json::{Value, json};

use crate::channel::AppCard;
use crate::hosts::{Hosts, Running, RunningCall};

/// The wall a program gets by default and at most.
const RUN_WALL_MS: f64 = 120_000.0;
const RUN_WALL_MAX_MS: f64 = 600_000.0;
/// The most of a program's output an answer carries.
const RUN_OUTPUT_BYTES: usize = 64_000;

/// A program started by a backend, waited on by its id.
pub(crate) struct Program {
    pub(crate) done: Shared<BoxFuture<'static, Value>>,
    pub(crate) stop: CancellationToken,
    /// The conversation whose scope it runs in, when it runs in one.
    pub(crate) session: Option<String>,
}

/// What one program needs once it is started.
struct Start {
    id: String,
    app: String,
    name: String,
    argv: Vec<String>,
    cwd: PathBuf,
    wall: Duration,
    session: Option<String>,
    scope: String,
    level_app: String,
    outbound: bool,
    stop: CancellationToken,
}

/// A program of an app at Bypass all permissions: through bash, in the
/// daemon's own environment, with nothing kept from it.
async fn unfenced(
    command: &str,
    start: &Start,
    on_output: &(dyn Fn(String) + Send + Sync),
) -> Value {
    let bash = match find_bash() {
        Ok(bash) => bash,
        Err(e) => return json!({ "exitCode": -1, "output": e }),
    };
    let argv = [
        bash.to_string_lossy().into_owned(),
        "-c".into(),
        command.to_string(),
    ];
    let env: Vec<(OsString, OsString)> = std::env::vars_os().collect();
    let outcome = run(
        &argv,
        &env,
        &start.cwd,
        start.wall,
        RUN_OUTPUT_BYTES,
        Watch {
            stop: &start.stop,
            on_update: Some(on_output),
        },
    )
    .await;
    match outcome {
        Ok(outcome) => json!({
            "exitCode": outcome.code.unwrap_or(-1),
            "output": toolkit::js::trim(&outcome.output),
        }),
        Err(e) => json!({ "exitCode": -1, "output": e.to_string() }),
    }
}

impl Hosts {
    /// Starts a program and answers its id; `exec.wait` answers its end.
    pub(crate) fn exec_run(
        &self,
        running: &Arc<Running>,
        params: &Value,
        call: Option<&Arc<RunningCall>>,
        cwd: PathBuf,
    ) -> Result<Value, String> {
        let argv: Vec<String> = match params.get("argv").and_then(Value::as_array) {
            Some(argv) if !argv.is_empty() && argv.iter().all(Value::is_string) => argv
                .iter()
                .filter_map(|a| a.as_str().map(String::from))
                .collect(),
            _ => return Err("argv is a list of strings".into()),
        };
        let wall = params
            .get("wall")
            .and_then(Value::as_f64)
            .unwrap_or(RUN_WALL_MS)
            .clamp(1_000.0, RUN_WALL_MAX_MS);
        let app = running.app.clone();
        let id = running.next_program();
        let session = call.and_then(|c| c.context.authority_session.clone());
        let scope = match &session {
            Some(session) => format!("session:{session}"),
            None => format!("app:{app}"),
        };
        let level_app = match call.and_then(|c| c.context.chain.first()) {
            Some(PrincipalRef::App { id }) => id.clone(),
            _ => app.clone(),
        };
        let stop = match call {
            Some(call) => call.signal.child_token(),
            None => CancellationToken::new(),
        };
        let start = Start {
            id: id.clone(),
            app,
            name: running.manifest.name.clone(),
            argv,
            cwd,
            wall: Duration::from_millis(wall as u64),
            session: session.clone(),
            scope,
            level_app,
            outbound: call.is_none_or(|c| c.flags.outbound),
            stop: stop.clone(),
        };
        let hosts = self.this();
        let running_now = running.clone();
        let call = call.cloned();
        let done = async move { hosts.program(&running_now, call.as_deref(), start).await }
            .boxed()
            .shared();
        tokio::spawn(done.clone());
        running.programs().insert(
            id.clone(),
            Program {
                done,
                stop,
                session,
            },
        );
        Ok(json!({ "run": id }))
    }

    /// One program to its end, with the notes of what the fence kept it
    /// from.
    async fn program(&self, running: &Running, call: Option<&RunningCall>, start: Start) -> Value {
        let deps = &self.options.deps;
        let on_output = {
            let isolate = running.isolate.clone();
            let id = start.id.clone();
            move |output: String| {
                isolate.event("exec.output", json!({ "run": id, "output": output }));
            }
        };
        let command = start
            .argv
            .iter()
            .map(|a| shell_quote(a))
            .collect::<Vec<_>>()
            .join(" ");
        if deps.levels.level_for(&start.app) == PermissionLevel::Bypass {
            return unfenced(&command, &start, &on_output).await;
        }
        let approved = deps.fence.approved_in(&start.scope);
        let mut hosts = approved.hosts.clone();
        if start.outbound {
            hosts.extend(self.network_of(&start.app));
        }
        let owner = match &start.session {
            Some(session) => conversation_owner(&start.app, session),
            None => app_owner(&start.app),
        };
        let data = self.options.app_data_dir.join(&start.app);
        let mut write = vec![data];
        write.extend(
            running
                .mounts
                .iter()
                .filter(|m| m.mode == contract::session::MountMode::ReadWrite)
                .map(|m| PathBuf::from(&m.path)),
        );
        let mut read: Vec<PathBuf> = self
            .options
            .deps
            .catalogue
            .dir_of(&start.app)
            .into_iter()
            .collect();
        read.extend(running.mounts.iter().map(|m| PathBuf::from(&m.path)));
        let levels = deps.levels.clone();
        let level_app = start.level_app.clone();
        let policy = RunPolicy {
            folders: vec![
                Folders {
                    owner: app_owner(&start.app),
                    write,
                    read,
                    create: Vec::new(),
                },
                Folders {
                    owner,
                    write: approved.write.clone(),
                    read: Vec::new(),
                    create: approved.create.clone(),
                },
            ],
            hosts,
            every_host: Some(Arc::new(move || {
                matches!(
                    levels.level_for(&level_app),
                    PermissionLevel::Skip | PermissionLevel::Bypass
                )
            })),
        };
        let label = format!("exec {}", start.app);
        let fenced = deps
            .fence
            .wrap(
                &command,
                WrapOptions {
                    cwd: &start.cwd,
                    policy,
                    label: &label,
                    on_wait: Some(&|words: &str| on_output(words.to_string())),
                    ask_host: None,
                    env: Vec::new(),
                },
            )
            .await;
        let fenced = match fenced {
            Ok(fenced) => fenced,
            Err(e) => return json!({ "exitCode": -1, "output": e }),
        };
        let outcome = run(
            &fenced.argv,
            &fenced.env,
            &start.cwd,
            start.wall,
            RUN_OUTPUT_BYTES,
            Watch {
                stop: &start.stop,
                on_update: Some(&on_output),
            },
        )
        .await;
        let violations = match &outcome {
            Ok(outcome) if !outcome.aborted => fenced.violations(&outcome.stderr),
            _ => Default::default(),
        };
        fenced.release().await;
        let outcome = match outcome {
            Ok(outcome) => outcome,
            Err(e) => return json!({ "exitCode": -1, "output": e.to_string() }),
        };
        let mut notes = Vec::new();
        if !outcome.aborted && !violations.reads.is_empty() {
            notes.push(format!(
                "The sandbox kept this program from reading {}: a program reads only the app's own package, its data and the folders the app was given.",
                violations.reads.join(", ")
            ));
        }
        if !outcome.aborted && !violations.platform.is_empty() {
            notes.push(format!(
                "The sandbox kept this program from reaching {}, the port of Hearthscale itself, which no program reaches.",
                violations.platform.join(", ")
            ));
        }
        if !outcome.aborted && (!violations.paths.is_empty() || !violations.hosts.is_empty()) {
            let kept = Kept {
                command: start.argv.join(" "),
                paths: (!violations.paths.is_empty()).then(|| violations.paths.clone()),
                hosts: (!violations.hosts.is_empty()).then(|| violations.hosts.clone()),
                stderr: None,
                running: false,
            };
            let verdict = self.kept(running, call, &start, kept).await;
            let words = match &verdict {
                Ok(by) => {
                    deps.fence
                        .approve(&start.scope, &violations.paths, &violations.hosts);
                    format!(
                        "{by} allowed this for the later programs: run it again if it still needs it."
                    )
                }
                Err(reason) => reason.clone(),
            };
            let shown = Kept {
                command: String::new(),
                paths: (!violations.paths.is_empty()).then(|| violations.paths.clone()),
                hosts: (!violations.hosts.is_empty()).then(|| violations.hosts.clone()),
                stderr: None,
                running: false,
            };
            notes.push(format!(
                "The sandbox kept this program from {}. It ran to its end, so it may have changed files before that. {words}",
                shown.words()
            ));
        }
        let mut parts = vec![outcome.output];
        parts.extend(notes);
        json!({
            "exitCode": outcome.code.unwrap_or(-1),
            "output": toolkit::js::trim(&parts.join("\n\n")),
        })
    }

    /// What the fence kept a program from, decided at the level of the
    /// app the call started in: Bypass all permissions and Full access
    /// allow it, Auto sends it to the review, and Supervised asks, each
    /// naming where a host lands; below Bypass, a path in the deny-read set
    /// is refused in words. Answers who allowed it, or the refusal.
    async fn kept(
        &self,
        running: &Running,
        call: Option<&RunningCall>,
        start: &Start,
        kept: Kept,
    ) -> Result<String, String> {
        let deps = &self.options.deps;
        let level = deps.levels.level_for(&start.level_app);
        if level == PermissionLevel::Bypass {
            return Ok(level.label().into());
        }
        if let Some(floor) = kept_floor(kept.paths.as_deref(), &deps.deny_read) {
            return Err(floor);
        }
        if level == PermissionLevel::Skip {
            return Ok(level.label().into());
        }
        let shown = landed(kept).await;
        if level == PermissionLevel::Auto {
            let session = call.and_then(|c| c.context.session.clone());
            let action = format!(
                "Access for the later programs of {}{}, which the sandbox kept this program from: {}\nThe program:\n{}",
                start.name,
                if session.is_some() {
                    " in this conversation"
                } else {
                    ""
                },
                shown.words(),
                shown.command
            );
            let signal = call.map_or_else(|| running.ended_token(), |c| c.signal.clone());
            let reviewing = review_refusal(
                &deps.reviewer,
                &start.level_app,
                session.as_deref(),
                &action,
                &signal,
            );
            let refusal = match call {
                Some(call) => call.deadline.hold(reviewing).await,
                None => reviewing.await,
            };
            return match refusal {
                None => Ok("The review".into()),
                Some(reason) => Err(reason),
            };
        }
        let card = AppCard {
            kind: AskKind::Core(CoreAskKind::SandboxViolation),
            facts: AskFacts {
                tool: Some("exec".into()),
                command: Some(shown.command),
                paths: shown.paths,
                hosts: shown.hosts,
                ..AskFacts::default()
            },
            options: vec![AskOption {
                id: "yes".into(),
                label: "Allow".into(),
                pick: None,
                grant: None,
            }],
            deadline: None,
        };
        let resolution = self.ask_for(&start.app, call, card, None).await;
        if resolution.allow {
            Ok("The person".into())
        } else {
            Err("refused: the person did not allow this program".into())
        }
    }

    /// The end of a program a backend started; it is forgotten once
    /// answered.
    pub(crate) async fn exec_wait(&self, running: &Running, run: &str) -> Result<Value, String> {
        let done = running
            .programs()
            .get(run)
            .map(|p| p.done.clone())
            .ok_or_else(|| format!("no run {run}"))?;
        let end = done.await;
        running.programs().remove(run);
        Ok(end)
    }

    /// Stops the programs of a conversation that was deleted.
    pub fn session_deleted(&self, session: &str) {
        for running in self.all_running() {
            for program in running.programs().values() {
                if program.session.as_deref() == Some(session) {
                    program.stop.cancel();
                }
            }
        }
    }
}
