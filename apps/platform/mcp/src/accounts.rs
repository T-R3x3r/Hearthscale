//! The person's accounts: the kinds Hearthscale names and the ones enabled
//! packages add, the accounts the person added (`accounts.json`, their
//! secret fields in the platform's keychain under `account:<id>/secrets`),
//! and their attachments to apps, each an `account` grant. An OAuth
//! account keeps one sign-in per app, with that app's scopes alone, in the
//! apps' keychain under `app:<app>/account:<id>`, so no app's token
//! carries another's scopes. An attached account's servers are hosts its
//! app's backend reaches.

use std::path::PathBuf;
use std::sync::{Arc, Mutex, PoisonError};

use apps::catalogue::Catalogue;
use authority::grants::{GrantKey, GrantStore};
use authority::principals::Refusal;
use authority::secrets::KeychainStore;
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use consent::asks::Asks;
use contract::accounts::{
    Account, AccountCredential, AccountField, AccountFieldKind, AccountKind, AccountListing,
    AccountProvider, AppAccount, PROVIDERS,
};
use contract::app::{AppState, Manifest};
use contract::authority::{Grant, Right};
use contract::events::PlatformEvent;
use contract::principal::PrincipalRef;
use contract::relay::FetchParams;
use contract::session::{AskFacts, AskKind, AskOption, CoreAskKind};
use contract::surface::ErrorCode;
use fence::relay::{Reach, Relay};
use indexmap::IndexMap;
use jshost::channel::AppCard;
use jshost::logins::{LoginAsk, LoginCaller};
use ports::async_trait;
use serde_json::{Map, Value, json};
use store::clock::now_iso;
use tokio_util::sync::CancellationToken;
use toolkit::files::atomic_write;
use toolkit::ids::random_hex;
use url::Url;

use crate::app_servers::OutsideAsk;
use crate::connectors::Emit;
use crate::oauth::logins::AppLogins;

pub struct AccountsOptions {
    /// `accounts.json`.
    pub file: PathBuf,
    /// The platform's keychain, which holds the accounts' secret fields.
    pub secrets: Arc<KeychainStore>,
    pub catalogue: Arc<Catalogue>,
    pub asks: Arc<Asks>,
    pub grants: Arc<GrantStore>,
    /// The sign-ins, which keep each OAuth account's grant per app.
    pub logins: Arc<AppLogins>,
    pub relay: Arc<Relay>,
    pub emit: Emit,
}

pub struct Accounts {
    options: AccountsOptions,
    /// Held while `accounts.json` is read, changed and written.
    changes: Mutex<()>,
}

/// The keychain account of an OAuth account's grant for one app, under
/// the app's own prefix, so a removed app's leftovers hold it.
fn token_key(account: &str, app: &str) -> String {
    format!("app:{app}/account:{account}")
}

/// A finished sign-in: the name the provider gives the account, and the
/// keychain account its grant is kept under until it is the app's.
struct SignedIn {
    name: String,
    pending: String,
}

/// The keychain account of an account's secret fields.
fn secrets_key(account: &str) -> String {
    format!("account:{account}/secrets")
}

/// A failure's words, with the words of a pending sign-in the keychain
/// did not let go of.
fn with_drop(dropped: Result<(), String>, e: String) -> String {
    match dropped {
        Ok(()) => e,
        Err(kept) => format!("{e}; {kept}"),
    }
}

/// A server as an allowlist names it: `host[:port]`, lower case.
fn server_of(url: &Url) -> Option<String> {
    let host = url.host_str()?.to_lowercase();
    Some(match url.port() {
        Some(port) => format!("{host}:{port}"),
        None => host,
    })
}

/// The servers an OAuth provider signs in at and names the account at.
fn sign_in_hosts(provider: &AccountProvider) -> Vec<String> {
    let Some(oauth) = &provider.oauth else {
        return Vec::new();
    };
    let mut hosts: Vec<String> = [
        Some(&oauth.issuer),
        Some(&oauth.authorization),
        Some(&oauth.token),
        oauth.revocation.as_ref(),
        Some(&oauth.userinfo),
    ]
    .into_iter()
    .flatten()
    .filter_map(|address| Url::parse(address).ok().as_ref().and_then(server_of))
    .collect();
    hosts.sort();
    hosts.dedup();
    hosts
}

/// A server as a `host` field takes it: a name or an IPv4 address, and a
/// port from 1 to 65535 where it needs one.
const HOST_PATTERN: &str = r"^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*(:(6553[0-5]|655[0-2][0-9]|65[0-4][0-9]{2}|6[0-4][0-9]{3}|[1-5][0-9]{4}|[1-9][0-9]{0,3}))?$";

/// The form of a new account of a provider, as a JSON Schema object, which
/// the card checks before it sends and the platform at the answer: a
/// field the person must fill holds a character, a secret field is
/// written only, a server field fits `HOST_PATTERN`, and an address
/// field is an http or https URI.
fn form_of(fields: &[AccountField]) -> Map<String, Value> {
    let properties: Map<String, Value> = fields
        .iter()
        .map(|field| {
            let mut property = json!({ "type": "string", "title": field.label });
            if field.optional != Some(true) {
                property["minLength"] = json!(1);
            }
            match field.kind {
                AccountFieldKind::Secret => property["writeOnly"] = json!(true),
                AccountFieldKind::Host => {
                    property["pattern"] = json!(HOST_PATTERN);
                    property["description"] = json!(
                        "A server name, and its port where it needs one, such as imap.example.org:993"
                    );
                }
                AccountFieldKind::Url => {
                    property["format"] = json!("uri");
                    property["pattern"] = json!("^https?://");
                    property["description"] =
                        json!("An address that starts with https://, or http:// on your network");
                }
                AccountFieldKind::Text => {}
            }
            (field.name.clone(), property)
        })
        .collect();
    let required: Vec<&str> = fields
        .iter()
        .filter(|f| f.optional != Some(true))
        .map(|f| f.name.as_str())
        .collect();
    match json!({ "type": "object", "properties": properties, "required": required }) {
        Value::Object(form) => form,
        _ => Map::new(),
    }
}

impl Accounts {
    pub fn new(options: AccountsOptions) -> Arc<Accounts> {
        Arc::new(Accounts {
            options,
            changes: Mutex::new(()),
        })
    }

    /// Every kind of account: Hearthscale's own, then those of enabled
    /// packages, where no earlier one holds the id.
    pub fn providers(&self) -> Vec<AccountProvider> {
        let mut all = PROVIDERS.clone();
        for record in self.options.catalogue.records() {
            if record.state != AppState::Enabled {
                continue;
            }
            for provider in record.manifest.providers.iter().flatten() {
                if !all.iter().any(|held| held.id == provider.id) {
                    all.push(provider.clone());
                }
            }
        }
        all
    }

    fn provider(&self, id: &str) -> Result<AccountProvider, String> {
        self.providers()
            .into_iter()
            .find(|p| p.id == id)
            .ok_or_else(|| format!("no kind of account is named {id}"))
    }

    fn records(&self) -> Result<Vec<Account>, String> {
        match std::fs::read_to_string(&self.options.file) {
            Ok(text) => serde_json::from_str(&text)
                .map_err(|e| format!("{} does not parse ({e})", self.options.file.display())),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
            Err(e) => Err(format!("{}: {e}", self.options.file.display())),
        }
    }

    fn save(&self, records: &[Account]) -> Result<(), String> {
        let text = serde_json::to_string_pretty(records).map_err(|e| e.to_string())? + "\n";
        atomic_write(&self.options.file, text.as_bytes())
            .map_err(|e| format!("{}: {e}", self.options.file.display()))
    }

    fn account(&self, id: &str) -> Result<Account, String> {
        self.records()?
            .into_iter()
            .find(|a| a.id == id)
            .ok_or_else(|| format!("no account is named {id}"))
    }

    /// The apps an account is attached to.
    fn apps_of(&self, id: &str) -> Vec<String> {
        self.options
            .grants
            .list()
            .into_iter()
            .filter(|g| g.right == Right::Account && g.subject == id)
            .filter_map(|g| match g.principal {
                PrincipalRef::App { id } => Some(id),
                _ => None,
            })
            .collect()
    }

    /// The servers an account reaches: its provider's, and those its
    /// server and address fields name.
    fn hosts_of(account: &Account, provider: &AccountProvider) -> Vec<String> {
        let mut hosts: Vec<String> = provider.hosts.iter().map(|h| h.0.clone()).collect();
        for field in provider.fields.iter().flatten() {
            let Some(value) = account.fields.get(&field.name).filter(|v| !v.is_empty()) else {
                continue;
            };
            match field.kind {
                AccountFieldKind::Host => hosts.push(value.clone()),
                AccountFieldKind::Url => {
                    if let Some(server) = Url::parse(value).ok().as_ref().and_then(server_of) {
                        hosts.push(server);
                    }
                }
                AccountFieldKind::Text | AccountFieldKind::Secret => {}
            }
        }
        hosts
    }

    /// Whether an app's manifest uses a kind of account.
    fn uses(&self, app: &str, provider: &str) -> bool {
        self.options.catalogue.manifest(app).is_some_and(|m| {
            m.accounts
                .iter()
                .flatten()
                .any(|need| need.provider == provider)
        })
    }

    /// An account as an app it is attached to reads it.
    fn app_account(&self, account: &Account, app: &str) -> AppAccount {
        let listing = self.listing(account);
        AppAccount {
            lapsed: listing.lapsed.iter().any(|a| a == app),
            id: listing.id,
            provider: listing.provider,
            provider_name: listing.provider_name,
            name: listing.name,
            hosts: listing.hosts,
        }
    }

    fn listing(&self, account: &Account) -> AccountListing {
        let provider = self.provider(&account.provider).ok();
        let apps = self.apps_of(&account.id);
        let lapsed = match &provider {
            Some(p) if p.kind == AccountKind::Oauth => apps
                .iter()
                .filter(|app| self.options.logins.lapsed(&token_key(&account.id, app)))
                .cloned()
                .collect(),
            _ => Vec::new(),
        };
        AccountListing {
            id: account.id.clone(),
            provider: account.provider.clone(),
            provider_name: provider
                .as_ref()
                .map_or_else(|| account.provider.clone(), |p| p.name.clone()),
            name: account.name.clone(),
            apps,
            lapsed,
            hosts: provider.map_or_else(Vec::new, |p| Self::hosts_of(account, &p)),
        }
    }

    /// Every account, as a window lists it.
    pub fn list(&self) -> Result<Vec<AccountListing>, String> {
        Ok(self.records()?.iter().map(|a| self.listing(a)).collect())
    }

    fn manifest(&self, app: &str) -> Result<Manifest, String> {
        self.options
            .catalogue
            .manifest(app)
            .ok_or_else(|| format!("no app is named {app}"))
    }

    /// Attaches an account to an app whose manifest uses its kind.
    fn attach(&self, app: &str, account: &Account, by: PrincipalRef) -> Result<(), String> {
        let manifest = self.manifest(app)?;
        if !manifest
            .accounts
            .iter()
            .flatten()
            .any(|need| need.provider == account.provider)
        {
            return Err(format!(
                "{} uses no accounts of {}",
                manifest.name, account.provider
            ));
        }
        self.options
            .asks
            .mint(
                Grant {
                    principal: PrincipalRef::App { id: app.into() },
                    right: Right::Account,
                    subject: account.id.clone(),
                    label: format!("{} may use the account {}", manifest.name, account.name),
                    created_at: now_iso(),
                    pin: None,
                    session: None,
                },
                by,
            )
            .map_err(|e| e.to_string())?;
        (self.options.emit)(PlatformEvent::AccountsChanged);
        Ok(())
    }

    /// Takes an account off an app, its sign-in for the app ended; the
    /// words when the service may still hold the access.
    pub async fn detach(
        &self,
        app: &str,
        id: &str,
        by: PrincipalRef,
    ) -> Result<Option<String>, String> {
        let account = self.account(id)?;
        let principal = PrincipalRef::App { id: app.into() };
        self.options
            .asks
            .revoke(
                &GrantKey {
                    principal: &principal,
                    right: Right::Account,
                    subject: id,
                    session: None,
                },
                by,
            )
            .map_err(|e| e.to_string())?;
        let mut unrevoked = None;
        if let Ok(provider) = self.provider(&account.provider)
            && provider.kind == AccountKind::Oauth
        {
            let shared = !self.apps_of(id).is_empty();
            unrevoked = self
                .end_sign_in(&token_key(id, app), app, &provider, shared)
                .await;
        }
        (self.options.emit)(PlatformEvent::AccountsChanged);
        Ok(unrevoked)
    }

    /// Removes an account: its secrets first, so a keychain that keeps
    /// them refuses the removal and leaves the account as it was; then it
    /// comes off every app and its record goes. The words when the service
    /// may still hold the access.
    pub async fn remove(&self, id: &str, by: PrincipalRef) -> Result<Option<String>, Refusal> {
        self.options
            .secrets
            .delete(&secrets_key(id))
            .map_err(|e| {
                Refusal::new(
                    ErrorCode::Unavailable,
                    format!(
                        "the keychain did not let go of the account's password, so the account stays; try again ({e})"
                    ),
                )
            })?;
        let not_found = |e: String| Refusal::new(ErrorCode::NotFound, e);
        let mut unrevoked = None;
        for app in self.apps_of(id) {
            unrevoked = self
                .detach(&app, id, by.clone())
                .await
                .map_err(not_found)?
                .or(unrevoked);
        }
        let _held = self.changes.lock().unwrap_or_else(PoisonError::into_inner);
        let mut records = self.records().map_err(not_found)?;
        records.retain(|a| a.id != id);
        self.save(&records).map_err(not_found)?;
        (self.options.emit)(PlatformEvent::AccountsChanged);
        Ok(unrevoked)
    }

    /// Attaches an account from a window: a filled-in one at once, an
    /// OAuth one after a sign-in for the app that names the same account.
    pub async fn attach_from_window(
        &self,
        app: &str,
        id: &str,
        by: PrincipalRef,
    ) -> Result<(), String> {
        let account = self.account(id)?;
        let provider = self.provider(&account.provider)?;
        let manifest = self.manifest(app)?;
        if !self.uses(app, &provider.id) {
            return Err(format!(
                "{} uses no accounts of {}",
                manifest.name, provider.name
            ));
        }
        if provider.kind == AccountKind::Oauth {
            let ask = OutsideAsk {
                asks: self.options.asks.clone(),
                app: app.to_string(),
            };
            let Some(signed) = self
                .sign_in(app, &manifest, &provider, &ask, CancellationToken::new())
                .await?
            else {
                return Err("the sign-in did not finish".into());
            };
            if signed.name != account.name {
                let shared = self
                    .records()?
                    .iter()
                    .find(|a| a.provider == provider.id && a.name == signed.name)
                    .is_some_and(|a| !self.apps_of(&a.id).is_empty());
                self.end_sign_in(&signed.pending, app, &provider, shared)
                    .await;
                return Err(format!(
                    "the sign-in named {}, not {}; add that account from the app",
                    signed.name, account.name
                ));
            }
            let logins = &self.options.logins;
            if let Err(e) = logins.move_kept(&signed.pending, &token_key(&account.id, app)) {
                return Err(with_drop(logins.drop_kept(&signed.pending), e));
            }
        }
        self.attach(app, &account, by)
    }

    /// Ends a kept sign-in of an app. It is revoked at the service only
    /// when no other app holds one of the same account, since a service
    /// may end every grant of one client for an account at once. Answers
    /// the words when the service may still hold the access.
    async fn end_sign_in(
        &self,
        key: &str,
        app: &str,
        provider: &AccountProvider,
        shared: bool,
    ) -> Option<String> {
        let logins = &self.options.logins;
        if shared {
            return logins.drop_kept(key).err();
        }
        logins
            .forget_at(key, app, &sign_in_hosts(provider), &provider.name)
            .await
    }

    /// An OAuth sign-in for an app with the provider's scopes and the
    /// app's, kept under a pending key, and the name the provider gives the
    /// account. None when the person does not finish it.
    async fn sign_in(
        &self,
        app: &str,
        manifest: &Manifest,
        provider: &AccountProvider,
        ask: &dyn LoginAsk,
        signal: CancellationToken,
    ) -> Result<Option<SignedIn>, String> {
        let oauth = provider
            .oauth
            .as_ref()
            .ok_or_else(|| format!("{} names no sign-in", provider.name))?;
        let mut scopes = oauth.scopes.clone();
        for need in manifest.accounts.iter().flatten() {
            if need.provider == provider.id {
                scopes.extend(need.scopes.iter().flatten().cloned());
            }
        }
        scopes.sort();
        scopes.dedup();
        let hosts = sign_in_hosts(provider);
        let pending = token_key(&format!("pending-{}", random_hex(8)), app);
        let mut endpoints = json!({ "authorization": oauth.authorization, "token": oauth.token });
        if let Some(revocation) = &oauth.revocation {
            endpoints["revocation"] = json!(revocation);
        }
        let mut request = json!({
            "issuer": oauth.issuer,
            "clientId": oauth.client_id,
            "scopes": scopes,
            "endpoints": endpoints,
        });
        if let Some(secret) = &oauth.client_secret {
            request["clientSecret"] = json!(secret);
        }
        if let Some(params) = &oauth.params {
            request["params"] = json!(params);
        }
        let caller = LoginCaller {
            app: app.to_string(),
            name: manifest.name.clone(),
            hosts: hosts.clone(),
        };
        let logins = &self.options.logins;
        if !logins
            .sign_in_as(caller, &request, pending.clone(), ask, signal)
            .await?
        {
            return Ok(None);
        }
        let named = match logins.token_at(&pending, app, &hosts).await {
            Some(token) => self.named(app, &hosts, &oauth.userinfo, &token).await,
            None => Err("the sign-in kept no token".to_string()),
        };
        match named {
            Ok(name) => Ok(Some(SignedIn { name, pending })),
            Err(e) => Err(with_drop(logins.drop_kept(&pending), e)),
        }
    }

    /// The account a finished sign-in names, added where none of its kind
    /// holds the name, its sign-in kept as the app's; a sign-in that cannot
    /// be kept is let go.
    fn keep_signed(
        &self,
        app: &str,
        provider: &AccountProvider,
        signed: SignedIn,
    ) -> Result<Account, String> {
        let logins = &self.options.logins;
        let kept = self
            .named_account(provider, &signed.name)
            .and_then(|account| {
                logins.move_kept(&signed.pending, &token_key(&account.id, app))?;
                Ok(account)
            });
        kept.map_err(|e| with_drop(logins.drop_kept(&signed.pending), e))
    }

    /// The account of a kind with a name, added where none is held.
    fn named_account(&self, provider: &AccountProvider, name: &str) -> Result<Account, String> {
        let _held = self.changes.lock().unwrap_or_else(PoisonError::into_inner);
        let mut records = self.records()?;
        if let Some(held) = records
            .iter()
            .find(|a| a.provider == provider.id && a.name == name)
        {
            return Ok(held.clone());
        }
        let account = Account {
            id: random_hex(8),
            provider: provider.id.clone(),
            name: name.to_string(),
            created_at: now_iso(),
            fields: IndexMap::new(),
        };
        records.push(account.clone());
        self.save(&records)?;
        Ok(account)
    }

    /// The name an OpenID Connect `userinfo` answer gives the signed-in
    /// account: its email, else its preferred user name, else its subject.
    async fn named(
        &self,
        app: &str,
        hosts: &[String],
        userinfo: &str,
        token: &str,
    ) -> Result<String, String> {
        let answer = self
            .options
            .relay
            .fetch(
                app,
                &Reach {
                    hosts: hosts.to_vec(),
                    pins: Vec::new(),
                },
                &FetchParams {
                    url: userinfo.to_string(),
                    method: Some("GET".into()),
                    headers: Some(IndexMap::from([(
                        "authorization".to_string(),
                        format!("Bearer {token}"),
                    )])),
                    body: None,
                    timeout_ms: Some(30_000),
                },
                true,
            )
            .await?;
        if !(200..300).contains(&answer.status) {
            return Err(format!("{userinfo} answered {}", answer.status));
        }
        let body = STANDARD.decode(&answer.body).map_err(|e| e.to_string())?;
        let info: Value = serde_json::from_slice(&body).map_err(|e| e.to_string())?;
        ["email", "preferred_username", "sub"]
            .iter()
            .find_map(|key| {
                info.get(*key)
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty())
            })
            .map(str::to_string)
            .ok_or_else(|| format!("{userinfo} names no email, user name or subject"))
    }

    /// A new filled-in account from a form's values, which fit its form;
    /// its secret fields go to the keychain.
    fn create(
        &self,
        provider: &AccountProvider,
        values: &Map<String, Value>,
    ) -> Result<Account, String> {
        let mut fields = IndexMap::new();
        let mut secrets = Map::new();
        let mut name = None;
        for field in provider.fields.iter().flatten() {
            let value = values
                .get(&field.name)
                .and_then(Value::as_str)
                .map(str::trim)
                .unwrap_or_default();
            if value.is_empty() {
                if field.optional == Some(true) {
                    continue;
                }
                return Err(format!("{} is needed", field.label));
            }
            let kept = match field.kind {
                AccountFieldKind::Host => value.to_lowercase(),
                AccountFieldKind::Url => Url::parse(value)
                    .map_err(|_| format!("{}: {value} is not a web address", field.label))?
                    .to_string(),
                AccountFieldKind::Text | AccountFieldKind::Secret => value.to_string(),
            };
            if field.kind == AccountFieldKind::Text && name.is_none() {
                name = Some(kept.clone());
            }
            if field.kind == AccountFieldKind::Secret {
                secrets.insert(field.name.clone(), Value::String(kept));
            } else {
                fields.insert(field.name.clone(), kept);
            }
        }
        let account = Account {
            id: random_hex(8),
            provider: provider.id.clone(),
            name: name.ok_or_else(|| format!("{} names no field of words", provider.name))?,
            created_at: now_iso(),
            fields,
        };
        self.options
            .secrets
            .set(
                &secrets_key(&account.id),
                &Value::Object(secrets).to_string(),
            )
            .map_err(|e| e.to_string())?;
        let _held = self.changes.lock().unwrap_or_else(PoisonError::into_inner);
        let mut records = self.records()?;
        records.push(account.clone());
        self.save(&records)?;
        Ok(account)
    }

    /// A filled-in account for an app: one held, picked on a card, or a new
    /// one from a form.
    async fn add_fields(
        &self,
        app: &str,
        provider: &AccountProvider,
        purpose: &str,
        ask: &dyn LoginAsk,
        signal: CancellationToken,
    ) -> Result<Option<Account>, String> {
        let held: Vec<Account> = self
            .records()?
            .into_iter()
            .filter(|a| a.provider == provider.id)
            .filter(|a| !self.apps_of(&a.id).iter().any(|held| held == app))
            .collect();
        let facts = AskFacts {
            title: Some(provider.name.clone()),
            purpose: Some(purpose.to_string()),
            ..AskFacts::default()
        };
        if !held.is_empty() {
            let mut options: Vec<AskOption> = held
                .iter()
                .map(|a| AskOption {
                    id: format!("use:{}", a.id),
                    label: format!("Use {}", a.name),
                    pick: None,
                    grant: None,
                })
                .collect();
            options.push(AskOption {
                id: "new".into(),
                label: "Add another account".into(),
                pick: None,
                grant: None,
            });
            let picked = ask
                .ask(
                    AppCard {
                        kind: AskKind::Core(CoreAskKind::Account),
                        facts: facts.clone(),
                        options,
                        deadline: None,
                    },
                    signal.clone(),
                )
                .await;
            if !picked.allow {
                return Ok(None);
            }
            if let Some(id) = picked
                .option
                .as_deref()
                .and_then(|o| o.strip_prefix("use:"))
            {
                return held
                    .into_iter()
                    .find(|a| a.id == id)
                    .map(Some)
                    .ok_or_else(|| format!("no account of {} is named {id}", provider.name));
            }
        }
        let filled = ask
            .ask(
                AppCard {
                    kind: AskKind::Core(CoreAskKind::Account),
                    facts: AskFacts {
                        schema: Some(form_of(provider.fields.as_deref().unwrap_or_default())),
                        ..facts
                    },
                    options: vec![AskOption {
                        id: "add".into(),
                        label: "Add".into(),
                        pick: None,
                        grant: None,
                    }],
                    deadline: None,
                },
                signal,
            )
            .await;
        match filled.content.filter(|_| filled.allow) {
            Some(values) => self.create(provider, &values).map(Some),
            None => Ok(None),
        }
    }
}

#[async_trait]
impl jshost::accounts::Accounts for Accounts {
    fn attached(&self, app: &str) -> Result<Vec<AppAccount>, String> {
        Ok(self
            .records()?
            .iter()
            .filter(|a| self.uses(app, &a.provider))
            .filter(|a| self.apps_of(&a.id).iter().any(|held| held == app))
            .map(|a| self.app_account(a, app))
            .collect())
    }

    /// The servers of the accounts attached to an app; none while
    /// `accounts.json` does not read, which `list` reports.
    fn hosts_for(&self, app: &str) -> Vec<String> {
        self.attached(app)
            .into_iter()
            .flatten()
            .flat_map(|a| a.hosts)
            .collect()
    }

    async fn add(
        &self,
        app: &str,
        provider: &str,
        ask: &dyn LoginAsk,
        signal: CancellationToken,
    ) -> Result<Option<AppAccount>, String> {
        let manifest = self.manifest(app)?;
        let need = manifest
            .accounts
            .iter()
            .flatten()
            .find(|need| need.provider == provider)
            .ok_or_else(|| format!("{} uses no accounts of {provider}", manifest.name))?;
        let provider = self.provider(provider)?;
        let added = match provider.kind {
            AccountKind::Fields => {
                self.add_fields(app, &provider, &need.purpose, ask, signal)
                    .await?
            }
            AccountKind::Oauth => self
                .sign_in(app, &manifest, &provider, ask, signal)
                .await?
                .map(|signed| self.keep_signed(app, &provider, signed))
                .transpose()?,
        };
        let Some(account) = added else {
            return Ok(None);
        };
        self.attach(app, &account, PrincipalRef::App { id: app.into() })?;
        Ok(Some(self.app_account(&account, app)))
    }

    async fn credential(&self, app: &str, id: &str) -> Result<AccountCredential, String> {
        let refused = || format!("the account {id} is not attached to this app");
        if !self.apps_of(id).iter().any(|a| a == app) {
            return Err(refused());
        }
        let account = self.account(id)?;
        if !self.uses(app, &account.provider) {
            return Err(refused());
        }
        let provider = self.provider(&account.provider)?;
        match provider.kind {
            AccountKind::Fields => {
                let mut fields = account.fields.clone();
                if let Some(text) = self
                    .options
                    .secrets
                    .get(&secrets_key(id))
                    .map_err(|e| e.to_string())?
                {
                    let secrets: Map<String, Value> =
                        serde_json::from_str(&text).map_err(|e| e.to_string())?;
                    for (name, value) in secrets {
                        if let Value::String(value) = value {
                            fields.insert(name, value);
                        }
                    }
                }
                Ok(AccountCredential::Fields { fields })
            }
            AccountKind::Oauth => self
                .options
                .logins
                .token_at(&token_key(id, app), app, &sign_in_hosts(&provider))
                .await
                .map(|access_token| AccountCredential::Oauth { access_token })
                .ok_or_else(|| format!("{} needs a new sign-in for this app", account.name)),
        }
    }
}
