//! `hearthscale level [app] [level] [--confirm]`: without an app, the
//! global level and every app that sets its own; with an app, its level;
//! with a level, sets it. `global` makes the app follow the global level
//! again. Bypass all permissions prints its warning and changes nothing
//! without `--confirm`.

use std::path::PathBuf;
use std::process::ExitCode;

use contract::app::AppRecord;
use contract::authority::PermissionLevel;
use contract::consent::LevelState;
use hyper::Method;
use serde_json::json;

use super::Outcome;
use super::attach::with_daemon;

/// The level names a person types.
const NAMES: [(&str, PermissionLevel); 4] = [
    ("supervised", PermissionLevel::Manual),
    ("auto", PermissionLevel::Auto),
    ("full", PermissionLevel::Skip),
    ("bypass", PermissionLevel::Bypass),
];

/// The warning a person reads before an app goes to Bypass all
/// permissions, as the window's dialog words it.
fn bypass_warning(app: &str) -> (String, String) {
    (
        format!("Bypass all permissions for {app}?"),
        format!(
            "{app}'s agent runs every command, and its backend every program, with no sandbox and no checks. They can read, change and delete any of your files, your browser profiles and saved passwords, and Hearthscale's own settings and permissions. A web page, a file or a message the agent reads can tell it to do harm, and nothing stops it. Use this only with an app and a model you trust."
        ),
    )
}

/// An app's level in words: its own, or the global one it follows.
fn held_words(state: &LevelState, app: &str) -> String {
    match state.apps.get(app) {
        Some(held) => held.label().to_string(),
        None => format!("{} (the global level)", state.global.label()),
    }
}

pub async fn level(
    data_root: PathBuf,
    app: Option<String>,
    name: Option<String>,
    confirm: bool,
) -> Outcome {
    let next = match name.as_deref() {
        None => None,
        Some("global") => Some(None),
        Some(name) => match NAMES.iter().find(|(word, _)| *word == name) {
            Some((_, level)) => Some(Some(*level)),
            None => {
                let words: Vec<&str> = NAMES.iter().map(|(word, _)| *word).collect();
                return Err(format!(
                    "no level \"{name}\"; one of {}, global",
                    words.join(", ")
                ));
            }
        },
    };
    with_daemon(&data_root, |client, _| async move {
        let Some(app) = app else {
            let state: LevelState = client.call(Method::GET, "/levels", None).await?;
            println!("global: {}", state.global.label());
            for (id, held) in &state.apps {
                println!("{id}: {}", held.label());
            }
            if let Some(reason) = state.auto_unavailable.as_deref().filter(|r| !r.is_empty()) {
                println!("Auto is unavailable: {reason}");
            }
            return Ok(ExitCode::SUCCESS);
        };
        let Some(next) = next else {
            let state: LevelState = client.call(Method::GET, "/levels", None).await?;
            println!("{app}: {}", held_words(&state, &app));
            return Ok(ExitCode::SUCCESS);
        };
        if next == Some(PermissionLevel::Bypass) && !confirm {
            let record: AppRecord = client
                .call(Method::GET, &format!("/apps/{app}"), None)
                .await?;
            let (title, body) = bypass_warning(&record.manifest.name);
            println!("{title}\n\n{body}\n\nRun it again with --confirm to set it.");
            return Ok(ExitCode::FAILURE);
        }
        let state: LevelState = client
            .call(
                Method::PUT,
                "/levels",
                Some(&json!({ "app": app, "level": next })),
            )
            .await?;
        println!("{app}: {}", held_words(&state, &app));
        Ok(ExitCode::SUCCESS)
    })
    .await
}
