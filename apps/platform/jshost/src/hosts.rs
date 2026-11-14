//! The backends of the apps: one isolate per running app, started on the
//! first call and activated with five seconds to answer, stopped after a
//! while idle unless the app is a service, restarted when a grant becomes
//! a new mount, and stopped with the daemon. An isolate that ends on its
//! own is a crash, and is logged; a service starts again after a crash
//! until the catalogue quarantines it. Every call in flight is bound to the
//! isolate that took it: one that ends mid-call leaves the call without
//! an answer, and the next isolate cannot answer it.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock, Weak};
use std::time::{Duration, Instant};

use contract::app::{AppState, Lifetime, Manifest, Uses};
use contract::authority::Right;
use contract::catalogue::{Mount, RunningHost};
use contract::principal::{CallContext, PrincipalRef};
use contract::session::{MountMode, Usage};
use fence::relay::Reach;
use ports::{CancellationToken, Log, LogLevel};
use serde_json::{Value, json};
use tokio::sync::mpsc;
use tokio::task::JoinHandle;
use toolkit::ids::from_hex;
use toolkit::locked;

use crate::channel::Deps;
use crate::deadline::Deadline;
use crate::exec::Program;
use crate::wire::{Kind, Open};
use crate::worker::{Isolate, Worker};

const ACTIVATE_MS: u64 = 5_000;
const TOOL_MS: u64 = 120_000;
const CANCEL_MS: u64 = 5_000;
/// How long a backend with no call stays up.
const IDLE_MS: u64 = 60_000;
/// The pause before a service that crashed starts again; it doubles for
/// each crash that follows within [`CRASH_SPELL`], up to [`CRASH_PAUSE_MAX`].
const CRASH_PAUSE: Duration = Duration::from_secs(1);
const CRASH_PAUSE_MAX: Duration = Duration::from_secs(300);
const CRASH_SPELL: Duration = Duration::from_secs(600);
/// The most events one app's backend holds while it starts.
const PENDING_EVENTS: usize = 256;
/// How long after a press of an app's hotkey its work runs before batch
/// work.
const PERSON_WAITS: Duration = Duration::from_secs(30);

/// The events that wait for one backend `deliver` starts, in order, and
/// how many came past the most it holds.
#[derive(Default)]
struct Pending {
    events: Vec<(String, Value)>,
    dropped: usize,
}

/// The flags a body's requests are held to.
#[derive(Debug, Clone, Copy)]
pub struct Flags {
    pub mutating: bool,
    pub outbound: bool,
    /// A person's act started the call's tree, with no agent on its way.
    pub pressed: bool,
}

/// A call running in a backend: a tool body.
pub struct RunningCall {
    pub call_id: String,
    pub context: CallContext,
    pub flags: Flags,
    pub signal: CancellationToken,
    /// Where the body's progress goes.
    pub progress: mpsc::UnboundedSender<String>,
    /// The body's time limit, which stands still while it waits on the
    /// person.
    pub deadline: Arc<Deadline>,
    /// The window running the call's surface command ended before it
    /// answered: the call settles unknown whatever the body says.
    pub lost: AtomicBool,
    /// The model tokens the body spent through `models.complete`.
    pub usage: Mutex<Option<Usage>>,
}

impl RunningCall {
    /// A call under its context's call id, with `ms` to run.
    fn new(
        context: CallContext,
        flags: Flags,
        signal: CancellationToken,
        progress: mpsc::UnboundedSender<String>,
        ms: u64,
    ) -> Arc<RunningCall> {
        Arc::new(RunningCall {
            call_id: context.call.clone().unwrap_or_default(),
            context,
            flags,
            signal,
            progress,
            deadline: Arc::new(Deadline::new(ms)),
            lost: AtomicBool::new(false),
            usage: Mutex::new(None),
        })
    }
}

/// One running backend.
pub struct Running {
    pub app: String,
    pub isolate: Isolate,
    /// When the backend started.
    pub since: String,
    pub manifest: Manifest,
    pub mounts: Vec<Mount>,
    /// The hosts it reaches and the certificates accepted for them, which
    /// a host the person adds widens in place.
    reach: Mutex<Reach>,
    calls: Mutex<HashMap<String, Arc<RunningCall>>>,
    /// The completions in flight, by the stream id the backend chose.
    pub(crate) streams: Mutex<HashMap<String, CancellationToken>>,
    /// The capability calls in flight, by the id the backend chose.
    capability_calls: Mutex<HashMap<String, CancellationToken>>,
    /// How many `roots.request`s made outside any call are being
    /// answered: like calls, they keep the backend up and hold back its
    /// restart.
    requests: AtomicUsize,
    /// The programs the backend started, by their ids.
    programs: Mutex<HashMap<String, Program>>,
    next_program: AtomicUsize,
    /// Cancelled when the backend ends, for what it asked outside any call.
    ended: CancellationToken,
    hosts: Weak<Hosts>,
    idle: Mutex<Option<JoinHandle<()>>>,
    stopping: AtomicBool,
    /// Grants moved past what the backend holds: it restarts with them, when
    /// the last call in flight ends where only mounts were added.
    behind: AtomicBool,
}

impl Running {
    /// The hosts the backend reaches now, and the certificates accepted
    /// for them.
    pub fn reach(&self) -> Reach {
        locked(&self.reach).clone()
    }

    /// The hosts and certificates the backend reaches from now on.
    pub(crate) fn set_reach(&self, reach: Reach) {
        *locked(&self.reach) = reach;
    }

    /// The executor instance a call to the backend binds to: the worker's
    /// pid and when the backend started, as `GET /apps/:id/environment`
    /// names its host.
    pub fn instance(&self) -> String {
        format!("{}:{}", self.isolate.pid(), self.since)
    }

    pub(crate) fn streams_of(
        &self,
    ) -> std::sync::MutexGuard<'_, HashMap<String, CancellationToken>> {
        locked(&self.streams)
    }

    pub(crate) fn capability_calls(
        &self,
    ) -> std::sync::MutexGuard<'_, HashMap<String, CancellationToken>> {
        locked(&self.capability_calls)
    }

    pub(crate) fn programs(&self) -> std::sync::MutexGuard<'_, HashMap<String, Program>> {
        locked(&self.programs)
    }

    /// The id of the next program the backend starts.
    pub(crate) fn next_program(&self) -> String {
        format!("r{}", self.next_program.fetch_add(1, Ordering::SeqCst) + 1)
    }

    /// A token cancelled when the backend ends.
    pub(crate) fn ended_token(&self) -> CancellationToken {
        self.ended.clone()
    }

    /// Whether a call or a request outside any call is answered now.
    fn busy(&self) -> bool {
        !locked(&self.calls).is_empty() || self.requests.load(Ordering::SeqCst) > 0
    }

    /// Holds the backend up while a request made outside any call is
    /// answered; the restart its new mount causes waits until the answer
    /// has gone to the backend.
    pub(crate) fn answering(self: &Arc<Self>) -> Answering {
        self.requests.fetch_add(1, Ordering::SeqCst);
        if let Some(idle) = locked(&self.idle).take() {
            idle.abort();
        }
        Answering(self.clone())
    }

    /// Ends what the backend started outside the calls it ran.
    fn end_requests(&self) {
        self.ended.cancel();
        for program in locked(&self.programs).values() {
            program.stop.cancel();
        }
        for stream in locked(&self.streams).values() {
            stream.cancel();
        }
        for call in locked(&self.capability_calls).values() {
            call.cancel();
        }
    }
}

/// A request outside any call being answered.
pub(crate) struct Answering(Arc<Running>);

impl Drop for Answering {
    fn drop(&mut self) {
        let running = self.0.clone();
        running.requests.fetch_sub(1, Ordering::SeqCst);
        if let Some(hosts) = running.hosts.upgrade() {
            tokio::spawn(async move {
                tokio::task::yield_now().await;
                hosts.settle(&running);
            });
        }
    }
}

impl Running {
    /// The running call a request names, when it names one of this
    /// backend's.
    pub fn call_of(&self, call: Option<&str>) -> Option<Arc<RunningCall>> {
        call.and_then(|id| locked(&self.calls).get(id).cloned())
    }
}

/// One call of a tool body in an app's backend.
pub struct BackendCall {
    pub app: String,
    pub tool: String,
    /// The declared time limit; absent, the platform's.
    pub timeout_ms: Option<u64>,
    pub flags: Flags,
    pub input: Value,
    pub context: CallContext,
    pub signal: CancellationToken,
    pub progress: mpsc::UnboundedSender<String>,
}

/// How a call to a backend failed.
pub enum Failure {
    /// The backend did not start, or refused the call, in these words.
    Refused(String),
    /// The backend ended before it answered.
    Lost,
    /// The window running its surface command ended before it answered.
    LostExecutor,
}

pub struct HostsOptions {
    pub worker: Arc<Worker>,
    pub app_data_dir: PathBuf,
    pub log: Arc<dyn Log>,
    pub deps: Deps,
}

pub struct Hosts {
    pub(crate) options: HostsOptions,
    running: Mutex<HashMap<String, Arc<Running>>>,
    /// One start at a time per app.
    starting: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
    /// The events that wait for a backend `deliver` starts, in order.
    pending: Mutex<HashMap<String, Pending>>,
    /// When each app's hotkey last fired: a person waits for what follows.
    pressed: Mutex<HashMap<String, Instant>>,
    /// Each crashed service's last pause before its start, and when it
    /// crashed.
    crashes: Mutex<HashMap<String, (Duration, std::time::Instant)>>,
    me: Weak<Hosts>,
}

/// The handle a granted folder or file is reached by.
fn granted_handle(path: &str) -> String {
    if toolkit::paths::is_one_file(Path::new(path)) {
        harness::file_handle(path)
    } else {
        harness::folder_handle(path)
    }
}

impl Hosts {
    pub fn new(options: HostsOptions) -> Arc<Hosts> {
        Arc::new_cyclic(|me| Hosts {
            options,
            running: Mutex::new(HashMap::new()),
            starting: Mutex::new(HashMap::new()),
            pending: Mutex::new(HashMap::new()),
            pressed: Mutex::new(HashMap::new()),
            crashes: Mutex::new(HashMap::new()),
            me: me.clone(),
        })
    }

    /// Every backend that runs now.
    pub(crate) fn all_running(&self) -> Vec<Arc<Running>> {
        locked(&self.running).values().cloned().collect()
    }

    pub(crate) fn this(&self) -> Arc<Hosts> {
        self.me
            .upgrade()
            .expect("the hosts outlive their own calls")
    }

    pub(crate) fn log(&self, app: &str, level: LogLevel, message: &str) {
        self.options
            .log
            .write(&format!("app:{app}"), level, message);
    }

    /// The mounts an app's backend gets now: its data folder and the
    /// folders and files the person granted it.
    pub fn mounts_of(&self, app: &str) -> Vec<Mount> {
        let mut mounts = vec![Mount {
            handle: "data".into(),
            path: self
                .options
                .app_data_dir
                .join(app)
                .to_string_lossy()
                .into_owned(),
            mode: MountMode::ReadWrite,
        }];
        let mut seen: indexmap::IndexMap<String, Mount> = indexmap::IndexMap::new();
        let principal = PrincipalRef::App { id: app.into() };
        for grant in self.options.deps.grants.for_principal(&principal, None) {
            let mode = match grant.right {
                Right::FsRead => MountMode::Read,
                Right::FsWrite => MountMode::ReadWrite,
                _ => continue,
            };
            let handle = granted_handle(&grant.subject);
            if let Some(held) = seen.get(&handle)
                && (held.mode == MountMode::ReadWrite || mode == MountMode::Read)
            {
                continue;
            }
            seen.insert(
                handle.clone(),
                Mount {
                    handle,
                    path: grant.subject,
                    mode,
                },
            );
        }
        mounts.extend(seen.into_values());
        mounts
    }

    /// The hosts an app reaches now and the certificates the person
    /// accepted for them.
    pub fn reach_of(&self, app: &str) -> Reach {
        let principal = PrincipalRef::App { id: app.into() };
        let pins = self
            .options
            .deps
            .grants
            .for_principal(&principal, None)
            .into_iter()
            .filter(|g| g.right == Right::NetHost)
            .filter_map(|g| {
                let pin = <[u8; 32]>::try_from(from_hex(&g.pin?)?).ok()?;
                let host = g
                    .subject
                    .rsplit_once(':')
                    .map_or(g.subject.as_str(), |(h, _)| h);
                Some((host.to_lowercase(), pin))
            })
            .collect();
        Reach {
            hosts: self.network_of(app),
            pins,
        }
    }

    /// The hosts an app reaches now: the ones its manifest names, the ones
    /// the person granted it, and the servers of the accounts attached to
    /// it.
    pub fn network_of(&self, app: &str) -> Vec<String> {
        let deps = &self.options.deps;
        let mut hosts: Vec<String> = deps
            .catalogue
            .manifest(app)
            .and_then(|m| m.environment)
            .and_then(|e| e.network)
            .unwrap_or_default()
            .into_iter()
            .map(|entry| entry.0)
            .collect();
        let principal = PrincipalRef::App { id: app.into() };
        hosts.extend(
            deps.grants
                .for_principal(&principal, None)
                .into_iter()
                .filter(|g| g.right == Right::NetHost)
                .map(|g| g.subject),
        );
        hosts.extend(deps.accounts.hosts_for(app));
        hosts
    }

    /// The app's running backend, started and activated on first need. A
    /// backend whose grants moved during its activation starts again.
    async fn ensure(&self, app: &str) -> Result<Arc<Running>, String> {
        let gate = locked(&self.starting)
            .entry(app.to_string())
            .or_default()
            .clone();
        let _one = gate.lock().await;
        if let Some(running) = locked(&self.running).get(app).cloned()
            && !running.stopping.load(Ordering::SeqCst)
        {
            return Ok(running);
        }
        loop {
            if let Some(running) = self.start(app).await? {
                return Ok(running);
            }
        }
    }

    /// Starts and activates the backend; none where its grants moved during
    /// its activation.
    async fn start(&self, app: &str) -> Result<Option<Arc<Running>>, String> {
        let catalogue = &self.options.deps.catalogue;
        if let Some(refused) = catalogue.runnable(app) {
            return Err(refused);
        }
        let (Some(manifest), Some(dir)) = (catalogue.manifest(app), catalogue.dir_of(app)) else {
            return Err(format!("no app \"{app}\""));
        };
        let data = self.options.app_data_dir.join(app);
        std::fs::create_dir_all(&data).map_err(|e| format!("{}: {e}", data.display()))?;
        let file = dir.join("backend.js");
        let source = std::fs::read_to_string(&file).map_err(|e| {
            format!(
                "{} did not start: {}",
                manifest.name,
                toolkit::files::node_words(&e, "open", &file)
            )
        })?;
        let held: Arc<OnceLock<Weak<Running>>> = Arc::new(OnceLock::new());
        let hosts = self.me.clone();
        let reach = held.clone();
        let isolate = self
            .options
            .worker
            .open(
                &format!("app:{app}"),
                Open {
                    kind: Kind::Backend,
                    source,
                    tools: Vec::new(),
                    args: Value::Null,
                },
                Arc::new(move |method, params, call| {
                    let hosts = hosts.clone();
                    let running = reach.get().and_then(Weak::upgrade);
                    Box::pin(async move {
                        let (Some(hosts), Some(running)) = (hosts.upgrade(), running) else {
                            return Err("the app host ended".to_string());
                        };
                        hosts
                            .handle(&running, &method, params, call.as_deref())
                            .await
                    })
                }),
                None,
            )
            .await?;
        let mounts = self.mounts_of(app);
        let reach = self.reach_of(app);
        let running = Arc::new(Running {
            app: app.to_string(),
            isolate: isolate.clone(),
            since: store::clock::now_iso(),
            manifest: manifest.clone(),
            mounts: mounts.clone(),
            reach: Mutex::new(reach.clone()),
            calls: Mutex::new(HashMap::new()),
            streams: Mutex::new(HashMap::new()),
            capability_calls: Mutex::new(HashMap::new()),
            requests: AtomicUsize::new(0),
            programs: Mutex::new(HashMap::new()),
            next_program: AtomicUsize::new(0),
            ended: CancellationToken::new(),
            hosts: self.me.clone(),
            idle: Mutex::new(None),
            stopping: AtomicBool::new(false),
            behind: AtomicBool::new(false),
        });
        let _ = held.set(Arc::downgrade(&running));
        locked(&self.running).insert(app.to_string(), running.clone());
        let watch = running.clone();
        let hosts = self.this();
        tokio::spawn(async move {
            let why = watch.isolate.ended().await;
            let current = locked(&hosts.running)
                .get(&watch.app)
                .is_some_and(|r| Arc::ptr_eq(r, &watch));
            if !current {
                return;
            }
            locked(&hosts.running).remove(&watch.app);
            if let Some(idle) = locked(&watch.idle).take() {
                idle.abort();
            }
            watch.end_requests();
            hosts.options.deps.sensors.end_app(&watch.app);
            hosts.options.deps.models.close_listens(&watch.app).await;
            hosts.options.deps.triggers.disarm_hotkeys(&watch.app);
            let relay = &hosts.options.deps.relay;
            relay.close_all(&watch.isolate.relay_owner()).await;
            if !watch.stopping.load(Ordering::SeqCst) {
                hosts.log(
                    &watch.app,
                    LogLevel::Error,
                    &format!("the host ended: {why}"),
                );
                hosts.options.deps.catalogue.crashed(&watch.app);
                let pause = hosts.crash_pause(&watch.app);
                hosts.restart_service(&watch.app, pause);
            }
        });

        let uses: Vec<Value> = manifest
            .uses
            .iter()
            .flatten()
            .filter_map(|u| serde_json::to_value(u).ok())
            .collect();
        let params = json!({
            "app": app,
            "version": manifest.version,
            "api": manifest.api,
            "mounts": mounts,
            "environment": {
                "network": reach.hosts,
                "listen": manifest
                    .environment
                    .iter()
                    .flat_map(|e| e.listen.iter().flatten())
                    .map(|port| port.0)
                    .collect::<Vec<_>>(),
            },
            "uses": uses,
            "accounts": manifest.accounts.as_ref().is_some_and(|a| !a.is_empty()),
            "publishes": manifest
                .capabilities
                .as_ref()
                .is_some_and(|c| c.events.as_ref().is_some_and(|e| !e.is_empty())),
            "agent": manifest.agent.is_some(),
            "tools": manifest.tools.iter().flatten().map(|t| t.name.clone()).collect::<Vec<_>>(),
            "triggers": manifest
                .triggers
                .iter()
                .flatten()
                .map(|t| json!({ "name": t.name(), "kind": t.kind() }))
                .collect::<Vec<_>>(),
        });
        let activation = tokio::time::timeout(
            Duration::from_millis(ACTIVATE_MS),
            isolate.request("activate", params),
        )
        .await
        .unwrap_or_else(|_| Err(format!("activate timed out after {ACTIVATE_MS} ms")));
        if running.stopping.load(Ordering::SeqCst) && running.behind.load(Ordering::SeqCst) {
            return Ok(None);
        }
        if let Err(reason) = activation {
            self.log(
                app,
                LogLevel::Error,
                &format!("activation failed: {reason}"),
            );
            self.stop(app, "activation failed").await;
            return Err(format!("{} did not start: {reason}", manifest.name));
        }
        self.log(
            app,
            LogLevel::Info,
            &format!("host started (pid {})", isolate.pid()),
        );
        self.arm_idle(&running);
        Ok(Some(running))
    }

    /// A backend that is not a service stops after a while with no call.
    /// The timer stays held while the calls are counted, so a call that
    /// starts meanwhile finds the timer and ends it. The stop runs as a
    /// task of its own, because the stop ends the timer's task. A backend
    /// that stops arms none: the timer stops the app by its id, which
    /// would reach the app's next backend.
    fn arm_idle(&self, running: &Arc<Running>) {
        let mut idle = locked(&running.idle);
        if let Some(timer) = idle.take() {
            timer.abort();
        }
        if running.stopping.load(Ordering::SeqCst)
            || is_service(&running.manifest)
            || running.busy()
            || self.options.deps.sensors.holds(&running.app)
        {
            return;
        }
        let hosts = self.me.clone();
        let app = running.app.clone();
        *idle = Some(tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(IDLE_MS)).await;
            if let Some(hosts) = hosts.upgrade() {
                tokio::spawn(async move { hosts.stop(&app, "idle").await });
            }
        }));
    }

    /// After a call ends: a backend behind its mounts restarts once no
    /// call runs in it, and any other waits out its idle time.
    fn settle(&self, running: &Arc<Running>) {
        let current = locked(&self.running)
            .get(&running.app)
            .is_some_and(|r| Arc::ptr_eq(r, running));
        if !current || running.stopping.load(Ordering::SeqCst) {
            return;
        }
        if running.behind.load(Ordering::SeqCst) && !running.busy() {
            let hosts = self.this();
            let app = running.app.clone();
            tokio::spawn(async move {
                hosts.stop(&app, "mounts.changed").await;
                hosts.restart_service(&app, Duration::ZERO);
            });
        } else {
            self.arm_idle(running);
        }
    }

    /// The executor instance a call to an app binds to, starting its
    /// backend.
    pub async fn instance_of(&self, app: &str) -> Result<String, String> {
        Ok(self.ensure(app).await?.instance())
    }

    /// One tool body in the app's backend. The call's time limit covers
    /// the whole call: past it the backend's code that runs then is ended,
    /// and the call fails in words.
    pub async fn execute(&self, call: BackendCall) -> Result<(Value, Option<Usage>), Failure> {
        let BackendCall {
            app,
            tool,
            timeout_ms,
            flags,
            input,
            context,
            signal,
            progress,
        } = call;
        let running = self.ensure(&app).await.map_err(Failure::Refused)?;
        let call_id = context.call.clone().unwrap_or_default();
        let params = json!({ "callId": call_id, "name": tool, "input": input, "context": context });
        let ms = timeout_ms.unwrap_or(TOOL_MS);
        let call = RunningCall::new(context, flags, signal, progress, ms);
        let answer = self.bound(&running, &call, "tool.execute", params).await?;
        Ok((answer, locked(&call.usage).take()))
    }

    /// A file of a claimed format, read through the app's reader, as a
    /// call that changes nothing and reaches nowhere.
    pub async fn reader_invoke(
        &self,
        app: &str,
        params: Value,
        context: CallContext,
        signal: CancellationToken,
    ) -> Result<Value, Failure> {
        let running = self.ensure(app).await.map_err(Failure::Refused)?;
        let (progress, _) = mpsc::unbounded_channel();
        let flags = Flags {
            mutating: false,
            outbound: false,
            pressed: false,
        };
        let call = RunningCall::new(context, flags, signal, progress, TOOL_MS);
        let mut params = params;
        params["callId"] = Value::String(call.call_id.clone());
        self.bound(&running, &call, "reader.invoke", params).await
    }

    /// One request of a call bound to the backend that takes it: the call
    /// is held for the requests its body makes, a cancel of its signal
    /// reaches the body, and its time limit ends the code that runs then.
    async fn bound(
        &self,
        running: &Arc<Running>,
        call: &Arc<RunningCall>,
        method: &str,
        params: Value,
    ) -> Result<Value, Failure> {
        let call_id = call.call_id.clone();
        locked(&running.calls).insert(call_id.clone(), call.clone());
        if let Some(idle) = locked(&running.idle).take() {
            idle.abort();
        }
        let answer = running.isolate.request(method, params);
        let cancel = {
            let isolate = running.isolate.clone();
            let signal = call.signal.clone();
            let call_id = call_id.clone();
            tokio::spawn(async move {
                signal.cancelled().await;
                let _ = tokio::time::timeout(
                    Duration::from_millis(CANCEL_MS),
                    isolate.request("tool.cancel", json!({ "callId": call_id })),
                )
                .await;
            })
        };
        let outcome = tokio::select! {
            answer = answer => answer,
            () = call.deadline.expired() => {
                running.isolate.interrupt();
                Err(format!("{method} timed out after {} ms", call.deadline.ms()))
            }
        };
        cancel.abort();
        locked(&running.calls).remove(&call_id);
        let lost = running.isolate.is_ended()
            || running.stopping.load(Ordering::SeqCst)
            || !locked(&self.running)
                .get(&running.app)
                .is_some_and(|r| Arc::ptr_eq(r, running));
        self.settle(running);
        if call.lost.load(Ordering::SeqCst) {
            return Err(Failure::LostExecutor);
        }
        match outcome {
            Ok(value) => Ok(value),
            Err(_) if lost => Err(Failure::Lost),
            Err(words) => Err(Failure::Refused(words)),
        }
    }

    /// The backend of an app that runs now: its process, when it started,
    /// and the instance a call binds to.
    pub fn running_host(&self, app: &str) -> Option<(RunningHost, String)> {
        let running = locked(&self.running).get(app).cloned()?;
        if running.stopping.load(Ordering::SeqCst) {
            return None;
        }
        Some((
            RunningHost {
                pid: u64::from(running.isolate.pid()),
                since: running.since.clone(),
            },
            running.instance(),
        ))
    }

    /// Starts every enabled service that is not up, so its timers run
    /// with no call; a service that fails to start is logged and tried
    /// again at the next change.
    pub async fn ensure_services(&self) {
        for record in self.options.deps.catalogue.records() {
            if record.state != AppState::Enabled || !record.available {
                continue;
            }
            if !is_service(&record.manifest) || locked(&self.running).contains_key(&record.id) {
                continue;
            }
            if let Err(e) = self.ensure(&record.id).await {
                self.log(
                    &record.id,
                    LogLevel::Error,
                    &format!("service did not start: {e}"),
                );
            }
        }
    }

    /// The pause before a crashed service starts again: [`CRASH_PAUSE`]
    /// after a crash with none in the [`CRASH_SPELL`] before it, and double
    /// the last pause after one, so a service that fails at each start
    /// does not start every second.
    fn crash_pause(&self, app: &str) -> Duration {
        let now = std::time::Instant::now();
        let mut crashes = locked(&self.crashes);
        let pause = match crashes.get(app) {
            Some((last, at)) if now.duration_since(*at) < CRASH_SPELL => {
                (*last * 2).min(CRASH_PAUSE_MAX)
            }
            _ => CRASH_PAUSE,
        };
        crashes.insert(app.to_string(), (pause, now));
        pause
    }

    /// Starts an app's backend again after the pause when the app is a
    /// service that may run.
    fn restart_service(&self, app: &str, pause: Duration) {
        let hosts = self.this();
        let app = app.to_string();
        tokio::spawn(async move {
            tokio::time::sleep(pause).await;
            let catalogue = &hosts.options.deps.catalogue;
            let service = catalogue.manifest(&app).is_some_and(|m| is_service(&m));
            if !service || catalogue.runnable(&app).is_some() {
                return;
            }
            if let Err(e) = hosts.ensure(&app).await {
                hosts.log(
                    &app,
                    LogLevel::Error,
                    &format!("service did not start: {e}"),
                );
            }
        });
    }

    /// Tells an app's running backend an event; a stopped one has nothing
    /// to hear.
    pub fn event(&self, app: &str, name: &str, data: Value) {
        if let Some(running) = locked(&self.running).get(app) {
            running.isolate.event(name, data);
        }
    }

    /// Whether an app's hotkey fired so lately that a person waits for what
    /// the backend asks now.
    pub(crate) fn pressed_lately(&self, app: &str) -> bool {
        locked(&self.pressed)
            .get(app)
            .is_some_and(|pressed| pressed.elapsed() < PERSON_WAITS)
    }

    /// Tells an app's backend an event, starting the backend when it is
    /// not up, as a call would; the events of one app reach it in the
    /// order they came, and each keeps it up as a call does. While the
    /// backend starts it holds at most `PENDING_EVENTS` of them, and drops
    /// each one after those, counted in its log once it started. An app
    /// with no backend, or one that cannot run, hears nothing.
    pub fn deliver(&self, app: &str, name: &str, data: Value) {
        if name == "trigger" && data.get("kind").and_then(Value::as_str) == Some("hotkey") {
            locked(&self.pressed).insert(app.to_string(), Instant::now());
        }
        {
            let mut pending = locked(&self.pending);
            if let Some(queue) = pending.get_mut(app) {
                if queue.events.len() < PENDING_EVENTS {
                    queue.events.push((name.to_string(), data));
                } else {
                    queue.dropped += 1;
                }
                return;
            }
            let running = locked(&self.running)
                .get(app)
                .filter(|running| !running.stopping.load(Ordering::SeqCst))
                .cloned();
            if let Some(running) = running {
                running.isolate.event(name, data);
                self.arm_idle(&running);
                return;
            }
            let catalogue = &self.options.deps.catalogue;
            let backend = catalogue
                .dir_of(app)
                .is_some_and(|dir| dir.join("backend.js").is_file());
            if !backend || catalogue.runnable(app).is_some() {
                return;
            }
            pending.insert(
                app.to_string(),
                Pending {
                    events: vec![(name.to_string(), data)],
                    dropped: 0,
                },
            );
        }
        let hosts = self.this();
        let app = app.to_string();
        tokio::spawn(async move {
            let started = hosts.ensure(&app).await;
            let mut pending = locked(&hosts.pending);
            let queue = pending.remove(&app).unwrap_or_default();
            if queue.dropped > 0 {
                hosts.log(
                    &app,
                    LogLevel::Warn,
                    &format!(
                        "{} events came while the backend started, past the {PENDING_EVENTS} it holds, and were dropped",
                        queue.dropped
                    ),
                );
            }
            match started {
                Ok(running) => {
                    for (name, data) in queue.events {
                        running.isolate.event(&name, data);
                    }
                    hosts.arm_idle(&running);
                }
                Err(e) => hosts.log(
                    &app,
                    LogLevel::Error,
                    &format!("{} events were not delivered: {e}", queue.events.len()),
                ),
            }
        });
    }

    /// An app holds no sensor any more: its backend waits out its idle
    /// time.
    pub fn released(&self, app: &str) {
        let running = locked(&self.running).get(app).cloned();
        if let Some(running) = running {
            self.arm_idle(&running);
        }
    }

    /// Tells every running backend an event.
    pub fn event_all(&self, name: &str, data: &Value) {
        let running: Vec<Arc<Running>> = locked(&self.running).values().cloned().collect();
        for one in running {
            one.isolate.event(name, data.clone());
        }
    }

    /// Tells every running backend whose manifest names `uses` an event.
    pub fn event_using(&self, uses: Uses, name: &str, data: &Value) {
        let running: Vec<Arc<Running>> = locked(&self.running)
            .values()
            .filter(|one| one.manifest.uses.iter().flatten().any(|u| *u == uses))
            .cloned()
            .collect();
        for one in running {
            one.isolate.event(name, data.clone());
        }
    }

    /// Tells an app's running backend an event where its manifest names
    /// `uses`; a stopped one has nothing to hear.
    pub fn event_of_using(&self, app: &str, uses: Uses, name: &str, data: Value) {
        let running = locked(&self.running)
            .get(app)
            .filter(|one| one.manifest.uses.iter().flatten().any(|u| *u == uses))
            .cloned();
        if let Some(one) = running {
            one.isolate.event(name, data);
        }
    }

    pub async fn stop(&self, app: &str, reason: &str) {
        let Some(running) = locked(&self.running).get(app).cloned() else {
            return;
        };
        if running.stopping.swap(true, Ordering::SeqCst) {
            return;
        }
        if let Some(idle) = locked(&running.idle).take() {
            idle.abort();
        }
        let _ = tokio::time::timeout(
            Duration::from_millis(2_000),
            running.isolate.request("dispose", json!({})),
        )
        .await;
        running.end_requests();
        self.options.deps.sensors.end_app(app);
        self.options.deps.models.close_listens(app).await;
        self.options.deps.triggers.disarm_hotkeys(app);
        running.isolate.close("the app host ended");
        let relay = &self.options.deps.relay;
        relay.close_all(&running.isolate.relay_owner()).await;
        let current = locked(&self.running)
            .get(app)
            .is_some_and(|r| Arc::ptr_eq(r, &running));
        if current {
            locked(&self.running).remove(app);
        }
        self.log(app, LogLevel::Info, &format!("host stopped: {reason}"));
    }

    /// A grant changed. A backend whose mounts differ from the ones it was
    /// activated with restarts, because its context holds them: a mount
    /// that went or narrowed stops it at once, so the access ends with the
    /// grant, and mounts only added or widened wait for the calls in
    /// flight. A change of hosts that removes none, certificates included,
    /// reaches a running backend in place; a host that went stops it,
    /// ending its connections.
    pub async fn grants_changed(&self) {
        let running: Vec<Arc<Running>> = locked(&self.running).values().cloned().collect();
        for one in running {
            let next = self.mounts_of(&one.app);
            if next == one.mounts {
                let reach = self.reach_of(&one.app);
                let held = one.reach();
                if reach == held {
                    continue;
                }
                if held.hosts.iter().all(|h| reach.hosts.contains(h)) {
                    one.set_reach(reach);
                    continue;
                }
                one.behind.store(true, Ordering::SeqCst);
                self.stop(&one.app, "hosts.changed").await;
                self.restart_service(&one.app, Duration::ZERO);
                continue;
            }
            let added = one.mounts.iter().all(|m| {
                next.iter().any(|n| {
                    n.handle == m.handle
                        && n.path == m.path
                        && (n.mode == m.mode || n.mode == MountMode::ReadWrite)
                })
            });
            one.behind.store(true, Ordering::SeqCst);
            if !added || !one.busy() {
                self.stop(&one.app, "mounts.changed").await;
                self.restart_service(&one.app, Duration::ZERO);
            }
        }
    }

    pub async fn stop_all(&self, reason: &str) {
        let apps: Vec<String> = locked(&self.running).keys().cloned().collect();
        for app in apps {
            self.stop(&app, reason).await;
        }
    }
}

/// Whether an app's backend keeps running with no call.
fn is_service(manifest: &Manifest) -> bool {
    manifest
        .environment
        .as_ref()
        .is_some_and(|e| e.lifetime == Some(Lifetime::Service))
}
