//! Pending knocks: the ungranted peers that dialled this device, recorded
//! in `knocks.json` beside the grants. A record never expires and nothing
//! is granted by itself; the one answer to one knock writes the standing
//! grant or records the refusal, and the peer connects on its next dial.

use anyhow::Result;
use serde::{Deserialize, Serialize};

use crate::paths;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Knock {
    pub endpoint_id: String,
    /// Unix seconds.
    pub first_seen: u64,
    pub last_seen: u64,
    pub dials: u32,
    /// Absent while the knock is pending.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub approved: Option<bool>,
}

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn list() -> Vec<Knock> {
    std::fs::read_to_string(paths::knocks_file())
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn save(knocks: &[Knock]) -> Result<()> {
    std::fs::write(paths::knocks_file(), serde_json::to_string_pretty(knocks)?)?;
    Ok(())
}

/// Records one dial from an ungranted peer and answers its record. An
/// approval the peer no longer holds — its grant was revoked — makes the
/// knock pending again; a refusal stands.
pub fn record(endpoint_id: &str) -> Result<Knock> {
    let mut knocks = list();
    let now = now();
    let knock = match knocks.iter_mut().find(|k| k.endpoint_id == endpoint_id) {
        Some(knock) => {
            knock.last_seen = now;
            knock.dials += 1;
            if knock.approved == Some(true) {
                knock.approved = None;
            }
            knock.clone()
        }
        None => {
            let knock = Knock {
                endpoint_id: endpoint_id.to_string(),
                first_seen: now,
                last_seen: now,
                dials: 1,
                approved: None,
            };
            knocks.push(knock.clone());
            knock
        }
    };
    save(&knocks)?;
    Ok(knock)
}

/// The one answer: approval writes the standing grant, refusal is kept on
/// the record. Answers the record as it then stands.
pub fn answer(endpoint_id: &str, approve: bool) -> Result<Knock> {
    if approve {
        crate::grants::add(endpoint_id)?;
    }
    let mut knocks = list();
    let knock = match knocks.iter_mut().find(|k| k.endpoint_id == endpoint_id) {
        Some(knock) => {
            knock.approved = Some(approve);
            knock.clone()
        }
        None => {
            let now = now();
            let knock = Knock {
                endpoint_id: endpoint_id.to_string(),
                first_seen: now,
                last_seen: now,
                dials: 0,
                approved: Some(approve),
            };
            knocks.push(knock.clone());
            knock
        }
    };
    save(&knocks)?;
    Ok(knock)
}
