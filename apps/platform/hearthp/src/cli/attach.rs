//! How a client command reaches the running daemon: the discovery file
//! names the port, `/hello` confirms the instance and the api, the
//! keychain holds the bootstrap token, and the command registers one
//! attachment of its own with `commands: false`, holds its event stream
//! open, and detaches it when it is done. A command run `--on` a paired
//! computer dials that computer's platform over iroh instead, with this
//! computer's key, sends its requests straight over that connection, and
//! registers its attachment there as the paired peer, without the
//! bootstrap token.

use std::future::Future;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use authority::secrets::platform_secrets;
use contract::PLATFORM_API;
use contract::events::AttachedHello;
use contract::names::BOOTSTRAP_ACCOUNT;
use contract::surface::{Hello, SurfaceAttachment};
use hyper::Method;
use net::dial::{Reached, reach};
use net::http::{Http, client, client_over, request};
use remote::{MDNS_SERVICE, PLATFORM_ALPN, driven, key};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;
use toolkit::ids::random_hex;

use super::Outcome;
use super::client::Client;
use super::terminal::printable;
use crate::discovery::read_discovery;

/// The URL of the requests to a paired computer. They travel over its iroh
/// connection whatever host the URL names, and the platform's router takes
/// a loopback host only.
pub const PAIRED_URL: &str = "http://localhost";

/// The switch on Settings > Permissions that lets paired computers control
/// a computer.
pub const SWITCH: &str = "Let paired computers control this computer";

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
    /// The connection to a paired computer, which lives as long as the
    /// attachment.
    reached: Option<Reached>,
}

impl Attached {
    /// Ends the attachment.
    pub async fn detach(self) {
        self.held.cancel();
        let _ = self
            .client
            .call::<Value>(Method::DELETE, &format!("/surfaces/{}", self.id), None)
            .await;
        if let Some(reached) = self.reached {
            reached.close().await;
        }
    }
}

/// Why `GET /hello` or `POST /surfaces` gave no answer to go on with: the
/// route and the status of a refusal, or the words of a request that got
/// no answer.
enum Unanswered {
    Status(&'static str, u16),
    Words(String),
}

impl Unanswered {
    fn words(self, url: &str) -> String {
        match self {
            Unanswered::Status(route, status) => format!("{url}{route} answered HTTP {status}"),
            Unanswered::Words(words) => words,
        }
    }
}

/// `GET /hello` before any token.
async fn hello(http: &Http, url: &str, query: &str) -> Result<Hello, Unanswered> {
    let answer = request(http, Method::GET, &format!("{url}/hello{query}"), &[], None)
        .await
        .map_err(Unanswered::Words)?;
    if !answer.ok() {
        return Err(Unanswered::Status("/hello", answer.status));
    }
    let bytes = answer.bytes(None).await.map_err(Unanswered::Words)?;
    serde_json::from_slice(&bytes).map_err(|e| Unanswered::Words(e.to_string()))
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
    let answer = hello(http, url, &format!("?nonce={nonce}"))
        .await
        .map_err(|e| e.words(url))?;
    if answer.proof.as_deref() != Some(api::proof(bootstrap, &nonce).as_str()) {
        return Err(format!(
            "the daemon on {url} did not prove the bootstrap token"
        ));
    }
    registered(http, url, Some(bootstrap))
        .await
        .map_err(|e| e.words(url))
}

/// `POST /surfaces` for an attachment with `commands: false`, with the
/// bootstrap token over loopback and with none over iroh.
async fn registered(
    http: &Http,
    url: &str,
    bootstrap: Option<&str>,
) -> Result<Registered, Unanswered> {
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
    .await
    .map_err(Unanswered::Words)?;
    if !registered.ok() {
        return Err(Unanswered::Status("/surfaces", registered.status));
    }
    let bytes = registered.bytes(None).await.map_err(Unanswered::Words)?;
    serde_json::from_slice(&bytes).map_err(|e| Unanswered::Words(e.to_string()))
}

/// Reaches the platform of a computer by its endpoint id, with this
/// computer's key; `name` is how the words of a failure call it.
pub async fn reach_computer(
    data_root: &Path,
    endpoint_id: &str,
    name: &str,
) -> Result<Reached, String> {
    let key = key(&platform_secrets(data_root))?;
    reach(key, endpoint_id, PLATFORM_ALPN, MDNS_SERVICE)
        .await
        .map_err(|failed| {
            let reason = failed
                .close_reason
                .map(|reason| format!(" ({reason})"))
                .unwrap_or_default();
            format!(
                "{name} did not answer{reason}: remote control is off there, or Hearthscale does not run there. On {name}, turn on \"{SWITCH}\" in Settings > Permissions"
            )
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
    let name = printable(&computer.name);
    let reached = reach_computer(data_root, &computer.endpoint_id, &name).await?;
    let pair_again = format!(
        "{name} does not take this computer's commands: it unpaired this computer. Pair with it again: hearthscale pair {}",
        computer.endpoint_id
    );
    // A computer that unpaired this one refuses it as unauthorized, and is
    // forgotten here.
    let unanswered = |e: Unanswered| match e {
        Unanswered::Status(_, 401) => match driven.forget(&computer.endpoint_id) {
            Ok(_) => pair_again.clone(),
            Err(words) => words,
        },
        e => format!("{name} does not answer: {}", e.words(PAIRED_URL)),
    };
    let attached = async {
        let http = client_over(reached.connection())?;
        let answer = hello(&http, PAIRED_URL, "").await.map_err(unanswered)?;
        if answer.api != PLATFORM_API {
            return Err(format!(
                "{name} serves api {}; this command speaks api {PLATFORM_API}",
                answer.api
            ));
        }
        let registered = registered(&http, PAIRED_URL, None)
            .await
            .map_err(unanswered)?;
        held(
            Client::new(http, PAIRED_URL, &registered.token),
            PAIRED_URL,
            registered,
        )
        .await
    }
    .await;
    match attached {
        Ok(attached) => Ok(Attached {
            reached: Some(reached),
            ..attached
        }),
        Err(why) => {
            reached.close().await;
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
        reached: None,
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
    let answer = hello(&http, &url, "").await.map_err(|e| {
        format!(
            "the daemon named in {shown} does not answer on {url}: {}",
            e.words(&url)
        )
    })?;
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
    F: FnOnce(Client) -> Fut,
    Fut: Future<Output = Result<T, String>>,
{
    let attached = attach(target).await?;
    let outcome = run(attached.client.clone()).await;
    attached.detach().await;
    outcome
}

/// `hearthscale stop`: asks the daemon to drain and stop.
pub async fn stop(target: Target) -> Outcome {
    with_daemon(&target, |client| async move {
        client
            .call::<Value>(Method::POST, "/shutdown", None)
            .await?;
        println!("the daemon is closing");
        Ok(ExitCode::SUCCESS)
    })
    .await
}
