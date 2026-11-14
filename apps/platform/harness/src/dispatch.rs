//! The dispatcher: the one path every tool call takes, whoever makes it.
//! A call is an invocation: its id, the call it runs under, the app whose
//! conversation it belongs to, whose level applies, the app whose view of
//! the catalogue names its tool, the chain of principals it went through,
//! its depth, and the conversation it runs for. The input is checked
//! against the tool's schema, consent is had at the level of the
//! conversation's app, the call is recorded in its session, the body runs
//! on its executor, and the answer is checked against the declared
//! output; the assets it answers reach the session, and the model tokens
//! its body spent stay on its result, where the running turn's budget
//! counts them.
//!
//! A call inside another call keeps that call's conversation and level,
//! and its cancel follows the outer one. Its entries carry the call it
//! runs under and no tree parent. Every hop counts towards the depth, a
//! cycle included, and a call at depth three is refused. A call made in a
//! running turn climbs the ladder there; any other call has the consent of
//! an act outside a turn.

use std::collections::{HashMap, HashSet};
use std::future::Future;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::SystemTime;

use ports::contract::app::ToolVisibility;
use ports::contract::asset::{AssetOwner, AssetOwnerKind};
use ports::contract::authority::PermissionLevel;
use ports::contract::events::PlatformEvent;
use ports::contract::harness::{CapabilityEntry, CapabilityState};
use ports::contract::principal::{CallContext, Origin, PrincipalRef};
use ports::contract::session::{
    Ask, AskFacts, AskKind, AskOption, AskOutcome, Content, CoreAskKind, Decision, DecisionBy,
    EntryBody, Executor as CallExecutor, SessionRoot, StopReason, Structured, ToolOutcome, Usage,
    ViewRef,
};
use ports::models::Card;
use ports::policy::{
    Activation, Gate, GateInput, Kept as KeptFacts, OpenAsk, OutsideCard, OutsideInput,
    ViolationInput,
};
use ports::sessions::AppendOptions;
use ports::tools::{ElicitAnswer, ElicitForm, RemoteCall, RemoteFailure, RemoteRun, RemoteTool};
use ports::{CancellationToken, LogLevel, async_trait};
use serde_json::{Map, Value};
use toolkit::ids::short_id;
use toolkit::js;
use toolkit::schema_text::declaration_of;
use toolkit::schemas::schema_problem;

use crate::Harness;
use crate::projection::{STRUCTURED_CHARS, tool_result_text};
use crate::tools::{Answer, Args, Executor, Failure, Tool};
use toolkit::tokens::tokens_of;

const CORE: PrincipalRef = PrincipalRef::Core;

/// A call at this depth is refused.
const MAX_DEPTH: u32 = 3;

/// The tokens the result of a call outside a running turn may take.
const OUTSIDE_ROOM_TOKENS: u64 = 1_000;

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
    /// The card the turn's requests run on, whose provider counts the
    /// tokens of a result.
    pub card: Card,
    /// The tokens one call's result may take in the window, as the turn
    /// set it before its calls ran.
    room: AtomicU64,
    roots: Mutex<Vec<SessionRoot>>,
    /// The folder bash starts in, where it is not the workspace.
    start: Mutex<Option<PathBuf>>,
    /// The paths the session had read when the turn began.
    read_before: HashSet<String>,
    /// The paths this turn's calls read before their results are durable.
    read: Mutex<HashSet<String>>,
    /// Why the platform ended the turn, when it ended it for a change of
    /// its app.
    stop_with: Arc<Mutex<Option<StopReason>>>,
    /// The place of the index the turn's searches read in.
    place: Option<String>,
    /// When the turn began, or went on after a restart.
    began: SystemTime,
}

impl TurnScope {
    pub fn new(
        turn: String,
        origin: Origin,
        card: Card,
        roots: Vec<SessionRoot>,
        start: Option<PathBuf>,
        read_before: HashSet<String>,
        stop_with: Arc<Mutex<Option<StopReason>>>,
    ) -> TurnScope {
        TurnScope {
            turn,
            origin,
            card,
            room: AtomicU64::new(OUTSIDE_ROOM_TOKENS),
            roots: Mutex::new(roots),
            start: Mutex::new(start),
            read_before,
            read: Mutex::new(HashSet::new()),
            stop_with,
            place: None,
            began: SystemTime::now(),
        }
    }

    /// The same scope, its searches in one place of the index.
    pub fn searching(mut self, place: Option<String>) -> TurnScope {
        self.place = place;
        self
    }

    pub fn roots(&self) -> Vec<SessionRoot> {
        self.roots.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    fn start(&self) -> Option<PathBuf> {
        self.start.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    pub fn set_roots(&self, roots: Vec<SessionRoot>, start: Option<PathBuf>) {
        *self.roots.lock().unwrap_or_else(|e| e.into_inner()) = roots;
        *self.start.lock().unwrap_or_else(|e| e.into_inner()) = start;
    }

    pub fn room(&self) -> u64 {
        self.room.load(Ordering::Relaxed)
    }

    pub fn set_room(&self, tokens: u64) {
        self.room.store(tokens, Ordering::Relaxed);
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

    /// The words of a call the turn's stop cancelled.
    fn cancelled(&self) -> String {
        match *self.stop_with.lock().unwrap_or_else(|e| e.into_inner()) {
            Some(StopReason::AppUpdate) => "cancelled: the app was updated".into(),
            Some(StopReason::AppDisabled) => "cancelled: the app was disabled".into(),
            _ => "cancelled by the person".into(),
        }
    }
}

/// The scopes of the running turns, by session, the calls that wait for
/// their session's next turn, and the invocations whose bodies run now,
/// each with the chain its body runs with, so a call made inside one finds
/// it.
#[derive(Default)]
pub struct Calls {
    scopes: Mutex<HashMap<String, Arc<TurnScope>>>,
    awaiting: Mutex<HashMap<String, Vec<tokio::sync::oneshot::Sender<()>>>>,
    running: Mutex<HashMap<String, (Invocation, Vec<PrincipalRef>)>>,
}

/// Told when a call starts and stops waiting on its consent, which may be
/// a card the person answers.
pub type Hold = Arc<dyn Fn(bool) + Send + Sync>;

/// The conversation a call runs for, and the turn its entries belong to.
#[derive(Debug, Clone)]
pub struct CallSession {
    pub id: String,
    pub turn: String,
    pub authority_session: String,
}

/// One call: a root of a conversation's turn at its app's level, a call
/// made under another, or an app's call outside any conversation.
#[derive(Clone)]
pub struct Invocation {
    pub id: String,
    /// The call this one runs under; none for a root.
    pub under: Option<String>,
    /// The app of the conversation, or the app acting outside any: its
    /// level and its grants apply.
    pub app: String,
    /// The app whose view of the catalogue names the tool, and whose
    /// principal the body acts as.
    pub caller: String,
    /// The principals the call went through to reach its caller.
    pub chain: Vec<PrincipalRef>,
    pub depth: u32,
    pub origin: Origin,
    pub session: Option<CallSession>,
    pub signal: CancellationToken,
    /// The person's act that made the call.
    pub activation: Option<Activation>,
    /// Whether a person's act started the call's tree and only apps' own
    /// code, no agent, made each call on its way.
    pub pressed: bool,
    /// The consent fact the person accepted on the app's enable card that
    /// covers this call, which then runs at every level. A call made
    /// inside it does not inherit it.
    pub given: Option<String>,
    /// The path of the opened file the calling view shows, which a call of
    /// its app's MCP server carries. A call made inside it does not
    /// inherit it.
    pub opened_path: Option<String>,
    pub on_hold: Option<Hold>,
}

/// The context a body runs with: the caller acts, along the chain.
pub fn context_of(invocation: &Invocation, chain: Vec<PrincipalRef>) -> CallContext {
    let session = invocation.session.as_ref();
    CallContext {
        principal: PrincipalRef::App {
            id: invocation.caller.clone(),
        },
        origin: invocation.origin,
        chain,
        session: session.map(|s| s.id.clone()),
        turn: session.map(|s| s.turn.clone()),
        call: Some(invocation.id.clone()),
        authority_session: session.map(|s| s.authority_session.clone()),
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

impl Settled {
    /// The words of a settled call: its text parts, one to a line.
    pub fn words(&self) -> String {
        self.content
            .iter()
            .map(|part| match part {
                Content::Text { text } => text.as_str(),
                _ => "",
            })
            .collect::<Vec<_>>()
            .join("\n")
    }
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

/// Whether a call may reach a tool as its source shows it. A call a
/// person's act started reaches the tools shown to `person`. A call of the
/// source's own screens reaches the tools shown to the app: one a view of
/// the source made, or one a window makes as the source itself. Every
/// other call reaches the tools shown to agents.
fn visible_to(entry: &CapabilityEntry, invocation: &Invocation) -> bool {
    let Some(visibility) = &entry.visibility else {
        return true;
    };
    if invocation.pressed && visibility.contains(&ToolVisibility::Person) {
        return true;
    }
    let from_screens = invocation
        .chain
        .iter()
        .any(|p| matches!(p, PrincipalRef::View { id, .. } if *id == entry.source))
        || (invocation.caller == entry.source && invocation.origin == Origin::Surface);
    visibility.contains(if from_screens {
        &ToolVisibility::App
    } else {
        &ToolVisibility::Model
    })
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

/// How far an allowance of what a fenced command was kept from reaches.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Allowance {
    /// The command alone: a host while it runs, or its next run.
    Once,
    /// A grant of the person's on the folder, which the later commands of
    /// the conversation reach as a root, or those of every conversation
    /// where it lasts.
    Grant { lasting: bool },
    /// The later commands of the conversation, as the review or the level
    /// allows them.
    Conversation,
}

/// What a fenced command was kept from, decided.
pub enum Violation {
    Allowed {
        decided_by: DecisionBy,
        allowance: Allowance,
    },
    Refused(String),
}

/// What one call runs with. A call outside any conversation runs only a
/// remote body, and leaves the session, the turn and the authority
/// session empty.
pub struct ToolRun {
    pub context: CallContext,
    pub call: String,
    pub roots: Vec<SessionRoot>,
    pub signal: CancellationToken,
    /// The tokens the call's result may take in the window; output caps
    /// scale to it.
    pub room: u64,
    /// The app the call runs for.
    pub app: String,
    pub session: String,
    pub turn: String,
    pub authority_session: String,
    /// The folder a shell command starts in.
    pub cwd: PathBuf,
    harness: Arc<Harness>,
    invocation: Invocation,
    scope: Option<Arc<TurnScope>>,
    /// Whom the call's assets are held for, the one it keeps its own
    /// captures under first.
    owners: Vec<AssetOwner>,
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
        self.owners[0].clone()
    }

    fn held(&self) -> std::sync::MutexGuard<'_, Kept> {
        self.kept.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn harness(&self) -> &Arc<Harness> {
        &self.harness
    }

    /// The name of the tool the call runs.
    pub fn tool_name(&self) -> &str {
        &self.tool_name
    }

    /// The deny-read set: folders no tool reads or walks.
    pub fn deny_read(&self) -> &[PathBuf] {
        &self.harness.config.deny_read
    }

    /// The level of the call's app as it is now.
    pub fn level(&self) -> PermissionLevel {
        self.harness.ports.policy.level(&self.app)
    }

    /// The place of the index the person chose for the conversation's
    /// searches.
    pub fn search_place(&self) -> Option<&str> {
        self.scope.as_ref().and_then(|scope| scope.place.as_deref())
    }

    fn origin(&self) -> Origin {
        self.scope
            .as_ref()
            .map_or(self.invocation.origin, |s| s.origin)
    }

    /// A snapshot of the call's output so far, for the windows of its
    /// conversation.
    pub fn progress(&self, output: &str) {
        let Some(session) = &self.invocation.session else {
            return;
        };
        self.harness.ports.outlet.emit(PlatformEvent::RunOutput {
            session: session.id.clone(),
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
        self.scope.as_ref().is_some_and(|s| s.has_read(path))
    }

    pub fn mark_read(&self, path: &str) {
        if let Some(scope) = &self.scope {
            scope.mark_read(path);
        }
        self.held().read.push(path.to_string());
    }

    /// When the call's turn began; none for a call outside a turn.
    pub fn turn_began(&self) -> Option<SystemTime> {
        self.scope.as_ref().map(|s| s.began)
    }

    /// Records a path the call changed.
    pub fn wrote(&self, path: &str) {
        self.held().wrote.push(path.to_string());
    }

    /// The text of a file through the reader an app's backend offers for
    /// its extension, as a call under this one; none when no reader serves
    /// it.
    pub async fn convert(
        &self,
        extension: &str,
        name: &str,
        bytes: &[u8],
    ) -> Result<Option<String>, String> {
        let tools = self.harness.ports.tools.clone();
        let Some((reader, format)) = tools.reader_for(&self.app, extension) else {
            return Ok(None);
        };
        let Some(under) = self
            .harness
            .nested(&self.call, &reader, self.invocation.origin)?
        else {
            return Ok(None);
        };
        let mut chain = self.context.chain.clone();
        chain.push(PrincipalRef::App { id: reader.clone() });
        let signal = under.signal.clone();
        let text = self
            .harness
            .hold_call(&under, chain, |context| async move {
                tools
                    .read_with(&reader, &format, extension, name, bytes, &context, signal)
                    .await
            })
            .await?;
        Ok(Some(text))
    }

    /// Keeps the previous version of a file under a memory root before it
    /// changes; nothing happens elsewhere.
    pub fn keep_previous(&self, path: &Path) -> Result<(), String> {
        self.harness.memory.keep_previous(path)
    }

    /// Asks the person a question on a card and waits for the answer.
    pub async fn question(&self, question: &str, choices: &[String]) -> QuestionAnswer {
        let Some(scope) = self
            .scope
            .as_ref()
            .filter(|_| self.invocation.session.is_some())
        else {
            return QuestionAnswer::Nobody;
        };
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
                    .restore(open, scope.origin, self.signal.clone())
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
                        chain: self.invocation.chain.clone(),
                        facts: AskFacts {
                            question: Some(question.to_string()),
                            ..AskFacts::default()
                        },
                        options: options.clone(),
                        origin: scope.origin,
                        deadline: None,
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
        let Some(session) = &self.invocation.session else {
            return false;
        };
        self.harness
            .ports
            .sessions
            .summary(&session.authority_session)
            .ok()
            .flatten()
            .is_some_and(|s| matches!(s.started_by, Some(PrincipalRef::App { .. })))
    }

    /// Decides what a fenced command that `tool` started was kept from, and
    /// records the decision in the call's session. Only a command asks, and
    /// a command runs only inside a conversation.
    pub async fn violation(&self, tool: &str, kept: KeptFacts) -> Violation {
        let origin = self.origin();
        let gate = self
            .harness
            .ports
            .policy
            .violation(
                ViolationInput {
                    tool: tool.to_string(),
                    app: self.app.clone(),
                    session: self.session.clone(),
                    authority_session: self.authority_session.clone(),
                    turn: self.turn.clone(),
                    call_id: self.call.clone(),
                    origin,
                    signal: self.signal.clone(),
                },
                kept,
            )
            .await;
        self.harness
            .record_decision(&self.invocation, &gate, origin);
        match gate {
            Gate::Run(allowed) => Violation::Allowed {
                decided_by: allowed.decided_by,
                allowance: match &allowed.grant {
                    Some(grant) => Allowance::Grant {
                        lasting: grant.session.is_none(),
                    },
                    None if allowed.decided_by == DecisionBy::Person => Allowance::Once,
                    None => Allowance::Conversation,
                },
            },
            Gate::Refused(refused) => Violation::Refused(refused.reason),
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

    /// In a running turn the card docks in its conversation; a call
    /// outside one raises it over the window.
    async fn elicit(&self, form: ElicitForm) -> ElicitAnswer {
        if self.started_by_app() {
            return ElicitAnswer::Cancel;
        }
        let principal = PrincipalRef::App {
            id: self.app.clone(),
        };
        let facts = AskFacts {
            text: Some(form.message),
            schema: Some(form.schema),
            tool: Some(self.tool_name.clone()),
            title: Some(self.tool_title.clone()),
            source: self.tool_source.clone(),
            source_name: self.tool_source_name.clone(),
            ..AskFacts::default()
        };
        let options = vec![AskOption {
            id: "yes".into(),
            label: "Send".into(),
            pick: None,
            grant: None,
        }];
        let policy = &self.harness.ports.policy;
        let resolution = match (&self.invocation.session, &self.scope) {
            (Some(_), Some(scope)) => {
                policy
                    .ask(OpenAsk {
                        session: self.session.clone(),
                        authority_session: self.authority_session.clone(),
                        turn: self.turn.clone(),
                        call_id: self.call.clone(),
                        kind: AskKind::Core(CoreAskKind::Elicitation),
                        principal,
                        chain: self.invocation.chain.clone(),
                        facts,
                        options,
                        origin: scope.origin,
                        deadline: None,
                        signal: self.signal.clone(),
                    })
                    .await
            }
            _ => {
                policy
                    .ask_outside(OutsideCard {
                        kind: AskKind::Core(CoreAskKind::Elicitation),
                        principal,
                        chain: self.invocation.chain.clone(),
                        facts,
                        options,
                        deadline: None,
                        signal: self.signal.clone(),
                    })
                    .await
            }
        };
        if resolution.outcome != AskOutcome::Answered {
            return ElicitAnswer::Cancel;
        }
        match (resolution.allow, resolution.content) {
            (true, Some(content)) => ElicitAnswer::Accept(content),
            _ => ElicitAnswer::Decline,
        }
    }
}

/// Takes an invocation out of the running ones when its body ends, however
/// it ends.
struct Running<'a> {
    calls: &'a Calls,
    id: String,
}

impl Drop for Running<'_> {
    fn drop(&mut self) {
        self.calls
            .running
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(&self.id);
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
            let woke = tokio::select! {
                _ = woken => true,
                () = signal.cancelled() => false,
            };
            if !woke {
                // This wait's wake, and any other whose wait ended, go.
                let mut awaiting = self
                    .calls
                    .awaiting
                    .lock()
                    .unwrap_or_else(|e| e.into_inner());
                if let Some(wakes) = awaiting.get_mut(session) {
                    wakes.retain(|wake| !wake.is_closed());
                    if wakes.is_empty() {
                        awaiting.remove(session);
                    }
                }
                return None;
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
        let session = invocation.session.as_ref()?;
        self.calls
            .scopes
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(&session.id)
            .filter(|s| s.turn == session.turn)
            .cloned()
    }

    /// Whether a running call holds the id.
    fn held_id(&self, id: &str) -> bool {
        self.calls
            .running
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .contains_key(id)
    }

    /// A call id in a conversation that no running call holds and its log
    /// names nowhere; a log that cannot mint one fails it.
    pub fn call_id(&self, session: &str) -> Result<String, String> {
        loop {
            let id = self.ports.sessions.mint_id(session)?;
            if !self.held_id(&id) {
                return Ok(id);
            }
        }
    }

    /// A call id outside any conversation that no running call holds.
    fn root_id(&self) -> String {
        loop {
            let id = short_id();
            if !self.held_id(&id) {
                return id;
            }
        }
    }

    /// A call an app makes outside any conversation and any call: the root
    /// of its own tree, acting as the app.
    pub fn root(&self, app: &str, origin: Origin, signal: CancellationToken) -> Invocation {
        Invocation {
            id: self.root_id(),
            under: None,
            app: app.to_string(),
            caller: app.to_string(),
            chain: vec![PrincipalRef::App {
                id: app.to_string(),
            }],
            depth: 0,
            origin,
            session: None,
            signal,
            activation: None,
            pressed: false,
            given: None,
            opened_path: None,
            on_hold: None,
        }
    }

    /// A call made inside a running one: a tool body's or a reader's. It
    /// keeps that call's conversation and level; its signal is a child of
    /// the outer call's, so it is cancelled with the outer call or on its
    /// own. None when no such call runs now.
    pub fn nested(
        &self,
        under: &str,
        caller: &str,
        origin: Origin,
    ) -> Result<Option<Invocation>, String> {
        let Some((outer, chain)) = self
            .calls
            .running
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(under)
            .cloned()
        else {
            return Ok(None);
        };
        let id = match &outer.session {
            Some(session) => self.call_id(&session.id)?,
            None => self.root_id(),
        };
        Ok(Some(Invocation {
            id,
            under: Some(under.to_string()),
            app: outer.app.clone(),
            caller: caller.to_string(),
            chain,
            depth: outer.depth + 1,
            origin,
            session: outer.session.clone(),
            signal: outer.signal.child_token(),
            activation: None,
            pressed: outer.pressed,
            given: None,
            opened_path: None,
            on_hold: None,
        }))
    }

    /// Runs work that is not a tool call of its own, such as a reader, as
    /// an invocation that the calls it makes run under.
    pub async fn hold_call<T, F>(
        &self,
        invocation: &Invocation,
        chain: Vec<PrincipalRef>,
        work: impl FnOnce(CallContext) -> F,
    ) -> T
    where
        F: Future<Output = T>,
    {
        let context = context_of(invocation, chain.clone());
        let _running = self.enter_running(invocation, chain);
        work(context).await
    }

    fn enter_running(&self, invocation: &Invocation, chain: Vec<PrincipalRef>) -> Running<'_> {
        self.calls
            .running
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(invocation.id.clone(), (invocation.clone(), chain));
        Running {
            calls: &self.calls,
            id: invocation.id.clone(),
        }
    }

    /// The tool a name stands for in the caller's view of the catalogue,
    /// or the refusal in words. A tool in a package that is not installed
    /// is offered to the person in the conversation.
    pub(crate) fn resolve(&self, invocation: &Invocation, name: &str) -> Result<Arc<Tool>, String> {
        let entry = self
            .ports
            .capabilities
            .resolve(&invocation.caller, name)
            .filter(|e| visible_to(e, invocation))
            .ok_or_else(|| format!("refused: there is no tool named \"{name}\""))?;
        let caller_name = self
            .ports
            .agents
            .manifest(&invocation.caller)
            .map_or_else(|| invocation.caller.clone(), |m| m.name);
        if let Some(refusal) = entry_refusal(&entry, &caller_name) {
            if entry.state == CapabilityState::Listed
                && let Some(session) = &invocation.session
            {
                self.ports.outlet.emit(PlatformEvent::Suggestion {
                    session: session.id.clone(),
                    turn: session.turn.clone(),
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

    /// The app or connector a name's tool comes from in the caller's view
    /// of the catalogue, or the refusal in words.
    pub fn source_of(&self, invocation: &Invocation, name: &str) -> Result<Option<String>, String> {
        self.resolve(invocation, name)
            .map(|tool| tool.source.clone())
    }

    /// A call by the name the caller's view of the catalogue gives its
    /// tool; a name that resolves to no tool it can call is refused.
    pub async fn call_named(&self, invocation: &Invocation, name: &str, args: Args) -> Settled {
        let text = js::stringify(&Value::Object(args.clone()));
        match self.resolve(invocation, name) {
            Ok(tool) => self.call(invocation, tool, args, &text, None).await,
            Err(refusal) => self.refuse_call(invocation, name, &text, refusal),
        }
    }

    /// One call of a tool whose body runs outside the harness, as the
    /// tool itself.
    pub async fn call_remote(
        &self,
        invocation: &Invocation,
        tool: RemoteTool,
        args: Args,
    ) -> Settled {
        let text = js::stringify(&Value::Object(args.clone()));
        self.call(invocation, Arc::new(Tool::remote(tool)), args, &text, None)
            .await
    }

    /// Appends one entry of a call to its session; a call outside any
    /// conversation records nothing.
    fn append_call(&self, invocation: &Invocation, body: EntryBody, by: PrincipalRef, fsync: bool) {
        let Some(session) = &invocation.session else {
            return;
        };
        let origin = self
            .scope_of(invocation)
            .map_or(invocation.origin, |s| s.origin);
        match self
            .ports
            .sessions
            .append(&session.id, body, AppendOptions { by, origin, fsync })
        {
            Ok(entry) => self.emit_entry(entry),
            Err(e) => self.log(
                "turn",
                LogLevel::Error,
                &format!(
                    "{}: an entry of call {} was not written: {e}",
                    session.id, invocation.id
                ),
            ),
        }
    }

    /// Records a decision that was not silent in the call's session.
    fn record_decision(&self, invocation: &Invocation, gate: &Gate, origin: Origin) {
        let Some(session) = &invocation.session else {
            return;
        };
        let (decided_by, body, by) = match gate {
            Gate::Run(allowed) => (
                allowed.decided_by,
                EntryBody::ConsentDecision {
                    turn: session.turn.clone(),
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
                    turn: session.turn.clone(),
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
            &session.id,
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
                &format!("{}: a consent decision was not written: {e}", session.id),
            ),
        }
    }

    /// The names of the apps a call went through after the conversation's
    /// app, each once.
    fn via(&self, invocation: &Invocation) -> Vec<String> {
        let mut names: Vec<String> = Vec::new();
        for principal in invocation.chain.iter().skip(1) {
            let PrincipalRef::App { id } = principal else {
                continue;
            };
            let name = self
                .ports
                .agents
                .manifest(id)
                .map_or_else(|| id.clone(), |m| m.name);
            if !names.contains(&name) {
                names.push(name);
            }
        }
        names
    }

    /// The words of a cancelled call: the outer call's, when that call
    /// cancelled it, or the turn's, when its stop reached the call.
    fn cancelled_words(&self, invocation: &Invocation, scope: Option<&TurnScope>) -> String {
        let outer_runs = invocation.under.as_ref().is_some_and(|under| {
            self.calls
                .running
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .get(under)
                .is_some_and(|(outer, _)| !outer.signal.is_cancelled())
        });
        if outer_runs {
            return "cancelled by the call it ran under".into();
        }
        scope.map_or_else(|| "cancelled".into(), TurnScope::cancelled)
    }

    /// Whom a call's assets are held for: its session, and the app whose
    /// backend made the call or that acts outside any conversation.
    fn owners_of(invocation: &Invocation) -> Vec<AssetOwner> {
        let caller = AssetOwner {
            kind: AssetOwnerKind::App,
            id: invocation.caller.clone(),
        };
        let Some(session) = &invocation.session else {
            return vec![caller];
        };
        let session = AssetOwner {
            kind: AssetOwnerKind::Session,
            id: session.id.clone(),
        };
        if invocation.origin == Origin::App {
            vec![session, caller]
        } else {
            vec![session]
        }
    }

    /// One call on its whole path. A call under another is prepared here;
    /// a root call of a turn was prepared by its turn with the rest of its
    /// batch. `restore` is the card the log holds open for the call on a
    /// resumed turn.
    pub(crate) async fn call(
        &self,
        invocation: &Invocation,
        tool: Arc<Tool>,
        args: Args,
        arguments_text: &str,
        restore: Option<Ask>,
    ) -> Settled {
        let mut chain = invocation.chain.clone();
        chain.extend(tool.chain.iter().cloned());
        let context = context_of(invocation, chain.clone());
        let scope = self.scope_of(invocation);
        self.prepare_under(
            invocation,
            &tool.definition.name,
            arguments_text,
            Some(&tool),
        );
        if invocation.signal.is_cancelled() {
            return self.settle(invocation, skipped(), None);
        }
        if invocation.depth >= MAX_DEPTH {
            return self.settle(
                invocation,
                failed(format!(
                    "refused: a call inside other calls stops at depth {MAX_DEPTH}"
                )),
                None,
            );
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

        let roots = scope.as_ref().map(|s| s.roots()).unwrap_or_default();
        let origin = scope.as_ref().map_or(invocation.origin, |s| s.origin);
        if let Some(hold) = &invocation.on_hold {
            hold(true);
        }
        let gate = match (&scope, &invocation.session) {
            (Some(scope), Some(session)) => {
                self.ports
                    .policy
                    .gate(GateInput {
                        tool: tool.facts(),
                        target: tool.target(&args, &roots),
                        args: args.clone(),
                        arguments_text: arguments_text.to_string(),
                        app: invocation.app.clone(),
                        session: session.id.clone(),
                        authority_session: session.authority_session.clone(),
                        turn: session.turn.clone(),
                        call_id: invocation.id.clone(),
                        origin: scope.origin,
                        roots: roots.clone(),
                        chain: chain.clone(),
                        via: self.via(invocation),
                        activation: invocation.activation.clone(),
                        signal: invocation.signal.clone(),
                        restore: restore.clone(),
                    })
                    .await
            }
            _ => {
                self.ports
                    .policy
                    .outside(OutsideInput {
                        tool: tool.facts(),
                        arguments_text: arguments_text.to_string(),
                        app: invocation.app.clone(),
                        chain: chain.clone(),
                        via: self.via(invocation),
                        activation: invocation.activation.clone(),
                        given: invocation.given.clone(),
                        signal: invocation.signal.clone(),
                    })
                    .await
            }
        };
        if let Some(hold) = &invocation.on_hold {
            hold(false);
        }
        self.record_decision(invocation, &gate, origin);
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
        if let Some(session) = &invocation.session {
            self.append_call(
                invocation,
                EntryBody::CallDispatched {
                    call_id: invocation.id.clone(),
                    turn: session.turn.clone(),
                    under: invocation.under.clone(),
                    executor,
                },
                CORE,
                true,
            );
        }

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
        let workspace = match self.roots.ensure_workspace(&invocation.app) {
            Ok(workspace) => workspace,
            Err(e) => return self.settle(invocation, failed(e.to_string()), None),
        };
        let cwd = scope.as_ref().and_then(|s| s.start()).unwrap_or(workspace);
        let session = invocation.session.clone();
        let run = ToolRun {
            call: invocation.id.clone(),
            roots: reach,
            signal: invocation.signal.clone(),
            room: scope.as_ref().map_or(OUTSIDE_ROOM_TOKENS, |s| s.room()),
            app: invocation.app.clone(),
            session: session.as_ref().map(|s| s.id.clone()).unwrap_or_default(),
            turn: session.as_ref().map(|s| s.turn.clone()).unwrap_or_default(),
            authority_session: session
                .as_ref()
                .map(|s| s.authority_session.clone())
                .unwrap_or_default(),
            cwd,
            harness: self.this(),
            invocation: invocation.clone(),
            scope: scope.clone(),
            owners: Harness::owners_of(invocation),
            kept: Mutex::new(Kept::default()),
            restore,
            tool_name: tool.definition.name.clone(),
            tool_title: tool.title.clone(),
            tool_source: tool.source.clone(),
            tool_source_name: tool.source_name.clone(),
            context,
        };
        let outcome = {
            let _running = self.enter_running(invocation, chain);
            match &tool.executor {
                Executor::Core(body) => body.run(&args, &run).await,
                Executor::Remote(remote) => {
                    let call = RemoteCall {
                        args: args.clone(),
                        context: &run.context,
                        signal: invocation.signal.clone(),
                        opened_path: invocation.opened_path.clone(),
                        pressed: invocation.pressed,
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
            }
        };
        let settled = match outcome {
            Ok(answer) => {
                let content = self.whole_structured(invocation, &tool, &answer, &run);
                let content = match scope.as_deref() {
                    Some(scope) if invocation.under.is_none() => {
                        self.fitted(content, &answer, scope, &run).await
                    }
                    _ => content,
                };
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
                ..failed(self.cancelled_words(invocation, scope.as_deref()))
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
        let (Some(under), Some(session)) = (&invocation.under, &invocation.session) else {
            return;
        };
        let mut chain = invocation.chain.clone();
        if let Some(tool) = tool {
            chain.extend(tool.chain.iter().cloned());
        }
        self.append_call(
            invocation,
            EntryBody::CallPrepared {
                call_id: invocation.id.clone(),
                turn: session.turn.clone(),
                under: Some(under.clone()),
                name: name.to_string(),
                arguments: arguments_text.to_string(),
                context: context_of(invocation, chain),
                pin: tool.and_then(|t| t.capability.as_ref().map(|c| c.pin.clone())),
                label: tool.and_then(|t| t.label.clone()),
                repaired: None,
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

    /// Records how a call ended in its session: a root call of a turn in
    /// the conversation's tree, a call under another beside it. A call
    /// outside any conversation records nothing.
    pub(crate) fn settle(
        &self,
        invocation: &Invocation,
        settled: Settled,
        kept: Option<Kept>,
    ) -> Settled {
        let Some(session) = &invocation.session else {
            return settled;
        };
        let kept = kept.unwrap_or_default();
        let body = |parent: Option<Option<String>>, under: Option<String>| EntryBody::ToolResult {
            parent,
            turn: session.turn.clone(),
            call_id: invocation.id.clone(),
            under,
            content: settled.content.clone(),
            structured: settled.structured.clone(),
            meta: settled.meta.clone(),
            is_error: settled.is_error,
            outcome: settled.outcome,
            view: settled.view.clone(),
            wrote: (!kept.wrote.is_empty()).then(|| kept.wrote.clone()),
            read: (!kept.read.is_empty()).then(|| kept.read.clone()),
            usage: kept.usage.clone(),
        };
        if let Some(under) = &invocation.under {
            self.append_call(invocation, body(None, Some(under.clone())), CORE, true);
            return settled;
        }
        let lock = self.tree_lock(&session.id);
        let _held = lock.lock().unwrap_or_else(|e| e.into_inner());
        let parent = self.ports.sessions.leaf(&session.id).ok().flatten();
        self.append_call(invocation, body(Some(parent), None), CORE, true);
        settled
    }

    /// The result of a call a turn's reply made, within the call's room: a
    /// text the card's provider, or else the estimator, counts over the
    /// room loses the lines in its middle, and the whole output is kept as
    /// an asset where the answer keeps none. Records the tokens the
    /// result's text takes. A call under another is not fitted: it answers
    /// the body that made it, such as a program, which reads its text as
    /// data.
    async fn fitted(
        &self,
        mut content: Vec<Content>,
        answer: &Answer,
        scope: &TurnScope,
        run: &ToolRun,
    ) -> Vec<Content> {
        let read = |content: &[Content]| tool_result_text(content, answer.structured.as_ref());
        let mut text = read(&content);
        let mut tokens = self.count(&scope.card, &text).await;
        let largest = content
            .iter()
            .enumerate()
            .filter_map(|(i, c)| match c {
                Content::Text { text } => Some((i, text.clone())),
                _ => None,
            })
            .max_by_key(|(_, text)| js::length(text));
        if tokens > run.room
            && let Some((at, whole)) = largest
        {
            let mut spilled = None;
            if !content.iter().any(|c| matches!(c, Content::Asset { .. })) {
                match run.spill(whole.as_bytes(), "output.txt", "text/plain") {
                    Ok(part) => {
                        if let Content::Asset { asset, .. } = &part {
                            spilled = Some(asset.clone());
                        }
                        content.push(part);
                    }
                    Err(e) => self.log(
                        "turn",
                        LogLevel::Warn,
                        &format!("{}: a cut result was not kept whole: {e}", run.session),
                    ),
                }
            }
            let mut over = tokens - run.room;
            for _ in 0..2 {
                let Content::Text { text: part } = &content[at] else {
                    break;
                };
                let rate = tokens as f64 / tokens_of(&text).max(1) as f64;
                let target = (tokens_of(part) as f64 - over as f64 / rate).max(0.0) as u64;
                content[at] = Content::Text {
                    text: middle_cut(&whole, target, spilled.as_deref()),
                };
                text = read(&content);
                tokens = self.count(&scope.card, &text).await;
                if tokens <= run.room {
                    break;
                }
                over = tokens - run.room;
            }
        }
        if !run.session.is_empty() {
            self.compaction
                .count_result(&run.session, &run.call, &text, tokens);
        }
        content
    }

    /// An answer's content, with its structured object kept whole as a
    /// file when the model reads the result and reads that object cut: a
    /// call of a turn whose answer carries no text and a structured object
    /// past `STRUCTURED_CHARS`.
    fn whole_structured(
        &self,
        invocation: &Invocation,
        tool: &Tool,
        answer: &Answer,
        run: &ToolRun,
    ) -> Vec<Content> {
        let Some(structured) = &answer.structured else {
            return answer.content.clone();
        };
        if invocation.under.is_some() || invocation.session.is_none() {
            return answer.content.clone();
        }
        if answer
            .content
            .iter()
            .any(|p| matches!(p, Content::Text { .. }))
        {
            return answer.content.clone();
        }
        let json = js::stringify(&Value::Object(structured.0.clone()));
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
    /// with every asset it names held for the call's owners.
    fn answered(&self, invocation: &Invocation, tool: &Tool, answer: Answer) -> Settled {
        let who = tool.source_name.as_deref().unwrap_or(&invocation.caller);
        if let Some(output) = tool.declared.as_ref().and_then(|d| d.output.as_ref()) {
            let Some(structured) = &answer.structured else {
                return failed(format!(
                    "refused: {who} answered no structured result, and {} declares one",
                    tool.definition.name
                ));
            };
            if let Some(problem) =
                schema_problem(output, &Value::Object(structured.0.clone()), "the result")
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

    /// References every asset an answer names for the call's owners; an
    /// asset that neither the tool's app nor an owner holds is refused.
    fn keep_assets(
        &self,
        invocation: &Invocation,
        tool: &Tool,
        content: &[Content],
    ) -> Option<String> {
        let outlet = &self.ports.outlet;
        let owners = Harness::owners_of(invocation);
        let provider = AssetOwner {
            kind: AssetOwnerKind::App,
            id: tool
                .source
                .clone()
                .unwrap_or_else(|| invocation.caller.clone()),
        };
        for part in content {
            let Content::Asset { asset, name, .. } = part else {
                continue;
            };
            let missing: Vec<&AssetOwner> =
                owners.iter().filter(|o| !outlet.held(asset, o)).collect();
            if missing.is_empty() {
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
            if missing.len() == owners.len() && !outlet.held(asset, &provider) {
                return Some(refused());
            }
            let bytes = match outlet.read(asset) {
                Ok(bytes) => bytes,
                Err(e) => return Some(e),
            };
            for owner in missing {
                if let Err(e) = outlet.publish(&bytes, &held.media_type, owner, name.as_deref()) {
                    return Some(e);
                }
            }
        }
        None
    }
}

/// Records model tokens a body spent, against the turn's budget.
fn charge(run: &ToolRun, usage: &Usage) {
    let mut kept = run.held();
    kept.usage.get_or_insert_default().add(usage);
}

/// A text with its middle left out, so that what stays of it takes about
/// `tokens` by the estimator: as much from its start as from its end, each
/// end at a line break near the cut, and a line that says how much is gone
/// and, where the whole was kept as an asset, how to read it.
fn middle_cut(text: &str, tokens: u64, kept: Option<&str>) -> String {
    let length = text.chars().count();
    let rate = length as f64 / tokens_of(text).max(1) as f64;
    let each = ((tokens as f64 * rate / 2.0).floor() as usize).min(length / 2);
    let mut cut = text
        .char_indices()
        .nth(each)
        .map_or(text.len(), |(at, _)| at);
    let mut rest = text
        .char_indices()
        .nth(length - each)
        .map_or(text.len(), |(at, _)| at);
    if let Some(at) = text[..cut].rfind('\n').filter(|&at| at >= cut * 3 / 4) {
        cut = at + 1;
    }
    if let Some(at) = text[rest..]
        .find('\n')
        .filter(|&at| at < (text.len() - rest) / 4)
    {
        rest += at + 1;
    }
    let (head, gone, tail) = (&text[..cut], &text[cut..rest], &text[rest..]);
    let lines = gone.matches('\n').count();
    let what = if lines > 1 {
        format!("{lines} lines")
    } else {
        format!("{} characters", js::length(gone))
    };
    let kept = kept.map_or_else(String::new, |asset| {
        format!(
            "\n[The whole output is kept as the asset {asset}: read it with root \"asset\" and path \"{asset}\".]"
        )
    });
    format!("{head}[{what} left out here to fit the context window]\n{tail}{kept}")
}
