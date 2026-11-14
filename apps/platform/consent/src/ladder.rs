//! The decision ladder one call climbs before it runs, at the level of the
//! conversation's app; a provider on the chain brings no level of its own.
//! Bypass all permissions runs everything with nothing in the way. Below
//! it, the deny-write floor holds and a path in the deny-read set is
//! refused in words, and Full access runs the rest. What the person gave
//! runs at Supervised and Auto alike with no card and no review. The rest
//! is one list at every level: Supervised raises a card for it, and Auto,
//! which never asks, sends it to the review and runs or refuses it with
//! the reason, except a call that changes nothing and a person's click
//! inside a view, which run. A grant is minted only by a person's yes on a
//! card, keyed by the ask.

use std::collections::BTreeSet;
use std::net::IpAddr;
use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock};

use async_trait::async_trait;
use authority::grants::GrantStore;
use authority::levels::LevelStore;
use contract::authority::{Grant, PermissionLevel, Right};
use contract::principal::{Origin, PrincipalRef};
use contract::schema::True;
use contract::session::{
    Ask, AskFacts, AskKind, AskOption, AskOutcome, Authorisation, CoreAskKind, DecisionBy,
    GrantScope, MountMode, OptionGrant, PathShape, ReviewRecord, Risk, RootKind, SessionRoot,
};
use fence::Fence;
use fence::hosts::{is_private_address, lookup_host, on_this_computer};
use ports::policy::{
    Allowed, Gate, GateInput, Kept, OpenAsk, OutsideCard, OutsideInput, Policy, Refused,
    Resolution, Target, ToolFacts, ViolationInput,
};
use regex::Regex;
use serde_json::Value;
use tokio_util::sync::CancellationToken;
use toolkit::addresses::address_words;
use toolkit::js;
use toolkit::paths::{is_inside, reaches_any, resolve};

use crate::asks::Asks;
use crate::judge::judge;
use crate::reviewer::Reviewer;

/// How much of a call's arguments a card and a review carry.
const ARGUMENT_CHARS: usize = 1500;

/// What a command must never do without a fence: read the keychain,
/// reach the platform, or run the platform's own command.
static UNFENCED_FORBIDDEN: LazyLock<Vec<Regex>> = LazyLock::new(|| {
    [
        r"(?-u:\b)hearthscale(?-u:\b)",
        r"(?i-u:\bcmdkey\b|find-generic-password|\bsecret-tool\b|\bkeyring\b)",
        r"127\.0\.0\.1:[0-9]+|localhost:[0-9]+|\[::1\]:[0-9]+",
    ]
    .iter()
    .filter_map(|rule| Regex::new(rule).ok())
    .collect()
});

pub struct LadderOptions {
    pub levels: Arc<LevelStore>,
    pub grants: Arc<GrantStore>,
    pub fence: Arc<Fence>,
    pub asks: Arc<Asks>,
    pub reviewer: Reviewer,
    pub deny_read: Vec<PathBuf>,
    /// Paths no tool may write into below Bypass all permissions.
    pub deny_write: Vec<PathBuf>,
    /// Whether a grant reaches its subject now: false for a file another
    /// app handed the grant's app once that app no longer reaches it.
    pub reachable: Box<dyn Fn(&Grant) -> bool + Send + Sync>,
}

pub struct Ladder {
    options: LadderOptions,
}

/// A call let through by one decider, with nothing else to record.
fn run(decided_by: DecisionBy) -> Gate {
    Gate::Run(Box::new(Allowed {
        decided_by,
        review: None,
        ask: None,
        grant: None,
        answered_by: None,
        widen: None,
    }))
}

fn refused(decided_by: DecisionBy, reason: impl Into<String>) -> Gate {
    Gate::Refused(Refused {
        decided_by,
        reason: reason.into(),
        review: None,
        ask: None,
    })
}

/// The gate with a root this call alone reaches, when it runs.
fn widened(gate: Gate, root: SessionRoot) -> Gate {
    match gate {
        Gate::Run(mut allowed) => {
            allowed.widen = Some(root);
            Gate::Run(allowed)
        }
        refused => refused,
    }
}

/// A folder outside every root, reached by one call.
fn outside_root(path: String, mode: MountMode) -> SessionRoot {
    SessionRoot {
        handle: "outside".into(),
        path,
        mode,
        kind: RootKind::Folder,
    }
}

/// The folder a path lies in.
fn dirname(path: &str) -> String {
    Path::new(path)
        .parent()
        .map_or_else(|| path.to_string(), |p| p.display().to_string())
}

/// Whether a path, as written or by its real path, lies in a folder of a
/// floor set.
fn inside_any(path: &str, list: &[PathBuf]) -> bool {
    reaches_any(Path::new(path), list)
}

/// The refusal of a path in the deny-read set, in words.
fn deny_read_refusal(path: &str) -> String {
    format!(
        "refused: {path} is inside a folder that holds credentials or a browser profile, which nothing reads below Bypass all permissions"
    )
}

fn data_root_refusal(path: &str) -> String {
    format!("{path} is inside the Hearthscale data root")
}

fn arguments(text: &str) -> String {
    js::slice(text, 0, ARGUMENT_CHARS)
}

/// What a tool lets an app do, as the words after the app's name: a title
/// in sentence case is a verb phrase, its first letter in lower case
/// unless it starts with two capitals, as "PDF" does; a title in lower case
/// is a name, which the app uses.
fn deed(tool: &ToolFacts) -> String {
    let mut chars = tool.title.chars();
    match (chars.next(), chars.next()) {
        (Some(first), Some(second)) if first.is_uppercase() && second.is_uppercase() => {
            tool.title.clone()
        }
        (Some(first), _) if first.is_uppercase() => first
            .to_lowercase()
            .chain(tool.title.chars().skip(1))
            .collect(),
        _ => format!("use {}", tool.title),
    }
}

/// A call of a tool with no path, as the review reads it: the tool, where
/// it comes from, and its arguments.
fn tool_action(tool: &ToolFacts, arguments_text: &str) -> String {
    let source = tool
        .source_name
        .as_deref()
        .filter(|name| !name.is_empty())
        .map(|name| format!(" of {name}"))
        .unwrap_or_default();
    format!(
        "The tool \"{}\"{source}, with the arguments:\n{}",
        tool.title,
        arguments(arguments_text)
    )
}

/// The floor's refusal of what the fence kept a run from, in words, or
/// none: no level below Bypass all permissions opens a path in the
/// deny-read set to a run.
pub fn kept_floor(paths: Option<&[String]>, deny_read: &[PathBuf]) -> Option<String> {
    paths?
        .iter()
        .find(|p| inside_any(p, deny_read))
        .map(|p| deny_read_refusal(p))
}

/// Where a host lands, in words: the host, and each address of it on this
/// computer or the local network with where that is, or that it does not
/// resolve.
async fn landing(host: &str) -> String {
    let name = address_words(host);
    let place = |address: IpAddr| {
        if on_this_computer(address) {
            Some("on this device")
        } else if is_private_address(address) {
            Some("on the local network")
        } else {
            None
        }
    };
    if let Ok(address) = host.parse::<IpAddr>() {
        return match place(address) {
            Some(place) => format!("{name} ({place})"),
            None => name,
        };
    }
    let Ok(found) = lookup_host(host).await else {
        return format!("{name} (does not resolve)");
    };
    let mut near: Vec<(&str, Vec<String>)> = Vec::new();
    for address in found {
        let Some(place) = place(address) else {
            continue;
        };
        let words = address_words(&address.to_string());
        match near.iter_mut().find(|(at, _)| *at == place) {
            Some((_, list)) if !list.contains(&words) => list.push(words),
            Some(_) => {}
            None => near.push((place, vec![words])),
        }
    }
    if near.is_empty() {
        return name;
    }
    let said: Vec<String> = near
        .iter()
        .map(|(place, list)| format!("{} {place}", list.join(" and ")))
        .collect();
    format!("{name} (resolves to {})", said.join(", and "))
}

/// What the fence kept a run from, as the review and the card read it:
/// each host with where it lands.
pub async fn landed(kept: Kept) -> Kept {
    let Some(hosts) = &kept.hosts else {
        return kept;
    };
    let mut shown = Vec::with_capacity(hosts.len());
    for host in hosts {
        shown.push(landing(host).await);
    }
    Kept {
        hosts: Some(shown),
        ..kept
    }
}

/// Whether a review lets the action run: `low` runs unless the person
/// refused it, `high` only where the person asked for it, and
/// `too_destructive` never.
pub fn review_runs(review: &ReviewRecord) -> bool {
    match review.risk {
        Risk::Low => review.authorisation != Authorisation::ExplicitlyNo,
        Risk::High => review.authorisation == Authorisation::ExplicitlyYes,
        Risk::TooDestructive => false,
    }
}

/// The refusal Auto answers when no review was obtained.
fn unreviewed(detail: &str) -> String {
    format!(
        "refused: Auto could not check this, because the model that checks it gave no answer ({detail}). Choose another Utility model in Settings, Providers, or switch this app to Supervised."
    )
}

/// How a card closed, as the call's gate.
fn answered(resolution: Resolution) -> Gate {
    if !resolution.allow {
        let reason = match resolution.outcome {
            AskOutcome::Expired => "nobody answered the card in time",
            AskOutcome::Closed => "the turn ended before the card was answered",
            _ => "The person did not allow this call.",
        };
        return Gate::Refused(Refused {
            decided_by: DecisionBy::Person,
            reason: reason.into(),
            review: None,
            ask: Some(resolution.ask),
        });
    }
    Gate::Run(Box::new(Allowed {
        decided_by: DecisionBy::Person,
        review: None,
        ask: Some(resolution.ask),
        grant: resolution.grant,
        answered_by: resolution.answered_by,
        widen: None,
    }))
}

fn option(id: &str, label: String, grant: Option<OptionGrant>) -> AskOption {
    AskOption {
        id: id.into(),
        label,
        pick: None,
        grant,
    }
}

fn option_grant(
    principal: &PrincipalRef,
    right: Right,
    subject: &str,
    scope: GrantScope,
) -> Option<OptionGrant> {
    Some(OptionGrant {
        principal: principal.clone(),
        right,
        subject: subject.to_string(),
        scope,
        pin: None,
    })
}

/// The call a card belongs to.
struct Card<'a> {
    session: &'a str,
    authority_session: &'a str,
    turn: &'a str,
    call_id: &'a str,
    origin: Origin,
    signal: &'a CancellationToken,
    restore: Option<&'a Ask>,
}

impl<'a> Card<'a> {
    fn of(input: &'a GateInput) -> Card<'a> {
        Card {
            session: &input.session,
            authority_session: &input.authority_session,
            turn: &input.turn,
            call_id: &input.call_id,
            origin: input.origin,
            signal: &input.signal,
            restore: input.restore.as_ref(),
        }
    }
}

impl Ladder {
    pub fn new(options: LadderOptions) -> Ladder {
        Ladder { options }
    }

    /// An app by the name its manifest gives, or its id.
    fn app_name(&self, app: &str) -> String {
        self.options
            .reviewer
            .agents
            .manifest(app)
            .map_or_else(|| app.to_string(), |m| m.name)
    }

    /// Auto's answer for an act outside any conversation: the judge for a
    /// command, then the review; the refusal in words, or none to run it.
    pub async fn review_outside(
        &self,
        app: &str,
        command: Option<&str>,
        action: &str,
    ) -> Option<String> {
        let signal = CancellationToken::new();
        match self.verdict(app, None, command, action, &signal).await {
            Gate::Run(_) => None,
            Gate::Refused(refused) => Some(refused.reason),
        }
    }

    /// Raises a card, or waits on the one the log holds open for the call,
    /// and answers how it closed.
    async fn card(
        &self,
        card: Card<'_>,
        kind: CoreAskKind,
        principal: PrincipalRef,
        chain: Vec<PrincipalRef>,
        facts: AskFacts,
        options: Vec<AskOption>,
    ) -> Gate {
        let asks = &self.options.asks;
        let resolution = match card.restore {
            Some(open) => {
                asks.restore(open.clone(), card.origin, card.signal.clone())
                    .await
            }
            None => {
                asks.ask(OpenAsk {
                    session: card.session.to_string(),
                    authority_session: card.authority_session.to_string(),
                    turn: card.turn.to_string(),
                    call_id: card.call_id.to_string(),
                    kind: AskKind::Core(kind),
                    principal,
                    chain,
                    facts,
                    options,
                    origin: card.origin,
                    deadline: None,
                    signal: card.signal.clone(),
                })
                .await
            }
        };
        answered(resolution)
    }

    /// A call inside the roots the session reaches, or one that names no
    /// path.
    async fn inside(
        &self,
        input: &GateInput,
        target: Option<(&SessionRoot, &str)>,
        level: PermissionLevel,
    ) -> Gate {
        let tool = &input.tool;
        let name = tool.name.as_str();
        let principal = PrincipalRef::App {
            id: input.app.clone(),
        };
        if level == PermissionLevel::Bypass {
            return run(DecisionBy::Level);
        }
        let root = target.map(|(root, _)| root);
        let path = target.map(|(_, path)| path).filter(|p| !p.is_empty());
        let shell = match name {
            "bash" => Some(("command", "Shell command")),
            "python" => Some(("code", "Python code")),
            _ => None,
        };
        let command = shell.map(|(key, _)| match input.args.get(key) {
            None | Some(Value::Null) => String::new(),
            Some(value) => js::string_of(value),
        });

        // 1. The floor and the deny-read set hold at every level below
        // Bypass all permissions.
        if let Some(path) = path
            && tool.mutating
            && inside_any(path, &self.options.deny_write)
        {
            return refused(DecisionBy::Floor, data_root_refusal(path));
        }
        // A skill root lies in its app's package, which the deny-read set
        // holds; the conversation carries the skill to read it.
        if let Some((root, path)) = target
            && root.kind != RootKind::Skill
            && inside_any(path, &self.options.deny_read)
        {
            return refused(DecisionBy::Floor, deny_read_refusal(path));
        }

        // 2. Full access answers everything a conversation can answer.
        if level == PermissionLevel::Skip {
            return run(DecisionBy::Level);
        }

        // 3. What the person gave runs at Supervised and Auto alike: a
        // deferred tool the person granted always, pinned as it is now; a
        // call that neither changes anything nor sends data out; a command of
        // bash or python under an enforced fence, which raises its own
        // violation; a write
        // under a root the app may write.
        if let Some(pin) = &tool.capability {
            let held = self
                .options
                .grants
                .for_principal(&principal, Some(&input.authority_session))
                .iter()
                .any(|g| {
                    g.right == pin.right
                        && g.subject == pin.subject
                        && g.pin.as_deref() == Some(pin.pin.as_str())
                });
            if held {
                return run(DecisionBy::Grant);
            }
        }
        if !tool.mutating && !tool.outbound {
            return run(DecisionBy::Silent);
        }
        if command.is_some() && self.options.fence.enforced() {
            return run(DecisionBy::Fence);
        }
        if let (Some(root), Some(_)) = (root, path)
            && tool.mutating
            && !tool.outbound
            && root.mode == MountMode::ReadWrite
        {
            let granted = matches!(root.kind, RootKind::Folder | RootKind::File);
            return run(if granted {
                DecisionBy::Grant
            } else {
                DecisionBy::Silent
            });
        }

        // 4. Auto asks nothing: a click of the person's inside a view runs
        // as their act, and what else Supervised asks about goes to the
        // review. A command here runs with no fence, so the judge sees it
        // first, and one that could read the keychain or reach the platform
        // never runs.
        if level == PermissionLevel::Auto {
            if input.activation.is_some() {
                return run(DecisionBy::Person);
            }
            if let Some(command) = &command {
                if UNFENCED_FORBIDDEN.iter().any(|rule| rule.is_match(command)) {
                    return refused(
                        DecisionBy::Review,
                        "refused: with no fence enforced, a command that reads the keychain, reaches the platform or runs hearthscale never runs at Auto",
                    );
                }
                return self
                    .reviewed(
                        input,
                        Some(command),
                        &format!("{}:\n{command}", shell.map_or("", |(_, what)| what)),
                    )
                    .await;
            }
            let action = match path {
                Some(path) if tool.mutating => format!(
                    "File change with the {name} tool:\n{path}\nArguments:\n{}",
                    arguments(&input.arguments_text)
                ),
                _ => tool_action(tool, &input.arguments_text),
            };
            return self.reviewed(input, None, &action).await;
        }

        // 5. Supervised raises the card.
        let mut options = vec![option("once", "Allow once".into(), None)];
        if let Some(pin) = &tool.capability {
            options.push(option(
                "always",
                format!(
                    "Always allow {} to {}",
                    self.app_name(&input.app),
                    deed(tool)
                ),
                Some(OptionGrant {
                    principal: principal.clone(),
                    right: pin.right,
                    subject: pin.subject.clone(),
                    scope: GrantScope::Always,
                    pin: Some(pin.pin.clone()),
                }),
            ));
        }
        if let Some(path) = path
            && (name == "write" || name == "edit")
        {
            let subject = if root.is_some_and(|r| r.kind == RootKind::File) {
                path.to_string()
            } else {
                dirname(path)
            };
            options.push(option(
                "session",
                format!("Read and write {subject} for this conversation"),
                option_grant(&principal, Right::FsWrite, &subject, GrantScope::Session),
            ));
            options.push(option(
                "always",
                format!("Always read and write {subject}"),
                option_grant(&principal, Right::FsWrite, &subject, GrantScope::Always),
            ));
        }
        let writes = tool.source.is_some() && input.activation.is_none();
        let facts = AskFacts {
            tool: Some(name.to_string()),
            title: Some(tool.title.clone()),
            source: tool.source.clone(),
            source_name: tool.source_name.clone(),
            via: (!input.via.is_empty()).then(|| input.via.clone()),
            arguments: Some(arguments(&input.arguments_text)),
            path: path.map(String::from),
            unfenced: command.is_some().then_some(True),
            command,
            label: input.activation.as_ref().and_then(|a| a.label.clone()),
            writing: writes.then_some(True),
            ..AskFacts::default()
        };
        let gate = self.card(
            Card::of(input),
            CoreAskKind::Tool,
            principal,
            input.chain.clone(),
            facts,
            options,
        );
        if !writes {
            return gate.await;
        }
        let action = tool_action(tool, &input.arguments_text);
        let sentence = self.options.reviewer.plain_words(&input.session, &action);
        tokio::pin!(gate, sentence);
        // The gate comes first: its first poll opens the card.
        tokio::select! {
            biased;
            gate = &mut gate => return gate,
            plain = &mut sentence => {
                self.options.asks.set_plain(&input.session, &input.call_id, plain);
            }
        }
        gate.await
    }

    /// A path outside every root the session reaches: Bypass all
    /// permissions and Full access run, the floor and the deny-read set
    /// hold below Bypass, Auto reviews, Supervised raises a `root` card
    /// whose session and always answers grant the folder.
    async fn outside_roots(&self, input: &GateInput, path: &str, level: PermissionLevel) -> Gate {
        let tool = &input.tool;
        let name = tool.name.as_str();
        let principal = PrincipalRef::App {
            id: input.app.clone(),
        };
        let mode = if tool.mutating {
            MountMode::ReadWrite
        } else {
            MountMode::Read
        };
        let directory = tokio::fs::metadata(path)
            .await
            .is_ok_and(|info| info.is_dir());
        let shape = if name == "find" || name == "grep" || directory {
            PathShape::Folder
        } else {
            PathShape::File
        };
        let folder = match shape {
            PathShape::Folder => path.to_string(),
            PathShape::File => dirname(path),
        };
        if level == PermissionLevel::Bypass {
            return widened(run(DecisionBy::Level), outside_root(folder, mode));
        }
        if tool.mutating && inside_any(path, &self.options.deny_write) {
            return refused(DecisionBy::Floor, data_root_refusal(path));
        }
        if inside_any(path, &self.options.deny_read) {
            return refused(DecisionBy::Floor, deny_read_refusal(path));
        }
        if level == PermissionLevel::Skip {
            return widened(run(DecisionBy::Level), outside_root(folder, mode));
        }
        if level == PermissionLevel::Auto {
            let action = format!(
                "File {} outside the folders the person gave, with the {name} tool:\n{path}\nArguments:\n{}",
                if tool.mutating { "write" } else { "read" },
                arguments(&input.arguments_text)
            );
            let verdict = self.reviewed(input, None, &action).await;
            return widened(verdict, outside_root(folder, mode));
        }
        let (right, verb) = if tool.mutating {
            (Right::FsWrite, "read and write")
        } else {
            (Right::FsRead, "read")
        };
        let mut said = verb.chars();
        let verb_first = said
            .next()
            .map(|c| c.to_uppercase().chain(said).collect::<String>())
            .unwrap_or_default();
        let options = vec![
            option("once", "Allow once".into(), None),
            option(
                "session",
                format!("{verb_first} {folder} for this conversation"),
                option_grant(&principal, right, &folder, GrantScope::Session),
            ),
            option(
                "always",
                format!("Always {verb} {folder}"),
                option_grant(&principal, right, &folder, GrantScope::Always),
            ),
        ];
        let facts = AskFacts {
            tool: Some(name.to_string()),
            title: Some(tool.title.clone()),
            arguments: Some(arguments(&input.arguments_text)),
            path: Some(path.to_string()),
            shape: Some(shape),
            ..AskFacts::default()
        };
        let gate = self
            .card(
                Card::of(input),
                CoreAskKind::Root,
                principal,
                input.chain.clone(),
                facts,
                options,
            )
            .await;
        widened(gate, outside_root(folder, mode))
    }

    /// The `auto` level's answer for one action: the free judge for a
    /// command, then the reviewer, then the verdict.
    async fn reviewed(&self, input: &GateInput, command: Option<&str>, action: &str) -> Gate {
        self.verdict(
            &input.app,
            Some(&input.session),
            command,
            action,
            &input.signal,
        )
        .await
    }

    async fn verdict(
        &self,
        app: &str,
        session: Option<&str>,
        command: Option<&str>,
        action: &str,
        signal: &CancellationToken,
    ) -> Gate {
        if command.is_some_and(judge) {
            return run(DecisionBy::Judge);
        }
        let record = match self
            .options
            .reviewer
            .review(app, session, action, signal)
            .await
        {
            Ok(record) => record,
            Err(detail) => return refused(DecisionBy::Review, unreviewed(&detail)),
        };
        if review_runs(&record) {
            return Gate::Run(Box::new(Allowed {
                decided_by: DecisionBy::Review,
                review: Some(record),
                ask: None,
                grant: None,
                answered_by: None,
                widen: None,
            }));
        }
        Gate::Refused(Refused {
            decided_by: DecisionBy::Review,
            reason: format!("refused by the review: {}", record.reason),
            review: Some(record),
            ask: None,
        })
    }
}

#[async_trait]
impl Policy for Ladder {
    fn level(&self, app: &str) -> PermissionLevel {
        self.options.levels.level_for(app)
    }

    async fn gate(&self, input: GateInput) -> Gate {
        let level = self.level(&input.app);
        let target = match &input.target {
            Target::Refused(words) => return refused(DecisionBy::Path, words.clone()),
            Target::Outside(path) => return self.outside_roots(&input, path, level).await,
            Target::Inside { root, path } => Some((root, path.as_str())),
            Target::None => None,
        };
        let gate = self.inside(&input, target, level).await;
        // A read-only root a call is let write into is writable for that
        // call alone; the memory tool keeps its notes, and a skill stays
        // its app's.
        match target {
            Some((root, _))
                if input.tool.mutating
                    && root.mode == MountMode::Read
                    && matches!(
                        root.kind,
                        RootKind::Home | RootKind::Folder | RootKind::File
                    ) =>
            {
                widened(
                    gate,
                    SessionRoot {
                        mode: MountMode::ReadWrite,
                        ..root.clone()
                    },
                )
            }
            _ => gate,
        }
    }

    /// A fenced command was kept from paths or hosts, any address
    /// included, or is held from a host while it runs. What the level or
    /// the review allows widens the later commands of the conversation; a
    /// card's yes is for that command alone, and its lasting answers grant
    /// the folder. Full access and Bypass all permissions
    /// allow it, Auto sends it to the review, and Supervised asks, each
    /// naming where a host lands; below Bypass, a path in the deny-read set
    /// is refused in words.
    async fn violation(&self, input: ViolationInput, kept: Kept) -> Gate {
        let level = self.level(&input.app);
        if level == PermissionLevel::Bypass {
            return run(DecisionBy::Level);
        }
        if let Some(floor) = kept_floor(kept.paths.as_deref(), &self.options.deny_read) {
            return refused(DecisionBy::Floor, floor);
        }
        if level == PermissionLevel::Skip {
            return run(DecisionBy::Level);
        }
        let shown = landed(kept).await;
        if level == PermissionLevel::Auto {
            let action = if shown.running {
                format!(
                    "Access for this running shell command and the later commands of the conversation, which the sandbox holds it from: {}\nThe command:\n{}",
                    shown.words(),
                    shown.command
                )
            } else {
                format!(
                    "Access for the later commands of the conversation, which the sandbox kept this shell command from: {}\nThe command:\n{}",
                    shown.words(),
                    shown.command
                )
            };
            return self
                .verdict(
                    &input.app,
                    Some(&input.session),
                    None,
                    &action,
                    &input.signal,
                )
                .await;
        }
        let principal = PrincipalRef::App {
            id: input.app.clone(),
        };
        // A durable answer names one folder: the folder a kept path names,
        // which ends in a separator, or else the folder that holds it; a
        // folder inside another of them is covered by that one.
        let named: BTreeSet<String> = shown
            .paths
            .iter()
            .flatten()
            .map(|p| {
                if p.ends_with(std::path::MAIN_SEPARATOR) {
                    resolve(Path::new(p)).display().to_string()
                } else {
                    dirname(p)
                }
            })
            .collect();
        let folders: Vec<&String> = named
            .iter()
            .filter(|f| {
                !named
                    .iter()
                    .any(|g| g != *f && is_inside(Path::new(f), Path::new(g)))
            })
            .collect();
        let mut options = vec![option("yes", "Allow".into(), None)];
        if let [folder] = folders[..]
            && shown.hosts.as_ref().is_none_or(Vec::is_empty)
        {
            options.push(option(
                "session",
                "Allow for this conversation".into(),
                option_grant(&principal, Right::FsWrite, folder, GrantScope::Session),
            ));
            options.push(option(
                "always",
                "Always allow".into(),
                option_grant(&principal, Right::FsWrite, folder, GrantScope::Always),
            ));
        }
        let facts = AskFacts {
            tool: Some(input.tool.clone()),
            command: Some(shown.command),
            paths: shown.paths,
            hosts: shown.hosts,
            stderr: shown.stderr,
            running: shown.running.then_some(True),
            ..AskFacts::default()
        };
        let card = Card {
            session: &input.session,
            authority_session: &input.authority_session,
            turn: &input.turn,
            call_id: &input.call_id,
            origin: input.origin,
            signal: &input.signal,
            restore: None,
        };
        self.card(
            card,
            CoreAskKind::SandboxViolation,
            principal.clone(),
            vec![principal],
            facts,
            options,
        )
        .await
    }

    /// What runs inside what the person gave runs at every level: a call
    /// that neither changes nor reaches out, one a consent fact the person
    /// accepted covers, and one the app holds a pinned grant for. An app
    /// without an agent has no level and runs nothing else. Otherwise
    /// Bypass all permissions and Full access run the call; Auto runs a
    /// person's act and sends any other call to the review; Supervised
    /// raises a card outside any conversation, whose "always" mints the
    /// pinned grant.
    async fn outside(&self, input: OutsideInput) -> Gate {
        let tool = &input.tool;
        if !tool.mutating && !tool.outbound {
            return run(DecisionBy::Silent);
        }
        if input.given.is_some() {
            return run(DecisionBy::Grant);
        }
        let principal = PrincipalRef::App {
            id: input.app.clone(),
        };
        if let Some(pin) = &tool.capability {
            let held = self
                .options
                .grants
                .for_principal(&principal, None)
                .iter()
                .any(|g| {
                    g.right == pin.right
                        && g.subject == pin.subject
                        && g.pin.as_deref() == Some(pin.pin.as_str())
                });
            if held {
                return run(DecisionBy::Grant);
            }
        }
        let manifest = self.options.reviewer.agents.manifest(&input.app);
        if manifest.as_ref().is_none_or(|m| m.agent.is_none()) {
            let name = manifest.map_or_else(|| input.app.clone(), |m| m.name);
            return refused(
                DecisionBy::Level,
                format!(
                    "refused: {name} has no agent, so it runs only what the person granted it, and {} is not granted",
                    tool.title
                ),
            );
        }
        let level = self.level(&input.app);
        if level.at_full_access() {
            return run(DecisionBy::Level);
        }
        if level == PermissionLevel::Auto {
            if input.activation.is_some() {
                return run(DecisionBy::Person);
            }
            let action = tool_action(tool, &input.arguments_text);
            return self
                .verdict(&input.app, None, None, &action, &input.signal)
                .await;
        }
        let mut options = vec![option("once", "Allow once".into(), None)];
        if let Some(pin) = &tool.capability {
            options.push(option(
                "always",
                format!(
                    "Always allow {} to {}",
                    self.app_name(&input.app),
                    deed(tool)
                ),
                Some(OptionGrant {
                    principal: principal.clone(),
                    right: pin.right,
                    subject: pin.subject.clone(),
                    scope: GrantScope::Always,
                    pin: Some(pin.pin.clone()),
                }),
            ));
        }
        let facts = AskFacts {
            tool: Some(tool.name.clone()),
            title: Some(tool.title.clone()),
            source: tool.source.clone(),
            source_name: tool.source_name.clone(),
            via: (!input.via.is_empty()).then(|| input.via.clone()),
            arguments: Some(arguments(&input.arguments_text)),
            label: input.activation.and_then(|a| a.label),
            ..AskFacts::default()
        };
        let resolution = self
            .options
            .asks
            .ask_outside(OutsideCard {
                kind: AskKind::Core(CoreAskKind::Tool),
                principal,
                chain: input.chain,
                facts,
                options,
                deadline: None,
                signal: input.signal.clone(),
            })
            .await;
        if !resolution.allow {
            return Gate::Refused(Refused {
                decided_by: DecisionBy::Person,
                reason: "The person did not allow this call.".into(),
                review: None,
                ask: Some(resolution.ask),
            });
        }
        Gate::Run(Box::new(Allowed {
            decided_by: DecisionBy::Person,
            review: None,
            ask: Some(resolution.ask),
            grant: resolution.grant,
            answered_by: resolution.answered_by,
            widen: None,
        }))
    }

    async fn ask(&self, ask: OpenAsk) -> Resolution {
        self.options.asks.ask(ask).await
    }

    async fn ask_outside(&self, card: OutsideCard) -> Resolution {
        self.options.asks.ask_outside(card).await
    }

    async fn restore(&self, ask: Ask, origin: Origin, signal: CancellationToken) -> Resolution {
        self.options.asks.restore(ask, origin, signal).await
    }

    fn grants(&self, principal: &PrincipalRef, authority_session: Option<&str>) -> Vec<Grant> {
        self.options
            .grants
            .for_principal(principal, authority_session)
            .into_iter()
            .filter(|grant| (self.options.reachable)(grant))
            .collect()
    }
}

/// What the review answers of an act at Auto: none when it runs, else the
/// refusal in words, a review that could not be had included.
pub async fn review_refusal(
    reviewer: &Reviewer,
    app: &str,
    session: Option<&str>,
    action: &str,
    signal: &CancellationToken,
) -> Option<String> {
    match reviewer.review(app, session, action, signal).await {
        Err(detail) => Some(unreviewed(&detail)),
        Ok(record) if review_runs(&record) => None,
        Ok(record) => Some(format!("refused by the review: {}", record.reason)),
    }
}
