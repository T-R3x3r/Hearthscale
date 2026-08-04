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
    AgentMode, ChatMessage, FinishReason, InferenceRequest, PartStatus, Role,
};
use support::ScriptedEngine;
use tokio::sync::oneshot;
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

/// A tempdir with one readable file, granted in a policy the turn will load.
fn granted_workspace() -> (tempfile::TempDir, std::path::PathBuf) {
    let dir = tempfile::tempdir().expect("tempdir");
    std::fs::write(dir.path().join("notes.md"), "remember the milk\n").unwrap();

    let policy_path = dir.path().join("policy.json");
    let mut policy = Policy::default();
    policy.grant_folder(dir.path().to_str().unwrap()).unwrap();
    policy.save(&policy_path).unwrap();
    (dir, policy_path)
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
    let mut events = Vec::new();
    let completion = run_agent(
        &LlamaClient::new(engine.base_url()),
        &request(),
        TurnConfig { mode: AgentMode::Auto, policy_path },
        &mut cancel_rx,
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
            AgentEvent::Delta(_) => None,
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
    let path = dir.path().join("notes.md");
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
    let path = dir.path().join("notes.md");
    let engine = ScriptedEngine::start(vec![
        tool_call_events("call-1", "read_file", &format!("{{\"path\":\"{}\"}}", escape(&path))),
        // Never legitimately reached; the loop must not ask for it.
        final_answer("should not appear"),
    ])
    .await;

    let (cancel_tx, mut cancel_rx) = oneshot::channel();
    let mut cancel_tx = Some(cancel_tx);
    let mut saw_completed = false;
    let completion = run_agent(
        &LlamaClient::new(engine.base_url()),
        &request(),
        TurnConfig { mode: AgentMode::Auto, policy_path },
        &mut cancel_rx,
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
