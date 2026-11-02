//! The model registry, the link to a Server over iroh, jobs and the
//! OpenAI v1 client, and the routes under `/models` that serve them.

mod adapters;
mod dictation;
mod hearthd;
mod jobs;
mod listen;
mod nearby;
mod openai;
mod port;
mod registry;
mod routes;

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use authority::secrets::KeychainStore;
use contract::app::{AgentDefinition, ModelKind, ModelNeed};
use contract::models::{
    CHAT, CardState, CompletionDelta, EMBEDDING, EffectiveModel, HubListing, HubRepository,
    HubSearch, InstallTarget, Job, ModelCard, ModelList, ModelServer, Priority, RERANK,
    RemoteServer,
};
use indexmap::IndexMap;
use ports::{CancellationToken, Log};
use serde_json::Value;
use store::assets::AssetStore;
use store::sessions::SessionStore;
use tokio::sync::mpsc;

pub use hearthd::{INFERENCE_FOLDER, LOOPBACK_PORT, ServerAccount, read_inference_token};
pub use jobs::{JobOrder, Saved};
pub use listen::Tell;
pub use openai::SseFrames;
pub use registry::Emit;
pub use registry::InstallCard;
pub use routes::{completion_of, open_routes, options_refusal, pictures_of, routes};

use crate::jobs::Jobs;
use crate::registry::{Registry, RegistryOptions};

/// The most texts one embedding request carries.
const EMBED_BATCH: usize = 32;

/// The loopback ports of the model programs on this computer that the
/// platform sends a person's prompts to, the Server's with its token, by
/// the program's name: no app listens on one.
pub const PROVIDER_PORTS: [(u16, &str); 3] = [
    (LOOPBACK_PORT, "the Hearthscale Server"),
    (adapters::OLLAMA_PORT, "Ollama"),
    (adapters::LM_STUDIO_PORT, "LM Studio"),
];

/// Why a job was not submitted, in words: no card can run it, or the
/// request is not one its card takes.
pub enum JobRefusal {
    Unavailable(String),
    Invalid(String),
}

impl JobRefusal {
    pub fn words(self) -> String {
        match self {
            JobRefusal::Unavailable(words) | JobRefusal::Invalid(words) => words,
        }
    }
}

/// An enabled app as the registry reads it: the name a person sees it
/// under, the agent a session of it runs, and the kinds of model its
/// manifest names with what it needs of each.
pub struct EnabledApp {
    pub id: String,
    pub name: String,
    pub agent: Option<AgentDefinition>,
    pub models: IndexMap<ModelKind, ModelNeed>,
}

/// What the registry reads of the apps: which are enabled, the agent a
/// session of an app runs and the kinds of model it needs.
pub trait AppCatalogue: Send + Sync {
    /// Every enabled app, in id order.
    fn enabled(&self) -> Vec<EnabledApp>;
}

/// The state a word names, as a card states it; none for another word.
pub fn state_of(word: &str) -> Option<CardState> {
    serde_json::from_value(Value::String(word.to_string())).ok()
}

pub struct ModelsOptions {
    pub data_root: PathBuf,
    /// This computer's inference Server's data root.
    pub inference_root: PathBuf,
    /// Where `provider:<id>` keys and the iroh secret live.
    pub secrets: Arc<KeychainStore>,
    pub assets: Arc<AssetStore>,
    pub store: Arc<SessionStore>,
    pub apps: Arc<dyn AppCatalogue>,
    pub log: Arc<dyn Log>,
    pub emit: Emit,
}

/// The registry and the jobs, with what their routes read beside them.
pub struct Models {
    registry: Arc<Registry>,
    jobs: Arc<Jobs>,
    assets: Arc<AssetStore>,
    store: Arc<SessionStore>,
    apps: Arc<dyn AppCatalogue>,
    log: Arc<dyn Log>,
    listens: Arc<listen::Listens>,
    dictations: Arc<dictation::Dictations>,
    /// The listener of the Servers nearby, or why it did not start.
    nearby: Result<nearby::Nearby, String>,
    /// The installs that wait for an answer, each by its app and its
    /// target.
    installing: Mutex<HashSet<String>>,
}

/// One install that waits for an answer, held until it ends.
struct Installing<'a> {
    models: &'a Models,
    key: String,
}

impl Drop for Installing<'_> {
    fn drop(&mut self) {
        self.models
            .installing
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(&self.key);
    }
}

impl Models {
    /// Starts the registry: the file, this device's Server, every record
    /// the person wrote and the runtimes found on this computer, each
    /// probed once. A providers file that does not read fails the start.
    pub async fn start(options: ModelsOptions) -> Result<Arc<Models>, String> {
        let renders = options.data_root.join("renders.json");
        let registry = Registry::start(RegistryOptions {
            data_root: options.data_root,
            inference_root: options.inference_root,
            secrets: options.secrets,
            assets: options.assets.clone(),
            apps: options.apps.clone(),
            emit: options.emit.clone(),
            log: options.log.clone(),
        })
        .await?;
        let jobs = Arc::new(Jobs::new(
            registry.clone(),
            options.assets.clone(),
            options.store.clone(),
            options.emit,
            renders,
            options.log.clone(),
        ));
        let unfollowed = jobs.clone();
        tokio::spawn(async move { unfollowed.cancel_unfollowed().await });
        let dictations = Arc::new(dictation::Dictations::default());
        tokio::spawn(dictation::Dictations::sweep(Arc::downgrade(&dictations)));
        let nearby = nearby::Nearby::listen().await.map_err(|e| {
            let words = format!("nearby Servers are not listed: {e}");
            options.log.write("models", ports::LogLevel::Warn, &words);
            words
        });
        Ok(Arc::new(Models {
            registry,
            jobs,
            assets: options.assets,
            store: options.store,
            apps: options.apps,
            log: options.log,
            listens: Arc::default(),
            dictations,
            nearby,
            installing: Mutex::default(),
        }))
    }

    /// Ends every Server link and dial.
    pub async fn close(&self) {
        self.registry.close().await;
    }

    /// The card a session's next turn runs on, as a session's answer
    /// states it.
    pub fn effective(
        &self,
        app: &str,
        agent: &AgentDefinition,
        session_model: Option<&str>,
    ) -> contract::models::EffectiveModel {
        self.registry.effective_chat(app, agent, session_model)
    }

    /// Settles the models waiting to become an app's own once the set of
    /// enabled apps moved.
    pub async fn apps_changed(&self) {
        self.registry.apps_changed().await;
    }

    /// Clears every card an app chose, when what it left goes.
    pub fn forget_app(&self, app: &str) -> Result<(), String> {
        self.registry.forget_app(app).map_err(|e| match e {
            registry::Error::Refused(words) | registry::Error::Failed(words) => words,
        })
    }

    /// Whether the catalogue lists a card, in any state.
    pub fn lists(&self, id: &str) -> bool {
        self.registry.lists(id)
    }

    /// The card the utility role runs on for no app at all, or the reason
    /// in words there is none.
    pub fn utility_card(&self) -> Result<ModelCard, String> {
        self.registry.utility_card()
    }

    /// The chat card an app's own completion runs on: the usable chat card
    /// it names, or else the card the app runs chat on; or the reason in
    /// words there is none.
    pub fn chat_card_for(&self, app: &str, model: Option<&str>) -> Result<ModelCard, String> {
        self.registry.card_named(Some(app), CHAT, model)
    }

    /// The cards of a kind, a task and a state an enabled app may run a
    /// request on or install, the usable ones for `ready`, and the app's
    /// choice of the kind, or of each kind; the refusal in words for an
    /// app that is not enabled.
    pub fn list(
        &self,
        app: &str,
        kind: Option<&str>,
        task: Option<&str>,
        state: CardState,
    ) -> Result<ModelList, String> {
        let enabled = self.apps.enabled().into_iter().find(|a| a.id == app);
        let app = enabled.ok_or_else(|| format!("no enabled app \"{app}\""))?;
        Ok(self.registry.list(&app, kind, task, state))
    }

    /// The endpoint ids of the paired Servers of the linked account.
    pub fn account_endpoints(&self) -> Vec<String> {
        self.registry.account_endpoints()
    }

    /// Makes the `listed` Servers of the linked account its providers, each
    /// a paired Server, and takes the ones of the `gone` endpoint ids off
    /// the account: a record the directory added leaves this computer, one
    /// the person added stays as theirs.
    pub async fn account_servers(
        &self,
        listed: &[RemoteServer],
        gone: &[String],
    ) -> Result<(), String> {
        self.registry.account_servers(listed, gone).await
    }

    /// The link to an account of the Server on this computer's loopback
    /// port, with its signature over `challenge`; the reason in words while
    /// it does not answer.
    pub async fn server_account(&self, challenge: &str) -> Result<ServerAccount, String> {
        self.registry.server_account(challenge).await
    }

    /// Starts a link of this computer's own Server that opens no browser
    /// and that its partner, the program of `partner`'s endpoint id,
    /// approves; answers its link id.
    pub async fn server_link_companion(&self, partner: &str) -> Result<String, String> {
        self.registry.server_link_companion(partner).await
    }

    /// Ends the link of this computer's own Server that waits for its
    /// partner's approval.
    pub async fn server_end_companion(&self) -> Result<(), String> {
        self.registry.server_end_companion().await
    }

    /// Has this computer's own Server approve the link of the program of
    /// `endpoint_id`, this platform.
    pub async fn server_approve(&self, link_id: &str, endpoint_id: &str) -> Result<(), String> {
        self.registry.server_approve(link_id, endpoint_id).await
    }

    /// Unlinks this computer's own Server from its account.
    pub async fn server_unlink(&self) -> Result<(), String> {
        self.registry.server_unlink().await
    }

    /// Every Hearthscale Server this computer names, with whether it serves
    /// now: its own first, then each paired one.
    pub fn servers(&self) -> Vec<ModelServer> {
        self.registry.servers()
    }

    /// A search of a Hearthscale Server's Discover, as that Server answers
    /// it; the reason in words for a Server that is not one, is not
    /// reached, or refuses.
    pub async fn discover(
        &self,
        server: &str,
        search: &HubSearch,
    ) -> Result<Vec<HubRepository>, String> {
        self.registry.hub_search(server, search).await
    }

    /// One repository as a Hearthscale Server's Discover lists its files.
    pub async fn repository(&self, server: &str, repo: &str) -> Result<HubListing, String> {
        self.registry.hub_repository(server, repo).await
    }

    /// Installs a model on a Hearthscale Server for an app once `ask`
    /// answers that the person allowed it: a card the Server lists, in the
    /// slot of the card's kind, or a Hugging Face file, in the slot of the
    /// kind the app names. The Server plans the install first, without
    /// writing a byte, and `ask` shows what the plan names. This computer's
    /// Server starts it at once, since the person's yes is this computer's
    /// approval; a Server on another computer installs it once the person
    /// there approves. A plan the Server already holds for the app as
    /// asked, under way or done is allowed without asking again. One
    /// install of a target runs for an app at a time: another of the same
    /// target while it waits is refused in words. Answers the card the
    /// model installs as once it is allowed, and none where the person
    /// declined; a model that cannot be installed, does not fit the kind
    /// asked, is there or is on its way, or a Server that refuses, is
    /// refused in words. A model the person allowed becomes the app's
    /// model of its kind once it is ready, where the app names the kind and
    /// has no model of it of its own.
    pub async fn install<Asked>(
        &self,
        app: &str,
        target: &InstallTarget,
        artifact: Option<String>,
        ask: impl FnOnce(InstallCard) -> Asked,
    ) -> Result<Option<String>, String>
    where
        Asked: std::future::Future<Output = bool>,
    {
        let (_installing, plan) = self.plan_install(app, target, artifact).await?;
        if !plan.prepared() {
            return Ok(Some(plan.card().to_string()));
        }
        if let Some(words) = self.registry.installed(plan.card()) {
            self.discard(&plan).await;
            return Err(words);
        }
        if !ask(plan.shown()).await {
            self.discard(&plan).await;
            return Ok(None);
        }
        self.registry.commit_install(&plan).await?;
        self.registry.adopt_when_ready(app, plan.card());
        Ok(Some(plan.card().to_string()))
    }

    /// Installs a model on a Hearthscale Server for an app at a press in
    /// the person's own window, which is their yes, so no card asks: as
    /// `install` does, except that a model that is there or on its way
    /// answers its card, and becomes the app's model as one the person
    /// allowed does.
    pub async fn install_pressed(
        &self,
        app: &str,
        target: &InstallTarget,
        artifact: Option<String>,
    ) -> Result<String, String> {
        let (_installing, plan) = self.plan_install(app, target, artifact).await?;
        if plan.prepared() {
            if self.registry.installed(plan.card()).is_some() {
                self.discard(&plan).await;
            } else {
                self.registry.commit_install(&plan).await?;
            }
        }
        self.registry.adopt_when_ready(app, plan.card());
        Ok(plan.card().to_string())
    }

    /// Plans an app's install of a target, held while it waits for an
    /// answer; a model that does not fit the kind asked is refused in
    /// words, and its plan dropped.
    async fn plan_install(
        &self,
        app: &str,
        target: &InstallTarget,
        artifact: Option<String>,
    ) -> Result<(Installing<'_>, registry::InstallPlan), String> {
        let installing = self.begin_install(app, target)?;
        let plan = self.registry.prepare_install(app, target, artifact).await?;
        if let Some(words) = plan.misfit().map(str::to_string) {
            if plan.prepared() {
                self.discard(&plan).await;
            }
            return Err(words);
        }
        Ok((installing, plan))
    }

    /// Holds an app's install of a target while it waits for an answer;
    /// another of the same target meanwhile is refused in words.
    fn begin_install(&self, app: &str, target: &InstallTarget) -> Result<Installing<'_>, String> {
        let key = format!(
            "{app}\n{}",
            serde_json::to_string(target).expect("an install target serialises")
        );
        let held = self
            .installing
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(key.clone());
        if !held {
            return Err(format!(
                "{app} already waits for an answer to an install of this model"
            ));
        }
        Ok(Installing { models: self, key })
    }

    /// Drops a prepared install plan nothing commits; a Server that does
    /// not take the drop keeps it until it expires, which the log says.
    async fn discard(&self, plan: &registry::InstallPlan) {
        if let Err(words) = self.registry.discard_install(plan).await {
            self.log.write(
                "models",
                ports::LogLevel::Warn,
                &format!(
                    "an install of {} nothing commits stays planned until it expires: {words}",
                    plan.card()
                ),
            );
        }
    }

    /// One streamed completion of a request in the wire's shape on a card:
    /// every delta before the end goes to `out`, and a failure is answered
    /// in words.
    pub async fn complete_on(
        &self,
        card: &ModelCard,
        request: &Value,
        cancel: &CancellationToken,
        out: &mpsc::Sender<CompletionDelta>,
        priority: Priority,
    ) -> Result<(), String> {
        let model = card.id.get(card.provider.len() + 1..).unwrap_or("");
        self.registry
            .complete(&card.provider, model, request, cancel, out, None, priority)
            .await
            .map_err(|failed| failed.message())
    }

    /// Every usable chat card, in catalogue order.
    pub fn chat_cards(&self) -> Vec<ModelCard> {
        self.registry.chat_cards()
    }

    /// The card a kind runs on for an app and its agent, as the wire
    /// states it.
    pub fn effective_for(
        &self,
        kind: &str,
        app: &str,
        agent: Option<&AgentDefinition>,
    ) -> EffectiveModel {
        self.registry.effective_for(kind, app, agent)
    }

    /// Submits one job of an app on the card it names or else the card its
    /// kind runs on, charged to a session when it runs inside one, and
    /// shown on the row of the tool call that submitted it; the reason in
    /// words when no card serves the kind or the card does not take the
    /// input.
    pub fn submit_job(&self, order: JobOrder<'_>) -> Result<Job, JobRefusal> {
        if order.kind == *CHAT {
            return Err(JobRefusal::Invalid(
                "a chat request is a completion, not a job".into(),
            ));
        }
        let card = self
            .registry
            .card_named(Some(order.app), order.kind.as_str(), order.model)
            .map_err(JobRefusal::Unavailable)?;
        self.jobs
            .check(&card, &order.kind, &order.input, order.app)
            .map_err(JobRefusal::Invalid)?;
        Ok(self.jobs.submit(order, card))
    }

    /// The card the index runs a kind on for an app, with its endpoint: a
    /// card on a Hearthscale Server only, so the text an app keeps in the
    /// index goes to no other provider; none while no card serves the kind
    /// or the app's card is not on a Hearthscale Server. An error says that
    /// the card's provider does not answer.
    fn index_card(
        &self,
        app: &str,
        kind: &str,
    ) -> Result<Option<(ModelCard, openai::Endpoint)>, String> {
        let Ok(card) = self.registry.card_for(Some(app), kind) else {
            return Ok(None);
        };
        let endpoint = self
            .registry
            .endpoint_of(&card.provider)
            .ok_or_else(|| format!("no provider \"{}\" answers on this computer", card.provider))?;
        Ok(endpoint.hearthd.then_some((card, endpoint)))
    }

    /// The id of the embedding card the index runs on for the app; none
    /// while no card on a Hearthscale Server answers for it.
    pub fn embedding_card(&self, app: &str) -> Option<String> {
        self.index_card(app, EMBEDDING)
            .ok()
            .flatten()
            .map(|(card, _)| card.id)
    }

    /// The vector of each text on the embedding card the app's kind runs
    /// on, with that card's id; none while no card serves the kind.
    pub async fn embed(
        &self,
        app: &str,
        texts: &[String],
        cancel: &CancellationToken,
    ) -> Result<Option<(String, Vec<Vec<f32>>)>, String> {
        let Some((card, endpoint)) = self.index_card(app, EMBEDDING)? else {
            return Ok(None);
        };
        let model = registry::model_of(&card);
        let mut out = Vec::with_capacity(texts.len());
        for batch in texts.chunks(EMBED_BATCH) {
            let rows = jobs::vectors(&endpoint, model, &serde_json::json!(batch), cancel).await?;
            if rows.len() != batch.len() {
                return Err(format!(
                    "{} answered {} vectors for {} texts",
                    card.id,
                    rows.len(),
                    batch.len()
                ));
            }
            for row in rows {
                let vector: Vec<f32> = row
                    .as_array()
                    .map(|v| {
                        v.iter()
                            .filter_map(Value::as_f64)
                            .map(|x| x as f32)
                            .collect()
                    })
                    .unwrap_or_default();
                out.push(vector);
            }
        }
        Ok(Some((card.id, out)))
    }

    /// The documents in the order the rerank card the app's kind runs on
    /// gives them for the query, each index with its score; none while no
    /// card serves the kind.
    pub async fn rerank(
        &self,
        app: &str,
        query: &str,
        documents: &[String],
        cancel: &CancellationToken,
    ) -> Result<Option<Vec<(usize, f64)>>, String> {
        let Some((card, endpoint)) = self.index_card(app, RERANK)? else {
            return Ok(None);
        };
        let model = registry::model_of(&card);
        jobs::ranked(&endpoint, model, query, documents, cancel)
            .await
            .map(Some)
    }

    pub fn job(&self, id: &str) -> Option<Job> {
        self.jobs.get(id)
    }

    pub fn cancel_job(&self, id: &str) -> Option<Job> {
        self.jobs.cancel(id)
    }
}
