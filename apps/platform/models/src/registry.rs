//! The provider registry: every source of model cards this daemon reaches,
//! merged into one catalogue under one id scheme, `<provider>/<model>`;
//! the roles a person set per kind and the cards they gave apps by hand;
//! and one streaming completion on a card. This device's Server is derived
//! at every start and cannot be removed; a paired Server is a record
//! dialled over iroh by its endpoint id, and a Server of the linked account
//! follows the account's directory; Ollama and LM Studio are found on
//! their ports; an OpenAI-compatible endpoint is a record the person wrote.
//! The daemon starts with every provider down and serves through an
//! unreachable one: sessions stay readable and a turn refuses in words.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, Weak};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use authority::secrets::{KeychainStore, iroh_secret};
use contract::app::{AgentDefinition, ModelKind};
use contract::models::{
    ADAPTER, AppCards, AppEffective, AppEffectiveModel, CHAT, CardState, CatalogModelState,
    CompletionDelta, Effective, EffectiveModel, HubListing, HubRepository, HubSearch,
    InstallTarget, ModelCard, ModelDownload, ModelEvent, ModelList, ModelServer, ModelSource,
    ModelsAnswer, PairedInstall, PlanState, Priority, ProviderKind, ProviderStatus,
    ProviderSummary, Recommended, RemoteServer, Roles, UTILITY,
};
use contract::session::{AskFacts, AskOption, ModelLocation, Usage};
use futures_util::future::join_all;
use indexmap::{IndexMap, IndexSet};
use iroh::SecretKey;
use serde_json::{Map, Value, json};
use store::assets::AssetStore;
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;
use toolkit::fence::{FENCE_RULES, fenced};
use toolkit::files::atomic_write;

use crate::adapters::{
    Failure, REACH_DEADLINE, RUNTIMES, RecordFacts, Runtime, Shown, answers, cards_from, place,
};
use crate::hearthd::{
    EngineLink, IROH_ALPN, KNOCK_ALPN, LOOPBACK_PORT, LinkError, LinkEvents, MDNS_SERVICE,
    ModelCatalog, PreparedPlan, Residency, ServerAccount, VisionRow, cards_of, cramped,
    endpoint_id_of, hello, plans, ranked, recommended, role_kind, vision_rows,
};
use crate::model_api::{ApiModel, Serving, Unserved};
use crate::openai::{
    Call, Endpoint, Hold, Key, ModelError, Progress, body_json, data_url, refusal_of, send,
    stream_chat, truthy,
};
use crate::{AppCatalogue, EnabledApp};
use net::dial::{Dial, Dialer, endpoint_id_from, hang_up};
use net::http::{Answer, Http};
use ports::Log;

const LOCAL_ENGINE_ID: &str = "hearthd";

/// How long a Server's count of a text's tokens may take.
const COUNT_DEADLINE: Duration = Duration::from_secs(30);

/// What the vision model is asked to do for a picture.
const DESCRIBER: &str = "You describe pictures for another assistant that cannot see them. Report only what the picture holds: its layout, what it shows, and every readable line of text copied out exactly. Do not answer the request, do not advise, and do not state anything the picture does not show.";

/// What a vision model is asked to do with a picture, and the context its
/// load must hold, where the picture and the answer need more than any.
pub struct Look<'a> {
    pub system: &'a str,
    pub ask: &'a str,
    pub max_tokens: u64,
    pub context: Option<u64>,
    pub priority: Priority,
}

impl Look<'_> {
    /// A description for a model that cannot see, capped at `max_tokens`.
    pub fn description(max_tokens: u64) -> Look<'static> {
        Look {
            system: DESCRIBER,
            ask: "Describe the picture.",
            max_tokens,
            context: None,
            priority: Priority::Interactive,
        }
    }
}

/// Why a completion failed: words before any provider answered, or what
/// the provider answered.
pub enum Failed {
    Words(String),
    Model(ModelError),
}

impl Failed {
    pub fn message(self) -> String {
        match self {
            Failed::Words(words) => words,
            Failed::Model(e) => e.message,
        }
    }
}

/// What the card of a model install shows: the model by the name its
/// Server shows it under, what it takes on that Server's disk once
/// installed, and the Server on another computer that installs it, by its
/// name; none for this computer's own.
#[derive(Clone)]
pub struct InstallCard {
    pub model: String,
    pub size_bytes: u64,
    pub server: Option<String>,
}

impl InstallCard {
    /// What the card states, as an app's backend and its view raise it.
    pub fn facts(self) -> AskFacts {
        AskFacts {
            model: Some(self.model),
            size_bytes: Some(self.size_bytes),
            server: self.server,
            ..AskFacts::default()
        }
    }

    /// The one answer the card offers beside its refusal.
    pub fn options() -> Vec<AskOption> {
        vec![AskOption {
            id: "install".into(),
            label: "Install".into(),
            pick: None,
            grant: None,
        }]
    }
}

/// A model install a Server planned for an app: the Server, by its
/// endpoint and its name, the plan's digest, the id of the card the model
/// installs as, what the person's card shows, whether the plan waits for
/// the person's yes, and why the model does not fit the kind the app
/// asked for, where it does not.
pub struct InstallPlan {
    endpoint: Endpoint,
    local: bool,
    server: String,
    digest: String,
    card: String,
    shown: InstallCard,
    prepared: bool,
    misfit: Option<String>,
}

impl InstallPlan {
    /// Whether the plan waits for the person's yes; one the Server holds
    /// as asked, under way or done does not.
    pub fn prepared(&self) -> bool {
        self.prepared
    }

    /// What the person's card shows.
    pub fn shown(&self) -> InstallCard {
        self.shown.clone()
    }

    /// The id of the card the model installs as.
    pub fn card(&self) -> &str {
        &self.card
    }

    /// Why the model is not one the app may install as it asked, in words:
    /// a model that serves no app's requests, or one of another kind than
    /// the app named.
    pub fn misfit(&self) -> Option<&str> {
        self.misfit.as_deref()
    }
}

/// One request of a Server's control plane, its answer read as JSON, null
/// for none; a refusal or a Server that does not answer, in words.
async fn asked(endpoint: &Endpoint, call: Call<'_>, server: &str) -> Result<Value, String> {
    let answer = send(endpoint, call)
        .await
        .map_err(|e| format!("{server} did not answer: {}", e.message))?;
    let ok = answer.ok();
    let status = answer.status;
    let bytes = answer.bytes(None).await?;
    let read: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    if ok {
        return Ok(read);
    }
    let words = read
        .pointer("/error/message")
        .and_then(Value::as_str)
        .map_or_else(|| format!("it answered HTTP {status}"), str::to_string);
    Err(format!("{server} refused: {words}"))
}

/// The query of a search of a Server's Discover, in its own words: `task`,
/// `q` for the words to look for, and `sort`.
fn discover_query(search: &HubSearch) -> String {
    let mut query = url::form_urlencoded::Serializer::new(String::new());
    query.append_pair("task", search.task.as_str());
    if let Some(words) = &search.search {
        query.append_pair("q", words);
    }
    if let Some(sort) = search.sort {
        query.append_pair("sort", sort.as_str());
    }
    if let Some(language) = &search.language {
        query.append_pair("language", language);
    }
    query.finish()
}

/// A repository a Server's Discover names, `<owner>/<name>`, each part
/// made of the characters a Hugging Face id takes; or the refusal in
/// words.
fn repository_of(repo: &str) -> Result<(&str, &str), String> {
    let words = || format!("\"{repo}\" is not a Hugging Face repository, <owner>/<name>");
    let (owner, name) = repo.split_once('/').ok_or_else(words)?;
    let part = |part: &str| {
        !part.is_empty()
            && part != "."
            && part != ".."
            && part
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
    };
    if !part(owner) || !part(name) {
        return Err(words());
    }
    Ok((owner, name))
}

/// The reason a Server closes a dial from a peer it holds no grant for,
/// which the peer reads back off the closed connection.
const NOT_APPROVED: &str = "not_approved";

/// A paired Server that did not answer is dialled again after
/// `FIRST_REDIAL`, then after twice as long each time, up to `REDIAL`, so one
/// that restarts serves again within seconds.
const FIRST_REDIAL: Duration = Duration::from_secs(2);
const REDIAL: Duration = Duration::from_secs(30);

/// How long a refusing Server is dialled at that pace, long enough for a
/// person to allow this computer there, before it drops to every
/// `REFUSED_REDIAL`. A dial of a computer that already waits raises nothing
/// new on that Server.
const REFUSED_QUICKLY: Duration = Duration::from_secs(600);
const REFUSED_REDIAL: Duration = Duration::from_secs(600);

/// How long after the platform's start this computer's Server may still be
/// starting: the client starts it beside the platform, and a cold start
/// can take most of a minute.
const SERVER_START: Duration = Duration::from_secs(120);

/// How long a knock waits for the Server to close the connection.
const ASKED: Duration = Duration::from_secs(5);

/// The local-plane deadline of a call that waits on the account service.
const ACCOUNT_DEADLINE: Duration = Duration::from_secs(20);

const MANAGE_PROBE: Duration = Duration::from_secs(5);

const LOCAL_SERVER: &str = "This device\u{2019}s Server";

/// Hands one event to the event stream.
pub type Emit = Arc<dyn Fn(ModelEvent) + Send + Sync>;

pub struct RegistryOptions {
    pub data_root: PathBuf,
    /// The inference Server's data root, where its token lives on Linux.
    pub inference_root: PathBuf,
    /// Where `provider:<id>` keys and the iroh secret live; never the file.
    pub secrets: Arc<KeychainStore>,
    pub assets: Arc<AssetStore>,
    /// The enabled apps, whose manifests name the tasks of the cards they
    /// need.
    pub apps: Arc<dyn AppCatalogue>,
    pub emit: Emit,
    /// Where a request that meets a provider that does not answer leaves
    /// what its connection met.
    pub log: Arc<dyn Log>,
}

/// Whether a name can be a Hugging Face user or organisation: one path
/// segment of ASCII letters, digits, `-`, `_` and `.`.
pub fn publisher_named(owner: &str) -> bool {
    !owner.is_empty()
        && owner != "."
        && owner != ".."
        && owner
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
}

/// What a request reads when a provider does not answer, naming it as the
/// person knows it: this computer's Server, a paired Server by its
/// computer's name, any other provider by its label.
fn away_words(record: &Record) -> String {
    if record.id == LOCAL_ENGINE_ID {
        "This device\u{2019}s Hearthscale Server does not answer. Start it, then try again.".into()
    } else if let Some(remote) = &record.remote {
        format!(
            "{} does not answer. It may be off, or not on a network this device can reach.",
            remote.name
        )
    } else {
        format!("{} does not answer. Try again later.", record.label)
    }
}

/// Why a registry change did not happen: a refusal in words, or a fault
/// no refusal foresaw.
pub enum Error {
    Refused(String),
    Failed(String),
}

impl From<String> for Error {
    fn from(words: String) -> Self {
        Error::Refused(words)
    }
}

impl From<&str> for Error {
    fn from(words: &str) -> Self {
        Error::Refused(words.to_string())
    }
}

/// One provider as it is configured: what the person wrote in
/// `<data>/providers.json`, or what the registry derived at this start.
#[derive(Clone)]
struct Record {
    id: String,
    kind: ProviderKind,
    /// True for a record the registry recomputes at every start.
    derived: bool,
    label: String,
    base_url: Option<String>,
    context_tokens: Option<u64>,
    tools: Option<bool>,
    vision: Option<bool>,
    remote: Option<RemoteServer>,
    /// A paired Server that is a device of the linked account.
    account: bool,
    /// Added by the account's directory, so it leaves with the account; one
    /// the person added stays.
    from_account: bool,
}

impl Record {
    /// A record from what the file holds, or none for one that names no id,
    /// kind or label.
    fn stored(fields: &Map<String, Value>) -> Option<Record> {
        let mut record = Record {
            id: fields.get("id")?.as_str()?.to_string(),
            kind: serde_json::from_value(fields.get("kind")?.clone()).ok()?,
            derived: false,
            label: String::new(),
            base_url: None,
            context_tokens: None,
            tools: None,
            vision: None,
            remote: fields.get("remote").and_then(|remote| {
                Some(RemoteServer {
                    endpoint_id: remote.get("endpointId")?.as_str()?.to_string(),
                    name: remote
                        .get("name")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string(),
                })
            }),
            account: fields.get("account").and_then(Value::as_bool) == Some(true),
            from_account: fields.get("fromAccount").and_then(Value::as_bool) == Some(true),
        };
        record.apply(fields);
        Some(record)
    }

    /// Takes every field a person may state that the map holds.
    fn apply(&mut self, fields: &Map<String, Value>) {
        if let Some(label) = fields.get("label").and_then(Value::as_str) {
            self.label = label.to_string();
        }
        if let Some(base) = fields.get("baseUrl").and_then(Value::as_str) {
            self.base_url = Some(base.to_string());
        }
        if let Some(tokens) = fields.get("contextTokens").and_then(Value::as_u64) {
            self.context_tokens = Some(tokens);
        }
        if let Some(tools) = fields.get("tools").and_then(Value::as_bool) {
            self.tools = Some(tools);
        }
        if let Some(vision) = fields.get("vision").and_then(Value::as_bool) {
            self.vision = Some(vision);
        }
    }

    /// Where the record's bytes go. A paired Server is `lan` with no host to
    /// read: iroh dials an endpoint id, and the machine is one the person
    /// owns.
    fn location(&self) -> ModelLocation {
        if self.remote.is_some() {
            return ModelLocation::Lan;
        }
        place(self.base_url.as_deref().unwrap_or(""))
    }
}

/// One part of the file, empty where the file holds none.
fn field<T: Default + serde::de::DeserializeOwned>(file: &Value, name: &str) -> Result<T, String> {
    match file.get(name).filter(|v| !v.is_null()) {
        Some(value) => serde_json::from_value(value.clone()).map_err(|e| e.to_string()),
        None => Ok(T::default()),
    }
}

/// A model installed for an app on the person's yes, which becomes the
/// app's model of its kind once it is ready: its card, the app, and when
/// the yes came, in milliseconds since the epoch.
#[derive(Clone, PartialEq, serde::Serialize, serde::Deserialize)]
struct Adopting {
    card: String,
    app: String,
    at: u64,
}

/// Where a model waiting to become an app's own stands.
enum Standing {
    Ready,
    Waits,
    Ended,
}

/// `<data>/providers.json`: only what a person authored, and the models
/// their yes installs for an app that wait to become its own. A record and
/// an override keep every field and the order the file holds them in.
#[derive(Default, serde::Serialize)]
struct ProvidersFile {
    providers: Vec<Map<String, Value>>,
    overrides: Map<String, Value>,
    roles: IndexMap<String, String>,
    apps: IndexMap<String, IndexMap<String, String>>,
    /// The languages a person speaks to each app, by app id.
    languages: IndexMap<String, Vec<String>>,
    adopting: Vec<Adopting>,
}

impl ProvidersFile {
    fn read(text: &str) -> Result<ProvidersFile, String> {
        let parsed: Value = serde_json::from_str(text).map_err(|e| e.to_string())?;
        Ok(ProvidersFile {
            providers: field(&parsed, "providers")?,
            overrides: field(&parsed, "overrides")?,
            roles: field(&parsed, "roles")?,
            apps: field(&parsed, "apps")?,
            languages: field(&parsed, "languages")?,
            adopting: field(&parsed, "adopting")?,
        })
    }

    fn override_of(&self, id: &str) -> Option<&Map<String, Value>> {
        self.overrides.get(id).and_then(Value::as_object)
    }

    fn stored_mut(&mut self, id: &str) -> Option<&mut Map<String, Value>> {
        self.providers
            .iter_mut()
            .find(|p| p.get("id").and_then(Value::as_str) == Some(id))
    }
}

struct State {
    /// Names this state among the ones that held its id, so the answer of
    /// a probe that outlived its record lands nowhere.
    serial: u64,
    record: Record,
    /// None while a paired Server's dial has not answered an address.
    endpoint: Option<Endpoint>,
    cards: Vec<ModelCard>,
    /// When the provider last answered its cards, in milliseconds since
    /// the epoch; 0 before it has.
    listed_at: u64,
    status: ProviderStatus,
    message: Option<String>,
    checked_at: u64,
    has_key: bool,
    link: Option<EngineLink>,
    dial: Option<Arc<Dial>>,
    /// Whether a dial of a paired Server that did not answer waits to run.
    redialing: bool,
    misses: u32,
    refused_since: Option<Instant>,
    endpoint_id: Option<String>,
    /// The id a Server named in its last greeting.
    server_id: Option<String>,
    /// The Server has no route for token counts; it is asked again once it
    /// greets again.
    uncounted: bool,
    /// The hold a provider's requests wait under: held while its Server
    /// reports a load, and kept by the frames its streams receive.
    hold: Arc<Hold>,
    /// The row a Server names as its image describer, and the rows on the
    /// machine that read pictures, in catalogue order.
    vision_model: Option<String>,
    vision_rows: Vec<VisionRow>,
    /// The card a Server recommends for its computer for each role, by
    /// role.
    recommended: HashMap<String, String>,
    /// The cards a Server recommends for its computer for each kind, best
    /// first.
    ranked: HashMap<String, Vec<String>>,
    /// Whether a Server's computer runs models on a graphics device.
    graphics: bool,
    /// Why a Server could not read what is recommended for its computer.
    unrecommended: Option<String>,
    /// The cards a Server says its computer cannot hold with room to spare,
    /// which a pick nothing recommends passes over, with its words why.
    cramped: HashMap<String, String>,
    /// The cards whose model the Server's frames report downloading, each
    /// with whether a frame of another state said the download ended; an
    /// ended download shows once its card no longer states `downloading`.
    downloading: HashMap<String, bool>,
    manages: Option<bool>,
}

/// What a window reads of one provider: its row without the time of its
/// last check, its cards, the card it recommends for each role, and the
/// cards it says its computer cannot hold with room to spare, with its
/// words why.
#[derive(PartialEq)]
struct Seen {
    row: ProviderSummary,
    cards: Vec<ModelCard>,
    recommended: Vec<(String, String)>,
    cramped: Vec<(String, String)>,
}

impl State {
    /// Why the provider does not answer, in the words a request reads:
    /// the plain words of one that is not reached, else its row's own;
    /// none while it answers.
    fn away(&self) -> Option<String> {
        match self.status {
            ProviderStatus::Ready => None,
            ProviderStatus::Unreachable => Some(away_words(&self.record)),
            _ => self.message.clone(),
        }
    }

    /// The provider stopped answering: its last cards stay listed and
    /// cannot run, each saying why, so none offers a download or an ask.
    fn unanswered(&mut self) {
        let words = self.away();
        for card in &mut self.cards {
            card.state = CardState::Unavailable;
            card.reason = words.clone();
            card.progress = None;
        }
    }

    /// What a window reads of the provider right now, so a probe that moved
    /// nothing emits nothing.
    fn seen(&self) -> Seen {
        let sorted = |map: &HashMap<String, String>| {
            let mut pairs: Vec<(String, String)> = map
                .iter()
                .map(|(key, value)| (key.clone(), value.clone()))
                .collect();
            pairs.sort();
            pairs
        };
        Seen {
            row: ProviderSummary {
                checked_at: 0,
                ..self.wire()
            },
            cards: self.cards.clone(),
            recommended: sorted(&self.recommended),
            cramped: sorted(&self.cramped),
        }
    }

    fn wire(&self) -> ProviderSummary {
        let record = &self.record;
        ProviderSummary {
            id: record.id.clone(),
            kind: record.kind,
            label: record.label.clone(),
            location: record.location(),
            status: self.status,
            message: self.message.clone(),
            checked_at: self.checked_at,
            has_key: self.has_key,
            base_url: record
                .base_url
                .clone()
                .filter(|b| !b.is_empty() && record.remote.is_none()),
            context_tokens: record.context_tokens,
            tools: record.tools,
            vision: record.vision,
            remote: record.remote.clone(),
            account: record.account,
            endpoint_id: self.endpoint_id.clone().filter(|e| !e.is_empty()),
            server_id: self.server_id.clone(),
        }
    }

    /// The words a paired Server's row says when it is not serving. A
    /// refusal and an absence are different facts and never read the same;
    /// it says "has not approved" rather than "declined", because the
    /// engine closes the same way whether the question was answered no or
    /// never at all.
    fn word_machine(&mut self, close_reason: Option<String>) {
        let name = self
            .record
            .remote
            .as_ref()
            .map_or(self.record.label.clone(), |r| r.name.clone());
        let refused = close_reason.is_some_and(|r| r.contains(NOT_APPROVED));
        if refused {
            self.manages = None;
        }
        self.refused_since = if refused {
            self.refused_since.or_else(|| Some(Instant::now()))
        } else {
            None
        };
        self.status = if refused {
            ProviderStatus::Unauthenticated
        } else {
            ProviderStatus::Unreachable
        };
        self.message = Some(if refused {
            format!(
                "{name} has not approved this device. Approve it on that device, then check again."
            )
        } else {
            format!(
                "{name} did not answer. It may be off, or not on a network this device can reach."
            )
        });
        self.checked_at = now();
    }

    fn awaits_redial(&self) -> bool {
        matches!(
            self.status,
            ProviderStatus::Unreachable | ProviderStatus::Unauthenticated
        )
    }

    fn redial_wait(&self) -> Duration {
        let refused_long = self.status == ProviderStatus::Unauthenticated
            && self
                .refused_since
                .is_some_and(|since| since.elapsed() >= REFUSED_QUICKLY);
        if refused_long {
            REFUSED_REDIAL
        } else {
            REDIAL.min(FIRST_REDIAL * 2u32.pow(self.misses.min(4)))
        }
    }

    /// A Server of another contract major serves nothing here; its row says
    /// so in the Server's words.
    fn refuse(&mut self, message: String) {
        self.manages = None;
        self.status = ProviderStatus::Error;
        self.message = Some(message);
        self.checked_at = now();
    }

    /// What one residency frame of a model says of its download, as the
    /// frames to emit. A frame of a model downloading keeps the download
    /// and, where the model is a card, shows what has arrived; a frame of
    /// another state ends a download kept.
    fn residency(&mut self, card: &str, frame: &Residency) -> Vec<ModelDownload> {
        if frame.state == CatalogModelState::Downloading {
            self.downloading.insert(card.to_string(), false);
            let Some(shown) = self.cards.iter_mut().find(|c| c.id == card) else {
                return Vec::new();
            };
            shown.state = CardState::Downloading;
            if frame.progress.is_some() {
                shown.progress = frame.progress.clone();
            }
            return vec![ModelDownload {
                card: card.to_string(),
                state: CardState::Downloading,
                progress: frame.progress.clone(),
                reason: None,
            }];
        }
        match self.downloading.get_mut(card) {
            Some(ended) => {
                *ended = true;
                self.ended_downloads(false)
            }
            None => Vec::new(),
        }
    }

    /// The downloads the Server's frames said ended whose card no longer
    /// states `downloading`, each once, with the state the download left
    /// its card in and the Server's words why. A download stays kept while
    /// no frame said it ended, so a catalogue read before the download
    /// started ends nothing. One whose model the catalogue lists as no card
    /// ends unseen once a catalogue was read after its end, `catalogued`.
    fn ended_downloads(&mut self, catalogued: bool) -> Vec<ModelDownload> {
        let cards = &self.cards;
        let mut ended = Vec::new();
        self.downloading.retain(|id, over| {
            if !*over {
                return true;
            }
            let Some(card) = cards.iter().find(|c| c.id == *id) else {
                return !catalogued;
            };
            if card.state == CardState::Downloading {
                return true;
            }
            ended.push(ModelDownload {
                card: id.clone(),
                state: card.state,
                progress: None,
                reason: card.reason.clone(),
            });
            false
        });
        ended
    }

    /// An installed runtime whose server does not run says so in its own
    /// words, and its last cards stay listed and cannot run.
    fn stop(&mut self, words: &str) {
        self.status = ProviderStatus::Stopped;
        self.message = Some(words.to_string());
        for card in &mut self.cards {
            card.state = CardState::Unavailable;
        }
    }
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

/// The provider a card id names: what comes before its first slash.
fn provider_of(card: &str) -> &str {
    card.split_once('/').map_or(card, |(provider, _)| provider)
}

/// The model a card asks its provider for: what comes after the provider.
pub(crate) fn model_of(card: &ModelCard) -> &str {
    card.id.get(card.provider.len() + 1..).unwrap_or("")
}

/// The keychain account one record's key lives under.
fn key_account(provider: &str) -> String {
    format!("provider:{provider}")
}

/// A label as an id: the characters a card id and a keychain account can
/// carry, and nothing else.
fn slug(label: &str) -> String {
    let mut out = String::new();
    let mut dash = false;
    for c in label.to_lowercase().chars() {
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            out.push(c);
            dash = false;
        } else if !dash {
            out.push('-');
            dash = true;
        }
    }
    let out = out.strip_prefix('-').unwrap_or(&out);
    out.strip_suffix('-').unwrap_or(out).to_string()
}

/// A base URL with one trailing slash taken off.
fn trimmed_base(base: &str) -> String {
    base.strip_suffix('/').unwrap_or(base).to_string()
}

/// The refusal a malformed field earns, or none when every field the body
/// states is the type the record holds.
fn shape(body: &Value) -> Option<String> {
    if let Some(tokens) = body.get("contextTokens") {
        let whole = tokens.as_f64().is_some_and(|n| n.fract() == 0.0 && n > 0.0);
        if !whole {
            return Some("a context window is a whole number of tokens above zero".into());
        }
    }
    for field in ["label", "baseUrl", "key"] {
        if body.get(field).is_some_and(|v| !v.is_string()) {
            return Some(format!("{field} is text"));
        }
    }
    for field in ["tools", "vision"] {
        if body.get(field).is_some_and(|v| !v.is_boolean()) {
            return Some(format!("{field} is true or false"));
        }
    }
    if let Some(base) = body.get("baseUrl").and_then(Value::as_str) {
        let rest = base
            .strip_prefix("http://")
            .or_else(|| base.strip_prefix("https://"));
        if !rest.is_some_and(|r| !r.is_empty() && !r.chars().any(char::is_whitespace)) {
            return Some("a base URL starts with http:// or https://".into());
        }
    }
    None
}

/// Puts what a fence means at the head of the system message, or adds a
/// system message that says it where the request has none.
fn explain_fences(messages: &mut Vec<Value>) {
    match messages.first_mut() {
        Some(first) if first.get("role").and_then(Value::as_str) == Some("system") => {
            match first.get_mut("content") {
                Some(Value::String(text)) => *text = format!("{FENCE_RULES}\n\n{text}"),
                Some(Value::Array(parts)) => {
                    parts.insert(0, json!({ "type": "text", "text": FENCE_RULES }));
                }
                _ => first["content"] = json!(FENCE_RULES),
            }
        }
        _ => messages.insert(0, json!({ "role": "system", "content": FENCE_RULES })),
    }
}

/// A reason as the end of a sentence.
fn ended(reason: &str) -> String {
    if reason.ends_with(['.', '!', '?']) {
        reason.to_string()
    } else {
        format!("{reason}.")
    }
}

/// Words as a sentence lists them: "a", "a and b", "a, b and c", with the
/// conjunction given.
pub(crate) fn listed(words: &[String], conjunction: &str) -> String {
    match words {
        [] => String::new(),
        [one] => one.clone(),
        [rest @ .., last] => format!("{} {conjunction} {last}", rest.join(", ")),
    }
}

/// The Hugging Face tasks an app's manifest needs of its card of a kind.
fn tasks_of(app: &EnabledApp, kind: &str) -> Vec<String> {
    app.models
        .iter()
        .find(|(named, _)| named.as_str() == kind)
        .and_then(|(_, need)| need.tasks.clone())
        .unwrap_or_default()
}

/// What a request of a kind needs of its card: the kind, tools where an
/// agent takes them, the Hugging Face tasks its app's manifest names for
/// the kind, and the models the agent's author recommends.
struct Need {
    kind: String,
    tools: bool,
    tasks: Vec<String>,
    recommend: Vec<String>,
}

impl Need {
    fn of(kind: &str, agent: Option<&AgentDefinition>, tasks: &[String]) -> Need {
        match agent {
            Some(agent) => Need {
                kind: agent.model.kind.as_str().to_string(),
                tools: agent.model.tools.unwrap_or(false),
                tasks: tasks.to_vec(),
                recommend: agent.model.recommend.clone().unwrap_or_default(),
            },
            None => Need {
                kind: kind.to_string(),
                tools: false,
                tasks: tasks.to_vec(),
                recommend: Vec::new(),
            },
        }
    }

    /// Whether a card meets the need: its kind, tools where the need takes
    /// them, and every task the need names among the card's.
    fn met_by(&self, card: &ModelCard) -> bool {
        let does = |task: &String| card.tasks.iter().flatten().any(|t| t == task);
        card.kind.as_str() == self.kind
            && (!self.tools || card.tools == Some(true))
            && self.tasks.iter().all(does)
    }

    fn words(&self) -> String {
        let article = if self.kind.starts_with(['a', 'e', 'i', 'o', 'u']) {
            "an"
        } else {
            "a"
        };
        let mut words = format!("{article} {} model", self.kind);
        if self.tools {
            words.push_str(" that takes tool definitions");
        }
        if !self.tasks.is_empty() {
            let comma = if self.tools { "," } else { "" };
            words.push_str(&format!("{comma} for {}", listed(&self.tasks, "and")));
        }
        words
    }
}

/// Where a choice is made: the session's own model, the app it runs for
/// with the name a person sees it under where it is enabled and the tasks
/// its manifest needs of the kind, and the agent whose need it meets.
#[derive(Default, Clone, Copy)]
struct Context<'a> {
    app: Option<&'a str>,
    name: Option<&'a str>,
    tasks: &'a [String],
    agent: Option<&'a AgentDefinition>,
    session: Option<&'a str>,
}

type Choice = Result<(ModelCard, ModelSource), String>;

struct Inner {
    file: ProvidersFile,
    states: IndexMap<String, State>,
    /// What each enabled app's model of a kind last answered, by app and
    /// kind.
    told: HashMap<(String, String), EffectiveModel>,
}

impl Inner {
    fn cards(&self) -> impl Iterator<Item = &ModelCard> {
        self.states.values().flat_map(|state| state.cards.iter())
    }

    fn card(&self, id: &str) -> Option<&ModelCard> {
        self.cards().find(|card| card.id == id)
    }

    fn name_of(&self, id: &str) -> String {
        self.card(id)
            .map_or(id.to_string(), |card| card.label.clone())
    }

    fn label(&self, provider: &str) -> String {
        self.states
            .get(provider)
            .map_or(provider.to_string(), |s| s.record.label.clone())
    }

    /// The words of a card whose provider does not answer, naming the
    /// provider as the person knows it; none while it answers.
    fn away_of(&self, id: &str) -> Option<String> {
        self.states
            .get(provider_of(id))
            .filter(|state| state.status == ProviderStatus::Unreachable)
            .map(|state| away_words(&state.record))
    }

    /// The card an id names, or the reason in words it cannot serve a
    /// request. A chat card without a window is listed and cannot run,
    /// because everything a turn sends is sized on that number.
    fn usable(&self, id: &str) -> Result<ModelCard, String> {
        let found = self
            .states
            .values()
            .find_map(|state| state.cards.iter().find(|c| c.id == id).map(|c| (state, c)));
        if let Some(away) = self.away_of(id) {
            return Err(away);
        }
        let Some((state, card)) = found else {
            // A runtime found stopped since the daemon started lists no
            // cards, and says why.
            let provider = self.states.get(provider_of(id));
            return Err(match provider {
                Some(p) if p.status == ProviderStatus::Stopped && p.message.is_some() => {
                    p.message.clone().unwrap_or_default()
                }
                _ => "no provider on this device serves it".into(),
            });
        };
        if state.status != ProviderStatus::Ready {
            return Err(state
                .message
                .clone()
                .unwrap_or_else(|| format!("{} is not reachable", state.record.label)));
        }
        match card.state {
            CardState::Absent => {
                return Err("the engine that serves it has not downloaded it".into());
            }
            CardState::Downloading => return Err("it is still downloading".into()),
            CardState::Unavailable => {
                return Err(card
                    .reason
                    .clone()
                    .unwrap_or_else(|| "the engine that serves it cannot run it".into()));
            }
            CardState::Ready => {}
        }
        if card.kind == *CHAT && card.context_tokens.is_none() {
            return Err("it states no context window".into());
        }
        Ok(card.clone())
    }

    /// Why a card's model is not installed again, in words: it is on its
    /// Server or on its way there; none for a card that is neither or that
    /// no provider lists.
    fn installed(&self, id: &str) -> Option<String> {
        let card = self.card(id)?;
        let server = self.label(&card.provider);
        match card.state {
            CardState::Ready => Some(format!("{} is already on {server}", card.label)),
            CardState::Downloading => {
                Some(format!("{} is already on its way to {server}", card.label))
            }
            CardState::Absent | CardState::Unavailable => None,
        }
    }

    /// A card of a kind an id names, or the reason in words.
    fn usable_of(&self, id: &str, kind: &str) -> Result<ModelCard, String> {
        let card = self.usable(id)?;
        if card.kind != *kind {
            return Err(format!("it answers as {}, not {kind}", card.kind.as_str()));
        }
        Ok(card)
    }

    /// Every usable card of a kind, or of every kind, in catalogue order.
    fn offered(&self, kind: Option<&str>) -> Vec<ModelCard> {
        self.states
            .values()
            .filter(|state| state.status == ProviderStatus::Ready)
            .flat_map(|state| state.cards.iter())
            .filter(|card| kind.is_none_or(|kind| card.kind == *kind))
            .filter(|card| self.usable(&card.id).is_ok())
            .cloned()
            .collect()
    }

    /// An adapter is no choice: a job names it.
    fn kinds(&self, enabled: &[EnabledApp]) -> Vec<String> {
        let mut kinds: IndexSet<String> = IndexSet::from([CHAT.to_string()]);
        kinds.extend(
            self.cards()
                .map(|card| card.kind.as_str())
                .filter(|kind| *kind != ADAPTER)
                .map(str::to_string),
        );
        kinds.extend(
            self.file
                .roles
                .keys()
                .filter(|role| *role != UTILITY)
                .cloned(),
        );
        kinds.extend(
            self.file
                .apps
                .values()
                .flat_map(|cards| cards.keys().cloned()),
        );
        for app in enabled {
            kinds.extend(app.agent.iter().map(|a| a.model.kind.as_str().to_string()));
            kinds.extend(app.models.keys().map(|kind| kind.as_str().to_string()));
        }
        kinds.into_iter().collect()
    }

    /// The card a request of a kind runs on, and where the choice came
    /// from: the session's own model, the card the person gave the app, the
    /// role of the kind, then the card of `recommended`. A card a person
    /// chose is never replaced: an unusable one refuses in words. A kind of
    /// none is the utility role.
    fn choose(&self, kind: Option<&str>, context: Context<'_>) -> Choice {
        let Some(kind) = kind else {
            return self.utility(self.choose(Some(CHAT), context));
        };
        let need = Need::of(kind, context.agent, context.tasks);
        let chosen = |id: &str, what: &str, remedy: &str, source: ModelSource| -> Choice {
            let name = self.name_of(id);
            match self.usable(id) {
                // A provider that does not answer names its own remedy.
                Err(reason) if self.away_of(id).is_some() => {
                    Err(format!("{what}, {name}, is not available: {reason}"))
                }
                Err(reason) => Err(format!(
                    "{what}, {name}, is not available: {} {remedy}",
                    ended(&reason)
                )),
                Ok(card) if !need.met_by(&card) => {
                    Err(format!("{what}, {name}, is not {}.", need.words()))
                }
                Ok(card) => Ok((card, source)),
            }
        };
        if let Some(session) = context.session {
            return chosen(
                session,
                "The model this session uses",
                "Pick another model.",
                ModelSource::Session,
            );
        }
        let app_card = context
            .app
            .and_then(|app| self.file.apps.get(app))
            .and_then(|cards| cards.get(&need.kind));
        if let Some(app_card) = app_card {
            let whose = context.name.or(context.app).unwrap_or("");
            return chosen(
                app_card,
                &format!("The model chosen for {whose}"),
                "Pick another one in Settings.",
                ModelSource::App,
            );
        }
        if let Some(role) = self.file.roles.get(&need.kind) {
            return chosen(
                role,
                &format!("The {} model", need.kind),
                "Pick another one in Settings.",
                ModelSource::Role,
            );
        }
        if let Some(card) = self.recommended(&need) {
            return Ok((card, ModelSource::Recommended));
        }
        Err(self.unmet(&need, context.agent))
    }

    /// The card a context names for a need, in the order `choose` reads
    /// them: the session's own, the app's, then the role's.
    fn named<'a>(&'a self, need: &Need, context: &Context<'a>) -> Option<&'a str> {
        context
            .session
            .or_else(|| {
                context
                    .app
                    .and_then(|app| self.file.apps.get(app))
                    .and_then(|cards| cards.get(&need.kind))
                    .map(String::as_str)
            })
            .or_else(|| self.file.roles.get(&need.kind).map(String::as_str))
    }

    /// Why no card meets a need, in words, with what the person does about
    /// it: the Server on this computer is not running, the cards that meet
    /// it leave too little room for everything else, the one that meets it
    /// is still downloading, none is on this computer yet, the Server could
    /// not read what is recommended for it, or no provider offers one.
    fn unmet(&self, need: &Need, agent: Option<&AgentDefinition>) -> String {
        let subject = match agent {
            Some(agent) => format!("{} needs {}", agent.name, need.words()),
            None => format!("No {} model is set", need.kind),
        };
        let local = self.states.get(LOCAL_ENGINE_ID);
        if local.is_some_and(|state| state.status != ProviderStatus::Ready) {
            return format!(
                "{subject}, and the Server on this device is not running. Start it in Settings, Providers."
            );
        }
        let cramped = self
            .meeting(need)
            .iter()
            .find_map(|card| self.cramped_words(&card.id).map(String::from));
        if let Some(words) = cramped {
            return format!("{subject}. {words}");
        }
        let met: Vec<&ModelCard> = self.cards().filter(|card| need.met_by(card)).collect();
        if let Some(card) = met.iter().find(|c| c.state == CardState::Downloading) {
            return format!("{subject}, and {} is still downloading.", card.label);
        }
        if met
            .iter()
            .any(|c| c.state == CardState::Absent && c.provider == LOCAL_ENGINE_ID)
        {
            return format!(
                "{subject}, and none is on this device yet. Download one from the model picker, or add a provider in Settings, Providers."
            );
        }
        let paired = met.iter().find(|c| {
            c.state == CardState::Absent
                && self.states.get(&c.provider).is_some_and(|s| {
                    s.record.kind == ProviderKind::Hearthd && s.record.remote.is_some()
                })
        });
        if let Some(card) = paired {
            let label = self.label(&card.provider);
            return format!(
                "{subject}, and none is on {label} yet. Press Ask {label} on one in the model picker; it installs once the person there approves."
            );
        }
        if let Some(words) = local.and_then(|state| state.unrecommended.as_ref()) {
            return format!("{subject}. {words}");
        }
        format!("{subject}, and no provider offers one. Add a provider in Settings, Providers.")
    }

    /// The card a need runs on while no one chose one, among the usable
    /// cards that meet it in catalogue order: the first an agent's author
    /// recommends, else the one a Server recommends for its computer for
    /// the need's kind, this computer's own Server first, else the first
    /// whose Server does not say its computer cannot hold it with room to
    /// spare.
    fn recommended(&self, need: &Need) -> Option<ModelCard> {
        let mut offered = self.meeting(need);
        let authors = need.recommend.iter().find_map(|name| {
            offered
                .iter()
                .position(|card| card.id.split_once('/').map(|(_, model)| model) == Some(name))
        });
        let at = authors
            .or_else(|| self.servers_pick(&offered, &need.kind))
            .or_else(|| {
                offered
                    .iter()
                    .position(|card| self.cramped_words(&card.id).is_none())
            })?;
        Some(offered.swap_remove(at))
    }

    /// The words of a card's Server why its computer cannot hold it with
    /// room to spare, or none where it can.
    fn cramped_words(&self, id: &str) -> Option<&String> {
        self.states.values().find_map(|state| state.cramped.get(id))
    }

    /// The usable cards that meet a need, in catalogue order.
    fn meeting(&self, need: &Need) -> Vec<ModelCard> {
        self.offered(Some(&need.kind))
            .into_iter()
            .filter(|card| need.met_by(card))
            .collect()
    }

    /// Where among `offered` the card a Server recommends for `role`
    /// stands, this computer's own Server first.
    fn servers_pick(&self, offered: &[ModelCard], role: &str) -> Option<usize> {
        let local = self.states.get(LOCAL_ENGINE_ID).into_iter();
        local
            .chain(self.states.values())
            .filter_map(|state| state.recommended.get(role))
            .find_map(|card| offered.iter().position(|c| c.id == *card))
    }

    /// The utility role over the chat choice of the same context: the
    /// utility model the person set, used alone, else the one a Server
    /// recommends for its computer where it is ready, else that chat card,
    /// under the source of a card no one chose for the role.
    fn utility(&self, chat: Choice) -> Choice {
        match self.utility_role() {
            None => {
                let mut offered = self.offered(Some(CHAT));
                match self.servers_pick(&offered, UTILITY) {
                    Some(at) => Ok((offered.swap_remove(at), ModelSource::Recommended)),
                    None => chat.map(|(card, _)| (card, ModelSource::Recommended)),
                }
            }
            Some(Ok(card)) => Ok((card, ModelSource::Role)),
            Some(Err((_, words))) => Err(words),
        }
    }

    /// The card the utility role names, when the person set one: usable,
    /// or the role's card and the reason in words it is not.
    fn utility_role(&self) -> Option<Result<ModelCard, (String, String)>> {
        let set = self.file.roles.get(UTILITY)?;
        Some(self.usable_of(set, CHAT).map_err(|reason| {
            let words = match self.away_of(set) {
                Some(_) => format!(
                    "The utility model, {}, is not available: {reason}",
                    self.name_of(set)
                ),
                None => format!(
                    "The utility model, {}, is not available: {} Pick another one in Settings, Providers.",
                    self.name_of(set),
                    ended(&reason)
                ),
            };
            (set.clone(), words)
        }))
    }

    /// The choice of `choose` as the wire states it.
    fn effective(&self, kind: Option<&str>, context: Context<'_>) -> EffectiveModel {
        match self.choose(kind, context) {
            Ok((card, source)) => EffectiveModel::Chosen {
                card: card.id,
                source,
            },
            Err(reason) => EffectiveModel::Refused { card: (), reason },
        }
    }

    /// Where a model waiting to become an app's own stands by the cards its
    /// provider lists. Ready where its card is, on a provider that is not a
    /// paired Server. Ended where its provider is gone, or where the
    /// provider listed its cards after the yes with this one absent, as a
    /// cancelled or failed download leaves it, or missing, as a deleted
    /// download from Hugging Face leaves it. Waiting while it downloads or
    /// cannot run yet, as before its runtime is installed, while no list
    /// came since the yes, and always on a paired Server, whose install
    /// requests settle it.
    fn standing(&self, held: &Adopting) -> Standing {
        let Some(state) = self.states.get(provider_of(&held.card)) else {
            return Standing::Ended;
        };
        if state.record.remote.is_some() {
            return Standing::Waits;
        }
        let card = state
            .cards
            .iter()
            .find(|c| c.id == held.card)
            .map(|c| c.state);
        match card {
            Some(CardState::Ready) => Standing::Ready,
            _ if state.listed_at <= held.at => Standing::Waits,
            Some(CardState::Downloading | CardState::Unavailable) => Standing::Waits,
            Some(CardState::Absent) | None => Standing::Ended,
        }
    }

    /// An enabled app's choice of a kind, as `ctx.models.list` answers it
    /// in `chosen`.
    fn chosen(&self, app: &EnabledApp, kind: &str) -> EffectiveModel {
        let agent = app.agent.as_ref().filter(|a| a.model.kind == *kind);
        let tasks = tasks_of(app, kind);
        let context = Context {
            app: Some(&app.id),
            name: Some(&app.name),
            tasks: &tasks,
            agent,
            session: None,
        };
        self.effective(Some(kind), context)
    }

    /// One app's choice of a kind as the wire states it: the choice of
    /// `choose`, and every card that meets the need, in any state, in
    /// catalogue order.
    fn app_effective(
        &self,
        app: &EnabledApp,
        kind: &str,
        agent: Option<&AgentDefinition>,
    ) -> AppEffectiveModel {
        let tasks = tasks_of(app, kind);
        let need = Need::of(kind, agent, &tasks);
        AppEffectiveModel {
            effective: self.effective(
                Some(kind),
                Context {
                    app: Some(&app.id),
                    name: Some(&app.name),
                    tasks: &tasks,
                    agent,
                    session: None,
                },
            ),
            candidates: self
                .cards()
                .filter(|card| need.met_by(card))
                .map(|card| card.id.clone())
                .collect(),
        }
    }

    /// The refusal a card earns for a slot of a kind, or none.
    fn fits(&self, card_id: &str, kind: &str, slot: &str) -> Option<String> {
        let Some(card) = self.card(card_id) else {
            return Some(format!("no model \"{card_id}\" in the catalogue"));
        };
        (card.kind != *kind).then(|| {
            format!(
                "\"{card_id}\" answers as {}, and {slot} needs {kind}",
                card.kind.as_str(),
            )
        })
    }

    fn apps(&self) -> IndexMap<String, AppCards> {
        self.file
            .apps
            .iter()
            .map(|(app, cards)| (app.clone(), AppCards(cards.clone())))
            .collect()
    }
}

pub struct Registry {
    inner: Mutex<Inner>,
    options: RegistryOptions,
    http: Http,
    shown: Shown,
    serials: AtomicU64,
    started: Instant,
    /// Whether this computer's Server has answered since the start.
    server_answered: AtomicBool,
    dialer: Mutex<Option<Arc<Dialer>>>,
    me: Weak<Registry>,
}

impl Registry {
    /// Reads the file, derives this device's Server, attaches every record
    /// the person wrote, probes the records of this computer, looks for the
    /// runtimes and settles the models waiting to become an app's own
    /// against what they listed. A Server on another computer is dialled
    /// after the start, since a dial to a computer that is off takes longer
    /// than a client waits for the daemon. A file that does not read fails
    /// the start.
    pub async fn start(options: RegistryOptions) -> Result<Arc<Registry>, String> {
        let path = options.data_root.join("providers.json");
        let file = match std::fs::read_to_string(&path) {
            Ok(text) => ProvidersFile::read(&text)?,
            Err(_) => ProvidersFile::default(),
        };
        let http = net::http::client()?;
        let registry = Arc::new_cyclic(|me| Registry {
            inner: Mutex::new(Inner {
                file,
                states: IndexMap::new(),
                told: HashMap::new(),
            }),
            options,
            http,
            shown: Shown::default(),
            serials: AtomicU64::new(0),
            started: Instant::now(),
            server_answered: AtomicBool::new(false),
            dialer: Mutex::new(None),
            me: me.clone(),
        });
        {
            let mut inner = registry.lock();
            registry.add(
                &mut inner,
                Record {
                    id: LOCAL_ENGINE_ID.into(),
                    kind: ProviderKind::Hearthd,
                    derived: true,
                    label: "This device".into(),
                    base_url: Some(format!("http://127.0.0.1:{LOOPBACK_PORT}")),
                    context_tokens: None,
                    tools: None,
                    vision: None,
                    remote: None,
                    account: false,
                    from_account: false,
                },
            );
            let stored: Vec<Record> = inner
                .file
                .providers
                .iter()
                .filter_map(Record::stored)
                .collect();
            for record in stored {
                registry.add(&mut inner, record);
            }
            let ids: Vec<String> = inner.states.keys().cloned().collect();
            for id in ids {
                let has_key = registry.has_key(&id);
                if let Some(state) = inner.states.get_mut(&id) {
                    state.has_key = has_key;
                }
            }
        }
        let (remote, here): (Vec<_>, Vec<_>) = registry
            .lock()
            .states
            .iter()
            .map(|(id, state)| (id.clone(), state.record.remote.is_some()))
            .partition(|(_, remote)| *remote);
        for (id, _) in remote {
            let registry = registry.clone();
            tokio::spawn(async move {
                registry.probe(&id).await;
                registry.changed(&id);
            });
        }
        join_all(here.iter().map(|(id, _)| registry.probe(id))).await;
        registry.discover().await;
        registry.settle_adopting();
        registry.moved_choices();
        Ok(registry)
    }

    pub async fn close(&self) {
        let dials: Vec<Arc<Dial>> = {
            let mut inner = self.lock();
            inner
                .states
                .values_mut()
                .filter_map(|state| {
                    if let Some(link) = state.link.take() {
                        link.close();
                    }
                    state.dial.take()
                })
                .collect()
        };
        for dial in dials {
            dial.close();
        }
        let dialer = self.dialer.lock().unwrap_or_else(|e| e.into_inner()).take();
        if let Some(dialer) = dialer {
            dialer.close().await;
        }
    }

    fn dialer(&self) -> Result<Arc<Dialer>, String> {
        let mut held = self.dialer.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(dialer) = held.as_ref() {
            return Ok(dialer.clone());
        }
        let key = iroh_secret(&self.options.secrets)?;
        let dialer = Arc::new(Dialer::new(SecretKey::from_bytes(&key), MDNS_SERVICE));
        *held = Some(dialer.clone());
        Ok(dialer)
    }

    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn has_key(&self, id: &str) -> bool {
        matches!(self.options.secrets.get(&key_account(id)), Ok(Some(_)))
    }

    /// Tells that a provider moved, and settles the models waiting to
    /// become an app's own against the cards as they are now.
    fn changed(&self, provider: &str) {
        (self.options.emit)(ModelEvent::ProviderChanged {
            provider: provider.to_string(),
        });
        for event in self.moved_choices() {
            (self.options.emit)(event);
        }
        self.settle_adopting();
    }

    /// Reads each enabled app's model of every kind, and answers each that
    /// differs from what it last answered as the event that tells it.
    fn moved_choices(&self) -> Vec<ModelEvent> {
        let enabled = self.options.apps.enabled();
        let mut inner = self.lock();
        let kinds = inner.kinds(&enabled);
        let mut moved = Vec::new();
        for app in &enabled {
            for kind in kinds.iter().filter_map(|kind| ModelKind::parse(kind)) {
                let chosen = inner.chosen(app, kind.as_str());
                let key = (app.id.clone(), kind.as_str().to_string());
                if inner.told.get(&key) != Some(&chosen) {
                    inner.told.insert(key, chosen.clone());
                    moved.push(ModelEvent::Chosen {
                        app: app.id.clone(),
                        kind,
                        chosen,
                    });
                }
            }
        }
        moved
    }

    fn write(&self, inner: &Inner) -> Result<(), Error> {
        let text =
            serde_json::to_string_pretty(&inner.file).map_err(|e| Error::Failed(e.to_string()))?;
        atomic_write(
            &self.options.data_root.join("providers.json"),
            format!("{text}\n").as_bytes(),
        )
        .map_err(|e| Error::Failed(e.to_string()))
    }

    /// Runs a step on a state while it is the one a probe started on.
    fn with_state<T>(
        &self,
        id: &str,
        serial: u64,
        step: impl FnOnce(&mut State) -> T,
    ) -> Option<T> {
        let mut inner = self.lock();
        let state = inner.states.get_mut(id).filter(|s| s.serial == serial)?;
        Some(step(state))
    }

    fn add(&self, inner: &mut Inner, mut record: Record) {
        if record.derived
            && let Some(fields) = inner.file.override_of(&record.id)
        {
            record.apply(fields);
        }
        let endpoint = self.endpoint_for(&record);
        let message = record
            .remote
            .as_ref()
            .filter(|_| !record.account)
            .map(|r| format!("Waiting for {} to approve this device.", r.name));
        let state = State {
            serial: self.serials.fetch_add(1, Ordering::Relaxed),
            endpoint,
            cards: Vec::new(),
            listed_at: 0,
            status: ProviderStatus::Unreachable,
            message,
            checked_at: 0,
            has_key: false,
            link: None,
            dial: None,
            redialing: false,
            misses: 0,
            refused_since: None,
            endpoint_id: record.remote.as_ref().map(|r| r.endpoint_id.clone()),
            server_id: None,
            uncounted: false,
            hold: Arc::new(Hold::default()),
            vision_model: None,
            vision_rows: Vec::new(),
            recommended: HashMap::new(),
            ranked: HashMap::new(),
            graphics: false,
            unrecommended: None,
            cramped: HashMap::new(),
            downloading: HashMap::new(),
            manages: None,
            record,
        };
        inner.states.insert(state.record.id.clone(), state);
    }

    /// The endpoint one record speaks through. This device's Server answers
    /// to the install's own inference token; every other record answers to
    /// the key the person pasted, and a paired Server to neither, because
    /// the iroh grant is already the principal there.
    fn endpoint_for(&self, record: &Record) -> Option<Endpoint> {
        let base = record.base_url.as_deref().filter(|b| !b.is_empty())?;
        let openai = if record.kind == ProviderKind::OpenaiCompatible {
            base.to_string()
        } else {
            format!("{base}/v1")
        };
        let key = if record.remote.is_some() {
            Key::None
        } else if record.id == LOCAL_ENGINE_ID {
            Key::Inference(self.options.inference_root.clone())
        } else {
            Key::Keychain(self.options.secrets.clone(), key_account(&record.id))
        };
        Some(Endpoint::new(
            &record.id,
            base,
            &openai,
            record.kind == ProviderKind::Hearthd,
            self.http.clone(),
            key,
            away_words(record),
            self.options.log.clone(),
        ))
    }

    /// The runtimes a person installed themselves, where their own settings
    /// say they serve, all at once. One whose server answers is a record
    /// serving its models; one that is installed and silent is a record that
    /// says so, whose models stay listed and cannot run; one that is
    /// neither leaves nothing behind. Run at boot and on every read of the
    /// providers, so a runtime started or stopped after the daemon shows at
    /// once.
    pub async fn discover(&self) {
        join_all(RUNTIMES.iter().map(|runtime| self.find(runtime))).await;
    }

    async fn find(&self, runtime: &Runtime) {
        let stated = self
            .lock()
            .file
            .override_of(runtime.id)
            .and_then(|o| o.get("baseUrl"))
            .and_then(Value::as_str)
            .map(String::from);
        let base_url = stated.unwrap_or_else(runtime.base_url);
        let installed = (runtime.installed)();
        let known = self.lock().states.get(runtime.id).map(State::seen);
        let before = match known {
            Some(before) => {
                let mut inner = self.lock();
                let moved = inner
                    .states
                    .get(runtime.id)
                    .is_some_and(|s| s.record.base_url.as_deref() != Some(base_url.as_str()));
                if moved {
                    let record = inner.states.get(runtime.id).map(|s| s.record.clone());
                    if let Some(mut record) = record {
                        record.base_url = Some(base_url.clone());
                        let endpoint = self.endpoint_for(&record);
                        if let Some(state) = inner.states.get_mut(runtime.id) {
                            state.record = record;
                            state.endpoint = endpoint;
                        }
                    }
                }
                Some(before)
            }
            None => {
                if !installed && !answers(&self.http, &format!("{base_url}{}", runtime.probe)).await
                {
                    return;
                }
                let has_key = self.has_key(runtime.id);
                let mut inner = self.lock();
                self.add(
                    &mut inner,
                    Record {
                        id: runtime.id.into(),
                        kind: runtime.kind,
                        derived: true,
                        label: runtime.label.into(),
                        base_url: Some(base_url),
                        context_tokens: None,
                        tools: None,
                        vision: None,
                        remote: None,
                        account: false,
                        from_account: false,
                    },
                );
                if let Some(state) = inner.states.get_mut(runtime.id) {
                    state.has_key = has_key;
                }
                None
            }
        };
        self.probe(runtime.id).await;
        let mut inner = self.lock();
        let Some(state) = inner.states.get(runtime.id) else {
            return;
        };
        if state.status == ProviderStatus::Unreachable && !installed {
            inner.states.shift_remove(runtime.id);
            drop(inner);
            self.changed(runtime.id);
            return;
        }
        let moved = Some(state.seen()) != before;
        drop(inner);
        if moved {
            self.changed(runtime.id);
        }
    }

    /// Every provider as a surface reads it.
    pub fn statuses(&self) -> Vec<ProviderSummary> {
        self.lock().states.values().map(State::wire).collect()
    }

    /// The merged catalogue, every provider, the roles, the app cards, the
    /// effective choice of each kind, and each enabled app's choices, with
    /// its own agent's need for the agent's kind.
    pub fn models(&self, enabled: &[EnabledApp]) -> ModelsAnswer {
        let inner = self.lock();
        let kinds = inner.kinds(enabled);
        let app_effective = enabled
            .iter()
            .map(|app| {
                let choices = kinds
                    .iter()
                    .map(|kind| {
                        let agent = app.agent.as_ref().filter(|a| a.model.kind == **kind);
                        (kind.clone(), inner.app_effective(app, kind, agent))
                    })
                    .collect();
                (app.id.clone(), AppEffective(choices))
            })
            .collect();
        let mut effective: IndexMap<String, EffectiveModel> = kinds
            .iter()
            .map(|kind| {
                let choice = inner.effective(Some(kind.as_str()), Context::default());
                (kind.clone(), choice)
            })
            .collect();
        effective.insert(UTILITY.into(), inner.effective(None, Context::default()));
        ModelsAnswer {
            providers: inner.states.values().map(State::wire).collect(),
            cards: inner.cards().cloned().collect(),
            roles: Roles(inner.file.roles.clone()),
            apps: inner.apps(),
            effective: Effective(effective),
            recommended: Recommended(
                kinds
                    .iter()
                    .map(|kind| {
                        let card = inner.recommended(&Need::of(kind, None, &[])).map(|c| c.id);
                        (kind.clone(), card)
                    })
                    .collect(),
            ),
            app_effective,
        }
    }

    /// The cards Hearthscale recommends of a kind, best first, in every state,
    /// this computer's own Server first.
    pub fn recommended_cards(&self, kind: &str) -> Vec<ModelCard> {
        let inner = self.lock();
        let local = inner.states.get(LOCAL_ENGINE_ID);
        let others = inner
            .states
            .iter()
            .filter(|(id, _)| id.as_str() != LOCAL_ENGINE_ID)
            .map(|(_, state)| state);
        local
            .into_iter()
            .chain(others)
            .filter(|state| state.status == ProviderStatus::Ready)
            .flat_map(|state| {
                state
                    .ranked
                    .get(kind)
                    .into_iter()
                    .flatten()
                    .filter_map(|id| state.cards.iter().find(|card| card.id == *id).cloned())
            })
            .collect()
    }

    /// The cards of a kind, a task and a state an app may run a request on
    /// or install, in catalogue order: the usable ones for `ready`, else
    /// the ones in that state of every provider that answers. With them,
    /// the app's choice of the kind asked, or else of each kind the
    /// catalogue's answer names, with its agent's need for the agent's
    /// kind and its manifest's for each kind.
    pub fn list(
        &self,
        app: &EnabledApp,
        kind: Option<&str>,
        task: Option<&str>,
        state: CardState,
    ) -> ModelList {
        let inner = self.lock();
        let cards = match state {
            CardState::Ready => inner.offered(kind),
            _ => inner
                .states
                .values()
                .filter(|s| s.status == ProviderStatus::Ready)
                .flat_map(|s| s.cards.iter())
                .filter(|card| card.state == state && kind.is_none_or(|kind| card.kind == *kind))
                .cloned()
                .collect(),
        };
        let cards = cards
            .into_iter()
            .filter(|card| task.is_none_or(|task| card.tasks.iter().flatten().any(|t| t == task)))
            .collect();
        let kinds = match kind {
            Some(ADAPTER) => Vec::new(),
            Some(kind) => vec![kind.to_string()],
            None => inner.kinds(std::slice::from_ref(app)),
        };
        let chosen = kinds
            .into_iter()
            .map(|kind| {
                let choice = inner.chosen(app, &kind);
                (kind, choice)
            })
            .collect();
        ModelList { cards, chosen }
    }

    /// Whether a provider has a record.
    pub fn knows(&self, provider: &str) -> bool {
        self.lock().states.contains_key(provider)
    }

    /// The endpoint a provider answers on, or none while it has none.
    pub fn endpoint_of(&self, provider: &str) -> Option<Endpoint> {
        self.lock()
            .states
            .get(provider)
            .and_then(|s| s.endpoint.clone())
    }

    /// This device's own Server, whose local plane the download and the
    /// library read speak to.
    pub fn local(&self) -> Result<Endpoint, String> {
        self.endpoint_of(LOCAL_ENGINE_ID)
            .ok_or_else(|| "this device has no inference engine record".into())
    }

    /// The card a request of a kind runs on for an app: the usable card of
    /// the kind the caller names, or else the card the app runs the kind
    /// on; or the reason in words.
    pub fn card_named(
        &self,
        app: Option<&str>,
        kind: &str,
        model: Option<&str>,
    ) -> Result<ModelCard, String> {
        match model {
            Some(model) => {
                let inner = self.lock();
                inner
                    .usable_of(model, kind)
                    .map_err(|words| match inner.away_of(model) {
                        Some(away) => away,
                        None => format!("{model} cannot run: {words}"),
                    })
            }
            None => self.card_for(app, kind),
        }
    }

    /// What a choice reads of an enabled app for a kind: the Hugging Face
    /// tasks its manifest needs of its card, and the name a person sees it
    /// under; neither for no app, or one that is not enabled.
    fn app_of(&self, app: Option<&str>, kind: &str) -> (Vec<String>, Option<String>) {
        let Some(app) = app else {
            return (Vec::new(), None);
        };
        self.options
            .apps
            .enabled()
            .into_iter()
            .find(|a| a.id == app)
            .map(|a| (tasks_of(&a, kind), Some(a.name)))
            .unwrap_or_default()
    }

    /// The card a kind runs on for an app and its agent, as the wire
    /// states it.
    pub fn effective_for(
        &self,
        kind: &str,
        app: &str,
        agent: Option<&AgentDefinition>,
    ) -> EffectiveModel {
        let (tasks, name) = self.app_of(Some(app), kind);
        let context = Context {
            app: Some(app),
            name: name.as_deref(),
            tasks: &tasks,
            agent,
            ..Context::default()
        };
        self.lock().effective(Some(kind), context)
    }

    /// Whether a provider loads a model with at least the context a request
    /// states: a Server does.
    pub fn sizes_context(&self, provider: &str) -> bool {
        self.lock()
            .states
            .get(provider)
            .is_some_and(|state| state.record.kind == ProviderKind::Hearthd)
    }

    /// Every usable chat card, in catalogue order.
    pub fn chat_cards(&self) -> Vec<ModelCard> {
        self.lock().offered(Some(CHAT))
    }

    /// The card an app's own request of a kind runs on, or the card of the
    /// kind's role for no app at all.
    pub fn card_for(&self, app: Option<&str>, kind: &str) -> Result<ModelCard, String> {
        let (tasks, name) = self.app_of(app, kind);
        let context = Context {
            app,
            name: name.as_deref(),
            tasks: &tasks,
            ..Context::default()
        };
        self.lock()
            .choose(Some(kind), context)
            .map(|(card, _)| card)
    }

    /// The card a session's next turn runs on, by the rule of `resolve`, as
    /// the wire states it.
    pub fn effective_chat(
        &self,
        app: &str,
        agent: &AgentDefinition,
        session_model: Option<&str>,
    ) -> EffectiveModel {
        let (tasks, name) = self.app_of(Some(app), CHAT);
        let context = Context {
            app: Some(app),
            name: name.as_deref(),
            tasks: &tasks,
            agent: Some(agent),
            session: session_model,
        };
        self.lock().effective(Some(CHAT), context)
    }

    /// The name a card shows under, or its id when the catalogue lists it
    /// no more.
    pub fn name_of(&self, id: &str) -> String {
        self.lock().name_of(id)
    }

    /// Whether the catalogue lists a card, in any state.
    pub fn lists(&self, id: &str) -> bool {
        self.lock().card(id).is_some()
    }

    /// The card the utility role runs on for no app at all.
    pub fn utility_card(&self) -> Result<ModelCard, String> {
        self.lock()
            .choose(None, Context::default())
            .map(|(card, _)| card)
    }

    /// Whether the chat card a session cannot have now may come with this
    /// computer's Server, which may still be starting: one is installed,
    /// it has not answered or refused since the platform started,
    /// `SERVER_START` has not passed, and the card the context names is the
    /// Server's, or it names none.
    pub fn awaits_server(
        &self,
        app: &str,
        agent: &AgentDefinition,
        session_model: Option<&str>,
    ) -> bool {
        let starting = !self.server_answered.load(Ordering::Relaxed)
            && self.started.elapsed() < SERVER_START
            && crate::hearthd::read_inference_token(&self.options.inference_root).is_ok();
        if !starting {
            return false;
        }
        let (tasks, name) = self.app_of(Some(app), CHAT);
        let context = Context {
            app: Some(app),
            name: name.as_deref(),
            tasks: &tasks,
            agent: Some(agent),
            session: session_model,
        };
        let need = Need::of(CHAT, Some(agent), &tasks);
        self.lock()
            .named(&need, &context)
            .is_none_or(|card| provider_of(card) == LOCAL_ENGINE_ID)
    }

    /// The chat card a session's turn runs on: the session's own model, the
    /// app's card, the role, then what the agent needs.
    pub fn resolve(
        &self,
        app: &str,
        agent: &AgentDefinition,
        session_model: Option<&str>,
    ) -> Result<ModelCard, String> {
        let (tasks, name) = self.app_of(Some(app), CHAT);
        let context = Context {
            app: Some(app),
            name: name.as_deref(),
            tasks: &tasks,
            agent: Some(agent),
            session: session_model,
        };
        self.lock()
            .choose(Some(CHAT), context)
            .map(|(card, _)| card)
    }

    /// Starts loading a provider's model on the Server that holds it,
    /// before a request needs it, with at least `context` tokens of
    /// context; a model of any other provider loads nothing. Nothing waits
    /// for the answer: the load shows in the residency frames, and a load
    /// that fails is the next request's to report.
    pub fn warm(&self, provider: &str, model: &str, context: Option<u64>) {
        let endpoint = self
            .lock()
            .states
            .get(provider)
            .filter(|s| s.record.kind == ProviderKind::Hearthd)
            .and_then(|s| s.endpoint.clone());
        let Some(endpoint) = endpoint else {
            return;
        };
        let path = format!("/control/models/{model}/warm");
        let body = context.map(|tokens| json!({ "contextTokens": tokens }));
        tokio::spawn(async move {
            let _ = send(&endpoint, Call::post(&path, body.as_ref())).await;
        });
    }

    /// The window a card states now, as its provider last listed it.
    pub fn window_of(&self, card: &str) -> Option<u64> {
        self.lock().card(card).and_then(|c| c.context_tokens)
    }

    /// The tokens a text takes on a model of a Server, counted by the
    /// model's own tokenizer; none for a model of any other provider, for a
    /// model the Server does not hold loaded, and when the Server does not
    /// answer the count.
    pub async fn count(&self, provider: &str, model: &str, text: &str) -> Option<u64> {
        let endpoint = self
            .lock()
            .states
            .get(provider)
            .filter(|s| s.record.kind == ProviderKind::Hearthd && !s.uncounted)
            .and_then(|s| s.endpoint.clone())?;
        let body = json!({ "model": model, "text": text });
        let answer = send(
            &endpoint,
            Call::post("/v1/tokenize", Some(&body)).deadline(COUNT_DEADLINE),
        )
        .await
        .ok()?;
        if answer.ok() {
            return body_json(answer, None).await.ok()?.get("tokens")?.as_u64();
        }
        // A refusal of the Server's own names its code; a 404 without one
        // is a route the Server does not have.
        if answer.status == 404
            && body_json(answer, None)
                .await
                .is_ok_and(|refusal| refusal.pointer("/error/code").is_none())
            && let Some(state) = self.lock().states.get_mut(provider)
        {
            state.uncounted = true;
        }
        None
    }

    /// Writes a role, or clears it, and answers the roles.
    pub fn set_role(&self, role: &str, card: Option<&str>) -> Result<Roles, Error> {
        let mut inner = self.lock();
        let Some(card) = card else {
            let cleared = inner.file.roles.shift_remove(role);
            self.write(&inner)?;
            let roles = Roles(inner.file.roles.clone());
            drop(inner);
            if let Some(cleared) = cleared {
                self.changed(provider_of(&cleared));
            }
            return Ok(roles);
        };
        let kind = if role == UTILITY { CHAT } else { role };
        if let Some(refusal) = inner.fits(card, kind, &format!("the {role} role")) {
            return Err(refusal.into());
        }
        inner.file.roles.insert(role.to_string(), card.to_string());
        self.write(&inner)?;
        let roles = Roles(inner.file.roles.clone());
        drop(inner);
        self.changed(provider_of(card));
        Ok(roles)
    }

    /// The languages a person speaks to an app; none where the person chose none.
    pub fn app_languages(&self, app: &str) -> Vec<String> {
        self.lock()
            .file
            .languages
            .get(app)
            .cloned()
            .unwrap_or_default()
    }

    pub fn set_app_languages(&self, app: &str, languages: Vec<String>) -> Result<(), Error> {
        let mut inner = self.lock();
        if languages.is_empty() {
            inner.file.languages.shift_remove(app);
        } else {
            inner.file.languages.insert(app.to_string(), languages);
        }
        self.write(&inner)
    }

    /// Writes the card one app runs a kind on, or clears it, and answers
    /// every app's cards.
    pub fn set_app_card(
        &self,
        app: &str,
        kind: &ModelKind,
        card: Option<&str>,
    ) -> Result<IndexMap<String, AppCards>, Error> {
        self.write_app_card(self.lock(), app, kind, card)
    }

    /// The write of `set_app_card`, under a lock the caller took.
    fn write_app_card(
        &self,
        mut inner: MutexGuard<'_, Inner>,
        app: &str,
        kind: &ModelKind,
        card: Option<&str>,
    ) -> Result<IndexMap<String, AppCards>, Error> {
        let mut held = inner.file.apps.get(app).cloned().unwrap_or_default();
        let Some(card) = card else {
            let cleared = held.shift_remove(kind.as_str());
            if held.is_empty() {
                inner.file.apps.shift_remove(app);
            } else {
                inner.file.apps.insert(app.to_string(), held);
            }
            self.write(&inner)?;
            let apps = inner.apps();
            drop(inner);
            if let Some(cleared) = cleared {
                self.changed(provider_of(&cleared));
            }
            return Ok(apps);
        };
        if let Some(refusal) = inner.fits(
            card,
            kind.as_str(),
            &format!("{app}'s {} card", kind.as_str()),
        ) {
            return Err(refusal.into());
        }
        held.insert(kind.as_str().to_string(), card.to_string());
        inner.file.apps.insert(app.to_string(), held);
        self.write(&inner)?;
        let apps = inner.apps();
        drop(inner);
        self.changed(provider_of(card));
        Ok(apps)
    }

    /// Tells an enabled app's choice of a kind as it stands now, after it
    /// was written, where the answer moved; an app that is not enabled runs
    /// nothing that hears it.
    pub fn tell_chosen(&self, app: &str, kind: &ModelKind) {
        let Some(enabled) = self
            .options
            .apps
            .enabled()
            .into_iter()
            .find(|a| a.id == app)
        else {
            return;
        };
        let chosen = {
            let mut inner = self.lock();
            let chosen = inner.chosen(&enabled, kind.as_str());
            let key = (app.to_string(), kind.as_str().to_string());
            if inner.told.insert(key, chosen.clone()).as_ref() == Some(&chosen) {
                return;
            }
            chosen
        };
        (self.options.emit)(ModelEvent::Chosen {
            app: app.to_string(),
            kind: kind.clone(),
            chosen,
        });
    }

    /// Makes a card the app's model of the card's kind once the card is
    /// ready, for a model installed for the app on the person's yes: at
    /// once where it is ready now on a provider that is not a paired
    /// Server, else on the file until it settles.
    pub fn adopt_when_ready(&self, app: &str, card: &str) {
        let (paired, ready) = {
            let inner = self.lock();
            let paired = inner
                .states
                .get(provider_of(card))
                .is_some_and(|s| s.record.remote.is_some());
            (
                paired,
                inner
                    .card(card)
                    .is_some_and(|c| c.state == CardState::Ready),
            )
        };
        if !paired && ready && self.adopt(app, card) {
            return;
        }
        {
            let mut inner = self.lock();
            if inner
                .file
                .adopting
                .iter()
                .any(|held| held.card == card && held.app == app)
            {
                return;
            }
            inner.file.adopting.push(Adopting {
                card: card.to_string(),
                app: app.to_string(),
                at: now(),
            });
            self.write_adopting(&inner);
        }
        if let Some(registry) = self.me.upgrade().filter(|_| paired) {
            let provider = provider_of(card).to_string();
            tokio::spawn(async move { registry.settle_paired(&provider).await });
        }
    }

    /// Writes the models waiting to become an app's own; a file that does
    /// not take them leaves its words in the log.
    fn write_adopting(&self, inner: &Inner) {
        if let Err(Error::Refused(words) | Error::Failed(words)) = self.write(inner) {
            self.options.log.write(
                "models",
                ports::LogLevel::Warn,
                &format!("the models waiting to become an app's own were not written: {words}"),
            );
        }
    }

    /// Settles the models waiting to become an app's own against the cards
    /// the providers list now, each as `standing` judges it. A ready card
    /// becomes the model of an enabled app; one of an app that is not
    /// enabled waits until the app is.
    fn settle_adopting(&self) {
        if self.lock().file.adopting.is_empty() {
            return;
        }
        let enabled: Vec<String> = self
            .options
            .apps
            .enabled()
            .into_iter()
            .map(|a| a.id)
            .collect();
        let mut inner = self.lock();
        let before = inner.file.adopting.len();
        let mut ready = Vec::new();
        let mut kept = Vec::new();
        for held in std::mem::take(&mut inner.file.adopting) {
            match inner.standing(&held) {
                Standing::Ready if enabled.contains(&held.app) => ready.push(held),
                Standing::Ended => {}
                Standing::Ready | Standing::Waits => kept.push(held),
            }
        }
        inner.file.adopting = kept;
        if inner.file.adopting.len() != before {
            self.write_adopting(&inner);
        }
        drop(inner);
        self.conclude(ready);
    }

    /// Settles the models waiting on a paired Server against the install
    /// requests this computer made there, each by its newest request: one
    /// whose request was declined, cancelled, failed or expired, or that no
    /// request names any more, as once the person there deleted the model,
    /// goes; one whose request is ready becomes the model of an enabled app
    /// once the Server lists its card ready; any other waits. A Server that
    /// does not answer settles nothing.
    async fn settle_paired(&self, provider: &str) {
        let waiting = self
            .lock()
            .file
            .adopting
            .iter()
            .any(|held| provider_of(&held.card) == provider);
        if !waiting {
            return;
        }
        let Some(endpoint) = self.endpoint_of(provider) else {
            return;
        };
        let Some(listed) = plans(&endpoint).await else {
            return;
        };
        let mut newest: HashMap<String, PlanState> = HashMap::new();
        for plan in listed.plans {
            newest
                .entry(format!("{provider}/{}", plan.model.id))
                .or_insert(plan.state);
        }
        let enabled: Vec<String> = self
            .options
            .apps
            .enabled()
            .into_iter()
            .map(|a| a.id)
            .collect();
        let mut inner = self.lock();
        let before = inner.file.adopting.len();
        let mut ready = Vec::new();
        let mut kept = Vec::new();
        for held in std::mem::take(&mut inner.file.adopting) {
            if provider_of(&held.card) != provider {
                kept.push(held);
                continue;
            }
            match newest.get(&held.card) {
                None
                | Some(
                    PlanState::Failed
                    | PlanState::Cancelled
                    | PlanState::Denied
                    | PlanState::Expired,
                ) => {}
                Some(PlanState::Ready)
                    if enabled.contains(&held.app)
                        && inner
                            .card(&held.card)
                            .is_some_and(|c| c.state == CardState::Ready) =>
                {
                    ready.push(held)
                }
                Some(_) => kept.push(held),
            }
        }
        inner.file.adopting = kept;
        if inner.file.adopting.len() != before {
            self.write_adopting(&inner);
        }
        drop(inner);
        self.conclude(ready);
    }

    /// Settles the models waiting to become an app's own after the set of
    /// enabled apps moved: an app enabled again takes a model that became
    /// ready while it was not.
    pub async fn apps_changed(&self) {
        // An app that appears has no earlier answer for a provider's move
        // to differ from, so its answers are read here and told to nobody.
        self.moved_choices();
        self.settle_adopting();
        let paired: Vec<String> = {
            let inner = self.lock();
            inner
                .states
                .values()
                .filter(|s| s.record.remote.is_some())
                .map(|s| s.record.id.clone())
                .filter(|id| {
                    inner
                        .file
                        .adopting
                        .iter()
                        .any(|held| provider_of(&held.card) == id)
                })
                .collect()
        };
        for provider in paired {
            self.settle_paired(&provider).await;
        }
    }

    /// Adopts each ready card taken off the waiting list; one whose app is
    /// no longer enabled goes back on it.
    fn conclude(&self, ready: Vec<Adopting>) {
        let back: Vec<Adopting> = ready
            .into_iter()
            .filter(|held| !self.adopt(&held.app, &held.card))
            .collect();
        if back.is_empty() {
            return;
        }
        let mut inner = self.lock();
        inner.file.adopting.extend(back);
        self.write_adopting(&inner);
    }

    /// Makes a ready card an app's model of the card's kind, with the write
    /// of a person's pick and its word, where the app's manifest names the
    /// kind and the app has no model of the kind of its own. Answers
    /// whether that settles the card: false while the app is not enabled
    /// or no list holds the card.
    fn adopt(&self, app: &str, card: &str) -> bool {
        let Some(enabled) = self
            .options
            .apps
            .enabled()
            .into_iter()
            .find(|a| a.id == app)
        else {
            return false;
        };
        let inner = self.lock();
        let Some(kind) = inner.card(card).map(|c| c.kind.clone()) else {
            return false;
        };
        let named = enabled.models.contains_key(&kind)
            || enabled.agent.as_ref().is_some_and(|a| a.model.kind == kind);
        let chosen = inner
            .file
            .apps
            .get(app)
            .is_some_and(|held| held.contains_key(kind.as_str()));
        if !named || chosen {
            return true;
        }
        match self.write_app_card(inner, app, &kind, Some(card)) {
            Ok(_) => self.tell_chosen(app, &kind),
            Err(Error::Refused(words) | Error::Failed(words)) => self.options.log.write(
                "models",
                ports::LogLevel::Warn,
                &format!(
                    "{card} did not become {app}'s {} model: {words}",
                    kind.as_str()
                ),
            ),
        }
        true
    }

    /// Clears every card an app chose, every model waiting to become its own
    /// and the languages the person speaks to it, with what it left behind.
    pub fn forget_app(&self, app: &str) -> Result<(), Error> {
        let kinds: Vec<String> = self
            .lock()
            .file
            .apps
            .get(app)
            .map(|cards| cards.keys().cloned().collect())
            .unwrap_or_default();
        for kind in kinds.iter().filter_map(|kind| ModelKind::parse(kind)) {
            self.set_app_card(app, &kind, None)?;
        }
        let mut inner = self.lock();
        let spoke = inner.file.languages.shift_remove(app).is_some();
        if spoke || inner.file.adopting.iter().any(|held| held.app == app) {
            inner.file.adopting.retain(|held| held.app != app);
            self.write(&inner)?;
        }
        Ok(())
    }

    /// Creates a record the person brought and probes it once. The id is a
    /// slug of the label, or the paired endpoint's first eight characters,
    /// because it names the keychain entry and every card the record
    /// serves. Answers the new row.
    pub async fn create(&self, body: &Value) -> Result<ProviderSummary, Error> {
        let kind = match body.get("kind").and_then(Value::as_str) {
            Some("openai-compatible") => ProviderKind::OpenaiCompatible,
            Some("hearthd") => ProviderKind::Hearthd,
            _ => {
                return Err(
                    "a provider is created as openai-compatible, or as a paired Server".into(),
                );
            }
        };
        let label = body
            .get("label")
            .and_then(Value::as_str)
            .map_or(String::new(), |l| l.trim().to_string());
        if label.is_empty() {
            return Err("a label is required".into());
        }
        let remote = body.get("remote").filter(|r| truthy(Some(r)));
        let endpoint_id = remote
            .and_then(|r| r.get("endpointId"))
            .filter(|e| truthy(Some(e)))
            .and_then(Value::as_str);
        if kind == ProviderKind::Hearthd && endpoint_id.is_none() {
            return Err("a paired Server states its endpoint id".into());
        }
        let endpoint_id = endpoint_id.map(endpoint_id_from).transpose()?;
        if kind == ProviderKind::OpenaiCompatible && !truthy(body.get("baseUrl")) {
            return Err("a base URL is required".into());
        }
        if let Some(refusal) = shape(body) {
            return Err(refusal.into());
        }
        let id = match &endpoint_id {
            Some(endpoint_id) => format!(
                "hearthd-{}",
                endpoint_id.chars().take(8).collect::<String>()
            ),
            None => slug(&label),
        };
        if id.is_empty() || id == LOCAL_ENGINE_ID {
            return Err(format!("\"{label}\" does not name a provider").into());
        }
        let key = body
            .get("key")
            .and_then(Value::as_str)
            .filter(|k| !k.is_empty());
        {
            let mut inner = self.lock();
            if inner.states.contains_key(&id) {
                return Err(format!("a provider called \"{id}\" is already on this device").into());
            }
            let mut stored = Map::new();
            stored.insert("id".into(), json!(id));
            stored.insert("kind".into(), body["kind"].clone());
            stored.insert("label".into(), json!(label));
            if let Some(base) = body
                .get("baseUrl")
                .and_then(Value::as_str)
                .filter(|b| !b.is_empty())
            {
                stored.insert("baseUrl".into(), json!(trimmed_base(base)));
            }
            if let Some(tokens) = body.get("contextTokens").and_then(Value::as_f64) {
                stored.insert("contextTokens".into(), json!(tokens as u64));
            }
            for flag in ["tools", "vision"] {
                if let Some(value) = body.get(flag) {
                    stored.insert(flag.into(), value.clone());
                }
            }
            if let Some(remote) = remote {
                let mut kept = Map::new();
                kept.insert("endpointId".into(), json!(endpoint_id));
                if let Some(name) = remote.get("name") {
                    kept.insert("name".into(), name.clone());
                }
                stored.insert("remote".into(), Value::Object(kept));
            }
            let record = Record::stored(&stored)
                .ok_or_else(|| Error::Failed(format!("the record of {id} does not read")))?;
            inner.file.providers.push(stored);
            self.write(&inner)?;
            if let Some(key) = key {
                self.options
                    .secrets
                    .set(&key_account(&id), key)
                    .map_err(|e| Error::Failed(e.to_string()))?;
            }
            self.add(&mut inner, record);
            if let Some(state) = inner.states.get_mut(&id) {
                state.has_key = key.is_some();
            }
        }
        if remote.is_some() {
            // A knock is a durable question on the other computer, so the
            // row answers on the words it is waiting on and settles on the
            // event.
            let me = self.me.upgrade();
            let probed = id.clone();
            tokio::spawn(async move {
                if let Some(registry) = me {
                    registry.probe(&probed).await;
                    registry.changed(&probed);
                }
            });
        } else {
            self.probe(&id).await;
            self.changed(&id);
        }
        self.lock()
            .states
            .get(&id)
            .map(State::wire)
            .ok_or_else(|| Error::Refused(format!("no provider \"{id}\" on this device")))
    }

    /// Edits a record the person created, or writes an override on one the
    /// registry derives, then probes with what it now says. A key goes to
    /// the keychain and never to the file; an empty key deletes the stored
    /// one. A paired Server is detached and added again, never re-pointed.
    pub async fn update(&self, id: &str, patch: &Value) -> Result<ProviderSummary, Error> {
        {
            let mut inner = self.lock();
            let Some(state) = inner.states.get(id) else {
                return Err(format!("no provider \"{id}\" on this device").into());
            };
            if let Some(refusal) = shape(patch) {
                return Err(refusal.into());
            }
            if state.record.remote.is_some() && patch.get("baseUrl").is_some() {
                return Err("a paired Server is detached and added again, never re-pointed".into());
            }
            let derived = state.record.derived;
            if let Some(key) = patch.get("key").and_then(Value::as_str) {
                let account = key_account(id);
                let stored = if key.is_empty() {
                    self.options.secrets.delete(&account)
                } else {
                    self.options.secrets.set(&account, key)
                };
                stored.map_err(|e| Error::Failed(e.to_string()))?;
                if let Some(state) = inner.states.get_mut(id) {
                    state.has_key = !key.is_empty();
                }
            }
            let mut fields = Map::new();
            if let Some(label) = patch.get("label").and_then(Value::as_str) {
                fields.insert("label".into(), json!(label.trim()));
            }
            if let Some(base) = patch.get("baseUrl").and_then(Value::as_str) {
                fields.insert("baseUrl".into(), json!(trimmed_base(base)));
            }
            if let Some(tokens) = patch.get("contextTokens").and_then(Value::as_f64) {
                fields.insert("contextTokens".into(), json!(tokens as u64));
            }
            for flag in ["tools", "vision"] {
                if let Some(value) = patch.get(flag) {
                    fields.insert(flag.into(), value.clone());
                }
            }
            if derived {
                let mut merged = inner.file.override_of(id).cloned().unwrap_or_default();
                for (name, value) in &fields {
                    merged.insert(name.clone(), value.clone());
                }
                inner
                    .file
                    .overrides
                    .insert(id.to_string(), Value::Object(merged));
            } else {
                let Some(stored) = inner.file.stored_mut(id) else {
                    return Err(format!("no provider \"{id}\" in the file").into());
                };
                for (name, value) in &fields {
                    stored.insert(name.clone(), value.clone());
                }
            }
            if let Some(state) = inner.states.get_mut(id) {
                state.record.apply(&fields);
            }
            self.write(&inner)?;
        }
        self.recheck(id).await;
        self.lock()
            .states
            .get(id)
            .map(State::wire)
            .ok_or_else(|| Error::Refused(format!("no provider \"{id}\" on this device")))
    }

    /// Removes a record the person created and the key that went with it.
    /// A derived record is refused: the next start would derive it again;
    /// so is a Server of the account, which leaves only with its device.
    pub async fn remove(&self, id: &str) -> Result<(), Error> {
        {
            let inner = self.lock();
            let Some(state) = inner.states.get(id) else {
                return Err(format!("no provider \"{id}\" on this device").into());
            };
            if state.record.derived {
                return Err(format!(
                    "\"{}\" is found again at every start, so it cannot be removed",
                    state.record.label
                )
                .into());
            }
            if state.record.account {
                return Err(format!(
                    "{} is a Server on your account, so it leaves this device only when it leaves the account",
                    state.record.label
                )
                .into());
            }
        }
        self.drop_record(id)
    }

    fn drop_record(&self, id: &str) -> Result<(), Error> {
        let dial = {
            let mut inner = self.lock();
            let Some(state) = inner.states.get_mut(id) else {
                return Ok(());
            };
            if let Some(link) = state.link.take() {
                link.close();
            }
            let dial = state.dial.take();
            inner.states.shift_remove(id);
            inner
                .file
                .providers
                .retain(|p| p.get("id").and_then(Value::as_str) != Some(id));
            inner.file.overrides.shift_remove(id);
            for cards in inner.file.apps.values_mut() {
                cards.retain(|_, card| provider_of(card) != id);
            }
            inner.file.apps.retain(|_, cards| !cards.is_empty());
            inner.file.roles.retain(|_, card| provider_of(card) != id);
            self.write(&inner)?;
            dial
        };
        if let Some(dial) = dial {
            dial.close();
        }
        self.options
            .secrets
            .delete(&key_account(id))
            .map_err(|e| Error::Failed(e.to_string()))?;
        self.changed(id);
        Ok(())
    }

    /// Probes one record now and answers what it found.
    pub async fn check(&self, id: &str) -> Option<ProviderSummary> {
        if !self.lock().states.contains_key(id) {
            return None;
        }
        self.recheck(id).await;
        self.lock().states.get(id).map(State::wire)
    }

    pub fn account_endpoints(&self) -> Vec<String> {
        self.lock()
            .states
            .values()
            .filter(|s| s.record.account)
            .filter_map(|s| s.record.remote.as_ref().map(|r| r.endpoint_id.clone()))
            .collect()
    }

    /// A `gone` Server the directory added leaves this computer; one the
    /// person added stays as theirs.
    pub async fn account_servers(
        &self,
        listed: &[RemoteServer],
        gone: &[String],
    ) -> Result<(), String> {
        let servers: Vec<RemoteServer> = listed
            .iter()
            .filter_map(|s| {
                Some(RemoteServer {
                    endpoint_id: endpoint_id_from(&s.endpoint_id).ok()?,
                    name: s.name.clone(),
                })
            })
            .collect();
        let listed =
            |remote: &RemoteServer| servers.iter().any(|s| s.endpoint_id == remote.endpoint_id);
        let gone = |remote: &RemoteServer| gone.contains(&remote.endpoint_id);
        let mut dropped = Vec::new();
        let mut left = Vec::new();
        let mut joined = Vec::new();
        let mut dial_again = Vec::new();
        {
            let mut inner = self.lock();
            for (id, state) in &inner.states {
                let Some(remote) = &state.record.remote else {
                    continue;
                };
                match (state.record.account, listed(remote)) {
                    (true, false) if gone(remote) && state.record.from_account => {
                        dropped.push(id.clone());
                    }
                    (true, false) if gone(remote) => left.push(id.clone()),
                    (false, true) => joined.push(id.clone()),
                    _ => {}
                }
            }
            for id in &left {
                if let Some(state) = inner.states.get_mut(id) {
                    state.record.account = false;
                }
                if let Some(stored) = inner.file.stored_mut(id) {
                    stored.remove("account");
                }
            }
            for id in &joined {
                if let Some(state) = inner.states.get_mut(id) {
                    state.record.account = true;
                    if state.status != ProviderStatus::Ready {
                        state.message = None;
                        dial_again.push(id.clone());
                    }
                }
                if let Some(stored) = inner.file.stored_mut(id) {
                    stored.insert("account".into(), json!(true));
                }
            }
            for server in &servers {
                let known = inner.states.values().any(|s| {
                    s.record
                        .remote
                        .as_ref()
                        .is_some_and(|r| r.endpoint_id == server.endpoint_id)
                });
                let id = format!(
                    "hearthd-{}",
                    server.endpoint_id.chars().take(8).collect::<String>()
                );
                if known || inner.states.contains_key(&id) {
                    continue;
                }
                let mut stored = Map::new();
                stored.insert("id".into(), json!(id));
                stored.insert("kind".into(), json!(ProviderKind::Hearthd));
                stored.insert("label".into(), json!(server.name));
                stored.insert("remote".into(), json!(server));
                stored.insert("account".into(), json!(true));
                stored.insert("fromAccount".into(), json!(true));
                let Some(record) = Record::stored(&stored) else {
                    continue;
                };
                inner.file.providers.push(stored);
                self.add(&mut inner, record);
                dial_again.push(id);
            }
            if !left.is_empty() || !joined.is_empty() || !dial_again.is_empty() {
                self.write(&inner).map_err(|e| match e {
                    Error::Refused(words) | Error::Failed(words) => words,
                })?;
            }
        }
        for id in dropped {
            self.drop_record(&id).map_err(|e| match e {
                Error::Refused(words) | Error::Failed(words) => words,
            })?;
        }
        // A joined Server that already serves keeps its connection.
        for id in left.iter().chain(&joined) {
            self.changed(id);
        }
        for id in dial_again {
            let me = self.me.upgrade();
            tokio::spawn(async move {
                if let Some(registry) = me {
                    registry.recheck(&id).await;
                }
            });
        }
        Ok(())
    }

    pub async fn ask(&self, id: &str) -> Result<(), Error> {
        let remote = {
            let inner = self.lock();
            let state = inner
                .states
                .get(id)
                .ok_or_else(|| format!("no provider \"{id}\" on this device"))?;
            state.record.remote.clone().ok_or_else(|| {
                format!("{} is not a Server on another device", state.record.label)
            })?
        };
        let connection = self
            .dialer()
            .map_err(Error::Failed)?
            .connect(&remote.endpoint_id, KNOCK_ALPN.as_bytes())
            .await
            .map_err(|_| {
                format!(
                    "{} did not answer. It may be off, or not on a network this device can reach.",
                    remote.name
                )
            })?;
        if let Ok(mut stream) = connection.open_uni().await {
            let name = gethostname::gethostname();
            let _ = stream.write_all(name.to_string_lossy().as_bytes()).await;
            let _ = stream.finish();
        }
        let _ = tokio::time::timeout(ASKED, connection.closed()).await;
        hang_up(&connection);
        Ok(())
    }

    pub async fn server_account(&self, challenge: &str) -> Result<ServerAccount, String> {
        let path = format!("/local/account?challenge={challenge}");
        let answered = self.local_asked(Call::get(&path), REACH_DEADLINE).await?;
        serde_json::from_value(answered)
            .map_err(|e| format!("{LOCAL_SERVER} answered an account that does not read: {e}"))
    }

    pub async fn server_link_companion(&self, partner: &str) -> Result<String, String> {
        let body = json!({ "partner": partner });
        let answered = self
            .local_asked(
                Call::post("/local/link/companion", Some(&body)),
                ACCOUNT_DEADLINE,
            )
            .await?;
        answered
            .get("linkId")
            .and_then(Value::as_str)
            .map(String::from)
            .ok_or_else(|| format!("{LOCAL_SERVER} answered no link id"))
    }

    pub async fn server_end_companion(&self) -> Result<(), String> {
        self.local_asked(Call::delete("/local/link/companion"), REACH_DEADLINE)
            .await
            .map(|_| ())
    }

    pub async fn server_approve(&self, link_id: &str, endpoint_id: &str) -> Result<(), String> {
        let body = json!({ "linkId": link_id, "endpointId": endpoint_id });
        self.local_asked(
            Call::post("/local/link/approve", Some(&body)),
            ACCOUNT_DEADLINE,
        )
        .await
        .map(|_| ())
    }

    pub async fn server_unlink(&self) -> Result<(), String> {
        self.local_asked(Call::post("/local/unlink", None), ACCOUNT_DEADLINE)
            .await
            .map(|_| ())
    }

    async fn local_asked(&self, call: Call<'_>, deadline: Duration) -> Result<Value, String> {
        let endpoint = self.local()?;
        asked(&endpoint, call.deadline(deadline), LOCAL_SERVER).await
    }

    /// One streaming completion of a checked request on a card of a
    /// provider. An image part becomes its data URL here, because the
    /// runtime holds no asset, and an untrusted part its fence. A failure the provider raised shows on the
    /// record's row, so the Providers page and what just happened agree.
    /// Answers how long after the request the first fragment of the reply
    /// came.
    #[allow(clippy::too_many_arguments)]
    pub async fn complete(
        &self,
        provider: &str,
        model: &str,
        request: &Value,
        cancel: &CancellationToken,
        out: &mpsc::Sender<CompletionDelta>,
        progress: Option<Progress<'_>>,
        priority: Priority,
    ) -> Result<Option<Duration>, Failed> {
        let held = self.lock().states.get(provider).and_then(|s| {
            s.endpoint
                .clone()
                .map(|endpoint| (endpoint, s.hold.clone()))
        });
        let Some((endpoint, hold)) = held else {
            return Err(Failed::Words(format!(
                "no provider \"{provider}\" answers on this device"
            )));
        };
        let request = self.for_runtime(request).map_err(Failed::Words)?;
        stream_chat(
            &endpoint, &request, model, cancel, &hold, out, progress, priority,
        )
        .await
        .inspect(|_| self.answered(provider))
        .map_err(|e| {
            self.notice(&e);
            Failed::Model(e)
        })
    }

    /// A request a ready record answered clears the words a failed request
    /// left on it.
    fn answered(&self, provider: &str) {
        let mut inner = self.lock();
        let Some(state) = inner.states.get_mut(provider) else {
            return;
        };
        if state.status != ProviderStatus::Ready || state.message.is_none() {
            return;
        }
        state.message = None;
        state.checked_at = now();
        drop(inner);
        self.changed(provider);
    }

    /// The card the utility role names, when the person set one: usable,
    /// or the role's card and the reason in words it is not.
    pub fn utility_role(&self) -> Option<Result<ModelCard, (String, String)>> {
        self.lock().utility_role()
    }

    /// The vision model that describes pictures for a card: the card itself
    /// when it sees, else this device's own Server's image describer; none
    /// when neither answers. Answers its card id and the name it shows
    /// under.
    pub fn vision_target(
        &self,
        card: &str,
        provider: &str,
        vision: bool,
        label: &str,
    ) -> Option<(String, String)> {
        if vision {
            self.lock().states.get(provider)?.endpoint.as_ref()?;
            return Some((card.to_string(), label.to_string()));
        }
        self.describer()
    }

    /// This device's own Server's image describer: the one the person
    /// chose there, else the one it recommends among the vision models on
    /// the computer, else the first the computer holds with room to spare;
    /// none while the Server does not answer. Answers its card id and the
    /// name it shows under.
    pub fn describer(&self) -> Option<(String, String)> {
        let inner = self.lock();
        let state = inner.states.get(LOCAL_ENGINE_ID)?;
        state.endpoint.as_ref()?;
        if state.status != ProviderStatus::Ready {
            return None;
        }
        let mut rows: Vec<(String, String)> = state
            .vision_rows
            .iter()
            .filter(|row| {
                state
                    .vision_model
                    .as_ref()
                    .is_none_or(|chosen| *chosen == row.id)
            })
            .map(|row| (format!("{LOCAL_ENGINE_ID}/{}", row.id), row.label.clone()))
            .collect();
        let at = match state.vision_model {
            Some(_) => 0,
            None => state
                .recommended
                .get("vision")
                .and_then(|card| rows.iter().position(|(id, _)| id == card))
                .or_else(|| {
                    rows.iter()
                        .position(|(id, _)| inner.cramped_words(id).is_none())
                })?,
        };
        (at < rows.len()).then(|| rows.swap_remove(at))
    }

    /// What a vision model answers for a picture and the one request
    /// `look` makes of it, at its priority.
    pub async fn look(
        &self,
        card: &str,
        bytes: &[u8],
        media_type: &str,
        look: Look<'_>,
        cancel: &CancellationToken,
    ) -> Result<(String, Option<Usage>), String> {
        let provider = provider_of(card);
        let model = card.get(provider.len() + 1..).unwrap_or("");
        let held = self.lock().states.get(provider).and_then(|s| {
            s.endpoint
                .clone()
                .map(|endpoint| (endpoint, s.hold.clone()))
        });
        let Some((endpoint, hold)) = held else {
            return Err(format!("no provider \"{provider}\" answers on this device"));
        };
        let mut request = json!({
            "model": model,
            "sampling": { "maxTokens": look.max_tokens },
            // A chat model that thinks would spend the answer's tokens on
            // its reasoning.
            "reasoning": "none",
            "messages": [
                { "role": "system", "content": look.system },
                {
                    "role": "user",
                    "content": [
                        { "type": "image", "url": data_url(bytes, media_type) },
                        { "type": "text", "text": look.ask },
                    ],
                },
            ],
        });
        if let Some(context) = look.context {
            request["context"] = json!(context);
        }
        let (tx, mut rx) = mpsc::channel(64);
        let streaming = stream_chat(
            &endpoint,
            &request,
            model,
            cancel,
            &hold,
            &tx,
            None,
            look.priority,
        );
        let mut streaming = std::pin::pin!(streaming);
        let mut text = String::new();
        let mut usage = None;
        let mut take = |delta: CompletionDelta| match delta {
            CompletionDelta::Text {
                text: words,
                reasoning,
                ..
            } => {
                if reasoning != Some(true) {
                    text.push_str(&words);
                }
            }
            CompletionDelta::Done { usage: stated, .. } => usage = stated,
        };
        let streamed = loop {
            tokio::select! {
                biased;
                Some(delta) = rx.recv() => take(delta),
                streamed = &mut streaming => break streamed,
            }
        };
        while let Ok(delta) = rx.try_recv() {
            take(delta);
        }
        streamed.map_err(|e| e.message)?;
        let described = text.trim().to_string();
        if described.is_empty() {
            return Err("the vision model answered nothing".into());
        }
        Ok((described, usage))
    }

    /// The request as a runtime reads it: each image part's asset as its
    /// data URL, and each untrusted part fenced as text, with what a fence
    /// means in the system message.
    fn for_runtime(&self, request: &Value) -> Result<Value, String> {
        let mut request = request.clone();
        let Some(messages) = request.get_mut("messages").and_then(Value::as_array_mut) else {
            return Ok(request);
        };
        let mut fenced_any = false;
        for message in messages.iter_mut() {
            let Some(parts) = message.get_mut("content").and_then(Value::as_array_mut) else {
                continue;
            };
            for part in parts {
                match part.get("type").and_then(Value::as_str) {
                    Some("text") => continue,
                    Some("untrusted") => {
                        let text = part.get("text").and_then(Value::as_str).unwrap_or_default();
                        let source = part
                            .get("source")
                            .and_then(Value::as_str)
                            .unwrap_or_default();
                        *part = json!({ "type": "text", "text": fenced(source, text) });
                        fenced_any = true;
                        continue;
                    }
                    _ => {}
                }
                let asset = part
                    .get("asset")
                    .and_then(Value::as_str)
                    .ok_or("an image names no asset")?
                    .to_string();
                let held = self
                    .options
                    .assets
                    .get(&asset)
                    .map_err(|e| e.to_string())?
                    .ok_or_else(|| format!("the image {asset} is not on this device"))?;
                let bytes =
                    std::fs::read(self.options.assets.path(&asset)).map_err(|e| e.to_string())?;
                *part = json!({ "type": "image", "url": data_url(&bytes, &held.media_type) });
            }
        }
        if fenced_any {
            explain_fences(messages);
        }
        Ok(request)
    }

    /// The status a request's own failure leaves on the record it ran
    /// against. A refused key moves the status, because only the person can
    /// change the key. Any other failure moves the words and not the status:
    /// one request is not the provider's reach, and the next request tries
    /// again, so a provider that failed for a moment serves again at once.
    fn notice(&self, error: &ModelError) {
        if error.code == "cancelled" {
            return;
        }
        let mut inner = self.lock();
        let Some(state) = inner.states.get_mut(&error.provider) else {
            return;
        };
        let status = match error.code {
            "upstream_auth" => ProviderStatus::Unauthenticated,
            _ => state.status,
        };
        let moved =
            status != state.status || state.message.as_deref() != Some(error.message.as_str());
        state.message = Some(error.message.clone());
        state.checked_at = now();
        state.status = status;
        drop(inner);
        if moved {
            self.changed(&error.provider);
        }
    }

    /// Starts a download on this device's Server. A card of any other
    /// provider is another machine's disk, and refuses in words; a Server
    /// that does not answer fails with the transport's words.
    pub async fn pull(&self, card: &str) -> Result<Result<Answer, String>, ModelError> {
        let (provider, model) = card.split_once('/').unwrap_or((card, card));
        if provider != LOCAL_ENGINE_ID {
            let (label, paired) = {
                let inner = self.lock();
                let paired = inner.states.get(provider).is_some_and(|s| {
                    s.record.kind == ProviderKind::Hearthd && s.record.remote.is_some()
                });
                (inner.label(provider), paired)
            };
            if !paired {
                return Ok(Err(format!(
                    "{card} is served by {label}; its models are downloaded there"
                )));
            }
            return self.ask_install(provider, &label, model).await;
        }
        let local = self
            .local()
            .map_err(|words| ModelError::new("upstream_unavailable", words, LOCAL_ENGINE_ID))?;
        let body = json!({ "catalogue": model });
        send(&local, Call::post("/local/models/pull", Some(&body)))
            .await
            .map(Ok)
    }

    /// Asks a paired Server to install a row of its catalogue: a plan the
    /// person approves on that computer, answered as it now stands.
    async fn ask_install(
        &self,
        provider: &str,
        label: &str,
        model: &str,
    ) -> Result<Result<Answer, String>, ModelError> {
        let endpoint = self.endpoint_of(provider).ok_or_else(|| {
            ModelError::new(
                "upstream_unavailable",
                format!("{label} is not reached now"),
                provider,
            )
        })?;
        let body = json!({ "catalogue": model });
        let prepared = send(&endpoint, Call::post("/control/plans/prepare", Some(&body))).await?;
        let ok = prepared.ok();
        let read: Value = prepared
            .bytes(None)
            .await
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or(Value::Null);
        let digest = read.get("digest").and_then(Value::as_str).filter(|_| ok);
        let Some(digest) = digest else {
            let words = read
                .pointer("/error/message")
                .and_then(Value::as_str)
                .unwrap_or("it did not prepare the installation");
            return Ok(Err(format!("{label} refused: {words}")));
        };
        send(
            &endpoint,
            Call::post(&format!("/control/plans/{digest}/submit"), None),
        )
        .await
        .map(Ok)
    }

    /// The picture of a model's publisher, a Hugging Face user or
    /// organisation `publisher_named` takes, as the Hearthscale Server
    /// `server` keeps it: its bytes and its media type; none where that
    /// Server knows no picture of the publisher, or the reason in words.
    pub async fn publisher_picture(
        &self,
        server: &str,
        owner: &str,
    ) -> Result<Option<(Vec<u8>, String)>, String> {
        let (endpoint, _, _) = self.server(server)?;
        let answer = send(
            &endpoint,
            Call::get(&format!("/v1/publishers/{owner}/picture")),
        )
        .await
        .map_err(|e| e.message)?;
        if answer.status == 404 {
            return Ok(None);
        }
        if !answer.ok() {
            return Err(refusal_of(answer, &endpoint.provider).await.message);
        }
        let media = answer
            .content_type
            .as_ref()
            .and_then(|value| value.to_str().ok())
            .filter(|media| media.starts_with("image/"))
            .map(str::to_string)
            .ok_or("the Server's picture states no image type")?;
        Ok(Some((answer.bytes(None).await?.to_vec(), media)))
    }

    pub async fn managed(&self) -> Vec<ModelServer> {
        let remote: Vec<(ModelServer, u64, Option<Endpoint>, bool)> = self
            .lock()
            .states
            .values()
            .filter(|s| s.record.kind == ProviderKind::Hearthd && s.record.remote.is_some())
            .map(|s| {
                let ready = s.status == ProviderStatus::Ready;
                (
                    ModelServer {
                        id: s.record.id.clone(),
                        name: s.record.label.clone(),
                        here: false,
                        status: s.status,
                        message: s.away(),
                    },
                    s.serial,
                    s.endpoint.clone().filter(|_| ready),
                    s.manages == Some(true),
                )
            })
            .collect();
        let probed = join_all(remote.into_iter().map(
            |(server, serial, endpoint, known)| async move {
                let Some(endpoint) = endpoint else {
                    return known.then_some(server);
                };
                let answer = send(&endpoint, Call::get("/local/manage").deadline(MANAGE_PROBE))
                    .await
                    .ok()
                    .and_then(|answer| match answer.status {
                        200..300 => Some(true),
                        401 | 403 | 404 => Some(false),
                        _ => None,
                    });
                if let Some(manages) = answer
                    && let Some(state) = self
                        .lock()
                        .states
                        .get_mut(&server.id)
                        .filter(|s| s.serial == serial)
                {
                    state.manages = Some(manages);
                }
                answer.unwrap_or(known).then_some(server)
            },
        ))
        .await;
        probed.into_iter().flatten().collect()
    }

    pub(crate) fn remote_server(&self, id: &str) -> Result<Endpoint, String> {
        match self.server(id)? {
            (_, _, true) => {
                Err("this device\u{2019}s own Server is managed in the Server window".into())
            }
            (endpoint, _, false) => Ok(endpoint),
        }
    }

    /// A Hearthscale Server by its id while it serves: its endpoint, its
    /// name, and whether it is this computer's own; or the reason in words.
    fn server(&self, id: &str) -> Result<(Endpoint, String, bool), String> {
        let inner = self.lock();
        let state = inner
            .states
            .get(id)
            .filter(|s| s.record.kind == ProviderKind::Hearthd)
            .ok_or_else(|| format!("no Hearthscale Server \"{id}\""))?;
        let name = state.record.label.clone();
        let endpoint = state
            .endpoint
            .clone()
            .filter(|_| state.status == ProviderStatus::Ready)
            .ok_or_else(|| match state.status {
                ProviderStatus::Unreachable => away_words(&state.record),
                _ => state
                    .message
                    .clone()
                    .unwrap_or_else(|| format!("{name} is not reached now")),
            })?;
        Ok((endpoint, name, id == LOCAL_ENGINE_ID))
    }

    /// Every Hearthscale Server this computer names: its own first, then
    /// each paired one in the order the person added them; one that does
    /// not answer says why in the words a request reads.
    pub fn servers(&self) -> Vec<ModelServer> {
        self.lock()
            .states
            .values()
            .filter(|s| s.record.kind == ProviderKind::Hearthd)
            .map(|s| ModelServer {
                id: s.record.id.clone(),
                name: s.record.label.clone(),
                here: s.record.id == LOCAL_ENGINE_ID,
                status: s.status,
                message: s.away(),
            })
            .collect()
    }

    /// The models the model API names, in catalogue order: of every
    /// Hearthscale Server this device uses, each chat card on its device and
    /// each model there that reads pictures and is no card, as a model of
    /// the Server's vision role is; each with its name, its device's name,
    /// whether that device is this one, whether it serves now, and the
    /// tokens one request may hold, as its Server plans the model's load.
    pub(crate) fn api_models(&self) -> Vec<ApiModel> {
        let inner = self.lock();
        let mut named = Vec::new();
        for state in inner
            .states
            .values()
            .filter(|s| s.record.kind == ProviderKind::Hearthd)
        {
            let answers = state.status == ProviderStatus::Ready;
            let model =
                |card: String, name: &str, ready: bool, context_tokens: Option<u64>| ApiModel {
                    card,
                    name: name.to_string(),
                    device: state.record.label.clone(),
                    here: state.record.id == LOCAL_ENGINE_ID,
                    ready: answers && ready,
                    context_tokens,
                };
            named.extend(
                state
                    .cards
                    .iter()
                    .filter(|c| c.kind == *CHAT && c.state != CardState::Absent)
                    .map(|c| {
                        let ready = c.state == CardState::Ready;
                        model(c.id.clone(), &c.label, ready, c.context_tokens)
                    }),
            );
            named.extend(
                state
                    .vision_rows
                    .iter()
                    .map(|row| (format!("{}/{}", state.record.id, row.id), row))
                    .filter(|(card, _)| !state.cards.iter().any(|c| c.id == *card))
                    .map(|(card, row)| model(card, &row.label, true, row.context_tokens)),
            );
        }
        named
    }

    /// Where the model API sends a request for the model of a card, which
    /// the request named `shown`: its Server's endpoint, the model's id
    /// there, the words of that Server not answering, which name its
    /// device, and whether the Server answers and lists the model ready. A
    /// Server that answers and lists no such model ready refuses it in
    /// words. One that does not answer is still asked where it has an
    /// address, since it may be reconnecting, and is away where it has none.
    pub(crate) fn serving(&self, card: &str, shown: &str) -> Result<Serving, Unserved> {
        let unknown = || Unserved::Unknown(format!("The model API serves no model \"{shown}\"."));
        let (provider, model) = card.split_once('/').ok_or_else(unknown)?;
        let inner = self.lock();
        let state = inner
            .states
            .get(provider)
            .filter(|s| s.record.kind == ProviderKind::Hearthd)
            .ok_or_else(unknown)?;
        let device = if provider == LOCAL_ENGINE_ID {
            "this device".to_string()
        } else {
            state.record.label.clone()
        };
        let away = format!("The Server on {device} is not reachable.");
        let Some(endpoint) = state.endpoint.clone() else {
            return Err(Unserved::Away(away));
        };
        let serving = |ready: bool| Serving {
            endpoint,
            model: model.to_string(),
            away: away.clone(),
            ready,
        };
        if state.status != ProviderStatus::Ready {
            return Ok(serving(false));
        }
        let listed = state.cards.iter().find(|c| c.id == card);
        let shown_card = match listed {
            Some(listed) if listed.kind == *CHAT => Some(listed),
            Some(_) => return Err(unknown()),
            None if state.vision_rows.iter().any(|row| row.id == model) => None,
            None => return Err(unknown()),
        };
        if let Some(listed) = shown_card.filter(|c| c.state != CardState::Ready) {
            let why = match listed.state {
                CardState::Downloading => "it is still downloading".to_string(),
                CardState::Absent => "it is not downloaded".to_string(),
                _ => listed
                    .reason
                    .clone()
                    .unwrap_or_else(|| "its Server cannot run it".into()),
            };
            return Err(Unserved::Unknown(format!(
                "The model API serves no model \"{shown}\": {why}."
            )));
        }
        Ok(serving(true))
    }

    /// A search of a Hearthscale Server's Discover: the Hugging Face
    /// repositories of a task, of a kind the runtimes there run, as that
    /// Server lists them; or the reason in words.
    pub async fn hub_search(
        &self,
        server: &str,
        search: &HubSearch,
    ) -> Result<Vec<HubRepository>, String> {
        let (endpoint, name, _) = self.server(server)?;
        let path = format!("/control/discover?{}", discover_query(search));
        let answered = asked(&endpoint, Call::get(&path), &name).await?;
        serde_json::from_value(answered)
            .map_err(|e| format!("{name} answered a search that does not read: {e}"))
    }

    /// One repository as a Hearthscale Server's Discover lists it: the
    /// files the runtimes there run whose model answers requests of an app,
    /// each with the companion files it needs; or the reason in words.
    pub async fn hub_repository(&self, server: &str, repo: &str) -> Result<HubListing, String> {
        let (owner, repository) = repository_of(repo)?;
        let (endpoint, name, _) = self.server(server)?;
        let path = format!("/control/discover/{owner}/{repository}");
        let answered = asked(&endpoint, Call::get(&path), &name).await?;
        let mut listing: HubListing = serde_json::from_value(answered)
            .map_err(|e| format!("{name} answered a listing that does not read: {e}"))?;
        listing
            .candidates
            .retain(|candidate| role_kind(&candidate.role).is_some());
        for candidate in &mut listing.candidates {
            if let Some(fits) = &mut candidate.fits {
                for id in fits {
                    *id = format!("{server}/{id}");
                }
            }
        }
        Ok(listing)
    }

    /// Why a card's model is not installed again, in words: it is on its
    /// Server or on its way there; none for a card that is neither or that
    /// no provider lists.
    pub fn installed(&self, card: &str) -> Option<String> {
        self.lock().installed(card)
    }

    /// Whether the computer of the Server that serves a card runs models
    /// on a graphics device.
    pub fn on_graphics(&self, card: &str) -> bool {
        self.lock()
            .states
            .get(provider_of(card))
            .is_some_and(|state| state.graphics)
    }

    /// Asks a Hearthscale Server to install into the person's library the
    /// card it recommends for a kind, this computer's own Server first,
    /// where no card of the kind is set, ready or on its way on one; with
    /// `graphics`, only a Server whose computer runs models on a graphics
    /// device is asked. This computer's own Server installs at once, and a
    /// paired one once the person there approves. Answers the card asked
    /// for, none where nothing is asked.
    pub async fn install_recommended(
        &self,
        kind: &str,
        graphics: bool,
    ) -> Result<Option<String>, String> {
        let picked = {
            let inner = self.lock();
            if inner.file.roles.contains_key(kind)
                || inner.cards().any(|card| {
                    card.kind.as_str() == kind
                        && matches!(card.state, CardState::Ready | CardState::Downloading)
                        && inner
                            .states
                            .get(&card.provider)
                            .is_some_and(|s| s.record.kind == ProviderKind::Hearthd)
                })
            {
                return Ok(None);
            }
            let local = inner.states.get(LOCAL_ENGINE_ID).into_iter();
            local
                .chain(inner.states.values())
                .filter(|s| s.record.kind == ProviderKind::Hearthd && (s.graphics || !graphics))
                .find_map(|s| {
                    let card = s.recommended.get(kind)?;
                    inner.card(card)?;
                    Some((s.record.id.clone(), card.clone()))
                })
        };
        let Some((provider, card)) = picked else {
            return Ok(None);
        };
        let (endpoint, server, local) = self.server(&provider)?;
        let model = card.get(provider.len() + 1..).unwrap_or("");
        let answered = asked(
            &endpoint,
            Call::post(
                "/control/plans/prepare",
                Some(&json!({ "catalogue": model })),
            ),
            &server,
        )
        .await?;
        let plan: PreparedPlan = serde_json::from_value(answered)
            .map_err(|e| format!("{server} answered a plan that does not read: {e}"))?;
        if plan.state != PlanState::Prepared {
            return Ok(None);
        }
        let path = if local {
            format!("/local/plans/{}/approve", plan.digest)
        } else {
            format!("/control/plans/{}/submit", plan.digest)
        };
        asked(&endpoint, Call::post(&path, None), &server).await?;
        Ok(Some(card))
    }

    /// Plans the install of a model for an app on a Hearthscale Server,
    /// this computer's own or a paired one: a card the Server lists, in the
    /// slot of the card's kind, or a Hugging Face file, in the slot of the
    /// kind the app names, whose fit the plan states. A card of another
    /// provider, a Server that is not reached and one that refuses the plan
    /// are refused in words.
    pub async fn prepare_install(
        &self,
        app: &str,
        target: &InstallTarget,
        artifact: Option<String>,
    ) -> Result<InstallPlan, String> {
        let (provider, slot, mut body) = match target {
            InstallTarget::Card(card) => {
                let inner = self.lock();
                let found = inner
                    .card(card)
                    .ok_or_else(|| format!("no model \"{card}\" in the catalogue"))?;
                let hearthd = inner
                    .states
                    .get(&found.provider)
                    .is_some_and(|s| s.record.kind == ProviderKind::Hearthd);
                if !hearthd {
                    return Err(format!(
                        "{} is served by {}, which installs its models itself",
                        found.label,
                        inner.label(&found.provider)
                    ));
                }
                (
                    found.provider.clone(),
                    found.kind.as_str().to_string(),
                    json!({ "catalogue": model_of(found) }),
                )
            }
            InstallTarget::Hub(hub) => {
                repository_of(&hub.repo)?;
                let mut hf = json!({ "repo": hub.repo, "file": hub.file });
                if let Some(projector) = &hub.projector {
                    hf["projector"] = json!(projector);
                }
                if let Some(companions) = &hub.companions {
                    hf["companions"] = json!(companions);
                }
                (
                    hub.server.clone(),
                    hub.kind.as_str().to_string(),
                    json!({ "hf": hf }),
                )
            }
        };
        let (endpoint, server, local) = self.server(&provider)?;
        let mut owner = json!({ "kind": "app", "app": app, "slot": slot });
        if let Some(artifact) = artifact {
            owner["artifact"] = json!(artifact);
        }
        body["owner"] = owner;
        let answered = asked(
            &endpoint,
            Call::post("/control/plans/prepare", Some(&body)),
            &server,
        )
        .await?;
        let plan: PreparedPlan = serde_json::from_value(answered)
            .map_err(|e| format!("{server} answered a plan that does not read: {e}"))?;
        let misfit = match target {
            InstallTarget::Card(_) => None,
            InstallTarget::Hub(hub) => match role_kind(&plan.model.role) {
                None => Some(format!(
                    "{} is a {} model, which serves no app's requests",
                    plan.label, plan.model.role
                )),
                Some(kind) if kind != hub.kind => Some(format!(
                    "{} answers as {}, not {}",
                    plan.label,
                    kind.as_str(),
                    hub.kind.as_str()
                )),
                Some(_) => None,
            },
        };
        Ok(InstallPlan {
            endpoint,
            local,
            digest: plan.digest,
            card: format!("{provider}/{}", plan.model.id),
            prepared: plan.state == PlanState::Prepared,
            misfit,
            shown: InstallCard {
                model: plan.label,
                size_bytes: plan.cost.store_bytes,
                server: (!local).then(|| server.clone()),
            },
            server,
        })
    }

    /// Starts a planned install the person allowed: this computer's Server
    /// approves it, since the person's yes is this computer's approval; a
    /// paired Server holds it for the person there to approve.
    pub async fn commit_install(&self, plan: &InstallPlan) -> Result<(), String> {
        let path = if plan.local {
            format!("/local/plans/{}/approve", plan.digest)
        } else {
            format!("/control/plans/{}/submit", plan.digest)
        };
        asked(&plan.endpoint, Call::post(&path, None), &plan.server)
            .await
            .map(|_| ())
    }

    /// Drops a planned install the person declined, or one of a model that
    /// is there or on its way already.
    pub async fn discard_install(&self, plan: &InstallPlan) -> Result<(), String> {
        let path = format!("/control/plans/{}", plan.digest);
        asked(&plan.endpoint, Call::delete(&path), &plan.server)
            .await
            .map(|_| ())
    }

    /// The models this computer asked its paired Servers to install, each
    /// as the Server's newest plan for it stands; a Server that does not
    /// answer lists none.
    pub async fn installs(&self) -> Vec<PairedInstall> {
        let paired: Vec<(String, Endpoint)> = self
            .lock()
            .states
            .iter()
            .filter(|(_, s)| s.record.kind == ProviderKind::Hearthd && s.record.remote.is_some())
            .filter_map(|(id, s)| Some((id.clone(), s.endpoint.clone()?)))
            .collect();
        let listed = join_all(paired.iter().map(|(_, endpoint)| plans(endpoint))).await;
        let mut installs: Vec<PairedInstall> = Vec::new();
        for ((provider, _), plans) in paired.iter().zip(listed) {
            for plan in plans.map(|p| p.plans).unwrap_or_default() {
                let card = format!("{provider}/{}", plan.model.id);
                if !installs.iter().any(|install| install.card == card) {
                    installs.push(PairedInstall {
                        card,
                        server: provider.clone(),
                        label: plan.label,
                        app: plan.owner.app,
                        state: plan.state,
                        reason: plan.reason,
                    });
                }
            }
        }
        installs
    }

    /// Builds the record's endpoint from what it now says and probes again.
    /// The cards of the previous probe are dropped: a base URL that moved
    /// points at another library.
    async fn recheck(&self, id: &str) {
        {
            let mut inner = self.lock();
            let Some(state) = inner.states.get(id) else {
                return;
            };
            let endpoint =
                (state.record.remote.is_none()).then(|| self.endpoint_for(&state.record));
            let Some(state) = inner.states.get_mut(id) else {
                return;
            };
            if let Some(link) = state.link.take() {
                link.close();
            }
            if let Some(endpoint) = endpoint {
                state.endpoint = endpoint;
            }
            state.cards.clear();
            state.listed_at = 0;
            state.vision_model = None;
            state.vision_rows.clear();
            state.checked_at = now();
        }
        self.probe(id).await;
        self.changed(id);
    }

    /// A Server's catalogue subscription, held open; a paired one is
    /// dialled first; every other record is asked for its model list.
    async fn probe(&self, id: &str) {
        let Some((serial, kind, remote)) = self
            .lock()
            .states
            .get(id)
            .map(|s| (s.serial, s.record.kind, s.record.remote.is_some()))
        else {
            return;
        };
        if kind != ProviderKind::Hearthd {
            self.reach(id, serial).await;
            return;
        }
        if remote && !self.greet(id, serial).await {
            return;
        }
        let sink: Arc<dyn LinkEvents> = Arc::new(Sink {
            registry: self.me.clone(),
            id: id.to_string(),
            serial,
        });
        let start = self.with_state(id, serial, |state| {
            let endpoint = state.endpoint.clone()?;
            let link = EngineLink::default();
            let start = link.start(endpoint, sink);
            // Two probes of one record can overlap, as a redial and Check
            // again do; only the newest link may report to the row.
            if let Some(held) = state.link.replace(link) {
                held.close();
            }
            Some(start)
        });
        if let Some(Some(start)) = start {
            start.await;
        }
    }

    /// Dials a paired Server and asks it the one question that settles the
    /// row. A completed dial is not an approved dial: the engine finishes the
    /// handshake and then closes a peer it holds no grant for, so the status
    /// comes from `POST /hello` and never from the connection.
    async fn greet(&self, id: &str, serial: u64) -> bool {
        let Some((remote, old)) =
            self.with_state(id, serial, |s| (s.record.remote.clone(), s.dial.take()))
        else {
            return false;
        };
        if let Some(old) = old {
            old.close();
        }
        let Some(remote) = remote else {
            return false;
        };
        let dialled = match self.dialer() {
            Ok(dialer) => dialer
                .dial(&remote.endpoint_id, IROH_ALPN.as_bytes())
                .await
                .map_err(|f| f.close_reason),
            Err(_) => Err(None),
        };
        let dialled = match dialled {
            Ok(dialled) => Arc::new(dialled),
            Err(close_reason) => {
                self.with_state(id, serial, |s| s.word_machine(close_reason));
                self.redial(id, serial);
                return false;
            }
        };
        let placed = self.with_state(id, serial, |s| {
            let replaced = s.dial.replace(dialled.clone());
            s.record.base_url = Some(dialled.base_url.clone());
            s.endpoint = self.endpoint_for(&s.record);
            (replaced, s.endpoint.clone())
        });
        let Some((replaced, endpoint)) = placed else {
            dialled.close();
            return false;
        };
        if let Some(replaced) = replaced {
            replaced.close();
        }
        let Some(endpoint) = endpoint else {
            dialled.close();
            return false;
        };
        match hello(&endpoint).await {
            Ok(_) => {
                self.with_state(id, serial, |s| {
                    s.refused_since = None;
                    s.misses = 0;
                });
                true
            }
            Err(LinkError::Refused(message)) => {
                self.with_state(id, serial, |s| s.refuse(message));
                false
            }
            Err(LinkError::Other(_)) => {
                let reason = dialled.close_reason();
                self.with_state(id, serial, |s| s.word_machine(reason));
                self.redial(id, serial);
                false
            }
        }
    }

    /// Dials a paired Server again after a wait while its row says it did
    /// not answer or has not approved this computer, as after its computer
    /// restarts, its Server updates or its owner allows this computer.
    fn redial(&self, id: &str, serial: u64) {
        let wait = self.with_state(id, serial, |s| {
            let waits = s.record.remote.is_some() && s.awaits_redial() && !s.redialing;
            s.redialing |= waits;
            waits.then(|| {
                let wait = s.redial_wait();
                s.misses += 1;
                wait
            })
        });
        let Some(Some(wait)) = wait else {
            return;
        };
        let registry = self.me.clone();
        let id = id.to_string();
        tokio::spawn(async move {
            tokio::time::sleep(wait).await;
            let Some(registry) = registry.upgrade() else {
                return;
            };
            let still = registry.with_state(&id, serial, |s| {
                s.redialing = false;
                s.awaits_redial()
            });
            if still == Some(true) {
                registry.recheck(&id).await;
            }
        });
    }

    /// One catalogue read for a record with no event stream. What the
    /// provider answers becomes the row's cards; how it refused becomes the
    /// row's status and message, in the provider's own words, except that
    /// an installed runtime whose server does not answer says it is
    /// stopped. The row moves once, to what the read found, so a discovery
    /// that runs beside another never reads a row halfway.
    async fn reach(&self, id: &str, serial: u64) {
        let Some(snapshot) = self.with_state(id, serial, |s| {
            s.checked_at = now();
            if s.endpoint.is_none() {
                s.status = ProviderStatus::Error;
                s.message = Some("the record states no base URL".into());
            }
            s.endpoint
                .clone()
                .map(|endpoint| (endpoint, s.record.clone()))
        }) else {
            return;
        };
        let Some((endpoint, record)) = snapshot else {
            return;
        };
        let facts = RecordFacts {
            id: &record.id,
            kind: record.kind,
            context_tokens: record.context_tokens,
            tools: record.tools,
            vision: record.vision,
        };
        let found = cards_from(&facts, record.location(), &endpoint, &self.shown).await;
        let stopped = RUNTIMES
            .iter()
            .find(|runtime| record.derived && runtime.id == record.id)
            .filter(|runtime| (runtime.installed)())
            .map(|runtime| runtime.stopped);
        self.with_state(id, serial, |s| {
            match found {
                Ok(cards) => {
                    s.cards = cards;
                    s.listed_at = now();
                    s.status = ProviderStatus::Ready;
                    s.message = None;
                }
                Err(Failure::Model(e)) => {
                    s.status = match e.code {
                        "upstream_auth" => ProviderStatus::Unauthenticated,
                        "upstream_unavailable" => ProviderStatus::Unreachable,
                        _ => ProviderStatus::Error,
                    };
                    s.message = Some(e.row_words());
                }
                Err(Failure::Other(words)) => {
                    s.status = ProviderStatus::Error;
                    s.message = Some(words);
                }
            }
            if let Some(words) = stopped.filter(|_| s.status == ProviderStatus::Unreachable) {
                s.stop(words);
            }
        });
    }

    /// This device's own Server identity, read once from its control route;
    /// a paired Server states its id in the record. Answers whether the row
    /// moved.
    async fn identify(&self, id: &str, serial: u64) -> bool {
        let endpoint = self.with_state(id, serial, |s| {
            if s.endpoint_id.is_some() {
                None
            } else {
                s.endpoint.clone()
            }
        });
        let Some(Some(endpoint)) = endpoint else {
            return false;
        };
        let Some(found) = endpoint_id_of(&endpoint).await else {
            return false;
        };
        let moved = self.with_state(id, serial, |s| {
            let before = s.seen();
            s.endpoint_id = Some(found);
            s.seen() != before
        });
        moved == Some(true)
    }
}

/// What one Server's link reports, landing on the state it was started
/// for.
struct Sink {
    registry: Weak<Registry>,
    id: String,
    serial: u64,
}

impl LinkEvents for Sink {
    fn greeted(&self, server_id: String) {
        let Some(registry) = self.registry.upgrade() else {
            return;
        };
        let moved = registry.with_state(&self.id, self.serial, |s| {
            let before = s.seen();
            s.server_id = Some(server_id);
            s.uncounted = false;
            s.seen() != before
        });
        if moved == Some(true) {
            registry.changed(&self.id);
        }
    }

    fn catalog(&self, catalog: &ModelCatalog) {
        let Some(registry) = self.registry.upgrade() else {
            return;
        };
        let moved = registry.with_state(&self.id, self.serial, |s| {
            let before = s.seen();
            s.cards = cards_of(&s.record.id, s.record.location(), catalog);
            s.listed_at = now();
            s.recommended = recommended(&s.record.id, catalog);
            s.ranked = ranked(&s.record.id, catalog);
            s.graphics = catalog.graphics;
            s.unrecommended = catalog.recommendations.problem.clone();
            s.cramped = cramped(&s.record.id, catalog);
            s.vision_model = catalog.vision_model.clone();
            s.vision_rows = vision_rows(catalog);
            s.status = ProviderStatus::Ready;
            s.message = None;
            s.checked_at = now();
            (
                s.seen() != before,
                s.ended_downloads(true),
                s.record.remote.is_some(),
            )
        });
        let Some((moved, ended, paired)) = moved else {
            return;
        };
        for download in ended {
            (registry.options.emit)(ModelEvent::Download { download });
        }
        if self.id == LOCAL_ENGINE_ID {
            registry.server_answered.store(true, Ordering::Relaxed);
        }
        let (id, serial) = (self.id.clone(), self.serial);
        tokio::spawn(async move {
            if paired {
                registry.settle_paired(&id).await;
            }
            if registry.identify(&id, serial).await || moved {
                registry.changed(&id);
            }
        });
    }

    /// The last probe's cards stay, listed and disabled, so a person whose
    /// model stopped working sees which one it was and why.
    fn lost(&self, message: String) {
        let Some(registry) = self.registry.upgrade() else {
            return;
        };
        let moved = registry.with_state(&self.id, self.serial, |s| {
            s.hold.clear();
            let before = s.seen();
            if s.record.remote.is_some() {
                let reason = s.dial.as_ref().and_then(|d| d.close_reason());
                s.word_machine(reason);
            } else {
                s.status = ProviderStatus::Unreachable;
                s.message = Some(message);
                s.checked_at = now();
            }
            s.unanswered();
            s.seen() != before
        });
        if moved == Some(true) {
            registry.changed(&self.id);
        }
        registry.redial(&self.id, self.serial);
    }

    fn refused(&self, message: String) {
        let Some(registry) = self.registry.upgrade() else {
            return;
        };
        if self.id == LOCAL_ENGINE_ID {
            registry.server_answered.store(true, Ordering::Relaxed);
        }
        let moved = registry.with_state(&self.id, self.serial, |s| {
            s.hold.clear();
            let before = s.seen();
            s.refuse(message);
            s.seen() != before
        });
        if moved == Some(true) {
            registry.changed(&self.id);
        }
    }

    fn residency(&self, frame: Residency) {
        let Some(registry) = self.registry.upgrade() else {
            return;
        };
        let loading = frame.state == CatalogModelState::Loading;
        let card = format!("{}/{}", self.id, frame.model_id);
        let downloads = registry.with_state(&self.id, self.serial, |s| {
            s.hold.loading(&frame.model_id, loading);
            s.residency(&card, &frame)
        });
        for download in downloads.into_iter().flatten() {
            (registry.options.emit)(ModelEvent::Download { download });
        }
        (registry.options.emit)(ModelEvent::ModelResidency {
            model: card,
            state: frame.state,
            progress: frame.progress,
            load: frame.load,
            waiting: frame.waiting,
        });
    }

    fn plans_changed(&self) {
        let Some(registry) = self.registry.upgrade() else {
            return;
        };
        let paired = registry.with_state(&self.id, self.serial, |s| s.record.remote.is_some());
        if paired == Some(true) {
            (registry.options.emit)(ModelEvent::InstallsChanged {
                provider: self.id.clone(),
            });
            let id = self.id.clone();
            tokio::spawn(async move { registry.settle_paired(&id).await });
        }
    }
}

/// Every word a role may be: a kind word, or the utility role.
pub fn is_role(word: &str) -> bool {
    word == UTILITY || ModelKind::parse(word).is_some()
}
