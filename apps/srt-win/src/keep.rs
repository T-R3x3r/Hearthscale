// Derived from srt-win of Anthropic's sandbox-runtime,
// Copyright 2025 Anthropic, licensed under Apache-2.0; modified for Hearthscale.

//! What a holder asks to keep, as the rows [`crate::state_db`]
//! converges: a read or write grant on each folder it names, a
//! this-folder-only traverse on every folder above them, and the
//! denies that carve paths out of them. A deny target that does not
//! exist is made as a placeholder, so the deny has an object to sit on.

use anyhow::{Result, anyhow};
use serde::Deserialize;
use std::collections::{BTreeMap, BTreeSet};

use crate::acl::{DenyMask, GrantMask, SbAce};
use crate::path_id::{self, CanonError};
use crate::state_db::{self, Locked, Want};

/// One holder's request: paths as the caller names them.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Request {
    pub name: String,
    #[serde(default)]
    pub read: Vec<String>,
    #[serde(default)]
    pub write: Vec<String>,
    #[serde(default)]
    pub deny_read: Vec<String>,
    #[serde(default)]
    pub deny_write: Vec<String>,
}

/// A request with every path canonical. A grant on a path that does
/// not exist is left out; a deny target that does not exist is kept
/// by the name it was given, in `missing`.
#[derive(Default)]
struct Canonical {
    read: BTreeSet<String>,
    write: BTreeSet<String>,
    deny_read: BTreeSet<String>,
    deny_write: BTreeSet<String>,
    missing: BTreeSet<String>,
}

impl Canonical {
    fn of(req: &Request) -> Result<Self> {
        let mut c = Canonical::default();
        for (list, into) in [(&req.read, &mut c.read), (&req.write, &mut c.write)] {
            for p in list {
                match path_id::canonicalize_path(p) {
                    Ok((canon, _)) => {
                        into.insert(canon);
                    }
                    Err(CanonError::NotFound(_)) => {}
                    Err(CanonError::Glob) => return Err(anyhow!("a glob is not a folder: '{p}'")),
                    Err(CanonError::Other(e)) => return Err(e.context(format!("grant '{p}'"))),
                }
            }
        }
        for (list, mask) in [
            (&req.deny_read, DenyMask::ReadDeny),
            (&req.deny_write, DenyMask::WriteDeny),
        ] {
            for p in list {
                match path_id::canonicalize_path(p) {
                    Ok((canon, _)) => {
                        match mask {
                            DenyMask::ReadDeny => c.deny_read.insert(canon),
                            DenyMask::WriteDeny => c.deny_write.insert(canon),
                        };
                    }
                    Err(CanonError::NotFound(_)) => {
                        c.missing.insert(p.clone());
                    }
                    Err(CanonError::Glob) => return Err(anyhow!("a glob is not a path: '{p}'")),
                    Err(CanonError::Other(e)) => return Err(e.context(format!("deny '{p}'"))),
                }
            }
        }
        Ok(c)
    }

    /// The form [`state_db::holder_current`] compares: the account and
    /// every path of the request.
    fn key(&self, sid: &str) -> String {
        serde_json::json!({
            "sid": sid,
            "read": self.read,
            "write": self.write,
            "denyRead": self.deny_read,
            "denyWrite": self.deny_write,
            "missing": self.missing,
        })
        .to_string()
    }
}

/// Converge one holder to its request for the account `sid`. A holder
/// that already holds it is answered without the lock. Returns one line
/// per best-effort stamp that was skipped.
pub fn keep(req: &Request, sid: &str) -> Result<Vec<String>> {
    if req.name.is_empty() {
        return Err(anyhow!("a holder needs a name"));
    }
    let canon = Canonical::of(req)?;
    if canon.missing.is_empty()
        && state_db::holder_current(&state_db::open_db()?, &req.name, &canon.key(sid))?
    {
        return Ok(Vec::new());
    }
    state_db::with_lock(|db| {
        let mut canon = Canonical::of(req)?;
        if !canon.missing.is_empty() {
            place(db, &canon.missing);
            canon = Canonical::of(req)?;
        }
        let key = canon.key(sid);
        if state_db::holder_current(db.conn(), &req.name, &key)? {
            return Ok(Vec::new());
        }
        db.converge(&req.name, sid, &key, &wants(db, &canon)?)
    })
}

/// Make each missing deny target as a placeholder chain, deepest
/// first so overlapping targets become a folder and a file inside it.
/// A target that cannot be made (a UNC path, a folder the person
/// cannot write either) is left missing: the account cannot make it
/// there, so nothing is there to deny.
fn place(db: &Locked, missing: &BTreeSet<String>) {
    let mut targets: Vec<&String> = missing.iter().collect();
    targets.sort_by_cached_key(|p| {
        std::cmp::Reverse(
            path_id::strip_extended_prefix(p)
                .trim_end_matches(['\\', '/'])
                .bytes()
                .filter(|b| *b == b'\\' || *b == b'/')
                .count(),
        )
    });
    for p in targets {
        if path_id::is_unc_path(p) {
            continue;
        }
        let leaf_is_dir = p.ends_with(['\\', '/']);
        if let Err(e) =
            path_id::create_placeholder_chain(p, leaf_is_dir, |c| db.record_placeholder(c))
        {
            eprintln!("srt-win: deny target '{p}' cannot be made ({e:#}); nothing there to deny");
        }
    }
}

/// The rows a canonical request asks for. Write grants and denies are
/// strict; read grants and traverses are best-effort, because a read
/// grant only widens what a path's own DACL allows (a folder under
/// Program Files is read anyway) and a volume root or a profile's
/// parent is traversed through `SeChangeNotifyPrivilege`.
fn wants(db: &Locked, c: &Canonical) -> Result<Vec<Want>> {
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
    let mut above = BTreeSet::new();
    for p in c.write.iter().chain(&c.read) {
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
            for anc in db.placeholder_ancestors_of(p)? {
                add(&anc, SbAce::DenyDelete, true);
                if let Some(parent) = path_id::canonical_parent_of(&anc) {
                    add(&parent, SbAce::DenyFdc, true);
                }
            }
        }
    }
    Ok(rows
        .into_iter()
        .map(|((canon, _), (ace, strict))| Want { canon, ace, strict })
        .collect())
}

/// Release every holder whose name starts with one of `prefixes`; the
/// number released.
pub fn forget(prefixes: &[String]) -> Result<usize> {
    state_db::with_lock(|db| db.forget(prefixes))
}
