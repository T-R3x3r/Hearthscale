//! `LlamaServer` against the real sidecar.
//!
//! `tests/engine.rs` proves the SSE conversation is handled correctly against a
//! server we wrote. This proves llama.cpp actually says what we assumed:
//! spawning it, `/health` becoming ready, the OpenAI-compatible stream shape,
//! and the process dying on `stop()`.
//!
//! Skipped unless both halves are present, because neither is committed:
//!
//! ```sh
//! ./scripts/fetch-llama-server.sh
//! curl -L -o /tmp/tiny.gguf \
//!   https://huggingface.co/ggml-org/models/resolve/main/tinyllamas/stories15M-q4_0.gguf
//! HEARTH_TEST_MODEL=/tmp/tiny.gguf cargo test --test llama_server -- --nocapture
//! ```
//!
//! A 19 MB stories model, not a catalog model: the point is the wire
//! behaviour, and loading 5 GB per test run to confirm it would be a waste of
//! everyone's laptop.

use std::path::PathBuf;
use std::time::Duration;

use hearth_core::engine::{default_binary_path, engine_binary_name, EngineConfig, LlamaServer};
use hearth_core::protocol::{ChatMessage, FinishReason, InferenceParams, InferenceRequest, Role};
use tokio::sync::oneshot;
use uuid::Uuid;

/// The sidecar, from the env override or the usual dev location.
fn binary() -> Option<PathBuf> {
    let candidate = std::env::var("HEARTH_ENGINE_BINARY").map(PathBuf::from).unwrap_or_else(|_| {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("sidecar-bin").join(engine_binary_name())
    });

    candidate.exists().then_some(candidate).or_else(|| {
        let fallback = default_binary_path();
        fallback.exists().then_some(fallback)
    })
}

fn model() -> Option<PathBuf> {
    let path = PathBuf::from(std::env::var("HEARTH_TEST_MODEL").ok()?);
    path.exists().then_some(path)
}

fn config() -> Option<EngineConfig> {
    let mut config = EngineConfig::new(binary()?, model()?);
    // stories15M is trained at 256; asking for 32k would have llama.cpp
    // allocate a KV cache far larger than the model.
    config.context_length = 512;
    config.startup_timeout = Duration::from_secs(60);
    Some(config)
}

fn skip(test: &str) {
    eprintln!(
        "skipping {test}: needs ./scripts/fetch-llama-server.sh and HEARTH_TEST_MODEL=<a .gguf>"
    );
}

fn request(prompt: &str) -> InferenceRequest {
    InferenceRequest {
        request_id: Uuid::new_v4(),
        model: "stories15m".into(),
        messages: vec![ChatMessage { role: Role::User, content: prompt.into() }],
        params: Some(InferenceParams { temperature: Some(0.7), top_p: None, max_tokens: Some(24) }),
        agent: None,
    }
}

#[tokio::test]
async fn starts_streams_and_stops() {
    let Some(config) = config() else { return skip("starts_streams_and_stops") };

    let mut server = LlamaServer::start(&config).await.expect("llama-server starts and loads");
    assert!(server.is_running());
    assert!(server.client().is_healthy().await, "/health must be ready once start() returns");

    let (_cancel_tx, mut cancel_rx) = oneshot::channel();
    let mut text = String::new();

    let completion = server
        .client()
        .stream_chat(&request("Once upon a time"), &mut cancel_rx, &mut |delta| {
            text.push_str(&delta)
        })
        .await
        .expect("the real engine streams");

    assert!(!text.is_empty(), "no tokens came back");
    // 24 max_tokens on a 15M model reliably hits the cap rather than an EOS.
    assert!(
        matches!(completion.finish_reason, FinishReason::Stop | FinishReason::Length),
        "unexpected finish reason {:?}",
        completion.finish_reason
    );
    // The `stream_options.include_usage` assumption, checked against reality.
    let usage = completion.usage.expect("llama-server reports usage on the final chunk");
    assert!(usage.completion_tokens > 0, "usage should count what was generated");

    server.stop().await;
    assert!(!server.is_running(), "stop() must actually reap the process");
}

#[tokio::test]
async fn cancelling_a_real_generation_frees_the_engine() {
    let Some(config) = config() else {
        return skip("cancelling_a_real_generation_frees_the_engine");
    };

    let mut server = LlamaServer::start(&config).await.expect("llama-server starts and loads");

    let mut long = request("Tell me a very long story about a dragon.");
    long.params = Some(InferenceParams { temperature: None, top_p: None, max_tokens: Some(400) });

    // Fired from the first delta rather than after a fixed delay: a 15M model
    // on Apple Silicon finishes 400 tokens in well under a hundred
    // milliseconds, so any wall-clock delay races the generation and the test
    // flakes on a fast machine. This lands mid-stream by construction.
    let (cancel_tx, mut cancel_rx) = oneshot::channel();
    let mut cancel_tx = Some(cancel_tx);
    let mut tokens = 0usize;

    let completion = server
        .client()
        .stream_chat(&long, &mut cancel_rx, &mut |_| {
            tokens += 1;
            if let Some(tx) = cancel_tx.take() {
                let _ = tx.send(());
            }
        })
        .await
        .expect("cancelling is a normal outcome");

    assert!(tokens < 400, "cancel did not stop generation, saw {tokens} tokens");

    assert_eq!(completion.finish_reason, FinishReason::Cancelled);

    // The engine must be usable straight afterwards: the web app's stop button
    // is not supposed to cost the user their device until it restarts.
    assert!(server.client().is_healthy().await, "engine unusable after a cancel");

    let (_cancel_tx, mut cancel_rx) = oneshot::channel();
    let mut text = String::new();
    server
        .client()
        .stream_chat(&request("Hello"), &mut cancel_rx, &mut |delta| text.push_str(&delta))
        .await
        .expect("a second request works after a cancel");
    assert!(!text.is_empty());

    server.stop().await;
}

#[tokio::test]
async fn a_missing_model_fails_fast() {
    let Some(binary) = binary() else { return skip("a_missing_model_fails_fast") };

    let config = EngineConfig::new(binary, "/nonexistent/model.gguf");
    let error = LlamaServer::start(&config).await.expect_err("must not start");

    // Not the 180 s startup timeout: the difference between "still loading"
    // and "will never load" is what a user sees as the app hanging.
    assert!(matches!(error, hearth_core::engine::EngineError::ModelMissing(_)), "got {error:?}");
}
