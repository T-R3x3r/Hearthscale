//! The model registry, the link to a Server over iroh, jobs and the
//! OpenAI v1 client, and the routes under `/models` that serve them.

mod adapters;
mod dial;
mod hearthd;
mod http;
mod jobs;
mod openai;
mod port;
mod registry;
mod routes;

use std::path::PathBuf;
use std::sync::Arc;

use authority::secrets::KeychainStore;
use contract::app::AgentDefinition;
use contract::models::ModelCard;
use ports::Log;
use store::assets::AssetStore;
use store::sessions::SessionStore;

pub use registry::Emit;
pub use routes::routes;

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
            options.assets,
            options.store.clone(),
            options.emit,
        ));
        Ok(Arc::new(Models {
            registry,
            jobs,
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

    /// Whether the catalogue lists a card, in any state.
    pub fn lists(&self, id: &str) -> bool {
        self.registry.lists(id)
    }

    /// The card the utility role runs on for no app at all, or the reason
    /// in words there is none.
    pub fn utility_card(&self) -> Result<ModelCard, String> {
        self.registry.utility_card()
    }
}
