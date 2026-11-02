//! The account link: this daemon's half of a device link. The linked
//! identity is the machine's iroh key, and the endpoint id the row names is
//! its public half, so linking binds no listener. This computer's own
//! Server is the holder of the key in its data folder's `device.key`,
//! whatever program answers on its loopback port.

mod routes;

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

use authority::log::AuthorityLog;
use authority::secrets::{KeychainStore, iroh_secret};
use axum::http::Method;
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use contract::account::{AccountDirectory, AccountState, DeviceKind};
use contract::authority::AuthorityAct;
use contract::events::PlatformEvent;
use contract::models::RemoteServer;
use contract::principal::PrincipalRef;
use iroh_base::{PublicKey, SecretKey, Signature};
use models::{Models, ServerAccount};
use net::dial::endpoint_id_from;
use net::http::{Answer, DEADLINE_WORDS, Http, request, within};
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use ports::{Log, LogLevel};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::time::Instant;
use toolkit::files::atomic_write;
use toolkit::ids::{hex, random_hex};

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

/// The interval of the background directory read.
const HEARTBEAT: Duration = Duration::from_secs(300);

/// The interval of the companion sync.
const COMPANION: Duration = Duration::from_secs(3);

/// The wait before a failed companion step is taken again; it doubles up
/// to `RETRY_MOST`.
const RETRY: Duration = Duration::from_secs(30);
const RETRY_MOST: Duration = Duration::from_secs(3600);

const COMPANION_FILE: &str = "companion.json";

const SERVER_KEY: &str = "device.key";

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
    url: Option<String>,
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

impl LinkError {
    pub fn words(&self) -> String {
        match self {
            LinkError::AlreadyLinked => "this computer is already linked".into(),
            LinkError::LinkedElsewhere(api) => {
                format!("this computer is linked to the account service at {api}; unlink it first")
            }
            LinkError::NoKeychain => {
                "this computer has no keychain to keep the account token in".into()
            }
            LinkError::StartFailed(detail) => {
                format!("the account service did not answer: {detail}")
            }
            LinkError::Failed(e) => e.clone(),
        }
    }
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

#[derive(Clone, Copy, PartialEq, Eq)]
enum Step {
    Rest,
    /// Nothing to do, and the kept reading stays.
    Hold,
    LinkServer,
    LinkPlatform,
    UnlinkServer,
    UnlinkPlatform,
    /// The Server keeps its link until the new one completes.
    Repartner,
    /// A linked Server takes no second link that names its own partner, so
    /// it unlinks first.
    Relink,
    /// The Server moved to another account in the browser; the platform
    /// unlinks to follow it.
    Follow,
    EndCompanion,
}

impl Step {
    /// A directory read since the last round confirms the step first.
    fn on_directory(self) -> bool {
        matches!(self, Step::Repartner | Step::Relink | Step::Follow)
    }
}

#[derive(Clone, Copy)]
struct Listed {
    partnered: bool,
    on_account: bool,
}

struct Reading {
    platform: bool,
    server: bool,
    server_key: String,
    /// The fingerprint of the platform's device token.
    link: Option<String>,
    approved_here: bool,
    approved_in_browser: bool,
    /// A link of the Server waits for this platform's approval.
    companion: bool,
    listed: Option<Listed>,
    partners: bool,
}

impl Reading {
    fn seen(&self) -> Seen {
        Seen {
            platform: self.platform,
            server: self.server,
            partners: self.partners,
            server_key: self.server_key.clone(),
            link: self.link.clone(),
        }
    }

    fn after(&self, step: Step) -> Seen {
        let mut seen = self.seen();
        match step {
            Step::Relink => seen.server = false,
            Step::Follow => {
                seen.platform = false;
                seen.link = None;
            }
            _ => return seen,
        }
        seen.partners = false;
        seen
    }
}

/// A reading as `companion.json` keeps it.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Seen {
    platform: bool,
    server: bool,
    partners: bool,
    server_key: String,
    link: Option<String>,
}

/// A kept reading of another Server key is ignored: a Server set up again
/// is a new Server.
fn decide(last: Option<&Seen>, now: &Reading) -> Step {
    let last = last.filter(|l| l.server_key == now.server_key);
    let was = |of: fn(&Seen) -> bool| last.is_some_and(of);
    let relinked = now.platform && last.is_some_and(|l| l.partners && l.link != now.link);
    let apart = now.listed.is_some_and(|l| l.on_account && !l.partnered);
    let repartner = if now.approved_here {
        Step::Relink
    } else {
        Step::Repartner
    };
    match (now.platform, now.server) {
        (true, false) if relinked => Step::LinkServer,
        (true, false) if was(|l| l.partners) => Step::UnlinkPlatform,
        (true, false) if was(|l| l.server) => Step::Hold,
        (true, false) => Step::LinkServer,
        (false, true) if now.approved_here || was(|l| l.partners) => Step::UnlinkServer,
        (false, true) if was(|l| l.platform) => Step::Hold,
        (false, true) if now.approved_in_browser => Step::LinkPlatform,
        (true, true) if (relinked && !now.partners) || apart => repartner,
        (true, true) if was(|l| l.partners) && !now.partners && now.approved_in_browser => {
            Step::Follow
        }
        (false, false) if now.companion => Step::EndCompanion,
        _ => Step::Rest,
    }
}

fn proved(key: &PublicKey, challenge: &str, proof: Option<&str>) -> bool {
    let Some(bytes) = proof.and_then(|proof| STANDARD.decode(proof).ok()) else {
        return false;
    };
    let Ok(signature) = Signature::try_from(bytes.as_slice()) else {
        return false;
    };
    key.verify(
        format!("hearthscale-local:{challenge}").as_bytes(),
        &signature,
    )
    .is_ok()
}

fn server_key_in(file: &Path) -> Option<PublicKey> {
    let bytes: [u8; 32] = std::fs::read(file).ok()?.try_into().ok()?;
    Some(SecretKey::from_bytes(&bytes).public())
}

fn own_partner(listing: &AccountDirectory) -> Option<String> {
    listing
        .devices
        .iter()
        .find(|d| d.is_self)
        .and_then(|d| d.partner.as_deref())
        .and_then(|id| endpoint_id_from(id).ok())
}

fn listed_of(listing: &AccountDirectory, server_id: &str) -> Listed {
    Listed {
        partnered: own_partner(listing).as_deref() == Some(server_id),
        on_account: listing
            .devices
            .iter()
            .any(|d| endpoint_id_from(&d.endpoint_id).ok().as_deref() == Some(server_id)),
    }
}

pub type Emit = Arc<dyn Fn(PlatformEvent) + Send + Sync>;

pub struct Account {
    /// The account service's origin.
    origin: String,
    http: Http,
    secrets: Arc<KeychainStore>,
    authority: Arc<AuthorityLog>,
    models: Arc<Models>,
    log: Arc<dyn Log>,
    emit: Emit,
    flow: Mutex<Option<Arc<Flow>>>,
    /// Held while a link starts, so a second start joins the first.
    starting: tokio::sync::Mutex<()>,
    kept: Mutex<Option<AccountDirectory>>,
    reads: AtomicU64,
    /// Servers the last counted read missed; a second miss in a row removes
    /// them.
    absent: Mutex<HashSet<String>>,
    /// Held so a read that ends after the link ended keeps nothing.
    keeping: tokio::sync::Mutex<()>,
    server_key_file: PathBuf,
    /// Read again often: a Server set up again has a new key.
    server_key: Mutex<Option<PublicKey>>,
}

impl Account {
    /// `installed` is the data root of the installed layout, the only one
    /// that runs the companion sync.
    pub fn start(
        secrets: Arc<KeychainStore>,
        authority: Arc<AuthorityLog>,
        models: Arc<Models>,
        log: Arc<dyn Log>,
        emit: Emit,
        server_root: &Path,
        installed: Option<PathBuf>,
    ) -> Result<Arc<Account>, String> {
        let server_key_file = server_root.join(SERVER_KEY);
        let account = Arc::new(Account {
            origin: std::env::var("HEARTHSCALE_API").unwrap_or_else(|_| SERVICE.to_string()),
            http: net::http::client()?,
            secrets,
            authority,
            models,
            log,
            emit,
            flow: Mutex::new(None),
            starting: tokio::sync::Mutex::new(()),
            kept: Mutex::new(None),
            reads: AtomicU64::new(0),
            absent: Mutex::new(HashSet::new()),
            keeping: tokio::sync::Mutex::new(()),
            server_key: Mutex::new(server_key_in(&server_key_file)),
            server_key_file,
        });
        tokio::spawn(account.clone().beat());
        if let Some(data_root) = installed {
            tokio::spawn(account.clone().companion(data_root));
        }
        Ok(account)
    }

    /// Local state only: the keychain record and the approval URL in
    /// flight. It never calls the service, so an unlinked machine with no
    /// network answers at once.
    pub fn state(&self) -> Result<AccountState, String> {
        Ok(AccountState {
            linked: self.linked()?,
            linking: self.flow().as_ref().and_then(|f| f.url.clone()),
            origin: self.origin.clone(),
        })
    }

    /// Joins a link in flight with an approval page; one this computer's
    /// own Server was to approve gives way.
    pub async fn link(self: &Arc<Self>) -> Result<String, LinkError> {
        let _starting = self.starting.lock().await;
        let joined = self.flow().as_ref().map(|f| f.url.clone());
        match joined {
            Some(Some(url)) => return Ok(url),
            Some(None) => *self.flow() = None,
            None => {}
        }
        let started = self.begin(None).await?;
        let back = format!("/api/link/{}", started.link_id);
        let url = format!(
            "{}/account?returnTo={}",
            self.origin,
            utf8_percent_encode(&back, COMPONENT)
        );
        self.fly(
            Arc::new(Flow {
                url: Some(url.clone()),
            }),
            started,
        );
        Ok(url)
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
        self.changed();
        true
    }

    pub async fn directory(&self) -> Result<AccountDirectory, DirectoryError> {
        let Some(record) = self.record().map_err(DirectoryError::Failed)? else {
            return Err(DirectoryError::Revoked);
        };
        self.refresh(&record, false).await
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
        self.forget().await;
        self.authority
            .append(
                PrincipalRef::Core,
                AuthorityAct::AccountUnlinked { api: record.api },
            )
            .map_err(|e| UnlinkError::Failed(e.to_string()))?;
        Ok(())
    }

    fn linked(&self) -> Result<bool, String> {
        Ok(self.record()?.is_some_and(|r| r.api == self.origin))
    }

    async fn begin(&self, partner: Option<&str>) -> Result<Started, LinkError> {
        match self.record().map_err(LinkError::Failed)? {
            Some(record) if record.api == self.origin => return Err(LinkError::AlreadyLinked),
            Some(record) => return Err(LinkError::LinkedElsewhere(record.api)),
            None => {}
        }
        self.start_link(self.key().map_err(|_| LinkError::NoKeychain)?, partner)
            .await
            .map_err(LinkError::StartFailed)
    }

    fn key(&self) -> Result<SecretKey, String> {
        iroh_secret(&self.secrets).map(|secret| SecretKey::from_bytes(&secret))
    }

    fn fly(self: &Arc<Self>, flow: Arc<Flow>, started: Started) {
        *self.flow() = Some(flow.clone());
        tokio::spawn(self.clone().poll(flow, started));
        self.changed();
    }

    /// Asks the service to start a link for this machine's identity, with
    /// a fresh PKCE verifier.
    async fn start_link(&self, key: SecretKey, partner: Option<&str>) -> Result<Started, String> {
        let verifier = random_hex(32);
        let mut body = json!({
            "endpointId": key.public().to_string(),
            "kind": "platform",
            "name": gethostname::gethostname().to_string_lossy(),
            "codeChallenge": sha256_hex(&verifier),
        });
        if let Some(partner) = partner {
            body["partner"] = json!(partner);
        }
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
        self.changed();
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
        let label = match self.refresh(&record, false).await {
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

    /// An answer to a token that is no longer the kept one changes nothing:
    /// its link ended during the read.
    async fn refresh(
        &self,
        record: &DeviceRecord,
        background: bool,
    ) -> Result<AccountDirectory, DirectoryError> {
        let read = self.read(record).await;
        let _keeping = self.keeping.lock().await;
        match self.record().map_err(DirectoryError::Failed)? {
            Some(current) if current.token == record.token => {}
            Some(_) => return Err(DirectoryError::Unreachable),
            None => return Err(DirectoryError::Revoked),
        }
        match &read {
            Ok(listing) => self.keep_directory(listing.clone(), background).await,
            Err(DirectoryError::Revoked) => {
                self.secrets
                    .delete(ITEM)
                    .map_err(|e| DirectoryError::Failed(e.to_string()))?;
                self.drop_directory().await;
            }
            Err(_) => {}
        }
        read
    }

    /// Only a background read or the first read counts toward removing a
    /// missed Server.
    async fn keep_directory(&self, listing: AccountDirectory, background: bool) {
        let servers = self.servers_of(&listing);
        let moved = {
            let mut kept = self.kept();
            let moved = kept.as_ref() != Some(&listing);
            *kept = Some(listing);
            moved
        };
        let first = self.reads.fetch_add(1, Ordering::Relaxed) == 0;
        let missing: HashSet<String> = self
            .models
            .account_endpoints()
            .into_iter()
            .filter(|id| !servers.iter().any(|s| s.endpoint_id == *id))
            .collect();
        let gone: Vec<String> = {
            let mut absent = self.absent();
            if background || first {
                let gone = missing.intersection(&absent).cloned().collect();
                *absent = missing;
                gone
            } else {
                absent.retain(|id| missing.contains(id));
                Vec::new()
            }
        };
        if let Err(e) = self.models.account_servers(&servers, &gone).await {
            self.log.write(
                "account",
                LogLevel::Error,
                &format!("the Servers of the account were not kept as providers: {e}"),
            );
        }
        if moved {
            self.changed();
        }
    }

    async fn forget(&self) {
        let _keeping = self.keeping.lock().await;
        self.drop_directory().await;
    }

    async fn drop_directory(&self) {
        *self.kept() = None;
        self.absent().clear();
        let every = self.models.account_endpoints();
        if let Err(e) = self.models.account_servers(&[], &every).await {
            self.log.write(
                "account",
                LogLevel::Error,
                &format!("the Servers of the account were not removed: {e}"),
            );
        }
        self.changed();
    }

    fn servers_of(&self, listing: &AccountDirectory) -> Vec<RemoteServer> {
        let local = self.server_id();
        let partner = own_partner(listing);
        listing
            .devices
            .iter()
            .filter(|d| d.kind == DeviceKind::Inference)
            .filter_map(|d| {
                let id = endpoint_id_from(&d.endpoint_id).ok()?;
                (Some(&id) != local.as_ref() && Some(&id) != partner.as_ref()).then(|| {
                    RemoteServer {
                        endpoint_id: id,
                        name: d.name.clone(),
                    }
                })
            })
            .collect()
    }

    async fn read(&self, record: &DeviceRecord) -> Result<AccountDirectory, DirectoryError> {
        let url = format!("{}/api/directory/devices", record.api);
        let answer = self
            .send(Method::GET, &url, Some(&record.token), None)
            .await
            .map_err(|_| DirectoryError::Unreachable)?;
        if answer.status == 401 {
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

    async fn beat(self: Arc<Self>) {
        let mut first = true;
        loop {
            self.read_server_key();
            match self.record() {
                Ok(Some(record)) => {
                    let _ = self.refresh(&record, true).await;
                }
                Ok(None) if first || self.kept().is_some() => self.forget().await,
                Ok(None) => {}
                Err(e) => self.log.write(
                    "account",
                    LogLevel::Error,
                    &format!("the device token did not read: {e}"),
                ),
            }
            first = false;
            tokio::time::sleep(HEARTBEAT).await;
        }
    }

    /// Keeps this computer's own Server on the platform's account as its
    /// partner. An answer not signed by the Server's key file is ignored.
    async fn companion(self: Arc<Self>, data_root: PathBuf) {
        let file = data_root.join(COMPANION_FILE);
        let mut last = self.observed(&file);
        let mut tried: Option<(Seen, Step, Instant, Duration)> = None;
        let mut view: Option<(String, bool, Option<String>)> = None;
        let mut view_failed: Option<Instant> = None;
        let mut reads = 0;
        loop {
            tokio::time::sleep(COMPANION).await;
            let Some(server_key) = self.read_server_key() else {
                continue;
            };
            let challenge = random_hex(32);
            let Ok(server) = self.models.server_account(&challenge).await else {
                continue;
            };
            if !proved(&server_key, &challenge, server.proof.as_deref())
                || server.api != self.origin
                || server.linking.is_some()
                || self.flow().is_some()
            {
                continue;
            }
            let Ok(record) = self.record() else {
                continue;
            };
            if record.as_ref().is_some_and(|r| r.api != self.origin) {
                continue;
            }
            let server_id = server_key.to_string();
            let viewed = Some((server_id.clone(), server.linked, server.partner.clone()));
            if view != viewed && view_failed.is_none_or(|at| at.elapsed() >= RETRY) {
                let read = match &record {
                    Some(record) => self.refresh(record, false).await.is_ok(),
                    None => true,
                };
                if read {
                    view = viewed;
                    view_failed = None;
                } else {
                    view_failed = Some(Instant::now());
                }
            }
            let read = self.reads.load(Ordering::Relaxed);
            let fresh = read != reads;
            reads = read;
            let now = self.reading(record.as_ref(), &server, server_id, last.as_ref(), fresh);
            let step = decide(last.as_ref(), &now);
            match step {
                Step::Hold => {
                    tried = None;
                    continue;
                }
                Step::Rest => {
                    tried = None;
                    self.observe(&file, &mut last, now.seen());
                    continue;
                }
                _ => {}
            }
            let seen = now.seen();
            let wait = match &tried {
                Some((was_seen, was_step, at, wait)) if *was_seen == seen && *was_step == step => {
                    if at.elapsed() < *wait {
                        continue;
                    }
                    (*wait * 2).min(RETRY_MOST)
                }
                _ => RETRY,
            };
            if step.on_directory()
                && !fresh
                && let Some(record) = &record
            {
                if self.refresh(record, false).await.is_err() {
                    tried = Some((seen, step, Instant::now(), wait));
                }
                continue;
            }
            tried = Some((seen, step, Instant::now(), wait));
            let server_id = now.server_key.as_str();
            let done = match step {
                Step::LinkServer | Step::Repartner => self.link_server(server_id).await,
                Step::LinkPlatform => self.link_platform(server_id).await,
                Step::UnlinkServer | Step::Relink => self.models.server_unlink().await,
                Step::UnlinkPlatform | Step::Follow => match self.unlink().await {
                    Ok(()) | Err(UnlinkError::NotLinked) => Ok(()),
                    Err(UnlinkError::RevokeFailed(e) | UnlinkError::Failed(e)) => Err(e),
                },
                Step::EndCompanion => self.models.server_end_companion().await,
                Step::Rest | Step::Hold => Ok(()),
            };
            match done {
                Ok(()) => self.observe(&file, &mut last, now.after(step)),
                Err(e) => self.warn(&format!(
                    "this computer and its Server were not kept on one account: {e}"
                )),
            }
        }
    }

    /// `fresh`: the directory was read since the last round.
    fn reading(
        &self,
        record: Option<&DeviceRecord>,
        server: &ServerAccount,
        server_key: String,
        last: Option<&Seen>,
        fresh: bool,
    ) -> Reading {
        let platform = record.is_some();
        let link = record.map(|r| sha256_hex(&r.token)[..16].to_string());
        let approved_here = server.linked
            && server
                .partner
                .as_deref()
                .and_then(|id| endpoint_id_from(id).ok())
                .is_some_and(|id| self.key().is_ok_and(|key| key.public().to_string() == id));
        let listed = platform
            .then(|| {
                self.kept()
                    .as_ref()
                    .map(|listing| listed_of(listing, &server_key))
            })
            .flatten();
        let same_link = last.is_none_or(|l| l.link == link);
        let kept_partners = same_link
            && last.is_some_and(|l| {
                l.partners && l.platform && l.server && l.server_key == server_key
            });
        let partners = platform
            && server.linked
            && match listed {
                Some(listed) if fresh => listed.partnered,
                Some(listed) => listed.partnered || kept_partners,
                None => (approved_here && same_link) || kept_partners,
            };
        Reading {
            platform,
            server: server.linked,
            server_key,
            link,
            approved_here,
            approved_in_browser: server.linked && server.partner.is_none(),
            companion: server.companion,
            listed,
            partners,
        }
    }

    fn observed(&self, file: &Path) -> Option<Seen> {
        match std::fs::read(file) {
            Ok(bytes) => match serde_json::from_slice(&bytes) {
                Ok(seen) => Some(seen),
                Err(e) => {
                    self.warn(&format!("{} does not parse: {e}", file.display()));
                    None
                }
            },
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
            Err(e) => {
                self.warn(&format!("{} cannot be read: {e}", file.display()));
                None
            }
        }
    }

    fn observe(&self, file: &Path, last: &mut Option<Seen>, now: Seen) {
        if last.as_ref() == Some(&now) {
            return;
        }
        let written = serde_json::to_vec(&now)
            .map_err(|e| e.to_string())
            .and_then(|bytes| atomic_write(file, &bytes).map_err(|e| e.to_string()));
        *last = Some(now);
        if let Err(e) = written {
            self.warn(&format!("{} was not written: {e}", file.display()));
        }
    }

    async fn link_server(&self, server_id: &str) -> Result<(), String> {
        let partner = self.key()?.public().to_string();
        let link_id = self.models.server_link_companion(&partner).await?;
        let approved = self.approve_device(&link_id, server_id).await;
        if approved.is_err()
            && let Err(e) = self.models.server_end_companion().await
        {
            self.warn(&format!(
                "the Server's link that waited for this computer's approval did not end: {e}"
            ));
        }
        approved
    }

    async fn link_platform(self: &Arc<Self>, server_id: &str) -> Result<(), String> {
        let started = {
            let _starting = self.starting.lock().await;
            if self.flow().is_some() {
                return Ok(());
            }
            self.begin(Some(server_id)).await.map_err(|e| e.words())?
        };
        let link_id = started.link_id.clone();
        let joining = started.key.public().to_string();
        let flow = Arc::new(Flow { url: None });
        self.fly(flow.clone(), started);
        let approved = self.models.server_approve(&link_id, &joining).await;
        if approved.is_err() {
            self.end(&flow);
        }
        approved
    }

    async fn approve_device(&self, link_id: &str, server_id: &str) -> Result<(), String> {
        let record = self
            .record()?
            .ok_or_else(|| "this computer is not linked".to_string())?;
        let signed = self
            .key()?
            .sign(format!("hearthscale-approve:{link_id}:{server_id}").as_bytes());
        let url = format!(
            "{}/api/link/{}/approve-device",
            record.api,
            utf8_percent_encode(link_id, COMPONENT)
        );
        let body = json!({ "signature": STANDARD.encode(signed.to_bytes()) });
        let answer = self
            .send(Method::POST, &url, Some(&record.token), Some(body))
            .await?;
        if answer.ok() {
            return Ok(());
        }
        let status = answer.status;
        let body = json_of(answer).await.unwrap_or(Value::Null);
        Err(body
            .get("error")
            .or_else(|| body.get("state"))
            .and_then(Value::as_str)
            .map_or_else(
                || format!("the account service answered HTTP {status}"),
                |words| format!("the account service refused: {words}"),
            ))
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
            body.map(|b| b.to_string().into()),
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

    fn kept(&self) -> MutexGuard<'_, Option<AccountDirectory>> {
        self.kept.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn server_key(&self) -> MutexGuard<'_, Option<PublicKey>> {
        self.server_key.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn absent(&self) -> MutexGuard<'_, HashSet<String>> {
        self.absent.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn read_server_key(&self) -> Option<PublicKey> {
        let key = server_key_in(&self.server_key_file);
        *self.server_key() = key;
        key
    }

    fn server_id(&self) -> Option<String> {
        self.server_key().map(|key| key.to_string())
    }

    fn changed(&self) {
        (self.emit)(PlatformEvent::AccountChanged);
    }

    fn warn(&self, words: &str) {
        self.log.write("account", LogLevel::Warn, words);
    }

    /// Whether the flow is still the one in flight.
    fn in_flight(&self, flow: &Arc<Flow>) -> bool {
        self.flow().as_ref().is_some_and(|f| Arc::ptr_eq(f, flow))
    }

    /// Ends the flow if it is still the one in flight; whether it was.
    fn end(&self, flow: &Arc<Flow>) -> bool {
        let ours = {
            let mut held = self.flow();
            let ours = held.as_ref().is_some_and(|f| Arc::ptr_eq(f, flow));
            if ours {
                *held = None;
            }
            ours
        };
        if ours {
            self.changed();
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

fn sha256_hex(value: &str) -> String {
    hex(&Sha256::digest(value.as_bytes()))
}
