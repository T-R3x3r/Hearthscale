//! Standing grants: the endpoint ids allowed to dial this device over
//! iroh. Loopback needs no grant — same machine, same user. A grant may
//! also manage this Server: those endpoint ids are kept in
//! `managers.json`, a subset of the grants.

use std::str::FromStr;
use std::sync::Mutex;

use anyhow::Result;
use iroh::EndpointId;

use crate::paths;

/// Held across each read-modify-write of either file.
static FILE: Mutex<()> = Mutex::new(());

fn read(path: &std::path::Path) -> Vec<String> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn list() -> Vec<String> {
    read(&paths::grants_file())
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

/// Ends a grant, and with it the right to manage this Server.
pub fn remove(id: &str) -> Result<()> {
    let _file = FILE.lock().unwrap_or_else(|e| e.into_inner());
    let grants: Vec<String> = list().into_iter().filter(|g| g != id).collect();
    crate::atomic::write_json(&paths::grants_file(), &grants)?;
    let managers: Vec<String> = managers().into_iter().filter(|m| m != id).collect();
    crate::atomic::write_json(&paths::managers_file(), &managers)?;
    Ok(())
}

pub fn is_granted(id: &EndpointId) -> bool {
    list().contains(&id.to_string())
}

/// The granted endpoint ids that may also manage this Server.
pub fn managers() -> Vec<String> {
    let grants = list();
    read(&paths::managers_file())
        .into_iter()
        .filter(|id| grants.contains(id))
        .collect()
}

/// Lets a granted endpoint id manage this Server, or stops it.
pub fn set_manages(id: &str, manages: bool) -> Result<()> {
    let _file = FILE.lock().unwrap_or_else(|e| e.into_inner());
    if !list().iter().any(|g| g == id) {
        return Err(crate::fail::fail(
            "invalid_request",
            "only a computer this Server allowed can manage it",
        ));
    }
    let mut managers: Vec<String> = read(&paths::managers_file())
        .into_iter()
        .filter(|m| m != id)
        .collect();
    if manages {
        managers.push(id.to_string());
    }
    crate::atomic::write_json(&paths::managers_file(), &managers)?;
    Ok(())
}
