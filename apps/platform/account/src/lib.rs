//! The account link: this daemon's half of a device link. The linked
//! identity is the machine's iroh key, and the endpoint id the row names is
//! its public half, so linking binds no listener. Linking grants nothing:
//! the token it earns lists the account's devices and unlinks this one, and
//! nothing local depends on an account.

mod routes;

use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use authority::log::AuthorityLog;
use authority::secrets::{KeychainStore, iroh_secret};
use axum::http::Method;
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use contract::account::{AccountDirectory, AccountState};
use contract::authority::AuthorityAct;
use contract::principal::PrincipalRef;
use iroh_base::SecretKey;
use models::http::{Answer, DEADLINE_WORDS, Http, request, within};
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use ports::{Log, LogLevel};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::time::Instant;
use toolkit::ids::random_hex;

pub use routes::routes;

/// The account service a daemon links to, unless `HEARTHSCALE_API` names
/// another.
const SERVICE: &str = "https://hearthscale.com";

/// The one keychain item: the device token and the origin that minted it,
/// so a token is never presented to an origin that cannot revoke it.
const ITEM: &str = "device-token";

/// The approval window at the service is ten minutes, and the poll spans
/// it.
const POLL: Duration = Duration::from_secs(2);
const POLL_TRIES: u32 = 300;

/// How long one request to the service may take, its answer read whole.
const REQUEST: Duration = Duration::from_secs(10);

/// What `encodeURIComponent` escapes: every byte but the letters, the
/// digits and `-_.!~*'()`.
const COMPONENT: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'_')
    .remove(b'.')
    .remove(b'!')
    .remove(b'~')
    .remove(b'*')
    .remove(b'\'')
    .remove(b'(')
    .remove(b')');

#[derive(Serialize, Deserialize)]
struct DeviceRecord {
    token: String,
    api: String,
}

/// One link in flight. Its identity is what a cancel and a second link
/// compare against, so a cancelled poll never outlives its link.
struct Flow {
    url: String,
}

/// A link the service started, and what proves it.
struct Started {
    link_id: String,
    nonce: String,
    verifier: String,
    key: SecretKey,
}

pub enum LinkError {
    AlreadyLinked,
    /// A token of another account service is kept: a new link would write
    /// over the only token that can remove this device from that account.
    LinkedElsewhere(String),
    /// The keychain holds no iroh secret and cannot keep one.
    NoKeychain,
    /// The service did not start the link: its own words, or the words of
    /// the request that failed.
    StartFailed(String),
    /// The keychain did not answer.
    Failed(String),
}

pub enum DirectoryError {
    /// No device token is kept, or the service no longer knows it.
    Revoked,
    Unreachable,
    /// The keychain did not answer.
    Failed(String),
}

pub enum UnlinkError {
    NotLinked,
    RevokeFailed(String),
    /// The keychain or the authority log did not answer.
    Failed(String),
}

pub struct Account {
    /// The account service's origin.
    origin: String,
    http: Http,
    secrets: Arc<KeychainStore>,
    authority: Arc<AuthorityLog>,
    log: Arc<dyn Log>,
    flow: Mutex<Option<Arc<Flow>>>,
    /// Held while a link starts, so a second start joins the first.
    starting: tokio::sync::Mutex<()>,
}

impl Account {
    pub fn new(
        secrets: Arc<KeychainStore>,
        authority: Arc<AuthorityLog>,
        log: Arc<dyn Log>,
    ) -> Result<Arc<Account>, String> {
        Ok(Arc::new(Account {
            origin: std::env::var("HEARTHSCALE_API").unwrap_or_else(|_| SERVICE.to_string()),
            http: models::http::client()?,
            secrets,
            authority,
            log,
            flow: Mutex::new(None),
            starting: tokio::sync::Mutex::new(()),
        }))
    }

    /// Local state only: the keychain record and the approval URL in
    /// flight. It never calls the service, so an unlinked machine with no
    /// network answers at once.
    pub fn state(&self) -> Result<AccountState, String> {
        let record = self.record()?;
        Ok(AccountState {
            linked: record.is_some_and(|r| r.api == self.origin),
            linking: self.flow().as_ref().map(|f| f.url.clone()),
            origin: self.origin.clone(),
        })
    }

    /// Starts a link and its poll, and answers its approval page; a link in
    /// flight is joined.
    pub async fn link(self: &Arc<Self>) -> Result<String, LinkError> {
        let _starting = self.starting.lock().await;
        let joined = self.flow().as_ref().map(|f| f.url.clone());
        if let Some(url) = joined {
            return Ok(url);
        }
        match self.record().map_err(LinkError::Failed)? {
            Some(record) if record.api == self.origin => return Err(LinkError::AlreadyLinked),
            Some(record) => return Err(LinkError::LinkedElsewhere(record.api)),
            None => {}
        }
        let secret = iroh_secret(&self.secrets).map_err(|_| LinkError::NoKeychain)?;
        let started = self.start(&secret).await.map_err(LinkError::StartFailed)?;
        let back = format!("/api/link/{}", started.link_id);
        let flow = Arc::new(Flow {
            url: format!(
                "{}/account?returnTo={}",
                self.origin,
                utf8_percent_encode(&back, COMPONENT)
            ),
        });
        *self.flow() = Some(flow.clone());
        tokio::spawn(self.clone().poll(flow.clone(), started));
        Ok(flow.url.clone())
    }

    /// Cancel: the poll stops and the link id is left to expire on the
    /// service's own clock, because an unapproved id grants nothing.
    pub fn cancel(&self) -> bool {
        if self.flow().take().is_none() {
            return false;
        }
        self.log.write(
            "account",
            LogLevel::Info,
            "the link was cancelled before it was approved",
        );
        true
    }

    pub async fn directory(&self) -> Result<AccountDirectory, DirectoryError> {
        let Some(record) = self.record().map_err(DirectoryError::Failed)? else {
            return Err(DirectoryError::Revoked);
        };
        self.read(&record).await
    }

    /// Revokes the row, then forgets the token. A device can only revoke
    /// itself, so a failure keeps the record: a discarded token would
    /// strand the row on the account with nothing left that could remove
    /// it.
    pub async fn unlink(&self) -> Result<(), UnlinkError> {
        let Some(record) = self.record().map_err(UnlinkError::Failed)? else {
            return Err(UnlinkError::NotLinked);
        };
        let url = format!("{}/api/directory/device", record.api);
        let answer = self
            .send(Method::DELETE, &url, Some(&record.token), None)
            .await
            .map_err(UnlinkError::RevokeFailed)?;
        if !answer.ok() && answer.status != 401 {
            return Err(UnlinkError::RevokeFailed(format!("HTTP {}", answer.status)));
        }
        self.secrets
            .delete(ITEM)
            .map_err(|e| UnlinkError::Failed(e.to_string()))?;
        self.authority
            .append(
                PrincipalRef::Core,
                AuthorityAct::AccountUnlinked { api: record.api },
            )
            .map_err(|e| UnlinkError::Failed(e.to_string()))?;
        Ok(())
    }

    /// Asks the service to start a link for this machine's identity, with
    /// a fresh PKCE verifier.
    async fn start(&self, secret: &str) -> Result<Started, String> {
        let key = secret_key(secret).ok_or("the machine's iroh secret is not 32 bytes of hex")?;
        let verifier = random_hex(32);
        let body = json!({
            "endpointId": key.public().to_string(),
            "kind": "platform",
            "name": gethostname::gethostname().to_string_lossy(),
            "codeChallenge": sha256_hex(&verifier),
        });
        let url = format!("{}/api/link/start", self.origin);
        let answer = self.send(Method::POST, &url, None, Some(body)).await?;
        let (status, ok) = (answer.status, answer.ok());
        let body = json_of(answer).await?;
        let text = |name: &str| {
            body.get(name)
                .and_then(Value::as_str)
                .filter(|text| !text.is_empty())
                .map(String::from)
        };
        match (ok, text("linkId"), text("nonce")) {
            (true, Some(link_id), Some(nonce)) => Ok(Started {
                link_id,
                nonce,
                verifier,
                key,
            }),
            _ => Err(body
                .get("error")
                .and_then(Value::as_str)
                .map_or_else(|| format!("HTTP {status}"), String::from)),
        }
    }

    /// Proves the link to the service every two seconds until it is
    /// approved, refused or expired, or until its flow is no longer the one
    /// in flight.
    async fn poll(self: Arc<Self>, flow: Arc<Flow>, started: Started) {
        let signed = started
            .key
            .sign(format!("hearthscale-link:{}:{}", started.link_id, started.nonce).as_bytes());
        let proof = json!({
            "linkId": started.link_id,
            "codeVerifier": started.verifier,
            "signature": STANDARD.encode(signed.to_bytes()),
        });
        let url = format!("{}/api/link/complete", self.origin);
        for _ in 0..POLL_TRIES {
            tokio::time::sleep(POLL).await;
            if !self.in_flight(&flow) {
                return;
            }
            let Ok(answer) = self
                .send(Method::POST, &url, None, Some(proof.clone()))
                .await
            else {
                continue;
            };
            // A cancel while the request was in flight ended this flow; a
            // link started after it is another flow's to end.
            if answer.status == 403 || answer.status == 410 {
                if self.end(&flow) {
                    let words = if answer.status == 403 {
                        "the link proof was refused; start again"
                    } else {
                        "the link expired before it was approved"
                    };
                    self.log.write("account", LogLevel::Warn, words);
                }
                return;
            }
            if !answer.ok() {
                continue;
            }
            let Some(token) = json_of(answer).await.ok().as_ref().and_then(linked_token) else {
                continue;
            };
            let record = DeviceRecord {
                token,
                api: self.origin.clone(),
            };
            self.keep(record, &started.key).await;
            return;
        }
        if self.end(&flow) {
            self.log.write(
                "account",
                LogLevel::Warn,
                "the approval was not given in ten minutes",
            );
        }
    }

    /// Keeps the device token an approved link earned, and logs the
    /// account it joined. An approval that lands after a cancel is kept
    /// too: the account holds this device's row, and only its token can
    /// remove it. Any flow ends with the stored token, so the state never
    /// reads as linked and linking at once.
    async fn keep(&self, record: DeviceRecord, key: &SecretKey) {
        let kept = serde_json::to_string(&record)
            .map_err(|e| e.to_string())
            .and_then(|text| self.secrets.set(ITEM, &text).map_err(|e| e.to_string()));
        *self.flow() = None;
        if let Err(e) = kept {
            self.log.write(
                "account",
                LogLevel::Error,
                &format!("the device token could not be kept in the keychain: {e}"),
            );
            return;
        }
        // The label is what the person saw, resolved from the read the new
        // token already authorizes; the origin is the most specific true
        // name left when that read fails.
        let label = match self.read(&record).await {
            Ok(listing) => listing.account.name,
            Err(_) => record.api.clone(),
        };
        let appended = self.authority.append(
            PrincipalRef::Core,
            AuthorityAct::AccountLinked {
                api: record.api.clone(),
                endpoint_id: key.public().to_string(),
                label: label.clone(),
            },
        );
        if let Err(e) = appended {
            self.log.write(
                "account",
                LogLevel::Error,
                &format!("the link was not written to the authority log: {e}"),
            );
        }
        self.log.write(
            "account",
            LogLevel::Info,
            &format!("linked to {} as {label}", record.api),
        );
    }

    async fn read(&self, record: &DeviceRecord) -> Result<AccountDirectory, DirectoryError> {
        let url = format!("{}/api/directory/devices", record.api);
        let answer = self
            .send(Method::GET, &url, Some(&record.token), None)
            .await
            .map_err(|_| DirectoryError::Unreachable)?;
        // The row was revoked from another device: the credential can never
        // be used again, so the daemon forgets it and reads as unlinked.
        if answer.status == 401 {
            self.secrets
                .delete(ITEM)
                .map_err(|e| DirectoryError::Failed(e.to_string()))?;
            return Err(DirectoryError::Revoked);
        }
        if !answer.ok() {
            return Err(DirectoryError::Unreachable);
        }
        // A portal or a proxy may answer in place of the service, with a
        // page.
        json_of(answer)
            .await
            .ok()
            .and_then(|body| serde_json::from_value(body).ok())
            .ok_or(DirectoryError::Unreachable)
    }

    /// One request to the service under the request deadline; a failure
    /// reads in the words fetch gives it.
    async fn send(
        &self,
        method: Method,
        url: &str,
        token: Option<&str>,
        body: Option<Value>,
    ) -> Result<Answer, String> {
        let deadline = Instant::now() + REQUEST;
        let mut headers = Vec::new();
        if body.is_some() {
            headers.push(("content-type", "application/json".to_string()));
        }
        if let Some(token) = token {
            headers.push(("authorization", format!("Bearer {token}")));
        }
        let sent = request(
            &self.http,
            method,
            url,
            &headers,
            body.map(|b| b.to_string()),
        );
        match within(Some(deadline), None, sent).await {
            Ok(Ok(answer)) => Ok(answer.under(Some(deadline))),
            Ok(Err(_)) => Err("fetch failed".into()),
            Err(_) => Err(DEADLINE_WORDS.into()),
        }
    }

    /// The kept device record; a value that is not one reads as none.
    fn record(&self) -> Result<Option<DeviceRecord>, String> {
        let stored = self.secrets.get(ITEM).map_err(|e| e.to_string())?;
        Ok(stored.and_then(|text| serde_json::from_str(&text).ok()))
    }

    fn flow(&self) -> MutexGuard<'_, Option<Arc<Flow>>> {
        self.flow.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Whether the flow is still the one in flight.
    fn in_flight(&self, flow: &Arc<Flow>) -> bool {
        self.flow().as_ref().is_some_and(|f| Arc::ptr_eq(f, flow))
    }

    /// Ends the flow if it is still the one in flight; whether it was.
    fn end(&self, flow: &Arc<Flow>) -> bool {
        let mut held = self.flow();
        let ours = held.as_ref().is_some_and(|f| Arc::ptr_eq(f, flow));
        if ours {
            *held = None;
        }
        ours
    }
}

/// An answer's body as JSON, or the words of what ended its read.
async fn json_of(answer: Answer) -> Result<Value, String> {
    let bytes = answer.bytes(None).await?;
    serde_json::from_slice(&bytes).map_err(|e| e.to_string())
}

/// The device token of a poll's answer that says the link is approved.
fn linked_token(body: &Value) -> Option<String> {
    if body.get("status").and_then(Value::as_str) != Some("linked") {
        return None;
    }
    body.get("deviceToken")
        .and_then(Value::as_str)
        .filter(|token| !token.is_empty())
        .map(String::from)
}

/// The iroh secret from its hex, or none when it is not 32 bytes.
fn secret_key(hex: &str) -> Option<SecretKey> {
    let bytes: Vec<u8> = (0..hex.len())
        .step_by(2)
        .map(|at| u8::from_str_radix(hex.get(at..at + 2)?, 16).ok())
        .collect::<Option<_>>()?;
    Some(SecretKey::from_bytes(&bytes.try_into().ok()?))
}

fn sha256_hex(value: &str) -> String {
    Sha256::digest(value.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}
