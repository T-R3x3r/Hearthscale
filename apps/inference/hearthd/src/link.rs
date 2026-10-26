//! Account linking against the directory service; nothing local requires
//! it. The device proves key possession by signing the link nonce; the
//! resulting token is directory-scoped and lives beside the device key.

use anyhow::{bail, Context, Result};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::paths;

/// The account service, unless `HEARTHSCALE_API` names a local one.
const API: &str = "https://hearthscale.com";

pub fn api_base() -> String {
    std::env::var("HEARTHSCALE_API").unwrap_or_else(|_| API.to_string())
}

fn token_file() -> std::path::PathBuf {
    paths::data_dir().join("device-token.json")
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
}

pub fn stored_token() -> Option<StoredToken> {
    serde_json::from_str(&std::fs::read_to_string(token_file()).ok()?).ok()
}

pub fn forget_token() {
    let _ = std::fs::remove_file(token_file());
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
#[derive(Serialize, Deserialize)]
pub struct Directory {
    pub account: DirectoryAccount,
    pub devices: Vec<DirectoryDevice>,
}

#[derive(Serialize, Deserialize)]
pub struct DirectoryAccount {
    /// The account's usage id: random, never its own id or its email.
    pub id: String,
    pub name: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectoryDevice {
    pub endpoint_id: String,
    /// Which of a machine's two identities the row names: `platform` or
    /// `inference`.
    pub kind: String,
    pub name: String,
    #[serde(rename = "self")]
    pub is_self: bool,
}

/// Start a link, open the approval page in the browser, poll to completion,
/// persist the token. Returns the approval URL immediately via the callback
/// so the caller can surface it while polling continues.
pub async fn link(
    http: &reqwest::Client,
    key: &iroh::SecretKey,
    on_url: impl FnOnce(String),
) -> Result<()> {
    let base = api_base();
    let endpoint_id = key.public().to_string();
    let name = hostname();

    let mut verifier_bytes = [0u8; 32];
    rand::rng().fill_bytes(&mut verifier_bytes);
    let verifier = hex::encode(verifier_bytes);
    let challenge = hex::encode(Sha256::digest(verifier.as_bytes()));

    let start: StartResponse = http
        .post(format!("{base}/api/link/start"))
        .json(&serde_json::json!({
            "endpointId": endpoint_id,
            "kind": "inference",
            "name": name,
            "codeChallenge": challenge,
        }))
        .send()
        .await
        .context("reaching the Hearthscale api")?
        .error_for_status()?
        .json()
        .await?;

    let url = format!("{base}/account?returnTo=/api/link/{}", start.link_id);
    let _ = open::that(&url);
    on_url(url);

    let message = format!("hearthscale-link:{}:{}", start.link_id, start.nonce);
    let signature = data_encoding::BASE64.encode(&key.sign(message.as_bytes()).to_bytes());

    for _ in 0..300 {
        tokio::time::sleep(std::time::Duration::from_secs(2)).await;
        let resp: CompleteResponse = http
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
                let stored = StoredToken {
                    token,
                    api_base: base,
                    account_id: None,
                };
                write_token(&stored)?;
                tracing::info!("device linked to account");
                match read_directory(http, &stored).await {
                    Ok(directory) => keep_account(&stored.token, directory.account.id)?,
                    Err(e) => tracing::warn!("reading the account after the link: {e:#}"),
                }
                return Ok(());
            }
            other => bail!("link failed: {other}"),
        }
    }
    bail!("link timed out; the approval page expired")
}

fn write_token(stored: &StoredToken) -> Result<()> {
    crate::atomic::write_json(&token_file(), stored)
}

/// Keeps the account's usage id beside the token it was read with, unless
/// that token was forgotten or replaced while the directory answered.
fn keep_account(token: &str, account_id: String) -> Result<()> {
    let Some(mut stored) = stored_token().filter(|stored| stored.token == token) else {
        return Ok(());
    };
    if stored.account_id.as_ref() != Some(&account_id) {
        stored.account_id = Some(account_id);
        write_token(&stored)?;
    }
    Ok(())
}

/// The account's device list, fetched with the stored token. A 401 means the
/// device was unlinked remotely: the stale token is forgotten on the spot.
/// The account's usage id is kept beside the token.
pub async fn directory(http: &reqwest::Client) -> Result<Directory> {
    let Some(stored) = stored_token() else {
        bail!("not linked");
    };
    let directory = read_directory(http, &stored).await?;
    keep_account(&stored.token, directory.account.id.clone())?;
    Ok(directory)
}

async fn read_directory(http: &reqwest::Client, stored: &StoredToken) -> Result<Directory> {
    let resp = http
        .get(format!("{}/api/directory/devices", stored.api_base))
        .bearer_auth(&stored.token)
        .send()
        .await?;
    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        forget_token();
        bail!("this device was unlinked from the account");
    }
    Ok(resp.error_for_status()?.json().await?)
}

pub async fn unlink(http: &reqwest::Client) {
    if let Some(stored) = stored_token() {
        let _ = http
            .delete(format!("{}/api/directory/device", stored.api_base))
            .bearer_auth(&stored.token)
            .send()
            .await;
    }
    forget_token();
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
