//! The sign-ins the platform runs for an app: those of its own remote MCP
//! servers, kept in the apps' keychain under `app:<id>/login/<issuer>`, and
//! those of the person's OAuth accounts for it, kept under the key the
//! accounts name. The daemon runs the grant, keeps the tokens, refreshes
//! them past half their lifetime, and hands out only the access token.
//! Every request goes through the app's relay, and every endpoint must be a
//! host the sign-in may reach. A card names the page the person signs in at
//! and the scopes before anything opens. With the loopback grant, the
//! window that answers the card opens the listener and the browser, and
//! the daemon redeems the code with the verifier that never leaves it; with
//! the device grant, the card shows the code and the address, and the
//! daemon polls until the person has approved it. A sign-out revokes the
//! tokens where the issuer's metadata names a revocation endpoint, and
//! forgets them either way.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, Weak};

use authority::log::AuthorityLog;
use authority::principals::Refusal;
use authority::secrets::KeychainStore;
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use chrono::{DateTime, SecondsFormat};
use consent::asks::{AnswerError, Asks};
use contract::authority::AuthorityAct;
use contract::connectors::AppSignIn;
use contract::principal::PrincipalRef;
use contract::relay::FetchParams;
use contract::session::{AskAnswer, AskFacts, AskKind, AskOption, CoreAskKind};
use contract::surface::ErrorCode;
use fence::hosts::{allows, bare, is_loopback_name};
use fence::relay::{Reach, Relay};
use indexmap::IndexMap;
use jshost::channel::AppCard;
use jshost::logins::{LoginAsk, LoginCaller};
use ports::{Log, LogLevel};
use serde_json::{Value, json};
use tokio::sync::oneshot;
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;
use toolkit::locked;
use url::Url;
use uuid::Uuid;

use super::steps::{
    Answer, AuthorizationRequest, Callback, Grant, GrantKind, KeptGrant, KeptGrants, LOGIN_TTL,
    Note, OAuthFetch, Polled, Request, authorization_url, callback_code, device_code, device_grant,
    issuer_metadata, loopback_redirect, pkce, refused_words, register_client, token_request,
    within_limit,
};
use crate::server::BoxFuture;

/// The authorization-address fields the protocol sets itself.
const PROTOCOL_PARAMS: [&str; 8] = [
    "response_type",
    "client_id",
    "redirect_uri",
    "code_challenge",
    "code_challenge_method",
    "state",
    "scope",
    "resource",
];

/// What a sign-in asks for, checked field by field.
#[derive(Debug, Clone)]
struct OAuthLogin {
    issuer: String,
    client_id: Option<String>,
    client_secret: Option<String>,
    scopes: Option<Vec<String>>,
    resource: Option<String>,
    endpoints: Option<Endpoints>,
    device: bool,
    params: Vec<(String, String)>,
    /// The keychain account the grant is kept under.
    kept_as: String,
}

#[derive(Debug, Clone, Default)]
struct Endpoints {
    authorization: Option<String>,
    token: String,
    device: Option<String>,
    registration: Option<String>,
    revocation: Option<String>,
}

struct Started {
    redirect_uri: String,
    client_id: String,
    by: PrincipalRef,
}

/// A loopback sign-in that waits for a window: the card first, then the
/// window's start, then the browser's callback.
struct Pending {
    caller: LoginCaller,
    request: OAuthLogin,
    endpoints: Endpoints,
    verifier: String,
    challenge: String,
    state: String,
    started: Option<Started>,
    settle: Option<oneshot::Sender<bool>>,
    /// Ends the wait for the browser once the window started.
    timer: Option<JoinHandle<()>>,
}

impl Pending {
    fn settle(&mut self, landed: bool) {
        if let Some(settle) = self.settle.take() {
            let _ = settle.send(landed);
        }
    }
}

pub struct AppLoginsOptions {
    pub secrets: Arc<KeychainStore>,
    pub relay: Arc<Relay>,
    pub asks: Arc<Asks>,
    pub authority: Arc<AuthorityLog>,
    pub log: Arc<dyn Log>,
}

pub struct AppLogins {
    options: AppLoginsOptions,
    pending: Mutex<HashMap<String, Pending>>,
    /// One sign-in at a time per keychain account.
    running: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
    grants: Arc<KeptGrants>,
    me: Weak<AppLogins>,
}

fn account(app: &str, issuer: &str) -> String {
    format!("app:{app}/login/{issuer}")
}

/// The scopes a grant covers: the ones the service names, split at spaces
/// and at the commas some services put between them, else the ones asked
/// for.
fn granted_scopes(grant: &Grant, asked: &[String]) -> Vec<String> {
    match &grant.scope {
        Some(scope) => scope
            .split(|c: char| c.is_whitespace() || c == ',')
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .collect(),
        None => asked.to_vec(),
    }
}

fn strings(value: Option<&Value>) -> Vec<String> {
    value
        .and_then(Value::as_array)
        .map(|v| {
            v.iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default()
}

fn is_loopback_url(address: &str) -> bool {
    Url::parse(address).is_ok_and(|url| url.host_str().is_some_and(is_loopback_name))
}

/// An address a sign-in may name: https, or http on this computer.
fn secure(address: &str) -> Result<Url, String> {
    let url = Url::parse(address).map_err(|_| format!("{address} is not an https address"))?;
    if url.scheme() != "https" && !(url.scheme() == "http" && is_loopback_url(address)) {
        return Err(format!("{address} is not an https address"));
    }
    Ok(url)
}

/// The host of an address with its port, as the URL standard names it.
fn host_of(url: &Url) -> String {
    match url.port() {
        Some(port) => format!("{}:{port}", url.host_str().unwrap_or_default()),
        None => url.host_str().unwrap_or_default().to_string(),
    }
}

/// Whether the app may reach the host of an address.
fn may_reach(hosts: &[String], url: &Url) -> bool {
    let port = url.port_or_known_default().unwrap_or(80);
    allows(hosts, bare(url.host_str().unwrap_or_default()), port)
}

/// An endpoint the sign-in may use: a secure address at a host the app may
/// reach.
fn reachable(caller: &LoginCaller, address: &str) -> Result<(), String> {
    let url = secure(address)?;
    if !may_reach(&caller.hosts, &url) {
        return Err(format!(
            "{} is not a host {} may reach; name it in environment.network",
            host_of(&url),
            caller.name
        ));
    }
    Ok(())
}

/// An address the request names: a URL without a fragment.
fn address(value: Option<&Value>, name: &str) -> Result<String, String> {
    let text = value
        .and_then(Value::as_str)
        .ok_or_else(|| format!("\"{name}\" is a URL"))?;
    let url = Url::parse(text).map_err(|_| format!("\"{name}\" is a URL"))?;
    if url.fragment().is_some_and(|f| !f.is_empty()) {
        return Err(format!("\"{name}\" carries no fragment"));
    }
    Ok(text.to_string())
}

/// The request as its caller built it, checked field by field.
fn parse_login(raw: &Value, kept_as: impl FnOnce(&str) -> String) -> Result<OAuthLogin, String> {
    let Some(p) = raw.as_object() else {
        return Err("params is an object".into());
    };
    let issuer = address(p.get("issuer"), "issuer")?;
    if secure(&issuer)?.query().is_some_and(|q| !q.is_empty()) {
        return Err("\"issuer\" carries no query".into());
    }
    let text = |name: &str| -> Result<Option<String>, String> {
        match p.get(name) {
            None => Ok(None),
            Some(Value::String(s)) if !s.is_empty() => Ok(Some(s.clone())),
            Some(_) => Err(format!("\"{name}\" is a non-empty string")),
        }
    };
    let client_id = text("clientId")?;
    let client_secret = text("clientSecret")?;
    let scopes = match p.get("scopes") {
        None => None,
        Some(Value::Array(items))
            if items.iter().all(|s| {
                s.as_str()
                    .is_some_and(|s| !s.is_empty() && !s.chars().any(char::is_whitespace))
            }) =>
        {
            Some(strings(p.get("scopes")))
        }
        Some(_) => return Err("\"scopes\" is a list of scope names".into()),
    };
    let resource = match p.get("resource") {
        None => None,
        Some(value) => Some(address(Some(value), "resource")?),
    };
    let endpoints = match p.get("endpoints") {
        None => None,
        Some(Value::Object(e)) => Some(Endpoints {
            token: address(e.get("token"), "endpoints.token")?,
            authorization: match e.get("authorization") {
                None => None,
                Some(v) => Some(address(Some(v), "endpoints.authorization")?),
            },
            device: match e.get("device") {
                None => None,
                Some(v) => Some(address(Some(v), "endpoints.device")?),
            },
            registration: None,
            revocation: match e.get("revocation") {
                None => None,
                Some(v) => Some(address(Some(v), "endpoints.revocation")?),
            },
        }),
        Some(_) => return Err("\"endpoints\" is an object".into()),
    };
    let device = match p.get("grant") {
        None => false,
        Some(Value::String(g)) if g == "loopback" => false,
        Some(Value::String(g)) if g == "device" => true,
        Some(_) => return Err("\"grant\" is \"loopback\" or \"device\"".into()),
    };
    let params = match p.get("params") {
        None => Vec::new(),
        Some(Value::Object(entries)) if entries.values().all(Value::is_string) => {
            if let Some((taken, _)) = entries
                .iter()
                .find(|(k, _)| PROTOCOL_PARAMS.contains(&k.as_str()))
            {
                return Err(format!(
                    "\"params\" may not set {taken}, which the sign-in sets itself"
                ));
            }
            entries
                .iter()
                .map(|(k, v)| (k.clone(), v.as_str().unwrap_or_default().to_string()))
                .collect()
        }
        Some(_) => return Err("\"params\" maps names to strings".into()),
    };
    Ok(OAuthLogin {
        kept_as: kept_as(&issuer),
        issuer,
        client_id,
        client_secret,
        scopes,
        resource,
        endpoints,
        device,
        params,
    })
}

impl AppLogins {
    pub fn new(options: AppLoginsOptions) -> Arc<AppLogins> {
        let grants = KeptGrants::new(
            options.secrets.clone(),
            Arc::new(|mut next: KeptGrant, grant: &Grant| {
                let held = strings(next.extra.get("scopes"));
                next.extra
                    .insert("scopes".into(), json!(granted_scopes(grant, &held)));
                next
            }),
        );
        Arc::new_cyclic(|me| AppLogins {
            options,
            pending: Mutex::new(HashMap::new()),
            running: Mutex::new(HashMap::new()),
            grants,
            me: me.clone(),
        })
    }

    fn note(&self, app: &str, message: &str) {
        self.options
            .log
            .write(&format!("app:{app}"), LogLevel::Info, message);
    }

    fn noter(&self, app: &str) -> Note {
        let log = self.options.log.clone();
        let source = format!("app:{app}");
        Arc::new(move |message| log.write(&source, LogLevel::Info, &message))
    }

    /// True once a token for the issuer covers the scopes: at once when one
    /// is held, else after the card and the grant. The signal ends the wait
    /// with false.
    pub async fn sign_in(
        &self,
        caller: LoginCaller,
        raw: &Value,
        ask: &dyn LoginAsk,
        signal: CancellationToken,
    ) -> Result<bool, String> {
        let request = parse_login(raw, |issuer| account(&caller.app, issuer))?;
        self.sign_in_keyed(caller, request, ask, signal).await
    }

    /// A sign-in as `sign_in` makes it, its grant kept under `kept_as`, a
    /// key no other sign-in waits on, rather than under the app and the
    /// issuer: an OAuth account's sign-in for one app, which its caller
    /// then keeps under the account.
    pub async fn sign_in_as(
        &self,
        caller: LoginCaller,
        raw: &Value,
        kept_as: String,
        ask: &dyn LoginAsk,
        signal: CancellationToken,
    ) -> Result<bool, String> {
        let key = kept_as.clone();
        let request = parse_login(raw, |_| kept_as)?;
        let signed = self.sign_in_keyed(caller, request, ask, signal).await;
        locked(&self.running).remove(&key);
        signed
    }

    async fn sign_in_keyed(
        &self,
        caller: LoginCaller,
        request: OAuthLogin,
        ask: &dyn LoginAsk,
        signal: CancellationToken,
    ) -> Result<bool, String> {
        let one = locked(&self.running)
            .entry(request.kept_as.clone())
            .or_insert_with(|| Arc::new(tokio::sync::Mutex::new(())))
            .clone();
        let _held = tokio::select! {
            held = one.lock() => held,
            () = signal.cancelled() => return Ok(false),
        };
        if self.covered(&caller, &request).await {
            return Ok(true);
        }
        self.run(caller, request, ask, signal).await
    }

    /// The access token for the issuer, refreshed past half its lifetime;
    /// none when none is held or it expired beyond a refresh.
    pub async fn access_token(&self, app: &str, hosts: &[String], issuer: &str) -> Option<String> {
        self.token_at(&account(app, issuer), app, hosts).await
    }

    /// The access token kept under a keychain account, refreshed through
    /// the app's relay past half its lifetime; none when none is held or
    /// it expired beyond a refresh.
    pub async fn token_at(&self, key: &str, app: &str, hosts: &[String]) -> Option<String> {
        self.grants
            .token(key, self.via(app, hosts), self.noter(app))
            .await
    }

    /// Whether the keychain account holds no grant that serves.
    pub fn lapsed(&self, key: &str) -> bool {
        self.grants.lapsed(key)
    }

    /// Forgets the grant kept under a keychain account here alone; the
    /// service keeps it.
    pub fn drop_kept(&self, key: &str) -> Result<(), String> {
        self.grants.forget(key)
    }

    /// Keeps the grant held under one keychain account under another.
    pub fn move_kept(&self, from: &str, to: &str) -> Result<(), String> {
        let held = self
            .grants
            .get(from)
            .ok_or_else(|| format!("no grant is kept under {from}"))?;
        self.grants.keep(to, &held)?;
        self.grants.forget(from)
    }

    /// Forgets the grant kept under a keychain account, revoked at its
    /// service through the app's relay; the words when the service may
    /// still hold the access.
    pub async fn forget_at(
        &self,
        key: &str,
        app: &str,
        hosts: &[String],
        service: &str,
    ) -> Option<String> {
        self.grants
            .logout(key, &self.via(app, hosts), service)
            .await
    }

    /// Forgets the app's tokens for the issuer, revoked at the service where
    /// its metadata names a revocation endpoint; the answer is the words
    /// when the service may still hold the access.
    pub async fn sign_out(
        &self,
        caller: &LoginCaller,
        issuer: &str,
        by: PrincipalRef,
    ) -> Option<String> {
        let key = account(&caller.app, issuer);
        self.grants.get(&key)?;
        let via = self.via(&caller.app, &caller.hosts);
        let log = self.options.log.clone();
        let hosts = caller.hosts.clone();
        let (app, name) = (caller.app.clone(), caller.name.clone());
        let checked: OAuthFetch = Arc::new(move |url: String, init: Request| {
            let via = via.clone();
            let log = log.clone();
            let hosts = hosts.clone();
            let (app, name) = (app.clone(), name.clone());
            Box::pin(async move {
                let target = secure(&url)?;
                if !may_reach(&hosts, &target) {
                    log.write(
                        &format!("app:{app}"),
                        LogLevel::Info,
                        &format!(
                            "the revocation endpoint {} is not in environment.network, so the revoke was not sent",
                            host_of(&target)
                        ),
                    );
                    return Err(format!("{name} may not reach {}", host_of(&target)));
                }
                via(url, init).await
            })
        });
        let service = Url::parse(issuer).map(|u| host_of(&u)).unwrap_or_default();
        let words = self.grants.logout(&key, &checked, &service).await;
        self.append(
            by,
            AuthorityAct::AppLogout {
                app: caller.app.clone(),
                issuer: issuer.to_string(),
            },
        );
        if let Some(words) = &words {
            self.note(&caller.app, words);
        }
        words
    }

    /// Forgets every sign-in of an app that is not installed, each revoked
    /// at the revocation endpoint kept with it: with no manifest, that
    /// endpoint's host is the one host the request may reach. Naming the
    /// host lifts the relay's refusal of a private address, so only an
    /// https endpoint is sent to, where a host on this computer or the local
    /// network would need a certificate for its name. The answer is the
    /// words, as a sign-out's, for each service that may still hold the
    /// access.
    pub async fn forget_all(&self, app: &str) -> Option<String> {
        let prefix = account(app, "");
        let mut words = Vec::new();
        for name in self.grants.accounts(&prefix) {
            let me = self.me.clone();
            let owner = app.to_string();
            let fetch: OAuthFetch = Arc::new(move |url: String, init: Request| {
                let me = me.clone();
                let owner = owner.clone();
                Box::pin(async move {
                    let target = Url::parse(&url).map_err(|_| format!("{url} is not a URL"))?;
                    if target.scheme() != "https" {
                        return Err(format!("{url} is not an https address"));
                    }
                    let logins = me.upgrade().ok_or("the sign-ins closed")?;
                    logins.via(&owner, &[host_of(&target)])(url, init).await
                })
            });
            let service = Url::parse(&name[prefix.len()..])
                .map(|u| host_of(&u))
                .unwrap_or_default();
            if let Some(said) = self.grants.logout(&name, &fetch, &service).await {
                words.push(said);
            }
        }
        for said in &words {
            self.note(app, said);
        }
        (!words.is_empty()).then(|| words.join(" "))
    }

    /// The services the app is signed in to.
    pub fn list(&self, app: &str) -> Vec<AppSignIn> {
        let prefix = account(app, "");
        self.grants
            .accounts(&prefix)
            .into_iter()
            .filter_map(|name| {
                let held = self.grants.get(&name)?;
                let since = held
                    .extra
                    .get("since")
                    .and_then(Value::as_f64)
                    .unwrap_or_default();
                Some(AppSignIn {
                    issuer: name[prefix.len()..].to_string(),
                    scopes: strings(held.extra.get("scopes")),
                    since: DateTime::from_timestamp_millis(since as i64)
                        .unwrap_or_default()
                        .to_rfc3339_opts(SecondsFormat::Millis, true),
                })
            })
            .collect()
    }

    /// A window's start of a loopback sign-in it drew the card for: the
    /// card is answered in the window's name, and the answer is the address
    /// its browser opens.
    pub async fn start(
        &self,
        login_id: &str,
        redirect_uri: &str,
        by: PrincipalRef,
    ) -> Result<String, Refusal> {
        let waits = || {
            Refusal::new(
                ErrorCode::NotFound,
                "no sign-in waits for a window under this id",
            )
        };
        let (caller, request, endpoints) = {
            let pending = locked(&self.pending);
            match pending.get(login_id) {
                Some(p) if p.started.is_none() => {
                    (p.caller.clone(), p.request.clone(), p.endpoints.clone())
                }
                _ => return Err(waits()),
            }
        };
        loopback_redirect(redirect_uri).map_err(|e| Refusal::new(ErrorCode::Invalid, e))?;
        let card = self
            .options
            .asks
            .list()
            .into_iter()
            .find(|a| {
                a.kind == AskKind::Core(CoreAskKind::AppLogin)
                    && a.facts.login.as_deref() == Some(login_id)
            })
            .ok_or_else(|| {
                Refusal::new(ErrorCode::NotFound, "the sign-in card is no longer open")
            })?;
        let client_id = match &request.client_id {
            Some(client_id) => Some(client_id.clone()),
            None => register_client(
                &self.via(&caller.app, &caller.hosts),
                endpoints.registration.as_deref().unwrap_or_default(),
                &caller.name,
                Some(redirect_uri),
                GrantKind::Loopback,
            )
            .await
            .map_err(|e| Refusal::new(ErrorCode::Refused, e))?,
        };
        let client_id = client_id.ok_or_else(|| {
            Refusal::new(
                ErrorCode::Refused,
                format!("{} registered no client", request.issuer),
            )
        })?;
        // Another window's start may have taken the sign-in during the
        // registration.
        {
            let mut pending = locked(&self.pending);
            match pending.get_mut(login_id) {
                Some(p) if p.started.is_none() => {
                    p.started = Some(Started {
                        redirect_uri: redirect_uri.to_string(),
                        client_id: client_id.clone(),
                        by: by.clone(),
                    });
                }
                _ => return Err(waits()),
            }
        }
        let answered = self.options.asks.answer(
            &card.id,
            AskAnswer {
                allow: true,
                option: Some("yes".into()),
                path: None,
                text: None,
                content: None,
            },
            by,
        );
        if !matches!(answered, Ok(true)) {
            if let Some(p) = locked(&self.pending).get_mut(login_id) {
                p.started = None;
            }
            return Err(match answered {
                Err(AnswerError::Refused(refusal)) => refusal,
                Err(AnswerError::Failed(words)) => Refusal::new(ErrorCode::Refused, words),
                Ok(_) => Refusal::new(ErrorCode::NotFound, "the sign-in card was answered already"),
            });
        }
        let me = self.me.clone();
        let expiring = login_id.to_string();
        let timer = tokio::spawn(async move {
            tokio::time::sleep(LOGIN_TTL).await;
            if let Some(logins) = me.upgrade()
                && let Some(p) = locked(&logins.pending).get_mut(&expiring)
            {
                p.settle(false);
            }
        });
        let (challenge, state) = {
            let mut pending = locked(&self.pending);
            let p = pending.get_mut(login_id).ok_or_else(waits)?;
            p.timer = Some(timer);
            (p.challenge.clone(), p.state.clone())
        };
        let scope = request
            .scopes
            .as_ref()
            .filter(|s| !s.is_empty())
            .map(|s| s.join(" "));
        authorization_url(
            endpoints.authorization.as_deref().unwrap_or_default(),
            &AuthorizationRequest {
                client_id: &client_id,
                redirect_uri,
                challenge: &challenge,
                state: &state,
                resource: request.resource.as_deref(),
                scope: scope.as_deref(),
                params: &request.params,
            },
        )
        .map_err(|e| Refusal::new(ErrorCode::Refused, e))
    }

    /// What the browser brought back to the window's listener: checked, and
    /// redeemed with the verifier.
    pub async fn finish(&self, login_id: &str, callback: &Callback) -> Result<(), Refusal> {
        let mut pending = {
            let mut held = locked(&self.pending);
            match held.get(login_id) {
                Some(p) if p.started.is_some() => held.remove(login_id),
                _ => None,
            }
        }
        .ok_or_else(|| Refusal::new(ErrorCode::NotFound, "no sign-in waits for this callback"))?;
        let outcome = self.redeem(&pending, callback).await;
        pending.settle(outcome.is_ok());
        if let Some(timer) = &pending.timer {
            timer.abort();
        }
        outcome.map_err(|message| {
            self.note(
                &pending.caller.app,
                &format!(
                    "the sign-in to {} failed: {message}",
                    pending.request.issuer
                ),
            );
            Refusal::new(ErrorCode::Refused, message)
        })
    }

    async fn redeem(&self, pending: &Pending, callback: &Callback) -> Result<(), String> {
        let started = pending
            .started
            .as_ref()
            .ok_or("the sign-in did not start")?;
        let code = callback_code(callback, &pending.state, &pending.request.issuer)?;
        let answer = token_request(
            &self.via(&pending.caller.app, &pending.caller.hosts),
            &pending.endpoints.token,
            &[
                ("grant_type", Some("authorization_code")),
                ("code", Some(&code)),
                ("redirect_uri", Some(&started.redirect_uri)),
                ("client_id", Some(&started.client_id)),
                ("client_secret", pending.request.client_secret.as_deref()),
                ("code_verifier", Some(&pending.verifier)),
                ("resource", pending.request.resource.as_deref()),
            ],
        )
        .await?;
        let grant = answer
            .grant
            .as_ref()
            .ok_or_else(|| refused_words(&answer))?;
        self.keep(
            &pending.caller.app,
            &pending.request,
            &started.client_id,
            &pending.endpoints,
            grant,
            started.by.clone(),
        )
    }

    /// Whether a held token already covers the request: the same client,
    /// each scope asked for at the held sign-in or granted, and a token that
    /// is still good. A second card for the scopes of the held sign-in
    /// cannot change the service's answer.
    async fn covered(&self, caller: &LoginCaller, request: &OAuthLogin) -> bool {
        let Some(held) = self.grants.get(&request.kept_as) else {
            return false;
        };
        if request
            .client_id
            .as_ref()
            .is_some_and(|c| *c != held.client_id)
        {
            return false;
        }
        let mut known = strings(held.extra.get("asked"));
        known.extend(strings(held.extra.get("scopes")));
        if !request
            .scopes
            .iter()
            .flatten()
            .all(|scope| known.contains(scope))
        {
            return false;
        }
        self.token_at(&request.kept_as, &caller.app, &caller.hosts)
            .await
            .is_some()
    }

    async fn run(
        &self,
        caller: LoginCaller,
        request: OAuthLogin,
        ask: &dyn LoginAsk,
        signal: CancellationToken,
    ) -> Result<bool, String> {
        let endpoints = self.endpoints_of(&caller, &request).await?;
        if request.device {
            self.device(caller, request, endpoints, ask, signal).await
        } else {
            self.loopback(caller, request, endpoints, ask, signal).await
        }
    }

    /// The endpoints the app named, or the ones the issuer's metadata
    /// names, each an https address of a host the app may reach.
    async fn endpoints_of(
        &self,
        caller: &LoginCaller,
        request: &OAuthLogin,
    ) -> Result<Endpoints, String> {
        let endpoints = match &request.endpoints {
            Some(endpoints) => endpoints.clone(),
            None => {
                reachable(caller, &request.issuer)?;
                let meta = issuer_metadata(&self.via(&caller.app, &caller.hosts), &request.issuer)
                    .await?
                    .filter(|m| m.token_endpoint.as_deref().is_some_and(|t| !t.is_empty()))
                    .ok_or_else(|| {
                        format!(
                            "{} publishes no authorization-server metadata; name its endpoints",
                            request.issuer
                        )
                    })?;
                if let Some(named) = meta.issuer.as_deref().filter(|i| !i.is_empty())
                    && named != request.issuer
                {
                    return Err(format!(
                        "the metadata at {} names the issuer {named}",
                        request.issuer
                    ));
                }
                let some = |e: Option<String>| e.filter(|e| !e.is_empty());
                Endpoints {
                    token: meta.token_endpoint.clone().unwrap_or_default(),
                    authorization: some(meta.authorization_endpoint),
                    device: some(meta.device_authorization_endpoint),
                    registration: some(meta.registration_endpoint),
                    revocation: some(meta.revocation_endpoint),
                }
            }
        };
        if request.client_id.is_none() && endpoints.registration.is_none() {
            return Err(format!(
                "{} registers no clients itself; pass clientId",
                request.issuer
            ));
        }
        Ok(endpoints)
    }

    async fn loopback(
        &self,
        caller: LoginCaller,
        request: OAuthLogin,
        endpoints: Endpoints,
        ask: &dyn LoginAsk,
        signal: CancellationToken,
    ) -> Result<bool, String> {
        let Some(authorization) = endpoints.authorization.clone() else {
            return Err(format!(
                "{} names no authorization endpoint",
                request.issuer
            ));
        };
        reachable(&caller, &authorization)?;
        reachable(&caller, &endpoints.token)?;
        if request.client_id.is_none() {
            reachable(
                &caller,
                endpoints.registration.as_deref().unwrap_or_default(),
            )?;
        }
        let codes = pkce();
        let id = Uuid::new_v4().to_string();
        let (settle, landed) = oneshot::channel();
        let card = AppCard {
            kind: AskKind::Core(CoreAskKind::AppLogin),
            facts: AskFacts {
                issuer: Some(request.issuer.clone()),
                authorization_endpoint: Some(authorization),
                scopes: Some(request.scopes.clone().unwrap_or_default()),
                login: Some(id.clone()),
                ..AskFacts::default()
            },
            options: vec![AskOption {
                id: "yes".into(),
                label: "Sign in".into(),
                pick: None,
                grant: None,
            }],
            deadline: None,
        };
        let app = caller.app.clone();
        let issuer = request.issuer.clone();
        locked(&self.pending).insert(
            id.clone(),
            Pending {
                caller,
                request,
                endpoints,
                verifier: codes.verifier,
                challenge: codes.challenge,
                state: codes.state,
                started: None,
                settle: Some(settle),
                timer: None,
            },
        );
        let answer = ask.ask(card, signal.clone()).await;
        let landed = if !answer.allow {
            false
        } else if locked(&self.pending)
            .get(&id)
            .is_none_or(|p| p.started.is_none())
        {
            self.note(
                &app,
                &format!("the sign-in card for {issuer} was answered where no browser could open"),
            );
            false
        } else {
            tokio::select! {
                landed = landed => landed.unwrap_or(false),
                () = signal.cancelled() => false,
            }
        };
        if let Some(p) = locked(&self.pending).remove(&id)
            && let Some(timer) = p.timer
        {
            timer.abort();
        }
        Ok(landed)
    }

    async fn device(
        &self,
        caller: LoginCaller,
        request: OAuthLogin,
        endpoints: Endpoints,
        ask: &dyn LoginAsk,
        signal: CancellationToken,
    ) -> Result<bool, String> {
        let Some(device) = endpoints.device.clone() else {
            return Err(format!(
                "{} offers no device authorization endpoint",
                request.issuer
            ));
        };
        reachable(&caller, &device)?;
        reachable(&caller, &endpoints.token)?;
        if request.client_id.is_none() {
            reachable(
                &caller,
                endpoints.registration.as_deref().unwrap_or_default(),
            )?;
        }
        let fetch = self.via(&caller.app, &caller.hosts);
        let client_id = match &request.client_id {
            Some(client_id) => Some(client_id.clone()),
            None => {
                register_client(
                    &fetch,
                    endpoints.registration.as_deref().unwrap_or_default(),
                    &caller.name,
                    None,
                    GrantKind::Device,
                )
                .await?
            }
        };
        let client_id =
            client_id.ok_or_else(|| format!("{} registered no client", request.issuer))?;
        let scope = request
            .scopes
            .as_ref()
            .filter(|s| !s.is_empty())
            .map(|s| s.join(" "));
        let code = device_code(
            &fetch,
            &device,
            &[
                ("client_id", Some(&client_id)),
                ("client_secret", request.client_secret.as_deref()),
                ("scope", scope.as_deref()),
                ("resource", request.resource.as_deref()),
            ],
        )
        .await?;
        secure(&code.verification_uri)?;
        let answered_by: Arc<Mutex<Option<PrincipalRef>>> = Arc::default();
        let recorded = answered_by.clone();
        let card = AppCard {
            kind: AskKind::Core(CoreAskKind::AppLogin),
            facts: AskFacts {
                issuer: Some(request.issuer.clone()),
                scopes: Some(request.scopes.clone().unwrap_or_default()),
                user_code: Some(code.user_code.clone()),
                verification_uri: Some(code.verification_uri.clone()),
                ..AskFacts::default()
            },
            options: vec![AskOption {
                id: "yes".into(),
                label: "Done".into(),
                pick: None,
                grant: None,
            }],
            deadline: Some(code.deadline),
        };
        let polled = device_grant(
            &fetch,
            &endpoints.token,
            &code,
            &[
                ("client_id", Some(&client_id)),
                ("client_secret", request.client_secret.as_deref()),
                ("resource", request.resource.as_deref()),
            ],
            move |until| async move {
                let answer = ask.ask(card, until).await;
                *locked(&recorded) = answer.answered_by.clone();
                answer.allow
            },
            &signal,
        )
        .await;
        let grant = match polled {
            Polled::Ended(words) => {
                self.note(
                    &caller.app,
                    &format!("the sign-in to {}: {words}", request.issuer),
                );
                return Ok(false);
            }
            Polled::Granted(grant) => grant,
        };
        // A grant that lands before anyone pressed Done is the app's act.
        let by = locked(&answered_by).clone().unwrap_or(PrincipalRef::App {
            id: caller.app.clone(),
        });
        self.keep(&caller.app, &request, &client_id, &endpoints, &grant, by)?;
        Ok(true)
    }

    fn keep(
        &self,
        app: &str,
        request: &OAuthLogin,
        client_id: &str,
        endpoints: &Endpoints,
        grant: &Grant,
        by: PrincipalRef,
    ) -> Result<(), String> {
        let mut kept = KeptGrant::fresh(grant, &endpoints.token, client_id);
        kept.revocation_endpoint = endpoints.revocation.clone();
        kept.client_secret = request.client_secret.clone();
        kept.resource = request.resource.clone();
        let asked = request.scopes.clone().unwrap_or_default();
        let mut extra = serde_json::Map::new();
        extra.insert("since".into(), json!(kept.issued_at));
        extra.insert("scopes".into(), json!(granted_scopes(grant, &asked)));
        extra.insert("asked".into(), json!(asked));
        kept.extra = extra;
        self.grants.keep(&request.kept_as, &kept)?;
        self.append(
            by,
            AuthorityAct::AppLogin {
                app: app.to_string(),
                issuer: request.issuer.clone(),
            },
        );
        Ok(())
    }

    fn append(&self, by: PrincipalRef, act: AuthorityAct) {
        if let Err(e) = self.options.authority.append(by, act) {
            self.options.log.write(
                "logins",
                LogLevel::Error,
                &format!("an act was not logged: {e}"),
            );
        }
    }

    /// The shared OAuth steps' fetch for an app: its relay, under its
    /// hosts, each request within a time limit, and its redirects only to
    /// https or to this computer.
    fn via(&self, app: &str, hosts: &[String]) -> OAuthFetch {
        let relay = self.options.relay.clone();
        let app = app.to_string();
        let reach = Reach {
            hosts: hosts.to_vec(),
            pins: Vec::new(),
        };
        Arc::new(
            move |url: String, init: Request| -> BoxFuture<'static, Result<Answer, String>> {
                let relay = relay.clone();
                let app = app.clone();
                let reach = reach.clone();
                Box::pin(async move {
                    let params = FetchParams {
                        url: url.clone(),
                        method: Some(init.method.to_string()),
                        headers: (!init.headers.is_empty()).then(|| {
                            init.headers
                                .iter()
                                .map(|(k, v)| ((*k).to_string(), v.clone()))
                                .collect::<IndexMap<String, String>>()
                        }),
                        body: init.body.map(|b| STANDARD.encode(b.as_bytes())),
                        timeout_ms: None,
                    };
                    let answer =
                        within_limit(&url, relay.fetch(&app, &reach, &params, true)).await?;
                    let body = STANDARD.decode(answer.body.as_bytes()).unwrap_or_default();
                    Ok(Answer {
                        status: answer.status,
                        body: String::from_utf8_lossy(&body).into_owned(),
                    })
                })
            },
        )
    }
}
