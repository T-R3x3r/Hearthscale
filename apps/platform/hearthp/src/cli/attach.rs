//! How a client command reaches the running daemon: the discovery file
//! names the port, `/hello` confirms the instance and the api, the
//! keychain holds the bootstrap token, and the command registers one
//! attachment of its own with `commands: false`, holds its event stream
//! open, and detaches it when it is done. A command run `--on` a paired
//! computer dials that computer's platform over iroh instead, through a
//! loopback proxy, and registers its attachment there as the paired peer,
//! without the bootstrap token.

use std::future::Future;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use authority::secrets::platform_secrets;
use contract::PLATFORM_API;
use contract::events::AttachedHello;
use contract::names::BOOTSTRAP_ACCOUNT;
use contract::surface::{Hello, SurfaceAttachment};
use hyper::Method;
use models::dial::{Dial, dial};
use models::http::{Http, client, request};
use remote::{MDNS_SERVICE, PLATFORM_ALPN, driven, driver_key};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use toolkit::ids::random_hex;

use super::Outcome;
use super::client::Client;
use crate::discovery::read_discovery;

/// The daemon a client command reaches: the one running on a data root
/// of this computer, or the one of a computer it drives, by a word that
/// names it among the computers kept on that data root.
pub struct Target {
    pub data_root: PathBuf,
    pub on: Option<String>,
}

impl Target {
    pub fn local(data_root: PathBuf) -> Target {
        Target {
            data_root,
            on: None,
        }
    }
}

pub struct Attached {
    pub client: Client,
    pub url: String,
    id: String,
    /// Ends the held event stream.
    held: CancellationToken,
    /// The dial to a paired computer, which lives as long as the
    /// attachment.
    dial: Option<Dial>,
}

impl Attached {
    /// Ends the attachment.
    pub async fn detach(self) {
        self.held.cancel();
        let _ = self
            .client
            .call::<Value>(Method::DELETE, &format!("/surfaces/{}", self.id), None)
            .await;
        if let Some(dial) = self.dial {
            dial.close().await;
        }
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
    registered(http, url, Some(bootstrap)).await
}

/// `POST /surfaces` for an attachment with `commands: false`, with the
/// bootstrap token over loopback and with none over iroh.
async fn registered(http: &Http, url: &str, bootstrap: Option<&str>) -> Result<Registered, String> {
    let mut headers = vec![("content-type", "application/json".to_string())];
    if let Some(bootstrap) = bootstrap {
        headers.push(("authorization", format!("Bearer {bootstrap}")));
    }
    let body = json!({ "commands": false }).to_string();
    let registered = request(
        http,
        Method::POST,
        &format!("{url}/surfaces"),
        &headers,
        Some(body.into()),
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

/// Dials the platform of a computer by its endpoint id, with the key this
/// computer drives others with.
pub async fn dial_computer(data_root: &Path, endpoint_id: &str) -> Result<Dial, String> {
    let key = driver_key(&platform_secrets(data_root))?;
    dial(key, endpoint_id, PLATFORM_ALPN, MDNS_SERVICE)
        .await
        .map_err(|failed| match failed.close_reason {
            Some(reason) => format!("the computer {endpoint_id} did not answer: {reason}"),
            None => format!("the computer {endpoint_id} did not answer"),
        })
}

/// Attaches to the daemon a target names, or fails with the reason.
pub async fn attach(target: &Target) -> Result<Attached, String> {
    match &target.on {
        None => attach_here(&target.data_root).await,
        Some(word) => attach_to(&target.data_root, word).await,
    }
}

/// Attaches to a paired computer's daemon over iroh.
async fn attach_to(data_root: &Path, word: &str) -> Result<Attached, String> {
    let (driven, problem) = driven(data_root);
    if let Some(problem) = problem {
        return Err(problem);
    }
    let computer = driven.find(word)?;
    let dial = dial_computer(data_root, &computer.endpoint_id).await?;
    let url = dial.base_url.clone();
    let attached = async {
        let http = client()?;
        let answer = hello(&http, &url, "")
            .await
            .map_err(|e| format!("{} does not answer: {e}", computer.name))?;
        if answer.api != PLATFORM_API {
            return Err(format!(
                "{} serves api {}; this command speaks api {PLATFORM_API}",
                computer.name, answer.api
            ));
        }
        let registered = registered(&http, &url, None).await.map_err(|_| {
            format!(
                "{} does not take this computer's commands; pair with it again",
                computer.name
            )
        })?;
        held(Client::new(http, &url, &registered.token), &url, registered).await
    }
    .await;
    match attached {
        Ok(attached) => Ok(Attached {
            dial: Some(dial),
            ..attached
        }),
        Err(why) => {
            dial.close().await;
            Err(why)
        }
    }
}

/// An attachment with its event stream held open: one with no open stream
/// ends a grace after it registers, and a command can wait minutes on the
/// person.
async fn held(client: Client, url: &str, registered: Registered) -> Result<Attached, String> {
    let held = CancellationToken::new();
    let seq = client
        .call::<AttachedHello>(Method::GET, "/hello", None)
        .await?
        .seq;
    let mut events = client.events(seq, held.clone()).await;
    tokio::spawn(async move { while events.recv().await.is_some() {} });
    Ok(Attached {
        client,
        url: url.to_string(),
        id: registered.surface.id,
        held,
        dial: None,
    })
}

/// Attaches to the daemon of a data root of this computer.
async fn attach_here(data_root: &Path) -> Result<Attached, String> {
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
        .get(BOOTSTRAP_ACCOUNT)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| format!("the keychain holds no bootstrap token for {shown}"))?;
    let registered = register(&http, &url, &bootstrap).await?;
    held(Client::new(http, &url, &registered.token), &url, registered).await
}

/// Runs one command against the daemon, detaches afterwards, and answers
/// what the command answered.
pub async fn with_daemon<T, F, Fut>(target: &Target, run: F) -> Result<T, String>
where
    F: FnOnce(Client, String) -> Fut,
    Fut: Future<Output = Result<T, String>>,
{
    let attached = attach(target).await?;
    let outcome = run(attached.client.clone(), attached.url.clone()).await;
    attached.detach().await;
    outcome
}

/// `hearthscale stop`: asks the daemon to drain and stop.
pub async fn stop(target: Target) -> Outcome {
    with_daemon(&target, |client, _| async move {
        client
            .call::<Value>(Method::POST, "/shutdown", None)
            .await?;
        println!("the daemon is closing");
        Ok(ExitCode::SUCCESS)
    })
    .await
}
