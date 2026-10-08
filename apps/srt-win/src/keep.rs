// Derived from srt-win of Anthropic's sandbox-runtime,
// Copyright 2025 Anthropic, licensed under Apache-2.0; modified for Hearthscale.

//! What a holder asks to keep, as the rows [`crate::state_db`]
//! converges: a read or write grant on each folder it names, a
//! this-folder-only traverse on every folder above them, and the
//! denies that carve paths out of them.
//!
//! A path that does not exist is left out, a deny target included:
//! a deny needs an object to sit on, and no object is made for it. The
//! request is compared anew before every run, so a deny target that
//! appears gets its deny before the next run starts.

use anyhow::{Result, anyhow};
use serde::Deserialize;
use std::collections::{BTreeMap, BTreeSet};

use crate::acl::{DenyMask, GrantMask, SbAce};
use crate::path_id::{self, CanonError};
use crate::state_db::{self, Want};

/// One holder's request: paths as the caller names them.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Request {
    pub name: String,
    #[serde(default)]
    pub read: Vec<String>,
    #[serde(default)]
    pub write: Vec<String>,
    /// Folders the holder may add entries to, with no right on what
    /// they already hold.
    #[serde(default)]
    pub create: Vec<String>,
    #[serde(default)]
    pub deny_read: Vec<String>,
    #[serde(default)]
    pub deny_write: Vec<String>,
}

/// A request with every existing path canonical.
#[derive(Default)]
struct Canonical {
    read: BTreeSet<String>,
    write: BTreeSet<String>,
    create: BTreeSet<String>,
    deny_read: BTreeSet<String>,
    deny_write: BTreeSet<String>,
}

impl Canonical {
    fn of(req: &Request) -> Result<Self> {
        let mut c = Canonical::default();
        for (list, into) in [
            (&req.read, &mut c.read),
            (&req.write, &mut c.write),
            (&req.create, &mut c.create),
            (&req.deny_read, &mut c.deny_read),
            (&req.deny_write, &mut c.deny_write),
        ] {
            for p in list {
                match path_id::canonicalize_path(p) {
                    Ok(canon) => {
                        into.insert(canon);
                    }
                    Err(CanonError::NotFound(_)) => {}
                    Err(CanonError::Glob) => return Err(anyhow!("a glob is not a path: '{p}'")),
                    Err(CanonError::Other(e)) => return Err(e.context(format!("'{p}'"))),
                }
            }
        }
        Ok(c)
    }

    /// The form [`state_db::holder_current`] compares: the account and
    /// every existing path of the request.
    fn key(&self, sid: &str) -> String {
        serde_json::json!({
            "sid": sid,
            "read": self.read,
            "write": self.write,
            "create": self.create,
            "denyRead": self.deny_read,
            "denyWrite": self.deny_write,
        })
        .to_string()
    }
}

/// Converge one holder to its request for the account `sid`. A holder
/// that already holds it is answered without the lock. Returns one line
/// per best-effort stamp that was skipped; what is left for a later run
/// is added to `warnings`.
pub fn keep(req: &Request, sid: &str, warnings: &mut Vec<String>) -> Result<Vec<String>> {
    if req.name.is_empty() {
        return Err(anyhow!("a holder needs a name"));
    }
    let canon = Canonical::of(req)?;
    let key = canon.key(sid);
    if state_db::holder_current(&state_db::open_db(warnings)?, &req.name, &key)? {
        return Ok(Vec::new());
    }
    state_db::with_lock(warnings, |db| {
        if state_db::holder_current(db.conn(), &req.name, &key)? {
            return Ok(Vec::new());
        }
        db.converge(&req.name, sid, &key, &wants(&canon))
    })
}

/// Converge every holder for the account `sid`. Fails with one line per
/// holder that failed; otherwise returns the skipped best-effort stamps
/// of them all. What is left for a later run is added to `warnings`.
pub fn keep_all(reqs: &[Request], sid: &str, warnings: &mut Vec<String>) -> Result<Vec<String>> {
    let mut skipped = Vec::new();
    let mut failed = Vec::new();
    for req in reqs {
        match keep(req, sid, warnings) {
            Ok(lines) => skipped.extend(lines),
            Err(e) => failed.push(format!("{}: {e:#}", req.name)),
        }
    }
    if failed.is_empty() {
        Ok(skipped)
    } else {
        Err(anyhow!("{}", failed.join("\n")))
    }
}

/// The rows a canonical request asks for. Write grants and denies are
/// strict; read grants and traverses are best-effort, because a read
/// grant only widens what a path's own DACL allows (a folder under
/// Program Files is read anyway) and a volume root or a profile's
/// parent is traversed through `SeChangeNotifyPrivilege`.
fn wants(c: &Canonical) -> Vec<Want> {
    let mut rows: BTreeMap<(String, &'static str), (SbAce, bool)> = BTreeMap::new();
    let mut add = |canon: &str, ace: SbAce, strict: bool| {
        let slot = rows
            .entry((canon.to_string(), ace.kind()))
            .or_insert((ace, strict));
        *slot = (slot.0.max(ace), slot.1 || strict);
    };
    for p in &c.write {
        add(p, SbAce::Grant(GrantMask::Modify), true);
    }
    for p in &c.read {
        add(p, SbAce::Grant(GrantMask::ReadOnly), false);
    }
    for p in &c.create {
        add(p, SbAce::Create, true);
    }
    let mut above = BTreeSet::new();
    for p in c.write.iter().chain(&c.read).chain(&c.create) {
        let mut anc = std::path::Path::new(p).ancestors();
        anc.next();
        for a in anc {
            let s = a.display().to_string();
            if s.is_empty() {
                break;
            }
            above.insert(s);
        }
    }
    for a in &above {
        add(a, SbAce::Traverse, false);
    }
    for (list, mask) in [
        (&c.deny_read, DenyMask::ReadDeny),
        (&c.deny_write, DenyMask::WriteDeny),
    ] {
        for p in list {
            add(p, SbAce::Deny(mask), true);
            if let Some(parent) = path_id::canonical_parent_of(p) {
                add(&parent, SbAce::DenyFdc, true);
            }
        }
    }
    rows.into_iter()
        .map(|((canon, _), (ace, strict))| Want { canon, ace, strict })
        .collect()
}

/// The name of every holder that keeps grants. What the open of the DB
/// met on the way is added to `warnings`.
pub fn holders(warnings: &mut Vec<String>) -> Result<Vec<String>> {
    state_db::holder_names(&state_db::open_db(warnings)?)
}

/// Release every holder whose name starts with one of `prefixes`; the
/// number released. What is left for a later run is added to `warnings`.
pub fn forget(prefixes: &[String], warnings: &mut Vec<String>) -> Result<usize> {
    state_db::with_lock(warnings, |db| db.forget(prefixes))
}
