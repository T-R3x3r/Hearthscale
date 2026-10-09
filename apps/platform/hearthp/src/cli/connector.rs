//! `hearthscale connector login <id>`: the surface's half of a connector
//! sign-in on a computer with no window. This process owns the loopback
//! listener, answers the sign-in card in the terminal unless a window
//! answers it first, and opens the browser; the daemon owns discovery, the
//! verifier and the redemption. A server that offers the device grant
//! prints the code to type instead, and the daemon finishes on its own.

use std::collections::HashMap;
use std::path::PathBuf;
use std::process::{ExitCode, Stdio};
use std::time::Duration;

use axum::Router;
use axum::extract::Query;
use axum::routing::get;
use contract::connectors::ConnectorLogin;
use contract::events::{AttachedHello, PlatformEvent};
use contract::session::{AskKind, CoreAskKind};
use hyper::Method;
use serde_json::{Map, Value, json};
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;

use super::Outcome;
use super::attach::with_daemon;
use super::client::Client;
use super::terminal::{answer, confirm, open_card};

/// How long the browser may take to come back.
const CALLBACK_WAIT: Duration = Duration::from_secs(10 * 60);

/// Whether an address is a web page's, `https:` or `http:`: the system
/// hands an address of any other scheme to whatever program claims it.
fn is_web_address(url: &str) -> bool {
    url.split_once("://").is_some_and(|(scheme, _)| {
        scheme.eq_ignore_ascii_case("https") || scheme.eq_ignore_ascii_case("http")
    })
}

/// Hands a web address to the desktop's browser, with no shell that could
/// read a character of the address as its own. The address is also
/// printed, so a shell with no desktop can be followed by hand.
fn open_in_browser(url: &str) {
    let (program, args): (&str, Vec<&str>) = if cfg!(windows) {
        ("rundll32", vec!["url.dll,FileProtocolHandler", url])
    } else if cfg!(target_os = "macos") {
        ("open", vec![url])
    } else {
        ("xdg-open", vec![url])
    };
    let _ = std::process::Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn();
}

/// Answers the connector's loopback sign-in card in the terminal, from
/// the events of a stream already live, until the cancel: once a window
/// answered the card or the sign-in ended.
async fn answer_in_terminal(
    client: Client,
    id: String,
    mut events: mpsc::UnboundedReceiver<PlatformEvent>,
    cancel: CancellationToken,
) {
    loop {
        let event = tokio::select! {
            () = cancel.cancelled() => return,
            event = events.recv() => event,
        };
        match event {
            Some(PlatformEvent::AskChanged) => {}
            Some(_) => continue,
            None => return,
        }
        let card = open_card(&client, |ask| {
            ask.kind == AskKind::Core(CoreAskKind::ConnectorLogin)
                && ask.facts.connector.as_deref() == Some(id.as_str())
                && ask.facts.user_code.is_none()
        })
        .await;
        let Some(card) = card else {
            continue;
        };
        let issuer = card.facts.issuer.clone().unwrap_or_default();
        let allow = tokio::select! {
            () = cancel.cancelled() => {
                println!();
                return;
            }
            allow = confirm(format!("Sign in to {id} at {issuer}? [y/N] ")) => allow,
        };
        let _ = answer(&client, &card.id, allow).await;
        return;
    }
}

pub async fn login(data_root: PathBuf, id: String) -> Outcome {
    with_daemon(&data_root, |client, _| async move {
        let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0))
            .await
            .map_err(|e| e.to_string())?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        let (tx, mut rx) = mpsc::channel::<HashMap<String, String>>(1);
        let router = Router::new().route(
            "/callback",
            get(move |Query(params): Query<HashMap<String, String>>| {
                let tx = tx.clone();
                async move {
                    let _ = tx.send(params).await;
                    "You can return to Hearthscale."
                }
            }),
        );
        let served = CancellationToken::new();
        let shutdown = served.clone();
        tokio::spawn(async move {
            let _ = axum::serve(listener, router)
                .with_graceful_shutdown(async move { shutdown.cancelled().await })
                .await;
        });
        let outcome = sign_in(&client, &id, port, &mut rx).await;
        served.cancel();
        outcome
    })
    .await
}

async fn sign_in(
    client: &Client,
    id: &str,
    port: u16,
    callbacks: &mut mpsc::Receiver<HashMap<String, String>>,
) -> Outcome {
    let card = CancellationToken::new();
    let hello: AttachedHello = client.call(Method::GET, "/hello", None).await?;
    let events = client.events(hello.seq, card.clone()).await;
    let answering = tokio::spawn(answer_in_terminal(
        client.clone(),
        id.to_string(),
        events,
        card.clone(),
    ));
    let started = client
        .call::<ConnectorLogin>(
            Method::POST,
            &format!("/connectors/{id}/login"),
            Some(&json!({ "redirectUri": format!("http://127.0.0.1:{port}/callback") })),
        )
        .await;
    card.cancel();
    let _ = answering.await;
    match started? {
        ConnectorLogin::Device {
            user_code,
            verification_uri,
        } => {
            println!("open {verification_uri} and enter the code {user_code}");
            println!("the daemon finishes the sign-in when the server confirms the code");
            Ok(ExitCode::SUCCESS)
        }
        ConnectorLogin::Loopback {
            login_id,
            authorization_url,
        } => {
            if !is_web_address(&authorization_url) {
                return Err(format!(
                    "refused: the sign-in address {authorization_url} is not a web address"
                ));
            }
            println!("sign in at {authorization_url}");
            open_in_browser(&authorization_url);
            let params = tokio::time::timeout(CALLBACK_WAIT, callbacks.recv())
                .await
                .ok()
                .flatten()
                .ok_or("the browser never came back")?;
            let callback: Map<String, Value> = ["code", "state", "iss", "error"]
                .iter()
                .filter_map(|name| {
                    params
                        .get(*name)
                        .map(|value| (name.to_string(), Value::String(value.clone())))
                })
                .collect();
            client
                .call::<Value>(
                    Method::POST,
                    &format!("/connectors/login/{login_id}/callback"),
                    Some(&Value::Object(callback)),
                )
                .await?;
            println!("{id} is signed in");
            Ok(ExitCode::SUCCESS)
        }
    }
}
