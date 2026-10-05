//! The dispatcher: the one path every tool call of a turn takes. A call is
//! an invocation: its id, the app whose conversation it belongs to, whose
//! level applies, and the conversation and turn it runs for. The input is
//! checked against the tool's schema, consent is had at the level of the
//! conversation's app, the call is recorded in its session, the body runs
//! on its executor, and the answer is checked against the declared
//! output; the assets it answers reach the session, and the model tokens
//! its body spent stay on its result, where the running turn's budget
//! counts them.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use ports::contract::asset::{AssetOwner, AssetOwnerKind};
use ports::contract::authority::PermissionLevel;
use ports::contract::events::PlatformEvent;
use ports::contract::harness::{CapabilityEntry, CapabilityState};
use ports::contract::principal::{CallContext, Origin, PrincipalRef};
use ports::contract::session::{
    Ask, AskFacts, AskKind, AskOption, AskOutcome, Content, CoreAskKind, Decision, DecisionBy,
    EntryBody, Executor as CallExecutor, SessionRoot, Structured, ToolOutcome, Usage, ViewRef,
};
use ports::policy::{Gate, GateInput, Kept as KeptFacts, OpenAsk, ViolationInput};
use ports::sessions::AppendOptions;
use ports::tools::{ElicitAnswer, ElicitForm, RemoteCall, RemoteFailure, RemoteRun};
use ports::{CancellationToken, LogLevel, async_trait};
use serde_json::{Map, Value};
use toolkit::js;
use toolkit::schema_text::declaration_of;
use toolkit::schemas::schema_problem;

use crate::Harness;
use crate::projection::STRUCTURED_CHARS;
use crate::tools::{Answer, Args, Executor, Failure, Tool};

const CORE: PrincipalRef = PrincipalRef::Core;

/// The form two paths of a session compare in: Windows paths compare
/// without regard to case.
pub fn path_key(path: &str) -> String {
    if cfg!(windows) {
        path.to_lowercase()
    } else {
        path.to_string()
    }
}

/// What a running turn lends the calls made in it.
pub struct TurnScope {
    pub turn: String,
    /// Where the turn's words came from, for the entries its calls write.
    pub origin: Origin,
    pub context_tokens: u64,
    roots: Mutex<Vec<SessionRoot>>,
    /// The paths the session had read when the turn began.
    read_before: HashSet<String>,
    /// The paths this turn's calls read before their results are durable.
    read: Mutex<HashSet<String>>,
}

impl TurnScope {
    pub fn new(
        turn: String,
        origin: Origin,
        context_tokens: u64,
        roots: Vec<SessionRoot>,
        read_before: HashSet<String>,
    ) -> TurnScope {
        TurnScope {
            turn,
            origin,
            context_tokens,
            roots: Mutex::new(roots),
            read_before,
            read: Mutex::new(HashSet::new()),
        }
    }

    pub fn roots(&self) -> Vec<SessionRoot> {
        self.roots.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    pub fn set_roots(&self, roots: Vec<SessionRoot>) {
        *self.roots.lock().unwrap_or_else(|e| e.into_inner()) = roots;
    }

    fn has_read(&self, path: &str) -> bool {
        let key = path_key(path);
        self.read_before.contains(&key)
            || self
                .read
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .contains(&key)
    }

    fn mark_read(&self, path: &str) {
        self.read
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(path_key(path));
    }
}

/// The scopes of the running turns, by session, and the calls that wait
/// for their session's next turn.
#[derive(Default)]
pub struct Calls {
    scopes: Mutex<HashMap<String, Arc<TurnScope>>>,
    awaiting: Mutex<HashMap<String, Vec<tokio::sync::oneshot::Sender<()>>>>,
}

/// Told when a call starts and stops waiting on its consent, which may be
/// a card the person answers.
pub type Hold = Arc<dyn Fn(bool) + Send + Sync>;

/// One call of a turn: a root of the conversation, at its app's level, or
/// a call made under another, such as one of a program's.
#[derive(Clone)]
pub struct Invocation {
    pub id: String,
    pub app: String,
    pub session: String,
    pub turn: String,
    pub authority_session: String,
    pub signal: CancellationToken,
    /// The call this one runs under; none for a call of the turn.
    pub under: Option<String>,
    pub on_hold: Option<Hold>,
}

impl Invocation {
    fn chain(&self) -> Vec<PrincipalRef> {
        vec![PrincipalRef::App {
            id: self.app.clone(),
        }]
    }
}

/// The context a body runs with: the app acts, along the chain.
pub fn context_of(invocation: &Invocation, chain: Vec<PrincipalRef>) -> CallContext {
    CallContext {
        principal: PrincipalRef::App {
            id: invocation.app.clone(),
        },
        origin: Origin::Agent,
        chain,
        session: Some(invocation.session.clone()),
        turn: Some(invocation.turn.clone()),
        call: Some(invocation.id.clone()),
        authority_session: Some(invocation.authority_session.clone()),
    }
}

/// How a call ended.
#[derive(Debug, Clone)]
pub struct Settled {
    pub content: Vec<Content>,
    pub structured: Option<Structured>,
    pub meta: Option<Map<String, Value>>,
    pub is_error: bool,
    pub outcome: ToolOutcome,
    pub view: Option<ViewRef>,
}

pub fn failed(text: impl Into<String>) -> Settled {
    Settled {
        content: crate::tools::text(text),
        structured: None,
        meta: None,
        is_error: true,
        outcome: ToolOutcome::Failed,
        view: None,
    }
}

pub fn skipped() -> Settled {
    Settled {
        outcome: ToolOutcome::Skipped,
        ..failed("skipped: interrupted")
    }
}

/// What a body kept while it ran.
#[derive(Default)]
pub(crate) struct Kept {
    wrote: Vec<String>,
    read: Vec<String>,
    usage: Option<Usage>,
}

/// The refusal an entry of the catalogue earns before it is called, or
/// none when the caller can call it.
fn entry_refusal(entry: &CapabilityEntry, caller_name: &str) -> Option<String> {
    let source = &entry.source_name;
    match entry.state {
        CapabilityState::Listed => Some(format!(
            "not installed: {source} is listed in the Marketplace and not installed; the person can install it from the suggestion in the chat"
        )),
        CapabilityState::Unenabled => {
            Some(format!("refused: {source} is installed and not enabled"))
        }
        CapabilityState::Pending => Some(format!(
            "refused: {} changed, and {caller_name} has not taken it as it is now",
            entry.name
        )),
        CapabilityState::Unavailable => Some(match &entry.reason {
            Some(reason) => format!("refused: {} is unavailable: {reason}", entry.name),
            None => format!("refused: {} is unavailable", entry.name),
        }),
        CapabilityState::Available if !entry.attached => {
            Some(if entry.id.starts_with("connector:") {
                format!(
                    "refused: the connector {source} is not attached to {caller_name}; the person attaches it in Settings"
                )
            } else {
                format!(
                    "refused: {source} is not attached to {caller_name}; the person attaches it on {caller_name}'s settings page"
                )
            })
        }
        CapabilityState::Available => None,
    }
}

/// How a question was answered: with a choice, with the person's own
/// words, or not at all.
pub enum QuestionAnswer {
    Choice(String),
    Text(String),
    Declined,
    Stopped,
    Nobody,
}

/// What a fenced command was kept from, decided.
pub enum Violation {
    Allowed {
        decided_by: DecisionBy,
        lasting: bool,
    },
    Refused(String),
}

/// What one call runs with.
pub struct ToolRun {
    pub context: CallContext,
    pub call: String,
    pub roots: Vec<SessionRoot>,
    pub signal: CancellationToken,
    /// The window one request gets; output caps scale to it.
    pub context_tokens: u64,
    /// The app the call runs for.
    pub app: String,
    pub session: String,
    pub turn: String,
    pub authority_session: String,
    /// The folder a shell command starts in.
    pub cwd: PathBuf,
    harness: Arc<Harness>,
    scope: Arc<TurnScope>,
    kept: Mutex<Kept>,
    /// The card the log holds open for the call, on a resumed turn.
    restore: Option<Ask>,
    tool_name: String,
    tool_title: String,
    tool_source: Option<String>,
    tool_source_name: Option<String>,
}

impl ToolRun {
    fn owner(&self) -> AssetOwner {
        AssetOwner {
            kind: AssetOwnerKind::Session,
            id: self.session.clone(),
        }
    }

    fn held(&self) -> std::sync::MutexGuard<'_, Kept> {
        self.kept.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn harness(&self) -> &Arc<Harness> {
        &self.harness
    }

    /// The deny-read set: folders no tool reads or walks.
    pub fn deny_read(&self) -> &[PathBuf] {
        &self.harness.config.deny_read
    }

    /// The level of the call's app as it is now.
    pub fn level(&self) -> PermissionLevel {
        self.harness.ports.policy.level(&self.app)
    }

    /// A snapshot of the call's output so far.
    pub fn progress(&self, output: &str) {
        self.harness.ports.outlet.emit(PlatformEvent::RunOutput {
            session: self.session.clone(),
            call_id: self.call.clone(),
            output: output.to_string(),
        });
    }

    /// Keeps a capture the answer could not carry whole.
    pub fn spill(&self, bytes: &[u8], name: &str, media_type: &str) -> Result<Content, String> {
        let asset =
            self.harness
                .ports
                .outlet
                .publish(bytes, media_type, &self.owner(), Some(name))?;
        Ok(Content::Asset {
            asset: asset.id,
            media_type: media_type.to_string(),
            name: Some(name.to_string()),
        })
    }

    /// The bytes of an asset the session holds a reference to, its media
    /// type and the name the session gave it; none for one it does not.
    pub fn read_asset(&self, id: &str) -> Option<(Vec<u8>, String, Option<String>)> {
        let outlet = &self.harness.ports.outlet;
        let owner = self.owner();
        if !outlet.held(id, &owner) {
            return None;
        }
        let asset = outlet.asset(id)?;
        let name = asset
            .references
            .iter()
            .find(|r| r.owner == owner)
            .and_then(|r| r.name.clone());
        let bytes = outlet.read(id).ok()?;
        Some((bytes, asset.media_type, name))
    }

    /// Whether the session has read a path since it started.
    pub fn has_read(&self, path: &str) -> bool {
        self.scope.has_read(path)
    }

    pub fn mark_read(&self, path: &str) {
        self.scope.mark_read(path);
        self.held().read.push(path.to_string());
    }

    /// Records a path the call changed.
    pub fn wrote(&self, path: &str) {
        self.held().wrote.push(path.to_string());
    }

    /// Keeps the previous version of a file under a memory root before it
    /// changes; nothing happens elsewhere.
    pub fn keep_previous(&self, path: &Path) -> Result<(), String> {
        self.harness.memory.keep_previous(path)
    }

    /// Asks the person a question on a card and waits for the answer.
    pub async fn question(&self, question: &str, choices: &[String]) -> QuestionAnswer {
        if self.started_by_app() {
            return QuestionAnswer::Nobody;
        }
        let open = self
            .restore
            .clone()
            .filter(|a| a.kind == AskKind::Core(CoreAskKind::Question));
        let options = match &open {
            Some(open) => open.options.clone(),
            None => choices
                .iter()
                .enumerate()
                .map(|(i, label)| AskOption {
                    id: (i + 1).to_string(),
                    label: label.clone(),
                    pick: None,
                    grant: None,
                })
                .collect(),
        };
        let policy = &self.harness.ports.policy;
        let resolution = match open {
            Some(open) => {
                policy
                    .restore(open, self.scope.origin, self.signal.clone())
                    .await
            }
            None => {
                policy
                    .ask(OpenAsk {
                        session: self.session.clone(),
                        authority_session: self.authority_session.clone(),
                        turn: self.turn.clone(),
                        call_id: self.call.clone(),
                        kind: AskKind::Core(CoreAskKind::Question),
                        principal: PrincipalRef::App {
                            id: self.app.clone(),
                        },
                        chain: vec![PrincipalRef::App {
                            id: self.app.clone(),
                        }],
                        facts: AskFacts {
                            question: Some(question.to_string()),
                            ..AskFacts::default()
                        },
                        options: options.clone(),
                        origin: self.scope.origin,
                        signal: self.signal.clone(),
                    })
                    .await
            }
        };
        if resolution.outcome != AskOutcome::Answered {
            return QuestionAnswer::Stopped;
        }
        if !resolution.allow {
            return QuestionAnswer::Declined;
        }
        if let Some(text) = resolution.text.filter(|t| !t.is_empty()) {
            return QuestionAnswer::Text(text);
        }
        match options
            .iter()
            .find(|o| Some(&o.id) == resolution.option.as_ref())
        {
            Some(choice) if !choice.label.is_empty() => {
                QuestionAnswer::Choice(choice.label.clone())
            }
            _ => QuestionAnswer::Declined,
        }
    }

    /// Whether the tree the call runs in was started by an app's backend,
    /// where no person is there to answer.
    fn started_by_app(&self) -> bool {
        self.harness
            .ports
            .sessions
            .summary(&self.authority_session)
            .ok()
            .flatten()
            .is_some_and(|s| matches!(s.started_by, Some(PrincipalRef::App { .. })))
    }

    /// Decides what a fenced command that ended was kept from, and records
    /// the decision in the call's session.
    pub async fn violation(&self, kept: KeptFacts) -> Violation {
        let gate = self
            .harness
            .ports
            .policy
            .violation(
                ViolationInput {
                    app: self.app.clone(),
                    session: self.session.clone(),
                    authority_session: self.authority_session.clone(),
                    turn: self.turn.clone(),
                    call_id: self.call.clone(),
                    origin: self.scope.origin,
                    signal: self.signal.clone(),
                },
                kept,
            )
            .await;
        let invocation = self.invocation();
        self.harness
            .record_decision(&invocation, &gate, self.scope.origin);
        match gate {
            Gate::Run(allowed) => Violation::Allowed {
                decided_by: allowed.decided_by,
                lasting: allowed.grant.is_some_and(|g| g.session.is_none()),
            },
            Gate::Refused(refused) => Violation::Refused(refused.reason),
        }
    }

    fn invocation(&self) -> Invocation {
        Invocation {
            id: self.call.clone(),
            app: self.app.clone(),
            session: self.session.clone(),
            turn: self.turn.clone(),
            authority_session: self.authority_session.clone(),
            signal: self.signal.clone(),
            under: None,
            on_hold: None,
        }
    }
}

#[async_trait]
impl RemoteRun for ToolRun {
    async fn keep(&self, bytes: Vec<u8>, name: &str, media_type: &str) -> Result<Content, String> {
        self.spill(&bytes, name, media_type)
    }

    fn progress(&self, output: &str) {
        ToolRun::progress(self, output);
    }

    async fn elicit(&self, form: ElicitForm) -> ElicitAnswer {
        if self.started_by_app() {
            return ElicitAnswer::Cancel;
        }
        let resolution = self
            .harness
            .ports
            .policy
            .ask(OpenAsk {
                session: self.session.clone(),
                authority_session: self.authority_session.clone(),
                turn: self.turn.clone(),
                call_id: self.call.clone(),
                kind: AskKind::Core(CoreAskKind::Elicitation),
                principal: PrincipalRef::App {
                    id: self.app.clone(),
                },
                chain: vec![PrincipalRef::App {
                    id: self.app.clone(),
                }],
                facts: AskFacts {
                    text: Some(form.message),
                    schema: Some(form.schema),
                    tool: Some(self.tool_name.clone()),
                    title: Some(self.tool_title.clone()),
                    source: self.tool_source.clone(),
                    source_name: self.tool_source_name.clone(),
                    ..AskFacts::default()
                },
                options: vec![AskOption {
                    id: "yes".into(),
                    label: "Send".into(),
                    pick: None,
                    grant: None,
                }],
                origin: self.scope.origin,
                signal: self.signal.clone(),
            })
            .await;
        if resolution.outcome != AskOutcome::Answered {
            return ElicitAnswer::Cancel;
        }
        match (resolution.allow, resolution.content) {
            (true, Some(content)) => ElicitAnswer::Accept(content),
            _ => ElicitAnswer::Decline,
        }
    }
}

impl Harness {
    /// A turn starts lending its scope to the calls of its session, and
    /// the calls that waited for it go on.
    pub(crate) fn enter_turn(&self, session: &str, scope: Arc<TurnScope>) {
        self.calls
            .scopes
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(session.to_string(), scope);
        let waiting = self
            .calls
            .awaiting
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(session);
        for wake in waiting.into_iter().flatten() {
            let _ = wake.send(());
        }
    }

    /// The scope of the session's running turn, or of its next one; none
    /// once the signal ends the wait.
    pub(crate) async fn turn_of(
        &self,
        session: &str,
        signal: &CancellationToken,
    ) -> Option<Arc<TurnScope>> {
        loop {
            let woken = {
                let scopes = self.calls.scopes.lock().unwrap_or_else(|e| e.into_inner());
                if let Some(scope) = scopes.get(session) {
                    return Some(scope.clone());
                }
                let (wake, woken) = tokio::sync::oneshot::channel();
                self.calls
                    .awaiting
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .entry(session.to_string())
                    .or_default()
                    .push(wake);
                woken
            };
            tokio::select! {
                _ = woken => {}
                () = signal.cancelled() => return None,
            }
        }
    }

    pub(crate) fn leave_turn(&self, session: &str) {
        self.calls
            .scopes
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(session);
    }

    /// The scope of the running turn a call belongs to.
    fn scope_of(&self, invocation: &Invocation) -> Option<Arc<TurnScope>> {
        self.calls
            .scopes
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(&invocation.session)
            .filter(|s| s.turn == invocation.turn)
            .cloned()
    }

    /// The tool a deferred name stands for in the app's view of the
    /// catalogue, or the refusal in words. A tool in a package that is not
    /// installed is offered to the person in the conversation.
    pub(crate) fn resolve_deferred(
        &self,
        invocation: &Invocation,
        name: &str,
    ) -> Result<Arc<Tool>, String> {
        let entry = self
            .ports
            .capabilities
            .resolve(&invocation.app, name)
            .filter(|e| {
                e.visibility
                    .as_ref()
                    .is_none_or(|v| v.contains(&ports::contract::app::ToolVisibility::Model))
            })
            .ok_or_else(|| format!("refused: there is no tool named \"{name}\""))?;
        let caller_name = self
            .ports
            .agents
            .manifest(&invocation.app)
            .map_or_else(|| invocation.app.clone(), |m| m.name);
        if let Some(refusal) = entry_refusal(&entry, &caller_name) {
            if entry.state == CapabilityState::Listed {
                self.ports.outlet.emit(PlatformEvent::Suggestion {
                    session: invocation.session.clone(),
                    turn: invocation.turn.clone(),
                    entry: entry.source.clone(),
                    name: entry.source_name.clone(),
                });
            }
            return Err(refusal);
        }
        self.ports
            .tools
            .of(&entry)
            .map(|t| Arc::new(Tool::remote(t)))
    }

    /// Appends one entry of a call to its session.
    fn append_call(&self, invocation: &Invocation, body: EntryBody, by: PrincipalRef, fsync: bool) {
        let origin = self
            .scope_of(invocation)
            .map_or(Origin::Agent, |s| s.origin);
        match self.ports.sessions.append(
            &invocation.session,
            body,
            AppendOptions { by, origin, fsync },
        ) {
            Ok(entry) => self.emit_entry(entry),
            Err(e) => self.log(
                "turn",
                LogLevel::Error,
                &format!(
                    "{}: an entry of call {} was not written: {e}",
                    invocation.session, invocation.id
                ),
            ),
        }
    }

    /// Records a decision that was not silent in the call's session.
    fn record_decision(&self, invocation: &Invocation, gate: &Gate, origin: Origin) {
        let (decided_by, body, by) = match gate {
            Gate::Run(allowed) => (
                allowed.decided_by,
                EntryBody::ConsentDecision {
                    turn: invocation.turn.clone(),
                    call_id: invocation.id.clone(),
                    decision: Decision::Run,
                    decided_by: allowed.decided_by,
                    review: allowed.review.clone(),
                    ask: allowed.ask.clone(),
                    grant: allowed.grant.clone(),
                    reason: None,
                },
                allowed.answered_by.clone().unwrap_or(CORE),
            ),
            Gate::Refused(refused) => (
                refused.decided_by,
                EntryBody::ConsentDecision {
                    turn: invocation.turn.clone(),
                    call_id: invocation.id.clone(),
                    decision: Decision::Refused,
                    decided_by: refused.decided_by,
                    review: refused.review.clone(),
                    ask: refused.ask.clone(),
                    grant: None,
                    reason: Some(refused.reason.clone()),
                },
                CORE,
            ),
        };
        if decided_by == DecisionBy::Silent {
            return;
        }
        match self.ports.sessions.append(
            &invocation.session,
            body,
            AppendOptions {
                by,
                origin,
                fsync: false,
            },
        ) {
            Ok(entry) => self.emit_entry(entry),
            Err(e) => self.log(
                "turn",
                LogLevel::Error,
                &format!(
                    "{}: a consent decision was not written: {e}",
                    invocation.session
                ),
            ),
        }
    }

    /// One call on its whole path; the turn prepared it with the rest of
    /// its batch. `restore` is the card the log holds open for the call on
    /// a resumed turn.
    pub(crate) async fn call(
        &self,
        invocation: &Invocation,
        tool: Arc<Tool>,
        args: Args,
        arguments_text: &str,
        restore: Option<Ask>,
    ) -> Settled {
        let mut chain = invocation.chain();
        chain.extend(tool.chain.iter().cloned());
        let context = context_of(invocation, chain.clone());
        self.prepare_under(
            invocation,
            &tool.definition.name,
            arguments_text,
            Some(&tool),
        );
        let Some(scope) = self.scope_of(invocation) else {
            return self.settle(invocation, skipped(), None);
        };
        if invocation.signal.is_cancelled() {
            return self.settle(invocation, skipped(), None);
        }
        if let Some(declared) = &tool.declared {
            let input = Value::Object(args.clone());
            if let Some(problem) = schema_problem(&tool.definition.parameters, &input, "the input")
            {
                let definition = declaration_of(
                    &tool.definition.name,
                    &tool.definition.description,
                    &tool.definition.parameters,
                    declared.output.as_ref(),
                );
                return self.settle(
                    invocation,
                    failed(format!(
                        "refused: {problem}. Its definition as it is now:\n{definition}"
                    )),
                    None,
                );
            }
        }

        let roots = scope.roots();
        if let Some(hold) = &invocation.on_hold {
            hold(true);
        }
        let gate = self
            .ports
            .policy
            .gate(GateInput {
                tool: tool.facts(),
                target: tool.target(&args, &roots),
                args: args.clone(),
                arguments_text: arguments_text.to_string(),
                app: invocation.app.clone(),
                session: invocation.session.clone(),
                authority_session: invocation.authority_session.clone(),
                turn: invocation.turn.clone(),
                call_id: invocation.id.clone(),
                origin: scope.origin,
                roots: roots.clone(),
                chain: chain.clone(),
                via: Vec::new(),
                signal: invocation.signal.clone(),
                restore: restore.clone(),
            })
            .await;
        if let Some(hold) = &invocation.on_hold {
            hold(false);
        }
        self.record_decision(invocation, &gate, scope.origin);
        // The reads a batch runs together all pass their gates before the
        // first of them runs.
        tokio::task::yield_now().await;
        let widen = match gate {
            Gate::Run(allowed) => allowed.widen,
            Gate::Refused(refused) => return self.settle(invocation, failed(refused.reason), None),
        };
        if invocation.signal.is_cancelled() {
            return self.settle(invocation, skipped(), None);
        }

        // A body that runs in an app's backend binds to the backend
        // instance that takes it; a backend that cannot start fails the
        // call in words.
        let mut executor = CallExecutor {
            principal: CORE,
            instance: self.config.instance_id.clone(),
        };
        if let Executor::Remote(remote) = &tool.executor {
            match self.ports.tools.executor(remote).await {
                Ok(Some(instance)) => {
                    executor = CallExecutor {
                        principal: PrincipalRef::App {
                            id: remote.source.clone(),
                        },
                        instance,
                    }
                }
                Ok(None) => {}
                Err(words) => return self.settle(invocation, failed(words), None),
            }
        }
        self.append_call(
            invocation,
            EntryBody::CallDispatched {
                call_id: invocation.id.clone(),
                turn: invocation.turn.clone(),
                under: invocation.under.clone(),
                executor,
            },
            CORE,
            true,
        );

        // A root the policy widened for this call stands in for the root of
        // the same handle, and comes first among roots of equal depth.
        let reach = match widen {
            Some(widen) => {
                let mut reach = vec![widen.clone()];
                reach.extend(roots.into_iter().filter(|r| r.handle != widen.handle));
                reach
            }
            None => roots,
        };
        let cwd = match self.roots.ensure_workspace(&invocation.app) {
            Ok(cwd) => cwd,
            Err(e) => return self.settle(invocation, failed(e.to_string()), None),
        };
        let run = ToolRun {
            call: invocation.id.clone(),
            roots: reach,
            signal: invocation.signal.clone(),
            context_tokens: scope.context_tokens,
            app: invocation.app.clone(),
            session: invocation.session.clone(),
            turn: invocation.turn.clone(),
            authority_session: invocation.authority_session.clone(),
            cwd,
            harness: self.this(),
            scope: scope.clone(),
            kept: Mutex::new(Kept::default()),
            restore,
            tool_name: tool.definition.name.clone(),
            tool_title: tool.title.clone(),
            tool_source: tool.source.clone(),
            tool_source_name: tool.source_name.clone(),
            context,
        };
        let outcome = match &tool.executor {
            Executor::Core(body) => body.run(&args, &run).await,
            Executor::Remote(remote) => {
                let call = RemoteCall {
                    args: args.clone(),
                    context: &run.context,
                    signal: invocation.signal.clone(),
                    opened_path: None,
                };
                match self.ports.tools.call(remote, call, &run).await {
                    Ok(answer) => {
                        if let Some(usage) = &answer.usage {
                            charge(&run, usage);
                        }
                        Ok(Answer {
                            content: answer.content,
                            structured: answer.structured,
                            meta: answer.meta,
                            view: answer.view,
                        })
                    }
                    Err(RemoteFailure::Failed(content)) => Err(Failure::Content(content)),
                    Err(RemoteFailure::Lost(words)) => Err(Failure::Lost(words)),
                }
            }
        };
        let settled = match outcome {
            Ok(answer) => {
                let content = self.whole_structured(&tool, &answer, &run);
                let settled = self.answered(invocation, &tool, Answer { content, ..answer });
                if !settled.is_error {
                    for path in &run.held().wrote {
                        self.memory.changed(Path::new(path));
                    }
                }
                settled
            }
            Err(Failure::Lost(words)) => Settled {
                outcome: ToolOutcome::Unknown,
                ..failed(words)
            },
            Err(_) if invocation.signal.is_cancelled() => Settled {
                outcome: ToolOutcome::Cancelled,
                ..failed("cancelled by the person")
            },
            Err(Failure::Content(content)) => Settled {
                content,
                ..failed("")
            },
        };
        let kept = std::mem::take(&mut *run.held());
        self.settle(invocation, settled, Some(kept))
    }

    /// A call under another is recorded before anything else of it
    /// happens; a call of a turn was prepared by its turn. The tool is
    /// absent for a name that named none.
    fn prepare_under(
        &self,
        invocation: &Invocation,
        name: &str,
        arguments_text: &str,
        tool: Option<&Tool>,
    ) {
        let Some(under) = &invocation.under else {
            return;
        };
        let mut chain = invocation.chain();
        if let Some(tool) = tool {
            chain.extend(tool.chain.iter().cloned());
        }
        self.append_call(
            invocation,
            EntryBody::CallPrepared {
                call_id: invocation.id.clone(),
                turn: invocation.turn.clone(),
                under: Some(under.clone()),
                name: name.to_string(),
                arguments: arguments_text.to_string(),
                context: context_of(invocation, chain),
                pin: tool.and_then(|t| t.capability.as_ref().map(|c| c.pin.clone())),
                label: tool.and_then(|t| t.label.clone()),
            },
            CORE,
            true,
        );
    }

    /// A call by a name that resolves to no tool the caller can call: it
    /// is recorded with its refusal.
    pub(crate) fn refuse_call(
        &self,
        invocation: &Invocation,
        name: &str,
        arguments_text: &str,
        refusal: String,
    ) -> Settled {
        self.prepare_under(invocation, name, arguments_text, None);
        self.settle(invocation, failed(refusal), None)
    }

    /// Records how a call ended: a call of a turn in the conversation's
    /// tree, a call under another beside it.
    pub(crate) fn settle(
        &self,
        invocation: &Invocation,
        settled: Settled,
        kept: Option<Kept>,
    ) -> Settled {
        let kept = kept.unwrap_or_default();
        if let Some(under) = &invocation.under {
            self.append_call(
                invocation,
                EntryBody::ToolResult {
                    parent: None,
                    turn: invocation.turn.clone(),
                    call_id: invocation.id.clone(),
                    under: Some(under.clone()),
                    content: settled.content.clone(),
                    structured: settled.structured.clone(),
                    meta: settled.meta.clone(),
                    is_error: settled.is_error,
                    outcome: settled.outcome,
                    view: settled.view.clone(),
                    wrote: (!kept.wrote.is_empty()).then_some(kept.wrote),
                    read: (!kept.read.is_empty()).then_some(kept.read),
                    usage: kept.usage,
                },
                CORE,
                true,
            );
            return settled;
        }
        let lock = self.tree_lock(&invocation.session);
        let _held = lock.lock().unwrap_or_else(|e| e.into_inner());
        let parent = self.ports.sessions.leaf(&invocation.session).ok().flatten();
        self.append_call(
            invocation,
            EntryBody::ToolResult {
                parent: Some(parent),
                turn: invocation.turn.clone(),
                call_id: invocation.id.clone(),
                under: None,
                content: settled.content.clone(),
                structured: settled.structured.clone(),
                meta: settled.meta.clone(),
                is_error: settled.is_error,
                outcome: settled.outcome,
                view: settled.view.clone(),
                wrote: (!kept.wrote.is_empty()).then_some(kept.wrote),
                read: (!kept.read.is_empty()).then_some(kept.read),
                usage: kept.usage,
            },
            CORE,
            true,
        );
        settled
    }

    /// An answer's content, with its structured object kept whole as a
    /// file when the model reads the result and reads that object cut: an
    /// answer that carries no text and a structured object past
    /// `STRUCTURED_CHARS`.
    fn whole_structured(&self, tool: &Tool, answer: &Answer, run: &ToolRun) -> Vec<Content> {
        let Some(structured) = &answer.structured else {
            return answer.content.clone();
        };
        if answer
            .content
            .iter()
            .any(|p| matches!(p, Content::Text { .. }))
        {
            return answer.content.clone();
        }
        let json = js::stringify(&Value::Object(structured.clone()));
        if js::length(&json) <= STRUCTURED_CHARS {
            return answer.content.clone();
        }
        let mut content = answer.content.clone();
        match run.spill(
            json.as_bytes(),
            &format!("{}.json", tool.definition.name),
            "application/json",
        ) {
            Ok(part) => content.push(part),
            Err(e) => self.log(
                "turn",
                LogLevel::Warn,
                &format!(
                    "{}: a structured result was not kept whole: {e}",
                    run.session
                ),
            ),
        }
        content
    }

    /// What a body answered, checked against the tool's declared output,
    /// with every asset it names held for the call's session.
    fn answered(&self, invocation: &Invocation, tool: &Tool, answer: Answer) -> Settled {
        let who = tool.source.as_deref().unwrap_or(&invocation.app);
        if let Some(output) = tool.declared.as_ref().and_then(|d| d.output.as_ref()) {
            let Some(structured) = &answer.structured else {
                return failed(format!(
                    "refused: {who} answered no structured result, and {} declares one",
                    tool.definition.name
                ));
            };
            if let Some(problem) =
                schema_problem(output, &Value::Object(structured.clone()), "the result")
            {
                return failed(format!(
                    "refused: {who} answered a result its schema does not allow: {problem}"
                ));
            }
        }
        if let Some(refusal) = self.keep_assets(invocation, tool, &answer.content) {
            return failed(refusal);
        }
        Settled {
            content: answer.content,
            structured: answer.structured,
            meta: answer.meta,
            is_error: false,
            outcome: ToolOutcome::Completed,
            view: answer.view,
        }
    }

    /// References every asset an answer names for the call's session; an
    /// asset that neither the tool's app nor the session holds is refused.
    fn keep_assets(
        &self,
        invocation: &Invocation,
        tool: &Tool,
        content: &[Content],
    ) -> Option<String> {
        let outlet = &self.ports.outlet;
        let owner = AssetOwner {
            kind: AssetOwnerKind::Session,
            id: invocation.session.clone(),
        };
        let provider = AssetOwner {
            kind: AssetOwnerKind::App,
            id: tool
                .source
                .clone()
                .unwrap_or_else(|| invocation.app.clone()),
        };
        for part in content {
            let Content::Asset { asset, name, .. } = part else {
                continue;
            };
            if outlet.held(asset, &owner) {
                continue;
            }
            let refused = || {
                format!(
                    "refused: {} answered the asset {asset}, which it does not hold",
                    tool.definition.name
                )
            };
            let Some(held) = outlet.asset(asset) else {
                return Some(refused());
            };
            if !outlet.held(asset, &provider) {
                return Some(refused());
            }
            let kept = outlet.read(asset).and_then(|bytes| {
                outlet.publish(&bytes, &held.media_type, &owner, name.as_deref())
            });
            if let Err(e) = kept {
                return Some(e);
            }
        }
        None
    }
}

/// Records model tokens a body spent, against the turn's budget.
fn charge(run: &ToolRun, usage: &Usage) {
    let mut kept = run.held();
    let total = kept.usage.get_or_insert(Usage {
        input: 0,
        output: 0,
        estimated: None,
    });
    total.input += usage.input;
    total.output += usage.output;
}
