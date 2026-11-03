//! Knocks: the ungranted peers that dialled this device, kept in
//! `knocks.json` beside the grants. Nothing is granted by itself, and
//! only pending records give way past `KEPT`.

use std::str::FromStr;
use std::sync::Mutex;

use anyhow::Result;
use serde::{Deserialize, Serialize};

use crate::paths;

const KEPT: usize = 50;

/// Held across every read, change and write of the file.
static FILE: Mutex<()> = Mutex::new(());

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Knock {
    pub endpoint_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// Unix seconds.
    pub first_seen: u64,
    pub last_seen: u64,
    pub dials: u32,
    /// Absent while the knock is pending.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub approved: Option<bool>,
}

pub fn list() -> Vec<Knock> {
    let _file = FILE.lock().unwrap();
    read()
}

fn read() -> Vec<Knock> {
    std::fs::read_to_string(paths::knocks_file())
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

/// `edit` learns whether the record is new and answers whether it changed it.
fn change(endpoint_id: &str, edit: impl FnOnce(&mut Knock, bool) -> bool) -> Result<Option<Knock>> {
    let _file = FILE.lock().unwrap();
    let mut knocks = read();
    let found = knocks.iter().position(|k| k.endpoint_id == endpoint_id);
    let now = crate::clock::unix_now();
    let mut knock = found.map(|at| knocks[at].clone()).unwrap_or(Knock {
        endpoint_id: endpoint_id.to_string(),
        name: None,
        first_seen: now,
        last_seen: now,
        dials: 0,
        approved: None,
    });
    if !edit(&mut knock, found.is_none()) {
        return Ok(None);
    }
    match found {
        Some(at) => knocks[at] = knock.clone(),
        None => knocks.push(knock.clone()),
    }
    while knocks.len() > KEPT {
        let Some(oldest) = knocks
            .iter()
            .enumerate()
            .filter(|(_, k)| k.endpoint_id != endpoint_id && k.approved.is_none())
            .min_by_key(|(_, k)| k.last_seen)
            .map(|(at, _)| at)
        else {
            break;
        };
        knocks.remove(oldest);
    }
    crate::atomic::write_json(&paths::knocks_file(), &knocks)?;
    Ok(Some(knock))
}

pub fn record(endpoint_id: &str) -> Result<(Knock, bool)> {
    let mut raised = false;
    let knock = change(endpoint_id, |knock, new| {
        knock.last_seen = crate::clock::unix_now();
        knock.dials += 1;
        if new || knock.approved == Some(true) {
            knock.approved = None;
            raised = true;
        }
        true
    })?;
    Ok((knock.expect("a dial changes the record"), raised))
}

pub fn ask(
    endpoint_id: &str,
    name: Option<String>,
    counts: impl FnOnce(&Knock) -> bool,
) -> Result<Option<Knock>> {
    change(endpoint_id, |knock, _| {
        if !counts(knock) {
            return false;
        }
        knock.last_seen = crate::clock::unix_now();
        knock.approved = None;
        if name.is_some() {
            knock.name = name;
        }
        true
    })
}

/// The one answer: approval writes the standing grant, refusal is kept on
/// the record. Answers the record as it then stands.
pub fn answer(endpoint_id: &str, approve: bool, manage: bool) -> Result<Knock> {
    iroh::EndpointId::from_str(endpoint_id).map_err(|_| {
        crate::fail::fail(
            "invalid_request",
            format!("{endpoint_id} is not an endpoint id"),
        )
    })?;
    if approve {
        crate::grants::add(endpoint_id)?;
        if manage {
            crate::grants::set_manages(endpoint_id, true, false)?;
        }
    }
    let knock = change(endpoint_id, |knock, _| {
        knock.approved = Some(approve);
        true
    })?;
    Ok(knock.expect("an answer changes the record"))
}

pub fn forget(endpoint_id: &str) -> Result<()> {
    let _file = FILE.lock().unwrap();
    let mut knocks = read();
    let before = knocks.len();
    knocks.retain(|k| k.endpoint_id != endpoint_id);
    if knocks.len() != before {
        crate::atomic::write_json(&paths::knocks_file(), &knocks)?;
    }
    Ok(())
}
