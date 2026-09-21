//! Download intents retain discovered models and distinguish interrupted
//! work from downloads the user paused.

use std::collections::HashMap;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use crate::{library, paths};

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Intent {
    pub model: library::ModelRecord,
    pub resume: bool,
    pub error: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub local: Option<crate::local_import::Sources>,
}

pub fn read() -> Result<HashMap<String, Intent>> {
    let path = paths::download_intents_file();
    let mut intents: HashMap<String, Intent> = match std::fs::read(&path) {
        Ok(bytes) => serde_json::from_slice(&bytes).context("Reading download intents")?,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(HashMap::new()),
        Err(error) => return Err(error.into()),
    };
    for (id, intent) in &intents {
        anyhow::ensure!(
            id == &intent.model.id,
            "Download intent has a different model ID"
        );
        if let Some(local) = &intent.local {
            local.validate(&intent.model)?;
        } else {
            library::validate(&intent.model)?;
        }
    }
    let count = intents.len();
    intents.retain(|_, intent| {
        let committed = std::fs::read(library::record_file(&intent.model.id))
            .ok()
            .and_then(|bytes| serde_json::from_slice::<library::ModelRecord>(&bytes).ok());
        !committed.is_some_and(|record| {
            record.source.kind == intent.model.source.kind
                && record.source.repo == intent.model.source.repo
                && record.source.revision == intent.model.source.revision
                && library::validate(&record).is_ok()
                && library::present(&record)
        })
    });
    if count != intents.len() {
        write(&intents)?;
    }
    Ok(intents)
}

pub fn write(intents: &HashMap<String, Intent>) -> Result<()> {
    crate::atomic::write_json(&paths::download_intents_file(), intents)
}
