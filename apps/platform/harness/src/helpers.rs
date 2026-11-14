//! Helpers: the sessions an agent starts with `spawn_agent` and steers
//! with `message_agent`, `wait_agents` and `stop_agent`. A helper runs in a
//! session of its own under the calling app, with its own agent
//! definition, tools and prompt, and sees only its task and the messages
//! its parent sends, never the parent's history. What it spends counts
//! against the budget of the parent's turn, and it lives under the root's
//! authority scope: the reviewer reads the root's own instructions, the
//! root's grants cover it, and its cards are drawn in the root
//! conversation. A helper starts no helpers of its own, and a conversation
//! keeps four open at most; `stop_agent` closes one.
//!
//! `finish` answers a typed result: a session whose agent declares one, and
//! which a parent or an app started, records the value it is called with.

use std::time::Duration;

use indexmap::IndexMap;
use ports::async_trait;
use ports::contract::app::{AgentDefinition, JsonSchemaObject};
use ports::contract::principal::{Origin, PrincipalRef};
use ports::contract::session::{
    EntryBody, PostedMessage, SessionStatus, SpawnPoint, StopReason, Structured, UserPart,
};
use ports::sessions::{AppendOptions, CreateOptions, Summary};
use serde_json::{Map, Value, json};
use tokio::sync::Mutex;
use toolkit::js;

use crate::dispatch::ToolRun;
use crate::tools::{Answer, Args, Body, Outcome, Tool, definition};
use crate::turn::Posted;

/// The most helpers a conversation keeps open.
const OPEN_HELPERS: usize = 4;
/// The longest title a helper takes from its task, in UTF-16 code units.
const TASK_TITLE: usize = 60;
const WAIT_DEFAULT_S: f64 = 30.0;
const WAIT_MAX_S: f64 = 3_600.0;

/// The title of a helper whose call names none: the first line of its
/// task that holds words, cut after the last whole word that fits in
/// `TASK_TITLE`, with `…` where it was cut.
fn task_title(task: &str) -> String {
    let line = task
        .lines()
        .map(js::trim)
        .find(|line| !line.is_empty())
        .unwrap_or_default();
    if js::length(line) <= TASK_TITLE {
        return line.to_string();
    }
    let head = js::slice(line, 0, TASK_TITLE + 1);
    let whole = head
        .rfind(char::is_whitespace)
        .map_or(head.as_str(), |space| &head[..space]);
    let kept = whole.trim_end_matches(|c: char| c.is_whitespace() || ",;:-".contains(c));
    format!("{}…", js::slice(kept, 0, TASK_TITLE))
}

/// What `spawn_agent` answers as its structured result.
fn started_schema() -> JsonSchemaObject {
    object(json!({
        "type": "object",
        "properties": {
            "id": { "type": "string", "description": "The id the other helper tools take" },
            "title": { "type": "string" },
        },
        "required": ["id", "title"],
    }))
}

/// What `wait_agents` answers as its structured result.
fn waited_schema() -> JsonSchemaObject {
    object(json!({
        "type": "object",
        "properties": {
            "helpers": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "id": { "type": "string" },
                        "title": { "type": "string" },
                        "state": {
                            "type": "string",
                            "description": "working, waiting for the person, finished, ended with its reason, or closed",
                        },
                        "text": { "type": "string", "description": "Its final answer, once it ended" },
                        "result": {
                            "type": "object",
                            "description": "The result it answered through finish, once it ended",
                        },
                    },
                    "required": ["id", "title", "state"],
                },
            },
        },
        "required": ["helpers"],
    }))
}

fn object(value: Value) -> Map<String, Value> {
    match value {
        Value::Object(map) => map,
        _ => Map::new(),
    }
}

/// The `agent` property: the declared keys as an enum, one line per agent
/// with its name and description; absent for an app that declares none.
fn agent_property(agents: &IndexMap<String, AgentDefinition>) -> Map<String, Value> {
    if agents.is_empty() {
        return Map::new();
    }
    let mut lines = vec![
        "The helper that does the task. Without it, the task runs on an agent like you."
            .to_string(),
    ];
    for (key, agent) in agents {
        let description = agent
            .description
            .as_ref()
            .map(|d| format!(" {d}"))
            .unwrap_or_default();
        lines.push(format!("- {key}: {}.{description}", agent.name));
    }
    object(json!({
        "agent": {
            "type": "string",
            "enum": agents.keys().collect::<Vec<_>>(),
            "description": lines.join("\n"),
        }
    }))
}

fn id_of(args: &Args, key: &str) -> Result<String, String> {
    match args.get(key) {
        Some(Value::String(s)) if !js::trim(s).is_empty() => Ok(js::trim(s).to_string()),
        _ => Err(format!("\"{key}\" is required")),
    }
}

/// A helper of the calling conversation, by its id, or the refusal.
fn helper_of(run: &ToolRun, id: &str) -> Result<Summary, String> {
    run.harness()
        .ports
        .sessions
        .summary(id)?
        .filter(|s| s.spawned_by.as_deref() == Some(run.session.as_str()))
        .ok_or_else(|| format!("there is no helper {id} of this conversation"))
}

/// A helper's state and answer, as a value.
async fn report(run: &ToolRun, id: &str) -> Result<Map<String, Value>, String> {
    let summary = helper_of(run, id)?;
    let harness = run.harness();
    let mut out = Map::new();
    out.insert("id".into(), json!(id));
    out.insert("title".into(), json!(summary.title));
    let state = if harness.closed(id) {
        "closed".to_string()
    } else if summary.status == SessionStatus::RequiresAction {
        "waiting for the person".to_string()
    } else if harness.is_running(id) {
        "working".to_string()
    } else {
        let end = harness.wait(id).await?;
        let state = match end.stop_reason {
            StopReason::EndTurn => "finished".to_string(),
            other => format!(
                "ended: {}",
                serde_json::to_value(other)
                    .ok()
                    .and_then(|v| v.as_str().map(String::from))
                    .unwrap_or_default()
            ),
        };
        out.insert("state".into(), json!(state));
        out.insert("text".into(), json!(end.text));
        if let Some(result) = end.result {
            out.insert("result".into(), Value::Object(result.0));
        }
        return Ok(out);
    };
    out.insert("state".into(), json!(state));
    Ok(out)
}

struct Spawn {
    keys: Vec<String>,
    /// Helpers start one after another, so several started together cannot
    /// pass the limit.
    starting: Mutex<()>,
}

impl Spawn {
    async fn start(
        &self,
        run: &ToolRun,
        name: &str,
        task: &str,
        title: &str,
    ) -> Result<String, String> {
        let harness = run.harness();
        let parent = &run.session;
        let open = harness
            .ports
            .sessions
            .helpers(parent)?
            .into_iter()
            .filter(|h| !harness.closed(&h.id))
            .count();
        if open >= OPEN_HELPERS {
            return Err(format!(
                "refused: this conversation has {OPEN_HELPERS} open helpers, the most it keeps; close one with stop_agent"
            ));
        }
        let agent = harness.ports.agents.agent_of(&run.app, name)?;
        let by = PrincipalRef::App {
            id: run.app.clone(),
        };
        let id = harness.ports.sessions.create(CreateOptions {
            app: run.app.clone(),
            app_version: agent.version,
            agent: name.to_string(),
            project: None,
            started_by: None,
            forked_from: None,
            spawned_by: Some(SpawnPoint {
                session: parent.clone(),
                call_id: run.call.clone(),
            }),
            authority_session: Some(run.authority_session.clone()),
            by: by.clone(),
            origin: Origin::Agent,
        })?;
        let entry = harness.ports.sessions.append(
            &id,
            EntryBody::SessionTitle {
                title: title.to_string(),
            },
            AppendOptions {
                by: by.clone(),
                origin: Origin::Agent,
                fsync: false,
            },
        )?;
        harness.emit_entry(entry);
        if let Some(place) = run.search_place() {
            let entry = harness.ports.sessions.append(
                &id,
                EntryBody::SessionSettings {
                    model: None,
                    reasoning: None,
                    place: Some(Some(place.to_string())),
                },
                AppendOptions {
                    by: by.clone(),
                    origin: Origin::Agent,
                    fsync: false,
                },
            )?;
            harness.emit_entry(entry);
        }
        harness.post(
            &id,
            PostedMessage {
                parts: vec![UserPart::Text {
                    text: task.to_string(),
                }],
                by,
                origin: Origin::Agent,
            },
        )?;
        Ok(id)
    }
}

#[async_trait]
impl Body for Spawn {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let task = id_of(args, "task")?;
        let name = match args.get("agent") {
            Some(Value::String(a)) if !a.is_empty() => a.clone(),
            _ => "agent".to_string(),
        };
        if name != "agent" && !self.keys.contains(&name) {
            return Err(if self.keys.is_empty() {
                "this app has no other agents; leave \"agent\" out".into()
            } else {
                format!(
                    "no agent is named \"{name}\"; the agents are: {}",
                    self.keys.join(", ")
                )
                .into()
            });
        }
        let title = match args.get("title") {
            Some(Value::String(t)) if !js::trim(t).is_empty() => js::slice(js::trim(t), 0, 200),
            _ => task_title(&task),
        };
        let id = {
            let _turn = self.starting.lock().await;
            self.start(run, &name, &task, &title).await?
        };
        Ok(Answer {
            content: crate::tools::text(format!(
                "Started helper {id} (\"{title}\"). It works on its own; read its answer with wait_agents."
            )),
            structured: Some(Structured(object(json!({ "id": id, "title": title })))),
            ..Answer::default()
        })
    }
}

struct Message;

#[async_trait]
impl Body for Message {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let id = id_of(args, "agent_id")?;
        let text = id_of(args, "message")?;
        helper_of(run, &id)?;
        let harness = run.harness();
        if harness.closed(&id) {
            return Err(format!("helper {id} is closed and takes no more messages").into());
        }
        let interrupted =
            args.get("interrupt") == Some(&Value::Bool(true)) && harness.is_running(&id);
        if interrupted {
            harness.stop(&id).await;
        }
        let how = harness.post(
            &id,
            PostedMessage {
                parts: vec![UserPart::Text { text }],
                by: PrincipalRef::App {
                    id: run.app.clone(),
                },
                origin: Origin::Agent,
            },
        )?;
        Ok(Answer::text(if interrupted {
            format!("Stopped helper {id}'s turn and started a new one with the message.")
        } else if how == Posted::Queued {
            format!("Helper {id} reads the message during its running turn.")
        } else {
            format!("Helper {id} started a turn on the message.")
        }))
    }
}

struct Wait;

#[async_trait]
impl Body for Wait {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let ids: Vec<String> = args
            .get("ids")
            .and_then(Value::as_array)
            .map(|ids| {
                ids.iter()
                    .filter_map(Value::as_str)
                    .filter(|i| !js::trim(i).is_empty())
                    .map(String::from)
                    .collect()
            })
            .unwrap_or_default();
        if ids.is_empty() {
            return Err("\"ids\" names at least one helper".into());
        }
        for id in &ids {
            helper_of(run, id)?;
        }
        let seconds = args
            .get("timeout_s")
            .and_then(Value::as_f64)
            .unwrap_or(WAIT_DEFAULT_S);
        let bound = Duration::from_secs_f64(seconds.clamp(0.0, WAIT_MAX_S));
        let harness = run.harness();
        let running: Vec<&String> = ids.iter().filter(|id| harness.is_running(id)).collect();
        let ended = futures_util::future::join_all(running.iter().map(|id| harness.wait(id)));
        tokio::select! {
            _ = ended => {}
            _ = tokio::time::sleep(bound) => {}
            _ = run.signal.cancelled() => {}
        }
        let mut helpers = Vec::new();
        for id in &ids {
            helpers.push(report(run, id).await?);
        }
        let text = helpers
            .iter()
            .map(|h| {
                let field = |k: &str| {
                    h.get(k)
                        .and_then(Value::as_str)
                        .unwrap_or_default()
                        .to_string()
                };
                let mut lines = vec![format!(
                    "Helper {} (\"{}\"): {}.",
                    field("id"),
                    field("title"),
                    field("state")
                )];
                match h.get("result") {
                    Some(result) => lines.push(format!("Its result: {}", js::stringify(result))),
                    None if !field("text").is_empty() => {
                        lines.push(format!("Its answer:\n{}", field("text")));
                    }
                    None => {}
                }
                lines.join("\n")
            })
            .collect::<Vec<_>>()
            .join("\n\n");
        Ok(Answer {
            content: crate::tools::text(text),
            structured: Some(Structured(object(json!({
                "helpers": helpers.into_iter().map(Value::Object).collect::<Vec<_>>()
            })))),
            ..Answer::default()
        })
    }
}

struct Stop;

#[async_trait]
impl Body for Stop {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let id = id_of(args, "agent_id")?;
        helper_of(run, &id)?;
        let harness = run.harness();
        harness.stop(&id).await;
        if !harness.closed(&id) {
            let entry = harness.ports.sessions.append(
                &id,
                EntryBody::SessionClosed,
                AppendOptions {
                    by: PrincipalRef::App {
                        id: run.app.clone(),
                    },
                    origin: Origin::Agent,
                    fsync: false,
                },
            )?;
            harness.emit_entry(entry);
        }
        Ok(Answer::text(format!("Stopped and closed helper {id}.")))
    }
}

/// The helper tools, for an app whose named agents are `agents`.
pub fn helper_tools(agents: &IndexMap<String, AgentDefinition>) -> Vec<Tool> {
    let keys: Vec<String> = agents.keys().cloned().collect();
    let mut properties = agent_property(agents);
    properties.insert(
        "task".into(),
        json!({ "type": "string", "description": "The task, complete in itself" }),
    );
    properties.insert(
        "title".into(),
        json!({ "type": "string", "description": "A short title for the helper" }),
    );
    let named = if keys.is_empty() {
        ""
    } else {
        " Name the helper that fits the task in \"agent\"."
    };
    vec![
        Tool::core(
            definition(
                "spawn_agent",
                &format!(
                    "Starts a helper that works on a task in a session of its own, with its own tools, and answers its id at once while it works; several run at the same time. It sees only the task and your messages, never this conversation. Read its answer with wait_agents, steer it with message_agent, close it with stop_agent; {OPEN_HELPERS} may be open at once.{named}"
                ),
                json!({ "type": "object", "properties": properties, "required": ["task"] }),
            ),
            "Start a helper",
            false,
            false,
            Spawn {
                keys,
                starting: Mutex::new(()),
            },
        )
        .declared(Some(started_schema())),
        Tool::core(
            definition(
                "message_agent",
                "Sends a message to one of your helpers: a working helper reads it during its turn, an idle one starts a turn on it. With interrupt, its running turn stops and a new one starts with the message.",
                json!({
                    "type": "object",
                    "properties": {
                        "agent_id": { "type": "string", "description": "The id spawn_agent answered" },
                        "message": { "type": "string", "description": "The message" },
                        "interrupt": { "type": "boolean", "description": "Stop its running turn first" },
                    },
                    "required": ["agent_id", "message"],
                }),
            ),
            "Message a helper",
            false,
            false,
            Message,
        ),
        Tool::core(
            definition(
                "wait_agents",
                "Waits until the named helpers have ended their turns, at most timeout_s seconds, and answers each one's state and, for each that ended, its final answer or its result.",
                json!({
                    "type": "object",
                    "properties": {
                        "ids": { "type": "array", "items": { "type": "string" }, "description": "The helpers’ ids" },
                        "timeout_s": {
                            "type": "number",
                            "description": format!("Seconds to wait at most (default {WAIT_DEFAULT_S}, at most {WAIT_MAX_S})"),
                        },
                    },
                    "required": ["ids"],
                }),
            ),
            "Wait for helpers",
            false,
            false,
            Wait,
        )
        .declared(Some(waited_schema())),
        Tool::core(
            definition(
                "stop_agent",
                "Stops one of your helpers and closes it: its running turn ends, and it takes no more messages.",
                json!({
                    "type": "object",
                    "properties": {
                        "agent_id": { "type": "string", "description": "The id spawn_agent answered" },
                    },
                    "required": ["agent_id"],
                }),
            ),
            "Stop a helper",
            false,
            false,
            Stop,
        ),
    ]
}

struct Finish;

#[async_trait]
impl Body for Finish {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let harness = run.harness();
        let entry = harness.ports.sessions.append(
            &run.session,
            EntryBody::SessionResult {
                turn: run.turn.clone(),
                result: Structured(args.clone()),
            },
            AppendOptions {
                by: PrincipalRef::Core,
                origin: Origin::Agent,
                fsync: false,
            },
        )?;
        harness.emit_entry(entry);
        Ok(Answer::text("The result is recorded; the turn ends."))
    }
}

/// The tool through which a session asked for a result answers it: its
/// input is the agent's result schema, which the dispatcher checks, and a
/// valid call records the value and ends the turn.
pub fn finish_tool(schema: JsonSchemaObject) -> Tool {
    Tool::core(
        ports::contract::harness::ToolDefinition {
            name: "finish".into(),
            description: "Ends your turn with your result, which whoever started this conversation receives. Call it once the task is done, with the result in the shape its input asks for.".into(),
            parameters: schema,
        },
        "Finish with a result",
        false,
        false,
        Finish,
    )
    .declared(None)
}
