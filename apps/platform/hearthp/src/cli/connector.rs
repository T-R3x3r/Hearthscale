//! `hearthscale connector login <id>`: the surface's half of a connector
//! sign-in on a computer with no window. This process owns the loopback
//! listener, answers the sign-in card in the terminal unless a window
//! answers it first, and opens the browser; the daemon owns discovery, the
//! verifier and the redemption. A server that offers the device grant
//! prints the code to type instead, and the daemon finishes on its own.

use std::process::ExitCode;

use contract::connectors::ConnectorLogin;
use contract::events::{AttachedHello, PlatformEvent};
use contract::session::{AskKind, CoreAskKind};
use hyper::Method;
use serde_json::{Value, json};
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;

use super::Outcome;
use super::attach::{Target, with_daemon};
use super::browser::Loopback;
use super::client::Client;
use super::terminal::{answer, confirm, open_card};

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
        let question = format!("Sign in to {id} at {issuer}?");
        let allow = tokio::select! {
            () = cancel.cancelled() => {
                println!();
                return;
            }
            allow = confirm(&question) => allow,
        };
        let _ = answer(&client, &card.id, allow.then_some("yes")).await;
        return;
    }
}

pub async fn login(target: Target, id: String) -> Outcome {
    with_daemon(&target, |client| async move {
        let mut loopback = Loopback::bind().await?;
        sign_in(&client, &id, &mut loopback).await
    })
    .await
}

async fn sign_in(client: &Client, id: &str, loopback: &mut Loopback) -> Outcome {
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
            Some(&json!({ "redirectUri": loopback.redirect_uri() })),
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
            let callback = loopback.sign_in(&authorization_url).await?;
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
