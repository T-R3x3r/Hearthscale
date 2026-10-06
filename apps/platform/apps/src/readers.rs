//! Readers: the file formats an installed app's backend converts to text
//! for the read tool. A manifest claims extensions under a format id in
//! `formats`; the backend registers a live reader for the format when it
//! activates. A reading app's own claim serves it first; a reader the
//! person promoted, through a `reader` grant on the extension, serves
//! every app. `.pdf` is the core's and never an app's to claim. A reader's
//! failure is the reader's, never the calling app's.

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex, MutexGuard};

use authority::grants::{GrantKey, GrantStore};
use authority::log::AuthorityLog;
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use contract::app::AppState;
use contract::authority::{AuthorityAct, Grant, Right};
use contract::catalogue::ReaderClaim;
use contract::events::PlatformEvent;
use contract::principal::{CallContext, PrincipalRef};
use indexmap::IndexMap;
use ports::CancellationToken;
use store::clock::now_iso;

use crate::backends::Backends;
use crate::catalogue::Catalogue;

/// The most a reader is handed, so a JSON line stays a message.
const READER_MAX_BYTES: usize = 16 * 1024 * 1024;

/// The reader that serves an extension: the app and the format id.
pub struct ReaderOwner {
    pub app: String,
    pub format: String,
}

pub struct Readers {
    catalogue: Arc<Catalogue>,
    grants: Arc<GrantStore>,
    authority: Arc<AuthorityLog>,
    emit: Box<dyn Fn(PlatformEvent) + Send + Sync>,
    /// The formats each backend instance registered; a restarted backend
    /// registers again.
    live: Mutex<HashMap<String, (String, HashSet<String>)>>,
}

impl Readers {
    pub fn new(
        catalogue: Arc<Catalogue>,
        grants: Arc<GrantStore>,
        authority: Arc<AuthorityLog>,
        emit: Box<dyn Fn(PlatformEvent) + Send + Sync>,
    ) -> Readers {
        Readers {
            catalogue,
            grants,
            authority,
            emit,
            live: Mutex::new(HashMap::new()),
        }
    }

    fn live(&self) -> MutexGuard<'_, HashMap<String, (String, HashSet<String>)>> {
        self.live.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Every extension an app claims, with the format that serves it.
    fn declared(&self, app: &str) -> IndexMap<String, String> {
        let mut out = IndexMap::new();
        let formats = self.catalogue.manifest(app).and_then(|m| m.formats);
        for format in formats.iter().flatten() {
            for extension in &format.extensions {
                let extension = extension.to_lowercase();
                if extension == ".pdf" {
                    continue;
                }
                out.insert(extension, format.id.clone());
            }
        }
        out
    }

    fn promoted(&self, app: &str, extension: &str) -> bool {
        self.grants
            .for_principal(&PrincipalRef::App { id: app.into() }, None)
            .iter()
            .any(|g| g.right == Right::Reader && g.subject == extension)
    }

    fn is_live(&self, backends: &dyn Backends, app: &str, format: &str) -> bool {
        let Some(instance) = backends.running(app).map(|(_, instance)| instance) else {
            return false;
        };
        self.live()
            .get(app)
            .is_some_and(|(held, formats)| *held == instance && formats.contains(format))
    }

    pub fn claims(&self, backends: &dyn Backends) -> Vec<ReaderClaim> {
        let mut out = Vec::new();
        for record in self.catalogue.records() {
            if record.state != AppState::Enabled {
                continue;
            }
            for (extension, format) in self.declared(&record.id) {
                out.push(ReaderClaim {
                    promoted: self.promoted(&record.id, &extension),
                    live: self.is_live(backends, &record.id, &format),
                    app: record.id.clone(),
                    format,
                    extension,
                });
            }
        }
        out
    }

    /// The reader that serves an extension for one app: its own claim,
    /// else a promoted one.
    pub fn owner_for(&self, reading: &str, extension: &str) -> Option<ReaderOwner> {
        let extension = extension.to_lowercase();
        if let Some(format) = self.declared(reading).get(&extension) {
            return Some(ReaderOwner {
                app: reading.to_string(),
                format: format.clone(),
            });
        }
        for record in self.catalogue.records() {
            if record.state != AppState::Enabled || record.id == reading {
                continue;
            }
            if let Some(format) = self.declared(&record.id).get(&extension)
                && self.promoted(&record.id, &extension)
            {
                return Some(ReaderOwner {
                    app: record.id,
                    format: format.clone(),
                });
            }
        }
        None
    }

    /// A backend's registration, held for the instance that made it.
    pub fn register(&self, backends: &dyn Backends, app: &str, format: &str) {
        let Some((_, instance)) = backends.running(app) else {
            return;
        };
        {
            let mut live = self.live();
            match live.get_mut(app) {
                Some((held, formats)) if *held == instance => {
                    formats.insert(format.to_string());
                }
                _ => {
                    live.insert(
                        app.to_string(),
                        (instance, HashSet::from([format.to_string()])),
                    );
                }
            }
        }
        (self.emit)(PlatformEvent::ReaderChanged);
    }

    pub fn unregister(&self, app: &str, format: &str) {
        if let Some((_, formats)) = self.live().get_mut(app) {
            formats.remove(format);
        }
        (self.emit)(PlatformEvent::ReaderChanged);
    }

    /// The text of a file through the reader `owner_for` found, as a call
    /// with its own context. The backend is started when it is not up, so
    /// it can register.
    #[allow(clippy::too_many_arguments)]
    pub async fn convert(
        &self,
        backends: &dyn Backends,
        owner: &ReaderOwner,
        extension: &str,
        name: &str,
        bytes: &[u8],
        context: &CallContext,
        signal: CancellationToken,
    ) -> Result<String, String> {
        if bytes.len() > READER_MAX_BYTES {
            return Err(format!("{name} is larger than a reader takes (16 MiB)"));
        }
        let app_name = self
            .catalogue
            .manifest(&owner.app)
            .map_or_else(|| owner.app.clone(), |m| m.name);
        let _ = backends.instance_of(&owner.app).await;
        if !self.is_live(backends, &owner.app, &owner.format) {
            return Err(format!(
                "the reader for {extension} ({app_name}) is not available"
            ));
        }
        backends
            .read(
                &owner.app,
                &owner.format,
                name,
                &STANDARD.encode(bytes),
                context,
                signal,
            )
            .await
            .map_err(|e| format!("the reader for {extension} ({app_name}) failed: {e}"))
    }

    /// Promotion: the reader serves every app.
    pub fn promote(&self, app: &str, extension: &str, by: PrincipalRef) -> Result<(), String> {
        let extension = extension.to_lowercase();
        if !self.declared(app).contains_key(&extension) {
            return Err(format!("{app} claims no reader for {extension}"));
        }
        let name = self
            .catalogue
            .manifest(app)
            .map_or_else(|| app.to_string(), |m| m.name);
        let grant = Grant {
            principal: PrincipalRef::App { id: app.into() },
            right: Right::Reader,
            subject: extension.clone(),
            label: format!("{name} reads {extension} files for every app"),
            created_at: now_iso(),
            pin: None,
            session: None,
        };
        if self.grants.add(grant.clone()).map_err(|e| e.to_string())? {
            self.authority
                .append(by, AuthorityAct::GrantAdded { grant })
                .map_err(|e| e.to_string())?;
            (self.emit)(PlatformEvent::GrantChanged);
        }
        (self.emit)(PlatformEvent::ReaderChanged);
        Ok(())
    }

    /// Demotion takes the promotion back.
    pub fn demote(&self, app: &str, extension: &str, by: PrincipalRef) -> Result<(), String> {
        let principal = PrincipalRef::App { id: app.into() };
        let extension = extension.to_lowercase();
        let removed = self
            .grants
            .revoke(&GrantKey {
                principal: &principal,
                right: Right::Reader,
                subject: &extension,
                session: None,
            })
            .map_err(|e| e.to_string())?;
        if let Some(grant) = removed {
            self.authority
                .append(by, AuthorityAct::GrantRevoked { grant })
                .map_err(|e| e.to_string())?;
            (self.emit)(PlatformEvent::GrantChanged);
        }
        (self.emit)(PlatformEvent::ReaderChanged);
        Ok(())
    }
}
