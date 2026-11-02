//! Account linking against the directory service; nothing local requires
//! it. The device proves key possession by signing the link nonce; the
//! resulting token is directory-scoped and lives beside the device key.
//!
//! A link is approved in a browser, or by the other program of this
//! computer, the platform, which the link names as its partner and which
//! approves it with its own token and a signature of its key
//! (`approve-device`): a companion link opens no page. The account service
//! then records the two programs as partners, and the token record keeps
//! the partner. A Server linked with no partner or with another one takes
//! a companion link all the same, and keeps its token until that link
//! completes and replaces it.
//!
//! While linked, the Server reads the account's directory every five
//! minutes and keeps the latest answer, in memory and in `directory.json`
//! with the SHA-256 of the token it was read with, so a Server that starts
//! with no internet keeps it. A kept directory counts only while that hash
//! is the current token's: every device on it is let in over iroh with no
//! grant, and after each read the connections of peers neither granted nor
//! on it close. An endpoint id that leaves the kept directory, by a read
//! that no longer lists it or by an unlink or a 401, is a former account
//! peer for `FORMER`.

use std::collections::{HashMap, HashSet};
use std::str::FromStr;
use std::time::{Duration, Instant};

use anyhow::{bail, Context, Result};
use http_body_util::{BodyExt, Empty};
use hyper::body::Bytes;
use hyper_util::rt::TokioIo;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::contract::{CatalogModelState, ModelIdentity, IROH_ALPN};
use crate::paths;
use crate::state::SharedState;

/// The account service, unless `HEARTHSCALE_API` names a local one.
const API: &str = "https://hearthscale.com";

/// How often a linked Server reads its directory.
const HEARTBEAT: Duration = Duration::from_secs(300);

/// The least time between two reads of the directory that a peer missing
/// from the kept one starts.
const REREAD: Duration = Duration::from_secs(10);

/// How long a read of the directory waits for the service.
const DIRECTORY_ANSWER: Duration = Duration::from_secs(10);

/// How long another Server of the account has to answer its models.
const MODELS_ANSWER: Duration = Duration::from_secs(5);

/// How long an endpoint id that left the kept directory stays a former
/// account peer.
const FORMER: Duration = Duration::from_secs(600);

pub fn api_base() -> String {
    std::env::var("HEARTHSCALE_API").unwrap_or_else(|_| API.to_string())
}

fn token_file() -> std::path::PathBuf {
    paths::data_dir().join("device-token.json")
}

fn directory_file() -> std::path::PathBuf {
    paths::data_dir().join("directory.json")
}

/// The lowercase hex SHA-256 of a token, which a kept directory carries
/// in place of the token it was read with.
fn digest(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

/// The kept directory as `directory.json` holds it.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct KeptDirectory {
    token_hash: String,
    directory: Directory,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredToken {
    pub token: String,
    pub api_base: String,
    /// The account's usage id, the `account_id` of the Server's usage
    /// events, once the directory has named it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub account_id: Option<String>,
    /// The endpoint id of the platform that approved the link as a
    /// companion; none for a link approved in the browser.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub partner: Option<String>,
}

pub fn stored_token() -> Option<StoredToken> {
    serde_json::from_str(&std::fs::read_to_string(token_file()).ok()?).ok()
}

#[derive(Deserialize)]
struct StartResponse {
    #[serde(rename = "linkId")]
    link_id: String,
    nonce: String,
}

#[derive(Deserialize)]
struct CompleteResponse {
    status: String,
    #[serde(rename = "deviceToken")]
    device_token: Option<String>,
}

/// The account's listing: the name the row belongs to, and every device on it.
#[derive(Clone, Serialize, Deserialize)]
pub struct Directory {
    pub account: DirectoryAccount,
    pub devices: Vec<DirectoryDevice>,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct DirectoryAccount {
    /// The account's usage id: random, never its own id or its email.
    pub id: String,
    pub name: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectoryDevice {
    pub endpoint_id: String,
    /// Which of a machine's two identities the row names: `platform` or
    /// `inference`.
    pub kind: String,
    pub name: String,
    #[serde(rename = "self")]
    pub is_self: bool,
    /// The endpoint id of the other program of the device's computer, where
    /// the two are partners on the account.
    pub partner: Option<String>,
}

/// The directory as `GET /local/directory` answers it: each Server of the
/// account with whether it answered and the models it serves, and each
/// platform with whether it is connected to this Server.
#[derive(Serialize, Deserialize)]
pub struct Listing {
    pub account: DirectoryAccount,
    pub devices: Vec<ListedDevice>,
}

#[derive(Serialize, Deserialize)]
pub struct ListedDevice {
    #[serde(flatten)]
    pub device: DirectoryDevice,
    /// On an `inference` device, whether it answered its models over iroh;
    /// this Server always does.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub online: Option<bool>,
    /// On a `platform` device, whether it holds a connection to this Server
    /// now.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub connected: Option<bool>,
    /// On an `inference` device, the models it serves; null where it did
    /// not answer.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub models: Option<Option<Vec<ServedModel>>>,
}

/// A model a Server of the account serves.
#[derive(Clone, Serialize, Deserialize)]
pub struct ServedModel {
    pub id: String,
    pub label: String,
    pub identity: ModelIdentity,
}

/// Who approves a link that waits.
enum Approver {
    /// A person, at this page.
    Browser(String),
    /// The platform of this computer, by its endpoint id.
    Partner(String),
}

/// A link waiting for its approval, and the task that polls it.
struct Waiting {
    link_id: String,
    approver: Approver,
    poll: tokio::task::AbortHandle,
}

/// What asking for a companion link found.
pub enum Companion {
    /// Linked already, with this partner.
    Linked,
    /// A link waits for its approval in the browser, which a companion
    /// link does not end.
    BrowserWaits,
    /// The id of the companion link that waits.
    Waits(String),
}

/// What the account service answered an approval of a companion link.
pub enum Approval {
    Approved,
    NotLinked,
    Refused { status: u16, words: String },
}

/// Where a peer that is neither granted nor kept on the account stands.
pub enum Standing {
    OnAccount,
    /// Off the account; `confirmed` where this Server is not linked or a
    /// read of the directory that began after the dial says so.
    Off {
        confirmed: bool,
    },
}

/// The account side of the daemon's state.
#[derive(Default)]
pub struct Account {
    /// The latest directory, with the SHA-256 of the token it was read
    /// with; `directory.json` holds the same.
    kept: std::sync::Mutex<Option<(String, Directory)>>,
    /// When the latest read of the directory began.
    read_at: std::sync::Mutex<Option<Instant>>,
    /// When the latest read of the directory that answered began.
    answered_at: std::sync::Mutex<Option<Instant>>,
    /// Serialises the reads a peer missing from the kept directory starts.
    rereads: tokio::sync::Mutex<()>,
    /// The link in flight.
    linking: std::sync::Mutex<Option<Waiting>>,
    /// Serialises the starts of links.
    starts: tokio::sync::Mutex<()>,
    /// The endpoint ids that left the kept directory, each with when it
    /// left.
    former: std::sync::Mutex<HashMap<String, Instant>>,
}

impl Account {
    /// The account side as the Server starts: the directory `directory.json`
    /// kept, where it reads.
    pub fn load() -> Self {
        let kept = std::fs::read_to_string(directory_file())
            .ok()
            .and_then(|text| serde_json::from_str::<KeptDirectory>(&text).ok())
            .map(|kept| (kept.token_hash, kept.directory));
        Self {
            kept: std::sync::Mutex::new(kept),
            ..Self::default()
        }
    }

    /// The page a link in flight is approved at.
    pub fn approval_page(&self) -> Option<String> {
        match &*self.linking.lock().unwrap() {
            Some(Waiting {
                approver: Approver::Browser(page),
                ..
            }) => Some(page.clone()),
            _ => None,
        }
    }

    /// Whether a companion link waits for its approval.
    pub fn companion_waits(&self) -> bool {
        matches!(
            &*self.linking.lock().unwrap(),
            Some(Waiting {
                approver: Approver::Partner(_),
                ..
            })
        )
    }

    /// Whether an endpoint id left the kept directory within `FORMER`.
    pub fn listed_before(&self, endpoint_id: &str) -> bool {
        self.former
            .lock()
            .unwrap()
            .get(endpoint_id)
            .is_some_and(|left| left.elapsed() < FORMER)
    }

    /// Makes former account peers of the endpoint ids of `left` that
    /// `listed` does not hold, and no longer of those it holds.
    fn left(&self, left: &Directory, listed: Option<&Directory>) {
        let now = Instant::now();
        let listed: HashSet<&str> = listed
            .map(|directory| {
                directory
                    .devices
                    .iter()
                    .map(|device| device.endpoint_id.as_str())
                    .collect()
            })
            .unwrap_or_default();
        let mut former = self.former.lock().unwrap();
        former.retain(|id, at| at.elapsed() < FORMER && !listed.contains(id.as_str()));
        for device in &left.devices {
            if !listed.contains(device.endpoint_id.as_str()) {
                former.insert(device.endpoint_id.clone(), now);
            }
        }
    }

    /// The device of an endpoint id on the kept directory, where it was
    /// read with the token this Server holds now.
    pub fn device(&self, endpoint_id: &str) -> Option<DirectoryDevice> {
        let hash = digest(&stored_token()?.token);
        let kept = self.kept.lock().unwrap();
        let (kept_hash, directory) = kept.as_ref()?;
        if *kept_hash != hash {
            return None;
        }
        directory
            .devices
            .iter()
            .find(|device| device.endpoint_id == endpoint_id)
            .cloned()
    }

    /// The kept directory, where it was read with the token this Server
    /// holds now.
    fn current(&self) -> Option<Directory> {
        let hash = digest(&stored_token()?.token);
        let kept = self.kept.lock().unwrap();
        let (kept_hash, directory) = kept.as_ref()?;
        (*kept_hash == hash).then(|| directory.clone())
    }

    fn lists(&self, endpoint_id: &str) -> bool {
        self.device(endpoint_id).is_some()
    }

    /// Whether a read of the directory that began at or after `at` has
    /// answered.
    fn answered_since(&self, at: Instant) -> bool {
        self.answered_at
            .lock()
            .unwrap()
            .is_some_and(|answered| answered >= at)
    }

    /// How long until `REREAD` lets another read begin.
    fn until_reread(&self) -> Duration {
        self.read_at
            .lock()
            .unwrap()
            .map(|at| REREAD.saturating_sub(at.elapsed()))
            .unwrap_or_default()
    }
}

/// Starts a link a person approves at a page this opens in the browser,
/// and answers the page; none where this Server is linked. A link that
/// waits in the browser opens its page again; a companion link that waits
/// ends.
pub async fn in_browser(state: &SharedState) -> Result<Option<String>> {
    let _turn = state.account.starts.lock().await;
    if stored_token().is_some() {
        return Ok(None);
    }
    if let Some(page) = state.account.approval_page() {
        let _ = open::that(&page);
        return Ok(Some(page));
    }
    end_waiting(state);
    let (start, verifier) = start(state, None).await?;
    let page = format!(
        "{}/account?returnTo=/api/link/{}",
        api_base(),
        start.link_id
    );
    let _ = open::that(&page);
    wait(state, start, verifier, Approver::Browser(page.clone()));
    Ok(Some(page))
}

/// Starts a link the platform of this computer, `partner`, approves, and
/// answers its id; none where this Server is linked with that partner. A
/// Server linked with no partner or another one keeps its token until the
/// link completes. A companion link of the same partner that waits is
/// answered as it is; one of another partner ends.
pub async fn as_companion(state: &SharedState, partner: &str) -> Result<Companion> {
    let _turn = state.account.starts.lock().await;
    if stored_token().is_some_and(|stored| stored.partner.as_deref() == Some(partner)) {
        return Ok(Companion::Linked);
    }
    match &*state.account.linking.lock().unwrap() {
        Some(Waiting {
            approver: Approver::Browser(_),
            ..
        }) => return Ok(Companion::BrowserWaits),
        Some(Waiting {
            link_id,
            approver: Approver::Partner(waiting),
            ..
        }) if waiting == partner => return Ok(Companion::Waits(link_id.clone())),
        _ => {}
    }
    end_waiting(state);
    let (start, verifier) = start(state, Some(partner)).await?;
    let link_id = start.link_id.clone();
    wait(
        state,
        start,
        verifier,
        Approver::Partner(partner.to_owned()),
    );
    Ok(Companion::Waits(link_id))
}

/// Ends the link that waits, if one does: its poll stops, and the account
/// service lets it expire.
fn end_waiting(state: &SharedState) {
    if let Some(waiting) = state.account.linking.lock().unwrap().take() {
        waiting.poll.abort();
    }
}

/// Ends the companion link that waits, if one does; a link that waits in
/// the browser stays.
pub async fn end_companion(state: &SharedState) {
    let _turn = state.account.starts.lock().await;
    if state.account.companion_waits() {
        end_waiting(state);
    }
}

/// The signature of this Server's key over `hearthscale-local:<challenge>`,
/// in base64, which proves to a program on loopback that it reached this
/// Server; none where the challenge is not 64 lowercase hex digits.
pub fn prove(state: &SharedState, challenge: &str) -> Option<String> {
    let hex = challenge.len() == 64
        && challenge
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
    if !hex {
        return None;
    }
    let message = format!("hearthscale-local:{challenge}");
    Some(data_encoding::BASE64.encode(&state.key.sign(message.as_bytes()).to_bytes()))
}

/// Asks the account service for a link, naming the partner that approves
/// it where one does, and answers the link with the verifier of its
/// challenge.
async fn start(state: &SharedState, partner: Option<&str>) -> Result<(StartResponse, String)> {
    let mut verifier_bytes = [0u8; 32];
    rand::rng().fill_bytes(&mut verifier_bytes);
    let verifier = hex::encode(verifier_bytes);
    let challenge = hex::encode(Sha256::digest(verifier.as_bytes()));
    let mut body = serde_json::json!({
        "endpointId": state.key.public().to_string(),
        "kind": "inference",
        "name": hostname(),
        "codeChallenge": challenge,
    });
    if let Some(partner) = partner {
        body["partner"] = partner.into();
    }
    let start = state
        .http
        .post(format!("{}/api/link/start", api_base()))
        .timeout(DIRECTORY_ANSWER)
        .json(&body)
        .send()
        .await
        .context("reaching the Hearthscale api")?
        .error_for_status()?
        .json()
        .await?;
    Ok((start, verifier))
}

/// Keeps a started link as the one that waits, polled to its end in the
/// background.
fn wait(state: &SharedState, start: StartResponse, verifier: String, approver: Approver) {
    let base = api_base();
    let link_id = start.link_id.clone();
    let partner = match &approver {
        Approver::Browser(_) => None,
        Approver::Partner(partner) => Some(partner.clone()),
    };
    let mut linking = state.account.linking.lock().unwrap();
    let st = state.clone();
    let poll = tokio::spawn(async move {
        let link_id = start.link_id.clone();
        if let Err(e) = complete(&st, &base, start, &verifier, partner).await {
            tracing::warn!("link flow ended: {e:#}");
        }
        let mut linking = st.account.linking.lock().unwrap();
        if linking
            .as_ref()
            .is_some_and(|waiting| waiting.link_id == link_id)
        {
            *linking = None;
        }
    });
    *linking = Some(Waiting {
        link_id,
        approver,
        poll: poll.abort_handle(),
    });
}

/// Polls a started link until it is approved, then keeps its token, in
/// place of the one this Server held, with the partner that approved it
/// where one did, and reads the directory.
async fn complete(
    state: &SharedState,
    base: &str,
    start: StartResponse,
    verifier: &str,
    partner: Option<String>,
) -> Result<()> {
    let message = format!("hearthscale-link:{}:{}", start.link_id, start.nonce);
    let signature = data_encoding::BASE64.encode(&state.key.sign(message.as_bytes()).to_bytes());
    for _ in 0..300 {
        tokio::time::sleep(Duration::from_secs(2)).await;
        let resp: CompleteResponse = state
            .http
            .post(format!("{base}/api/link/complete"))
            .json(&serde_json::json!({
                "linkId": start.link_id,
                "codeVerifier": verifier,
                "signature": signature,
            }))
            .send()
            .await?
            .json()
            .await?;
        match resp.status.as_str() {
            "pending" => continue,
            "linked" => {
                let token = resp.device_token.context("linked without a token")?;
                crate::atomic::write_json(
                    &token_file(),
                    &StoredToken {
                        token,
                        api_base: base.to_owned(),
                        account_id: None,
                        partner,
                    },
                )?;
                tracing::info!("device linked to account");
                if let Err(e) = read(state).await {
                    tracing::warn!("reading the account after the link: {e:#}");
                }
                return Ok(());
            }
            other => bail!("link failed: {other}"),
        }
    }
    bail!("link timed out; the approval page expired")
}

/// Approves the companion link of this computer's platform, which joins
/// `endpoint_id`, with this Server's token and a signature of its key over
/// `hearthscale-approve:<linkId>:<endpointId>`. A 401 forgets the token.
pub async fn approve(state: &SharedState, link_id: &str, endpoint_id: &str) -> Result<Approval> {
    let Some(stored) = stored_token() else {
        return Ok(Approval::NotLinked);
    };
    let mut url = reqwest::Url::parse(&stored.api_base)?;
    url.path_segments_mut()
        .map_err(|()| anyhow::anyhow!("the api's address takes no path"))?
        .extend(["api", "link", link_id, "approve-device"]);
    let message = format!("hearthscale-approve:{link_id}:{endpoint_id}");
    let signature = data_encoding::BASE64.encode(&state.key.sign(message.as_bytes()).to_bytes());
    let resp = state
        .http
        .post(url)
        .timeout(DIRECTORY_ANSWER)
        .bearer_auth(&stored.token)
        .json(&serde_json::json!({ "signature": signature }))
        .send()
        .await
        .context("reaching the Hearthscale api")?;
    let status = resp.status();
    if status.is_success() {
        return Ok(Approval::Approved);
    }
    if status == reqwest::StatusCode::UNAUTHORIZED {
        forget(state, &stored.token);
    }
    Ok(Approval::Refused {
        status: status.as_u16(),
        words: words_of(resp).await,
    })
}

/// The words of an answer of the account service that is no success.
async fn words_of(resp: reqwest::Response) -> String {
    let status = resp.status();
    let body: serde_json::Value = resp.json().await.unwrap_or_default();
    match (body["error"].as_str(), body["state"].as_str()) {
        (Some(error), _) => error.to_owned(),
        (None, Some("expired")) => "The link is unknown or expired.".to_owned(),
        (None, Some("approved")) => "The link is approved already.".to_owned(),
        (None, Some("linked")) => "The link is complete already.".to_owned(),
        (None, Some("refused")) => {
            "A program approves only the link of the other program of its computer.".to_owned()
        }
        _ => format!("The account service answered {status}."),
    }
}

/// Keeps the account's usage id beside the token it was read with, unless
/// that token was forgotten or replaced while the directory answered.
fn keep_account(token: &str, account_id: String) -> Result<()> {
    let Some(mut stored) = stored_token().filter(|stored| stored.token == token) else {
        return Ok(());
    };
    if stored.account_id.as_ref() != Some(&account_id) {
        stored.account_id = Some(account_id);
        crate::atomic::write_json(&token_file(), &stored)?;
    }
    Ok(())
}

/// Forgets the token the service no longer knows, unless another replaced
/// it since, and a kept directory that was not read with the token that
/// stands then, whose devices become former account peers, and closes the
/// connections that held on the account alone.
fn forget(state: &SharedState, token: &str) {
    if stored_token().is_some_and(|stored| stored.token == token) {
        let _ = std::fs::remove_file(token_file());
    }
    let standing = stored_token().map(|stored| digest(&stored.token));
    let mut kept = state.account.kept.lock().unwrap();
    if kept
        .as_ref()
        .is_some_and(|(hash, _)| Some(hash) != standing.as_ref())
    {
        if let Some((_, directory)) = kept.take() {
            let _ = std::fs::remove_file(directory_file());
            state.account.left(&directory, None);
        }
    }
    drop(kept);
    close_unallowed(state);
}

/// Whether a peer may use this Server now: it holds a standing grant or is
/// on the kept directory. Reads no network.
pub fn allowed(state: &SharedState, peer: &str) -> bool {
    iroh::EndpointId::from_str(peer).is_ok_and(|id| crate::grants::is_granted(&id))
        || state.account.lists(peer)
}

/// Closes every connection of each peer that holds no grant and is not on
/// the kept directory.
fn close_unallowed(state: &SharedState) {
    let connected: Vec<String> = state.peers.lock().unwrap().keys().cloned().collect();
    for peer in connected {
        if !allowed(state, &peer) {
            tracing::info!("peer {peer} is no longer on the account; its connections close");
            state.drop_peer(&peer);
        }
    }
}

/// Reads the account's device list with the stored token and keeps it with
/// the account's usage id, in memory and in `directory.json`, unless that
/// token was forgotten or replaced while the directory answered. The
/// devices the read no longer lists become former account peers. A 401
/// means the device was unlinked remotely: the stale token and the kept
/// directory are forgotten on the spot. Either way the connections of
/// peers no longer allowed close.
pub async fn read(state: &SharedState) -> Result<Directory> {
    let Some(stored) = stored_token() else {
        bail!("not linked");
    };
    let began = Instant::now();
    *state.account.read_at.lock().unwrap() = Some(began);
    let resp = state
        .http
        .get(format!("{}/api/directory/devices", stored.api_base))
        .timeout(DIRECTORY_ANSWER)
        .bearer_auth(&stored.token)
        .send()
        .await?;
    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        forget(state, &stored.token);
        bail!("this device was unlinked from the account");
    }
    let directory: Directory = resp.error_for_status()?.json().await?;
    keep_account(&stored.token, directory.account.id.clone())?;
    let hash = digest(&stored.token);
    let mut kept = state.account.kept.lock().unwrap();
    if stored_token().is_none_or(|now| now.token != stored.token) {
        bail!("the token changed while the directory was read");
    }
    if let Some((_, before)) = kept.as_ref() {
        state.account.left(before, Some(&directory));
    }
    if let Err(e) = crate::atomic::write_json(
        &directory_file(),
        &KeptDirectory {
            token_hash: hash.clone(),
            directory: directory.clone(),
        },
    ) {
        tracing::warn!("keeping the account's directory on disk failed: {e:#}");
    }
    *kept = Some((hash, directory.clone()));
    drop(kept);
    let mut answered = state.account.answered_at.lock().unwrap();
    if answered.is_none_or(|at| at < began) {
        *answered = Some(began);
    }
    drop(answered);
    close_unallowed(state);
    Ok(directory)
}

/// Reads the directory every `HEARTBEAT` while this Server is linked.
pub async fn heartbeat(state: SharedState) {
    loop {
        if stored_token().is_some() {
            if let Err(e) = read(&state).await {
                tracing::debug!("the account's directory not read: {e:#}");
            }
        }
        tokio::time::sleep(HEARTBEAT).await;
    }
}

/// Where a peer that dialled at `dial` stands with this Server's account:
/// on the kept directory, or on the directory read again first where
/// `REREAD` lets a read begin now.
pub async fn standing(state: &SharedState, peer: &str, dial: Instant) -> Standing {
    if state.account.lists(peer) {
        return Standing::OnAccount;
    }
    if stored_token().is_none() {
        return Standing::Off { confirmed: true };
    }
    let _turn = state.account.rereads.lock().await;
    if !state.account.answered_since(dial) && state.account.until_reread().is_zero() {
        if let Err(e) = read(state).await {
            tracing::debug!("the account's directory not read for {peer}: {e:#}");
        }
    }
    if state.account.lists(peer) {
        return Standing::OnAccount;
    }
    Standing::Off {
        confirmed: stored_token().is_none() || state.account.answered_since(dial),
    }
}

/// Whether a peer that dialled at `dial` is on the account by a read of
/// the directory that began after the dial, made once `REREAD` lets it
/// begin; `None` where that read fails while this Server stays linked.
pub async fn confirm(state: &SharedState, peer: &str, dial: Instant) -> Option<bool> {
    loop {
        tokio::time::sleep(state.account.until_reread()).await;
        let _turn = state.account.rereads.lock().await;
        if state.account.answered_since(dial) {
            break;
        }
        if stored_token().is_none() {
            return Some(false);
        }
        if state.account.until_reread().is_zero() {
            if let Err(e) = read(state).await {
                tracing::debug!("the account's directory not read for {peer}: {e:#}");
                return match stored_token() {
                    Some(_) => None,
                    None => Some(false),
                };
            }
            break;
        }
    }
    Some(state.account.lists(peer))
}

/// The directory, read now or, with `kept`, as last read where one is
/// kept, each Server with the models it serves: this Server's from its own
/// catalogue, every other's asked over iroh from `endpoint`, the Server's
/// own, all at once. A Server is online where it answered, and a platform
/// connected where it holds a connection here.
pub async fn listing(
    state: &SharedState,
    endpoint: &iroh::Endpoint,
    kept: bool,
) -> Result<Listing> {
    let directory = match state.account.current().filter(|_| kept) {
        Some(directory) => directory,
        None => read(state).await?,
    };
    let own: Vec<ServedModel> = state
        .catalog_document()
        .await
        .models
        .into_iter()
        .filter(|model| serves(&model.role, model.state))
        .map(|model| ServedModel {
            id: model.id,
            label: model.label,
            identity: model.identity,
        })
        .collect();
    let devices = futures_util::future::join_all(directory.devices.into_iter().map(|device| {
        let own = own.clone();
        async move {
            match (device.kind.as_str(), device.is_self) {
                ("inference", true) => ListedDevice {
                    device,
                    online: Some(true),
                    connected: None,
                    models: Some(Some(own)),
                },
                ("inference", false) => {
                    let models = models_of(endpoint, &device.endpoint_id).await;
                    ListedDevice {
                        device,
                        online: Some(models.is_some()),
                        connected: None,
                        models: Some(models),
                    }
                }
                _ => {
                    let connected = state
                        .peers
                        .lock()
                        .unwrap()
                        .contains_key(&device.endpoint_id);
                    ListedDevice {
                        device,
                        online: None,
                        connected: Some(connected),
                        models: None,
                    }
                }
            }
        }
    }))
    .await;
    Ok(Listing {
        account: directory.account,
        devices,
    })
}

/// Whether a catalogue row is a model on the machine that serves requests:
/// not the image describer, a draft or an adapter.
fn serves(role: &str, state: CatalogModelState) -> bool {
    matches!(
        state,
        CatalogModelState::Present | CatalogModelState::Loading | CatalogModelState::Resident
    ) && !matches!(role, "vision" | "adapter")
        && !role.starts_with("draft-")
}

/// The part of another Server's catalogue row its models are read from.
#[derive(Deserialize)]
struct Row {
    id: String,
    label: String,
    identity: ModelIdentity,
    role: String,
    state: CatalogModelState,
}

#[derive(Deserialize)]
struct Rows {
    models: Vec<Row>,
}

/// The models another Server serves, from its `/control/models`; none
/// where it does not answer within `MODELS_ANSWER`.
async fn models_of(endpoint: &iroh::Endpoint, endpoint_id: &str) -> Option<Vec<ServedModel>> {
    let read = async {
        let id = iroh::EndpointId::from_str(endpoint_id)?;
        let conn = endpoint.connect(id, IROH_ALPN).await?;
        let (send, recv) = conn.open_bi().await?;
        let (mut sender, http) =
            hyper::client::conn::http1::handshake(TokioIo::new(tokio::io::join(recv, send)))
                .await?;
        tokio::spawn(http);
        let request = hyper::Request::get("/control/models")
            .header("host", "hearthd")
            .body(Empty::<Bytes>::new())?;
        let resp = sender.send_request(request).await?;
        let status = resp.status();
        let body = resp.into_body().collect().await?.to_bytes();
        conn.close(0u32.into(), b"done");
        if !status.is_success() {
            bail!("{status}: {}", String::from_utf8_lossy(&body));
        }
        let rows: Rows = serde_json::from_slice(&body)?;
        anyhow::Ok(
            rows.models
                .into_iter()
                .filter(|row| serves(&row.role, row.state))
                .map(|row| ServedModel {
                    id: row.id,
                    label: row.label,
                    identity: row.identity,
                })
                .collect(),
        )
    };
    match tokio::time::timeout(MODELS_ANSWER, read).await {
        Ok(Ok(models)) => Some(models),
        Ok(Err(e)) => {
            tracing::debug!("the models of Server {endpoint_id} not read: {e:#}");
            None
        }
        Err(_) => {
            tracing::debug!("the models of Server {endpoint_id} not read: no answer in time");
            None
        }
    }
}

/// Unlinks this Server: its row leaves the account, and the token, the
/// kept directory, a companion link that waits and the connections that
/// held on the account alone go. The token goes too where the service no
/// longer knows it (401); any other failure keeps it and answers why.
pub async fn unlink(state: &SharedState) -> Result<()> {
    let Some(stored) = stored_token() else {
        return Ok(());
    };
    let resp = state
        .http
        .delete(format!("{}/api/directory/device", stored.api_base))
        .timeout(DIRECTORY_ANSWER)
        .bearer_auth(&stored.token)
        .send()
        .await
        .context("The account service could not be reached. The Server stays linked.")?;
    let status = resp.status();
    if !status.is_success() && status != reqwest::StatusCode::UNAUTHORIZED {
        bail!("{} The Server stays linked.", words_of(resp).await);
    }
    forget(state, &stored.token);
    end_companion(state).await;
    Ok(())
}

#[cfg(windows)]
pub(crate) fn hostname() -> String {
    std::env::var("COMPUTERNAME").unwrap_or_else(|_| "This device".into())
}

#[cfg(unix)]
pub(crate) fn hostname() -> String {
    std::process::Command::new("hostname")
        .output()
        .ok()
        .and_then(|out| String::from_utf8(out.stdout).ok())
        .map(|name| name.trim().to_string())
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| "This device".into())
}
