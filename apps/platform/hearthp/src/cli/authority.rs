//! `hearthscale authority`: prints the authority log, one line per act
//! with the answering principal, then follows the event stream, which
//! keeps the attachment alive, until Ctrl-C.

use std::path::PathBuf;
use std::process::ExitCode;

use contract::authority::{AuthorityAct, AuthorityEntry};
use contract::events::{AttachedHello, PlatformEvent};
use contract::session::{AskKind, CoreAskKind};
use hyper::Method;
use tokio_util::sync::CancellationToken;

use super::Outcome;
use super::attach::with_daemon;
use super::client::{Client, Failure};
use super::model::word;

/// A card of each kind, in words.
fn card_words(kind: &AskKind) -> String {
    match kind {
        AskKind::Core(CoreAskKind::Tool) => "a tool card".into(),
        AskKind::Core(CoreAskKind::Root) => "a folder or file card".into(),
        AskKind::Core(CoreAskKind::ConnectorTools) => "a connector tools card".into(),
        AskKind::Core(CoreAskKind::ConnectorLogin) => "a connector sign-in card".into(),
        AskKind::Core(CoreAskKind::AppLogin) => "an app sign-in card".into(),
        AskKind::Core(CoreAskKind::Terminal) => "a terminal card".into(),
        AskKind::Core(CoreAskKind::AppDev) => "a developer link card".into(),
        AskKind::Core(CoreAskKind::SandboxViolation) => "a sandbox card".into(),
        other => {
            let kind = word(other);
            format!("a card of {}", kind.strip_prefix("app:").unwrap_or(&kind))
        }
    }
}

fn words(entry: &AuthorityEntry) -> String {
    let at = &entry.at;
    let by = entry.by.words();
    match &entry.act {
        AuthorityAct::SurfaceRegistered { commands, .. } => {
            format!("{at} {by} registered (commands {commands})")
        }
        AuthorityAct::SurfaceDetached { id, reason } => {
            format!("{at} attachment {id} ended: {}", word(reason))
        }
        AuthorityAct::TokenMinted { kind, app } => {
            let app = app
                .as_ref()
                .map(|a| format!(" for {a}"))
                .unwrap_or_default();
            format!("{at} {by} minted a {} token{app}", word(kind))
        }
        AuthorityAct::AppEnabled { app } => format!("{at} {by} enabled {app}"),
        AuthorityAct::AppDisabled { app } => format!("{at} {by} disabled {app}"),
        AuthorityAct::AppRevoked { app } => format!("{at} {by} revoked every grant of {app}"),
        AuthorityAct::AppRemoved { app } => format!("{at} {by} removed {app}"),
        AuthorityAct::AppDevLinked { app, path } => {
            format!("{at} {by} dev-linked {app} from {path}")
        }
        AuthorityAct::GrantAdded { grant } => {
            let session = if grant.session.is_some() {
                " for one session"
            } else {
                ""
            };
            format!(
                "{at} {by} granted {} {} on {}{session}",
                grant.principal.words(),
                word(&grant.right),
                grant.subject
            )
        }
        AuthorityAct::GrantRevoked { grant } => format!(
            "{at} {by} revoked {} {} on {}",
            grant.principal.words(),
            word(&grant.right),
            grant.subject
        ),
        AuthorityAct::LevelSet { app, label, .. } => {
            let of = app.as_ref().map(|a| format!("of {a} ")).unwrap_or_default();
            format!("{at} {by} set the level {of}to {label}")
        }
        AuthorityAct::AskAnswered {
            kind,
            option,
            allow,
            ..
        } => {
            let answer = if *allow { option.as_str() } else { "no" };
            format!("{at} {by} answered {}: {answer}", card_words(kind))
        }
        AuthorityAct::TerminalLine {
            app,
            terminal,
            line,
            allowed,
        } => {
            let refused = if *allowed { "" } else { " (refused)" };
            format!("{at} {app} typed into terminal {terminal}{refused}: {line}")
        }
        AuthorityAct::RootAttached { session, path } => {
            format!("{at} {by} attached {path} to session {session}")
        }
        AuthorityAct::MemorySwitched { enabled } => {
            let on = if *enabled { "on" } else { "off" };
            format!("{at} {by} switched memory {on}")
        }
        AuthorityAct::MemoryUserWide { app, on } => {
            let (verb, to) = if *on {
                ("gave", "to")
            } else {
                ("took", "from")
            };
            format!("{at} {by} {verb} the user-wide memory {to} {app}")
        }
        AuthorityAct::ConnectorInstalled { connector } => {
            format!("{at} {by} installed the connector {connector}")
        }
        AuthorityAct::ConnectorRemoved { connector } => {
            format!("{at} {by} removed the connector {connector}")
        }
        AuthorityAct::HeadlessAttached { headless, app } => {
            format!("{at} {by} attached the headless app {headless} to {app}")
        }
        AuthorityAct::HeadlessDetached { headless, app } => {
            format!("{at} {by} detached the headless app {headless} from {app}")
        }
        AuthorityAct::ConnectorAttached { connector, app } => {
            format!("{at} {by} attached {connector} to {app}")
        }
        AuthorityAct::ConnectorDetached { connector, app } => {
            format!("{at} {by} detached {connector} from {app}")
        }
        AuthorityAct::ConnectorTools {
            connector,
            app,
            accepted,
        } => format!(
            "{at} {by} gave {app} the {connector} tools: {}",
            accepted.join(", ")
        ),
        AuthorityAct::ConnectorToolOff { connector, tool } => {
            format!("{at} {by} switched off {connector} {tool}")
        }
        AuthorityAct::ConnectorLogin { connector, issuer } => {
            format!("{at} {by} signed {connector} in at {issuer}")
        }
        AuthorityAct::ConnectorLogout { connector } => {
            format!("{at} {by} signed {connector} out")
        }
        AuthorityAct::AppLogin { app, issuer } => format!("{at} {by} signed {app} in at {issuer}"),
        AuthorityAct::AppLogout { app, issuer } => {
            format!("{at} {by} signed {app} out of {issuer}")
        }
        AuthorityAct::AccountLinked {
            api,
            endpoint_id,
            label,
        } => format!("{at} linked to {api} as {label} (endpoint {endpoint_id})"),
        AuthorityAct::AccountUnlinked { api } => format!("{at} unlinked from {api}"),
    }
}

/// A line with each control character escaped: a view types the lines a
/// terminal act holds, and an escape sequence in one would act on the
/// person's terminal.
fn printable(line: &str) -> String {
    line.chars()
        .map(|c| {
            if c.is_control() {
                c.escape_default().to_string()
            } else {
                c.to_string()
            }
        })
        .collect()
}

/// Prints every act after the last one printed, a page at a time, until a
/// page comes back empty; answers the last one printed.
async fn print(client: &Client, mut after: u64) -> Result<u64, Failure> {
    loop {
        let page: Vec<AuthorityEntry> = client
            .call(Method::GET, &format!("/authority?after={after}"), None)
            .await?;
        if page.is_empty() {
            return Ok(after);
        }
        for entry in &page {
            println!("{:>4} {}", entry.seq, printable(&words(entry)));
            after = entry.seq;
        }
    }
}

pub async fn authority(data_root: PathBuf) -> Outcome {
    with_daemon(&data_root, |client, _| async move {
        let mut after = print(&client, 0).await?;
        let hello: AttachedHello = client.call(Method::GET, "/hello", None).await?;
        let stop = CancellationToken::new();
        let mut events = client.events(hello.seq, stop.clone()).await;
        loop {
            tokio::select! {
                _ = tokio::signal::ctrl_c() => {
                    stop.cancel();
                    return Ok(ExitCode::SUCCESS);
                }
                event = events.recv() => match event {
                    Some(PlatformEvent::AuthorityAppended { .. } | PlatformEvent::Resync) => {
                        after = print(&client, after).await?;
                    }
                    Some(_) => {}
                    None => return Ok(ExitCode::SUCCESS),
                },
            }
        }
    })
    .await
}
