//! The model registry, the link to a Server over iroh, jobs and the
//! OpenAI v1 client, and the routes under `/models` that serve them.

mod adapters;
mod dial;
mod hearthd;
pub mod http;
mod jobs;
mod openai;
mod port;
mod registry;
mod routes;

use std::path::PathBuf;
use std::sync::Arc;

use authority::secrets::KeychainStore;
use contract::app::{AgentDefinition, ModelKind};
use contract::models::{CompletionDelta, EffectiveModel, Job, JobKind, ModelCard};
use ports::{CancellationToken, Log};
use serde_json::Value;
use store::assets::AssetStore;
use store::sessions::SessionStore;
use tokio::sync::mpsc;

pub use hearthd::{LOOPBACK_PORT, read_inference_token};
pub use openai::SseFrames;
pub use registry::Emit;
pub use routes::{completion_of, routes};

use crate::jobs::Jobs;
use crate::registry::{Registry, RegistryOptions};

/// What the registry reads of the apps: which are enabled and the agent
/// a session of an app runs.
pub trait AppCatalogue: Send + Sync {
    /// Every enabled app, in id order, with the agent it declares.
    fn enabled(&self) -> Vec<(String, Option<AgentDefinition>)>;
    /// The agent of an app by its key (`agent` for the default one), or
    /// the refusal in words.
    fn agent_of(&self, app: &str, agent: &str) -> Result<AgentDefinition, String>;
}

pub struct ModelsOptions {
    pub data_root: PathBuf,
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
}

impl Models {
    /// Starts the registry: the file, this device's Server, every record
    /// the person wrote and the runtimes found on this computer, each
    /// probed once. A providers file that does not read fails the start.
    pub async fn start(options: ModelsOptions) -> Result<Arc<Models>, String> {
        // The inference Server's data root is the platform's sibling under
        // the one Hearthscale folder.
        let inference_root = options
            .data_root
            .parent()
            .unwrap_or(&options.data_root)
            .join("inference");
        let registry = Registry::start(RegistryOptions {
            data_root: options.data_root,
            inference_root,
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
        ));
        Ok(Arc::new(Models {
            registry,
            jobs,
            assets: options.assets,
            store: options.store,
            apps: options.apps,
            log: options.log,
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
    ) -> Result<(), String> {
        let model = card.id.get(card.provider.len() + 1..).unwrap_or("");
        self.registry
            .complete(&card.provider, model, request, cancel, out, None)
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
    /// a session when it runs inside one; the reason in words when no card
    /// serves the kind.
    pub fn submit_job(
        &self,
        kind: JobKind,
        input: Value,
        app: &str,
        session: Option<&str>,
    ) -> Result<Job, String> {
        let card = self.registry.card_for(Some(app), kind.model_kind())?;
        Ok(self.jobs.submit(kind, input, card, app, session, None))
    }

    pub fn job(&self, id: &str) -> Option<Job> {
        self.jobs.get(id)
    }

    pub fn cancel_job(&self, id: &str) -> Option<Job> {
        self.jobs.cancel(id)
    }
}
