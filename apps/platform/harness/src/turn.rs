//! The turn runtime: one session's turn from the message that starts it to
//! `turn.finished`. The card, the prompt and the tool set are resolved at
//! the turn boundary and never mid-stream; `turn.started` is durable
//! before the first token; streamed text is kept in the session's reply
//! file until the reply is in the log, so a crash keeps it; steers queued
//! while the turn runs are drained before
//! each model call and late ones become follow-up rounds; an interrupt
//! keeps the streamed text; transient failures before any token and empty
//! replies are retried with backoff and then end the turn visibly. Calls a
//! model wrote out of form run as the calls it meant, and the log keeps
//! what it wrote. A reply that announces a step and makes no call, and one
//! that states figures no tool result holds while no program ran in the
//! turn, are each set aside once a turn, and the request sent again
//! carries a reminder in its last tool result or message of the person, so
//! two messages of the person never follow each other; every later request
//! carries it there too, so the history stays as it was sent. A reply cut
//! at its length limit inside its reasoning stays in the log, and up to two
//! requests after it, each with the reasoning off, ask to go on from it,
//! unless its reasoning runs in a loop.
//!
//! A round that proposes calls persists every `call.prepared` before any
//! runs, climbs the ladder per call, writes `call.dispatched` before a body
//! sees the call and `tool.result` before the client is told. Calls that
//! only read run concurrently with the reads next to them; a call that
//! changes something or reaches out runs on its own in call order, and a
//! batch whose writer touches a path another call touches runs one at a
//! time. Three calls in a row with one name and one set of arguments are
//! refused, and three replies in a row whose calls only repeat end the
//! turn. A turn the log holds open after a restart resumes at its batch
//! when every dispatched call has a result.

use std::collections::{BTreeSet, HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use chrono::{SecondsFormat, Utc};
use futures_util::future::join_all;
use ports::agents::AgentOf;
use ports::capabilities::Callable;
use ports::contract::app::{AgentDefinition, Budget, JsonSchemaObject, Reasoning, Sampling};
use ports::contract::backend::TurnOutcome;
use ports::contract::events::PlatformEvent;
use ports::contract::harness::{
    ChatContent, ChatMessage, ChatRole, CompactResult, CompletionFormat, CompletionRequest,
    ContextEstimate, FoundTools, HarnessView, SkillRow, SpentTokens, ToolDefinition,
};
use ports::contract::models::CompletionStop;
use ports::contract::principal::{Origin, PrincipalRef};
use ports::contract::schema::{JsNumber, True};
use ports::contract::session::{
    AgentPart, AgentStop, Ask, DescriptionFailure, Entry, EntryBody, ModelLocation, PostedMessage,
    Repaired, ReplyDraft, Retry, RetryReason, RootKind, SessionRoot, StopReason, Structured,
    ToolCall, ToolOutcome, TurnBlock, Usage, UserPart, WarmRequest,
};
use ports::models::{Card, Frame, Overflow};
use ports::policy::Target;
use ports::sessions::{AppendOptions, Created, KeptMessage, SessionState};
use ports::{CancellationToken, LogLevel};
use serde_json::{Value, json};
use tokio::sync::{oneshot, watch};
use toolkit::fence::fenced;
use toolkit::ids::short_id;
use toolkit::js;
use toolkit::kinds::is_image;

use crate::Harness;
use crate::compaction::{
    ASKED_ROOM_TOKENS, FoldOptions, LEAST_ROOM_TOKENS, Thresholds, fold_of, thresholds_of,
    window_for,
};
use crate::dispatch::{CallSession, Invocation, TurnScope, context_of, failed, path_key, skipped};
use crate::figures;
use crate::projection::{FoldMark, in_view};
use crate::prompt::{
    Prefix, PrefixInput, build_prefix, definition_json, now_fact, sha256, turn_block, unwrapped,
};
use crate::recovery::Resumed;
use crate::repair::{Wrote, own_markup, repaired, written_calls};
use crate::roots::{
    file_root, folder_root, listing_words, project_root, resolved, root_words, start_folder,
    writable_holder,
};
use crate::size::{self, deferred_words, is_small};
use crate::skills::{
    SkillOrigin, merge_skills, scan_skills, skill_handle, skill_roots, skills_index,
};
use crate::tools::{Args, Tool, search};
use crate::view::{
    ViewOptions, cut_off, descriptions_of, messages_of, pixel_entries, remind, reply_text, words_of,
};
use toolkit::tokens::tokens_of;

/// How often and how much streamed text accrues before the session's
/// reply file is written again.
const PART_SNAPSHOT: Duration = Duration::from_millis(2000);
const PART_SNAPSHOT_CHARS: usize = 512;

/// The tokens a prompt must leave the engine to read, past what it found in
/// its cache, before the person is shown the read: a shorter one ends
/// before its words could be read.
const READ_SHOWN_FROM: u64 = 2048;

/// The backoff before a retried request, with jitter added.
const BACKOFF_MS: [u64; 3] = [1000, 2000, 4000];
const MAX_RETRIES: u32 = 3;

/// The same call this many times in a row is refused.
const LOOP_LIMIT: usize = 3;

/// The replies in a row whose calls only repeat, that end a turn: see
/// `stalled`.
const STUCK_REPLIES: usize = 3;

/// What a turn that the model's runtime failed says to the person; the
/// runtime's own words go to the log.
const RUNTIME_FAILED: &str =
    "the model’s runtime stopped with an error; try again, or choose another model";

/// The calls that collect a command, whose answer changes while it runs,
/// so asking again with the same arguments is no loop.
const COLLECTING: [&str; 2] = ["exec_wait", "bash_wait"];

/// The tools that start and steer helpers, which a helper never gets.
const HELPER_TOOLS: [&str; 4] = ["spawn_agent", "message_agent", "wait_agents", "stop_agent"];

/// The tools that run a program.
const PROGRAMS: [&str; 3] = ["python", "bash", "exec"];

/// Whether a reply of the turn on the path states figures that no program
/// of the turn worked out and that the files it read do not hold: see
/// `figures::unheld`. A file is read by a call on a path of a tool that
/// changes nothing, and a program reads the data from it as well.
fn unworked(
    answer: &str,
    messages: &[ChatMessage],
    path: &[Entry],
    turn: &str,
    held: &HeldPrefix,
) -> bool {
    let calls: Vec<&ToolCall> = path
        .iter()
        .filter_map(|e| match &e.body {
            EntryBody::AgentMessage {
                turn: of,
                tool_calls: Some(calls),
                ..
            } if of == turn => Some(calls),
            _ => None,
        })
        .flatten()
        .collect();
    if calls.iter().any(|c| PROGRAMS.contains(&c.name.as_str())) {
        return false;
    }
    let reads_file = |c: &ToolCall| {
        serde_json::from_str::<Args>(&c.arguments).is_ok_and(|args| {
            held.tool(&c.name).is_some_and(|t| {
                !t.mutating
                    && matches!(
                        t.target(&args, &held.roots),
                        Target::Inside { .. } | Target::Outside(_)
                    )
            })
        })
    };
    let all = calls.iter().map(|c| c.id.as_str()).collect();
    let reads = calls
        .iter()
        .filter(|c| reads_file(c))
        .map(|c| c.id.as_str())
        .collect();
    figures::unheld(answer, messages, &all, &reads)
}

/// What the model is asked of the end of a reply that made no call.
const ANNOUNCED_ASK: &str = "You read the end of a reply that an assistant wrote to a person, in any language, after which it made no tool call. Say whether it announces a step the assistant is about to take now, such as reading, searching, running or writing something, rather than giving a result, an answer or a question to the person.";

/// The length in characters from which a reply's last paragraph gives a
/// result rather than announcing a step, and is not asked about.
const ANNOUNCED_CHARS: usize = 300;

/// The marks that end a question in the scripts that write one at its
/// end.
const QUESTION_MARKS: [char; 3] = ['?', '？', '؟'];

/// How long the question about a reply may take before the reply stands.
const ANNOUNCED_DEADLINE: Duration = Duration::from_secs(20);

/// How many times a turn continues replies that reached their length
/// limit inside their reasoning, each with the reasoning off.
const CONTINUATIONS: usize = 2;

/// The characters at the end of a text that, found this many times in it,
/// mark it as repeating itself.
const LOOP_TAIL: usize = 100;
const LOOP_TIMES: usize = 3;

/// The share of the window the turn block's lines of the shown apps' tools
/// take at most; past it, the rest go by name.
const SHOWN_TOOLS_SHARE: f64 = 0.03;

/// How a turn block's named tools are used, said beside them.
const SHOWN_TOOLS_USE: &str = "The tools the workspace block names read and act on what their apps show the person now; for a question about something the person has open, use them. The tool tool_call runs any of them by its name, with no tool_search first.";

/// How the tools the turn block finds for the person's message are used,
/// said beside them.
const HINTED_TOOLS_USE: &str = "The tool search block names the tools beyond your own list that best match the person's message. If one fits the request, the tool tool_call runs it by its name, with no tool_search first.";

/// How many overflows one turn recovers from before it ends. Each sets the
/// window and the request's size the runtime stated, and the next request
/// makes room by them: the clearing of every round but the newest, a fold
/// that keeps only the newest round, then the clipping of its largest
/// results.
const OVERFLOW_STEPS: u32 = 3;
/// The least room one call's result gets, however full the window is.
const LEAST_RESULT_TOKENS: u64 = 1_000;
/// The tokens short of the window at which a `length` stop counts as a
/// full window.
const FULL_WINDOW_SLACK: u64 = 16;

/// How often the end of a failed turn that the log did not take is
/// written again.
const END_RETRY: Duration = Duration::from_secs(5);

/// How often a turn that waits for this computer's Server to start asks
/// for its card again.
const SERVER_WAIT: Duration = Duration::from_secs(1);

/// What a post did: started a turn, or joined the running one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Posted {
    Started,
    Queued,
}

/// A turn that runs now, or is about to on the session it claimed.
pub(crate) struct ActiveTurn {
    signal: CancellationToken,
    /// The messages posted while the turn runs.
    queue: Mutex<VecDeque<KeptMessage>>,
    done: watch::Sender<bool>,
    /// The turn the body runs, once it has chosen its id.
    id: Mutex<Option<String>>,
    /// Why the platform ended the turn, when it ended it for a change of
    /// its app.
    stop_with: Arc<Mutex<Option<StopReason>>>,
}

impl ActiveTurn {
    fn new() -> Arc<ActiveTurn> {
        Arc::new(ActiveTurn {
            signal: CancellationToken::new(),
            queue: Mutex::new(VecDeque::new()),
            done: watch::channel(false).0,
            id: Mutex::new(None),
            stop_with: Arc::new(Mutex::new(None)),
        })
    }

    fn stop_with(&self) -> Option<StopReason> {
        *self.stop_with.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn queue(&self) -> std::sync::MutexGuard<'_, VecDeque<KeptMessage>> {
        self.queue.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn id(&self) -> Option<String> {
        self.id.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    /// Ends the turn and drops what it holds queued.
    fn abort(&self) {
        self.queue().clear();
        self.signal.cancel();
    }

    async fn ended(&self) {
        let mut done = self.done.subscribe();
        let _ = done.wait_for(|d| *d).await;
    }
}

/// The prefix a conversation sends: the system string and the tool
/// definitions its first turn built, built again only for another revision
/// of its agent, another card, another window on a card that does not size
/// its context, after a fold, or once the person removed a part of it.
#[derive(Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Sent {
    revision: String,
    model: String,
    context_tokens: u64,
    /// The fold whose history the prefix was built beside.
    fold: Option<String>,
    prefix: Prefix,
    tools: Vec<ToolDefinition>,
    /// The hashes of the parts the person can remove: see `removable`.
    parts: BTreeSet<String>,
}

/// The parts of a prefix that the person can remove, as hashes: each root
/// but a skill's, by its handle and path, and each line of the memory
/// index. A prefix that holds a part that is gone is not sent again, so a
/// removal takes effect at the next request; a part added is told in the
/// turn block.
fn removable(roots: &[SessionRoot], memory: &str) -> BTreeSet<String> {
    let roots = roots
        .iter()
        .filter(|r| r.kind != RootKind::Skill)
        .map(|r| format!("root\0{}\0{}", r.handle, r.path));
    let notes = memory
        .lines()
        .filter(|l| !js::trim(l).is_empty())
        .map(|l| format!("memory\0{l}"));
    roots.chain(notes).map(|part| sha256(&part)).collect()
}

/// What the model of a session was told as its newest turn began, or as a
/// prefix built anew in it holds: a hash of each layer's text, of each
/// tool's definition as a request lists it and of each deferred tool's
/// definition, as they stood then, and the bridge tools the app could call.
#[derive(Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Told {
    layers: Vec<(String, String)>,
    tools: Vec<(String, String)>,
    deferred: Vec<(String, String)>,
    bridge: Arc<[Callable]>,
}

/// What a session's model was sent and told, from turn to turn.
#[derive(Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Seen {
    sent: Arc<Sent>,
    told: Told,
}

/// One session's prefix while its turn runs: the prefix it sends, and what
/// the agent's definition, roots and tools make now, which calls run on.
pub struct HeldPrefix {
    revision: String,
    model: String,
    context_tokens: u64,
    inputs_key: String,
    sent: Arc<Sent>,
    /// The prefix the current instructions, roots and tools make.
    live: Prefix,
    /// The bridge tools the app can call now.
    bridge: Arc<[Callable]>,
    tools: Vec<Arc<Tool>>,
    /// The definitions the current tools make in the form a request lists
    /// them: for a small model, without the deferred tools and with the
    /// brief descriptions.
    listed: Vec<ToolDefinition>,
    /// The folder bash starts in, where it is not the workspace.
    start: Option<PathBuf>,
    roots: Vec<SessionRoot>,
    /// The skills the agent carries now.
    skills: Vec<SkillRow>,
}

impl HeldPrefix {
    fn tool(&self, name: &str) -> Option<Arc<Tool>> {
        self.tools.iter().find(|t| t.name() == name).cloned()
    }

    /// The definitions of the tools a small model reaches only through
    /// tool_call, which the prefix names in words.
    fn deferred(&self) -> impl Iterator<Item = ToolDefinition> + '_ {
        self.tools
            .iter()
            .filter(|t| !self.listed.iter().any(|d| d.name == t.name()))
            .map(|t| t.listed(true))
    }

    /// What the model learns of the instructions and tools as they stand.
    fn told(&self) -> Told {
        let hashed = |d: &ToolDefinition| (d.name.clone(), sha256(&definition_json(d)));
        Told {
            layers: self
                .live
                .layers
                .iter()
                .map(|l| (l.name.clone(), sha256(&l.text)))
                .collect(),
            tools: self.listed.iter().map(hashed).collect(),
            deferred: self.deferred().map(|d| hashed(&d)).collect(),
            bridge: self.bridge.clone(),
        }
    }
}

/// The hash a told set holds for one name.
fn told_hash<'a>(told: &'a [(String, String)], name: &str) -> Option<&'a str> {
    told.iter()
        .find(|(n, _)| n == name)
        .map(|(_, hash)| hash.as_str())
}

/// What the turn block says when the instructions of a conversation that
/// keeps its prefix changed.
const CHANGED_LAYER: &str = "Part of your instructions changed since this conversation began, and this replaces what they say on it:";

/// The words that tell a tool's definition changed, the definition fenced
/// as data, since a connector writes its own.
fn changed_tool(name: &str, definition: &str) -> String {
    format!(
        "The tool {name} changed since this conversation began. Its definition now:\n{}",
        fenced(&format!("definition of the tool {name}"), definition)
    )
}

/// The layers of the instructions and the tools that changed since the
/// model was last told, for a conversation that still sends the prefix it
/// was told beside: each changed layer whole, each changed tool's whole
/// definition, deferred tools included, and the tools it may no longer
/// call. The rest of the deferred listing is told by its changes of the
/// bridge.
fn prefix_changes(before: &Told, held: &HeldPrefix) -> Vec<String> {
    let mut facts = Vec::new();
    for layer in held.live.layers.iter().filter(|l| l.name != "deferred") {
        if told_hash(&before.layers, &layer.name) != Some(sha256(&layer.text).as_str()) {
            facts.push(format!("{CHANGED_LAYER}\n{}", layer.text));
        }
    }
    for (name, _) in before.layers.iter().filter(|(n, _)| n != "deferred") {
        if !held.live.layers.iter().any(|l| &l.name == name) {
            facts.push(format!(
                "Part of your instructions changed since this conversation began: what they say under \"{name}\" no longer applies."
            ));
        }
    }
    let mut gone = Vec::new();
    for definition in &held.sent.tools {
        let told = told_hash(&before.tools, &definition.name);
        match held.listed.iter().find(|d| d.name == definition.name) {
            Some(listed) => {
                let now = definition_json(listed);
                if told != Some(sha256(&now).as_str()) {
                    facts.push(changed_tool(&definition.name, &now));
                }
            }
            None if told.is_some() => gone.push(definition.name.as_str()),
            None => {}
        }
    }
    for definition in held.deferred() {
        let now = definition_json(&definition);
        if told_hash(&before.deferred, &definition.name).is_some_and(|told| told != sha256(&now)) {
            facts.push(changed_tool(&definition.name, &now));
        }
    }
    if !gone.is_empty() {
        facts.push(format!(
            "These tools can no longer be called: {}.",
            gone.join(", ")
        ));
    }
    facts
}

/// The context a request on a card states: the window that leaves the
/// prefix the asked room, where the card's provider loads the model with
/// the context a request states.
fn asked_context(card: &Card, held: &HeldPrefix) -> Option<u64> {
    card.sized
        .then(|| window_for(held.sent.prefix.tokens(), ASKED_ROOM_TOKENS))
}

/// The block each turn keeps, by the message it follows; a later turn after
/// the same message, such as one run again, replaces an earlier one's.
fn blocks_of(entries: &[Entry]) -> HashMap<String, String> {
    let mut blocks = HashMap::new();
    for entry in entries {
        if let EntryBody::TurnStarted {
            block: Some(block), ..
        } = &entry.body
        {
            blocks.insert(block.after.clone(), block.text.clone());
        }
    }
    blocks
}

/// A conversation of an app's default agent before its first message, as
/// the turn that creates it reads it: no entries, no roots of its own, the
/// model picked for it, filed in the project when one is named.
fn draft(app: &str, project: Option<String>, model: Option<String>) -> SessionState {
    SessionState {
        created: Created {
            at: String::new(),
            app: app.to_string(),
            app_version: String::new(),
            agent: "agent".into(),
            authority_session: String::new(),
            project: project.clone(),
            forked_from: None,
            spawned_by: None,
            started_by: None,
        },
        entries: Vec::new(),
        leaf: None,
        titled: false,
        model,
        reasoning: None,
        place: None,
        project,
        open_turn: None,
        last_turn: None,
        spent: SpentTokens::default(),
        roots: Vec::new(),
        level: None,
        read_paths: HashSet::new(),
        descriptions: HashMap::new(),
        fold: None,
        cleared: None,
    }
}

/// Adds a root to a session's roots in place of one with its handle, as
/// attaching it does.
fn attach_root(roots: &mut Vec<SessionRoot>, root: SessionRoot) {
    roots.retain(|r| r.handle != root.handle);
    roots.push(root);
}

type Waiter = oneshot::Sender<Result<TurnOutcome, String>>;

#[derive(Default)]
pub struct Turns {
    active: HashMap<String, Arc<ActiveTurn>>,
    prefixes: HashMap<String, Arc<HeldPrefix>>,
    /// What each session's model was sent and told, from the start of its
    /// newest turn on, while the session is in memory; `seen.json` keeps
    /// it beside the log from the end of that turn.
    seen: HashMap<String, Seen>,
    /// The bridge tools each app could call when a prefix was last built,
    /// which the sessions that saw the same tools share.
    bridges: HashMap<String, Arc<[Callable]>>,
    waiters: HashMap<String, Vec<Waiter>>,
    /// The newest turn of a session that failed where its loop does not
    /// catch it, until the session's next turn starts.
    failures: HashMap<String, String>,
}

/// How a turn's first body starts.
enum Start {
    Fresh(Origin),
    Resume {
        turn: String,
        origin: Origin,
    },
    Next {
        message: KeptMessage,
        rest: Vec<KeptMessage>,
    },
}

/// Adds kept messages to a turn's queue, each number once, in order.
fn merge(queue: &mut VecDeque<KeptMessage>, kept: Vec<KeptMessage>) {
    for message in kept {
        if !queue.iter().any(|q| q.number == message.number) {
            queue.push_back(message);
        }
    }
    queue.make_contiguous().sort_by_key(|q| q.number);
}

/// A call of the running batch.
struct Pending {
    call_id: String,
    name: String,
    arguments: String,
    args: Args,
    tool: Option<Arc<Tool>>,
    /// Why a call of a resumed turn never runs: the bridge refuses its name.
    refusal: Option<String>,
    /// The ask the log holds open for the call, on a resumed turn.
    ask: Option<Ask>,
    /// A call through the bridge, whose tool is looked up again when it
    /// runs.
    deferred: bool,
}

/// A dispatched call whose executor ended without an answer: the turn
/// stops for explicit follow-up, never a replay.
struct Interrupted;

struct RoundOutcome {
    text: String,
    reasoning: String,
    tool_calls: Vec<ToolCall>,
    usage: Option<Usage>,
    stop: AgentStop,
    error: Option<String>,
    /// The runtime refused the request as larger than its window.
    overflow: bool,
    /// The sizes the runtime stated when it refused the request.
    sizes: Option<Overflow>,
    first_token: Option<Duration>,
    /// The streamed calls that named no tool.
    dropped: u64,
}

impl RoundOutcome {
    fn ended(text: String, reasoning: String, stop: AgentStop) -> RoundOutcome {
        RoundOutcome {
            text,
            reasoning,
            tool_calls: Vec::new(),
            usage: None,
            stop,
            error: None,
            overflow: false,
            sizes: None,
            first_token: None,
            dropped: 0,
        }
    }
}

/// An attempt thrown away now, for the reason given.
fn retry(reason: RetryReason) -> Retry {
    Retry {
        reason,
        at: Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true),
    }
}

/// A proposed call after the bridge's expansion, as it runs.
struct Proposed {
    id: String,
    name: String,
    arguments: String,
    deferred: bool,
    /// What the model wrote, where the call runs in another form.
    wrote: Option<Wrote>,
}

/// The result schema a session answers through `finish`: its agent's,
/// when a helper's parent or an app started it. A person's own
/// conversation with the agent is asked for none.
fn result_asked<'a>(
    state: &SessionState,
    agent: &'a AgentDefinition,
) -> Option<&'a JsonSchemaObject> {
    let started = state.created.spawned_by.is_some()
        || matches!(state.created.started_by, Some(PrincipalRef::App { .. }));
    if started { agent.result.as_ref() } else { None }
}

/// The result a turn answered, if any; a later one replaces an earlier.
fn result_of(entries: &[Entry], turn: &str) -> Option<Structured> {
    entries.iter().rev().find_map(|e| match &e.body {
        EntryBody::SessionResult { turn: t, result } if t == turn => Some(result.clone()),
        _ => None,
    })
}

/// Whether a reply's calls, all answered, only repeat: each was refused as
/// a repeat, or got the same result as an earlier call of the turn with the
/// same name and arguments. A failure given again, or an answer that does
/// not change, is no progress; a command that still runs says how long it
/// has run, so collecting it is never the same twice.
fn stalled(entries: &[Entry], turn: &str, calls: &[String], refused: &HashSet<String>) -> bool {
    let mut prepared: Vec<(&str, (&str, &str))> = Vec::new();
    let mut results = HashMap::new();
    for entry in entries {
        match &entry.body {
            EntryBody::CallPrepared {
                call_id,
                turn: t,
                under: None,
                ..
            } if t == turn => {
                if let Some(run) = entry.call_run() {
                    prepared.push((call_id.as_str(), run));
                }
            }
            EntryBody::ToolResult {
                call_id,
                turn: t,
                under: None,
                content,
                structured,
                is_error,
                ..
            } if t == turn => {
                results.insert(call_id.as_str(), (content, structured, is_error));
            }
            _ => {}
        }
    }
    !calls.is_empty()
        && calls.iter().all(|call| {
            if refused.contains(call) {
                return true;
            }
            let Some(at) = prepared.iter().position(|(id, _)| id == call) else {
                return false;
            };
            let Some(result) = results.get(call.as_str()) else {
                return false;
            };
            let run = prepared[at].1;
            prepared[..at]
                .iter()
                .any(|(id, earlier)| *earlier == run && results.get(id) == Some(result))
        })
}

/// How a turn ended, with the text of its newest reply, empty when it
/// replied nothing, and the result it answered.
fn end_of(entries: &[Entry], turn: &str, stop_reason: StopReason) -> TurnOutcome {
    let text = entries
        .iter()
        .rev()
        .find_map(|e| match &e.body {
            EntryBody::AgentMessage { turn: t, parts, .. } if t == turn => Some(reply_text(parts)),
            _ => None,
        })
        .unwrap_or_default();
    TurnOutcome {
        turn: turn.to_string(),
        stop_reason,
        text,
        result: result_of(entries, turn),
    }
}

/// What a fold's summary must keep: the agent's own focus, then the one
/// the person gave for this fold.
fn fold_focus(agent: &AgentDefinition, person: Option<&str>) -> Option<String> {
    let focus = [agent.compaction.as_ref().map(|c| c.focus.as_str()), person]
        .into_iter()
        .flatten()
        .filter(|f| !f.is_empty())
        .collect::<Vec<_>>()
        .join("\n");
    (!focus.is_empty()).then_some(focus)
}

/// How a helper's turn ended, in the words its parent reads.
fn helper_end(reason: StopReason) -> Option<&'static str> {
    match reason {
        StopReason::NoResult => Some("ended without a result"),
        StopReason::Cancelled => Some("was stopped"),
        StopReason::Error => Some("failed"),
        StopReason::Budget => Some("reached its budget"),
        StopReason::Repeated => Some("stopped after repeating the same step"),
        _ => None,
    }
}

/// A count as the person reads it, with thousands separated.
fn grouped(count: u64) -> String {
    let digits = count.to_string();
    let mut out = String::new();
    for (index, digit) in digits.chars().enumerate() {
        if index > 0 && (digits.len() - index).is_multiple_of(3) {
            out.push(',');
        }
        out.push(digit);
    }
    out
}

/// A stop reason as its log writes it.
fn stop_words(reason: StopReason) -> String {
    serde_json::to_value(reason)
        .ok()
        .and_then(|v| v.as_str().map(String::from))
        .unwrap_or_default()
}

/// What changed among the bridge tools since the previous turn, one line
/// per source: what became callable with its signatures, what changed and
/// waits for the person to accept it, and what can no longer be called;
/// one plain line for a change of the listing alone.
fn bridge_changes(
    before: &[Callable],
    now: &[Callable],
    waiting: impl Fn(&str) -> bool,
) -> Vec<String> {
    let gained: Vec<&Callable> = now
        .iter()
        .filter(|t| !before.iter().any(|b| b.name == t.name))
        .collect();
    let gone: Vec<&Callable> = before
        .iter()
        .filter(|t| !now.iter().any(|n| n.name == t.name))
        .collect();
    let held: Vec<&Callable> = gone.iter().copied().filter(|t| waiting(&t.name)).collect();
    let lost: Vec<&Callable> = gone.iter().copied().filter(|t| !waiting(&t.name)).collect();
    let sources = |tools: &[&Callable]| {
        let mut out: Vec<String> = Vec::new();
        for t in tools {
            if !out.contains(&t.source) {
                out.push(t.source.clone());
            }
        }
        out
    };
    let mut lines = Vec::new();
    for source in sources(&gained) {
        let tools: Vec<&&Callable> = gained.iter().filter(|t| t.source == source).collect();
        lines.push(format!(
            "{} is now {}: {}",
            tools[0].source_name,
            if tools[0].connector {
                "attached"
            } else {
                "enabled"
            },
            tools
                .iter()
                .map(|t| t.signature.as_str())
                .collect::<Vec<_>>()
                .join(", ")
        ));
    }
    for source in sources(&held) {
        let tools: Vec<&&Callable> = held.iter().filter(|t| t.source == source).collect();
        lines.push(format!(
            "{} changed {}, which waits for the person to accept the change",
            tools[0].source_name,
            tools
                .iter()
                .map(|t| t.name.as_str())
                .collect::<Vec<_>>()
                .join(", ")
        ));
    }
    for source in sources(&lost) {
        let tools: Vec<&&Callable> = lost.iter().filter(|t| t.source == source).collect();
        lines.push(format!(
            "{} can no longer be called: {}",
            tools[0].source_name,
            tools
                .iter()
                .map(|t| t.name.as_str())
                .collect::<Vec<_>>()
                .join(", ")
        ));
    }
    if lines.is_empty() {
        lines.push(
            "The tools you can find through the bridge changed since your previous turn.".into(),
        );
    }
    lines
}

/// The tools a session's searches found, from the `tool_search` answers in
/// its log, each once, in the order found.
fn found_tools(entries: &[Entry]) -> Vec<String> {
    let mut searches = HashSet::new();
    let mut found: Vec<String> = Vec::new();
    for entry in entries {
        match &entry.body {
            EntryBody::CallPrepared { call_id, .. }
                if entry
                    .call_run()
                    .is_some_and(|(name, _)| name == "tool_search") =>
            {
                searches.insert(call_id.clone());
            }
            EntryBody::ToolResult {
                call_id,
                structured: Some(structured),
                ..
            } if searches.contains(call_id) => {
                for name in structured
                    .0
                    .get("found")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .filter_map(Value::as_str)
                {
                    if !found.iter().any(|f| f == name) {
                        found.push(name.to_string());
                    }
                }
            }
            _ => {}
        }
    }
    found
}

/// The pictures a person's message, the context a view attached to it, or
/// a tool's result carries: each asset, its media type and its name.
fn pictures_of(entry: &Entry) -> Vec<(String, String, String)> {
    let mut out = Vec::new();
    let mut add = |asset: &str, media_type: &str, name: Option<&str>| {
        if is_image(media_type) {
            out.push((
                asset.to_string(),
                media_type.to_string(),
                name.unwrap_or(asset).to_string(),
            ));
        }
    };
    match &entry.body {
        EntryBody::UserMessage { parts, .. } => {
            for part in parts {
                match part {
                    UserPart::Asset {
                        asset,
                        name,
                        media_type,
                    } => add(asset, media_type, Some(name)),
                    UserPart::Context {
                        content:
                            ports::contract::session::Content::Asset {
                                asset,
                                media_type,
                                name,
                            },
                        ..
                    } => add(asset, media_type, name.as_deref()),
                    _ => {}
                }
            }
        }
        EntryBody::ToolResult { content, .. } => {
            for part in content {
                if let ports::contract::session::Content::Asset {
                    asset,
                    media_type,
                    name,
                } = part
                {
                    add(asset, media_type, name.as_deref());
                }
            }
        }
        _ => {}
    }
    out
}

/// The share of the usable window one message's images may take together,
/// and the smallest description worth asking for.
const DESCRIPTION_SHARE: f64 = 0.25;
const DESCRIPTION_MIN_TOKENS: u64 = 64;

fn core_options(origin: Origin, fsync: bool) -> AppendOptions {
    AppendOptions {
        by: PrincipalRef::Core,
        origin,
        fsync,
    }
}

impl Harness {
    fn turns(&self) -> std::sync::MutexGuard<'_, Turns> {
        self.turns.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// The sessions with a turn running now.
    pub fn running(&self) -> Vec<String> {
        self.turns().active.keys().cloned().collect()
    }

    pub fn is_running(&self, session: &str) -> bool {
        self.turns().active.contains_key(session)
    }

    /// The sessions memory keeps: each with a running turn, and every
    /// session it was spawned from, whose budget its requests spend.
    pub fn busy(&self) -> HashSet<String> {
        self.running()
            .iter()
            .flat_map(|session| self.budgets.lineage(session))
            .collect()
    }

    /// Drops what the harness holds for sessions that left memory, unless
    /// a turn of theirs started since: what their turns saw, which stays
    /// beside the log, their measured history and their turn's budget.
    pub fn rest(&self, sessions: &[String]) {
        let mut turns = self.turns();
        for session in sessions {
            if turns.active.contains_key(session) {
                continue;
            }
            turns.seen.remove(session);
            self.compaction.forget(session);
            self.budgets.forget(session);
        }
    }

    /// Nothing new starts after this; running turns keep going.
    pub fn stop_accepting(&self) {
        self.accepting.store(false, Ordering::SeqCst);
    }

    fn accepting(&self) -> bool {
        self.accepting.load(Ordering::SeqCst)
    }

    /// Posts a message: a running turn takes it as a steer and keeps it
    /// beside the log until the log holds it, and an idle session starts a
    /// turn on it, after the messages it still keeps. The check for a
    /// running turn and the claim of an idle session are one step under
    /// the guard, so one turn starts. A turn the platform ends for a
    /// change of its app takes no message.
    pub fn post(&self, session: &str, message: PostedMessage) -> Result<Posted, String> {
        if !self.accepting() {
            return Err("shutting-down".into());
        }
        let turn = {
            let mut turns = self.turns();
            if let Some(running) = turns.active.get(session) {
                if running.stop_with().is_some() {
                    return Err("the session's turn is ending for a change of its app".into());
                }
                let kept = self.ports.sessions.push_queued(session, &message)?;
                running.queue().push_back(kept);
                return Ok(Posted::Queued);
            }
            let turn = ActiveTurn::new();
            turns.active.insert(session.to_string(), turn.clone());
            turn
        };
        match self.first_of(session, message) {
            Ok(start) => {
                self.launch(session, turn, start);
                Ok(Posted::Started)
            }
            Err(e) => {
                self.unclaim(session, turn);
                Err(e)
            }
        }
    }

    /// How a post starts the turn of the idle session it claimed: after
    /// the messages the session still keeps, kept beside them, else on
    /// itself once the log holds it.
    fn first_of(&self, session: &str, message: PostedMessage) -> Result<Start, String> {
        if self.ports.sessions.open(session)?.is_none() {
            return Err(format!("no session {session}"));
        }
        let mut kept = self.ports.sessions.queued(session)?;
        if !kept.is_empty() {
            kept.push(self.ports.sessions.push_queued(session, &message)?);
            let first = kept.remove(0);
            return Ok(Start::Next {
                message: first,
                rest: kept,
            });
        }
        self.end_failed(session)?;
        self.append_message(session, &message, message.origin, None)?;
        Ok(Start::Fresh(message.origin))
    }

    /// Claims an idle session for a turn about to start; none where a
    /// turn runs or is about to.
    pub(crate) fn claim(&self, session: &str) -> Option<Arc<ActiveTurn>> {
        let mut turns = self.turns();
        if turns.active.contains_key(session) {
            return None;
        }
        let turn = ActiveTurn::new();
        turns.active.insert(session.to_string(), turn.clone());
        Some(turn)
    }

    /// Lets go of a claimed session whose turn did not start; a message
    /// posted to it meanwhile starts the turn instead.
    fn unclaim(&self, session: &str, turn: Arc<ActiveTurn>) {
        let (mut queued, late) = {
            let mut turns = self.turns();
            let queued: Vec<KeptMessage> = turn.queue().drain(..).collect();
            let late = if queued.is_empty() {
                turns.active.remove(session);
                turns.waiters.remove(session)
            } else {
                None
            };
            (queued, late)
        };
        if queued.is_empty() {
            for waiter in late.into_iter().flatten() {
                let _ = waiter.send(self.last_end(session));
            }
            self.release_tree_lock(session);
            let _ = turn.done.send(true);
            return;
        }
        let first = queued.remove(0);
        self.launch(
            session,
            turn,
            Start::Next {
                message: first,
                rest: queued,
            },
        );
    }

    /// Starts the turns of the messages kept beside the logs: a session
    /// whose turn runs takes them as steers, each once, and any other
    /// starts a turn on them.
    pub(crate) fn deliver_kept(&self) {
        let sessions = match self.ports.sessions.queued_sessions() {
            Ok(sessions) => sessions,
            Err(e) => {
                self.log(
                    "recovery",
                    LogLevel::Error,
                    &format!("the kept messages were not read: {e}"),
                );
                return;
            }
        };
        for session in sessions {
            let mut kept = match self.ports.sessions.queued(&session) {
                Ok(kept) if !kept.is_empty() => kept,
                Ok(_) => continue,
                Err(e) => {
                    self.log(
                        "recovery",
                        LogLevel::Error,
                        &format!("session {session}: its kept messages were not read: {e}"),
                    );
                    continue;
                }
            };
            let claimed = {
                let mut turns = self.turns();
                match turns.active.get(&session) {
                    Some(turn) => {
                        merge(&mut turn.queue(), kept);
                        continue;
                    }
                    None => {
                        let turn = ActiveTurn::new();
                        turns.active.insert(session.clone(), turn.clone());
                        turn
                    }
                }
            };
            let first = kept.remove(0);
            self.launch(
                &session,
                claimed,
                Start::Next {
                    message: first,
                    rest: kept,
                },
            );
        }
    }

    /// What the session's model was sent and told, as the harness holds it
    /// or else as kept beside its log; a file that does not read or parse
    /// is logged and taken as none.
    fn seen_of(&self, session: &str) -> Option<Seen> {
        if session.is_empty() {
            return None;
        }
        if let Some(seen) = self.turns().seen.get(session) {
            return Some(seen.clone());
        }
        let words = match self.ports.sessions.seen(session) {
            Ok(None) => return None,
            Ok(Some(kept)) => match serde_json::from_value::<Seen>(kept) {
                Ok(seen) => {
                    self.turns().seen.insert(session.to_string(), seen.clone());
                    return Some(seen);
                }
                Err(e) => format!("did not parse: {e}"),
            },
            Err(e) => format!("was not read: {e}"),
        };
        self.log(
            "turn",
            LogLevel::Warn,
            &format!("{session}: what the last turn saw {words}"),
        );
        None
    }

    /// Drops the message kept beside the session's log under `number` once
    /// the log holds it.
    fn delivered(&self, session: &str, number: u64) {
        if let Err(e) = self.ports.sessions.pop_queued(session, number) {
            self.log(
                "turn",
                LogLevel::Error,
                &format!("{session}: a message the log holds stays kept beside it: {e}"),
            );
        }
    }

    /// Ends a turn and drops what it holds queued, with the messages kept
    /// beside the session's log.
    fn abort(&self, session: &str, turn: &ActiveTurn) {
        turn.abort();
        if let Err(e) = self.ports.sessions.clear_queued(session) {
            self.log(
                "turn",
                LogLevel::Error,
                &format!("{session}: the kept messages were not removed: {e}"),
            );
        }
    }

    /// Continues a turn the log holds open, on the session recovery
    /// claimed for it: its batch runs on from the calls without a result,
    /// with the open cards kept under their ids.
    pub(crate) fn resume(&self, resumed: Resumed) {
        self.launch(
            &resumed.session,
            resumed.active,
            Start::Resume {
                turn: resumed.turn,
                origin: resumed.origin,
            },
        );
    }

    /// Runs the body of a claimed session's turn. A message the body left
    /// queued, because the turn ended first, starts the next turn as a
    /// message to an idle session does, with the rest queued in that turn.
    /// While shutting down, it stays kept beside the log, and the next
    /// start delivers it. A body or an append that fails, such as on a full
    /// disk, is logged and ends the turn as `failed` says.
    fn launch(&self, session: &str, turn: Arc<ActiveTurn>, start: Start) {
        let harness = self.this();
        let session = session.to_string();
        tokio::spawn(async move { harness.drive(session, turn, start).await });
    }

    async fn drive(&self, session: String, first: Arc<ActiveTurn>, start: Start) {
        let mut turn = first;
        let mut start = start;
        loop {
            let ran = match start {
                Start::Fresh(origin) => self.run(&session, &turn, origin, None).await,
                Start::Resume { turn: id, origin } => {
                    self.run(&session, &turn, origin, Some(id)).await
                }
                Start::Next { message, rest } => {
                    {
                        let mut queue = turn.queue();
                        queue.retain(|q| q.number != message.number);
                        merge(&mut queue, rest);
                    }
                    let origin = message.message.origin;
                    let opened = self.end_failed(&session).and_then(|_| {
                        self.append_message(
                            &session,
                            &message.message,
                            origin,
                            Some(&message.entry),
                        )
                    });
                    match opened {
                        Ok(()) => {
                            self.delivered(&session, message.number);
                            self.run(&session, &turn, origin, None).await
                        }
                        Err(e) => Err(e),
                    }
                }
            };
            if let Err(e) = ran {
                self.failed(&session, turn.id(), &e);
            }
            // The turn ends under one guard, so a message posted or a wait
            // begun meanwhile reaches this turn's queue and waiters or
            // finds the following turn or none. Of the prefix, what the
            // conversation sends and what its model was told stay, also
            // beside the log.
            // A message still queued when no turn follows is one the daemon's
            // shutdown cut off: its kept file stays for the next start.
            let (late, mut queued, following, seen) = {
                let mut turns = self.turns();
                let mut seen = None;
                if let Some(held) = turns.prefixes.remove(&session) {
                    let kept = turns.seen.entry(session.clone()).or_insert_with(|| Seen {
                        sent: held.sent.clone(),
                        told: held.told(),
                    });
                    kept.sent = held.sent.clone();
                    seen = Some(json!(kept));
                }
                let late = turns.waiters.remove(&session);
                let queued: Vec<KeptMessage> = turn.queue().drain(..).collect();
                let following =
                    (!queued.is_empty() && self.accepting() && turn.stop_with().is_none())
                        .then(ActiveTurn::new);
                match &following {
                    Some(following) => turns.active.insert(session.clone(), following.clone()),
                    None => turns.active.remove(&session),
                };
                (late, queued, following, seen)
            };
            if let Some(seen) = seen
                && let Err(e) = self.ports.sessions.keep_seen(&session, &seen)
            {
                self.log(
                    "turn",
                    LogLevel::Warn,
                    &format!("{session}: what the turn saw was not kept: {e}"),
                );
            }
            // Whoever began to wait after the turn wrote its end hears the
            // end it wrote.
            for waiter in late.into_iter().flatten() {
                let _ = waiter.send(self.last_end(&session));
            }
            if let Some(following) = following {
                let message = queued.remove(0);
                self.ports.outlet.emit(PlatformEvent::SessionChanged {
                    session: session.clone(),
                });
                let _ = turn.done.send(true);
                turn = following;
                start = Start::Next {
                    message,
                    rest: queued,
                };
                continue;
            }
            self.release_tree_lock(&session);
            self.ports.outlet.emit(PlatformEvent::SessionChanged {
                session: session.clone(),
            });
            let _ = turn.done.send(true);
            return;
        }
    }

    /// A turn that failed where its loop does not catch it: the reason goes
    /// to the log, and the turn ends with `error`, in the log once it takes
    /// the end, so the session stops running; whoever waits on the turn
    /// gets that end. A failure before any turn began ends the waits with
    /// the reason.
    fn failed(&self, session: &str, turn: Option<String>, message: &str) {
        self.log("turn", LogLevel::Error, &format!("{session}: {message}"));
        if let Some(turn) = &turn {
            self.turns()
                .failures
                .insert(session.to_string(), turn.clone());
            if let Err(reason) = self.end_failed(session) {
                self.log(
                    "turn",
                    LogLevel::Error,
                    &format!(
                        "{session}: the end of turn {turn} waits for the log to take it: {reason}"
                    ),
                );
                self.retry_end(session);
            }
        }
        let Some(waiters) = self.turns().waiters.remove(session) else {
            return;
        };
        let state = turn
            .as_ref()
            .and_then(|_| self.ports.sessions.open(session).ok().flatten());
        for waiter in waiters {
            let _ = waiter.send(match (&turn, &state) {
                (Some(turn), Some(state)) => Ok(end_of(&state.entries, turn, StopReason::Error)),
                _ => Err(format!("the turn failed: {message}")),
            });
        }
    }

    /// Writes the end of the session's failed turn again until the log takes
    /// it, or until the next turn or a Stop writes it.
    fn retry_end(&self, session: &str) {
        let harness = self.this();
        let session = session.to_string();
        tokio::spawn(async move {
            loop {
                tokio::time::sleep(END_RETRY).await;
                match harness.end_failed(&session) {
                    Ok(true) => {
                        harness.ports.outlet.emit(PlatformEvent::SessionChanged {
                            session: session.clone(),
                        });
                        return;
                    }
                    Ok(false) => return,
                    Err(_) => {}
                }
            }
        });
    }

    /// Writes the end of the session's failed turn while its log still
    /// holds that turn open; answers whether it wrote one.
    pub fn end_failed(&self, session: &str) -> Result<bool, String> {
        let Some(turn) = self.turns().failures.get(session).cloned() else {
            return Ok(false);
        };
        let open = self.ports.sessions.open(session)?.and_then(|s| s.open_turn);
        if open.as_deref() != Some(turn.as_str()) {
            return Ok(false);
        }
        let entry = self.ports.sessions.append(
            session,
            EntryBody::TurnFinished {
                turn,
                stop_reason: StopReason::Error,
            },
            core_options(Origin::User, true),
        )?;
        self.emit_entry(entry);
        Ok(true)
    }

    /// Appends a message at the leaf; a kept message under the entry id it
    /// was kept with, which the log does not take twice.
    fn append_message(
        &self,
        session: &str,
        message: &PostedMessage,
        origin: Origin,
        kept: Option<&str>,
    ) -> Result<(), String> {
        let lock = self.tree_lock(session);
        let _held = lock.lock().unwrap_or_else(|e| e.into_inner());
        let parent = self.ports.sessions.leaf(session)?;
        let body = EntryBody::UserMessage {
            parent,
            parts: message.parts.clone(),
        };
        let options = AppendOptions {
            by: message.by.clone(),
            origin,
            fsync: true,
        };
        let entry = match kept {
            Some(entry) => self
                .ports
                .sessions
                .append_kept(session, entry, body, options)?,
            None => Some(self.ports.sessions.append(session, body, options)?),
        };
        if let Some(entry) = entry {
            self.emit_entry(entry);
        }
        Ok(())
    }

    /// Resolves when the session's running turn ends; a session with no
    /// running turn answers its last turn at once.
    pub async fn wait(&self, session: &str) -> Result<TurnOutcome, String> {
        let receiver = {
            let mut turns = self.turns();
            if turns.active.contains_key(session) {
                let (sender, receiver) = oneshot::channel();
                turns
                    .waiters
                    .entry(session.to_string())
                    .or_default()
                    .push(sender);
                Some(receiver)
            } else {
                None
            }
        };
        match receiver {
            Some(receiver) => receiver
                .await
                .unwrap_or_else(|_| Err("the turn ended without its end".into())),
            None => self.last_end(session),
        }
    }

    /// The end of a session's last turn, while no turn of it runs.
    fn last_end(&self, session: &str) -> Result<TurnOutcome, String> {
        let state = self.ports.sessions.open(session)?;
        let failed = self.turns().failures.get(session).cloned();
        match (state, failed) {
            (Some(state), Some(failed)) => Ok(end_of(&state.entries, &failed, StopReason::Error)),
            (Some(state), None) => match &state.last_turn {
                Some(last) => Ok(end_of(&state.entries, &last.id, last.stop_reason)),
                None => Err("this session has not run a turn".into()),
            },
            (None, _) => Err("this session has not run a turn".into()),
        }
    }

    /// Ends the running turn; the streamed text is kept.
    pub fn interrupt(&self, session: &str) -> bool {
        let Some(turn) = self.turns().active.get(session).cloned() else {
            return false;
        };
        self.abort(session, &turn);
        true
    }

    /// Ends every running turn of an app with the reason, dropping what
    /// each holds queued, and waits for them to stop writing.
    pub async fn end_for(&self, app: &str, reason: StopReason) {
        let active: Vec<(String, Arc<ActiveTurn>)> = self
            .turns()
            .active
            .iter()
            .map(|(id, t)| (id.clone(), t.clone()))
            .collect();
        let ending: Vec<(String, Arc<ActiveTurn>)> = active
            .into_iter()
            .filter(|(session, _)| {
                self.ports
                    .sessions
                    .summary(session)
                    .ok()
                    .flatten()
                    .is_some_and(|s| s.app == app)
            })
            .collect();
        // The reason is set under the guard a post takes, so no post joins
        // a turn once the abort has dropped what it holds queued.
        {
            let _turns = self.turns();
            for (_, turn) in &ending {
                *turn.stop_with.lock().unwrap_or_else(|e| e.into_inner()) = Some(reason);
            }
        }
        for (session, turn) in &ending {
            self.abort(session, turn);
        }
        join_all(ending.iter().map(|(_, t)| t.ended())).await;
    }

    /// Ends an app's turns with the reason, and its programs and commands
    /// with the same fact in words.
    pub async fn stop_runs(&self, app: &str, reason: StopReason) {
        let words = if reason == StopReason::AppUpdate {
            "the app was updated"
        } else {
            "the app was disabled"
        };
        self.end_for(app, reason).await;
        self.stop_app_programs(app, words);
        self.stop_app_commands(app, words).await;
    }

    /// Aborts a session's turn, with its queued messages and the ones kept
    /// beside its log, and waits for the session to stop writing, so a
    /// delete that follows never races an append into the store.
    pub async fn stop(&self, session: &str) {
        loop {
            let Some(turn) = self.turns().active.get(session).cloned() else {
                if let Err(e) = self.ports.sessions.clear_queued(session) {
                    self.log(
                        "turn",
                        LogLevel::Error,
                        &format!("{session}: the kept messages were not removed: {e}"),
                    );
                }
                return;
            };
            self.abort(session, &turn);
            turn.ended().await;
        }
    }

    /// Drops what the harness holds for a deleted session: what its turns
    /// saw, its tree lock, its measured history, its turn's budget and its
    /// commands.
    pub async fn forget(&self, session: &str) {
        {
            let mut turns = self.turns();
            turns.failures.remove(session);
            turns.prefixes.remove(session);
            turns.seen.remove(session);
        }
        self.tree
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(session);
        self.compaction.forget(session);
        self.budgets.forget(session);
        self.forget_programs(session);
        self.forget_commands(session).await;
    }

    /// A turn waiting on a card is left as it is at shutdown: the log holds
    /// the open card, and the next boot restores it with its id.
    fn parked(&self, session: &str) -> bool {
        self.ports
            .sessions
            .summary(session)
            .ok()
            .flatten()
            .is_some_and(|s| s.status == ports::contract::session::SessionStatus::RequiresAction)
    }

    fn unparked(&self) -> Vec<Arc<ActiveTurn>> {
        let active: Vec<(String, Arc<ActiveTurn>)> = self
            .turns()
            .active
            .iter()
            .map(|(id, t)| (id.clone(), t.clone()))
            .collect();
        active
            .into_iter()
            .filter(|(id, _)| !self.parked(id))
            .map(|(_, t)| t)
            .collect()
    }

    /// Waits for the running turns, or for the bound, whichever comes
    /// first; answers how many are still running.
    pub async fn drain(&self, bound: Duration) -> usize {
        let running = self.unparked();
        if running.is_empty() {
            return 0;
        }
        let _ = tokio::time::timeout(bound, join_all(running.iter().map(|t| t.ended()))).await;
        self.unparked().len()
    }

    /// The one abort on the shutdown path: what the drain's bound left.
    pub async fn close_all(&self) {
        let running = self.unparked();
        for turn in &running {
            turn.signal.cancel();
        }
        join_all(running.iter().map(|t| t.ended())).await;
    }

    /// The agent a session runs and the card its turns run on, or the
    /// reason in words that either is missing.
    fn definition_of(&self, state: &SessionState) -> Result<(AgentOf, Card), String> {
        let agent = self
            .ports
            .agents
            .agent_of(&state.created.app, &state.created.agent)?;
        let card =
            self.ports
                .models
                .resolve(&state.created.app, &agent.agent, state.model.as_deref())?;
        Ok((agent, card))
    }

    /// `definition_of`, its card asked again while it may come with this
    /// computer's Server, which may still be starting, so a turn that
    /// begins beside its start, such as a kept message's at the platform's
    /// start, runs once the Server answers. A Stop ends the wait.
    async fn definition_once_up(
        &self,
        state: &SessionState,
        signal: &CancellationToken,
    ) -> Result<(AgentOf, Card), String> {
        let agent = self
            .ports
            .agents
            .agent_of(&state.created.app, &state.created.agent)?;
        loop {
            let card =
                self.ports
                    .models
                    .resolve(&state.created.app, &agent.agent, state.model.as_deref());
            let waits = card.is_err()
                && self.ports.models.awaits_server(
                    &state.created.app,
                    &agent.agent,
                    state.model.as_deref(),
                );
            if !waits {
                return card.map(|card| (agent, card));
            }
            tokio::select! {
                () = signal.cancelled() => return card.map(|card| (agent, card)),
                () = tokio::time::sleep(SERVER_WAIT) => {}
            }
        }
    }

    /// The model's view of a session's branch after both tiers, and the
    /// tokens its history takes.
    fn view_of(
        &self,
        session: &str,
        state: &SessionState,
        card: &Card,
        held: &HeldPrefix,
        t: &Thresholds,
        block: &str,
    ) -> Result<(Vec<Entry>, Vec<ChatMessage>, u64), String> {
        let path = self.ports.sessions.leaf_path(session)?;
        let fold = fold_of(state);
        let projection = self.project(state, fold.as_ref(), &path);
        let descriptions = descriptions_of(state);
        let blocks = blocks_of(&state.entries);
        let messages = messages_of(
            &projection.path,
            block,
            &ViewOptions {
                vision: card.vision,
                descriptions: &descriptions,
                summary: projection.summary.as_deref(),
                roots: &held.roots,
                skills: &held.skills,
                blocks: &blocks,
                turn: state.open_turn.as_deref(),
            },
        );
        let history = self.estimate(session, state, &projection, &messages, t.prompt);
        Ok((path, messages, history))
    }

    /// Starts loading the model the next turn of a composer runs on, with
    /// the context that turn asks for: a session's next turn, or the first
    /// turn of a conversation the person starts in an app, with the roots
    /// its message attaches from the shelf, as the attach routes make
    /// them. Nothing waits for the load.
    pub fn warm(&self, request: &WarmRequest) -> Result<(), String> {
        let (session, mut state, folders, files) = match request {
            WarmRequest::Session { session, folders } => (
                session.as_str(),
                self.ports
                    .sessions
                    .open(session)?
                    .ok_or_else(|| format!("no session {session}"))?,
                folders,
                &[][..],
            ),
            WarmRequest::App {
                app,
                project,
                model,
                folders,
                files,
            } => (
                "",
                draft(app, project.clone(), model.clone()),
                folders,
                files.as_slice(),
            ),
        };
        let (agent, card) = self.definition_of(&state)?;
        for folder in folders {
            attach_root(
                &mut state.roots,
                folder_root(resolved(Path::new(&folder.path)), folder.mode),
            );
        }
        if !files.is_empty() {
            let skills = self.skills_of(&state.created.app, &agent.agent);
            let reach = self.roots_of(&state, &agent.agent, &skills)?;
            for file in files {
                let path = resolved(Path::new(file));
                if writable_holder(&reach, Path::new(&path)).is_none() {
                    attach_root(&mut state.roots, file_root(path));
                }
            }
        }
        let (card, held) = self.sized(session, &state, &agent, card, false)?;
        self.ports.models.warm(&card, asked_context(&card, &held));
        Ok(())
    }

    /// The prompt a session sends next, for the harness view.
    pub async fn harness_view(&self, session: &str) -> Result<HarnessView, String> {
        let state = self
            .ports
            .sessions
            .open(session)?
            .ok_or_else(|| format!("no session {session}"))?;
        let (agent, card) = self.definition_of(&state)?;
        let before = self.seen_of(session);
        let (card, held) = self.sized(session, &state, &agent, card, false)?;
        let path = self.ports.sessions.leaf_path(session)?;
        let visible = visible(&state, &path);
        let mut facts = turn_facts(&state, &visible, &self.config.deny_read);
        facts.extend(self.index_facts(&state, &held, &visible));
        facts.extend(self.helper_ends(session, &state));
        let (window_facts, _) = self.workspace_facts(
            session,
            &state.created.app,
            &held,
            card.context_tokens,
            &state.entries,
            &visible,
        );
        facts.extend(window_facts);
        facts.extend(self.told_changes(&state.created.app, before.as_ref(), &held));
        let block = turn_block(&facts);
        let t = thresholds_of(card.context_tokens, held.sent.prefix.tokens());
        let (_, _, history) = self.view_of(session, &state, &card, &held, &t, &block)?;
        let running = self.turns().active.contains_key(session);
        Ok(HarnessView {
            model: card.id.clone(),
            context_tokens: card.context_tokens,
            layers: held.sent.prefix.layers.clone(),
            tools: held.sent.prefix.tool_costs.clone(),
            deferred: FoundTools {
                found: found_tools(&state.entries),
            },
            turn_block: block,
            prefix_hash: held.sent.prefix.hash.clone(),
            estimate: ContextEstimate {
                prompt: t.prompt,
                history,
                reserve: t.reserve,
                fold: t.fold,
            },
            spent: SpentTokens {
                tokens: state.spent.tokens,
                rounds: state.spent.rounds,
            },
            roots: held.roots.clone(),
            budget: running.then(|| self.budgets.of(session)).flatten(),
        })
    }

    /// Has the vision model read one picture of the leaf path again; the
    /// newest description is the one the next turn carries. Refused with
    /// `turn-running` while a turn runs.
    pub async fn redescribe(
        &self,
        session: &str,
        asset: &str,
        signal: &CancellationToken,
    ) -> Result<(), String> {
        let state = self
            .ports
            .sessions
            .open(session)?
            .ok_or_else(|| format!("no session {session}"))?;
        if self.is_running(session) {
            return Err("turn-running".into());
        }
        let (agent, card) = self.definition_of(&state)?;
        let (card, held) = self.sized(session, &state, &agent, card, false)?;
        self.describe_images(session, &state, &card, &held, signal, Some(asset))
            .await
    }

    /// Describes the pictures on the leaf path that have no description
    /// yet, the person's and the ones tools answered, or only the picture
    /// `again` names, and records each as an `asset.described` entry. A
    /// message's or a result's pictures share a quarter of the usable
    /// window; the vision model is this device's own, and its absence is
    /// recorded so nothing reaches the model undeclared. Descriptions are
    /// made one at a time, because the vision model shares the device with
    /// the chat model.
    async fn describe_images(
        &self,
        session: &str,
        state: &SessionState,
        card: &Card,
        held: &HeldPrefix,
        signal: &CancellationToken,
        again: Option<&str>,
    ) -> Result<(), String> {
        let path = self.ports.sessions.leaf_path(session)?;
        let usable = thresholds_of(card.context_tokens, held.sent.prefix.tokens()).usable;
        // A card that sees gets these pictures' pixels; each is described
        // once it leaves that window, which is when its words are first
        // read.
        let pixelled = if card.vision {
            pixel_entries(&path)
        } else {
            HashSet::new()
        };
        for entry in &path {
            if again.is_none() && pixelled.contains(&entry.id) {
                continue;
            }
            let images = pictures_of(entry);
            let wanted: Vec<&(String, String, String)> = images
                .iter()
                .filter(|(asset, _, _)| match again {
                    None => !state.descriptions.contains_key(asset),
                    Some(again) => asset == again,
                })
                .collect();
            if wanted.is_empty() {
                continue;
            }
            let max_tokens =
                (usable as f64 * DESCRIPTION_SHARE / images.len() as f64).floor() as u64;
            for (asset, media_type, name) in wanted {
                if signal.is_cancelled() {
                    return Ok(());
                }
                let target = self.ports.models.vision(card);
                let body = match target {
                    None => EntryBody::AssetDescribed {
                        asset: asset.clone(),
                        model: None,
                        label: None,
                        text: None,
                        reason: Some(DescriptionFailure::VisionModelAbsent),
                        usage: None,
                    },
                    Some(target) if max_tokens < DESCRIPTION_MIN_TOKENS => {
                        EntryBody::AssetDescribed {
                            asset: asset.clone(),
                            model: Some(target.card),
                            label: None,
                            text: None,
                            reason: Some(DescriptionFailure::OverBudget),
                            usage: None,
                        }
                    }
                    Some(target) => {
                        let described = match self.ports.outlet.read(asset) {
                            Ok(bytes) => {
                                self.ports
                                    .models
                                    .describe(&target, &bytes, media_type, max_tokens, signal)
                                    .await
                            }
                            Err(e) => Err(e),
                        };
                        match described {
                            Ok(described) => EntryBody::AssetDescribed {
                                asset: asset.clone(),
                                model: Some(target.card),
                                label: Some(target.label),
                                text: Some(described.text),
                                reason: None,
                                usage: described.usage,
                            },
                            Err(_) if signal.is_cancelled() => return Ok(()),
                            Err(e) => {
                                self.log(
                                    "vision",
                                    LogLevel::Warn,
                                    &format!("{session}: {name}: {e}"),
                                );
                                EntryBody::AssetDescribed {
                                    asset: asset.clone(),
                                    model: Some(target.card),
                                    label: None,
                                    text: None,
                                    reason: Some(DescriptionFailure::EngineFailed),
                                    usage: None,
                                }
                            }
                        }
                    }
                };
                let entry =
                    self.ports
                        .sessions
                        .append(session, body, core_options(Origin::User, false))?;
                self.emit_entry(entry);
            }
        }
        Ok(())
    }

    /// The project a session is filed in, when it still exists.
    fn project_of(&self, state: &SessionState) -> Option<ports::agents::Project> {
        self.ports.agents.project(state.project.as_deref()?)
    }

    /// The skills an app's agent carries: the app's folders first, then the
    /// skills the app added while it ran, then the person's own, then those
    /// other enabled apps offer to it, each where the name is still free.
    pub fn skills_of(&self, app: &str, agent: &AgentDefinition) -> Vec<SkillRow> {
        let on = |rows: Vec<SkillRow>| -> Vec<SkillRow> {
            rows.into_iter()
                .map(|row| self.switches.mark(row))
                .filter(|row| row.enabled)
                .collect()
        };
        let mut lists = Vec::new();
        if let Some(dir) = self.ports.agents.dir(app) {
            for folder in agent.skills.iter().flatten() {
                lists.push(on(scan_skills(
                    &dir.join(&folder.0),
                    &SkillOrigin::App(app.to_string()),
                )));
            }
        }
        lists.push(on(scan_skills(
            &self.config.app_skills.folder(app),
            &SkillOrigin::App(app.to_string()),
        )));
        lists.push(on(scan_skills(
            &self.config.data_root.join("skills"),
            &SkillOrigin::User,
        )));
        for (offerer, folder) in self.ports.agents.offered_skills(app) {
            lists.push(on(scan_skills(&folder, &SkillOrigin::App(offerer))));
        }
        merge_skills(lists).skills
    }

    /// The roots a session reaches now: the well-known and granted ones,
    /// the project's folder, the memory store and the skill folders.
    fn roots_of(
        &self,
        state: &SessionState,
        agent: &AgentDefinition,
        skills: &[SkillRow],
    ) -> Result<Vec<SessionRoot>, String> {
        let project = self.project_of(state);
        let memory = self.memory.root_for(
            &state.created.app,
            agent,
            project.as_ref().map(|p| p.id.as_str()),
        )?;
        let grants = self.ports.policy.grants(
            &PrincipalRef::App {
                id: state.created.app.clone(),
            },
            Some(&state.created.authority_session),
        );
        let mut roots = self
            .roots
            .roots_for(&state.created.app, agent, &state.roots, &grants);
        if let Some(project) = &project {
            roots.push(project_root(&project.folder));
        }
        roots.extend(memory);
        roots.extend(skill_roots(skills));
        Ok(roots)
    }

    /// The roots and the skills a session reaches now, as its next turn
    /// sees them, or the reason in words its agent cannot run.
    pub fn reach_of(&self, session: &str) -> Result<(Vec<SessionRoot>, Vec<SkillRow>), String> {
        let state = self
            .ports
            .sessions
            .open(session)?
            .ok_or_else(|| format!("no session {session}"))?;
        let agent = self
            .ports
            .agents
            .agent_of(&state.created.app, &state.created.agent)?;
        let skills = self.skills_of(&state.created.app, &agent.agent);
        let roots = self.roots_of(&state, &agent.agent, &skills)?;
        Ok((roots, skills))
    }

    /// The project's instructions and the AGENTS.md at the project folder's
    /// root, or at the workspace root when the session has no project.
    fn project_text(&self, state: &SessionState) -> String {
        let project = self.project_of(state);
        let folder = project.as_ref().map_or_else(
            || self.roots.workspace_dir(&state.created.app),
            |p| p.folder.clone().into(),
        );
        let agents = std::fs::read_to_string(folder.join("AGENTS.md")).unwrap_or_default();
        [
            project
                .as_ref()
                .map(|p| js::trim(&p.instructions).to_string())
                .unwrap_or_default(),
            js::trim(&agents).to_string(),
        ]
        .into_iter()
        .filter(|t| !t.is_empty())
        .collect::<Vec<_>>()
        .join("\n\n")
    }

    /// The prefix, or the words for an app whose files could not be read,
    /// such as a prompt file that is gone.
    fn readable(
        &self,
        session: &str,
        state: &SessionState,
        agent: &AgentOf,
        card: &Card,
        keep: bool,
    ) -> Result<Arc<HeldPrefix>, String> {
        self.hold(session, state, agent, card, keep)
            .map_err(|e| format!("the app's files could not be read: {e}"))
    }

    /// The card a turn sizes its requests on, with the prefix held for it.
    /// A card whose provider loads the model with the context a request
    /// needs takes at least the window that leaves its prefix the asked
    /// room; any other card whose window leaves less than the least room
    /// refuses in words, because no compaction makes room beside a prompt
    /// that alone fills the window.
    fn sized(
        &self,
        session: &str,
        state: &SessionState,
        agent: &AgentOf,
        card: Card,
        keep: bool,
    ) -> Result<(Card, Arc<HeldPrefix>), String> {
        let held = self.readable(session, state, agent, &card, false)?;
        let kept = |held: Arc<HeldPrefix>| {
            if keep {
                self.turns()
                    .prefixes
                    .insert(session.to_string(), held.clone());
            }
            held
        };
        let prompt = held.sent.prefix.tokens();
        if !card.sized {
            let least = window_for(prompt, LEAST_ROOM_TOKENS);
            if least > card.context_tokens {
                return Err(format!(
                    "{} has a context window of {} tokens, and {} needs about {} for the instructions, the tools and the conversation. Pick a model with a larger context window.",
                    card.label,
                    grouped(card.context_tokens),
                    agent.agent.name,
                    grouped(least)
                ));
            }
            return Ok((card, kept(held)));
        }
        let asked = window_for(prompt, ASKED_ROOM_TOKENS);
        if asked <= card.context_tokens {
            return Ok((card, kept(held)));
        }
        // The prefix lists more of the tools in a larger window, so it is
        // held again at the window it asks for.
        let mut card = Card {
            context_tokens: asked,
            ..card
        };
        let held = self.readable(session, state, agent, &card, keep)?;
        card.context_tokens = asked.max(window_for(held.sent.prefix.tokens(), ASKED_ROOM_TOKENS));
        Ok((card, held))
    }

    /// The window a turn plans its next request with: the window the
    /// card's provider states now, which a Server states as the window the
    /// runtime allocated once the model is loaded; and on a provider that
    /// loads the context a request states, at least that context.
    fn planned(&self, card: &Card, held: &HeldPrefix) -> u64 {
        let now = self
            .ports
            .models
            .window(card)
            .unwrap_or(card.context_tokens);
        asked_context(card, held).map_or(now, |asked| now.max(asked))
    }

    /// The prefix for a definition: the one the conversation sends, while
    /// `Sent` says it holds, beside what the definition, the roots and the
    /// tools make now, which is built again when they differ from what the
    /// running turn holds. A turn keeps what it holds until it ends; a look
    /// at the prefix from outside a turn does not.
    fn hold(
        &self,
        session: &str,
        state: &SessionState,
        agent: &AgentOf,
        card: &Card,
        keep: bool,
    ) -> Result<Arc<HeldPrefix>, String> {
        let app = &state.created.app;
        let skills = self.skills_of(app, &agent.agent);
        let roots = self.roots_of(state, &agent.agent, &skills)?;
        let project = self.project_text(state);
        let memory_root = roots
            .iter()
            .find(|r| r.kind == ports::contract::session::RootKind::Memory);
        let memory = memory_root
            .and_then(|r| self.memory.index(&r.path))
            .unwrap_or_default();
        let memory_key = sha256(&memory);
        let unkept = self.memory.unkept(
            app,
            &agent.agent,
            self.project_of(state).as_ref().map(|p| p.id.as_str()),
        );
        // A helper starts no helpers of its own.
        let names: Vec<String> = agent
            .agent
            .tools
            .iter()
            .flatten()
            .filter(|name| {
                state.created.spawned_by.is_none() || !HELPER_TOOLS.contains(&name.as_str())
            })
            .cloned()
            .collect();
        // The listing exists only for an agent that names the bridge.
        let bridged = names.iter().any(|n| n == "tool_search");
        let listing = if bridged {
            self.ports.capabilities.listing(app, card.context_tokens)
        } else {
            String::new()
        };
        let bridge = self.shared_bridge(
            app,
            if bridged {
                self.ports.capabilities.callable(app)
            } else {
                Vec::new()
            },
        );
        let listing_key = sha256(&listing);
        let agents = self
            .ports
            .agents
            .manifest(app)
            .and_then(|m| m.agents)
            .unwrap_or_default();
        let mut tools: Vec<Arc<Tool>> = Vec::new();
        if let Some(schema) = result_asked(state, &agent.agent) {
            tools.push(Arc::new(crate::helpers::finish_tool(schema.clone())));
        }
        if memory_root.is_some() {
            tools.push(Arc::new(crate::tools::memory::memory_tool()));
        }
        let jobs = if names.iter().any(|n| n == "generate") {
            self.ports.models.job_cards(app)
        } else {
            Vec::new()
        };
        tools.extend(
            crate::tools::core_tools(&names, &agents, &jobs)
                .into_iter()
                .map(Arc::new),
        );
        tools.extend(
            self.ports
                .tools
                .own(app)
                .into_iter()
                .filter(|t| names.contains(&t.definition.name))
                .map(|t| Arc::new(Tool::remote(t))),
        );
        // The connectors the person keeps loaded for an agent that names the
        // bridge add their tools as the agent's own; a name the agent's
        // tools already hold stays theirs.
        if bridged {
            for entry in self.ports.capabilities.loaded(app) {
                if tools.iter().any(|t| t.name() == entry.name) {
                    continue;
                }
                if let Ok(tool) = self.ports.tools.of(&entry) {
                    tools.push(Arc::new(Tool::remote(tool)));
                }
            }
        }
        // A program's tools come last: their description names the others.
        let carried = tools.clone();
        tools.extend(
            crate::tools::program::program_tools(&carried)
                .into_iter()
                .filter(|t| names.iter().any(|n| n == t.name()))
                .map(Arc::new),
        );
        let small = is_small(card);
        let calls = names.iter().any(|n| n == "tool_call");
        let deferred: Vec<&Arc<Tool>> = tools
            .iter()
            .filter(|t| small && calls && size::deferred(t))
            .collect();
        let definitions: Vec<ToolDefinition> = tools
            .iter()
            .filter(|t| !deferred.iter().any(|d| Arc::ptr_eq(d, t)))
            .map(|t| t.listed(small))
            .collect();
        let deferred_text = [deferred_words(&deferred), listing]
            .into_iter()
            .filter(|text| !text.is_empty())
            .collect::<Vec<_>>()
            .join("\n\n");
        let roots_json = js::stringify(&serde_json::to_value(&roots).unwrap_or_default());
        let tool_text = js::stringify(&serde_json::to_value(&definitions).unwrap_or_default());
        let start = start_folder(&state.roots);
        let start_handle = names
            .iter()
            .any(|n| n == "bash" || n == "python")
            .then(|| start.map_or("workspace", |r| r.handle.as_str()));
        let listed = root_words(&roots, &state.roots, start_handle);
        let roots_text = match unkept {
            Some(words) => format!("{listed}\n\n{words}"),
            None => listed,
        };
        let inputs_key = sha256(&format!(
            "{roots_text}{roots_json}{tool_text}{project}{memory_key}{listing_key}"
        ));
        let fold = state
            .fold
            .and_then(|at| state.entries.get(at))
            .map(|e| e.id.clone());
        let parts = removable(&roots, &memory);
        let sends = |sent: &Sent| {
            sent.revision == agent.revision
                && sent.model == card.id
                && sent.fold == fold
                && (card.sized || sent.context_tokens == card.context_tokens)
                && sent.parts.is_subset(&parts)
        };
        let previous = self.turns().prefixes.get(session).cloned();
        let live = match &previous {
            Some(held)
                if held.revision == agent.revision
                    && held.model == card.id
                    && held.context_tokens == card.context_tokens
                    && held.inputs_key == inputs_key =>
            {
                if sends(&held.sent) {
                    return Ok(held.clone());
                }
                held.live.clone()
            }
            _ => {
                let app_dir = self.ports.agents.dir(app).unwrap_or_default();
                build_prefix(PrefixInput {
                    agent: &agent.agent,
                    app_dir: &app_dir,
                    person_dir: &self.config.data_root.join("prompt"),
                    context_tokens: card.context_tokens,
                    tools: definitions.iter().collect(),
                    roots: roots_text,
                    skills: skills_index(
                        &skills,
                        (card.context_tokens as f64 * 0.05).floor() as u64,
                        small,
                    ),
                    deferred: deferred_text,
                    project,
                    memory,
                })?
            }
        };
        let kept = previous
            .map(|held| held.sent.clone())
            .or_else(|| self.seen_of(session).map(|seen| seen.sent))
            .filter(|sent| sends(sent));
        let renewed = kept.is_none();
        let sent = kept.unwrap_or_else(|| {
            Arc::new(Sent {
                revision: agent.revision.clone(),
                model: card.id.clone(),
                context_tokens: card.context_tokens,
                fold,
                prefix: live.clone(),
                tools: definitions.clone(),
                parts,
            })
        });
        let fresh = Arc::new(HeldPrefix {
            revision: agent.revision.clone(),
            model: card.id.clone(),
            context_tokens: card.context_tokens,
            inputs_key,
            sent,
            live,
            bridge,
            tools,
            listed: definitions,
            start: start.map(|r| PathBuf::from(&r.path)),
            roots,
            skills,
        });
        if keep {
            let mut turns = self.turns();
            // A prefix built anew holds all that stands now, which the
            // model is then told by it.
            if renewed && let Some(seen) = turns.seen.get_mut(session) {
                seen.told = fresh.told();
            }
            turns.prefixes.insert(session.to_string(), fresh.clone());
        }
        Ok(fresh)
    }

    /// The bridge tools an app can call, as one list that every session
    /// which saw the same tools holds.
    fn shared_bridge(&self, app: &str, now: Vec<Callable>) -> Arc<[Callable]> {
        let mut turns = self.turns();
        if let Some(held) = turns.bridges.get(app)
            && **held == *now
        {
            return held.clone();
        }
        let shared: Arc<[Callable]> = now.into();
        turns.bridges.insert(app.to_string(), shared.clone());
        shared
    }

    /// What the window that shows the conversation holds as the turn
    /// starts, with the tools of the apps whose screens the person sees,
    /// fenced, since it names apps and tools in their own words; then, for
    /// an agent with the bridge, how to call those tools. Nothing while no
    /// window shows it, and nothing while the apps it shows and their tools
    /// are the ones the last block the model still sees named, so a turn
    /// adds these lines only when they changed or a fold took the block that
    /// named them. With them comes the hash of the apps
    /// and the tools, which the turn keeps. The tools are named here, never
    /// added to the request's tool list, so the prefix stays the same while
    /// the person looks at other apps.
    fn workspace_facts(
        &self,
        session: &str,
        app: &str,
        held: &HeldPrefix,
        window: u64,
        entries: &[Entry],
        visible: &HashSet<&str>,
    ) -> (Vec<String>, Option<String>) {
        let Some(shown) = self.ports.workspace.shown(session) else {
            return (Vec::new(), None);
        };
        let mut apps = shown.apps.clone();
        js::sort(&mut apps);
        let mut tools: Vec<&str> = held
            .bridge
            .iter()
            .filter(|t| !t.connector && shown.apps.contains(&t.source))
            .map(|t| t.signature.as_str())
            .collect();
        tools.sort_unstable();
        let key = sha256(&format!("{}\0{}", apps.join("\n"), tools.join("\n")));
        let last = entries.iter().rev().find_map(|e| match &e.body {
            EntryBody::TurnStarted {
                shown: Some(shown),
                block: Some(block),
                ..
            } if visible.contains(block.after.as_str()) => Some(shown.as_str()),
            _ => None,
        });
        if last == Some(key.as_str()) {
            return (Vec::new(), None);
        }
        let named = held.tool("tool_call").and_then(|_| {
            self.ports.capabilities.named(
                app,
                &shown.apps,
                (window as f64 * SHOWN_TOOLS_SHARE).floor() as u64,
            )
        });
        let Some(named) = named else {
            return (vec![fenced("workspace", &shown.words)], Some(key));
        };
        (
            vec![
                fenced(
                    "workspace",
                    &format!(
                        "{}\nThe tools of these apps, and of the apps with no tile of their own:\n{named}",
                        shown.words
                    ),
                ),
                SHOWN_TOOLS_USE.into(),
            ],
            Some(key),
        )
    }

    /// The tools beyond the agent's own list that best match the newest
    /// message of the person, fenced, since they name tools in their apps'
    /// own words, and how to call them; nothing for an agent with no
    /// bridge, or a message that no tool matches.
    fn hinted_facts(&self, app: &str, held: &HeldPrefix, path: &[Entry]) -> Vec<String> {
        if held.tool("tool_call").is_none() {
            return Vec::new();
        }
        let Some(message) = path.iter().rev().find_map(|e| match &e.body {
            EntryBody::UserMessage { parts, .. } => Some(
                parts
                    .iter()
                    .filter_map(|p| match p {
                        UserPart::Text { text } => Some(text.as_str()),
                        _ => None,
                    })
                    .collect::<Vec<_>>()
                    .join("\n"),
            ),
            _ => None,
        }) else {
            return Vec::new();
        };
        let own: Vec<&str> = held.tools.iter().map(|t| t.name()).collect();
        match self.ports.capabilities.hints(app, &message, &own) {
            Some(lines) => vec![fenced("tool search", &lines), HINTED_TOOLS_USE.into()],
            None => Vec::new(),
        }
    }

    /// The places of the file index the conversation's search reads, or
    /// that the index holds none yet, for an agent that holds file_search,
    /// unless a block the model still sees says the same.
    fn index_facts(
        &self,
        state: &SessionState,
        held: &HeldPrefix,
        visible: &HashSet<&str>,
    ) -> Vec<String> {
        if held.tool("file_search").is_none() {
            return Vec::new();
        }
        let reads = search::reach(
            held.roots.clone(),
            self.ports.policy.level(&state.created.app),
            &self.config.deny_read,
        );
        let places = self.ports.index.places();
        let fact = if places.is_empty() {
            Some(if held.tool("grep").is_some() && held.tool("find").is_some() {
                "The file index holds no place yet, so file_search reads nothing: search the person's files with grep for words and find for names."
            } else {
                "The file index holds no place yet, so file_search reads nothing."
            }
            .to_string())
        } else {
            search::places_fact(&places, state.place.as_deref(), &held.roots, &reads)
        };
        let Some(fact) = fact else {
            return Vec::new();
        };
        let told = state.entries.iter().any(|e| {
            matches!(
                &e.body,
                EntryBody::TurnStarted { block: Some(block), .. }
                    if visible.contains(block.after.as_str()) && block.text.contains(&fact)
            )
        });
        if told { Vec::new() } else { vec![fact] }
    }

    /// The tools a session's prefix holds that its requests do not list,
    /// which tool_call runs.
    pub(crate) fn unlisted(&self, session: &str) -> Vec<Arc<Tool>> {
        let Some(held) = self.turns().prefixes.get(session).cloned() else {
            return Vec::new();
        };
        held.tools
            .iter()
            .filter(|t| !held.sent.tools.iter().any(|d| d.name == t.name()))
            .cloned()
            .collect()
    }

    /// The names of the tools the model of a session calls: those of its
    /// own list, and, where the list holds tool_call, those beyond it that
    /// tool_call runs.
    pub(crate) fn tools_seen(&self, session: &str, app: &str) -> (Vec<String>, Vec<String>) {
        let Some(held) = self.turns().prefixes.get(session).cloned() else {
            return (Vec::new(), Vec::new());
        };
        let own: Vec<String> = held.tools.iter().map(|t| t.name().to_string()).collect();
        let deferred = if held.tool("tool_call").is_some() {
            self.ports
                .capabilities
                .callable(app)
                .into_iter()
                .map(|c| c.name)
                .filter(|name| !own.contains(name))
                .collect()
        } else {
            Vec::new()
        };
        (own, deferred)
    }

    /// What changed since the model of a session was last told: the layers
    /// and the tools of a prefix the conversation still sends, and the
    /// bridge tools when the listing changed.
    fn told_changes(&self, app: &str, before: Option<&Seen>, held: &HeldPrefix) -> Vec<String> {
        let Some(before) = before else {
            return Vec::new();
        };
        let mut facts = Vec::new();
        if before.sent.prefix.hash == held.sent.prefix.hash {
            facts.extend(prefix_changes(&before.told, held));
        }
        let listing = held
            .live
            .layers
            .iter()
            .find(|l| l.name == "deferred")
            .map(|l| sha256(&l.text));
        if told_hash(&before.told.layers, "deferred") != listing.as_deref() {
            let waiting = |name: &str| {
                self.ports
                    .capabilities
                    .resolve(app, name)
                    .is_some_and(|e| e.state == ports::contract::harness::CapabilityState::Pending)
            };
            facts.extend(bridge_changes(&before.told.bridge, &held.bridge, waiting));
        }
        facts
    }

    /// One line per helper that ended while its parent had no turn running,
    /// since the parent's previous turn ended.
    fn helper_ends(&self, session: &str, state: &SessionState) -> Vec<String> {
        let Some(previous) = state
            .entries
            .iter()
            .rev()
            .find(|e| matches!(e.body, EntryBody::TurnFinished { .. }))
        else {
            return Vec::new();
        };
        let mut lines = Vec::new();
        for helper in self.ports.sessions.helpers(session).unwrap_or_default() {
            if self.is_running(&helper.id) {
                continue;
            }
            let Ok(Some(helper_state)) = self.ports.sessions.open(&helper.id) else {
                continue;
            };
            let end = helper_state
                .entries
                .iter()
                .rev()
                .find_map(|e| match &e.body {
                    EntryBody::TurnFinished { turn, stop_reason } => {
                        Some((e.at.clone(), turn.clone(), *stop_reason))
                    }
                    _ => None,
                });
            let Some((at, turn, reason)) = end else {
                continue;
            };
            if at <= previous.at {
                continue;
            }
            let how = match reason {
                StopReason::EndTurn if result_of(&helper_state.entries, &turn).is_some() => {
                    "finished with a result".to_string()
                }
                StopReason::EndTurn => "finished".to_string(),
                other => helper_end(other)
                    .map(String::from)
                    .unwrap_or_else(|| format!("ended: {}", stop_words(other))),
            };
            lines.push(format!(
                "Your helper {} (\"{}\") {how} since your previous turn; read it with wait_agents.",
                helper.id, helper.title
            ));
        }
        lines
    }

    async fn run(
        &self,
        session: &str,
        turn: &Arc<ActiveTurn>,
        origin: Origin,
        resume: Option<String>,
    ) -> Result<(), String> {
        let signal = turn.signal.clone();
        let turn_id = match resume.clone() {
            Some(turn) => turn,
            None => self.ports.sessions.mint_id(session)?,
        };
        *turn.id.lock().unwrap_or_else(|e| e.into_inner()) = Some(turn_id.clone());
        self.turns().failures.remove(session);
        let Some(state) = self.ports.sessions.open(session)? else {
            return Ok(());
        };
        let app = state.created.app.clone();

        let (agent, card) = match self.definition_once_up(&state, &signal).await {
            Ok(chosen) => chosen,
            Err(_) if signal.is_cancelled() => {
                let stop = turn.stop_with().unwrap_or(StopReason::Cancelled);
                return self.finish(session, &turn_id, origin, stop);
            }
            Err(words) => return self.refuse(session, &turn_id, origin, &words),
        };
        self.budgets.begin(
            session,
            agent.agent.budget.clone().unwrap_or(Budget {
                tokens: None,
                rounds: None,
            }),
        );

        let before = self.seen_of(session);
        let (card, mut held) = match self.sized(session, &state, &agent, card, true) {
            Ok(sized) => sized,
            Err(words) => return self.refuse(session, &turn_id, origin, &words),
        };
        let path = self.ports.sessions.leaf_path(session)?;
        let visible = visible(&state, &path);
        let mut facts = turn_facts(&state, &visible, &self.config.deny_read);
        facts.extend(self.index_facts(&state, &held, &visible));
        facts.extend(self.helper_ends(session, &state));
        let (window_facts, shown) = self.workspace_facts(
            session,
            &app,
            &held,
            card.context_tokens,
            &state.entries,
            &visible,
        );
        facts.extend(window_facts);
        facts.extend(self.hinted_facts(&app, &held, &path));
        facts.extend(self.told_changes(&app, before.as_ref(), &held));
        // A resumed turn keeps the block its start recorded, so what it
        // finds changed is told by the next turn's block, unless its prefix
        // is new and holds it.
        let renewed = before
            .as_ref()
            .is_none_or(|b| b.sent.prefix.hash != held.sent.prefix.hash);
        if resume.is_none() || renewed {
            self.turns().seen.insert(
                session.to_string(),
                Seen {
                    sent: held.sent.clone(),
                    told: held.told(),
                },
            );
        }
        let block = turn_block(&facts);
        let started_by = path.iter().rev().find_map(|e| match e.body {
            EntryBody::UserMessage { .. } => Some(e.id.clone()),
            _ => None,
        });
        let block = started_by
            .filter(|_| !block.is_empty())
            .map(|after| TurnBlock { after, text: block });
        // The block of this turn, whose wrapper a model may copy around its
        // answer: the one this start records, or for a turn it resumes, the
        // one recorded when that turn began.
        let wrapper = match &resume {
            None => block.as_ref().map(|b| b.text.clone()),
            Some(resumed) => state.entries.iter().find_map(|e| match &e.body {
                EntryBody::TurnStarted {
                    turn,
                    block: Some(b),
                    ..
                } if turn == resumed => Some(b.text.clone()),
                _ => None,
            }),
        };
        let mut batch: Option<Vec<Pending>> = None;
        match &resume {
            None => {
                let level = self.ports.policy.level(&app);
                if state.level != Some(level) {
                    let entry = self.ports.sessions.append(
                        session,
                        EntryBody::SessionLevel { level },
                        core_options(origin, false),
                    )?;
                    self.emit_entry(entry);
                }
                let entry = self.ports.sessions.append(
                    session,
                    EntryBody::TurnStarted {
                        turn: turn_id.clone(),
                        model: card.id.clone(),
                        provider: card.provider.clone(),
                        location: card.location,
                        revision: held.revision.clone(),
                        shown: shown.filter(|_| block.is_some()),
                        block,
                        window: Some(self.planned(&card, &held)),
                    },
                    core_options(origin, true),
                )?;
                self.emit_entry(entry);
                // The session's summary reads as running from this entry
                // on, for the lists that show a session's state without
                // reading its log.
                self.ports.outlet.emit(PlatformEvent::SessionChanged {
                    session: session.to_string(),
                });
            }
            Some(_) => batch = Some(self.open_batch(session, &state, &turn_id, &held, &signal)),
        }

        let scope = Arc::new(
            TurnScope::new(
                turn_id.clone(),
                origin,
                card.clone(),
                held.roots.clone(),
                held.start.clone(),
                state.read_paths.clone(),
                turn.stop_with.clone(),
            )
            .searching(state.place.clone()),
        );
        if let Some(pending) = batch.as_ref().filter(|b| !b.is_empty()) {
            let window = self.planned(&card, &held);
            let t = thresholds_of(window, held.sent.prefix.tokens());
            let history = self.view_of(session, &state, &card, &held, &t, "")?.2;
            scope.set_room(room_of(window, &t, t.prompt + history, pending.len()));
        }
        self.enter_turn(session, scope.clone());
        let asked = result_asked(&state, &agent.agent).is_some();
        let mut stop = StopReason::EndTurn;
        let mut reminded = false;
        // A reply that announced a step and made no call, and one that
        // stated figures that nothing it was given holds with no program
        // run in the turn, are each set aside once a turn, and every request
        // after it carries the reminder.
        let mut announced = false;
        let mut figured = false;
        let mut recent: Vec<String> = Vec::new();
        // The calls of the newest reply, and those of them refused as
        // repeats, until their results are in.
        let mut answered: Option<(Vec<String>, HashSet<String>)> = None;
        let mut stuck = 0;
        let mut overflows = 0;
        let mut continued = 0;
        // The window the runtime stated when it refused a request as too
        // large, which this turn plans with from then on.
        let mut stated: Option<u64> = None;
        let mut retries: Vec<Retry> = Vec::new();
        // A fold that failed is not tried again in the same turn: tier 1
        // stays in force and the card stays on screen.
        let mut fold_failed = false;
        let looped: Result<(), String> = async {
            loop {
                let ran = match batch.take().filter(|b| !b.is_empty()) {
                    Some(pending) => {
                        match self
                            .run_batch(session, &turn_id, &scope, pending, &signal)
                            .await
                        {
                            Err(Interrupted) => {
                                stop = StopReason::Interrupted;
                                return Ok(());
                            }
                            Ok(true) => {
                                stop = StopReason::Cancelled;
                                return Ok(());
                            }
                            Ok(false) => {}
                        }
                        true
                    }
                    None => false,
                };
                if ran || answered.is_some() {
                    let entries = self
                        .ports
                        .sessions
                        .open(session)?
                        .map(|s| s.entries)
                        .unwrap_or_default();
                    if result_of(&entries, &turn_id).is_some() {
                        return Ok(());
                    }
                    if let Some((calls, refused)) = answered.take() {
                        stuck = if stalled(&entries, &turn_id, &calls, &refused) {
                            stuck + 1
                        } else {
                            0
                        };
                        if stuck >= STUCK_REPLIES {
                            stop = StopReason::Repeated;
                            return Ok(());
                        }
                    }
                }
                // A reply cut at its length limit that is not continued
                // ends the turn once its calls are answered: a model that
                // ran out of room is often repeating itself, and another
                // round would run to the limit again.
                if stop == StopReason::Length {
                    return Ok(());
                }
                if signal.is_cancelled() {
                    stop = StopReason::Cancelled;
                    return Ok(());
                }
                self.drain_steers(session, turn)?;
                let state = self
                    .ports
                    .sessions
                    .open(session)?
                    .ok_or_else(|| format!("no session {session}"))?;
                // Roots granted mid-turn reach the next round's calls; a
                // fold mid-turn gives the next round a prefix of its own.
                held = self.hold(session, &state, &agent, &card, true)?;
                scope.set_roots(held.roots.clone(), held.start.clone());
                self.describe_images(session, &state, &card, &held, &signal, None)
                    .await?;
                // The history is measured before every model call; past the
                // first threshold old output is cleared, past the second the
                // span that leaves the view is folded, and the view is built
                // again.
                let window = stated.unwrap_or_else(|| self.planned(&card, &held));
                let t = thresholds_of(window, held.sent.prefix.tokens());
                let fresh = |s: &str| -> Result<SessionState, String> {
                    self.ports
                        .sessions
                        .open(s)?
                        .ok_or_else(|| format!("no session {s}"))
                };
                let mut state = fresh(session)?;
                let mut built = self.view_of(session, &state, &card, &held, &t, "")?;
                if built.2 >= t.fold && !fold_failed {
                    let result = self
                        .fold(
                            session,
                            &card,
                            &t,
                            &signal,
                            FoldOptions {
                                minimum: false,
                                focus: fold_focus(&agent.agent, None),
                                history: built.2,
                            },
                        )
                        .await?;
                    fold_failed = !result.folded();
                    state = fresh(session)?;
                    built = self.view_of(session, &state, &card, &held, &t, "")?;
                }
                if self.clear_if_due(session, &state, &built.0, built.2, &t)? {
                    state = fresh(session)?;
                    built = self.view_of(session, &state, &card, &held, &t, "")?;
                }
                // A history that leaves the reply less than its reserve keeps
                // only the newest round's output, then only the newest round,
                // then the newest round's largest results lose their middles.
                if built.2 > t.usable && self.would_clear_more(&state, &built.0, 1) {
                    self.clear_at(session, &built.0, 1)?;
                    state = fresh(session)?;
                    built = self.view_of(session, &state, &card, &held, &t, "")?;
                }
                if built.2 > t.usable && !fold_failed {
                    let result = self
                        .fold(
                            session,
                            &card,
                            &t,
                            &signal,
                            FoldOptions {
                                minimum: true,
                                focus: fold_focus(&agent.agent, None),
                                history: built.2,
                            },
                        )
                        .await?;
                    fold_failed = !result.folded();
                    if result.folded() {
                        state = fresh(session)?;
                        built = self.view_of(session, &state, &card, &held, &t, "")?;
                    }
                }
                if built.2 > t.usable
                    && self.clip_newest(session, &state, &built.0, built.2 - t.usable)?
                {
                    state = fresh(session)?;
                    built = self.view_of(session, &state, &card, &held, &t, "")?;
                }
                if signal.is_cancelled() {
                    stop = StopReason::Cancelled;
                    return Ok(());
                }
                let (path, messages, history) = built;
                // The longest reply the request reserves below. A runtime
                // on a machine the person runs is also given it as its
                // limit, so a model that repeats itself stops there; a cloud
                // service keeps its own limit, because the services name
                // that field differently.
                let declared = agent.agent.model.sampling.clone();
                let longest = declared
                    .as_ref()
                    .and_then(|s| s.max_tokens)
                    .unwrap_or(t.reserve);
                let sampling = if card.location == ModelLocation::Cloud {
                    declared
                } else {
                    let mut s = declared.unwrap_or(Sampling {
                        temperature: None,
                        top_p: None,
                        max_tokens: None,
                    });
                    s.max_tokens = Some(longest);
                    Some(s)
                };
                let mut all = vec![ChatMessage {
                    role: ChatRole::System,
                    content: ChatContent::Text(held.sent.prefix.system()),
                    tool_calls: None,
                    tool_call_id: None,
                    reasoning: None,
                }];
                all.extend(messages);
                remind(&mut all, &retries);
                let request = CompletionRequest {
                    messages: all,
                    tools: (!held.sent.tools.is_empty()).then(|| held.sent.tools.clone()),
                    format: None,
                    sampling,
                    reasoning: if cut_off(&path) == Some(turn_id.as_str()) {
                        Some(Reasoning::None)
                    } else {
                        state
                            .reasoning
                            .filter(|_| card.reasoning_levels.len() > 1)
                            .or(agent.agent.model.reasoning)
                    },
                    repeatable: None,
                    context: asked_context(&card, &held),
                    model: None,
                    options: None,
                };
                let request_leaf_seq = path.last().map_or(0, |e| e.seq);

                // The request reserves its input and its longest reply on
                // every limit above it, and one round; a tree that cannot
                // hold it ends the turn here, and one whose room is reserved
                // by another request waits its turn.
                let reservation = match self
                    .budgets
                    .reserve(session, history + t.prompt + longest, 1, &signal)
                    .await
                {
                    Ok(reservation) => reservation,
                    Err(_) if signal.is_cancelled() => {
                        stop = StopReason::Cancelled;
                        return Ok(());
                    }
                    Err(what) => {
                        self.append_tree(session, origin, |parent| EntryBody::BudgetReached {
                            parent,
                            turn: turn_id.clone(),
                            what,
                        })?;
                        stop = StopReason::Budget;
                        return Ok(());
                    }
                };
                let outcome = self
                    .round(session, &turn_id, &card, &request, &signal, &mut retries)
                    .await;
                self.budgets.settle(reservation);
                // A reply cut off because the window filled up is an
                // overflow too.
                let filled = outcome.stop == AgentStop::Length
                    && outcome.usage.as_ref().is_some_and(|u| {
                        u.estimated.is_none() && u.input + u.output + FULL_WINDOW_SLACK >= window
                    });
                if (outcome.overflow || filled) && overflows < OVERFLOW_STEPS {
                    // The request took more of the window than the estimate
                    // said: the window and the request's size the runtime
                    // stated become the measure the retry makes room by,
                    // and the retry's words replace this round's.
                    self.drop_reply(session);
                    overflows += 1;
                    retries.push(retry(RetryReason::Overflow));
                    let state = fresh(session)?;
                    let measure = match outcome.sizes {
                        Some(sizes) => {
                            stated = Some(sizes.window);
                            Some(Usage {
                                input: sizes.request,
                                output: 0,
                                reasoning: None,
                                estimated: None,
                            })
                        }
                        None if filled => outcome.usage.clone(),
                        None => Some(Usage {
                            input: window,
                            output: 0,
                            reasoning: None,
                            estimated: None,
                        }),
                    };
                    self.measured(session, &state, request_leaf_seq, measure.as_ref());
                    continue;
                }
                let state = fresh(session)?;
                self.measured(session, &state, request_leaf_seq, outcome.usage.as_ref());
                let answer = wrapper.as_deref().map_or(outcome.text.as_str(), |block| {
                    unwrapped(&outcome.text, block)
                });
                // Calls written in the words are read from a reply that
                // ended, never from one cancelled or failed part way, and
                // never from markup the request's own messages hold.
                let view = words_of(&request.messages);
                let (answer, calls) = if !outcome.tool_calls.is_empty() {
                    let calls = outcome
                        .tool_calls
                        .iter()
                        .map(|c| repaired(c, &held.tools))
                        .collect();
                    (answer.to_string(), calls)
                } else if matches!(outcome.stop, AgentStop::EndTurn | AgentStop::Length) {
                    written_calls(answer, &held.tools, &view)
                } else {
                    (answer.to_string(), Vec::new())
                };
                if calls.is_empty()
                    && outcome.stop == AgentStop::EndTurn
                    && !announced
                    && !held.tools.is_empty()
                    && turn.queue().is_empty()
                    && self
                        .announces(&card, &answer, &outcome.reasoning, &view, &signal)
                        .await
                {
                    announced = true;
                    self.drop_reply(session);
                    retries.push(retry(RetryReason::Announced));
                    continue;
                }
                if calls.is_empty()
                    && outcome.stop == AgentStop::EndTurn
                    && !figured
                    && turn.queue().is_empty()
                    && PROGRAMS.iter().any(|n| held.tool(n).is_some())
                    && unworked(&answer, &request.messages, &path, &turn_id, &held)
                {
                    figured = true;
                    self.drop_reply(session);
                    retries.push(retry(RetryReason::Figures));
                    continue;
                }
                let ended = if calls.is_empty() || outcome.stop != AgentStop::EndTurn {
                    outcome.stop
                } else {
                    AgentStop::ToolCalls
                };
                let expanded = self.expand(session, &app, &held, calls)?;
                let tool_calls: Vec<ToolCall> = expanded
                    .iter()
                    .map(|c| ToolCall {
                        id: c.id.clone(),
                        name: c.name.clone(),
                        arguments: c.arguments.clone(),
                    })
                    .collect();
                let mut parts = Vec::new();
                let reasoned = !js::trim(&outcome.reasoning).is_empty();
                if reasoned
                    && answer.is_empty()
                    && tool_calls.is_empty()
                    && matches!(outcome.stop, AgentStop::EndTurn | AgentStop::Length)
                {
                    // A reply whose only words are its reasoning answers
                    // with them, marked as reasoning, also when it reached
                    // its length limit before an answer.
                    parts.push(AgentPart::Text {
                        text: outcome.reasoning.clone(),
                        reasoning: Some(True),
                    });
                } else {
                    if reasoned {
                        parts.push(AgentPart::Reasoning {
                            text: outcome.reasoning.clone(),
                        });
                    }
                    if !answer.is_empty() {
                        parts.push(AgentPart::Text {
                            text: answer.to_string(),
                            reasoning: None,
                        });
                    }
                }
                self.append_tree(session, origin, |parent| EntryBody::AgentMessage {
                    parent,
                    turn: turn_id.clone(),
                    parts,
                    tool_calls: (!tool_calls.is_empty()).then(|| tool_calls.clone()),
                    usage: outcome.usage.clone(),
                    stop: ended,
                    model: card.id.clone(),
                    provider: card.provider.clone(),
                    error: outcome.error.clone(),
                    first_token_ms: outcome.first_token.map(|d| d.as_millis() as u64),
                    retries: (!retries.is_empty()).then(|| std::mem::take(&mut retries)),
                    dropped: (outcome.dropped > 0).then_some(outcome.dropped),
                })?;
                self.drop_reply(session);
                match outcome.stop {
                    AgentStop::Cancelled => {
                        stop = StopReason::Cancelled;
                        return Ok(());
                    }
                    AgentStop::Error => {
                        stop = StopReason::Error;
                        return Ok(());
                    }
                    // A reply cut inside its reasoning goes on with the
                    // reasoning off, unless its reasoning runs in a loop.
                    AgentStop::Length
                        if reasoned
                            && answer.is_empty()
                            && tool_calls.is_empty()
                            && continued < CONTINUATIONS
                            && card.reasoning_levels.contains(&Reasoning::None)
                            && !repeats_itself(&outcome.reasoning) =>
                    {
                        continued += 1;
                        continue;
                    }
                    AgentStop::Length => stop = StopReason::Length,
                    _ => {}
                }
                if !expanded.is_empty() {
                    // The calls share the room the reply left in the window
                    // above the next reply's reserve.
                    let used = outcome
                        .usage
                        .as_ref()
                        .filter(|u| u.estimated.is_none())
                        .map_or(t.prompt + history + tokens_of(&outcome.text), |u| {
                            u.input + u.output
                        });
                    scope.set_room(room_of(window, &t, used, expanded.len()));
                    let calls = expanded.iter().map(|c| c.id.clone()).collect();
                    let (prepared, refused) = self
                        .prepare(
                            session,
                            &turn_id,
                            origin,
                            &app,
                            &state,
                            &held,
                            expanded,
                            &mut recent,
                            &signal,
                        )
                        .await?;
                    batch = Some(prepared);
                    answered = Some((calls, refused));
                    continue;
                }
                recent.clear();
                stuck = 0;
                if signal.is_cancelled() {
                    return Ok(());
                }
                // A session asked for a result is reminded once to answer it
                // with finish; a second end without it has none, and a reply
                // cut at its length ends the turn unreminded.
                let entries = fresh(session)?.entries;
                if turn.queue().is_empty() && asked && result_of(&entries, &turn_id).is_none() {
                    if reminded {
                        stop = StopReason::NoResult;
                        return Ok(());
                    }
                    if stop == StopReason::Length {
                        return Ok(());
                    }
                    reminded = true;
                    let reminder = PostedMessage {
                        parts: vec![UserPart::Text {
                            text: "Call finish now with your result.".into(),
                        }],
                        by: PrincipalRef::Core,
                        origin: Origin::Core,
                    };
                    self.append_message(session, &reminder, reminder.origin, None)?;
                    continue;
                }
                if turn.queue().is_empty() {
                    return Ok(());
                }
            }
        }
        .await;
        if let Err(e) = looped {
            stop = StopReason::Error;
            self.log("turn", LogLevel::Error, &format!("{session}: {e}"));
        }
        if stop == StopReason::Cancelled
            && let Some(reason) = turn.stop_with()
        {
            stop = reason;
        }
        self.leave_turn(session);
        self.finish(session, &turn_id, origin, stop)
    }

    /// Appends a tree entry whose parent is the session's leaf as the
    /// append takes it.
    fn append_tree(
        &self,
        session: &str,
        origin: Origin,
        body: impl FnOnce(Option<String>) -> EntryBody,
    ) -> Result<(), String> {
        let lock = self.tree_lock(session);
        let _held = lock.lock().unwrap_or_else(|e| e.into_inner());
        let parent = self.ports.sessions.leaf(session)?;
        let entry =
            self.ports
                .sessions
                .append(session, body(parent), core_options(origin, false))?;
        self.emit_entry(entry);
        Ok(())
    }

    /// Ends a turn in the log, and answers whoever waits on it.
    fn finish(
        &self,
        session: &str,
        turn: &str,
        origin: Origin,
        stop: StopReason,
    ) -> Result<(), String> {
        let entry = self.ports.sessions.append(
            session,
            EntryBody::TurnFinished {
                turn: turn.to_string(),
                stop_reason: stop,
            },
            core_options(origin, true),
        )?;
        self.emit_entry(entry);
        let waiters = self.turns().waiters.remove(session);
        if let Some(waiters) = waiters {
            let entries = self
                .ports
                .sessions
                .open(session)?
                .map(|s| s.entries)
                .unwrap_or_default();
            let end = end_of(&entries, turn, stop);
            for waiter in waiters {
                let _ = waiter.send(Ok(end.clone()));
            }
        }
        Ok(())
    }

    /// A turn whose agent or card cannot be had: a refused reply, then its
    /// end.
    fn refuse(&self, session: &str, turn: &str, origin: Origin, error: &str) -> Result<(), String> {
        self.append_tree(session, origin, |parent| EntryBody::AgentMessage {
            parent,
            turn: turn.to_string(),
            parts: Vec::new(),
            tool_calls: None,
            usage: None,
            stop: AgentStop::Refused,
            model: String::new(),
            provider: String::new(),
            error: Some(error.to_string()),
            first_token_ms: None,
            retries: None,
            dropped: None,
        })?;
        self.finish(session, turn, origin, StopReason::Refused)
    }

    /// A call of a turn as the dispatcher runs it.
    fn invocation_of(
        &self,
        session: &str,
        state: &SessionState,
        turn: &str,
        call: &str,
        signal: &CancellationToken,
    ) -> Invocation {
        let app = state.created.app.clone();
        Invocation {
            id: call.to_string(),
            under: None,
            caller: app.clone(),
            chain: vec![PrincipalRef::App { id: app.clone() }],
            app,
            depth: 0,
            origin: Origin::Agent,
            session: Some(CallSession {
                id: session.to_string(),
                turn: turn.to_string(),
                authority_session: state.created.authority_session.clone(),
            }),
            signal: signal.clone(),
            activation: None,
            pressed: false,
            given: None,
            opened_path: None,
            on_hold: None,
        }
    }

    /// A reply's calls as the turn runs them: a `tool_call` proposal is
    /// expanded into calls on the underlying tools, so the ladder, the
    /// cards and the transcript see the real names.
    fn expand(
        &self,
        session: &str,
        app: &str,
        held: &HeldPrefix,
        calls: Vec<(ToolCall, Option<Wrote>)>,
    ) -> Result<Vec<Proposed>, String> {
        let bridged = held.tool("tool_call").is_some();
        let mut out = Vec::new();
        for (call, wrote) in calls {
            let own = Proposed {
                id: self.call_id(session)?,
                name: call.name.clone(),
                arguments: call.arguments.clone(),
                deferred: false,
                wrote,
            };
            if call.name != "tool_call" || !bridged {
                // A deferred tool called by its own name is a call through
                // the bridge.
                let deferred = bridged
                    && held.tool(&call.name).is_none()
                    && self.ports.capabilities.resolve(app, &call.name).is_some();
                out.push(Proposed { deferred, ..own });
                continue;
            }
            let calls = serde_json::from_str::<Value>(&call.arguments)
                .ok()
                .and_then(|v| v.get("calls").cloned());
            match calls {
                Some(Value::Array(items)) if !items.is_empty() => {
                    for c in items {
                        let name = c
                            .get("name")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string();
                        let arguments = match c.get("arguments") {
                            Some(a @ (Value::Object(_) | Value::Array(_))) => js::stringify(a),
                            _ => "{}".to_string(),
                        };
                        // A tool of the agent's own list named here runs as
                        // itself.
                        let deferred = held.tool(&name).is_none();
                        out.push(Proposed {
                            id: self.call_id(session)?,
                            name,
                            arguments,
                            deferred,
                            wrote: own.wrote.clone(),
                        });
                    }
                }
                _ => out.push(own),
            }
        }
        Ok(out)
    }

    /// Every prepared call is durable before any runs. A call that repeats
    /// an earlier call of the same message is a model loop inside one reply
    /// and never runs. A refused call is answered right after it is
    /// prepared, so a resumed turn finds its result. Answers the calls to
    /// run, and the ids of those refused as repeats.
    #[allow(clippy::too_many_arguments)]
    async fn prepare(
        &self,
        session: &str,
        turn: &str,
        origin: Origin,
        app: &str,
        state: &SessionState,
        held: &HeldPrefix,
        expanded: Vec<Proposed>,
        recent: &mut Vec<String>,
        signal: &CancellationToken,
    ) -> Result<(Vec<Pending>, HashSet<String>), String> {
        let mut batch = Vec::new();
        let mut repeated = HashSet::new();
        let mut seen = HashSet::new();
        for call in expanded {
            let key = format!("{}\0{}", call.name, call.arguments);
            if recent.len() >= LOOP_LIMIT {
                recent.remove(0);
            }
            recent.push(key.clone());
            let looping = (recent.len() >= LOOP_LIMIT
                && recent.iter().all(|k| *k == key)
                && !COLLECTING.contains(&call.name.as_str()))
                || seen.contains(&key);
            seen.insert(key);
            let mut args = Args::new();
            let mut parse_error = None;
            if js::trim(&call.arguments).is_empty() {
            } else {
                match serde_json::from_str::<Value>(&call.arguments) {
                    Ok(Value::Object(map)) => args = map,
                    Ok(_) => parse_error = Some("the arguments are not a JSON object"),
                    Err(_) => parse_error = Some("the arguments are not valid JSON"),
                }
            }
            let invocation = self.invocation_of(session, state, turn, &call.id, signal);
            let mut tool = held.tool(&call.name);
            let mut deferred_refusal = None;
            if call.deferred {
                match self.resolve(&invocation, &call.name) {
                    Ok(found) => tool = Some(found),
                    Err(refusal) => deferred_refusal = Some(refusal),
                }
            }
            let mut chain = vec![PrincipalRef::App {
                id: app.to_string(),
            }];
            if let Some(tool) = &tool {
                chain.extend(tool.chain.iter().cloned());
            }
            let (name, arguments, repaired) = match &call.wrote {
                Some(wrote) => (
                    wrote.name.clone(),
                    wrote.arguments.clone(),
                    Some(Repaired {
                        name: call.name.clone(),
                        arguments: call.arguments.clone(),
                        written: wrote.written.then_some(True),
                    }),
                ),
                None => (call.name.clone(), call.arguments.clone(), None),
            };
            let entry = self.ports.sessions.append(
                session,
                EntryBody::CallPrepared {
                    call_id: call.id.clone(),
                    turn: turn.to_string(),
                    under: None,
                    name,
                    arguments,
                    context: context_of(&invocation, chain),
                    pin: tool
                        .as_ref()
                        .and_then(|t| t.capability.as_ref().map(|c| c.pin.clone())),
                    label: tool.as_ref().and_then(|t| t.label.clone()),
                    repaired,
                },
                core_options(origin, true),
            )?;
            self.emit_entry(entry);
            let refusal = if looping {
                repeated.insert(call.id.clone());
                Some(format!(
                    "refused: the same call {LOOP_LIMIT} times in a row"
                ))
            } else if let Some(error) = parse_error {
                Some(format!("refused: {error}"))
            } else if let Some(skill) = held
                .skills
                .iter()
                .find(|s| tool.is_none() && s.name == call.name)
            {
                Some(format!(
                    "refused: {} is a skill, not a tool. Read its steps with read, root \"{}\" and path \"SKILL.md\", then follow them.",
                    skill.name,
                    skill_handle(&skill.path)
                ))
            } else if let Some(refusal) = deferred_refusal {
                Some(refusal)
            } else if tool.is_none() {
                Some(format!("refused: there is no tool named \"{}\"", call.name))
            } else {
                None
            };
            if let Some(refusal) = refusal {
                self.settle(&invocation, failed(refusal), None);
                continue;
            }
            batch.push(Pending {
                call_id: call.id,
                name: call.name,
                arguments: call.arguments,
                args,
                tool,
                refusal: None,
                ask: None,
                deferred: call.deferred,
            });
        }
        Ok((batch, repeated))
    }

    /// The root calls of a resumed turn that still need a result, with the
    /// ask the log holds open for each; a call through the bridge is looked
    /// up in the catalogue as it is now.
    fn open_batch(
        &self,
        session: &str,
        state: &SessionState,
        turn: &str,
        held: &HeldPrefix,
        signal: &CancellationToken,
    ) -> Vec<Pending> {
        let mut results = HashSet::new();
        let mut asks: Vec<(String, Ask)> = Vec::new();
        for entry in &state.entries {
            match &entry.body {
                EntryBody::ToolResult {
                    turn: t, call_id, ..
                } if t == turn => {
                    results.insert(call_id.clone());
                }
                EntryBody::AskOpened { ask } if ask.turn.as_deref() == Some(turn) => {
                    if let Some(call) = &ask.call_id {
                        asks.retain(|(c, _)| c != call);
                        asks.push((call.clone(), (**ask).clone()));
                    }
                }
                EntryBody::AskClosed { ask, .. } => asks.retain(|(_, a)| &a.id != ask),
                _ => {}
            }
        }
        let bridged = held.tool("tool_call").is_some();
        let mut batch = Vec::new();
        for entry in &state.entries {
            let EntryBody::CallPrepared {
                call_id,
                turn: t,
                under: None,
                ..
            } = &entry.body
            else {
                continue;
            };
            if t != turn || results.contains(call_id) {
                continue;
            }
            let Some((name, arguments)) = entry.call_run() else {
                continue;
            };
            let args = match serde_json::from_str::<Value>(arguments) {
                Ok(Value::Object(map)) => map,
                _ => Args::new(),
            };
            let own = held.tool(name);
            let invocation = self.invocation_of(session, state, turn, call_id, signal);
            let found = if own.is_some() || !bridged {
                None
            } else {
                Some(self.resolve(&invocation, name))
            };
            let (tool, refusal) = match (own, &found) {
                (Some(own), _) => (Some(own), None),
                (None, Some(Ok(found))) => (Some(found.clone()), None),
                (None, Some(Err(refusal))) => (None, Some(refusal.clone())),
                (None, None) => (None, None),
            };
            batch.push(Pending {
                call_id: call_id.clone(),
                name: name.to_string(),
                arguments: arguments.to_string(),
                args,
                tool,
                refusal,
                ask: asks
                    .iter()
                    .find(|(c, _)| c == call_id)
                    .map(|(_, a)| a.clone()),
                deferred: found.is_some(),
            });
        }
        batch
    }

    /// Runs one batch: the readers together, the writers one at a time in
    /// call order, all of them one at a time when a writer's path is one
    /// another call touches. Answers whether the turn was aborted before
    /// every call settled.
    async fn run_batch(
        &self,
        session: &str,
        turn: &str,
        scope: &TurnScope,
        batch: Vec<Pending>,
        signal: &CancellationToken,
    ) -> Result<bool, Interrupted> {
        let state = match self.ports.sessions.open(session) {
            Ok(Some(state)) => state,
            _ => return Ok(signal.is_cancelled()),
        };
        let roots = scope.roots();
        let paths: Vec<Option<String>> = batch
            .iter()
            .map(
                |call| match call.tool.as_ref().map(|t| t.target(&call.args, &roots)) {
                    Some(Target::Inside { path, .. }) | Some(Target::Outside(path)) => {
                        Some(path_key(&path))
                    }
                    _ => None,
                },
            )
            .collect();
        let is_writer =
            |call: &Pending| call.tool.as_ref().is_none_or(|t| t.mutating || t.outbound);
        let conflicts = batch.iter().enumerate().any(|(i, call)| {
            is_writer(call)
                && paths[i].is_some()
                && paths
                    .iter()
                    .enumerate()
                    .any(|(k, p)| k != i && p == &paths[i])
        });
        let state = &state;
        if conflicts {
            for call in &batch {
                self.run_call(session, state, turn, call, signal).await?;
            }
            return Ok(signal.is_cancelled());
        }
        // Reads next to each other run together; a writer waits for the
        // calls before it, and the calls after it wait for the writer.
        let mut readers: Vec<&Pending> = Vec::new();
        for call in &batch {
            if !is_writer(call) {
                readers.push(call);
                continue;
            }
            let together = readers
                .drain(..)
                .map(|reader| self.run_call(session, state, turn, reader, signal));
            for settled in join_all(together).await {
                settled?;
            }
            self.run_call(session, state, turn, call, signal).await?;
        }
        let together = readers
            .into_iter()
            .map(|reader| self.run_call(session, state, turn, reader, signal));
        for settled in join_all(together).await {
            settled?;
        }
        Ok(signal.is_cancelled())
    }

    /// One call of the batch through the dispatcher. A call through the
    /// bridge is looked up again, so an app enabled since the call was
    /// prepared counts, and the dispatcher checks it against the schema as
    /// it is now. A call whose executor ended without an answer ends the
    /// turn.
    async fn run_call(
        &self,
        session: &str,
        state: &SessionState,
        turn: &str,
        call: &Pending,
        signal: &CancellationToken,
    ) -> Result<(), Interrupted> {
        let invocation = self.invocation_of(session, state, turn, &call.call_id, signal);
        if signal.is_cancelled() {
            self.settle(&invocation, skipped(), None);
            return Ok(());
        }
        let Some(mut tool) = call.tool.clone().filter(|_| call.refusal.is_none()) else {
            self.settle(
                &invocation,
                failed(call.refusal.clone().unwrap_or_else(|| "refused".into())),
                None,
            );
            return Ok(());
        };
        if call.deferred {
            match self.resolve(&invocation, &call.name) {
                Ok(now) => tool = now,
                Err(refusal) => {
                    self.settle(&invocation, failed(refusal), None);
                    return Ok(());
                }
            }
        }
        let settled = self
            .call(
                &invocation,
                tool,
                call.args.clone(),
                &call.arguments,
                call.ask.clone(),
            )
            .await;
        if settled.outcome == ToolOutcome::Unknown {
            return Err(Interrupted);
        }
        Ok(())
    }

    /// Whether a reply that made no call announced a step: its words, or
    /// its reasoning, hold the markup of a call that the request's messages
    /// in `view` do not hold, or the model reads the last paragraph of its
    /// words, or of its reasoning where it has no words, as one. The model
    /// is asked only about a short paragraph that does not end with a
    /// question, and only where a request can turn its reasoning off. A
    /// question the model does not answer in time leaves the reply
    /// standing.
    async fn announces(
        &self,
        card: &Card,
        answer: &str,
        reasoning: &str,
        view: &[&str],
        signal: &CancellationToken,
    ) -> bool {
        if own_markup(answer, view) || own_markup(reasoning, view) {
            return true;
        }
        if card.reasoning && !card.reasoning_levels.contains(&Reasoning::None) {
            return false;
        }
        let words = if js::trim(answer).is_empty() {
            reasoning
        } else {
            answer
        };
        let Some(last) = words
            .split("\n\n")
            .map(js::trim)
            .filter(|p| !p.is_empty())
            .last()
        else {
            return false;
        };
        if last.chars().count() >= ANNOUNCED_CHARS || asks(last) {
            return false;
        }
        let schema = json!({
            "type": "object",
            "properties": { "announces": { "type": "boolean" } },
            "required": ["announces"],
            "additionalProperties": false,
        });
        let message = |role, text: String| ChatMessage {
            role,
            content: ChatContent::Text(text),
            tool_calls: None,
            tool_call_id: None,
            reasoning: None,
        };
        let request = CompletionRequest {
            messages: vec![
                message(ChatRole::System, ANNOUNCED_ASK.into()),
                message(ChatRole::User, fenced("the end of the reply", last)),
            ],
            tools: None,
            format: Some(CompletionFormat {
                name: Some("step".into()),
                schema: schema.as_object().cloned().unwrap_or_default(),
            }),
            sampling: Some(Sampling {
                temperature: Some(JsNumber(0.0)),
                top_p: None,
                max_tokens: Some(16),
            }),
            reasoning: Some(Reasoning::None),
            repeatable: None,
            context: None,
            model: None,
            options: None,
        };
        tokio::time::timeout(
            ANNOUNCED_DEADLINE,
            self.complete_text(card, &request, signal),
        )
        .await
        .ok()
        .and_then(Result::ok)
        .and_then(|c| serde_json::from_str::<Value>(js::trim(&c.text)).ok())
        .and_then(|v| v.get("announces").and_then(Value::as_bool))
            == Some(true)
    }

    /// Appends the queued messages as tree entries before a model call; the
    /// person's own is a steer, and any other keeps its origin.
    fn drain_steers(&self, session: &str, turn: &ActiveTurn) -> Result<(), String> {
        let queued: Vec<KeptMessage> = turn.queue().drain(..).collect();
        for kept in queued {
            let origin = if kept.message.origin == Origin::User {
                Origin::Steer
            } else {
                kept.message.origin
            };
            self.append_message(session, &kept.message, origin, Some(&kept.entry))?;
            self.delivered(session, kept.number);
        }
        Ok(())
    }

    /// Folds everything before the newest round now, on a person's request,
    /// with an optional focus for the summariser; none while a turn runs.
    pub async fn compact(
        &self,
        session: &str,
        focus: Option<&str>,
        signal: &CancellationToken,
    ) -> Result<Option<CompactResult>, String> {
        let refused = |reason: String| Ok(Some(CompactResult::kept(reason)));
        let Some(state) = self.ports.sessions.open(session)? else {
            return refused(format!("no session {session}"));
        };
        if self.is_running(session) {
            return Ok(None);
        }
        let (agent, card) = match self.definition_of(&state) {
            Ok(chosen) => chosen,
            Err(words) => return refused(words),
        };
        let (card, held) = match self.sized(session, &state, &agent, card, false) {
            Ok(sized) => sized,
            Err(words) => return refused(words),
        };
        let t = thresholds_of(card.context_tokens, held.sent.prefix.tokens());
        let (_, _, history) = self.view_of(session, &state, &card, &held, &t, "")?;
        self.fold(
            session,
            &card,
            &t,
            signal,
            FoldOptions {
                minimum: true,
                focus: fold_focus(&agent.agent, focus),
                history,
            },
        )
        .await
        .map(Some)
    }

    /// Removes the reply words the session kept beside its log; a failure
    /// leaves words the next reply writes over.
    pub(crate) fn drop_reply(&self, session: &str) {
        if let Err(e) = self.ports.sessions.drop_reply(session) {
            self.log(
                "turn",
                LogLevel::Warn,
                &format!("{session}: the reply file was not removed: {e}"),
            );
        }
    }

    /// One model call with its retries. A transient failure before any
    /// token and an empty reply are each retried up to three times with
    /// backoff, and each attempt thrown away is added to `retries`; after
    /// that the round ends visibly. Streamed text is kept in the reply file
    /// as it grows and kept on a cancel or an error.
    async fn round(
        &self,
        session: &str,
        turn: &str,
        card: &Card,
        request: &CompletionRequest,
        signal: &CancellationToken,
        retries: &mut Vec<Retry>,
    ) -> RoundOutcome {
        let mut transient_retries = 0;
        let mut empty_retries = 0;
        loop {
            let part_id = short_id();
            let mut text = String::new();
            let mut length = 0usize;
            let mut reasoning = String::new();
            let mut written_at: Option<Instant> = None;
            let mut written_len = 0usize;
            let completed = self
                .ports
                .models
                .complete(card, request, signal, &mut |frame| match frame {
                    Frame::Text {
                        text: words,
                        reasoning: true,
                    } => {
                        reasoning.push_str(&words);
                        self.ports.outlet.emit(PlatformEvent::TextDelta {
                            session: session.to_string(),
                            turn: turn.to_string(),
                            part_id: part_id.clone(),
                            delta: words,
                            reasoning: Some(True),
                        });
                    }
                    Frame::Text { text: words, .. } => {
                        text.push_str(&words);
                        length += js::length(&words);
                        self.ports.outlet.emit(PlatformEvent::TextDelta {
                            session: session.to_string(),
                            turn: turn.to_string(),
                            part_id: part_id.clone(),
                            delta: words,
                            reasoning: None,
                        });
                        let due = written_at.is_none_or(|at| at.elapsed() >= PART_SNAPSHOT)
                            || length - written_len >= PART_SNAPSHOT_CHARS;
                        if due {
                            written_at = Some(Instant::now());
                            written_len = length;
                            let kept = self.ports.sessions.keep_reply(
                                session,
                                &ReplyDraft {
                                    turn: turn.to_string(),
                                    part_id: part_id.clone(),
                                    text: text.clone(),
                                },
                            );
                            if let Err(e) = kept {
                                self.log(
                                    "turn",
                                    LogLevel::Warn,
                                    &format!("{session}: the reply so far was not kept: {e}"),
                                );
                            }
                        }
                    }
                    Frame::Progress(progress) => {
                        let unread = progress.total.saturating_sub(progress.cache);
                        if unread >= READ_SHOWN_FROM {
                            self.ports.outlet.emit(PlatformEvent::PromptProgress {
                                session: session.to_string(),
                                turn: turn.to_string(),
                                processed: progress.processed.saturating_sub(progress.cache),
                                total: unread,
                            });
                        }
                    }
                })
                .await;
            let finished = match completed {
                Ok(finished) => finished,
                Err(_) if signal.is_cancelled() => {
                    return RoundOutcome::ended(text, reasoning, AgentStop::Cancelled);
                }
                Err(e) => {
                    if e.transient && text.is_empty() && transient_retries < MAX_RETRIES {
                        retries.push(retry(RetryReason::Transient));
                        backoff(transient_retries, signal).await;
                        transient_retries += 1;
                        if signal.is_cancelled() {
                            return RoundOutcome::ended(text, reasoning, AgentStop::Cancelled);
                        }
                        continue;
                    }
                    let error = if e.code.as_deref() == Some("engine_failed") {
                        self.log(
                            "turn",
                            LogLevel::Warn,
                            &format!(
                                "{session}: the runtime of {} failed: {}",
                                card.id, e.message
                            ),
                        );
                        RUNTIME_FAILED.to_string()
                    } else {
                        e.message
                    };
                    return RoundOutcome {
                        error: Some(error),
                        overflow: e.code.as_deref() == Some("context_overflow"),
                        sizes: e.overflow,
                        ..RoundOutcome::ended(text, reasoning, AgentStop::Error)
                    };
                }
            };
            let calls = finished.tool_calls;
            // A reply with no words, in its text or its reasoning, and no
            // call answers the person nothing; a reply cut at its limit is
            // not tried again, because it would run to the limit again.
            if text.is_empty()
                && js::trim(&reasoning).is_empty()
                && calls.is_empty()
                && finished.stop != CompletionStop::Length
            {
                if empty_retries < MAX_RETRIES {
                    retries.push(retry(RetryReason::Empty));
                    backoff(empty_retries, signal).await;
                    empty_retries += 1;
                    if signal.is_cancelled() {
                        return RoundOutcome::ended(text, reasoning, AgentStop::Cancelled);
                    }
                    continue;
                }
                return RoundOutcome {
                    usage: finished.usage,
                    error: Some("the model answered nothing four times in a row".into()),
                    first_token: finished.first_token,
                    ..RoundOutcome::ended(text, reasoning, AgentStop::Error)
                };
            }
            let stop = if finished.stop == CompletionStop::Length {
                AgentStop::Length
            } else if !calls.is_empty() {
                AgentStop::ToolCalls
            } else {
                AgentStop::EndTurn
            };
            let streamed = calls.len();
            let tool_calls: Vec<ToolCall> =
                calls.into_iter().filter(|c| !c.name.is_empty()).collect();
            return RoundOutcome {
                dropped: (streamed - tool_calls.len()) as u64,
                tool_calls,
                usage: finished.usage,
                stop,
                error: None,
                overflow: false,
                sizes: None,
                first_token: finished.first_token,
                text,
                reasoning,
            };
        }
    }
}

/// The facts the turn block carries from the session: the date and the
/// time where the computer is, and the first entries of each folder
/// attached to the session, unless a block the model still sees lists the
/// same entries.
fn turn_facts(state: &SessionState, visible: &HashSet<&str>, deny: &[PathBuf]) -> Vec<String> {
    let mut facts = vec![now_fact(Utc::now())];
    for root in state.roots.iter().filter(|r| r.kind == RootKind::Folder) {
        let Some(listing) = listing_words(root, deny) else {
            continue;
        };
        let told = state.entries.iter().any(|e| {
            matches!(
                &e.body,
                EntryBody::TurnStarted { block: Some(block), .. }
                    if visible.contains(block.after.as_str()) && block.text.contains(&listing)
            )
        });
        if !told {
            facts.push(listing);
        }
    }
    facts
}

/// The tokens each result of a round of `calls` calls may take: an even
/// share of the room the window leaves above the next reply's reserve once
/// `used` tokens are taken.
fn room_of(window: u64, t: &Thresholds, used: u64, calls: usize) -> u64 {
    let room = window.saturating_sub(t.reserve).saturating_sub(used) / calls.max(1) as u64;
    room.max(LEAST_RESULT_TOKENS)
}

/// Whether a paragraph ends with a question: the last of its letters,
/// digits and question marks is a question mark.
fn asks(paragraph: &str) -> bool {
    paragraph
        .chars()
        .rev()
        .find(|c| c.is_alphanumeric() || QUESTION_MARKS.contains(c))
        .is_some_and(|c| QUESTION_MARKS.contains(&c))
}

/// Whether a text runs in a loop: its last `LOOP_TAIL` characters occur
/// in it `LOOP_TIMES` times or more.
fn repeats_itself(text: &str) -> bool {
    let Some((at, _)) = text.char_indices().rev().nth(LOOP_TAIL - 1) else {
        return false;
    };
    text.matches(&text[at..]).count() >= LOOP_TIMES
}

/// The entries of a branch the model still sees under the session's
/// newest fold.
fn visible<'a>(state: &SessionState, path: &'a [Entry]) -> HashSet<&'a str> {
    let fold = fold_of(state);
    let mark = fold.as_ref().map(|f| FoldMark {
        tail_start: &f.tail_start,
        kept: &f.kept,
    });
    in_view(path, mark.as_ref())
}

async fn backoff(attempt: u32, signal: &CancellationToken) {
    let base = BACKOFF_MS[(attempt as usize).min(BACKOFF_MS.len() - 1)];
    let mut random = [0u8; 4];
    let _ = getrandom::fill(&mut random);
    let jitter = (u32::from_le_bytes(random) as f64 / u32::MAX as f64 * base as f64 * 0.5) as u64;
    tokio::select! {
        _ = tokio::time::sleep(Duration::from_millis(base + jitter)) => {}
        _ = signal.cancelled() => {}
    }
}

impl Harness {
    /// The facts a helper's tools read of a session: whether it was closed
    /// by its parent.
    pub(crate) fn closed(&self, session: &str) -> bool {
        self.ports
            .sessions
            .open(session)
            .ok()
            .flatten()
            .is_some_and(|s| {
                s.entries
                    .iter()
                    .any(|e| matches!(e.body, EntryBody::SessionClosed))
            })
    }
}
