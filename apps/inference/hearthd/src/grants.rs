//! Standing grants: the endpoint ids allowed to dial this device over
//! iroh. Loopback needs no grant — same machine, same user. The grants
//! that may also manage this Server are kept in `managers.json`, and the
//! computers on the account that may not in `stopped-managers.json`.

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

/// The id as iroh prints it, whichever form it came in.
pub fn normal(id: &str) -> Result<String> {
    Ok(EndpointId::from_str(id)
        .map_err(|_| crate::fail::fail("invalid_request", format!("{id} is not an endpoint id")))?
        .to_string())
}

pub fn add(id: &str) -> Result<()> {
    let id = normal(id)?;
    let id = id.as_str();
    let _file = FILE.lock().unwrap_or_else(|e| e.into_inner());
    let mut grants = list();
    if !grants.iter().any(|g| g == id) {
        grants.push(id.to_string());
    }
    crate::atomic::write_json(&paths::grants_file(), &grants)?;
    Ok(())
}

pub fn remove(id: &str) -> Result<()> {
    let id = normal(id)?;
    let id = id.as_str();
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

pub fn managers() -> Vec<String> {
    let grants = list();
    read(&paths::managers_file())
        .into_iter()
        .filter(|id| grants.contains(id))
        .collect()
}

/// A file that can't be read stops every computer on the account.
pub fn stopped() -> Result<Vec<String>> {
    match std::fs::read_to_string(paths::stopped_managers_file()) {
        Ok(text) => Ok(serde_json::from_str(&text)?),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(e.into()),
    }
}

pub fn set_manages(id: &str, manages: bool, on_account: bool) -> Result<()> {
    let id = normal(id)?;
    let id = id.as_str();
    let _file = FILE.lock().unwrap_or_else(|e| e.into_inner());
    let granted = list().iter().any(|g| g == id);
    if !granted && !on_account {
        return Err(crate::fail::fail(
            "invalid_request",
            "only a computer on the account or one this Server allowed can manage it",
        ));
    }
    let mut stopped = stopped()?;
    let mut managers: Vec<String> = read(&paths::managers_file())
        .into_iter()
        .filter(|m| m != id)
        .collect();
    if manages && granted {
        managers.push(id.to_string());
    }
    crate::atomic::write_json(&paths::managers_file(), &managers)?;
    if manages {
        stopped.retain(|s| s != id);
    } else if on_account && !stopped.iter().any(|s| s == id) {
        stopped.push(id.to_string());
    }
    crate::atomic::write_json(&paths::stopped_managers_file(), &stopped)?;
    Ok(())
}
