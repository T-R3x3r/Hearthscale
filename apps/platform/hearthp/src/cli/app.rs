//! `hearthscale app login <app>`: the surface's half of an app's sign-in
//! on a computer with no window. The app's `ctx.oauth.login`, or a remote
//! MCP server of the app that waits for a sign-in, raises a sign-in card;
//! this process waits for it and asks in the terminal, and a window that
//! answers the card first ends the question. A loopback sign-in starts on
//! a listener of this process, which opens the browser; the daemon holds
//! the verifier and redeems what comes back. A device sign-in shows its
//! code and the address to enter it at, and ends once the daemon holds
//! the grant or the code expired.

use std::path::PathBuf;
use std::process::ExitCode;

use chrono::{DateTime, Utc};
use contract::connectors::AppSignIn;
use contract::events::{AttachedHello, PlatformEvent};
use contract::principal::PrincipalRef;
use contract::session::{Ask, AskKind, CoreAskKind};
use hyper::Method;
use serde_json::{Value, json};
use tokio::sync::mpsc::UnboundedReceiver;
use tokio_util::sync::CancellationToken;

use super::Outcome;
use super::attach::with_daemon;
use super::browser::Loopback;
use super::client::Client;
use super::terminal::{answer, confirm, open_card, printable};

/// Whether a card is the app's sign-in: a loopback one, which a window or
/// this process starts, or a device one, which shows a code.
fn is_sign_in(ask: &Ask, app: &str) -> bool {
    ask.kind == AskKind::Core(CoreAskKind::AppLogin)
        && matches!(&ask.principal, PrincipalRef::App { id } if id == app)
        && (ask.facts.login.is_some() || ask.facts.user_code.is_some())
}

/// Whether an event may have opened or closed a card: an ask changed, or
/// the stream opened again after a gap.
fn asks_moved(event: &PlatformEvent) -> bool {
    matches!(event, PlatformEvent::AskChanged | PlatformEvent::Resync)
}

/// The app's sign-in card: the open one, or the next one the app raises.
async fn card_of(
    client: &Client,
    app: &str,
    events: &mut UnboundedReceiver<PlatformEvent>,
) -> Result<Ask, String> {
    if let Some(card) = open_card(client, |ask| is_sign_in(ask, app)).await {
        return Ok(card);
    }
    println!("waiting for {app} to ask for a sign-in");
    while let Some(event) = events.recv().await {
        if !asks_moved(&event) {
            continue;
        }
        if let Some(card) = open_card(client, |ask| is_sign_in(ask, app)).await {
            return Ok(card);
        }
    }
    Err("the daemon's event stream ended".into())
}

/// Returns once the card is no longer open: a window answered it, or its
/// deadline or its caller closed it.
async fn closed(client: &Client, card: &str, events: &mut UnboundedReceiver<PlatformEvent>) {
    while let Some(event) = events.recv().await {
        if asks_moved(&event) && open_card(client, |ask| ask.id == card).await.is_none() {
            return;
        }
    }
}

/// The services the app is signed in to.
async fn signed_in(client: &Client, app: &str) -> Result<Vec<AppSignIn>, String> {
    Ok(client
        .call(Method::GET, &format!("/apps/{app}/logins"), None)
        .await?)
}

/// When the app signed in at the issuer last, if it is signed in there.
fn since_at<'a>(signed: &'a [AppSignIn], issuer: &str) -> Option<&'a str> {
    signed
        .iter()
        .find(|s| s.issuer == issuer)
        .map(|s| s.since.as_str())
}

pub async fn login(data_root: PathBuf, app: String) -> Outcome {
    with_daemon(&data_root, |client, _| async move {
        let stop = CancellationToken::new();
        let hello: AttachedHello = client.call(Method::GET, "/hello", None).await?;
        let mut events = client.events(hello.seq, stop.clone()).await;
        let before = signed_in(&client, &app).await?;
        // A remote MCP server of the app that waits for a sign-in raises
        // its card as well.
        let servers = client.clone();
        let named = app.clone();
        tokio::spawn(async move {
            let _ = servers
                .call::<Value>(Method::POST, &format!("/apps/{named}/servers/login"), None)
                .await;
        });
        let card = card_of(&client, &app, &mut events).await?;
        let outcome = match card.facts.login.clone() {
            Some(login) => loopback(&client, &app, &card, &login, &mut events).await,
            None => device(&client, &app, &card, &before, &mut events).await,
        };
        stop.cancel();
        outcome
    })
    .await
}

/// Asks in the terminal until a window answers the card; on a yes, signs
/// in through this process's listener and the browser.
async fn loopback(
    client: &Client,
    app: &str,
    card: &Ask,
    login: &str,
    events: &mut UnboundedReceiver<PlatformEvent>,
) -> Outcome {
    let issuer = printable(card.facts.issuer.as_deref().unwrap_or_default());
    let allow = tokio::select! {
        () = closed(client, &card.id, events) => {
            println!();
            println!("{app}'s sign-in card closed: a window answered it, or its time ran out");
            return Ok(ExitCode::FAILURE);
        }
        allow = confirm(format!("Sign {app} in to {issuer}? [y/N] ")) => allow,
    };
    if !allow {
        answer(client, &card.id, false).await?;
        println!("{app} is not signed in");
        return Ok(ExitCode::FAILURE);
    }
    let mut loopback = Loopback::bind().await?;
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
}

/// Shows the code and the address to enter it at, and waits until the
/// daemon holds a new grant at the issuer or the code expired.
async fn device(
    client: &Client,
    app: &str,
    card: &Ask,
    before: &[AppSignIn],
    events: &mut UnboundedReceiver<PlatformEvent>,
) -> Outcome {
    let issuer = card.facts.issuer.as_deref().unwrap_or_default();
    let deadline = card
        .deadline
        .as_deref()
        .and_then(|deadline| DateTime::parse_from_rfc3339(deadline).ok())
        .ok_or("the sign-in card names no deadline")?;
    // A deadline already past leaves no time to wait.
    let left = (deadline.with_timezone(&Utc) - Utc::now())
        .to_std()
        .unwrap_or_default();
    println!(
        "open {} and enter the code {}",
        printable(card.facts.verification_uri.as_deref().unwrap_or_default()),
        printable(card.facts.user_code.as_deref().unwrap_or_default())
    );
    let expired = tokio::time::sleep(left);
    tokio::pin!(expired);
    loop {
        tokio::select! {
            () = &mut expired => {
                println!("{app} is not signed in to {}", printable(issuer));
                return Ok(ExitCode::FAILURE);
            }
            event = events.recv() => match event {
                Some(PlatformEvent::AuthorityAppended { .. } | PlatformEvent::Resync) => {
                    let now = signed_in(client, app).await?;
                    let since = since_at(&now, issuer);
                    if since.is_some() && since != since_at(before, issuer) {
                        println!("{app} is signed in to {}", printable(issuer));
                        return Ok(ExitCode::SUCCESS);
                    }
                }
                Some(_) => {}
                None => return Err("the daemon's event stream ended".into()),
            },
        }
    }
}
