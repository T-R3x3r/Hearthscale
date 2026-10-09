//! Durable grants, `<data>/grants.json`: one JSON file written atomically.
//! Changes are written one after another, and each takes effect only once
//! it is on disk. A grant is held by one principal and compared by
//! principal, right, subject and session; a mismatch asks again, it never
//! widens. A file that does not parse stops the boot with its path,
//! because loading it as empty would silently drop every allowance.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use contract::authority::{Grant, Right};
use contract::principal::PrincipalRef;
use serde_json::Value;
use toolkit::files::atomic_write;

use crate::{Error, save_failure};
use toolkit::paths::{is_inside, is_inside_any, link_target};

/// The key a grant is compared by.
pub struct GrantKey<'a> {
    pub principal: &'a PrincipalRef,
    pub right: Right,
    pub subject: &'a str,
    pub session: Option<&'a str>,
}

impl GrantKey<'_> {
    fn matches(&self, grant: &Grant) -> bool {
        grant.principal.words() == self.principal.words()
            && grant.right == self.right
            && grant.subject == self.subject
            && grant.session.as_deref() == self.session
    }
}

fn key_of(grant: &Grant) -> GrantKey<'_> {
    GrantKey {
        principal: &grant.principal,
        right: grant.right,
        subject: &grant.subject,
        session: grant.session.as_deref(),
    }
}

fn is_file_right(right: Right) -> bool {
    matches!(right, Right::FsRead | Right::FsWrite)
}

pub struct GrantStore {
    file: PathBuf,
    /// Folders a file grant may never cover: the data root and the
    /// deny-read set.
    deny_read: Vec<PathBuf>,
    data_root: PathBuf,
    /// The grants on disk; held while a change is written, so changes run
    /// one after another.
    grants: Mutex<Vec<Grant>>,
}

impl GrantStore {
    pub fn load(
        file: &Path,
        deny_read: Vec<PathBuf>,
        data_root: &Path,
    ) -> Result<GrantStore, String> {
        let grants = if file.exists() {
            read(file)?
        } else {
            Vec::new()
        };
        Ok(GrantStore {
            file: file.to_path_buf(),
            deny_read,
            data_root: data_root.to_path_buf(),
            grants: Mutex::new(grants),
        })
    }

    fn lock(&self) -> MutexGuard<'_, Vec<Grant>> {
        self.grants.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn list(&self) -> Vec<Grant> {
        self.lock().clone()
    }

    /// The grants a principal holds, and those a session's tree holds when
    /// the session's authority root is named.
    pub fn for_principal(
        &self,
        principal: &PrincipalRef,
        authority_session: Option<&str>,
    ) -> Vec<Grant> {
        let key = principal.words();
        self.lock()
            .iter()
            .filter(|g| {
                g.principal.words() == key
                    && (g.session.is_none() || g.session.as_deref() == authority_session)
            })
            .cloned()
            .collect()
    }

    /// True when the principal holds a grant of this right whose subject
    /// covers the one asked for: a folder above a path for the file rights,
    /// the same subject otherwise. `fs.write` covers `fs.read`.
    pub fn covers(
        &self,
        principal: &PrincipalRef,
        right: Right,
        subject: &str,
        authority_session: Option<&str>,
    ) -> bool {
        self.for_principal(principal, authority_session)
            .iter()
            .any(|g| {
                (g.right == right || (right == Right::FsRead && g.right == Right::FsWrite))
                    && if is_file_right(right) {
                        is_inside(Path::new(subject), Path::new(&g.subject))
                    } else {
                        g.subject == subject
                    }
            })
    }

    /// The reason a file grant on this subject is refused, or none: the
    /// data root, a deny-read path, and a path that leaves itself through a
    /// link or junction are never granted.
    pub fn file_refusal(&self, subject: &str) -> Option<String> {
        let path = Path::new(subject);
        if is_inside(&self.data_root, path) {
            return Some(format!("{subject} contains the Hearthscale data root"));
        }
        if is_inside_any(path, &self.deny_read) {
            return Some(format!(
                "{subject} is inside a folder that holds credentials or a browser profile"
            ));
        }
        link_target(path)
            .map(|target| format!("{subject} resolves through a link to {}", target.display()))
    }

    /// Adds unless an identical grant exists; answers whether it was new.
    pub fn add(&self, grant: Grant) -> Result<bool, Error> {
        self.change(|grants| {
            if grants.iter().any(|g| key_of(&grant).matches(g)) {
                (None, false)
            } else {
                let mut next = grants.to_vec();
                next.push(grant);
                (Some(next), true)
            }
        })
    }

    /// Removes the grant with this key; answers the grant it removed.
    pub fn revoke(&self, key: &GrantKey) -> Result<Option<Grant>, Error> {
        self.change(|grants| match grants.iter().position(|g| key.matches(g)) {
            Some(at) => {
                let mut next = grants.to_vec();
                let removed = next.remove(at);
                (Some(next), Some(removed))
            }
            None => (None, None),
        })
    }

    /// Drops every grant a session's tree held, when that session goes;
    /// answers the grants it dropped.
    pub fn drop_session(&self, session: &str) -> Result<Vec<Grant>, Error> {
        self.change(|grants| {
            let (dropped, kept): (Vec<Grant>, Vec<Grant>) = grants
                .iter()
                .cloned()
                .partition(|g| g.session.as_deref() == Some(session));
            if dropped.is_empty() {
                (None, dropped)
            } else {
                (Some(kept), dropped)
            }
        })
    }

    /// Runs one change after the ones before it: `make` answers the list
    /// the change leaves, when it changes one, written before it replaces
    /// the held one, and what the caller is told.
    fn change<T>(
        &self,
        make: impl FnOnce(&[Grant]) -> (Option<Vec<Grant>>, T),
    ) -> Result<T, Error> {
        let mut grants = self.lock();
        let (next, answer) = make(&grants);
        if let Some(next) = next {
            let mut text =
                serde_json::to_vec_pretty(&next).map_err(|e| Error::Failed(e.to_string()))?;
            text.push(b'\n');
            atomic_write(&self.file, &text).map_err(|e| save_failure(e, &self.file))?;
            *grants = next;
        }
        Ok(answer)
    }
}

const RIGHTS: [&str; 8] = [
    "fs.read",
    "fs.write",
    "net.host",
    "connector",
    "capability",
    "sessions.create",
    "terminal",
    "reader",
];

fn read(file: &Path) -> Result<Vec<Grant>, String> {
    let shown = file.display();
    let parsed: Value = fs::read_to_string(file)
        .map_err(|e| e.to_string())
        .and_then(|text| serde_json::from_str(&text).map_err(|e| e.to_string()))
        .map_err(|e| format!("{shown} does not parse: {e}"))?;
    let Value::Array(items) = parsed else {
        return Err(format!("{shown} does not hold a list of grants"));
    };
    let mut grants = Vec::with_capacity(items.len());
    for item in items {
        let named = item
            .get("right")
            .and_then(Value::as_str)
            .is_some_and(|r| RIGHTS.contains(&r));
        let subject = item.get("subject").is_some_and(Value::is_string);
        let principal = item.get("principal").is_some_and(|p| !p.is_null());
        let grant = (named && subject && principal)
            .then(|| serde_json::from_value::<Grant>(item.clone()).ok())
            .flatten()
            .ok_or_else(|| format!("{shown} holds a grant that is not one: {item}"))?;
        grants.push(grant);
    }
    Ok(grants)
}
