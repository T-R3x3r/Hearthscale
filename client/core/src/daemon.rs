//! The state machine that makes this Mac a device.
//!
//! Everything else in the crate is a component; this is the thing that runs.
//! Startup is a straight line — credentials, hardware, model, engine, socket —
//! and after that it is an event loop over [`LinkEvent`].
//!
//! The one non-obvious rule is the terminal state. A revoked device
//! ([`Outcome::Revoked`]) wipes its token, stops the engine and **returns**.
//! It does not retry, because the broker will never accept that token again;
//! parking with a re-pair affordance is decision 3 in
//! `docs/mvp/04-macos-client.md`.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use tokio::sync::{mpsc, oneshot};
use tokio::time::{interval, MissedTickBehavior};
use uuid::Uuid;

use crate::agent::{self, AgentEvent};
use crate::backoff::{Backoff, BackoffConfig};
use crate::catalog::{Catalog, CatalogError, CatalogLoader, CatalogModel};
use crate::config::{Config, ConfigError};
use crate::download::{DownloadError, DownloadProgress, Downloader};
use crate::engine::{self, EngineConfig, EngineError, LlamaClient, LlamaServer};
use crate::hardware::{HardwareError, HardwareProbe};
use crate::link::{self, LinkConfig, LinkEvent, LinkHandle};
use crate::pairing::{PairingClient, PairingError, PairingEvent};
use crate::protocol::{
    AgentFolder, Body, ChatAnswer, FinishReason, InferenceChunk, InferenceDone, InferenceError,
    InferenceRequest, Message, WireErrorCode,
};
use crate::singleton::{InstanceLock, LockError};
use crate::storage::{DeviceCredentials, StorageError, TokenStore};

#[derive(Debug, thiserror::Error)]
pub enum DaemonError {
    #[error("this Mac is not paired yet — run `hearthd pair` first")]
    NotPaired,
    #[error(transparent)]
    Config(#[from] ConfigError),
    #[error(transparent)]
    Hardware(#[from] HardwareError),
    #[error(transparent)]
    Catalog(#[from] CatalogError),
    #[error(transparent)]
    Download(#[from] DownloadError),
    #[error(transparent)]
    Engine(#[from] EngineError),
    #[error(transparent)]
    Storage(#[from] StorageError),
    #[error(transparent)]
    Pairing(#[from] PairingError),
    #[error(transparent)]
    Lock(#[from] LockError),
}

/// Coarse status, the shape a tray icon needs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DaemonState {
    /// No credentials on this Mac.
    Unpaired,
    /// Downloading weights or loading the model.
    Preparing,
    /// Engine up, socket not established.
    Connecting,
    /// Serving. `active` is what the heartbeat reports.
    Online { active: u32 },
    /// Terminal: the broker revoked this device.
    SignedOut,
    /// Terminal: another copy of Hearth took this device over.
    Replaced,
}

/// Everything worth showing a user or writing to a log.
#[derive(Debug, Clone)]
pub enum DaemonEvent {
    State(DaemonState),
    /// Pairing progress, when running [`Daemon::pair`].
    Pairing(PairingEvent),
    Download {
        model: String,
        progress: DownloadProgress,
    },
    ModelReady {
        model: String,
    },
    EngineStarted {
        port: u16,
    },
    Connected,
    Disconnected {
        reason: String,
    },
    Reconnecting {
        attempt: u32,
        retry_in: std::time::Duration,
    },
    RequestStarted {
        request_id: Uuid,
    },
    RequestFinished {
        request_id: Uuid,
        finish_reason: FinishReason,
    },
    RequestFailed {
        request_id: Uuid,
        code: WireErrorCode,
        message: String,
    },
    /// `llama-server` exited on its own. The socket is dropped while it is
    /// down, so the device goes offline rather than failing every request.
    EngineCrashed {
        retry_in: std::time::Duration,
    },
    /// The engine could not be started at all.
    EngineFailed {
        error: String,
        retry_in: std::time::Duration,
    },
}

/// Why [`Daemon::run`] returned.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Outcome {
    /// Asked to stop.
    ShutDown,
    /// The broker closed with 4401. Credentials have been wiped.
    Revoked,
    /// The broker closed with 4000: another client took this device over.
    /// Credentials are left alone — they are still valid, just in use.
    Replaced,
}

/// Why one engine-lifetime pass ended.
enum Session {
    Stop(Outcome),
    EngineExited,
}

/// How often to check that the sidecar is still alive.
const ENGINE_CHECK_INTERVAL: std::time::Duration = std::time::Duration::from_secs(5);

pub struct Daemon {
    config: Config,
    store: Arc<dyn TokenStore>,
    probe: Arc<dyn HardwareProbe>,
    catalog: Catalog,
}

impl Daemon {
    /// Loads the catalog from the API, falling back to the cached copy.
    ///
    /// Async because there is no catalog without I/O — it is fetched now
    /// rather than lazily so that a failure is reported once, at startup, with
    /// a message about the API, instead of surfacing later as a mysteriously
    /// absent model recommendation part-way through onboarding.
    pub async fn new(
        config: Config,
        store: Arc<dyn TokenStore>,
        probe: Arc<dyn HardwareProbe>,
    ) -> Result<Self, DaemonError> {
        let catalog =
            CatalogLoader::new(config.catalog_url(), config.catalog_cache_path()).load().await?;
        Ok(Self::with_catalog(config, store, probe, catalog))
    }

    /// For tests, and for any caller that already has a catalog. Keeps the
    /// suite hermetic — nothing in it should reach the network to find out
    /// which model a 32 GB Mac gets.
    pub fn with_catalog(
        config: Config,
        store: Arc<dyn TokenStore>,
        probe: Arc<dyn HardwareProbe>,
        catalog: Catalog,
    ) -> Self {
        Self { config, store, probe, catalog }
    }

    pub fn config(&self) -> &Config {
        &self.config
    }

    pub fn catalog(&self) -> &Catalog {
        &self.catalog
    }

    /// Which model this machine should run — sized by inference memory
    /// (dedicated VRAM on a Windows GPU box), not sticker RAM.
    pub fn recommended_model(&self) -> Result<&CatalogModel, DaemonError> {
        Ok(self.catalog.recommend(self.probe.inference_memory_bytes()?)?)
    }

    /// Run the device-code exchange and store what comes back.
    pub async fn pair(
        &self,
        on_event: &mut (dyn FnMut(DaemonEvent) + Send),
    ) -> Result<DeviceCredentials, DaemonError> {
        let client = PairingClient::new(self.config.broker_url.clone(), self.config.pairing_url());

        let credentials = client.pair(&mut |event| on_event(DaemonEvent::Pairing(event))).await?;

        self.store.save(&credentials)?;
        Ok(credentials)
    }

    /// Bring the device online and serve until told to stop or revoked.
    pub async fn run(
        &self,
        events: mpsc::Sender<DaemonEvent>,
        mut shutdown: oneshot::Receiver<()>,
    ) -> Result<Outcome, DaemonError> {
        let credentials = self.store.load()?.ok_or(DaemonError::NotPaired)?;
        let hardware = self.probe.probe()?;

        // Before anything else: refuse to be the second daemon for this device.
        // Two of them trade the socket back and forth indefinitely
        // (`SHORTCUTS.md` §8.2). Held for the lifetime of `run`, and released
        // by the kernel however this process ends.
        let _instance = InstanceLock::acquire(&InstanceLock::path_for(
            &Config::lock_base_dir()?,
            credentials.device_id,
        ))?;

        // Reap a sidecar orphaned by a previous run that died without
        // unwinding (`SHORTCUTS.md` §8.19). Safe to do now — the lock above
        // guarantees no live daemon owns it.
        if let Some(pid) = engine::sweep_stale_sidecar(&self.config.sidecar_record_path()).await {
            tracing::warn!(pid, "reaped an llama-server orphaned by a previous run");
        }

        emit(&events, DaemonEvent::State(DaemonState::Preparing)).await;

        // MCP sessions outlive engine restarts: an `npx` server takes seconds
        // to cold-start, which must not be paid per engine lifetime.
        let mcp = crate::agent::mcp::McpHub::start(
            crate::agent::mcp::McpConfig::load_or_seed(&self.config.agent_mcp_path()),
            crate::agent::tools::Registry::new().names().iter().map(|s| s.to_string()).collect(),
        );

        // The largest model that fits the machine's *inference* memory —
        // dedicated VRAM on a Windows GPU box, a share of unified memory on a
        // Mac. This is the product, not a placeholder: there is deliberately
        // no model picker and there will not be one, because choosing a
        // quantization is not a decision a user can make well. Tuning happens
        // in the catalog the API serves, which reaches every device without a
        // client release. `HEARTH_MODEL` pins an entry for development.
        let model = match &self.config.model_override {
            Some(id) => self.catalog.require(id)?.clone(),
            None => self.catalog.recommend(self.probe.inference_memory_bytes()?)?.clone(),
        };
        let weights = {
            let events = events.clone();
            let id = model.id.clone();
            // The callback is sync, so progress is queued rather than awaited:
            // a UI that stops reading must not be able to stall a download.
            let mut on_progress = |progress: DownloadProgress| {
                let _ = events.try_send(DaemonEvent::Download { model: id.clone(), progress });
            };
            Downloader::new().fetch(&model, &self.config.models_dir(), &mut on_progress).await?
        };
        emit(&events, DaemonEvent::ModelReady { model: model.id.clone() }).await;

        // Ordered engine candidates, best first. One entry on macOS; on
        // Windows CUDA → Vulkan → CPU as the hardware allows. A candidate
        // that fails before its first health check is demoted permanently
        // this run; a candidate that crashes *after* being healthy is
        // restarted through the backoff below — a mid-flight crash is not
        // evidence the backend is wrong.
        let candidates = crate::engine::backend::candidates(&self.config);
        let mut candidate_index = 0;

        let sidecar_record = self.config.sidecar_record_path();
        let link_url = self.config.device_socket_url()?;
        let device_name = self.probe.suggested_device_name();
        let inflight = Inflight::default();
        let mut engine_backoff = Backoff::new(BackoffConfig::default());

        // Outer loop: one pass per engine lifetime. The engine dying takes the
        // socket down with it, deliberately — see `EngineExited` below.
        let outcome = 'supervise: loop {
            let selected = &candidates[candidate_index];
            let mut engine_config = EngineConfig::new(selected.binary.clone(), weights.clone());
            engine_config.context_length = model.context_length;
            engine_config.gpu_layers = selected.gpu_layers;
            tracing::info!(
                backend = %selected.backend,
                gpu_layers = %selected.gpu_layers_label(),
                binary = %selected.binary.display(),
                "starting engine"
            );

            let mut engine = match LlamaServer::start(&engine_config).await {
                Ok(engine) => engine,
                Err(error) if candidate_index + 1 < candidates.len() => {
                    // This backend never got healthy — a broken driver, a
                    // missing DLL. Demote to the next candidate immediately:
                    // it must cost a slow start, never a dead app.
                    let next = &candidates[candidate_index + 1];
                    tracing::warn!(
                        failed = %selected.backend,
                        next = %next.backend,
                        %error,
                        "engine backend failed to start; demoting"
                    );
                    emit(
                        &events,
                        DaemonEvent::EngineFailed {
                            error: format!(
                                "{} engine failed to start ({error}); trying {}",
                                selected.backend, next.backend
                            ),
                            retry_in: std::time::Duration::ZERO,
                        },
                    )
                    .await;
                    candidate_index += 1;
                    continue 'supervise;
                }
                Err(error) => {
                    // Retry rather than exit: the usual causes (memory pressure,
                    // a GPU wedged by something else) clear on their own, and a
                    // home server that gives up needs a human at the machine.
                    let retry_in = engine_backoff.next_delay();
                    emit(&events, DaemonEvent::EngineFailed { error: error.to_string(), retry_in })
                        .await;
                    tokio::select! {
                        _ = &mut shutdown => break 'supervise Outcome::ShutDown,
                        _ = tokio::time::sleep(retry_in) => continue 'supervise,
                    }
                }
            };
            engine_backoff.reset();

            if let Some(pid) = engine.pid() {
                let _ = engine::record_sidecar(&sidecar_record, pid).await;
            }
            emit(&events, DaemonEvent::EngineStarted { port: engine.port() }).await;

            // Ask the running engine — not the catalog — whether this model
            // can drive the agent loop; the composer disables the toggle from
            // this answer.
            let tool_support = engine.client().tool_support().await;
            let mut link_config = LinkConfig::new(
                link_url.clone(),
                credentials.clone(),
                hardware.clone(),
                vec![model.to_installed(tool_support)],
            );
            // A display snapshot for the web app's settings list; it goes
            // stale between connects, and that is fine — the device stays
            // authoritative.
            link_config.agent_folders =
                crate::agent::policy::Policy::load(&self.config.agent_policy_path())
                    .folders()
                    .iter()
                    .map(|folder| AgentFolder {
                        path: folder.path.display().to_string(),
                        write: folder.write,
                    })
                    .collect();
            link_config.device_name = device_name.clone();
            link_config.mcp_servers = mcp
                .statuses(Some(model.context_length))
                .iter()
                .map(|status| status.to_wire())
                .collect();
            let skills = crate::agent::skills::SkillSet::discover(&self.config.agent_skills_dir());
            link_config.agent_skills = skills
                .skills()
                .iter()
                .map(|skill| crate::protocol::AgentSkill {
                    name: skill.name.clone(),
                    description: skill.description.clone(),
                    loaded: true,
                    error: None,
                })
                // A directory that failed to load is reported too: the row
                // exists mainly to explain a skill that is not working.
                .chain(skills.skipped().iter().map(|skipped| crate::protocol::AgentSkill {
                    name: skipped.dir.clone(),
                    description: String::new(),
                    loaded: false,
                    error: Some(skipped.reason.clone()),
                }))
                .collect();
            // The count, never the notes — those stay on the machine that
            // owns them, where `hearthd agent memory` shows them.
            link_config.agent_memory_notes =
                crate::agent::memory::Memory::load(&self.config.agent_memory_path()).note_count();

            let (link_events_tx, mut link_events_rx) = mpsc::channel(64);
            let (handle, link_task) = link::spawn(link_config, link_events_tx);
            emit(&events, DaemonEvent::State(DaemonState::Connecting)).await;

            // Cheap enough to run often; the point is to notice a crash in
            // seconds rather than when the next request fails.
            let mut engine_check = interval(ENGINE_CHECK_INTERVAL);
            engine_check.set_missed_tick_behavior(MissedTickBehavior::Delay);
            engine_check.tick().await;

            let session = loop {
                tokio::select! {
                    _ = &mut shutdown => break Session::Stop(Outcome::ShutDown),

                    _ = engine_check.tick() => {
                        if !engine.is_running() {
                            break Session::EngineExited;
                        }
                    }

                    event = link_events_rx.recv() => {
                        let Some(event) = event else { break Session::Stop(Outcome::ShutDown) };

                        match event {
                            LinkEvent::Connected => {
                                emit(&events, DaemonEvent::Connected).await;
                                emit(
                                    &events,
                                    DaemonEvent::State(DaemonState::Online {
                                        active: inflight.count(),
                                    }),
                                )
                                .await;
                            }
                            LinkEvent::Disconnected { reason, .. } => {
                                // Every in-flight request dies with the socket: the
                                // broker fails them as DEVICE_OFFLINE the moment it
                                // notices, so continuing to generate would burn GPU
                                // on output nobody will ever receive
                                // (SHORTCUTS.md §4.2).
                                inflight.cancel_all();
                                handle.set_active_requests(0);
                                emit(&events, DaemonEvent::Disconnected { reason }).await;
                                emit(&events, DaemonEvent::State(DaemonState::Connecting)).await;
                            }
                            LinkEvent::Retrying { attempt, retry_in } => {
                                emit(&events, DaemonEvent::Reconnecting { attempt, retry_in })
                                    .await;
                            }
                            LinkEvent::Cancel(request_id) => inflight.cancel(request_id),
                            LinkEvent::Answer(answer) => inflight.answer(answer),
                            LinkEvent::Request(request) => {
                                self.dispatch(
                                    *request,
                                    engine.client().clone(),
                                    &model,
                                    &mcp,
                                    &handle,
                                    &inflight,
                                    &events,
                                )
                                .await;
                            }
                            LinkEvent::Revoked => break Session::Stop(Outcome::Revoked),
                            LinkEvent::Replaced => break Session::Stop(Outcome::Replaced),
                        }
                    }
                }
            };

            // Drop the socket before anything else. While the engine is down
            // this device cannot serve, and staying connected would have the
            // broker keep routing chats to a Mac that fails every one of them —
            // the exact defect this supervision exists to fix. Going offline is
            // honest, and the web app already renders it.
            inflight.cancel_all();
            link_task.abort();
            engine.stop().await;
            engine::clear_sidecar_record(&sidecar_record).await;

            match session {
                Session::Stop(outcome) => break 'supervise outcome,
                Session::EngineExited => {
                    let retry_in = engine_backoff.next_delay();
                    tracing::warn!(?retry_in, "engine exited; going offline and restarting");
                    emit(&events, DaemonEvent::EngineCrashed { retry_in }).await;
                    emit(&events, DaemonEvent::State(DaemonState::Preparing)).await;
                    tokio::select! {
                        _ = &mut shutdown => break 'supervise Outcome::ShutDown,
                        _ = tokio::time::sleep(retry_in) => {}
                    }
                }
            }
        };

        engine::clear_sidecar_record(&sidecar_record).await;

        if matches!(outcome, Outcome::Revoked) {
            self.sign_out(&events).await?;
        }
        if matches!(outcome, Outcome::Replaced) {
            emit(&events, DaemonEvent::State(DaemonState::Replaced)).await;
        }

        // Dropping the sessions cancels them; `npx` children must not
        // outlive us.
        mcp.shutdown();

        Ok(outcome)
    }

    /// Second half of decision 3: forget the token.
    ///
    /// The link stopping is only half of "revocation is terminal". A token that
    /// survives on disk means the *next* launch dials the broker, is refused,
    /// and parks again — an app that looks broken on every start with no way
    /// back except deleting a Keychain entry by hand.
    ///
    /// Its own method so this is reachable from a test: the `run` loop around
    /// it needs a downloaded model, a live engine and a socket.
    async fn sign_out(&self, events: &mpsc::Sender<DaemonEvent>) -> Result<(), DaemonError> {
        self.store.clear()?;
        emit(events, DaemonEvent::State(DaemonState::SignedOut)).await;
        Ok(())
    }

    /// Start one generation, or refuse it.
    #[allow(clippy::too_many_arguments)] // one call site; the engine pass's whole state flows through
    async fn dispatch(
        &self,
        request: InferenceRequest,
        client: LlamaClient,
        model: &CatalogModel,
        mcp: &std::sync::Arc<crate::agent::mcp::McpHub>,
        handle: &LinkHandle,
        inflight: &Inflight,
        events: &mpsc::Sender<DaemonEvent>,
    ) {
        let request_id = request.request_id;

        // One model is loaded at a time. Answering for a model we do not have
        // would produce plausible text from the wrong weights, so this is a
        // hard error — the same one `fake-device` returns, and the path the
        // web app already renders.
        if request.model != model.id {
            let message = format!("model {} is not loaded on this device", request.model);
            handle
                .send(Message::new(Body::InferenceError(InferenceError {
                    request_id,
                    code: WireErrorCode::ModelNotLoaded,
                    message: message.clone(),
                })))
                .await;
            emit(
                events,
                DaemonEvent::RequestFailed {
                    request_id,
                    code: WireErrorCode::ModelNotLoaded,
                    message,
                },
            )
            .await;
            return;
        }

        let (cancel_rx, answers_rx) = inflight.register(request_id);
        handle.set_active_requests(inflight.count());
        emit(events, DaemonEvent::RequestStarted { request_id }).await;
        emit(events, DaemonEvent::State(DaemonState::Online { active: inflight.count() })).await;

        // The mode travels on the request; the policy lives on this machine.
        // The MCP snapshot is taken here, while the loaded model's window is
        // known — the turn holds it, satisfying §9.3 by construction.
        let agent_turn = request.agent.map(|options| agent::TurnConfig {
            mode: options.mode,
            policy_path: self.config.agent_policy_path(),
            memory_path: self.config.agent_memory_path(),
            skills_dir: self.config.agent_skills_dir(),
            context_length: Some(model.context_length),
            mcp_tools: mcp.snapshot(Some(model.context_length)),
            compact: options.compact,
        });

        let handle = handle.clone();
        let events = events.clone();
        let inflight = inflight.clone();

        tokio::spawn(async move {
            serve(client, request, agent_turn, cancel_rx, answers_rx, &handle, &events).await;
            inflight.finish(request_id);
            handle.set_active_requests(inflight.count());
            emit(&events, DaemonEvent::State(DaemonState::Online { active: inflight.count() }))
                .await;
        });
    }
}

/// Stream one request through the engine and back up the socket — plain chat,
/// or the agent loop when the request carries a mode.
///
/// Deltas and parts travel through an unbounded channel to a forwarder task
/// rather than being sent inline. Two reasons: the SSE callback is synchronous
/// and cannot await, and the forwarder guarantees everything is on the wire
/// *before* the terminal message — conformance rule 3 makes anything after
/// `inference.done` invisible, so an out-of-order chunk is a silently
/// truncated answer. Ordering between text and tool parts is this same
/// guarantee: one channel, sent in arrival order.
async fn serve(
    client: LlamaClient,
    request: InferenceRequest,
    agent_turn: Option<agent::TurnConfig>,
    mut cancel: oneshot::Receiver<()>,
    mut answers: mpsc::UnboundedReceiver<ChatAnswer>,
    handle: &LinkHandle,
    events: &mpsc::Sender<DaemonEvent>,
) {
    let request_id = request.request_id;
    let (event_tx, mut event_rx) = mpsc::unbounded_channel::<AgentEvent>();

    let forwarder = {
        let handle = handle.clone();
        tokio::spawn(async move {
            while let Some(event) = event_rx.recv().await {
                let body = match event {
                    AgentEvent::Delta(delta) => {
                        Body::InferenceChunk(InferenceChunk { request_id, delta })
                    }
                    AgentEvent::Part(part) => Body::InferencePart(part),
                    AgentEvent::Compacted(compacted) => Body::InferenceCompacted(compacted),
                    AgentEvent::Ask(ask) => Body::InferenceAsk(ask),
                };
                if !handle.send(Message::new(body)).await {
                    return;
                }
            }
        })
    };

    let outcome = match agent_turn {
        Some(config) => {
            agent::run_agent(&client, &request, config, &mut cancel, &mut answers, &mut |event| {
                let _ = event_tx.send(event);
            })
            .await
        }
        None => {
            client
                .stream_chat(&request, &mut cancel, &mut |delta| {
                    let _ = event_tx.send(AgentEvent::Delta(delta));
                })
                .await
        }
    };

    // Closes the channel, which ends the forwarder once it has drained.
    drop(event_tx);
    let _ = forwarder.await;

    match outcome {
        Ok(completion) => {
            handle
                .send(Message::new(Body::InferenceDone(InferenceDone {
                    request_id,
                    finish_reason: completion.finish_reason,
                    usage: completion.usage,
                })))
                .await;
            emit(
                events,
                DaemonEvent::RequestFinished {
                    request_id,
                    finish_reason: completion.finish_reason,
                },
            )
            .await;
        }
        Err(error) => {
            let message = error.to_string();
            handle
                .send(Message::new(Body::InferenceError(InferenceError {
                    request_id,
                    code: WireErrorCode::Internal,
                    message: message.clone(),
                })))
                .await;
            emit(
                events,
                DaemonEvent::RequestFailed { request_id, code: WireErrorCode::Internal, message },
            )
            .await;
        }
    }
}

/// One running generation's handles: the switch that stops it, and the way
/// the user's ask answers reach it.
#[derive(Debug)]
struct Slot {
    cancel: oneshot::Sender<()>,
    answers: mpsc::UnboundedSender<ChatAnswer>,
}

/// Generations currently running.
#[derive(Debug, Clone, Default)]
struct Inflight {
    slots: Arc<Mutex<HashMap<Uuid, Slot>>>,
}

impl Inflight {
    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<Uuid, Slot>> {
        self.slots.lock().expect("inflight mutex is never held across a panic")
    }

    fn register(
        &self,
        request_id: Uuid,
    ) -> (oneshot::Receiver<()>, mpsc::UnboundedReceiver<ChatAnswer>) {
        let (cancel_tx, cancel_rx) = oneshot::channel();
        let (answers_tx, answers_rx) = mpsc::unbounded_channel();
        self.lock().insert(request_id, Slot { cancel: cancel_tx, answers: answers_tx });
        (cancel_rx, answers_rx)
    }

    fn finish(&self, request_id: Uuid) {
        self.lock().remove(&request_id);
    }

    /// An answer for an unknown or finished request is dropped, like a cancel.
    fn answer(&self, answer: ChatAnswer) {
        if let Some(slot) = self.lock().get(&answer.request_id) {
            let _ = slot.answers.send(answer);
        }
    }

    /// Cancelling an unknown or already-finished request is a no-op, per spec.
    fn cancel(&self, request_id: Uuid) {
        if let Some(slot) = self.lock().remove(&request_id) {
            let _ = slot.cancel.send(());
        }
    }

    fn cancel_all(&self) {
        for (_, slot) in self.lock().drain() {
            let _ = slot.cancel.send(());
        }
    }

    fn count(&self) -> u32 {
        self.lock().len() as u32
    }
}

/// Events are advisory. A caller that stops listening must not be able to
/// block the daemon, so a full or closed channel is dropped rather than
/// awaited.
async fn emit(events: &mpsc::Sender<DaemonEvent>, event: DaemonEvent) {
    let _ = events.try_send(event);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::hardware::FixedProbe;
    use crate::storage::MemoryStore;

    /// A catalog is passed in rather than fetched: the suite must not need a
    /// running API to check which model a 32 GB Mac is offered.
    fn daemon(store: Arc<dyn TokenStore>) -> Daemon {
        Daemon::with_catalog(
            Config {
                broker_url: "http://127.0.0.1:8080".into(),
                app_url: "http://127.0.0.1:8080".into(),
                data_dir: std::path::PathBuf::from("/tmp/hearth-test"),
                engine_binary: std::path::PathBuf::from("/tmp/llama-server"),
                engine_binary_explicit: false,
                engine_root: None,
                model_override: None,
            },
            store,
            Arc::new(FixedProbe::with_memory(32 * 1024 * 1024 * 1024)),
            test_catalog(),
        )
    }

    fn test_catalog() -> Catalog {
        Catalog {
            version: 1,
            models: vec![crate::catalog::CatalogModel {
                id: "qwen3-14b-q4_k_m".to_owned(),
                name: "Qwen3 14B".to_owned(),
                quant: "Q4_K_M".to_owned(),
                context_length: 32_768,
                size_bytes: 9_001_752_960,
                sha256: "a".repeat(64),
                url: "https://example.invalid/qwen3-14b.gguf".to_owned(),
                // Inference memory, like the real catalog: the 32 GiB test
                // machine probes as 24 GiB usable, which meets this floor.
                min_memory_bytes: 24 * 1024 * 1024 * 1024,
            }],
        }
    }

    /// Decision 3, the half the broker cannot enforce for us.
    #[tokio::test]
    async fn signing_out_forgets_the_token() {
        let store = Arc::new(MemoryStore::seeded(DeviceCredentials {
            device_id: Uuid::new_v4(),
            device_token: "tok_revoked".into(),
        }));
        let daemon = daemon(store.clone());

        let (tx, mut rx) = mpsc::channel(8);
        daemon.sign_out(&tx).await.expect("sign-out succeeds");

        assert!(
            store.load().unwrap().is_none(),
            "a token that outlives revocation makes every future launch fail identically"
        );
        assert!(
            matches!(rx.try_recv(), Ok(DaemonEvent::State(DaemonState::SignedOut))),
            "the shell needs the state change to offer re-pairing"
        );
    }

    #[tokio::test]
    async fn running_without_credentials_is_a_clear_error() {
        let daemon = daemon(Arc::new(MemoryStore::new()));
        let (tx, _rx) = mpsc::channel(8);
        let (_shutdown_tx, shutdown_rx) = oneshot::channel();

        // Must fail on the missing token, not by trying to download 5 GB first.
        let error = daemon.run(tx, shutdown_rx).await.expect_err("unpaired cannot run");
        assert!(matches!(error, DaemonError::NotPaired), "got {error:?}");
    }

    #[test]
    fn recommends_a_model_for_the_detected_hardware() {
        let daemon = daemon(Arc::new(MemoryStore::new()));
        assert_eq!(daemon.recommended_model().unwrap().id, "qwen3-14b-q4_k_m");
    }

    #[test]
    fn cancelling_an_unknown_request_is_a_no_op() {
        // The broker forwards `inference.cancel` without checking whether the
        // device still has the request; per spec that must be silent.
        let inflight = Inflight::default();
        inflight.cancel(Uuid::new_v4());
        assert_eq!(inflight.count(), 0);
    }

    #[tokio::test]
    async fn cancelling_signals_exactly_the_named_request() {
        let inflight = Inflight::default();
        let first = Uuid::new_v4();
        let second = Uuid::new_v4();

        let (mut first_rx, _first_answers) = inflight.register(first);
        let (mut second_rx, _second_answers) = inflight.register(second);
        assert_eq!(inflight.count(), 2);

        inflight.cancel(first);

        assert!(first_rx.try_recv().is_ok(), "the cancelled request must be signalled");
        assert!(second_rx.try_recv().is_err(), "the other request must be untouched");
        assert_eq!(inflight.count(), 1, "a cancelled request no longer counts as active");
    }

    #[tokio::test]
    async fn a_dropped_socket_cancels_everything() {
        let inflight = Inflight::default();
        let mut receivers: Vec<_> = (0..3).map(|_| inflight.register(Uuid::new_v4())).collect();

        inflight.cancel_all();

        assert_eq!(inflight.count(), 0);
        for (cancel_rx, _answers_rx) in &mut receivers {
            assert!(cancel_rx.try_recv().is_ok(), "every request must be stopped");
        }
    }

    #[tokio::test]
    async fn answers_reach_exactly_the_named_request() {
        let inflight = Inflight::default();
        let request_id = Uuid::new_v4();
        let (_cancel_rx, mut answers_rx) = inflight.register(request_id);

        // An answer for a request that is not in flight is dropped, like a
        // late cancel — the broker cannot know the turn just ended.
        inflight.answer(ChatAnswer {
            request_id: Uuid::new_v4(),
            ask_id: Uuid::new_v4(),
            allow: true,
            text: None,
            remember: None,
        });
        assert!(answers_rx.try_recv().is_err());

        inflight.answer(ChatAnswer {
            request_id,
            ask_id: Uuid::new_v4(),
            allow: true,
            text: None,
            remember: None,
        });
        assert!(answers_rx.try_recv().is_ok(), "the live request must get its answer");
    }

    #[test]
    fn finishing_a_request_frees_its_slot() {
        let inflight = Inflight::default();
        let id = Uuid::new_v4();
        let _channels = inflight.register(id);
        inflight.finish(id);
        assert_eq!(inflight.count(), 0);
    }
}
