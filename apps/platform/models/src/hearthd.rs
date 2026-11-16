//! The Server adapter: a `hearthd` reached over its inference contract,
//! this device's own on loopback or a paired one over the iroh dialer's
//! proxy. Its catalogue is read once at connect and then kept current by
//! the engine's own event stream; each row of the catalogue that serves
//! requests becomes one card with the publisher the Server resolved for
//! it, and a `vision` row raises no card because it is the core's image
//! describer.
//! Every connect starts with the contract's handshake, which names the
//! Server's id: a Server of another major serves nothing here and is not
//! dialled again.

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use authority::secrets::KeychainStore;
use contract::app::{ModelKind, Reasoning};
use contract::models::{
    ADAPTER, CHAT, CardState, CatalogModelState, DownloadProgressBytes, EMBEDDING, Embedding,
    JobSpec, MemoryPlan, ModelCard, ModelIdentity, PlanState, ProviderKind, RERANK, SpeechFacts,
    TRANSCRIPTION,
};
use contract::schema::JsNumber;
use contract::session::ModelLocation;
use http_body_util::BodyExt;
use indexmap::IndexMap;
use serde::Deserialize;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;

use crate::adapters::{REACH_DEADLINE, options_of};
use crate::openai::{Call, Endpoint, ModelError, SseFrames, body_json, send};
use net::http::{Answer, transport_words};

/// The inference contract this platform speaks.
pub const CONTRACT_VERSION: &str = "5.0.0";

/// The ALPN of the inference contract served over iroh streams.
pub const IROH_ALPN: &str = "hearthscale/contract/5";

/// The ALPN a peer the Server has not let in dials to ask again, sending its
/// computer's name on one unidirectional stream.
pub const KNOCK_ALPN: &str = "hearthscale/knock/1";

/// The mDNS service a Server advertises itself under on its network, its
/// computer's name the record's user data.
pub const MDNS_SERVICE: &str = "hearthscale-server";

/// The header that names an embedding or ranking request's priority. A
/// header keeps the request's body one that every Server of this major
/// takes.
pub const PRIORITY_HEADER: &str = "x-hearthscale-priority";

/// The well-known loopback port of this device's Server.
pub const LOOPBACK_PORT: u16 = 7283;

/// The Server's folder in the product's folder of the system's per-user
/// data.
pub const INFERENCE_FOLDER: &str = "inference";

/// The keychain entry of the inference token the Server mints, and the
/// owner-only file in the Server's folder that holds it on Linux.
const INFERENCE_TOKEN_SERVICE: &str = "hearthscale";
const INFERENCE_TOKEN_ACCOUNT: &str = "inference-token";
const INFERENCE_TOKEN_FILE: &str = "token";

/// How long a dropped event stream waits before it dials again.
const RECONNECT: Duration = Duration::from_secs(2);

/// The install's one inference token: the keychain where the OS has one,
/// and an owner-only file on the headless shape that has no Secret Service
/// to answer.
pub fn read_inference_token(inference_root: &Path) -> Result<String, String> {
    if cfg!(target_os = "linux") {
        return std::fs::read_to_string(inference_root.join(INFERENCE_TOKEN_FILE))
            .map(|t| t.trim().to_string())
            .map_err(|e| e.to_string());
    }
    match KeychainStore::new(INFERENCE_TOKEN_SERVICE.into()).get(INFERENCE_TOKEN_ACCOUNT) {
        Ok(Some(token)) if !token.is_empty() => Ok(token),
        Ok(_) => Err("the inference engine has minted no token on this device".into()),
        Err(e) => Err(e.to_string()),
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Capabilities {
    pub vision: bool,
    pub tools: bool,
    pub reasoning: bool,
    /// The levels the model thinks at, least first; none from a Server
    /// that states none.
    #[serde(default)]
    pub reasoning_levels: Vec<Reasoning>,
    /// The level a request that names none runs at.
    pub reasoning_level: Option<Reasoning>,
    /// The model's Hugging Face task words.
    pub tasks: Vec<String>,
    /// What a speech model's card and file state about it.
    pub speech: Option<SpeechFacts>,
}

/// One row of a Server's library, as far as the platform reads it.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogModel {
    pub id: String,
    /// The name the person sees the model under.
    pub label: String,
    pub identity: ModelIdentity,
    pub role: String,
    pub size_bytes: u64,
    pub params: Option<u64>,
    pub context_tokens: Option<u64>,
    pub capabilities: Capabilities,
    /// The job kinds the model runs, each with the input it takes.
    pub jobs: IndexMap<String, JobSpec>,
    pub state: CatalogModelState,
    /// On `unavailable`, what the model needs to run, and on `absent`, why
    /// its last download failed, in words.
    pub reason: Option<String>,
    /// While `downloading`, how much has arrived.
    pub progress: Option<DownloadProgressBytes>,
    pub load: Option<JsNumber>,
    /// Why this computer cannot hold the model with room to spare for
    /// everything else, in the Server's words; none where it can.
    pub cramped: Option<String>,
    /// What loading the model takes now, as the Server plans it.
    pub memory: Option<MemoryPlan>,
    #[serde(default)]
    pub fits: Vec<String>,
    #[serde(default)]
    pub triggers: Vec<String>,
    #[serde(default)]
    pub license: Option<ModelLicense>,
    #[serde(default)]
    pub embedding: Option<Embedding>,
}

/// A model's licence, as a Server's recommendation states it.
#[derive(Debug, Clone, Deserialize)]
pub struct ModelLicense {
    pub name: String,
    pub commercial: bool,
}

/// What Hearthscale's api recommends for a Server's computer, as far as the
/// platform reads it: for each kind, the rows that run there, best first. A
/// Server older than these states none.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Recommendations {
    pub ranked: HashMap<String, Vec<String>>,
    /// Why the Server's last question got no answer, in its words.
    pub problem: Option<String>,
}

/// `GET /control/models`, as far as the platform reads it: the rows, the
/// row the engine names as its image describer, the model the Server
/// recommends for its computer for each role, whether the computer runs
/// models on a graphics device, which a Server older than the fact does not
/// state, and each kind's order.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelCatalog {
    pub models: Vec<CatalogModel>,
    pub vision_model: Option<String>,
    pub recommended: HashMap<String, String>,
    #[serde(default)]
    pub graphics: bool,
    #[serde(default)]
    pub recommendations: Recommendations,
}

/// A `model/residency` frame of the Server's event stream.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Residency {
    pub model_id: String,
    pub state: CatalogModelState,
    pub progress: Option<DownloadProgressBytes>,
    pub load: Option<JsNumber>,
    pub waiting: Option<String>,
}

/// The kind of card a model of a Server's role answers on: chat for a
/// chat or utility model, the role's own word for any other; none for the
/// image describer or a draft, which serve no request of an app.
pub fn role_kind(role: &str) -> Option<ModelKind> {
    match role {
        "chat" | "utility" => ModelKind::parse(CHAT),
        "vision" => None,
        _ if role.starts_with("draft-") => None,
        _ => ModelKind::parse(role),
    }
}

/// The kind of card a catalogue row serves: its role's kind where the
/// platform runs the kind itself, as it runs chat, embedding, rerank and
/// transcription, where another model's job names it, as an adapter, or
/// where the row's jobs name its role; none for any other row.
fn card_kind(row: &CatalogModel) -> Option<ModelKind> {
    let kind = role_kind(&row.role)?;
    let served = [CHAT, EMBEDDING, RERANK, TRANSCRIPTION, ADAPTER].contains(&kind.as_str())
        || row.jobs.contains_key(&row.role);
    served.then_some(kind)
}

/// The job kinds a row runs, each with the input it takes: its own, with
/// the platform's input for an embedding model.
fn jobs_of(row: &CatalogModel, kind: &ModelKind) -> Option<IndexMap<String, JobSpec>> {
    let mut jobs: IndexMap<String, JobSpec> = row
        .jobs
        .iter()
        .filter(|(job, _)| job.as_str() != EMBEDDING && ModelKind::parse(job).is_some())
        .map(|(job, spec)| (job.clone(), spec.clone()))
        .collect();
    if *kind == *EMBEDDING {
        jobs.insert(EMBEDDING.into(), crate::jobs::embedding_spec());
    }
    (!jobs.is_empty()).then_some(jobs)
}

/// Whether a row's model is on the machine and can run there.
fn is_present(row: &CatalogModel) -> bool {
    matches!(
        row.state,
        CatalogModelState::Present | CatalogModelState::Loading | CatalogModelState::Resident
    )
}

/// A row of a catalogue that reads pictures and is on the machine: its id,
/// the name it shows under, and the tokens one request of it may hold.
pub struct VisionRow {
    pub id: String,
    pub label: String,
    pub context_tokens: Option<u64>,
}

/// The rows of a catalogue that read pictures and are on the machine, in
/// catalogue order.
pub fn vision_rows(catalog: &ModelCatalog) -> Vec<VisionRow> {
    catalog
        .models
        .iter()
        .filter(|row| row.capabilities.vision && is_present(row))
        .map(|row| VisionRow {
            id: row.id.clone(),
            label: row.label.clone(),
            context_tokens: row.context_tokens,
        })
        .collect()
}

/// The cards one Server's catalogue serves.
pub fn cards_of(provider: &str, location: ModelLocation, catalog: &ModelCatalog) -> Vec<ModelCard> {
    let mut cards = Vec::new();
    for row in &catalog.models {
        let Some(kind) = card_kind(row) else {
            continue;
        };
        let embedding = row.embedding.clone().filter(|_| kind == *EMBEDDING);
        cards.push(ModelCard {
            id: format!("{provider}/{}", row.id),
            jobs: jobs_of(row, &kind),
            options: (kind == *CHAT).then(|| options_of(ProviderKind::Hearthd)),
            kind,
            provider: provider.to_string(),
            label: row.label.clone(),
            context_tokens: row.context_tokens,
            params: row.params,
            size_bytes: Some(row.size_bytes),
            tasks: Some(row.capabilities.tasks.clone()),
            speech: row.capabilities.speech.clone(),
            vision: Some(row.capabilities.vision),
            tools: Some(row.capabilities.tools),
            reasoning: Some(row.capabilities.reasoning),
            reasoning_levels: (!row.capabilities.reasoning_levels.is_empty())
                .then(|| row.capabilities.reasoning_levels.clone()),
            reasoning_level: row.capabilities.reasoning_level,
            location,
            state: match row.state {
                CatalogModelState::Absent => CardState::Absent,
                CatalogModelState::Downloading => CardState::Downloading,
                _ if is_present(row) => CardState::Ready,
                _ => CardState::Unavailable,
            },
            identity: Some(row.identity.clone()),
            reason: row.reason.clone().filter(|_| {
                matches!(
                    row.state,
                    CatalogModelState::Unavailable | CatalogModelState::Absent
                )
            }),
            memory: row.memory.clone(),
            progress: row
                .progress
                .clone()
                .filter(|_| row.state == CatalogModelState::Downloading),
            fits: (!row.fits.is_empty()).then(|| {
                row.fits
                    .iter()
                    .map(|id| format!("{provider}/{id}"))
                    .collect()
            }),
            triggers: (!row.triggers.is_empty()).then(|| row.triggers.clone()),
            limiting_license: row
                .license
                .as_ref()
                .filter(|license| !license.commercial)
                .map(|license| license.name.clone()),
            embedding,
        });
    }
    cards
}

/// The card a Server recommends for its computer for each role, by role.
pub fn recommended(provider: &str, catalog: &ModelCatalog) -> HashMap<String, String> {
    catalog
        .recommended
        .iter()
        .map(|(role, model)| (role.clone(), format!("{provider}/{model}")))
        .collect()
}

/// The cards a Server recommends for its computer for each kind, best first.
/// A Server older than the api's answer names at most one, its pick of the kind.
pub fn ranked(provider: &str, catalog: &ModelCatalog) -> HashMap<String, Vec<String>> {
    let card = |model: &String| format!("{provider}/{model}");
    if catalog.recommendations.ranked.is_empty() {
        return catalog
            .recommended
            .iter()
            .map(|(role, model)| (role.clone(), vec![card(model)]))
            .collect();
    }
    catalog
        .recommendations
        .ranked
        .iter()
        .map(|(kind, models)| (kind.clone(), models.iter().map(card).collect()))
        .collect()
}

/// The cards of the models a Server says its computer cannot hold with
/// room to spare for everything else, each with the Server's words why.
pub fn cramped(provider: &str, catalog: &ModelCatalog) -> HashMap<String, String> {
    catalog
        .models
        .iter()
        .filter_map(|row| {
            let words = row.cramped.clone()?;
            Some((format!("{provider}/{}", row.id), words))
        })
        .collect()
}

/// Why a connect to a Server did not hold: the Server speaks another major
/// of the contract, which no retry changes, or any other failure in words.
pub enum LinkError {
    Refused(String),
    Other(String),
}

impl From<ModelError> for LinkError {
    fn from(e: ModelError) -> Self {
        LinkError::Other(e.row_words())
    }
}

/// `POST /hello`, answered with the Server's id: refused when the Server
/// calls this computer outdated or states another major. The refusal is
/// worded here: the Server's own sentence always tells the requester to
/// update, also when the Server is the older side.
pub async fn hello(endpoint: &Endpoint) -> Result<String, LinkError> {
    let body = json!({ "contractVersion": CONTRACT_VERSION });
    let res = send(
        endpoint,
        Call::post("/hello", Some(&body)).deadline(REACH_DEADLINE),
    )
    .await?;
    if !res.ok() {
        return Err(LinkError::Other(format!(
            "the engine answered HTTP {}",
            res.status
        )));
    }
    let answer = body_json(res, None).await.map_err(LinkError::Other)?;
    let version = answer
        .get("contractVersion")
        .and_then(Value::as_str)
        .unwrap_or("");
    let major = |v: &str| v.split('.').next().unwrap_or("").to_string();
    let outdated = crate::openai::truthy(answer.get("outdated"));
    if outdated || major(version) != major(CONTRACT_VERSION) {
        return Err(LinkError::Refused(format!(
            "The Server uses contract {version} and this device uses {CONTRACT_VERSION}. Update the older of the two."
        )));
    }
    answer
        .get("serverId")
        .and_then(Value::as_str)
        .map(String::from)
        .ok_or_else(|| LinkError::Other("the Server's greeting names no Server id".into()))
}

/// This Server's iroh endpoint id, read from its own control route.
pub async fn endpoint_id_of(endpoint: &Endpoint) -> Option<String> {
    let res = send(endpoint, Call::get("/control/endpoint")).await.ok()?;
    if !res.ok() {
        return None;
    }
    let body = body_json(res, None).await.ok()?;
    body.get("endpointId")
        .and_then(Value::as_str)
        .map(String::from)
}

/// `GET /local/account?challenge=`.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerAccount {
    pub linked: bool,
    /// The browser page a link waits at.
    pub linking: Option<String>,
    pub api: String,
    /// The program that approved the link; none for a browser approval.
    pub partner: Option<String>,
    /// A link waits for the partner's approval.
    pub companion: bool,
    /// Base64 ed25519 signature over `hearthscale-local:<challenge>`.
    pub proof: Option<String>,
}

/// `GET /control/plans`, as far as the platform reads it: the plans this
/// computer asked the Server for, newest first.
#[derive(Deserialize)]
pub struct Plans {
    pub plans: Vec<Plan>,
}

/// One plan: the model it installs and the name the Server shows it under,
/// who it is for, where it stands, and why it failed.
#[derive(Deserialize)]
pub struct Plan {
    pub model: PlanModel,
    pub label: String,
    pub owner: PlanOwner,
    pub state: PlanState,
    pub reason: Option<String>,
}

/// Who a plan is for; a plan of a person's own library names no app.
#[derive(Deserialize)]
pub struct PlanOwner {
    pub app: Option<String>,
}

#[derive(Deserialize)]
pub struct PlanModel {
    pub id: String,
    pub role: String,
}

/// A plan as `POST /control/plans/prepare` answers it, as far as the
/// platform reads it: its digest, the model it installs, the name the
/// Server shows the model under, what it costs and where it stands.
#[derive(Deserialize)]
pub struct PreparedPlan {
    pub digest: String,
    pub model: PlanModel,
    pub label: String,
    pub cost: PlanCost,
    pub state: PlanState,
}

/// What a plan leaves on its Server's disk once complete.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanCost {
    pub store_bytes: u64,
}

/// The plans this computer asked a Server for; none while it does not
/// answer them.
pub async fn plans(endpoint: &Endpoint) -> Option<Plans> {
    let res = send(
        endpoint,
        Call::get("/control/plans").deadline(REACH_DEADLINE),
    )
    .await
    .ok()?;
    if !res.ok() {
        return None;
    }
    let body = body_json(res, None).await.ok()?;
    serde_json::from_value(body).ok()
}

/// What one Server's link reports to the registry.
pub trait LinkEvents: Send + Sync + 'static {
    /// The Server greeted this computer with its id.
    fn greeted(&self, server_id: String);
    fn catalog(&self, catalog: &ModelCatalog);
    fn lost(&self, message: String);
    /// The Server refused this computer's contract; the link has ended.
    fn refused(&self, message: String);
    fn residency(&self, frame: Residency);
    /// A plan this computer asked the Server for moved.
    fn plans_changed(&self);
}

/// One Server's catalogue, kept current by the engine's event stream for as
/// long as the daemon runs. Closing it aborts the open stream and the
/// reconnect wait.
#[derive(Default)]
pub struct EngineLink {
    closed: CancellationToken,
}

impl EngineLink {
    pub fn close(&self) {
        self.closed.cancel();
    }

    /// One connect at boot, so the first catalogue read reports a real
    /// state, then the subscription that keeps it current.
    pub fn start(
        &self,
        endpoint: Endpoint,
        sink: Arc<dyn LinkEvents>,
    ) -> impl std::future::Future<Output = ()> + Send + use<> {
        let link = Arc::new(Link {
            endpoint,
            sink,
            closed: self.closed.clone(),
            states: Mutex::new(HashMap::new()),
        });
        async move {
            let stream = match link.connect().await {
                Ok(stream) => Some(stream),
                Err(LinkError::Refused(message)) => {
                    link.closed.cancel();
                    link.sink.refused(message);
                    return;
                }
                Err(LinkError::Other(message)) => {
                    link.sink.lost(message);
                    None
                }
            };
            tokio::spawn(link.pump(stream));
        }
    }
}

struct Link {
    endpoint: Endpoint,
    sink: Arc<dyn LinkEvents>,
    closed: CancellationToken,
    /// Each row's state as the last residency frame said.
    states: Mutex<HashMap<String, CatalogModelState>>,
}

impl Link {
    /// Greets the Server, opens the event stream, then reads the catalogue:
    /// a document fetched after the stream is live cannot miss a change the
    /// stream announced.
    async fn connect(self: &Arc<Self>) -> Result<Answer, LinkError> {
        self.sink.greeted(hello(&self.endpoint).await?);
        let res = send(
            &self.endpoint,
            Call::get("/control/events").cancel(&self.closed),
        )
        .await?;
        if !res.ok() {
            return Err(LinkError::Other(format!(
                "the engine answered HTTP {}",
                res.status
            )));
        }
        let catalog = self.refresh().await?;
        for row in catalog.models {
            self.states
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .insert(row.id.clone(), row.state);
            self.sink.residency(Residency {
                model_id: row.id,
                state: row.state,
                progress: None,
                load: row.load,
                waiting: None,
            });
        }
        Ok(res)
    }

    /// Consumes the stream, dialling again after a short wait when it ends;
    /// a catalogue read on every connect makes a missed frame harmless.
    async fn pump(self: Arc<Self>, mut stream: Option<Answer>) {
        loop {
            let mut lost = "the inference engine is not reachable".to_string();
            let open = match stream.take() {
                Some(stream) => Ok(stream),
                None => self.connect().await,
            };
            match open {
                Err(LinkError::Refused(message)) => {
                    self.closed.cancel();
                    self.sink.refused(message);
                    return;
                }
                Err(LinkError::Other(message)) => lost = message,
                Ok(res) => {
                    if let Err(message) = self.consume(res).await {
                        lost = message;
                    }
                }
            }
            if self.closed.is_cancelled() {
                return;
            }
            self.sink.lost(lost);
            tokio::select! {
                () = tokio::time::sleep(RECONNECT) => {}
                () = self.closed.cancelled() => return,
            }
        }
    }

    async fn consume(self: &Arc<Self>, res: Answer) -> Result<(), String> {
        let mut frames = SseFrames::default();
        let mut body = res.body;
        while !frames.done() {
            let chunk = tokio::select! {
                chunk = body.frame() => chunk,
                () = self.closed.cancelled() => return Ok(()),
            };
            match chunk {
                None => return Ok(()),
                Some(Err(e)) => return Err(transport_words(&e)),
                Some(Ok(chunk)) => {
                    let Ok(chunk) = chunk.into_data() else {
                        continue;
                    };
                    for frame in frames.feed(&chunk)? {
                        self.notice(&frame);
                    }
                }
            }
        }
        Ok(())
    }

    fn notice(self: &Arc<Self>, event: &Value) {
        match event.get("type").and_then(Value::as_str) {
            Some("catalog/changed") => self.refresh_later(),
            Some("plan/changed") => self.sink.plans_changed(),
            Some("model/residency") => {
                let Ok(frame) = serde_json::from_value::<Residency>(event.clone()) else {
                    return;
                };
                let state = frame.state;
                let model = frame.model_id.clone();
                self.sink.residency(frame);
                // A residency change moves the row's state and, on a load,
                // the window the engine allocated; download and load
                // progress move neither.
                let before = self
                    .states
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .insert(model, state);
                if before != Some(state) {
                    self.refresh_later();
                }
            }
            _ => {}
        }
    }

    fn refresh_later(self: &Arc<Self>) {
        let link = self.clone();
        tokio::spawn(async move {
            let _ = link.refresh().await;
        });
    }

    async fn refresh(&self) -> Result<ModelCatalog, LinkError> {
        let res = send(
            &self.endpoint,
            Call::get("/control/models").deadline(REACH_DEADLINE),
        )
        .await?;
        if !res.ok() {
            return Err(LinkError::Other(format!(
                "the engine answered HTTP {}",
                res.status
            )));
        }
        let body = body_json(res, None).await.map_err(LinkError::Other)?;
        let catalog: ModelCatalog =
            serde_json::from_value(body).map_err(|e| LinkError::Other(e.to_string()))?;
        self.sink.catalog(&catalog);
        Ok(catalog)
    }
}
