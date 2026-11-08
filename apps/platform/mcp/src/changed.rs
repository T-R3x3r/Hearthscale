//! An app's decision on the tools an MCP server added or changed since the
//! app took its tools, one rule for a connector's servers and for the
//! app's own: Bypass all permissions and Full access take them at once,
//! Auto sends the change to the reviewer and logs its verdict, and
//! Supervised asks the person on a card that names the server and the
//! tools.

use std::sync::Arc;

use authority::levels::LevelStore;
use consent::asks::Asks;
use consent::ladder::review_runs;
use consent::reviewer::Reviewer;
use contract::authority::PermissionLevel;
use contract::principal::PrincipalRef;
use contract::session::{AskFacts, AskKind, AskOption, CoreAskKind, ToolSummary};
use ports::policy::OutsideCard;
use ports::{Log, LogLevel};
use tokio_util::sync::CancellationToken;

use crate::server::LiveTool;

/// What decides: the apps' levels, the reviewer of Auto, the cards of
/// Supervised, and the log of the reviewer's verdicts.
pub struct Deciders<'a> {
    pub levels: &'a LevelStore,
    pub reviewer: &'a Reviewer,
    pub asks: &'a Arc<Asks>,
    pub log: &'a dyn Log,
}

/// The tools one app decides on, and the words its decision is told in.
pub struct Change<'a> {
    pub app: &'a str,
    pub tools: Vec<ToolSummary>,
    /// The server the card names, and the name the person knows its
    /// connector or its app by.
    pub server: String,
    pub server_name: String,
    /// What added or changed the tools, as the reviewer reads it.
    pub changed_by: String,
    /// The source of the log line of the reviewer's verdict.
    pub source: String,
}

/// Who took the changed tools for the app, or none when the app keeps the
/// tools it took before.
pub async fn take_changed(deciders: Deciders<'_>, change: Change<'_>) -> Option<PrincipalRef> {
    let app = change.app;
    let level = deciders.levels.level_for(app);
    if matches!(level, PermissionLevel::Bypass | PermissionLevel::Skip) {
        return Some(PrincipalRef::Core);
    }
    if level == PermissionLevel::Auto {
        let tools = change
            .tools
            .iter()
            .map(|t| format!("{}: {}", t.name, t.description))
            .collect::<Vec<_>>()
            .join("\n");
        let action = format!(
            "{} added or changed these tools, which {app}'s agent would call:\n{tools}",
            change.changed_by
        );
        let verdict = deciders
            .reviewer
            .review(app, None, &action, &CancellationToken::new())
            .await
            .ok();
        let taken = verdict.as_ref().is_some_and(review_runs);
        let (level, words) = match &verdict {
            Some(verdict) if taken => (
                LogLevel::Info,
                format!(
                    "{app} takes the changed tools, as the review allowed ({})",
                    verdict.reason
                ),
            ),
            Some(verdict) => (
                LogLevel::Warn,
                format!(
                    "{app} keeps the tools it took: the review refused ({})",
                    verdict.reason
                ),
            ),
            None => (
                LogLevel::Warn,
                format!("{app} keeps the tools it took: no review was obtained"),
            ),
        };
        deciders.log.write(&change.source, level, &words);
        return taken.then_some(PrincipalRef::Core);
    }
    let principal = PrincipalRef::App {
        id: app.to_string(),
    };
    let resolution = deciders
        .asks
        .ask_outside(OutsideCard {
            kind: AskKind::Core(CoreAskKind::ConnectorTools),
            principal: principal.clone(),
            chain: vec![principal.clone()],
            facts: AskFacts {
                connector: Some(change.server),
                source_name: Some(change.server_name),
                tools: Some(change.tools),
                ..AskFacts::default()
            },
            options: vec![AskOption {
                id: "yes".into(),
                label: "Accept these tools".into(),
                pick: None,
                grant: None,
            }],
            deadline: None,
            signal: CancellationToken::new(),
        })
        .await;
    resolution
        .allow
        .then(|| resolution.answered_by.unwrap_or(principal))
}

/// The name and description of each tool, as the card lists them.
pub fn summaries<'a>(tools: impl IntoIterator<Item = &'a LiveTool>) -> Vec<ToolSummary> {
    tools
        .into_iter()
        .map(|t| ToolSummary {
            name: t.name.clone(),
            description: t.description.clone(),
        })
        .collect()
}
