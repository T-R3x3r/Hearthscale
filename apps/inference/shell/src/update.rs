use std::sync::Arc;

use tauri::{AppHandle, Emitter};
use tauri_plugin_updater::UpdaterExt;

use crate::lifecycle::Lifecycle;

#[derive(Clone, serde::Serialize)]
struct Progress {
    received: u64,
    total: u64,
}

/// Downloads the newer window app, stops the daemon, installs and starts
/// the app again.
#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    host: tauri::State<'_, Arc<Lifecycle>>,
) -> Result<(), String> {
    let text = |e: &dyn std::fmt::Display| e.to_string();
    let endpoint =
        tauri::Url::parse(hearthd::server_update::manifest_url()).map_err(|e| text(&e))?;
    let update = app
        .updater_builder()
        .endpoints(vec![endpoint])
        .map_err(|e| text(&e))?
        .build()
        .map_err(|e| text(&e))?
        .check()
        .await
        .map_err(|e| text(&e))?
        .ok_or("No newer version is available.")?;
    let mut received = 0u64;
    let bytes = update
        .download(
            |chunk, total| {
                received += chunk as u64;
                let _ = app.emit(
                    "update-progress",
                    Progress {
                        received,
                        total: total.unwrap_or(0),
                    },
                );
            },
            || {},
        )
        .await
        .map_err(|e| text(&e))?;
    host.stopped().await;
    update.install(bytes).map_err(|e| text(&e))?;
    app.restart()
}
