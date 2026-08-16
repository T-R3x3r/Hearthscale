//! Standing grants: the endpoint ids allowed to dial this device over
//! iroh. Managed by CLI for now; the shell UI takes over later. Loopback
//! needs no grant — same machine, same user.

use std::str::FromStr;

use anyhow::Result;
use iroh::EndpointId;

use crate::paths;

pub fn list() -> Vec<String> {
    std::fs::read_to_string(paths::grants_file())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn add(id: &str) -> Result<()> {
    EndpointId::from_str(id)?;
    let mut grants = list();
    if !grants.iter().any(|g| g == id) {
        grants.push(id.to_string());
    }
    std::fs::write(paths::grants_file(), serde_json::to_string_pretty(&grants)?)?;
    Ok(())
}

pub fn remove(id: &str) -> Result<()> {
    let grants: Vec<String> = list().into_iter().filter(|g| g != id).collect();
    std::fs::write(paths::grants_file(), serde_json::to_string_pretty(&grants)?)?;
    Ok(())
}

pub fn is_granted(id: &EndpointId) -> bool {
    let id = id.to_string();
    list().iter().any(|g| *g == id)
}
