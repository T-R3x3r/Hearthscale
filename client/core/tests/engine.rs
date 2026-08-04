//! Engine streaming and cancellation, over a real socket.
//!
//! `llama-server` is not involved: the point is the conversation, and running
//! these against a 5 GB model would make them slow, non-deterministic and
//! unrunnable in CI. The SSE server here says exactly what llama.cpp says.

mod support;

use std::time::Duration;

use hearth_core::engine::{EngineError, LlamaClient};
use hearth_core::protocol::{ChatMessage, FinishReason, InferenceRequest, Role, Usage};
use support::{start_failing_server, SseServer};
use tokio::sync::oneshot;
use uuid::Uuid;

fn request() -> InferenceRequest {
    InferenceRequest {
        request_id: Uuid::new_v4(),
        model: "qwen3-8b-q4_k_m".into(),
        messages: vec![ChatMessage { role: Role::User, content: "Hello!".into() }],
        params: None,
        agent: None,
    }
}

fn delta(content: &str) -> String {
    format!(r#"data: {{"choices":[{{"delta":{{"content":"{content}"}},"finish_reason":null}}]}}"#)
}

#[tokio::test]
async fn streams_deltas_in_order_and_reports_usage() {
    let server = SseServer::start(
        vec![
            format!("{}\n\n", delta("Hel")),
            format!("{}\n\n", delta("lo")),
            format!("{}\n\n", delta(", world")),
            "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}],\"usage\":{\"prompt_tokens\":9,\"completion_tokens\":3}}\n\n".into(),
            "data: [DONE]\n\n".into(),
        ],
        Duration::from_millis(1),
    )
    .await;

    let (_cancel_tx, mut cancel_rx) = oneshot::channel();
    let mut deltas = Vec::new();

    let completion = LlamaClient::new(server.base_url())
        .stream_chat(&request(), &mut cancel_rx, &mut |delta| deltas.push(delta))
        .await
        .expect("stream completes");

    assert_eq!(deltas.concat(), "Hello, world");
    assert_eq!(completion.finish_reason, FinishReason::Stop);
    assert_eq!(completion.usage, Some(Usage { prompt_tokens: 9, completion_tokens: 3 }));
}

/// TCP does not respect message boundaries. An event split across two writes
/// â€” or two events arriving in one â€” must both work, or tokens are lost at
/// exactly the throughput real inference produces.
#[tokio::test]
async fn reassembles_events_split_across_writes() {
    let server = SseServer::start(
        vec![
            // One event, cut in half mid-JSON.
            r#"data: {"choices":[{"delta":{"cont"#.into(),
            "ent\":\"split\"},\"finish_reason\":null}]}\n\n".replace("\\n", "\n"),
            // Two events in a single write.
            format!("{}\n\n{}\n\n", delta(" and"), delta(" joined")),
            "data: [DONE]\n\n".into(),
        ],
        Duration::from_millis(1),
    )
    .await;

    let (_cancel_tx, mut cancel_rx) = oneshot::channel();
    let mut deltas = Vec::new();

    LlamaClient::new(server.base_url())
        .stream_chat(&request(), &mut cancel_rx, &mut |delta| deltas.push(delta))
        .await
        .expect("stream completes");

    assert_eq!(deltas.concat(), "split and joined");
}

#[tokio::test]
async fn cancelling_stops_generation_and_hangs_up_on_the_engine() {
    // Long enough that the cancel lands mid-stream.
    let pieces: Vec<String> =
        (0..50).map(|i| format!("{}\n\n", delta(&format!("tok{i} ")))).collect();
    let server = SseServer::start(pieces, Duration::from_millis(20)).await;

    let (cancel_tx, mut cancel_rx) = oneshot::channel();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(80)).await;
        let _ = cancel_tx.send(());
    });

    let mut deltas = Vec::new();
    let completion = LlamaClient::new(server.base_url())
        .stream_chat(&request(), &mut cancel_rx, &mut |delta| deltas.push(delta))
        .await
        .expect("a cancel is a normal outcome, not an error");

    assert_eq!(
        completion.finish_reason,
        FinishReason::Cancelled,
        "the protocol needs finishReason cancelled, not stop"
    );
    assert!(deltas.len() < 50, "should have stopped early, emitted {}", deltas.len());

    // The GPU is the thing being freed. If the request were merely abandoned
    // locally, llama-server would keep generating all 50 tokens.
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert!(!server.finished_streaming(), "the engine was never told to stop");
}

#[tokio::test]
async fn a_stream_that_ends_without_done_still_returns_what_it_had() {
    // What a killed llama-server looks like: output, then silence.
    let server = SseServer::start(
        vec![format!("{}\n\n", delta("half an ans")), format!("{}\n\n", delta("wer"))],
        Duration::from_millis(1),
    )
    .await;

    let (_cancel_tx, mut cancel_rx) = oneshot::channel();
    let mut deltas = Vec::new();

    let completion = LlamaClient::new(server.base_url())
        .stream_chat(&request(), &mut cancel_rx, &mut |delta| deltas.push(delta))
        .await
        .expect("a truncated stream is not an error");

    // Discarding this would turn a partial answer into an error message, and
    // the user already watched the text appear.
    assert_eq!(deltas.concat(), "half an answer");
    assert_eq!(completion.finish_reason, FinishReason::Stop);
}

#[tokio::test]
async fn reports_an_engine_error_status() {
    let addr = start_failing_server("HTTP/1.1 500 Internal Server Error", "out of memory").await;

    let (_cancel_tx, mut cancel_rx) = oneshot::channel();
    let error = LlamaClient::new(format!("http://{addr}"))
        .stream_chat(&request(), &mut cancel_rx, &mut |_| {})
        .await
        .expect_err("a 500 must surface");

    match error {
        EngineError::Status { status, body } => {
            assert_eq!(status, 500);
            // The body is what tells a user their Mac ran out of memory, so it
            // must survive as far as `inference.error.message`.
            assert!(body.contains("out of memory"), "lost the engine's explanation: {body}");
        }
        other => panic!("expected a status error, got {other:?}"),
    }
}

#[tokio::test]
async fn health_is_false_when_nothing_is_listening() {
    assert!(!LlamaClient::new("http://127.0.0.1:1").is_healthy().await);
}

