//! The model registry, the link to a Server over iroh, jobs and the
//! OpenAI v1 client, and the routes under `/models` that serve them.

mod adapters;
mod dictation;
mod embedding;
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

pub use embedding::{Passage, Vectors};
pub use hearthd::{INFERENCE_FOLDER, LOOPBACK_PORT, ServerAccount, read_inference_token};
pub use jobs::{JobOrder, Saved};
pub use listen::{ListenOptions, Tell};
pub use openai::SseFrames;
pub use registry::Emit;
pub use registry::InstallCard;
pub use routes::{completion_of, open_routes, options_refusal, pictures_of, routes};

use crate::jobs::Jobs;
use crate::registry::{Look, Registry, RegistryOptions};

/// How a vision model is asked to copy out a page.
const PAGE_READER: &str = "You copy out the text of a scanned page. Write every line of text on the page exactly as it is printed, in reading order and in the page's own language. Keep each printed line on a line of its own and a blank line between blocks; write each row of a table on one line with its cells separated by \" | \". Do not describe, summarise, translate or correct anything, and add nothing the page does not show.";

/// The most tokens a vision model writes for one page.
const PAGE_TOKENS: u64 = 4096;

/// The vision model that reads pages on this device, by its card, and
/// whether its computer runs it on a graphics device.
pub struct PageReader {
    pub card: String,
    pub graphics: bool,
}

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
    /// probed once; a Server on another computer is probed after the start.
    /// A providers file that does not read fails the start.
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

    pub fn account_endpoints(&self) -> Vec<String> {
        self.registry.account_endpoints()
    }

    pub async fn account_servers(
        &self,
        listed: &[RemoteServer],
        gone: &[String],
    ) -> Result<(), String> {
        self.registry.account_servers(listed, gone).await
    }

    pub async fn server_account(&self, challenge: &str) -> Result<ServerAccount, String> {
        self.registry.server_account(challenge).await
    }

    pub async fn server_link_companion(&self, partner: &str) -> Result<String, String> {
        self.registry.server_link_companion(partner).await
    }

    pub async fn server_end_companion(&self) -> Result<(), String> {
        self.registry.server_end_companion().await
    }

    pub async fn server_approve(&self, link_id: &str, endpoint_id: &str) -> Result<(), String> {
        self.registry.server_approve(link_id, endpoint_id).await
    }

    pub async fn server_unlink(&self) -> Result<(), String> {
        self.registry.server_unlink().await
    }

    /// The cards Hearthscale recommends of a kind, best first, in every state.
    pub fn recommended_cards(&self, kind: &str) -> Vec<ModelCard> {
        self.registry.recommended_cards(kind)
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
            let name = self
                .apps
                .enabled()
                .into_iter()
                .find(|a| a.id == app)
                .map_or_else(|| app.to_string(), |a| a.name);
            return Err(format!(
                "{name} already waits for an answer to an install of this model"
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
            .map(|_| ())
            .map_err(|failed| failed.message())
    }

    /// Every usable chat card, in catalogue order.
    pub fn chat_cards(&self) -> Vec<ModelCard> {
        self.registry.chat_cards()
    }

    pub fn app_languages(&self, app: &str) -> Vec<String> {
        self.registry.app_languages(app)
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

    /// The card of a kind the index runs on this device, with its
    /// endpoint: the card set for the kind, else the one a Server
    /// recommends, on a Hearthscale Server only, so the text of the index
    /// goes to no other provider; none while no such card is ready. An
    /// error says that the card's provider does not answer.
    fn index_card(&self, kind: &str) -> Result<Option<(ModelCard, openai::Endpoint)>, String> {
        let Ok(card) = self.registry.card_for(None, kind) else {
            return Ok(None);
        };
        let endpoint = self
            .registry
            .endpoint_of(&card.provider)
            .ok_or_else(|| format!("no provider \"{}\" answers on this device", card.provider))?;
        Ok(endpoint.hearthd.then_some((card, endpoint)))
    }

    /// The identity of this device's embedding now; none while no
    /// embedding card is ready.
    pub fn embedding(&self) -> Option<String> {
        self.index_card(EMBEDDING)
            .ok()
            .flatten()
            .map(|(card, _)| embedding::identity(&card))
    }

    /// The vector of each passage, written as this device's embedding card
    /// writes a document and asked at the priority; none while no
    /// embedding card is ready.
    pub async fn embed_passages(
        &self,
        passages: &[Passage<'_>],
        priority: Priority,
        cancel: &CancellationToken,
    ) -> Result<Option<Vectors>, String> {
        let Some((card, endpoint)) = self.index_card(EMBEDDING)? else {
            return Ok(None);
        };
        let texts: Vec<String> = passages
            .iter()
            .map(|passage| embedding::document(card.embedding.as_ref(), passage))
            .collect();
        embedding::vectors(&card, &endpoint, &texts, priority, cancel)
            .await
            .map(Some)
    }

    /// The vector of a search's words, written as this device's embedding
    /// card writes a query; none while no embedding card is ready.
    pub async fn embed_query(
        &self,
        query: &str,
        cancel: &CancellationToken,
    ) -> Result<Option<Vectors>, String> {
        let Some((card, endpoint)) = self.index_card(EMBEDDING)? else {
            return Ok(None);
        };
        let text = embedding::query(card.embedding.as_ref(), query);
        embedding::vectors(&card, &endpoint, &[text], Priority::Interactive, cancel)
            .await
            .map(Some)
    }

    /// The documents in the order this device's rerank card gives them
    /// for the query, each index with its score; none while no rerank card
    /// is ready on a Server whose computer runs models on a graphics
    /// device.
    pub async fn rerank(
        &self,
        query: &str,
        documents: &[String],
        cancel: &CancellationToken,
    ) -> Result<Option<Vec<(usize, f64)>>, String> {
        let Some((card, endpoint)) = self.index_card(RERANK)? else {
            return Ok(None);
        };
        if !self.registry.on_graphics(&card.id) {
            return Ok(None);
        }
        let model = registry::model_of(&card);
        jobs::ranked(
            &endpoint,
            model,
            query,
            documents,
            Priority::Interactive,
            cancel,
        )
        .await
        .map(Some)
    }

    /// Asks a Hearthscale Server to install the embedding card it
    /// recommends, and the rerank card it recommends where its computer
    /// runs models on a graphics device, each where no card of the kind is
    /// set, ready or on its way; answers the cards asked for.
    pub async fn install_index_models(&self) -> Result<Vec<String>, String> {
        let mut asked = Vec::new();
        asked.extend(self.registry.install_recommended(EMBEDDING, false).await?);
        asked.extend(self.registry.install_recommended(RERANK, true).await?);
        Ok(asked)
    }

    /// The vision model that reads pages on this device, and whether its
    /// computer runs it on a graphics device, where a page with no text is
    /// read as soon as it is found rather than when it is asked for; none
    /// while no vision model answers.
    pub fn page_reader(&self) -> Option<PageReader> {
        let (card, _) = self.registry.describer()?;
        Some(PageReader {
            graphics: self.registry.on_graphics(&card),
            card,
        })
    }

    /// The text a page's picture shows, as the vision model that reads
    /// pages on this device copies it out at the priority; none while no
    /// vision model answers.
    pub async fn read_page(
        &self,
        image: &[u8],
        media_type: &str,
        priority: Priority,
        cancel: &CancellationToken,
    ) -> Result<Option<String>, String> {
        let Some(reader) = self.page_reader() else {
            return Ok(None);
        };
        let look = Look {
            system: PAGE_READER,
            ask: "Copy out the text of this page.",
            max_tokens: PAGE_TOKENS,
            priority,
        };
        self.registry
            .look(&reader.card, image, media_type, look, cancel)
            .await
            .map(|(text, _)| Some(text))
    }

    pub fn job(&self, id: &str) -> Option<Job> {
        self.jobs.get(id)
    }

    pub fn cancel_job(&self, id: &str) -> Option<Job> {
        self.jobs.cancel(id)
    }
}
