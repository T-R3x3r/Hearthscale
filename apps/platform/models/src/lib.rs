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

use std::path::PathBuf;
use std::sync::Arc;

use authority::secrets::KeychainStore;
use contract::app::{AgentDefinition, ModelKind};
use contract::models::{CompletionDelta, EffectiveModel, Job, JobKind, ModelCard, Priority};
use ports::{CancellationToken, Log};
use serde_json::Value;
use store::assets::AssetStore;
use store::sessions::SessionStore;
use tokio::sync::mpsc;

pub use hearthd::{INFERENCE_FOLDER, LOOPBACK_PORT, read_inference_token};
pub use listen::Tell;
pub use openai::SseFrames;
pub use registry::Emit;
pub use routes::{completion_of, pictures_of, routes};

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

/// What the registry reads of the apps: which are enabled and the agent
/// a session of an app runs.
pub trait AppCatalogue: Send + Sync {
    /// Every enabled app, in id order, with the agent it declares.
    fn enabled(&self) -> Vec<(String, Option<AgentDefinition>)>;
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
            emit: options.emit.clone(),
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

    /// The chat card an app's own completion runs on, or the reason in
    /// words there is none.
    pub fn chat_card_for(&self, app: &str) -> Result<ModelCard, String> {
        self.registry.card_for(Some(app), ModelKind::Chat)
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
        kind: ModelKind,
        app: &str,
        agent: Option<&AgentDefinition>,
    ) -> EffectiveModel {
        self.registry.effective_for(kind, app, agent)
    }

    /// Submits one job of an app on the card its kind runs on, charged to
    /// a session when it runs inside one, and shown on the row of the tool
    /// call that submitted it; the reason in words when no card serves the
    /// kind.
    pub fn submit_job(
        &self,
        kind: JobKind,
        input: Value,
        app: &str,
        session: Option<&str>,
        call: Option<&str>,
        priority: Priority,
    ) -> Result<Job, String> {
        let card = self.registry.card_for(Some(app), kind.model_kind())?;
        Ok(self
            .jobs
            .submit(kind, input, card, app, session, call, priority))
    }

    /// The card the index runs a kind on for an app, with its endpoint: a
    /// card on a Hearthscale Server only, so the text an app keeps in the
    /// index goes to no other provider; none while no card serves the kind
    /// or the app's card is not on a Hearthscale Server. An error says that
    /// the card's provider does not answer.
    fn index_card(
        &self,
        app: &str,
        kind: ModelKind,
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
        self.index_card(app, ModelKind::Embedding)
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
        let Some((card, endpoint)) = self.index_card(app, ModelKind::Embedding)? else {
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
        let Some((card, endpoint)) = self.index_card(app, ModelKind::Rerank)? else {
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
