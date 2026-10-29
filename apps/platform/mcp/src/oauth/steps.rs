//! The OAuth steps the connector relay and the apps' sign-ins share: PKCE,
//! the authorization address, the loopback redirect and the callback's
//! checks, an issuer's RFC 8414 or OIDC metadata, RFC 7591 registration of
//! a public client, the token endpoint's grants, the device grant with its
//! card, and the kept grants with their refresh and their RFC 7009
//! revocation. Every request goes through the caller's own fetch, which
//! holds that caller's address rules.

use std::collections::HashMap;
use std::future::Future;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use authority::secrets::KeychainStore;
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use chrono::Utc;
use contract::schema::JsNumber;
use futures_util::FutureExt;
use futures_util::future::Shared;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};
use tokio_util::sync::CancellationToken;
use url::Url;

use crate::server::BoxFuture;

/// How long a loopback sign-in waits for the browser to come back.
pub const LOGIN_TTL: Duration = Duration::from_secs(10 * 60);
/// How long one request of a sign-in may take.
const REQUEST_SECS: u64 = 30;
/// How often the device grant is polled when the server names no interval.
const DEVICE_POLL_MS: i64 = 5_000;
pub const DEVICE_GRANT: &str = "urn:ietf:params:oauth:grant-type:device_code";

/// One request of a sign-in.
#[derive(Debug, Clone)]
pub struct Request {
    pub method: &'static str,
    pub headers: Vec<(&'static str, String)>,
    pub body: Option<String>,
}

/// What a request answered: its status and its body as text.
#[derive(Debug, Clone)]
pub struct Answer {
    pub status: u16,
    pub body: String,
}

/// One request under the caller's address rules.
pub type OAuthFetch =
    Arc<dyn Fn(String, Request) -> BoxFuture<'static, Result<Answer, String>> + Send + Sync>;

/// What the token endpoint issued.
#[derive(Debug, Clone, PartialEq)]
pub struct Grant {
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_in_ms: Option<f64>,
    /// The scope the server says it granted, when it says.
    pub scope: Option<String>,
}

/// An issuer's metadata document, as published.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct IssuerMetadata {
    pub issuer: Option<String>,
    pub authorization_endpoint: Option<String>,
    pub token_endpoint: Option<String>,
    pub registration_endpoint: Option<String>,
    pub device_authorization_endpoint: Option<String>,
    pub revocation_endpoint: Option<String>,
    pub code_challenge_methods_supported: Option<Vec<String>>,
    pub token_endpoint_auth_methods_supported: Option<Vec<String>>,
}

/// The code the device authorization endpoint handed out.
#[derive(Debug, Clone)]
pub struct DeviceCode {
    pub device_code: String,
    pub user_code: String,
    pub verification_uri: String,
    pub interval_ms: i64,
    /// Epoch ms.
    pub deadline: i64,
}

pub fn now_ms() -> i64 {
    Utc::now().timestamp_millis()
}

fn ok(status: u16) -> bool {
    (200..300).contains(&status)
}

/// One request of a sign-in to `url`, ended once it passes its time limit;
/// it then fails with words that say so.
pub async fn within_limit<T>(
    url: &str,
    request: impl Future<Output = Result<T, String>>,
) -> Result<T, String> {
    tokio::time::timeout(Duration::from_secs(REQUEST_SECS), request)
        .await
        .unwrap_or_else(|_| {
            Err(format!(
                "{url} did not answer within {REQUEST_SECS} seconds"
            ))
        })
}

fn form_headers() -> Vec<(&'static str, String)> {
    vec![
        ("content-type", "application/x-www-form-urlencoded".into()),
        ("accept", "application/json".into()),
    ]
}

/// A form body; fields left out are not sent.
fn form_body(fields: &[(&str, Option<&str>)]) -> String {
    let mut body = url::form_urlencoded::Serializer::new(String::new());
    for (key, value) in fields {
        if let Some(value) = value {
            body.append_pair(key, value);
        }
    }
    body.finish()
}

/// A JSON object out of a body; none when the body holds none.
pub fn json_object(body: &str) -> Option<Map<String, Value>> {
    match serde_json::from_str::<Value>(body) {
        Ok(Value::Object(map)) => Some(map),
        _ => None,
    }
}

/// A lifetime in seconds as a server sends it, a number or a string of
/// digits; none when it is neither or not above zero.
fn seconds(value: Option<&Value>) -> Option<f64> {
    let n = match value? {
        Value::Number(n) => n.as_f64()?,
        Value::String(s) => s.trim().parse::<f64>().ok()?,
        _ => return None,
    };
    (n.is_finite() && n > 0.0).then_some(n)
}

fn random_base64url(len: usize) -> String {
    let mut bytes = vec![0u8; len];
    getrandom::fill(&mut bytes).expect("the system's random source answers");
    URL_SAFE_NO_PAD.encode(bytes)
}

/// A PKCE verifier with its S256 challenge, and a state value.
pub struct Pkce {
    pub verifier: String,
    pub challenge: String,
    pub state: String,
}

pub fn pkce() -> Pkce {
    let verifier = random_base64url(32);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    Pkce {
        verifier,
        challenge,
        state: random_base64url(16),
    }
}

/// The authorization address of a code grant with PKCE: the server's own
/// extra fields first, then the protocol's.
pub struct AuthorizationRequest<'a> {
    pub client_id: &'a str,
    pub redirect_uri: &'a str,
    pub challenge: &'a str,
    pub state: &'a str,
    pub resource: Option<&'a str>,
    pub scope: Option<&'a str>,
    pub params: &'a [(String, String)],
}

/// Sets a search parameter as `URLSearchParams.set` does: the first of its
/// name takes the value in place, and the others go.
fn set_param(url: &mut Url, key: &str, value: &str) {
    let mut pairs: Vec<(String, String)> = url
        .query_pairs()
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect();
    let mut placed = false;
    pairs.retain_mut(|(k, v)| {
        if k != key {
            return true;
        }
        if placed {
            return false;
        }
        placed = true;
        *v = value.to_string();
        true
    });
    if !placed {
        pairs.push((key.to_string(), value.to_string()));
    }
    url.query_pairs_mut().clear().extend_pairs(pairs);
}

pub fn authorization_url(
    endpoint: &str,
    request: &AuthorizationRequest<'_>,
) -> Result<String, String> {
    let mut url = Url::parse(endpoint).map_err(|_| format!("{endpoint} is not a URL"))?;
    for (key, value) in request.params {
        set_param(&mut url, key, value);
    }
    set_param(&mut url, "response_type", "code");
    set_param(&mut url, "client_id", request.client_id);
    set_param(&mut url, "redirect_uri", request.redirect_uri);
    set_param(&mut url, "code_challenge", request.challenge);
    set_param(&mut url, "code_challenge_method", "S256");
    set_param(&mut url, "state", request.state);
    if let Some(resource) = request.resource.filter(|r| !r.is_empty()) {
        set_param(&mut url, "resource", resource);
    }
    if let Some(scope) = request.scope.filter(|s| !s.is_empty()) {
        set_param(&mut url, "scope", scope);
    }
    Ok(url.to_string())
}

/// Checks the redirect address of a loopback grant: plain http on this
/// computer's own address.
pub fn loopback_redirect(redirect_uri: &str) -> Result<(), String> {
    let fits = Url::parse(redirect_uri).is_ok_and(|url| {
        url.scheme() == "http" && matches!(url.host_str(), Some("127.0.0.1" | "localhost"))
    });
    if fits {
        Ok(())
    } else {
        Err("the redirect must be http://127.0.0.1:<port> or http://localhost:<port>".into())
    }
}

/// What the browser brought back to a loopback listener.
#[derive(Debug, Clone, Default)]
pub struct Callback {
    pub code: Option<String>,
    pub state: Option<String>,
    pub iss: Option<String>,
    pub error: Option<String>,
}

impl Callback {
    /// The string fields of a request body.
    pub fn of(body: &Value) -> Callback {
        let field = |name: &str| body.get(name).and_then(Value::as_str).map(str::to_string);
        Callback {
            code: field("code"),
            state: field("state"),
            iss: field("iss"),
            error: field("error"),
        }
    }
}

/// The origin of an address as the URL standard serializes it.
fn origin_of(address: &str) -> Option<String> {
    Url::parse(address)
        .ok()
        .map(|url| url.origin().ascii_serialization())
}

/// The code of what the browser brought back, once the service's error,
/// the state and the RFC 9207 issuer are checked.
pub fn callback_code(callback: &Callback, state: &str, issuer: &str) -> Result<String, String> {
    if let Some(error) = callback.error.as_deref().filter(|e| !e.is_empty()) {
        return Err(format!("{issuer} answered {error}"));
    }
    let Some(code) = callback.code.clone().filter(|c| !c.is_empty()) else {
        return Err("the sign-in page came back without a code".into());
    };
    if callback.state.as_deref() != Some(state) {
        return Err("the callback state did not match".into());
    }
    if let Some(iss) = callback.iss.as_deref().filter(|i| !i.is_empty())
        && origin_of(iss) != origin_of(issuer)
    {
        return Err("the callback issuer did not match".into());
    }
    Ok(code)
}

/// The JSON object an address answers; none when the answer is outside
/// 2xx or holds none. A request that fails fails with its reason.
pub async fn json_at(fetch: &OAuthFetch, url: &str) -> Result<Option<Map<String, Value>>, String> {
    let answer = fetch(
        url.to_string(),
        Request {
            method: "GET",
            headers: vec![("accept", "application/json".into())],
            body: None,
        },
    )
    .await?;
    Ok(if ok(answer.status) {
        json_object(&answer.body)
    } else {
        None
    })
}

/// RFC 8414 metadata of an issuer, else its OIDC discovery document; none
/// when it publishes neither.
pub async fn issuer_metadata(
    fetch: &OAuthFetch,
    issuer: &str,
) -> Result<Option<IssuerMetadata>, String> {
    let url = Url::parse(issuer).map_err(|_| format!("{issuer} is not a URL"))?;
    let origin = url.origin().ascii_serialization();
    let path = if url.path() == "/" { "" } else { url.path() };
    for address in [
        format!("{origin}/.well-known/oauth-authorization-server{path}"),
        format!("{origin}{path}/.well-known/openid-configuration"),
    ] {
        if let Some(found) = json_at(fetch, &address).await? {
            return Ok(Some(
                serde_json::from_value(Value::Object(found)).unwrap_or_default(),
            ));
        }
    }
    Ok(None)
}

/// Which grant a registered client is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GrantKind {
    Device,
    Loopback,
}

/// RFC 7591 registration of a public (PKCE) client; none when the server
/// answers without one. A request that fails fails with its reason.
pub async fn register_client(
    fetch: &OAuthFetch,
    endpoint: &str,
    name: &str,
    redirect_uri: Option<&str>,
    grant: GrantKind,
) -> Result<Option<String>, String> {
    let mut body = Map::new();
    body.insert("client_name".into(), json!(name));
    if let Some(redirect_uri) = redirect_uri {
        body.insert("redirect_uris".into(), json!([redirect_uri]));
    }
    body.insert("token_endpoint_auth_method".into(), json!("none"));
    body.insert(
        "grant_types".into(),
        match grant {
            GrantKind::Device => json!([DEVICE_GRANT, "refresh_token"]),
            GrantKind::Loopback => json!(["authorization_code", "refresh_token"]),
        },
    );
    if grant == GrantKind::Loopback {
        body.insert("response_types".into(), json!(["code"]));
    }
    let answer = fetch(
        endpoint.to_string(),
        Request {
            method: "POST",
            headers: vec![("content-type", "application/json".into())],
            body: Some(toolkit::js::stringify(&Value::Object(body))),
        },
    )
    .await?;
    Ok(if ok(answer.status) {
        json_object(&answer.body).and_then(|o| {
            o.get("client_id")
                .and_then(Value::as_str)
                .map(str::to_string)
        })
    } else {
        None
    })
}

/// What the token endpoint answered: the grant, or the status and the
/// error the server named.
pub struct TokenAnswer {
    pub status: u16,
    pub grant: Option<Grant>,
    pub error: Option<String>,
}

/// One request at the token endpoint; fields left out are not sent.
pub async fn token_request(
    fetch: &OAuthFetch,
    endpoint: &str,
    fields: &[(&str, Option<&str>)],
) -> Result<TokenAnswer, String> {
    let answer = fetch(
        endpoint.to_string(),
        Request {
            method: "POST",
            headers: form_headers(),
            body: Some(form_body(fields)),
        },
    )
    .await?;
    let body = json_object(&answer.body).unwrap_or_default();
    let error = body
        .get("error")
        .and_then(Value::as_str)
        .map(str::to_string);
    let access = body.get("access_token").and_then(Value::as_str);
    let (true, Some(access)) = (ok(answer.status), access) else {
        return Ok(TokenAnswer {
            status: answer.status,
            grant: None,
            error,
        });
    };
    Ok(TokenAnswer {
        status: answer.status,
        grant: Some(Grant {
            access_token: access.to_string(),
            refresh_token: body
                .get("refresh_token")
                .and_then(Value::as_str)
                .map(str::to_string),
            expires_in_ms: seconds(body.get("expires_in")).map(|s| s * 1000.0),
            scope: body
                .get("scope")
                .and_then(Value::as_str)
                .map(str::to_string),
        }),
        error,
    })
}

/// The token endpoint's refusal in words.
pub fn refused_words(answer: &TokenAnswer) -> String {
    match &answer.error {
        Some(error) => format!("the token endpoint answered {error}"),
        None if ok(answer.status) => "the token endpoint returned no access token".into(),
        None => format!("the token endpoint answered {}", answer.status),
    }
}

/// The device authorization grant's first step: a code for the person to
/// enter at the verification address, which the caller checks against its
/// own address rules.
pub async fn device_code(
    fetch: &OAuthFetch,
    endpoint: &str,
    fields: &[(&str, Option<&str>)],
) -> Result<DeviceCode, String> {
    let answer = fetch(
        endpoint.to_string(),
        Request {
            method: "POST",
            headers: form_headers(),
            body: Some(form_body(fields)),
        },
    )
    .await?;
    if !ok(answer.status) {
        return Err(format!(
            "the device authorization endpoint answered {}",
            answer.status
        ));
    }
    let device = json_object(&answer.body).unwrap_or_default();
    let text = |key: &str| {
        device
            .get(key)
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
    };
    let (Some(device_code), Some(user_code), Some(verification_uri)) = (
        text("device_code"),
        text("user_code"),
        text("verification_uri"),
    ) else {
        return Err("the device authorization endpoint answered without a code".into());
    };
    let Some(lifetime) = seconds(device.get("expires_in")) else {
        return Err(
            "the device authorization endpoint answered without the lifetime of the code".into(),
        );
    };
    Ok(DeviceCode {
        device_code,
        user_code,
        verification_uri: text("verification_uri_complete").unwrap_or(verification_uri),
        interval_ms: device
            .get("interval")
            .and_then(Value::as_f64)
            .map_or(DEVICE_POLL_MS, |s| (s * 1000.0) as i64),
        deadline: now_ms() + (lifetime * 1000.0) as i64,
    })
}

/// How the device grant's wait ended.
pub enum Polled {
    Granted(Grant),
    Ended(String),
}

/// The device grant's wait for the person: `card` raises the card that
/// shows the code, with the signal that closes it. Turning the card down,
/// or the caller's signal, stops the poll; the card closes when the poll
/// ends. A grant that lands after a stop ends the wait as stopped.
pub async fn device_grant<C, F>(
    fetch: &OAuthFetch,
    endpoint: &str,
    code: &DeviceCode,
    fields: &[(&str, Option<&str>)],
    card: C,
    signal: &CancellationToken,
) -> Polled
where
    C: FnOnce(CancellationToken) -> F,
    F: Future<Output = bool>,
{
    let until = signal.child_token();
    let asked = card(until.clone());
    tokio::pin!(asked);
    let poll = poll_device(fetch, endpoint, code, fields, &until);
    tokio::pin!(poll);
    let mut open = true;
    let polled = loop {
        tokio::select! {
            polled = &mut poll => break polled,
            allowed = &mut asked, if open => {
                open = false;
                if !allowed {
                    until.cancel();
                }
            }
        }
    };
    let stopped = until.is_cancelled();
    until.cancel();
    if stopped {
        Polled::Ended("the device grant was stopped".into())
    } else {
        polled
    }
}

/// Polls the token endpoint until the person approved the code: the
/// grant, or the words for why it ended. The signal stops the poll.
async fn poll_device(
    fetch: &OAuthFetch,
    endpoint: &str,
    code: &DeviceCode,
    fields: &[(&str, Option<&str>)],
    signal: &CancellationToken,
) -> Polled {
    let mut wait = code.interval_ms;
    let mut all: Vec<(&str, Option<&str>)> = fields.to_vec();
    all.push(("grant_type", Some(DEVICE_GRANT)));
    all.push(("device_code", Some(code.device_code.as_str())));
    while now_ms() < code.deadline {
        tokio::select! {
            () = tokio::time::sleep(Duration::from_millis(wait.max(0) as u64)) => {}
            () = signal.cancelled() => {}
        }
        if signal.is_cancelled() {
            return Polled::Ended("the device grant was stopped".into());
        }
        let Ok(answer) = token_request(fetch, endpoint, &all).await else {
            continue;
        };
        if let Some(grant) = answer.grant {
            return Polled::Granted(grant);
        }
        match answer.error.as_deref() {
            Some("slow_down") => wait += 5_000,
            Some("authorization_pending") => {}
            other => {
                return Polled::Ended(format!(
                    "the device grant ended: {}",
                    other.map_or_else(|| answer.status.to_string(), str::to_string)
                ));
            }
        }
    }
    Polled::Ended("the device grant expired before the person approved it".into())
}

/// A grant kept under one keychain account, with what its refresh needs;
/// `extra` holds what its owner keeps beside it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeptGrant {
    pub access_token: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub refresh_token: Option<String>,
    /// Epoch ms of the grant.
    pub issued_at: JsNumber,
    /// Absent when the server named no lifetime.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub expires_in_ms: Option<JsNumber>,
    pub token_endpoint: String,
    /// The RFC 7009 endpoint the issuer's metadata names.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub revocation_endpoint: Option<String>,
    pub client_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub client_secret: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resource: Option<String>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

impl KeptGrant {
    /// A kept grant of fresh tokens, with what its refresh needs.
    pub fn fresh(grant: &Grant, token_endpoint: &str, client_id: &str) -> KeptGrant {
        KeptGrant {
            access_token: grant.access_token.clone(),
            refresh_token: grant.refresh_token.clone(),
            issued_at: JsNumber(now_ms() as f64),
            expires_in_ms: grant.expires_in_ms.map(JsNumber),
            token_endpoint: token_endpoint.to_string(),
            revocation_endpoint: None,
            client_id: client_id.to_string(),
            client_secret: None,
            resource: None,
            extra: Map::new(),
        }
    }

    /// The same grant with the tokens a refresh issued; a refresh token or
    /// a lifetime the answer leaves out stays as it was.
    fn renewed(&self, grant: &Grant) -> KeptGrant {
        KeptGrant {
            access_token: grant.access_token.clone(),
            refresh_token: grant
                .refresh_token
                .clone()
                .or_else(|| self.refresh_token.clone()),
            issued_at: JsNumber(now_ms() as f64),
            expires_in_ms: grant.expires_in_ms.map(JsNumber).or(self.expires_in_ms),
            ..self.clone()
        }
    }
}

/// What a refresh's grant changes in a kept grant beyond the tokens.
pub type Renewed = Arc<dyn Fn(KeptGrant, &Grant) -> KeptGrant + Send + Sync>;

type Refreshing = Shared<BoxFuture<'static, Option<KeptGrant>>>;

/// Grants kept in a keychain, one per account. A token past half its
/// lifetime is refreshed by one request that every caller waits on, so a
/// rotating refresh token is spent once; the refresh ends its own entry,
/// also when the caller that started it is gone. The answer is written
/// only while the account still holds the refresh token the request spent,
/// so a sign-out or a new sign-in during the request stands.
pub struct KeptGrants {
    secrets: Arc<KeychainStore>,
    renewed: Renewed,
    /// The refresh in flight of each account, by its number.
    refreshing: Mutex<HashMap<String, (u64, Refreshing)>>,
    next: AtomicU64,
}

/// A note about one account, in words.
pub type Note = Arc<dyn Fn(String) + Send + Sync>;

impl KeptGrants {
    pub fn new(secrets: Arc<KeychainStore>, renewed: Renewed) -> Arc<KeptGrants> {
        Arc::new(KeptGrants {
            secrets,
            renewed,
            refreshing: Mutex::new(HashMap::new()),
            next: AtomicU64::new(0),
        })
    }

    pub fn get(&self, account: &str) -> Option<KeptGrant> {
        let raw = self.secrets.get(account).ok().flatten()?;
        serde_json::from_str(&raw).ok()
    }

    pub fn keep(&self, account: &str, grant: &KeptGrant) -> Result<(), String> {
        let text = serde_json::to_string(grant).map_err(|e| e.to_string())?;
        self.secrets.set(account, &text).map_err(|e| e.to_string())
    }

    /// Whether the account holds no grant that serves: none at all, or one
    /// past its lifetime with no refresh token.
    pub fn lapsed(&self, account: &str) -> bool {
        self.get(account).is_none_or(|grant| {
            grant.refresh_token.is_none()
                && grant
                    .expires_in_ms
                    .is_some_and(|lifetime| now_ms() as f64 > grant.issued_at.0 + lifetime.0)
        })
    }

    pub fn forget(&self, account: &str) -> Result<(), String> {
        self.secrets
            .delete(account)
            .map_err(|e| format!("the keychain did not let go of the sign-in ({e})"))
    }

    /// The accounts under a prefix.
    pub fn accounts(&self, prefix: &str) -> Vec<String> {
        self.secrets.accounts(prefix).unwrap_or_default()
    }

    fn running(&self, account: &str) -> Option<Refreshing> {
        self.refreshing
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(account)
            .map(|(_, running)| running.clone())
    }

    /// Forgets the account's grant once a refresh in flight settled, then
    /// revokes it at the endpoint its issuer names (RFC 7009): the refresh
    /// token when the grant holds one, else the access token, with the
    /// client's credentials as the token request sends them. None once the
    /// service confirmed it, or when the issuer names no endpoint, and the
    /// keychain let go of the grant; else the words that the keychain kept
    /// it or that `service` may still hold the access.
    pub async fn logout(&self, account: &str, fetch: &OAuthFetch, service: &str) -> Option<String> {
        if let Some(running) = self.running(account) {
            running.await;
        }
        let held = self.get(account);
        let kept = self.forget(account).err();
        let Some(held) = held else {
            return kept;
        };
        let Some(endpoint) = held.revocation_endpoint.clone() else {
            return kept;
        };
        let token_type = if held.refresh_token.is_some() {
            "refresh_token"
        } else {
            "access_token"
        };
        let token = held.refresh_token.as_deref().unwrap_or(&held.access_token);
        let sent = fetch(
            endpoint,
            Request {
                method: "POST",
                headers: form_headers(),
                body: Some(form_body(&[
                    ("token", Some(token)),
                    ("token_type_hint", Some(token_type)),
                    ("client_id", Some(&held.client_id)),
                    ("client_secret", held.client_secret.as_deref()),
                ])),
            },
        )
        .await;
        let reason = match sent {
            Ok(answer) if ok(answer.status) => return kept,
            Ok(answer) => format!(
                "it answered {}",
                json_object(&answer.body)
                    .and_then(|o| o.get("error").and_then(Value::as_str).map(str::to_string))
                    .unwrap_or_else(|| answer.status.to_string())
            ),
            Err(words) => words,
        };
        let forgot = if kept.is_some() {
            "The keychain kept the sign-in on this computer"
        } else {
            "Hearthscale forgot the sign-in"
        };
        Some(format!(
            "{forgot}, but {service} did not confirm that it ended the access ({reason}). The service may still hold the access until it is ended on its own account page."
        ))
    }

    /// The access token, refreshed past half its lifetime; none when none
    /// is held or it expired beyond a refresh. `note` takes the words of a
    /// refresh that failed.
    pub async fn token(
        self: &Arc<Self>,
        account: &str,
        fetch: OAuthFetch,
        note: Note,
    ) -> Option<String> {
        let mut held = self.get(account);
        if let Some(grant) = &held
            && grant.refresh_token.is_some()
            && let Some(lifetime) = grant.expires_in_ms
            && now_ms() as f64 > grant.issued_at.0 + lifetime.0 / 2.0
        {
            held = self.refresh(account, grant.clone(), fetch, note).await;
        }
        let held = held?;
        match held.expires_in_ms {
            Some(lifetime) if now_ms() as f64 > held.issued_at.0 + lifetime.0 => None,
            _ => Some(held.access_token),
        }
    }

    /// What the account holds once the refresh settled. A refresh token the
    /// server refuses as `invalid_grant` is dropped, so it is not sent
    /// again: the access token serves until it expires, and then the
    /// account needs a new sign-in.
    async fn refresh(
        self: &Arc<Self>,
        account: &str,
        held: KeptGrant,
        fetch: OAuthFetch,
        note: Note,
    ) -> Option<KeptGrant> {
        let shared = {
            let mut refreshing = self
                .refreshing
                .lock()
                .unwrap_or_else(PoisonError::into_inner);
            if let Some((_, running)) = refreshing.get(account) {
                running.clone()
            } else {
                let me = self.clone();
                let name = account.to_string();
                let work = async move {
                    let spent = held.refresh_token.clone();
                    let answer = token_request(
                        &fetch,
                        &held.token_endpoint,
                        &[
                            ("grant_type", Some("refresh_token")),
                            ("refresh_token", spent.as_deref()),
                            ("client_id", Some(&held.client_id)),
                            ("client_secret", held.client_secret.as_deref()),
                            ("resource", held.resource.as_deref()),
                        ],
                    )
                    .await;
                    let current = me.get(&name);
                    let words = match answer {
                        Ok(answer) => match &answer.grant {
                            Some(grant) => {
                                let Some(current) = current.filter(|c| c.refresh_token == spent)
                                else {
                                    return me.get(&name);
                                };
                                let next = (me.renewed)(current.renewed(grant), grant);
                                let _ = me.keep(&name, &next);
                                return Some(next);
                            }
                            None => {
                                if answer.error.as_deref() == Some("invalid_grant")
                                    && let Some(mut current) =
                                        current.filter(|c| c.refresh_token == spent)
                                {
                                    current.refresh_token = None;
                                    let _ = me.keep(&name, &current);
                                }
                                refused_words(&answer)
                            }
                        },
                        Err(words) => words,
                    };
                    note(format!(
                        "the refresh at {} failed: {words}",
                        held.token_endpoint
                    ));
                    me.get(&name)
                };
                let number = self.next.fetch_add(1, Ordering::Relaxed);
                let me = self.clone();
                let name = account.to_string();
                let ending: BoxFuture<'static, Option<KeptGrant>> = Box::pin(async move {
                    let settled = work.await;
                    let mut refreshing =
                        me.refreshing.lock().unwrap_or_else(PoisonError::into_inner);
                    if refreshing
                        .get(&name)
                        .is_some_and(|(running, _)| *running == number)
                    {
                        refreshing.remove(&name);
                    }
                    settled
                });
                let shared = ending.shared();
                refreshing.insert(account.to_string(), (number, shared.clone()));
                shared
            }
        };
        shared.await
    }
}
