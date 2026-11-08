//! The OAuth relay for http connectors. A surface owns the loopback
//! listener and the browser; the daemon owns discovery, the client
//! identity, PKCE and the redemption, so the verifier never leaves it. One
//! single-use login binds the redirect, the state, the verifier and the
//! initiating principal together; a card names the connector, the issuer
//! and the sign-in page before any address is issued. A server that offers
//! the device authorization grant takes it instead: the card shows the
//! code and the address, and the daemon polls for the token until it
//! lands, the code expires, the person turns the card down, or the
//! connector signs out or is removed. Tokens live in the platform keychain
//! under `connector:<id>/oauth` and are refreshed at half their lifetime
//! whenever the daemon runs; a sign-out revokes them where the issuer's
//! metadata names a revocation endpoint, and forgets them either way.

use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::sync::{Arc, Mutex, Weak};
use std::time::Duration;

use authority::secrets::KeychainStore;
use consent::asks::Asks;
use contract::backend::OAuthEndpoints;
use contract::connectors::{ConnectorConfig, ConnectorLogin, ConnectorTransport};
use contract::principal::PrincipalRef;
use contract::session::{AskFacts, AskKind, AskOption, CoreAskKind};
use fence::hosts::{bare, is_loopback_name, is_private_address};
use ports::policy::OutsideCard;
use ports::{Log, LogLevel};
use serde_json::{Map, Value, json};
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;
use toolkit::locked;
use url::Url;
use uuid::Uuid;

use super::steps::{
    Answer, AuthorizationRequest, Callback, DeviceCode, Grant, GrantKind, KeptGrant, KeptGrants,
    LOGIN_TTL, Note, OAuthFetch, Polled, Request, authorization_url, callback_code, device_code,
    device_grant, issuer_metadata, json_at, loopback_redirect, pkce, refused_words,
    register_client, token_request, within_limit,
};
use crate::server::BoxFuture;
use crate::transport::{parse_challenge, tls};

const REFRESH_SWEEP: Duration = Duration::from_secs(5 * 60);

/// The refusal of a sign-in whose card was declined or closed; the
/// desktop's Connectors page shows no notice for it.
const SIGN_IN_DECLINED: &str = "the sign-in card was declined or closed";

fn token_account(connector: &str) -> String {
    format!("connector:{connector}/oauth")
}

struct OpenLogin {
    connector: String,
    issuer: String,
    token_endpoint: String,
    revocation_endpoint: Option<String>,
    client_id: String,
    verifier: String,
    state: String,
    redirect_uri: String,
    resource: String,
    scope: Option<String>,
    principal: PrincipalRef,
    /// The connector is on this computer or the local network, so its
    /// sign-in may reach addresses there.
    local: bool,
    timer: JoinHandle<()>,
}

pub struct OAuthRelayOptions {
    pub secrets: Arc<KeychainStore>,
    pub asks: Arc<Asks>,
    pub log: Arc<dyn Log>,
    /// A login the principal started landed at the issuer: the act is
    /// logged and the connector reconnects with the fresh token.
    pub on_authorized: Box<dyn Fn(String, String, PrincipalRef) + Send + Sync>,
    /// The server's own metadata rules out every grant this relay can run,
    /// so the connector's card carries the reason.
    pub on_refused: Box<dyn Fn(String, String) + Send + Sync>,
    /// A login that waited for the browser ended without its callback, so
    /// the surface closes its listener.
    pub on_ended: Box<dyn Fn(String) + Send + Sync>,
}

pub struct OAuthRelay {
    options: OAuthRelayOptions,
    logins: Mutex<HashMap<String, OpenLogin>>,
    grants: Arc<KeptGrants>,
    /// The sign-in each connector waits on, from its discovery to its
    /// loopback card or to the end of its device poll; a new sign-in, a
    /// sign-out or a removal stops it.
    waits: Mutex<HashMap<String, (u64, CancellationToken)>>,
    next_wait: std::sync::atomic::AtomicU64,
    me: Weak<OAuthRelay>,
}

/// The MCP authorization discovery's findings.
pub(crate) struct Discovery {
    /// The RFC 8707 resource identifier the protected-resource document
    /// states; it is not the configured URL.
    pub(crate) resource: String,
    pub(crate) issuer: String,
    pub(crate) authorization_endpoint: Option<String>,
    pub(crate) token_endpoint: String,
    pub(crate) registration_endpoint: Option<String>,
    pub(crate) device_authorization_endpoint: Option<String>,
    pub(crate) revocation_endpoint: Option<String>,
    /// The token endpoint accepts a client that proves nothing but PKCE.
    public_client: bool,
    /// The scope the challenge named.
    pub(crate) scope: Option<String>,
}

fn http_url(config: &ConnectorConfig) -> Option<&str> {
    match &config.transport {
        ConnectorTransport::Http { url, .. } => Some(url),
        ConnectorTransport::Stdio { .. } => None,
    }
}

impl OAuthRelay {
    pub fn new(options: OAuthRelayOptions) -> Arc<OAuthRelay> {
        let grants = KeptGrants::new(options.secrets.clone(), Arc::new(|next, _| next));
        Arc::new_cyclic(|me| OAuthRelay {
            options,
            logins: Mutex::new(HashMap::new()),
            grants,
            waits: Mutex::new(HashMap::new()),
            next_wait: std::sync::atomic::AtomicU64::new(1),
            me: me.clone(),
        })
    }

    fn note(&self, connector: &str, message: &str) {
        self.options
            .log
            .write(&format!("connector:{connector}"), LogLevel::Info, message);
    }

    fn noter(&self, connector: &str) -> Note {
        let log = self.options.log.clone();
        let source = format!("connector:{connector}");
        Arc::new(move |message| log.write(&source, LogLevel::Info, &message))
    }

    /// The current access token, refreshed past half-life. None means no
    /// login has landed, or the refresh needs the person again.
    pub async fn access_token(&self, config: &ConnectorConfig) -> Option<String> {
        self.grants
            .token(
                &token_account(&config.id),
                via_connector(config),
                self.noter(&config.id),
            )
            .await
    }

    /// Drops a stored token that was issued for a scope other than the one
    /// the connector carries, so the next sign-in asks for the configured
    /// scope. A connector with no scope of its own takes whatever the token
    /// holds.
    pub fn drop_token_for_other_scope(&self, connector: &str, scope: Option<&str>) {
        let Some(scope) = scope else { return };
        let Some(tokens) = self.grants.get(&token_account(connector)) else {
            return;
        };
        let held = tokens.extra.get("scope").and_then(Value::as_str);
        if held == Some(scope) {
            return;
        }
        let dropped = match self.grants.forget(&token_account(connector)) {
            Ok(()) => "the token was dropped".to_string(),
            Err(words) => format!("the token was not dropped: {words}"),
        };
        self.note(
            connector,
            &format!(
                "the stored token was issued for the scope {} and the connector carries {scope}; {dropped}",
                held.unwrap_or("(none)")
            ),
        );
    }

    /// Stops the connector's sign-ins, the ones that wait for the browser
    /// included, and forgets its tokens, revoked at the server where its
    /// issuer names a revocation endpoint; the answer is the words when the
    /// server may still hold the access.
    pub async fn logout(&self, config: &ConnectorConfig) -> Option<String> {
        if let Some((_, wait)) = locked(&self.waits).remove(&config.id) {
            wait.cancel();
        }
        let mut ended = Vec::new();
        locked(&self.logins).retain(|id, login| {
            let keep = login.connector != config.id;
            if !keep {
                login.timer.abort();
                ended.push(id.clone());
            }
            keep
        });
        for login in ended {
            (self.options.on_ended)(login);
        }
        self.grants
            .logout(
                &token_account(&config.id),
                &via_connector(config),
                &config.name,
            )
            .await
    }

    /// The wait of a new sign-in of the connector, which stops the one
    /// before it.
    fn next_wait(&self, connector: &str) -> (u64, CancellationToken) {
        let wait = (
            self.next_wait
                .fetch_add(1, std::sync::atomic::Ordering::Relaxed),
            CancellationToken::new(),
        );
        if let Some((_, before)) = locked(&self.waits).insert(connector.to_string(), wait.clone()) {
            before.cancel();
        }
        wait
    }

    fn release(&self, connector: &str, wait: u64) {
        let mut waits = locked(&self.waits);
        if waits.get(connector).is_some_and(|(held, _)| *held == wait) {
            waits.remove(connector);
        }
    }

    /// One sweep over the given connectors on an interval, so refreshes
    /// happen while the daemon is up.
    pub fn start_sweep(&self, configs: Box<dyn Fn() -> Vec<ConnectorConfig> + Send + Sync>) {
        let me = self.me.clone();
        tokio::spawn(async move {
            let mut every = tokio::time::interval_at(
                tokio::time::Instant::now() + REFRESH_SWEEP,
                REFRESH_SWEEP,
            );
            loop {
                every.tick().await;
                let Some(relay) = me.upgrade() else { return };
                for config in configs() {
                    relay.access_token(&config).await;
                }
            }
        });
    }

    /// The grant the authorization server's own metadata chooses; there is
    /// no default. A device endpoint wins, because it needs neither a
    /// secret nor a listener. A server that admits an unauthenticated
    /// client at its token endpoint takes the loopback code flow. A server
    /// that accepts only a client secret is refused before any browser
    /// opens and before any card, because the secret is one Hearthscale
    /// will not ship.
    fn choose_grant(&self, connector: &str, meta: &Discovery) -> Result<GrantKind, String> {
        if meta.device_authorization_endpoint.is_some() {
            self.note(connector, "grant: the device authorization grant");
            return Ok(GrantKind::Device);
        }
        if meta.public_client {
            self.note(connector, "grant: the loopback redirect with PKCE");
            return Ok(GrantKind::Loopback);
        }
        let reason = format!(
            "{} only accepts a client secret, and Hearthscale ships none",
            meta.issuer
        );
        self.note(connector, &format!("grant: none - {reason}"));
        (self.options.on_refused)(connector.to_string(), reason.clone());
        Err(reason)
    }

    /// Starts one login: discovery, the grant choice, a client identity,
    /// the card, and the address or the code. Fails with
    /// `needs_client_registration` when a server that offers registration
    /// issues no client, and "the sign-in card was declined or closed" when the card is refused or
    /// a sign-out, a removal or a new sign-in closes it.
    pub async fn start_login(
        &self,
        config: &ConnectorConfig,
        redirect_uri: Option<&str>,
        principal: PrincipalRef,
    ) -> Result<ConnectorLogin, String> {
        let Some(url) = http_url(config) else {
            return Err("only an http connector signs in".into());
        };
        let wait = self.next_wait(&config.id);
        let started = self
            .start(config, url, redirect_uri, principal, wait.clone())
            .await;
        if started.is_err() {
            self.release(&config.id, wait.0);
        }
        started
    }

    async fn start(
        &self,
        config: &ConnectorConfig,
        url: &str,
        redirect_uri: Option<&str>,
        principal: PrincipalRef,
        wait: (u64, CancellationToken),
    ) -> Result<ConnectorLogin, String> {
        let local = is_local(url).await?;
        let fetch = via(local);
        let meta = discovered(url, config.oauth.as_ref(), local).await?;
        self.note(
            &config.id,
            &format!(
                "discovery for {url}: resource {}, authorization server {}",
                meta.resource, meta.issuer
            ),
        );
        let grant = self.choose_grant(&config.id, &meta)?;
        let scope = config.scope.clone().or_else(|| meta.scope.clone());
        let client_id = match &config.client_id {
            Some(client_id) => client_id.clone(),
            None => {
                let Some(endpoint) = &meta.registration_endpoint else {
                    return Err(format!(
                        "{} issues no client identity and none is configured",
                        meta.issuer
                    ));
                };
                register_client(&fetch, endpoint, "Hearthscale", redirect_uri, grant)
                    .await?
                    .ok_or("needs_client_registration")?
            }
        };
        if grant == GrantKind::Device {
            return self
                .start_device(config, meta, client_id, scope, principal, local, wait)
                .await;
        }
        let redirect_uri = redirect_uri.ok_or("the loopback grant needs a redirect address")?;
        loopback_redirect(redirect_uri)?;
        let authorization = meta
            .authorization_endpoint
            .as_deref()
            .ok_or("the loopback grant needs an authorization endpoint")?;
        let answer = self
            .options
            .asks
            .ask_outside(OutsideCard {
                kind: AskKind::Core(CoreAskKind::ConnectorLogin),
                principal: principal.clone(),
                chain: vec![principal.clone()],
                facts: AskFacts {
                    connector: Some(config.id.clone()),
                    source_name: Some(config.name.clone()),
                    issuer: Some(meta.issuer.clone()),
                    authorization_endpoint: Some(authorization.to_string()),
                    ..AskFacts::default()
                },
                options: vec![option("yes", "Sign in")],
                deadline: None,
                signal: wait.1.clone(),
            })
            .await;
        self.release(&config.id, wait.0);
        if !answer.allow {
            return Err(SIGN_IN_DECLINED.into());
        }
        let codes = pkce();
        let login_id = Uuid::new_v4().to_string();
        let address = authorization_url(
            authorization,
            &AuthorizationRequest {
                client_id: &client_id,
                redirect_uri,
                challenge: &codes.challenge,
                state: &codes.state,
                resource: Some(&meta.resource),
                scope: scope.as_deref(),
                params: &[],
            },
        )?;
        let me = self.me.clone();
        let expiring = login_id.clone();
        let timer = tokio::spawn(async move {
            tokio::time::sleep(LOGIN_TTL).await;
            if let Some(relay) = me.upgrade()
                && locked(&relay.logins).remove(&expiring).is_some()
            {
                (relay.options.on_ended)(expiring);
            }
        });
        locked(&self.logins).insert(
            login_id.clone(),
            OpenLogin {
                connector: config.id.clone(),
                issuer: meta.issuer,
                token_endpoint: meta.token_endpoint,
                revocation_endpoint: meta.revocation_endpoint,
                client_id,
                verifier: codes.verifier,
                state: codes.state,
                redirect_uri: redirect_uri.to_string(),
                resource: meta.resource,
                scope,
                principal,
                local,
                timer,
            },
        );
        Ok(ConnectorLogin::Loopback {
            login_id,
            authorization_url: address,
        })
    }

    /// The device authorization grant: the server hands out a code, the
    /// card shows it with the address, and the daemon polls the token
    /// endpoint until the person has approved it there. The address the
    /// person opens follows the connector's reach, as every sign-in address
    /// does.
    #[allow(clippy::too_many_arguments)]
    async fn start_device(
        &self,
        config: &ConnectorConfig,
        meta: Discovery,
        client_id: String,
        scope: Option<String>,
        principal: PrincipalRef,
        local: bool,
        poll: (u64, CancellationToken),
    ) -> Result<ConnectorLogin, String> {
        let fetch = via(local);
        let endpoint = meta
            .device_authorization_endpoint
            .clone()
            .unwrap_or_default();
        let code = device_code(
            &fetch,
            &endpoint,
            &[
                ("client_id", Some(&client_id)),
                ("resource", Some(&meta.resource)),
                ("scope", scope.as_deref()),
            ],
        )
        .await?;
        let verification = Url::parse(&code.verification_uri)
            .map_err(|_| format!("{} is not a URL", code.verification_uri))?;
        checked_address(&verification, local).await?;
        let answer = ConnectorLogin::Device {
            user_code: code.user_code.clone(),
            verification_uri: code.verification_uri.clone(),
        };
        let me = self.me.clone();
        let connector = config.id.clone();
        let name = config.name.clone();
        tokio::spawn(async move {
            if let Some(relay) = me.upgrade() {
                relay
                    .land_device(
                        connector, name, meta, client_id, code, scope, principal, fetch, poll,
                    )
                    .await;
            }
        });
        Ok(answer)
    }

    /// The card carries the code until the grant lands, the code expires,
    /// the person turns the card down, or the connector signs out or is
    /// removed; the person approves the code in a browser of their own.
    #[allow(clippy::too_many_arguments)]
    async fn land_device(
        &self,
        connector: String,
        name: String,
        meta: Discovery,
        client_id: String,
        code: DeviceCode,
        scope: Option<String>,
        principal: PrincipalRef,
        fetch: OAuthFetch,
        poll: (u64, CancellationToken),
    ) {
        let asks = self.options.asks.clone();
        let card = OutsideCard {
            kind: AskKind::Core(CoreAskKind::ConnectorLogin),
            principal: principal.clone(),
            chain: vec![principal.clone()],
            facts: AskFacts {
                connector: Some(connector.clone()),
                source_name: Some(name),
                issuer: Some(meta.issuer.clone()),
                user_code: Some(code.user_code.clone()),
                verification_uri: Some(code.verification_uri.clone()),
                ..AskFacts::default()
            },
            options: vec![option("yes", "Done")],
            deadline: Some(code.deadline),
            signal: CancellationToken::new(),
        };
        let polled = device_grant(
            &fetch,
            &meta.token_endpoint,
            &code,
            &[
                ("client_id", Some(&client_id)),
                ("resource", Some(&meta.resource)),
            ],
            move |until| async move {
                asks.ask_outside(OutsideCard {
                    signal: until,
                    ..card
                })
                .await
                .allow
            },
            &poll.1,
        )
        .await;
        self.release(&connector, poll.0);
        let grant = match polled {
            Polled::Ended(words) => {
                self.note(&connector, &words);
                return;
            }
            Polled::Granted(grant) => grant,
        };
        self.keep(
            &connector,
            &grant,
            &meta.issuer,
            &meta.token_endpoint,
            meta.revocation_endpoint.as_deref(),
            &client_id,
            &meta.resource,
            scope.as_deref(),
        );
        self.note(&connector, "the device grant landed");
        (self.options.on_authorized)(connector, meta.issuer, principal);
    }

    /// Stores a fresh grant with what its refresh needs.
    #[allow(clippy::too_many_arguments)]
    fn keep(
        &self,
        connector: &str,
        grant: &Grant,
        issuer: &str,
        token_endpoint: &str,
        revocation_endpoint: Option<&str>,
        client_id: &str,
        resource: &str,
        scope: Option<&str>,
    ) {
        let mut kept = KeptGrant::fresh(grant, token_endpoint, client_id);
        kept.revocation_endpoint = revocation_endpoint.map(str::to_string);
        kept.resource = Some(resource.to_string());
        let mut extra = Map::new();
        extra.insert("issuer".into(), json!(issuer));
        if let Some(scope) = scope {
            extra.insert("scope".into(), json!(scope));
        }
        kept.extra = extra;
        if let Err(e) = self.grants.keep(&token_account(connector), &kept) {
            self.options.log.write(
                &format!("connector:{connector}"),
                LogLevel::Error,
                &format!("the sign-in was not kept: {e}"),
            );
        }
    }

    /// The surface posts back what the browser delivered; the daemon
    /// validates and redeems with the verifier that never left it. Answers
    /// the connector the login was for.
    pub async fn finish_login(
        &self,
        login_id: &str,
        callback: &Callback,
    ) -> Result<String, String> {
        let login = locked(&self.logins)
            .remove(login_id)
            .ok_or("no such login")?;
        login.timer.abort();
        let code = callback_code(callback, &login.state, &login.issuer)?;
        let answer = token_request(
            &via(login.local),
            &login.token_endpoint,
            &[
                ("grant_type", Some("authorization_code")),
                ("code", Some(&code)),
                ("redirect_uri", Some(&login.redirect_uri)),
                ("client_id", Some(&login.client_id)),
                ("code_verifier", Some(&login.verifier)),
                ("resource", Some(&login.resource)),
            ],
        )
        .await?;
        let Some(grant) = &answer.grant else {
            return Err(refused_words(&answer));
        };
        self.keep(
            &login.connector,
            grant,
            &login.issuer,
            &login.token_endpoint,
            login.revocation_endpoint.as_deref(),
            &login.client_id,
            &login.resource,
            login.scope.as_deref(),
        );
        (self.options.on_authorized)(
            login.connector.clone(),
            login.issuer.clone(),
            login.principal.clone(),
        );
        Ok(login.connector)
    }
}

fn option(id: &str, label: &str) -> AskOption {
    AskOption {
        id: id.into(),
        label: label.into(),
        pick: None,
        grant: None,
    }
}

/// The MCP authorization discovery: the server's `WWW-Authenticate`
/// challenge names its protected-resource document (RFC 9728), the
/// document names the resource and its authorization server, and RFC 8414
/// or OIDC discovery on that server names the endpoints. Every missing step
/// is a refusal: none of it can be guessed. A document whose resource is
/// not the server's own address is refused, so a token for another
/// service is never asked for on the server's behalf.
async fn discover(server_url: &str, local: bool) -> Result<Discovery, String> {
    let server = Url::parse(server_url).map_err(|_| format!("{server_url} is not a URL"))?;
    let probe = within_limit(server_url, async {
        safe_fetch(server_url, local, request("GET", Vec::new(), None)).await
    })
    .await?;
    let challenge = parse_challenge(probe.headers.get("www-authenticate").map(String::as_str));
    let path = if server.path() == "/" {
        ""
    } else {
        server.path()
    };
    let metadata_url = challenge.resource_metadata.clone().unwrap_or_else(|| {
        format!(
            "{}/.well-known/oauth-protected-resource{path}",
            server.origin().ascii_serialization()
        )
    });
    let fetch = via(local);
    let document = json_at(&fetch, &metadata_url).await?;
    let Some(resource) = document
        .as_ref()
        .and_then(|d| d.get("resource"))
        .and_then(Value::as_str)
        .filter(|r| !r.is_empty())
        .map(str::to_string)
    else {
        return Err(format!(
            "{server_url} publishes no protected-resource document at {metadata_url}"
        ));
    };
    if !same_resource(&resource, &server) {
        return Err(format!(
            "{metadata_url} describes the resource {resource}, not {server_url}"
        ));
    }
    let Some(issuer) = document
        .as_ref()
        .and_then(|d| d.get("authorization_servers"))
        .and_then(Value::as_array)
        .and_then(|servers| servers.first())
        .and_then(Value::as_str)
        .filter(|i| !i.is_empty())
        .map(str::to_string)
    else {
        return Err(format!("{metadata_url} names no authorization server"));
    };
    let meta = issuer_metadata(&fetch, &issuer).await?.unwrap_or_default();
    let (Some(authorization_endpoint), Some(token_endpoint)) = (
        meta.authorization_endpoint
            .clone()
            .filter(|e| !e.is_empty()),
        meta.token_endpoint.clone().filter(|e| !e.is_empty()),
    ) else {
        return Err(format!(
            "no authorization-server metadata was found for {issuer}"
        ));
    };
    if let Some(named) = meta.issuer.as_deref().filter(|i| !i.is_empty())
        && named != issuer
    {
        return Err(format!("the metadata at {issuer} names the issuer {named}"));
    }
    if meta
        .code_challenge_methods_supported
        .as_ref()
        .is_none_or(Vec::is_empty)
    {
        return Err(format!(
            "{issuer} advertises no code_challenge_methods_supported, and every request Hearthscale sends carries PKCE"
        ));
    }
    // Every endpoint passes the checks its requests will, before any card.
    for endpoint in [
        Some(&authorization_endpoint),
        Some(&token_endpoint),
        meta.registration_endpoint.as_ref(),
        meta.device_authorization_endpoint.as_ref(),
        meta.revocation_endpoint.as_ref(),
    ]
    .into_iter()
    .flatten()
    .filter(|e| !e.is_empty())
    {
        let url = Url::parse(endpoint).map_err(|_| format!("{endpoint} is not a URL"))?;
        checked_address(&url, local).await?;
    }
    Ok(Discovery {
        resource,
        issuer,
        authorization_endpoint: Some(authorization_endpoint),
        token_endpoint,
        registration_endpoint: meta.registration_endpoint.filter(|e| !e.is_empty()),
        device_authorization_endpoint: meta.device_authorization_endpoint.filter(|e| !e.is_empty()),
        revocation_endpoint: meta.revocation_endpoint.filter(|e| !e.is_empty()),
        public_client: meta
            .token_endpoint_auth_methods_supported
            .is_some_and(|m| m.iter().any(|m| m == "none")),
        scope: challenge.scope,
    })
}

/// What a server's sign-in needs: from the endpoints its package names,
/// else from the server's own discovery. `local` is whether the server is
/// on this computer or the local network, so its sign-in may reach
/// addresses there.
pub(crate) async fn discovered(
    server_url: &str,
    endpoints: Option<&OAuthEndpoints>,
    local: bool,
) -> Result<Discovery, String> {
    match endpoints {
        Some(endpoints) => configured(server_url, endpoints, local).await,
        None => discover(server_url, local).await,
    }
}

/// The sign-in of a server that publishes no metadata, from the endpoints
/// its package names: the resource is the server's own address, the issuer
/// the origin of the endpoint the person signs in at, and the client a
/// public one, as the package declares it. Each endpoint passes the checks
/// its requests will, before any card.
async fn configured(
    server_url: &str,
    endpoints: &OAuthEndpoints,
    local: bool,
) -> Result<Discovery, String> {
    let named = [
        endpoints.authorization.as_ref(),
        Some(&endpoints.token),
        endpoints.device.as_ref(),
    ];
    for endpoint in named.into_iter().flatten() {
        let url = Url::parse(endpoint).map_err(|_| format!("{endpoint} is not a URL"))?;
        checked_address(&url, local).await?;
    }
    let signs_in = endpoints
        .device
        .as_ref()
        .or(endpoints.authorization.as_ref())
        .ok_or("the package names neither an authorization nor a device endpoint")?;
    let issuer = Url::parse(signs_in)
        .map_err(|_| format!("{signs_in} is not a URL"))?
        .origin()
        .ascii_serialization();
    Ok(Discovery {
        resource: server_url.to_string(),
        issuer,
        authorization_endpoint: endpoints.authorization.clone(),
        token_endpoint: endpoints.token.clone(),
        registration_endpoint: None,
        device_authorization_endpoint: endpoints.device.clone(),
        revocation_endpoint: None,
        public_client: true,
        scope: None,
    })
}

/// One request a safe fetch sends.
struct Outgoing {
    method: String,
    headers: Vec<(&'static str, String)>,
    body: Option<String>,
}

fn request(method: &str, headers: Vec<(&'static str, String)>, body: Option<String>) -> Outgoing {
    Outgoing {
        method: method.into(),
        headers,
        body,
    }
}

/// What a safe fetch answered: the status, the headers by lower-case name,
/// the body as text.
struct Received {
    status: u16,
    headers: HashMap<String, String>,
    body: String,
}

/// The shared OAuth steps' fetch for a connector: the safe fetch, each
/// request within a time limit, with this computer and the local network
/// reachable only where the connector is local.
fn via(local: bool) -> OAuthFetch {
    Arc::new(
        move |url: String, init: Request| -> BoxFuture<'static, Result<Answer, String>> {
            Box::pin(async move {
                let received = within_limit(&url, async {
                    safe_fetch(&url, local, request(init.method, init.headers, init.body)).await
                })
                .await?;
                Ok(Answer {
                    status: received.status,
                    body: received.body,
                })
            })
        },
    )
}

/// The fetch of a connector's refresh and revoke, under the reach its own
/// address gives when each request is sent.
fn via_connector(config: &ConnectorConfig) -> OAuthFetch {
    let url = http_url(config).map(str::to_string);
    Arc::new(
        move |target: String, init: Request| -> BoxFuture<'static, Result<Answer, String>> {
            let url = url.clone();
            Box::pin(async move {
                let local = match &url {
                    Some(url) => is_local(url).await?,
                    None => false,
                };
                via(local)(target, init).await
            })
        },
    )
}

/// Whether the connector's server is on this computer or the local
/// network. Only then may its sign-in reach addresses there: a remote
/// connector's metadata cannot steer a request, the token request included,
/// to this computer or into the local network.
pub(crate) async fn is_local(url: &str) -> Result<bool, String> {
    let parsed = Url::parse(url).map_err(|_| format!("{url} is not a URL"))?;
    let addresses = resolve_all(bare(parsed.host_str().unwrap_or_default())).await?;
    Ok(addresses.into_iter().all(is_private_address))
}

/// Whether a protected-resource document's resource is the server's own
/// address: the same scheme, host, port and path, a path's last `/` aside.
fn same_resource(resource: &str, server: &Url) -> bool {
    let Ok(resource) = Url::parse(resource) else {
        return false;
    };
    let path = |url: &Url| url.path().trim_end_matches('/').to_string();
    resource.scheme() == server.scheme()
        && resource.host_str() == server.host_str()
        && resource.port_or_known_default() == server.port_or_known_default()
        && path(&resource) == path(server)
}

/// The address a request to `url` is dialled at, or the refusal: a loopback
/// name as it is where `local` allows it, else one resolved and checked
/// address. An address on this computer or the local network is reached
/// only where `local` allows it, and it alone may take plain http; every
/// other request goes over https, and no other scheme is taken.
async fn checked_address(url: &Url, local: bool) -> Result<Option<IpAddr>, String> {
    let not_https = || format!("refused: {} is not an https address", url.as_str());
    if !matches!(url.scheme(), "https" | "http") {
        return Err(not_https());
    }
    let host = bare(url.host_str().unwrap_or_default()).to_string();
    if local && is_loopback_name(&host) {
        return Ok(None);
    }
    let addresses = resolve_all(&host).await?;
    if !local && let Some(address) = addresses.iter().find(|a| is_private_address(**a)) {
        return Err(format!(
            "refused: {host} resolves into a private address range ({address})"
        ));
    }
    let inside = addresses.iter().all(|a| is_private_address(*a));
    if url.scheme() == "http" && !inside {
        return Err(not_https());
    }
    Ok(addresses.first().copied())
}

async fn resolve_all(host: &str) -> Result<Vec<IpAddr>, String> {
    if let Ok(address) = host.parse::<IpAddr>() {
        return Ok(vec![address]);
    }
    if is_loopback_name(host) {
        return Ok(vec![IpAddr::from([127, 0, 0, 1])]);
    }
    let found: Vec<IpAddr> = tokio::net::lookup_host((host, 0))
        .await
        .map(|addresses| addresses.map(|a| a.ip()).collect())
        .unwrap_or_default();
    if found.is_empty() {
        return Err(format!("{host} did not resolve"));
    }
    Ok(found)
}

/// A fetch that resolves the host itself and checks every hop, the
/// redirects included, as `checked_address` does, then dials the address it
/// checked: a 303 turns into a GET without a body as the standard says,
/// every other redirect keeps the method and the body.
async fn safe_fetch(url: &str, local: bool, init: Outgoing) -> Result<Received, String> {
    let mut current = Url::parse(url).map_err(|_| format!("{url} is not a URL"))?;
    let mut outgoing = init;
    for _ in 0..5 {
        let address = checked_address(&current, local).await?;
        let mut builder = reqwest::Client::builder()
            .tls_backend_preconfigured(tls()?)
            .redirect(reqwest::redirect::Policy::none())
            .no_proxy();
        if let (Some(address), Some(host)) = (address, current.host_str()) {
            let port = current.port_or_known_default().unwrap_or(443);
            builder = builder.resolve(bare(host), SocketAddr::new(address, port));
        }
        let client = builder.build().map_err(|e| e.to_string())?;
        let method =
            reqwest::Method::from_bytes(outgoing.method.as_bytes()).map_err(|e| e.to_string())?;
        let mut sent = client.request(method, current.clone());
        for (name, value) in &outgoing.headers {
            sent = sent.header(*name, value);
        }
        if let Some(body) = &outgoing.body {
            sent = sent.body(body.clone());
        }
        let response = sent.send().await.map_err(|e| fetch_words(&e))?;
        let status = response.status().as_u16();
        let headers: HashMap<String, String> = response
            .headers()
            .iter()
            .map(|(k, v)| {
                (
                    k.as_str().to_string(),
                    v.to_str().unwrap_or_default().to_string(),
                )
            })
            .collect();
        if (300..400).contains(&status) {
            let Some(location) = headers.get("location") else {
                let body = response.text().await.unwrap_or_default();
                return Ok(Received {
                    status,
                    headers,
                    body,
                });
            };
            current = current
                .join(location)
                .map_err(|_| format!("{location} is not a URL"))?;
            if status == 303 {
                outgoing = request("GET", outgoing.headers, None);
            }
            continue;
        }
        let body = response.text().await.map_err(|e| fetch_words(&e))?;
        return Ok(Received {
            status,
            headers,
            body,
        });
    }
    Err("too many redirects".into())
}

/// A failed request in the words fetch gives it.
fn fetch_words(e: &reqwest::Error) -> String {
    if e.is_connect() {
        return "fetch failed".into();
    }
    e.to_string()
}
