//! The agent loop against a scripted engine.
//!
//! Four cases and no more (`docs/mvp/06-agent-harness.md` §3): a plain answer,
//! one tool call then an answer, an unknown tool, and cancellation mid-tool.
//! That is the loop's control flow; everything past it belongs to the engine
//! or the tools, which have their own suites.

mod support;

use hearth_core::agent::policy::Policy;
use hearth_core::agent::{run_agent, AgentEvent, TurnConfig};
use hearth_core::engine::LlamaClient;
use hearth_core::protocol::{
    AgentMode, ChatAnswer, ChatMessage, FinishReason, InferenceRequest, PartStatus, Role,
};
use support::ScriptedEngine;
use tokio::sync::{mpsc, oneshot};
use uuid::Uuid;

fn request() -> InferenceRequest {
    InferenceRequest {
        request_id: Uuid::new_v4(),
        model: "qwen3-8b-q4_k_m".into(),
        messages: vec![ChatMessage { role: Role::User, content: "What's in my notes?".into() }],
        params: None,
        agent: None,
    }
}

/// A workspace with one readable file, granted read+write in a policy stored
/// under its own `agent/` directory — the real layout, which matters: the
/// policy's directory is deny-listed, and a fixture that put `policy.json`
/// inside the granted root would deny the whole grant.
fn granted_workspace() -> (tempfile::TempDir, std::path::PathBuf) {
    let root = tempfile::tempdir().expect("tempdir");
    let workspace = root.path().join("workspace");
    std::fs::create_dir_all(&workspace).unwrap();
    std::fs::write(workspace.join("notes.md"), "remember the milk\n").unwrap();

    let policy_path = root.path().join("agent").join("policy.json");
    let mut policy = Policy::default();
    policy.grant_folder(workspace.to_str().unwrap(), true).unwrap();
    policy.save(&policy_path).unwrap();
    (root, policy_path)
}

fn text_event(content: &str) -> String {
    format!("data: {{\"choices\":[{{\"delta\":{{\"content\":\"{content}\"}},\"finish_reason\":null}}]}}\n\n")
}

fn tool_call_events(id: &str, name: &str, arguments: &str) -> Vec<String> {
    let escaped = arguments.replace('\\', "\\\\").replace('"', "\\\"");
    vec![
        format!(
            "data: {{\"choices\":[{{\"delta\":{{\"tool_calls\":[{{\"index\":0,\"id\":\"{id}\",\"type\":\"function\",\"function\":{{\"name\":\"{name}\",\"arguments\":\"{escaped}\"}}}}]}},\"finish_reason\":null}}]}}\n\n"
        ),
        "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"tool_calls\"}]}\n\n".into(),
        "data: [DONE]\n\n".into(),
    ]
}

fn final_answer(content: &str) -> Vec<String> {
    vec![
        text_event(content),
        "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\n".into(),
        "data: [DONE]\n\n".into(),
    ]
}

async fn drive(
    engine: &ScriptedEngine,
    policy_path: std::path::PathBuf,
) -> (hearth_core::engine::Completion, Vec<AgentEvent>) {
    let (_cancel_tx, mut cancel_rx) = oneshot::channel();
    let (_answers_tx, mut answers_rx) = mpsc::unbounded_channel();
    let mut events = Vec::new();
    let completion = run_agent(
        &LlamaClient::new(engine.base_url()),
        &request(),
        TurnConfig { mode: AgentMode::Auto, policy_path, mcp_tools: Vec::new() },
        &mut cancel_rx,
        &mut answers_rx,
        &mut |event| events.push(event),
    )
    .await
    .expect("the loop completes");
    (completion, events)
}

fn part_statuses(events: &[AgentEvent]) -> Vec<PartStatus> {
    events
        .iter()
        .filter_map(|event| match event {
            AgentEvent::Part(part) => Some(part.status),
            AgentEvent::Delta(_) | AgentEvent::Ask(_) => None,
        })
        .collect()
}

#[tokio::test]
async fn a_plain_answer_needs_exactly_one_model_call() {
    let (_dir, policy_path) = granted_workspace();
    let engine = ScriptedEngine::start(vec![final_answer("Nothing to do.")]).await;

    let (completion, events) = drive(&engine, policy_path).await;

    assert_eq!(completion.finish_reason, FinishReason::Stop);
    assert_eq!(engine.request_bodies().len(), 1, "no tool calls means no second iteration");
    assert!(part_statuses(&events).is_empty(), "no parts for a toolless answer");

    // The request must carry the tool definitions and lead with the system
    // prompt — the layout the prompt cache depends on.
    let body: serde_json::Value = serde_json::from_str(&engine.request_bodies()[0]).unwrap();
    assert!(body["tools"].as_array().is_some_and(|tools| !tools.is_empty()));
    assert_eq!(body["messages"][0]["role"], "system");
}

#[tokio::test]
async fn a_tool_call_is_executed_and_its_result_fed_back() {
    let (dir, policy_path) = granted_workspace();
    let path = dir.path().join("workspace").join("notes.md");
    let engine = ScriptedEngine::start(vec![
        tool_call_events("call-1", "read_file", &format!("{{\"path\":\"{}\"}}", escape(&path))),
        final_answer("You should remember the milk."),
    ])
    .await;

    let (completion, events) = drive(&engine, policy_path).await;

    assert_eq!(completion.finish_reason, FinishReason::Stop);
    assert_eq!(
        part_statuses(&events),
        vec![PartStatus::Pending, PartStatus::Running, PartStatus::Completed],
        "every transition must be emitted, not just the terminal one"
    );

    let bodies = engine.request_bodies();
    assert_eq!(bodies.len(), 2);
    let second: serde_json::Value = serde_json::from_str(&bodies[1]).unwrap();
    let messages = second["messages"].as_array().unwrap();
    let tool_message = messages.iter().find(|m| m["role"] == "tool").expect("tool result present");
    assert_eq!(tool_message["tool_call_id"], "call-1");
    assert!(
        tool_message["content"].as_str().unwrap().contains("remember the milk"),
        "the file's content must reach the model"
    );
    // The assistant's own call precedes its result in the history.
    assert!(messages.iter().any(|m| m["role"] == "assistant" && m["tool_calls"].is_array()));
}

#[tokio::test]
async fn an_unknown_tool_fails_the_part_and_tells_the_model_what_exists() {
    let (_dir, policy_path) = granted_workspace();
    let engine = ScriptedEngine::start(vec![
        tool_call_events("call-1", "make_coffee", "{}"),
        final_answer("I cannot make coffee."),
    ])
    .await;

    let (completion, events) = drive(&engine, policy_path).await;

    assert_eq!(completion.finish_reason, FinishReason::Stop);
    assert_eq!(part_statuses(&events), vec![PartStatus::Failed]);

    let second: serde_json::Value = serde_json::from_str(&engine.request_bodies()[1]).unwrap();
    let tool_message = second["messages"]
        .as_array()
        .unwrap()
        .iter()
        .find(|m| m["role"] == "tool")
        .expect("the refusal goes back as a tool result, not an error")
        .clone();
    let content = tool_message["content"].as_str().unwrap();
    assert!(content.contains("no tool named"), "got: {content}");
    assert!(content.contains("read_file"), "the refusal must list what exists: {content}");
}

#[tokio::test]
async fn cancelling_mid_tool_ends_the_whole_turn() {
    let (dir, policy_path) = granted_workspace();
    let path = dir.path().join("workspace").join("notes.md");
    let engine = ScriptedEngine::start(vec![
        tool_call_events("call-1", "read_file", &format!("{{\"path\":\"{}\"}}", escape(&path))),
        // Never legitimately reached; the loop must not ask for it.
        final_answer("should not appear"),
    ])
    .await;

    let (cancel_tx, mut cancel_rx) = oneshot::channel();
    let (_answers_tx, mut answers_rx) = mpsc::unbounded_channel();
    let mut cancel_tx = Some(cancel_tx);
    let mut saw_completed = false;
    let completion = run_agent(
        &LlamaClient::new(engine.base_url()),
        &request(),
        TurnConfig { mode: AgentMode::Auto, policy_path, mcp_tools: Vec::new() },
        &mut cancel_rx,
        &mut answers_rx,
        &mut |event| {
            if let AgentEvent::Part(part) = &event {
                // Fire the moment the tool is announced. The biased select in
                // the loop polls the cancel first, so this deterministically
                // lands before the tool's result is taken.
                if part.status == PartStatus::Pending {
                    if let Some(tx) = cancel_tx.take() {
                        let _ = tx.send(());
                    }
                }
                if part.status == PartStatus::Completed {
                    saw_completed = true;
                }
            }
        },
    )
    .await
    .expect("a cancel is a normal outcome");

    assert_eq!(completion.finish_reason, FinishReason::Cancelled);
    assert!(!saw_completed, "the cancelled tool must not report success");
    assert_eq!(engine.request_bodies().len(), 1, "no further model call after a cancel");
}

/// JSON-safe path text for embedding in scripted arguments.
fn escape(path: &std::path::Path) -> String {
    path.to_str().unwrap().replace('\\', "\\\\")
}

/// Drive a turn whose asks are answered by `respond` the moment they arrive.
async fn drive_with_answers(
    engine: &ScriptedEngine,
    policy_path: std::path::PathBuf,
    respond: impl Fn(&hearth_core::protocol::InferenceAsk) -> ChatAnswer + Send + Sync,
) -> (hearth_core::engine::Completion, Vec<AgentEvent>) {
    let (_cancel_tx, mut cancel_rx) = oneshot::channel();
    let (answers_tx, mut answers_rx) = mpsc::unbounded_channel();
    let mut events = Vec::new();
    let completion = run_agent(
        &LlamaClient::new(engine.base_url()),
        &request(),
        TurnConfig { mode: AgentMode::Auto, policy_path, mcp_tools: Vec::new() },
        &mut cancel_rx,
        &mut answers_rx,
        &mut |event| {
            if let AgentEvent::Ask(ask) = &event {
                let _ = answers_tx.send(respond(ask));
            }
            events.push(event);
        },
    )
    .await
    .expect("the loop completes");
    (completion, events)
}

#[tokio::test]
async fn an_approved_write_runs_and_remember_persists_the_grant() {
    let (dir, policy_path) = granted_workspace();
    let target = dir.path().join("workspace").join("todo.txt");
    let engine = ScriptedEngine::start(vec![
        tool_call_events(
            "call-1",
            "write_file",
            &format!("{{\"path\":\"{}\",\"content\":\"buy milk\"}}", escape(&target)),
        ),
        final_answer("Written."),
    ])
    .await;

    let (completion, events) = drive_with_answers(&engine, policy_path.clone(), |ask| {
        assert_eq!(ask.kind, hearth_core::protocol::AskKind::Permission);
        ChatAnswer {
            request_id: ask.request_id,
            ask_id: ask.ask_id,
            allow: true,
            text: None,
            remember: Some(true),
        }
    })
    .await;

    assert_eq!(completion.finish_reason, FinishReason::Stop);
    assert_eq!(std::fs::read_to_string(&target).unwrap(), "buy milk");
    assert!(part_statuses(&events).contains(&PartStatus::Completed));

    // "Don't ask again" wrote the tier grant: the same write in a fresh turn
    // decides Allow without asking.
    let policy = Policy::load(&policy_path);
    assert_eq!(
        policy.decide(AgentMode::Auto, hearth_core::agent::policy::Tier::WriteLocal),
        hearth_core::agent::policy::Decision::Allow,
    );
}

#[tokio::test]
async fn a_denied_write_leaves_the_disk_alone() {
    let (dir, policy_path) = granted_workspace();
    let target = dir.path().join("workspace").join("todo.txt");
    let engine = ScriptedEngine::start(vec![
        tool_call_events(
            "call-1",
            "write_file",
            &format!("{{\"path\":\"{}\",\"content\":\"buy milk\"}}", escape(&target)),
        ),
        final_answer("Understood."),
    ])
    .await;

    let (_completion, events) = drive_with_answers(&engine, policy_path, |ask| ChatAnswer {
        request_id: ask.request_id,
        ask_id: ask.ask_id,
        allow: false,
        text: None,
        remember: None,
    })
    .await;

    assert!(!target.exists(), "a declined write must not touch the disk");
    assert!(part_statuses(&events).contains(&PartStatus::Failed));

    let second: serde_json::Value = serde_json::from_str(&engine.request_bodies()[1]).unwrap();
    let content =
        second["messages"].as_array().unwrap().iter().find(|m| m["role"] == "tool").unwrap()
            ["content"]
            .as_str()
            .unwrap()
            .to_owned();
    assert!(content.contains("declined"), "the model must learn why: {content}");
}

#[tokio::test]
async fn a_clarify_answer_becomes_the_tool_result() {
    let (_dir, policy_path) = granted_workspace();
    let engine = ScriptedEngine::start(vec![
        tool_call_events(
            "call-1",
            "clarify",
            "{\"question\":\"Which quarter?\",\"choices\":\"Q1\\nQ2\"}",
        ),
        final_answer("Q2 it is."),
    ])
    .await;

    let (_completion, _events) = drive_with_answers(&engine, policy_path, |ask| {
        assert_eq!(ask.kind, hearth_core::protocol::AskKind::Clarify);
        assert_eq!(ask.choices.as_deref(), Some("Q1\nQ2"));
        ChatAnswer {
            request_id: ask.request_id,
            ask_id: ask.ask_id,
            allow: true,
            text: Some("Q2".into()),
            remember: None,
        }
    })
    .await;

    let second: serde_json::Value = serde_json::from_str(&engine.request_bodies()[1]).unwrap();
    let content =
        second["messages"].as_array().unwrap().iter().find(|m| m["role"] == "tool").unwrap()
            ["content"]
            .as_str()
            .unwrap()
            .to_owned();
    assert!(content.contains("The user answered: Q2"), "got: {content}");
}

#[tokio::test]
async fn a_directory_grant_is_usable_by_the_very_next_call() {
    let (_dir, policy_path) = granted_workspace();
    let outside = tempfile::tempdir().unwrap();
    std::fs::write(outside.path().join("plan.md"), "the secret plan\n").unwrap();
    let plan_path = outside.path().join("plan.md");

    let engine = ScriptedEngine::start(vec![
        tool_call_events(
            "call-1",
            "request_directory",
            &format!(
                "{{\"reason\":\"the plan lives there\",\"path\":\"{}\"}}",
                escape(outside.path())
            ),
        ),
        tool_call_events(
            "call-2",
            "read_file",
            &format!("{{\"path\":\"{}\"}}", escape(&plan_path)),
        ),
        final_answer("Found the plan."),
    ])
    .await;

    let (_completion, _events) =
        drive_with_answers(&engine, policy_path.clone(), |ask| ChatAnswer {
            request_id: ask.request_id,
            ask_id: ask.ask_id,
            allow: true,
            text: None,
            remember: None,
        })
        .await;

    // The read in the same turn succeeded through the fresh grant…
    let third: serde_json::Value = serde_json::from_str(&engine.request_bodies()[2]).unwrap();
    let contents: Vec<String> = third["messages"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|m| m["role"] == "tool")
        .map(|m| m["content"].as_str().unwrap_or_default().to_owned())
        .collect();
    assert!(
        contents.iter().any(|content| content.contains("the secret plan")),
        "the grant must be live mid-turn: {contents:?}"
    );

    // …and it persisted for the next turn.
    let reloaded = Policy::load(&policy_path);
    assert!(reloaded.check_path(plan_path.to_str().unwrap()).is_ok());
}
