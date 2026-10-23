//! `hearthscale app login <app>`: the surface's half of an app's sign-in
//! on a computer with no window. The app's `ctx.oauth.login`, or a remote
//! MCP server of the app that waits for a sign-in, raises a sign-in card;
//! this process waits for it, answers it in the terminal
//! unless a window answers it first, starts the sign-in on a loopback
//! listener of its own and opens the browser; the daemon holds the
//! verifier and redeems what comes back.

use std::path::PathBuf;
use std::process::ExitCode;

use contract::events::{AttachedHello, PlatformEvent};
use contract::principal::PrincipalRef;
use contract::session::{Ask, AskKind, CoreAskKind};
use hyper::Method;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;

use super::Outcome;
use super::attach::with_daemon;
use super::browser::Loopback;
use super::client::Client;
use super::terminal::{answer, confirm, open_card};

/// Whether a card is the app's sign-in that a window starts.
fn is_sign_in(ask: &Ask, app: &str) -> bool {
    ask.kind == AskKind::Core(CoreAskKind::AppLogin)
        && matches!(&ask.principal, PrincipalRef::App { id } if id == app)
        && ask.facts.login.is_some()
}

/// The app's sign-in card: the open one, or the next one the app raises.
async fn card_of(client: &Client, app: &str) -> Result<Ask, String> {
    let stop = CancellationToken::new();
    let hello: AttachedHello = client.call(Method::GET, "/hello", None).await?;
    let mut events = client.events(hello.seq, stop.clone()).await;
    if let Some(card) = open_card(client, |ask| is_sign_in(ask, app)).await {
        stop.cancel();
        return Ok(card);
    }
    println!("waiting for {app} to ask for a sign-in");
    while let Some(event) = events.recv().await {
        if !matches!(event, PlatformEvent::AskChanged) {
            continue;
        }
        if let Some(card) = open_card(client, |ask| is_sign_in(ask, app)).await {
            stop.cancel();
            return Ok(card);
        }
    }
    Err("the daemon's event stream ended".into())
}

pub async fn login(data_root: PathBuf, app: String) -> Outcome {
    with_daemon(&data_root, |client, _| async move {
        let mut loopback = Loopback::bind().await?;
        // A remote MCP server of the app that waits for a sign-in raises
        // its card as well.
        let servers = client.clone();
        let named = app.clone();
        tokio::spawn(async move {
            let _ = servers
                .call::<Value>(Method::POST, &format!("/apps/{named}/servers/login"), None)
                .await;
        });
        let card = card_of(&client, &app).await?;
        let login = card.facts.login.clone().unwrap_or_default();
        let issuer = card.facts.issuer.clone().unwrap_or_default();
        if !confirm(format!("Sign {app} in to {issuer}? [y/N] ")).await {
            answer(&client, &card.id, false).await?;
            println!("{app} is not signed in");
            return Ok(ExitCode::FAILURE);
        }
        let started: Value = client
            .call(
                Method::POST,
                &format!("/apps/login/{login}/start"),
                Some(&json!({ "redirectUri": loopback.redirect_uri() })),
            )
            .await?;
        let address = started
            .get("authorizationUrl")
            .and_then(Value::as_str)
            .ok_or("the daemon named no address to sign in at")?;
        let callback = loopback.sign_in(address).await?;
        client
            .call::<Value>(
                Method::POST,
                &format!("/apps/login/{login}/callback"),
                Some(&Value::Object(callback)),
            )
            .await?;
        println!("{app} is signed in to {issuer}");
        Ok(ExitCode::SUCCESS)
    })
    .await
}
