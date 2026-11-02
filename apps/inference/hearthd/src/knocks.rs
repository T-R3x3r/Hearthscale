//! Knocks: the ungranted peers that dialled this device, recorded in
//! `knocks.json` beside the grants. Nothing is granted by itself; the one
//! answer to one knock writes the standing grant or records the refusal,
//! and the peer connects on its next dial. A knock becomes pending at a
//! peer's first dial, at its first dial after its grant was revoked, and
//! when the peer asks again over `KNOCK_ALPN`, which a refusal does not
//! stop. A peer let in by the account has no record. Past `KEPT` records,
//! the pending record seen longest ago goes, until `KEPT` remain or no
//! other pending record does; approvals and refusals always stay.

use std::sync::Mutex;

use anyhow::Result;
use serde::{Deserialize, Serialize};

use crate::paths;

/// The most records the file keeps.
const KEPT: usize = 50;

/// Held across every read, change and write of the file.
static FILE: Mutex<()> = Mutex::new(());

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Knock {
    pub endpoint_id: String,
    /// The name the peer gave its computer when it last asked again.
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

/// Changes a peer's record, made pending at its first change, where
/// `edit`, which learns whether the record is new, answers true, and
/// answers the record as it then stands; none where `edit` changed
/// nothing.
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

/// Records one dial from an ungranted peer and answers its record, with
/// whether the dial made it pending: the peer's first dial, or its first
/// since the approval it held was revoked. A refusal stands.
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

/// A peer that asks again, with the name it gave its computer: its knock
/// is pending, a refusal included, where `counts`, which reads the record
/// as it stands, lets the ask count. Answers the pending record; none
/// where the ask did not count.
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
pub fn answer(endpoint_id: &str, approve: bool) -> Result<Knock> {
    if approve {
        crate::grants::add(endpoint_id)?;
    }
    let knock = change(endpoint_id, |knock, _| {
        knock.approved = Some(approve);
        true
    })?;
    Ok(knock.expect("an answer changes the record"))
}

/// Removes a peer's record, where it has one.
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
