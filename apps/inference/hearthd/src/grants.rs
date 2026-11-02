//! Standing grants: the endpoint ids allowed to dial this device over
//! iroh. Loopback needs no grant — same machine, same user.

use std::str::FromStr;
use std::sync::Mutex;

use anyhow::Result;
use iroh::EndpointId;

use crate::paths;

/// Held around each change of the file, so two changes at once never lose
/// one another.
static FILE: Mutex<()> = Mutex::new(());

pub fn list() -> Vec<String> {
    std::fs::read_to_string(paths::grants_file())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn add(id: &str) -> Result<()> {
    EndpointId::from_str(id)?;
    let _file = FILE.lock().unwrap_or_else(|e| e.into_inner());
    let mut grants = list();
    if !grants.iter().any(|g| g == id) {
        grants.push(id.to_string());
    }
    crate::atomic::write_json(&paths::grants_file(), &grants)?;
    Ok(())
}

pub fn remove(id: &str) -> Result<()> {
    let _file = FILE.lock().unwrap_or_else(|e| e.into_inner());
    let grants: Vec<String> = list().into_iter().filter(|g| g != id).collect();
    crate::atomic::write_json(&paths::grants_file(), &grants)?;
    Ok(())
}

pub fn is_granted(id: &EndpointId) -> bool {
    list().contains(&id.to_string())
}
