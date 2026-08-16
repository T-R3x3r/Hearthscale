//! Account linking against the directory service
//! (`docs/mvp/11-device-linking.md`). Optional by design: nothing local ever
//! requires it. The device proves key possession by signing the link nonce;
//! the resulting token is directory-scoped and lives beside the device key.

use anyhow::{bail, Context, Result};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::paths;

pub fn api_base() -> String {
    std::env::var("HEARTHSCALE_API").unwrap_or_else(|_| "https://app.hearthscale.com".into())
}

fn token_file() -> std::path::PathBuf {
    paths::data_dir().join("device-token.json")
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredToken {
    pub token: String,
    pub api_base: String,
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
            "name": name,
            "codeChallenge": challenge,
        }))
        .send()
        .await
        .context("reaching the Hearthscale api")?
        .error_for_status()?
        .json()
        .await?;

    let url = format!("{base}/api/link/{}", start.link_id);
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
                std::fs::write(
                    token_file(),
                    serde_json::to_string(&StoredToken {
                        token,
                        api_base: base,
                    })?,
                )?;
                tracing::info!("device linked to account");
                return Ok(());
            }
            other => bail!("link failed: {other}"),
        }
    }
    bail!("link timed out; the approval page expired")
}

/// The account's device list, fetched with the stored token. A 401 means the
/// device was unlinked remotely: the stale token is forgotten on the spot.
pub async fn directory(http: &reqwest::Client) -> Result<serde_json::Value> {
    let Some(stored) = stored_token() else {
        bail!("not linked");
    };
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

fn hostname() -> String {
    std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_else(|_| "This device".into())
}
