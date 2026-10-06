//! How a client command reaches the running daemon: the discovery file
//! names the port, `/hello` confirms the instance and the api, the
//! keychain holds the bootstrap token, and the command registers one
//! attachment of its own with `commands: false`, holds its event stream
//! open, and detaches it when it is done.

use std::future::Future;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use authority::secrets::platform_secrets;
use contract::PLATFORM_API;
use contract::events::AttachedHello;
use contract::surface::{Hello, SurfaceAttachment};
use hyper::Method;
use models::http::{Http, client, request};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use toolkit::ids::random_hex;

use super::Outcome;
use super::client::Client;
use crate::discovery::read_discovery;

pub struct Attached {
    pub client: Client,
    pub url: String,
    id: String,
    /// Ends the held event stream.
    held: CancellationToken,
}

impl Attached {
    /// Ends the attachment.
    pub async fn detach(self) {
        self.held.cancel();
        let _ = self
            .client
            .call::<Value>(Method::DELETE, &format!("/surfaces/{}", self.id), None)
            .await;
    }
}

/// `GET /hello` before any token.
async fn hello(http: &Http, url: &str, query: &str) -> Result<Hello, String> {
    let answer = request(http, Method::GET, &format!("{url}/hello{query}"), &[], None).await?;
    if !answer.ok() {
        return Err(format!("{url}/hello answered HTTP {}", answer.status));
    }
    let bytes = answer.bytes(None).await?;
    serde_json::from_slice(&bytes).map_err(|e| e.to_string())
}

#[derive(Deserialize)]
struct Registered {
    surface: SurfaceAttachment,
    token: String,
}

/// Registers one attachment with the bootstrap token after verifying the
/// daemon's identity: `/hello` must answer the HMAC of the command's
/// nonce, so a port reused by another process gets nothing.
async fn register(http: &Http, url: &str, bootstrap: &str) -> Result<Registered, String> {
    let nonce = random_hex(16);
    let answer = hello(http, url, &format!("?nonce={nonce}")).await?;
    if answer.proof.as_deref() != Some(api::proof(bootstrap, &nonce).as_str()) {
        return Err(format!(
            "the daemon on {url} did not prove the bootstrap token"
        ));
    }
    let headers = [
        ("authorization", format!("Bearer {bootstrap}")),
        ("content-type", "application/json".to_string()),
    ];
    let body = json!({ "commands": false }).to_string();
    let registered = request(
        http,
        Method::POST,
        &format!("{url}/surfaces"),
        &headers,
        Some(body),
    )
    .await?;
    if !registered.ok() {
        return Err(format!(
            "registering an attachment answered HTTP {}",
            registered.status
        ));
    }
    let bytes = registered.bytes(None).await?;
    serde_json::from_slice(&bytes).map_err(|e| e.to_string())
}

/// Attaches to the daemon of a data root, or fails with the reason.
pub async fn attach(data_root: &Path) -> Result<Attached, String> {
    let shown = data_root.display();
    let discovery = read_discovery(data_root).ok_or_else(|| {
        format!("no daemon is running on {shown}; start one with `hearthscale serve`")
    })?;
    let url = format!("http://127.0.0.1:{}", discovery.port);
    let http = client()?;
    let answer = hello(&http, &url, "")
        .await
        .map_err(|e| format!("the daemon named in {shown} does not answer on {url}: {e}"))?;
    if answer.instance_id != discovery.instance_id {
        return Err(format!("{url} is not the daemon the discovery file names"));
    }
    if answer.api != PLATFORM_API {
        return Err(format!(
            "the daemon serves api {}; this command speaks api {PLATFORM_API}",
            answer.api
        ));
    }
    let bootstrap = platform_secrets(data_root)
        .get("bootstrap")
        .map_err(|e| e.to_string())?
        .ok_or_else(|| format!("the keychain holds no bootstrap token for {shown}"))?;
    let registered = register(&http, &url, &bootstrap).await?;
    let client = Client::new(http, &url, &registered.token);
    // An attachment with no open event stream ends a grace after it
    // registers, and a command can wait minutes on the person.
    let held = CancellationToken::new();
    let seq = client
        .call::<AttachedHello>(Method::GET, "/hello", None)
        .await?
        .seq;
    let mut events = client.events(seq, held.clone()).await;
    tokio::spawn(async move { while events.recv().await.is_some() {} });
    Ok(Attached {
        client,
        url,
        id: registered.surface.id,
        held,
    })
}

/// Runs one command against the daemon, detaches afterwards, and answers
/// what the command answered.
pub async fn with_daemon<T, F, Fut>(data_root: &Path, run: F) -> Result<T, String>
where
    F: FnOnce(Client, String) -> Fut,
    Fut: Future<Output = Result<T, String>>,
{
    let attached = attach(data_root).await?;
    let outcome = run(attached.client.clone(), attached.url.clone()).await;
    attached.detach().await;
    outcome
}

/// `hearthscale stop`: asks the daemon to drain and stop.
pub async fn stop(data_root: PathBuf) -> Outcome {
    with_daemon(&data_root, |client, _| async move {
        client
            .call::<Value>(Method::POST, "/shutdown", None)
            .await?;
        println!("the daemon is closing");
        Ok(ExitCode::SUCCESS)
    })
    .await
}
