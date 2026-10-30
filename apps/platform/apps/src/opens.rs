//! What a window opens in an app's surface. `POST /opens` takes a file by
//! its absolute path on this machine and finds the view surface of an app
//! that may run whose `opens` names the file's extension; the file reaches
//! that view as an opened file, whose address only the host resolves,
//! through `Opens::file_of`. `POST /opens/link` checks a link
//! `hearthscale://open?app=<id>&surface=<id>&path=<address>` and answers
//! the surface it opens. `POST /opens/picked` gives an app the files the
//! person picked for it in the system's dialog. `POST /opens/system`
//! checks a file or a folder a window opens in the system's own program.
//! A path in the deny-read set opens in no app below Bypass all
//! permissions, and never in the system's program, which has no level.
//! A file another app handed an app opens there too, while the grant to
//! read it lasts, and its view never writes it. The addresses are kept in
//! `<data>/opens.json`, so a tab keeps its file through a restart.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};

use authority::grants::GrantStore;
use authority::levels::LevelStore;
use authority::principals::Refusal;
use contract::app::{Manifest, Placement, SurfaceDeclaration};
use contract::authority::{PermissionLevel, Right};
use contract::catalogue::{FileOpen, FileOpened, LinkOpen, NoOpener, OpenedFile};
use contract::principal::PrincipalRef;
use contract::surface::ErrorCode;
use indexmap::IndexMap;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use toolkit::files::atomic_write;
use toolkit::paths::{denied_words, is_within, reaches_any, resolve, same_path};
use uuid::Uuid;

use crate::catalogue::Catalogue;

/// The scheme of an opened file's address.
pub const FILE_SCHEME: &str = "hearthscale-file://";

/// The scheme of an asset's address in a view's `resources/read`.
pub const ASSET_SCHEME: &str = "hearthscale-asset://";

const NOT_A_FILE: &str = "This is a folder, not a file.";

/// A file opened in an app: by the person, or handed by the app `by`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Opened {
    pub path: PathBuf,
    pub app: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub by: Option<String>,
}

pub struct Opens {
    catalogue: Arc<Catalogue>,
    levels: Arc<LevelStore>,
    grants: Arc<GrantStore>,
    deny_read: Vec<PathBuf>,
    /// The platform's data root, whose `app-data` holds each app's data
    /// folder.
    data_root: PathBuf,
    file: PathBuf,
    /// The files opened in apps, by the id in their address; one app
    /// opening one path keeps one address.
    files: Mutex<IndexMap<String, Opened>>,
}

fn invalid(message: impl Into<String>) -> Refusal {
    Refusal::new(ErrorCode::Invalid, message)
}

/// The surface a link or a window may open: one its manifest places in
/// the rail or in a tab.
pub(crate) fn tabbed(manifest: &Manifest, id: &str) -> bool {
    manifest.surfaces.iter().flatten().any(|s| {
        let (surface, placements) = match s {
            SurfaceDeclaration::View(view) => (&view.id, &view.placements),
            SurfaceDeclaration::Web(web) => (&web.id, &web.placements),
        };
        surface == id
            && placements
                .iter()
                .any(|p| matches!(p, Placement::Rail | Placement::Tab))
    })
}

/// A failed read of a file, in a window's words.
fn read_words(e: &std::io::Error) -> String {
    match e.kind() {
        std::io::ErrorKind::NotFound => "This file does not exist.".into(),
        std::io::ErrorKind::PermissionDenied => {
            "You do not have permission to open this file.".into()
        }
        _ => e.to_string(),
    }
}

fn is_absolute(path: &str) -> bool {
    Path::new(path).is_absolute()
}

/// The extension of a path as `extname` gives it, lowercase.
fn extension_of(path: &Path) -> String {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    match name.rfind('.') {
        Some(0) | None => String::new(),
        Some(at) => name[at..].to_lowercase(),
    }
}

impl Opens {
    /// Reads the kept addresses; those of an app that is no longer
    /// installed are dropped. A file that does not parse fails the start.
    pub fn new(
        catalogue: Arc<Catalogue>,
        levels: Arc<LevelStore>,
        grants: Arc<GrantStore>,
        deny_read: Vec<PathBuf>,
        data_root: PathBuf,
        file: PathBuf,
    ) -> Result<Opens, String> {
        let mut files: IndexMap<String, Opened> = match fs::read_to_string(&file) {
            Err(_) => IndexMap::new(),
            Ok(text) => serde_json::from_str(&text)
                .map_err(|e| format!("{} does not parse ({e})", file.display()))?,
        };
        files.retain(|_, opened| catalogue.record(&opened.app).is_some());
        Ok(Opens {
            catalogue,
            levels,
            grants,
            deny_read,
            data_root,
            file,
            files: Mutex::new(files),
        })
    }

    fn files(&self) -> MutexGuard<'_, IndexMap<String, Opened>> {
        self.files.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// The file an opened file's address names, and the app it was opened
    /// in; none for an address this daemon did not give, and none for a
    /// handed file once the app holds no grant to read it.
    pub fn file_of(&self, uri: &str) -> Option<Opened> {
        let id = uri.strip_prefix(FILE_SCHEME)?;
        let opened = self.files().get(id).cloned()?;
        let held = opened.by.is_none()
            || self.grants.covers(
                &PrincipalRef::App {
                    id: opened.app.clone(),
                },
                Right::FsRead,
                &opened.path.to_string_lossy(),
                None,
            );
        held.then_some(opened)
    }

    /// The address of a file another app handed an app, which the app's
    /// view opens on.
    pub fn handed(&self, app: &str, path: &Path, by: &str) -> Result<OpenedFile, Refusal> {
        Ok(OpenedFile {
            name: path
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default(),
            resource_uri: self.address_of(app, path, Some(by))?,
        })
    }

    /// Whether a path lies in an app's own data folder, as written and by
    /// its real path.
    fn own_data(&self, app: &str, path: &Path) -> bool {
        is_within(path, &self.data_root.join("app-data").join(app))
    }

    /// Refuses a path of the deny-read set, as written or by its real path,
    /// in words true for it.
    fn refuse_listed(&self, path: &Path) -> Result<(), Refusal> {
        if reaches_any(path, &self.deny_read) {
            return Err(Refusal::new(
                ErrorCode::Refused,
                denied_words(path, &self.data_root),
            ));
        }
        Ok(())
    }

    /// Refuses a path in the deny-read set an app reads under: none at
    /// Bypass all permissions, and none in the app's own data folder.
    pub(crate) fn refuse_denied(&self, app: &str, path: &Path) -> Result<(), Refusal> {
        if self.levels.level_for(app) == PermissionLevel::Bypass || self.own_data(app, path) {
            return Ok(());
        }
        self.refuse_listed(path)
    }

    /// A path that names a file, or the refusal in words.
    fn file_at(path: &Path) -> Result<(), Refusal> {
        let info = std::fs::metadata(path).map_err(|e| invalid(read_words(&e)))?;
        if info.is_dir() {
            return Err(invalid(NOT_A_FILE));
        }
        Ok(())
    }

    /// Opens a file in the surface that opens its extension, in the named
    /// app when several apps open it.
    pub fn open(&self, body: &Value) -> Result<FileOpen, Refusal> {
        let path = match body.get("path") {
            Some(Value::String(path)) if body.is_object() && is_absolute(path) => path.clone(),
            _ => {
                return Err(invalid("the body is { path, app? } with an absolute path"));
            }
        };
        let named = match body.get("app") {
            None => None,
            Some(Value::String(app)) => Some(app.clone()),
            Some(_) => return Err(invalid("app is an app id")),
        };
        let path = resolve(Path::new(&path));
        let extension = extension_of(&path);
        let openers: Vec<(String, String, String)> = self
            .catalogue
            .records()
            .into_iter()
            .filter(|r| self.catalogue.runnable(&r.id).is_none())
            .filter_map(|record| {
                let surface = record
                    .manifest
                    .surfaces
                    .iter()
                    .flatten()
                    .find_map(|s| match s {
                        SurfaceDeclaration::View(view)
                            if view.opens.iter().flatten().any(|o| o.0 == extension) =>
                        {
                            Some(view.id.clone())
                        }
                        _ => None,
                    })?;
                Some((record.id, record.manifest.name, surface))
            })
            .collect();
        if named.is_none() && openers.len() > 1 {
            let names: Vec<String> = openers
                .iter()
                .map(|(app, name, _)| format!("{name} ({app})"))
                .collect();
            return Err(invalid(format!(
                "several apps open {extension} files: {}; name one in app",
                names.join(", ")
            )));
        }
        let opener = match &named {
            None => openers.first().cloned(),
            Some(app) => openers.iter().find(|(id, _, _)| id == app).cloned(),
        };
        if let (Some(app), None) = (&named, &opener) {
            let what = if extension.is_empty() {
                "such"
            } else {
                extension.as_str()
            };
            return Err(invalid(format!("{app} is no app that opens {what} files")));
        }
        if let Some((app, _, _)) = &opener {
            self.refuse_denied(app, &path)?;
        }
        Opens::file_at(&path)?;
        let Some((app, _, surface)) = opener else {
            return Ok(FileOpen::None(NoOpener { app: () }));
        };
        let file = OpenedFile {
            name: path
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default(),
            resource_uri: self.address_of(&app, &path, None)?,
        };
        Ok(FileOpen::Opened(FileOpened { app, surface, file }))
    }

    /// A file or a folder a window opens in the system's own program: one
    /// that exists, outside the deny-read set as written and by its real
    /// path, or inside the own data folder of the app whose view opens it.
    pub fn system(&self, body: &Value) -> Result<(), Refusal> {
        let words = "the body is { path, app? } with an absolute path";
        let path = match body.get("path") {
            Some(Value::String(path)) if body.is_object() && is_absolute(path) => path.clone(),
            _ => return Err(invalid(words)),
        };
        let app = match body.get("app") {
            None => None,
            Some(Value::String(app)) => Some(app.as_str()),
            Some(_) => return Err(invalid(words)),
        };
        let path = resolve(Path::new(&path));
        std::fs::metadata(&path).map_err(|e| invalid(read_words(&e)))?;
        if app.is_some_and(|app| self.own_data(app, &path)) {
            return Ok(());
        }
        self.refuse_listed(&path)
    }

    /// Files the person picked for an app, each as a file opened in that
    /// app; a path in the deny-read set is refused below Bypass all
    /// permissions.
    pub fn picked(&self, body: &Value) -> Result<Vec<OpenedFile>, Refusal> {
        let words = "the body is { app, paths } with absolute paths";
        let (Some(Value::String(app)), Some(Value::Array(paths))) =
            (body.get("app"), body.get("paths"))
        else {
            return Err(invalid(words));
        };
        let paths: Vec<String> = paths
            .iter()
            .map(|p| p.as_str().filter(|p| is_absolute(p)).map(String::from))
            .collect::<Option<_>>()
            .ok_or_else(|| invalid(words))?;
        if let Some(refused) = self.catalogue.runnable(app) {
            return Err(Refusal::new(ErrorCode::Refused, refused));
        }
        let mut files = Vec::new();
        for raw in paths {
            let path = resolve(Path::new(&raw));
            self.refuse_denied(app, &path)?;
            Opens::file_at(&path)?;
            files.push(OpenedFile {
                name: path
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default(),
                resource_uri: self.address_of(app, &path, None)?,
            });
        }
        Ok(files)
    }

    /// The surface a `hearthscale://open` link opens, checked against the
    /// apps that may run.
    pub fn link(&self, body: &Value) -> Result<LinkOpen, Refusal> {
        let text = body.get("url").and_then(Value::as_str).unwrap_or("");
        let url = url::Url::parse(text)
            .map_err(|_| invalid("the body is { url } with a hearthscale://open link"))?;
        let query = |name: &str| {
            url.query_pairs()
                .find(|(k, _)| k == name)
                .map(|(_, v)| v.into_owned())
        };
        let app = query("app").filter(|a| !a.is_empty());
        let surface = query("surface").filter(|s| !s.is_empty());
        let path = query("path");
        let (true, Some(app), Some(surface)) = (
            url.scheme() == "hearthscale" && url.host_str() == Some("open"),
            app,
            surface,
        ) else {
            return Err(invalid(
                "the link is hearthscale://open?app=<id>&surface=<id>&path=",
            ));
        };
        if path.as_ref().is_some_and(|p| !p.starts_with('/')) {
            return Err(invalid("the path of a link starts with /"));
        }
        let manifest = self.catalogue.manifest(&app).ok_or_else(|| {
            Refusal::new(
                ErrorCode::NotFound,
                format!("no app \"{app}\" is installed"),
            )
        })?;
        if !tabbed(&manifest, &surface) {
            return Err(Refusal::new(
                ErrorCode::NotFound,
                format!("{} places no surface \"{surface}\" in a tab", manifest.name),
            ));
        }
        if let Some(refused) = self.catalogue.runnable(&app) {
            return Err(Refusal::new(ErrorCode::Refused, refused));
        }
        Ok(LinkOpen { app, surface, path })
    }

    /// The address of a path opened in an app, by the person or handed by
    /// another app: the one it has, or a new one, kept before it is given.
    fn address_of(&self, app: &str, path: &Path, by: Option<&str>) -> Result<String, Refusal> {
        let mut files = self.files();
        if let Some((id, _)) = files
            .iter()
            .find(|(_, f)| f.app == app && f.by.as_deref() == by && same_path(&f.path, path))
        {
            return Ok(format!("{FILE_SCHEME}{id}"));
        }
        let id = Uuid::new_v4().to_string();
        files.insert(
            id.clone(),
            Opened {
                path: path.to_path_buf(),
                app: app.to_string(),
                by: by.map(String::from),
            },
        );
        let kept = serde_json::to_string_pretty(&*files)
            .map_err(|e| e.to_string())
            .and_then(|text| {
                atomic_write(&self.file, format!("{text}\n").as_bytes()).map_err(|e| e.to_string())
            });
        if let Err(words) = kept {
            files.shift_remove(&id);
            return Err(Refusal::new(
                ErrorCode::Unavailable,
                format!("the file was not opened: {words}"),
            ));
        }
        Ok(format!("{FILE_SCHEME}{id}"))
    }
}
