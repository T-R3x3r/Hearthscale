use std::sync::Arc;

use tauri::{AppHandle, Emitter};
use tauri_plugin_updater::UpdaterExt;

use crate::lifecycle::{Lifecycle, Phase};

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
    if hearthd::paths::in_client() {
        return Err(hearthd::server_update::Package::Client
            .how_to_update()
            .into());
    }
    let update = app
        .updater()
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
    let running = host.snapshot().phase == Phase::Running;
    host.stopped().await?;
    if let Err(error) = update.install(bytes) {
        if running {
            let _ = host.start();
        }
        return Err(error.to_string());
    }
    app.restart()
}
