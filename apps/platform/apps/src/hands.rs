//! Hand-offs between apps: a file or an asset one app holds, opened in a
//! view surface of another app whose `opens` names its kind. The other app
//! gets a reference of its own. An asset gains it as an owner. A file of
//! the first app's own data folder, which no other app is granted, reaches
//! it as an asset of its own. A file of a folder or a file the person
//! granted the first app reaches it through a grant to read that one file,
//! which the person sees and revokes on the app's page like any other.
//!
//! Each such grant is kept with the app that handed it in
//! `<data>/hands.json`, and lives only while that app is switched on and
//! holds a grant that reaches the file, by its path as written and by its
//! real path: each read of the file checks so, as `/fs/read` checks a
//! path, deny-read set included, and each change of the grants or of the
//! apps ends, in the authority log with the reason, every handed grant
//! whose app no longer reaches its file. The surface opens on the file as
//! one its view reads and never writes. A hand-off is planned first and
//! made once the window opens the surface, so a surface that does not
//! open leaves nothing handed. The person opens an asset they see in any
//! such app too.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};

use authority::grants::{GrantKey, GrantStore};
use authority::log::AuthorityLog;
use authority::principals::Refusal;
use consent::asks::Asks;
use contract::app::{AppState, SurfaceDeclaration};
use contract::asset::{AssetOwner, AssetOwnerKind};
use contract::authority::{AuthorityAct, Grant, Right};
use contract::catalogue::{FileOpened, Mount, OpenedFile};
use contract::events::PlatformEvent;
use contract::principal::PrincipalRef;
use contract::surface::ErrorCode;
use ports::{Log, LogLevel};
use serde::{Deserialize, Serialize};
use store::assets::{AssetStore, id_of};
use store::clock::now_iso;
use store::sessions::SessionStore;
use toolkit::files::atomic_write;
use toolkit::kinds::{kind_of, media_type_of};
use toolkit::paths::{is_within, resolve, same_path};

use crate::catalogue::Catalogue;
use crate::opens::{ASSET_SCHEME, Opens, tabbed};

/// The mount of an app's own data folder.
const DATA_MOUNT: &str = "data";

/// What one app hands another: a file by its absolute path, or an asset.
pub enum Handed<'a> {
    File(&'a Path),
    Asset(&'a str),
}

/// One file an app handed another through a grant to read it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct Handoff {
    target: String,
    path: PathBuf,
    caller: String,
}

/// What a planned hand-off makes once the surface opens.
enum Made {
    /// An owner's reference to an asset the store holds.
    Share { id: String, name: String },
    /// A file of the data folder, kept as an asset.
    Publish { bytes: Vec<u8>, name: String },
    /// A grant to read one file, kept with the app that handed it.
    Grant { caller: String, path: PathBuf },
}

/// A hand-off checked and not yet made: the surface it opens, and what
/// opening it makes.
pub struct Plan {
    pub opened: FileOpened,
    made: Made,
}

pub struct Hands {
    pub catalogue: Arc<Catalogue>,
    pub opens: Arc<Opens>,
    pub asks: Arc<Asks>,
    pub grants: Arc<GrantStore>,
    pub assets: Arc<AssetStore>,
    pub store: Arc<SessionStore>,
    pub authority: Arc<AuthorityLog>,
    pub emit: Arc<dyn Fn(PlatformEvent) + Send + Sync>,
    pub log: Arc<dyn Log>,
    file: PathBuf,
    records: Mutex<Vec<Handoff>>,
}

fn refused(code: ErrorCode, words: impl Into<String>) -> Refusal {
    Refusal::new(code, words)
}

fn app_owner(app: &str) -> AssetOwner {
    AssetOwner {
        kind: AssetOwnerKind::App,
        id: app.to_string(),
    }
}

fn app(id: &str) -> PrincipalRef {
    PrincipalRef::App { id: id.to_string() }
}

impl Hands {
    /// Reads the kept hand-offs; a file that does not parse fails the
    /// start.
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        catalogue: Arc<Catalogue>,
        opens: Arc<Opens>,
        asks: Arc<Asks>,
        grants: Arc<GrantStore>,
        assets: Arc<AssetStore>,
        store: Arc<SessionStore>,
        authority: Arc<AuthorityLog>,
        emit: Arc<dyn Fn(PlatformEvent) + Send + Sync>,
        log: Arc<dyn Log>,
        file: PathBuf,
    ) -> Result<Hands, String> {
        let records = match std::fs::read_to_string(&file) {
            Err(_) => Vec::new(),
            Ok(text) => serde_json::from_str(&text)
                .map_err(|e| format!("{} does not parse ({e})", file.display()))?,
        };
        Ok(Hands {
            catalogue,
            opens,
            asks,
            grants,
            assets,
            store,
            authority,
            emit,
            log,
            file,
            records: Mutex::new(records),
        })
    }

    fn records(&self) -> MutexGuard<'_, Vec<Handoff>> {
        self.records.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn keep(&self, records: &[Handoff]) -> Result<(), String> {
        let text = serde_json::to_string_pretty(records).map_err(|e| e.to_string())?;
        atomic_write(&self.file, format!("{text}\n").as_bytes())
            .map_err(|e| format!("{}: {e}", self.file.display()))
    }

    /// An app's name, for the words the person reads.
    fn name_of(&self, app: &str) -> String {
        self.catalogue
            .manifest(app)
            .map_or_else(|| app.to_string(), |m| m.name)
    }

    /// The view surface of an app that opens a kind of file: the one named,
    /// or else its first; each placed in the rail or a tab, its `opens`
    /// naming the kind.
    fn opener(&self, to: &str, surface: Option<&str>, kind: &str) -> Result<String, Refusal> {
        if let Some(refusal) = self.catalogue.runnable(to) {
            return Err(refused(ErrorCode::Refused, refusal));
        }
        let manifest = self
            .catalogue
            .manifest(to)
            .ok_or_else(|| refused(ErrorCode::NotFound, format!("no app \"{to}\" is installed")))?;
        let what = if kind.is_empty() { "such" } else { kind };
        manifest
            .surfaces
            .iter()
            .flatten()
            .find_map(|s| match s {
                SurfaceDeclaration::View(view)
                    if surface.is_none_or(|named| named == view.id)
                        && tabbed(&manifest, &view.id)
                        && view.opens.iter().flatten().any(|o| o.0 == kind) =>
                {
                    Some(view.id.clone())
                }
                _ => None,
            })
            .ok_or_else(|| {
                refused(
                    ErrorCode::NotFound,
                    match surface {
                        Some(named) => format!(
                            "{} has no view \"{named}\" that opens {what} files",
                            manifest.name
                        ),
                        None => format!("{} has no view that opens {what} files", manifest.name),
                    },
                )
            })
    }

    /// A planned hand-off of an asset under a name: the kind of the name,
    /// else of the asset's type.
    fn share_plan(
        &self,
        id: &str,
        name: Option<String>,
        to: &str,
        surface: Option<&str>,
    ) -> Result<Plan, Refusal> {
        let asset = self
            .assets
            .get(id)
            .map_err(|e| refused(ErrorCode::Unavailable, e.to_string()))?
            .ok_or_else(|| refused(ErrorCode::NotFound, format!("there is no asset {id}")))?;
        let kind = kind_of(name.as_deref().unwrap_or_default(), &asset.media_type);
        let surface = self.opener(to, surface, &kind)?;
        let name = name.unwrap_or_else(|| format!("file{kind}"));
        Ok(Plan {
            opened: FileOpened {
                app: to.to_string(),
                surface,
                file: OpenedFile {
                    name: name.clone(),
                    resource_uri: format!("{ASSET_SCHEME}{id}"),
                },
            },
            made: Made::Share {
                id: id.to_string(),
                name,
            },
        })
    }

    /// Whether an app, switched on, holds a grant that reaches a path, by
    /// the path as written and by its real path.
    fn reaches(&self, caller: &str, path: &Path) -> bool {
        let on = self
            .catalogue
            .record(caller)
            .is_some_and(|r| r.state == AppState::Enabled);
        on && self
            .grants
            .for_principal(&app(caller), None)
            .iter()
            .any(|g| {
                matches!(g.right, Right::FsRead | Right::FsWrite)
                    && is_within(path, Path::new(&g.subject))
            })
    }

    /// Checks a hand-off of a file inside the caller's mounts or an asset
    /// it holds to a view surface of another app, and plans it; nothing is
    /// handed until it is made.
    pub fn plan(
        &self,
        from: &str,
        to: &str,
        surface: Option<&str>,
        handed: Handed,
        mounts: &[Mount],
    ) -> Result<Plan, Refusal> {
        let path = match handed {
            Handed::Asset(id) => {
                let named = self.assets.get(id).ok().flatten().and_then(|asset| {
                    let mut own = asset.references.into_iter().filter(|r| match r.owner.kind {
                        AssetOwnerKind::App => r.owner.id == from,
                        AssetOwnerKind::Session => self
                            .store
                            .summary(&r.owner.id)
                            .ok()
                            .flatten()
                            .is_some_and(|s| s.app == from),
                    });
                    own.next().map(|r| r.name)
                });
                let Some(name) = named else {
                    return Err(refused(
                        ErrorCode::NotFound,
                        format!("{} holds no asset {id}", self.name_of(from)),
                    ));
                };
                return self.share_plan(id, name, to, surface);
            }
            Handed::File(path) => resolve(path),
        };
        let mount = mounts
            .iter()
            .find(|m| is_within(&path, Path::new(&m.path)))
            .ok_or_else(|| {
                refused(
                    ErrorCode::Refused,
                    format!(
                        "this file is outside the folders and files the person gave {0} and the data folder of {0}",
                        self.name_of(from)
                    ),
                )
            })?;
        let info =
            std::fs::metadata(&path).map_err(|e| refused(ErrorCode::Invalid, e.to_string()))?;
        if !info.is_file() {
            return Err(refused(ErrorCode::Invalid, "This is a folder, not a file."));
        }
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        let surface = self.opener(to, surface, &kind_of(&name, ""))?;
        if mount.handle == DATA_MOUNT {
            let bytes =
                std::fs::read(&path).map_err(|e| refused(ErrorCode::Invalid, e.to_string()))?;
            return Ok(Plan {
                opened: FileOpened {
                    app: to.to_string(),
                    surface,
                    file: OpenedFile {
                        name: name.clone(),
                        resource_uri: format!("{ASSET_SCHEME}{}", id_of(&bytes)),
                    },
                },
                made: Made::Publish { bytes, name },
            });
        }
        self.opens.refuse_denied(to, &path)?;
        if let Some(refusal) = self.grants.file_refusal(&path.to_string_lossy()) {
            return Err(refused(ErrorCode::Refused, refusal));
        }
        Ok(Plan {
            opened: FileOpened {
                app: to.to_string(),
                surface,
                file: self.opens.handed(to, &path, from)?,
            },
            made: Made::Grant {
                caller: from.to_string(),
                path,
            },
        })
    }

    /// Makes a planned hand-off: the asset's reference, or the grant to
    /// read the file with its record. A target that already reads the file
    /// through a grant the person gave gets none.
    pub fn make(&self, plan: Plan) -> Result<FileOpened, Refusal> {
        let to = plan.opened.app.clone();
        match plan.made {
            Made::Share { id, name } => {
                self.assets
                    .share(&id, &app_owner(&to), Some(&name))
                    .map_err(|e| refused(ErrorCode::Refused, e.to_string()))?;
            }
            Made::Publish { bytes, name } => {
                self.assets
                    .publish(&bytes, media_type_of(&name), &app_owner(&to), Some(&name))
                    .map_err(|e| refused(ErrorCode::Refused, e.to_string()))?;
            }
            Made::Grant { caller, path } => {
                let subject = path.to_string_lossy().into_owned();
                let mut records = self.records();
                let handed = records
                    .iter()
                    .any(|r| r.target == to && same_path(&r.path, &path));
                let covered = self.grants.covers(&app(&to), Right::FsRead, &subject, None);
                if covered && !handed {
                    return Ok(plan.opened);
                }
                if !covered {
                    let grant = Grant {
                        label: format!(
                            "{} may read {subject}, which {} handed it",
                            self.name_of(&to),
                            self.name_of(&caller)
                        ),
                        principal: app(&to),
                        right: Right::FsRead,
                        subject,
                        created_at: now_iso(),
                        pin: None,
                        session: None,
                    };
                    self.asks
                        .mint(grant, app(&caller))
                        .map_err(|e| refused(ErrorCode::Unavailable, e.to_string()))?;
                }
                let record = Handoff {
                    target: to.clone(),
                    path,
                    caller,
                };
                if !records.contains(&record) {
                    records.push(record);
                    self.keep(&records)
                        .map_err(|words| refused(ErrorCode::Unavailable, words))?;
                }
            }
        }
        Ok(plan.opened)
    }

    /// The person opens an asset, under the name the window shows it by,
    /// in an app whose view opens its kind.
    pub fn asset(&self, id: &str, name: &str, to: &str) -> Result<FileOpened, Refusal> {
        let plan = self.share_plan(id, Some(name.to_string()), to, None)?;
        self.make(plan)
    }

    /// Why an app may not read a file another app handed it now, or none:
    /// no app that handed it is switched on and still reaches it, by its
    /// path as written and by its real path, or it lies in the deny-read
    /// set. A file no app handed it is none of these checks' business.
    pub fn refusal(&self, target: &str, path: &Path) -> Option<String> {
        let callers: Vec<String> = self
            .records()
            .iter()
            .filter(|r| r.target == target && same_path(&r.path, path))
            .map(|r| r.caller.clone())
            .collect();
        if callers.is_empty() {
            return None;
        }
        if !callers.iter().any(|caller| self.reaches(caller, path)) {
            return Some(format!(
                "{} no longer reaches this file, so {} reads it no more",
                self.name_of(&callers[0]),
                self.name_of(target)
            ));
        }
        self.opens
            .refuse_denied(target, path)
            .err()
            .map(|r| r.message)
    }

    /// Ends every handed grant whose apps no longer reach its file, in the
    /// authority log with the reason, and forgets the record of a handed
    /// grant the person took back.
    pub fn sweep(&self) {
        let grants = self.grants.list();
        let held = |r: &Handoff| {
            grants.iter().find(|g| {
                g.principal == app(&r.target)
                    && g.right == Right::FsRead
                    && g.session.is_none()
                    && same_path(Path::new(&g.subject), &r.path)
            })
        };
        let mut records = self.records();
        let before = records.clone();
        records.retain(|r| held(r).is_some());
        let (kept, gone): (Vec<Handoff>, Vec<Handoff>) = records
            .drain(..)
            .partition(|r| self.reaches(&r.caller, &r.path));
        *records = kept;
        if *records != before
            && let Err(words) = self.keep(&records)
        {
            self.log.write("hands", LogLevel::Error, &words);
        }
        let mut ended = false;
        for record in &gone {
            if records
                .iter()
                .any(|r| r.target == record.target && same_path(&r.path, &record.path))
            {
                continue;
            }
            let Some(grant) = held(record) else {
                continue;
            };
            let key = GrantKey {
                principal: &grant.principal,
                right: grant.right,
                subject: &grant.subject,
                session: None,
            };
            let Ok(Some(grant)) = self.grants.revoke(&key) else {
                continue;
            };
            let on = self
                .catalogue
                .record(&record.caller)
                .is_some_and(|r| r.state == AppState::Enabled);
            let reason = if on {
                format!(
                    "{} no longer reaches {}, which it handed {}",
                    self.name_of(&record.caller),
                    record.path.display(),
                    self.name_of(&record.target)
                )
            } else {
                format!(
                    "{} is switched off or removed, and it handed {} to {}",
                    self.name_of(&record.caller),
                    record.path.display(),
                    self.name_of(&record.target)
                )
            };
            let _ = self.authority.append(
                PrincipalRef::Core,
                AuthorityAct::GrantEnded { grant, reason },
            );
            ended = true;
        }
        if ended {
            (self.emit)(PlatformEvent::GrantChanged);
        }
    }
}
