use std::sync::Arc;

use tauri::{AppHandle, Emitter};
use tauri_plugin_updater::UpdaterExt;

use crate::lifecycle::Lifecycle;

#[derive(Clone, serde::Serialize)]
struct Progress {
    received: u64,
    total: u64,
}

#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    host: tauri::State<'_, Arc<Lifecycle>>,
) -> Result<(), String> {
    let endpoint =
        tauri::Url::parse(hearthd::server_update::manifest_url()).map_err(|e| e.to_string())?;
    let update = app
        .updater_builder()
        .endpoints(vec![endpoint])
        .map_err(|e| e.to_string())?
        .build()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?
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
        .map_err(|e| e.to_string())?;
    host.stopped().await;
    update.install(bytes).map_err(|e| e.to_string())?;
    app.restart()
}
