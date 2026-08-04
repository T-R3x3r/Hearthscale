//! The real thing: `client/core` against a running broker.
//!
//! Everything else in this suite proves the client behaves correctly against
//! something we wrote. This proves it behaves correctly against the broker
//! that is actually deployed, which is where a hand-written second
//! implementation of a protocol usually turns out to be wrong.
//!
//! Skipped unless a broker is pointed at, so `cargo test` stays hermetic:
//!
//! ```sh
//! docker compose up -d          # broker on :8080, Postgres on :5433
//! HEARTH_TEST_BROKER_URL=http://127.0.0.1:8080 \
//! HEARTH_TEST_INTERNAL_SECRET=$INTERNAL_API_SECRET \
//! HEARTH_TEST_USER_ID=<a user id that exists> \
//!   cargo test --test broker -- --nocapture
//! ```
//!
//! `HEARTH_TEST_USER_ID` must reference a real row when the broker runs on
//! Postgres â€” pairing writes a device owned by that user.
//!
//! What is deliberately *not* here: a full inference round trip. Driving one
//! needs a signed Better Auth session on the browser plane, which is the web
//! app's `test:e2e` suite, not this one. The device half of that path is
//! covered by `tests/engine.rs`; the join is the manual demo loop in
//! `docs/mvp/04-macos-client.md`.

use std::time::Duration;

use hearth_core::hardware::{FixedProbe, HardwareProbe};
use hearth_core::link::{self, LinkEvent};
use hearth_core::pairing::PairingClient;
use hearth_core::protocol::{InstalledModel, ToolSupport};
use hearth_core::storage::DeviceCredentials;
use tokio::sync::mpsc;
use tokio::time::timeout;

struct Env {
    broker_url: String,
    internal_secret: String,
    user_id: String,
}

/// `None` means "no broker configured" â€” the caller prints why and passes.
fn env() -> Option<Env> {
    Some(Env {
        broker_url: var("HEARTH_TEST_BROKER_URL")?.trim_end_matches('/').to_owned(),
        internal_secret: var("HEARTH_TEST_INTERNAL_SECRET")?,
        user_id: var("HEARTH_TEST_USER_ID")?,
    })
}

fn var(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|value| !value.trim().is_empty())
}

fn skip(test: &str) {
    eprintln!(
        "skipping {test}: set HEARTH_TEST_BROKER_URL, HEARTH_TEST_INTERNAL_SECRET and \
         HEARTH_TEST_USER_ID to run it against a broker"
    );
}

/// Stand in for the web app: confirm the code against the user's account.
///
/// In production a signed-in browser posts this; the client never sees the
/// endpoint or the secret.
async fn confirm_code(env: &Env, code: &str) -> Result<(), String> {
    let response = reqwest::Client::new()
        .post(format!("{}/internal/pair/confirm", env.broker_url))
        .header("x-hearthscale-internal-key", &env.internal_secret)
        .json(&serde_json::json!({
            "code": code,
            "userId": env.user_id,
            "deviceName": "hearth-core integration test",
        }))
        .send()
        .await
        .map_err(|err| format!("confirm request failed: {err}"))?;

    if response.status().is_success() {
        return Ok(());
    }

    let status = response.status();
    let body = response.text().await.unwrap_or_default();
    Err(format!("confirm answered {status}: {body}"))
}

async fn pair(env: &Env) -> DeviceCredentials {
    let client = PairingClient::new(env.broker_url.clone(), "http://localhost/pair".to_string());

    let issued = client.init().await.expect("broker issues a pairing code");
    confirm_code(env, &issued.code).await.expect("web app confirms the code");

    // `await_confirmation`, not `pair`: `pair` mints its own code, which would
    // poll for one the test never confirmed.
    timeout(Duration::from_secs(30), client.await_confirmation(&issued, &mut |_| {}))
        .await
        .expect("pairing completes well inside the code's 10-minute TTL")
        .expect("pairing succeeds")
}

fn socket_url(env: &Env) -> String {
    let ws = env.broker_url.replace("https://", "wss://").replace("http://", "ws://");
    format!("{ws}/ws/device")
}

fn models() -> Vec<InstalledModel> {
    vec![InstalledModel {
        id: "qwen3-8b-q4_k_m".into(),
        name: "Qwen3 8B".into(),
        tool_support: ToolSupport::Native,
        context_length: Some(32_768),
        size_bytes: Some(5_027_783_488),
    }]
}

/// Wait for the first event matching `want`, ignoring the rest.
async fn wait_for(
    events: &mut mpsc::Receiver<LinkEvent>,
    limit: Duration,
    want: impl Fn(&LinkEvent) -> bool,
) -> Option<LinkEvent> {
    timeout(limit, async {
        while let Some(event) = events.recv().await {
            if want(&event) {
                return Some(event);
            }
        }
        None
    })
    .await
    .ok()
    .flatten()
}

#[tokio::test]
async fn pairs_and_comes_online() {
    let Some(env) = env() else { return skip("pairs_and_comes_online") };

    let credentials = pair(&env).await;
    let probe = FixedProbe::with_memory(32 * 1024 * 1024 * 1024);

    let config =
        link::LinkConfig::new(socket_url(&env), credentials, probe.probe().unwrap(), models());

    let (tx, mut rx) = mpsc::channel(32);
    let (_handle, task) = link::spawn(config, tx);

    assert!(
        wait_for(&mut rx, Duration::from_secs(10), |e| matches!(e, LinkEvent::Connected))
            .await
            .is_some(),
        "device never came online"
    );

    // The broker closes an unauthenticated socket after 10 s (HELLO_TIMEOUT,
    // 4003) and a silent one after 30 s (heartbeat). Staying up past the first
    // is what proves the token was accepted rather than merely sent.
    let dropped = wait_for(&mut rx, Duration::from_secs(15), |event| {
        matches!(event, LinkEvent::Disconnected { .. } | LinkEvent::Revoked)
    })
    .await;
    assert!(dropped.is_none(), "socket was dropped after hello: {dropped:?}");

    task.abort();
}

#[tokio::test]
async fn revocation_is_terminal() {
    let Some(env) = env() else { return skip("revocation_is_terminal") };

    let credentials = pair(&env).await;
    let device_id = credentials.device_id;
    let probe = FixedProbe::with_memory(32 * 1024 * 1024 * 1024);

    let config =
        link::LinkConfig::new(socket_url(&env), credentials, probe.probe().unwrap(), models());

    let (tx, mut rx) = mpsc::channel(32);
    let (_handle, task) = link::spawn(config, tx);

    assert!(
        wait_for(&mut rx, Duration::from_secs(10), |e| matches!(e, LinkEvent::Connected))
            .await
            .is_some(),
        "device never came online"
    );

    // What "unpair" does from the web app.
    let response = reqwest::Client::new()
        .post(format!("{}/internal/devices/{device_id}/disconnect", env.broker_url))
        .header("x-hearthscale-internal-key", &env.internal_secret)
        .send()
        .await
        .expect("disconnect request is delivered");
    assert!(response.status().is_success(), "disconnect answered {}", response.status());

    assert!(
        wait_for(&mut rx, Duration::from_secs(10), |e| matches!(e, LinkEvent::Revoked))
            .await
            .is_some(),
        "close 4401 was not recognised as revocation"
    );

    // Decision 3, and the whole point of this test: the link must stop. A
    // client that treats 4401 as transient reconnects forever against a token
    // the broker will never accept â€” the bug `useRelay` has today.
    let retried = wait_for(&mut rx, Duration::from_secs(5), |event| {
        matches!(event, LinkEvent::Retrying { .. } | LinkEvent::Connected)
    })
    .await;
    assert!(retried.is_none(), "client kept retrying after revocation: {retried:?}");
    assert!(task.await.is_ok(), "the link task should have returned, not been left running");
}


