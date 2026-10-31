//! The workspace each window reports. `PUT /workspace` takes a window's
//! whole report, which names installed apps by the surfaces their
//! manifests place in the rail or in a tab, and a conversation only on a
//! tab of its own app; the last report of each attachment is kept until
//! the attachment ends and framed as `workspace.changed`. From the reports
//! come the words an agent reads about the window that shows its
//! conversation with the apps whose screens it shows, and the window an
//! agent's `workspace_open` reaches.

use std::sync::{Arc, Mutex, MutexGuard};

use apps::catalogue::Catalogue;
use authority::principals::{Caller, Refusal};
use authority::tokens::Attachments;
use axum::Extension;
use axum::Json;
use axum::body::Bytes;
use axum::extract::State;
use axum::response::{IntoResponse, Response};
use contract::app::{AppState, Manifest, Placement, SurfaceDeclaration};
use contract::catalogue::{ManifestKind, OpenedFile};
use contract::events::{
    PlatformEvent, WorkspaceOpen, WorkspaceReport, WorkspaceTab, WorkspaceTile,
};
use contract::surface::ErrorCode;
use ports::workspace::Shown;
use serde_json::{Map, Value, json};
use store::sessions::SessionStore;
use toolkit::js;

use crate::{Emit, Shared};

/// A window holds one to four tiles.
const MAX_TILES: usize = 4;

/// The most of a tab's title an agent reads, as many characters as a view
/// may give its tab.
const TITLE_CHARS: usize = 200;

/// A surface a tile may show: one its manifest places in the rail or in a
/// tab.
fn tabbed(surface: &SurfaceDeclaration) -> bool {
    surface
        .placements()
        .iter()
        .any(|p| matches!(p, Placement::Rail | Placement::Tab))
}

fn title_of(surface: &SurfaceDeclaration) -> &str {
    match surface {
        SurfaceDeclaration::View(s) => &s.title,
        SurfaceDeclaration::Web(s) => &s.title,
    }
}

/// The surface of a manifest a tile may show, by its id.
fn tab_surface<'a>(manifest: &'a Manifest, id: &str) -> Option<&'a SurfaceDeclaration> {
    manifest
        .surfaces
        .iter()
        .flatten()
        .find(|s| s.id() == id && tabbed(s))
}

/// A value that is an index into a list of `length`, as JavaScript's
/// `Number.isInteger` reads a number.
fn index_in(value: Option<&Value>, length: usize) -> Option<u32> {
    let n = value?.as_f64()?;
    (n.fract() == 0.0 && n >= 0.0 && n < length as f64).then_some(n as u32)
}

fn invalid(message: impl Into<String>) -> Refusal {
    Refusal::new(ErrorCode::Invalid, message)
}

pub struct Workspaces {
    /// The last report of each attachment, the newest last.
    reports: Mutex<Vec<(String, WorkspaceReport)>>,
    catalogue: Arc<Catalogue>,
    store: Arc<SessionStore>,
    attachments: Arc<Attachments>,
    emit: Emit,
}

impl Workspaces {
    pub fn new(
        catalogue: Arc<Catalogue>,
        store: Arc<SessionStore>,
        attachments: Arc<Attachments>,
        emit: Emit,
    ) -> Workspaces {
        Workspaces {
            reports: Mutex::new(Vec::new()),
            catalogue,
            store,
            attachments,
            emit,
        }
    }

    fn reports(&self) -> MutexGuard<'_, Vec<(String, WorkspaceReport)>> {
        self.reports.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Keeps a window's report and frames it, or refuses it with its first
    /// fault.
    pub fn report(&self, attachment: &str, body: Option<&Value>) -> Result<(), Refusal> {
        let report = self.checked(body)?;
        {
            let mut reports = self.reports();
            reports.retain(|(id, _)| id != attachment);
            reports.push((attachment.to_string(), report.clone()));
        }
        (self.emit)(PlatformEvent::WorkspaceChanged {
            attachment: attachment.to_string(),
            workspace: report,
        });
        Ok(())
    }

    pub fn ended(&self, attachment: &str) {
        self.reports().retain(|(id, _)| id != attachment);
    }

    /// The window whose newest report shows a conversation, among the
    /// attachments `live` admits.
    fn window_of(
        &self,
        session: &str,
        live: impl Fn(&str) -> bool,
    ) -> Option<(String, WorkspaceReport)> {
        self.reports()
            .iter()
            .rev()
            .filter(|(attachment, _)| live(attachment))
            .find(|(_, report)| {
                report.tiles.iter().any(|tile| {
                    tile.tabs
                        .iter()
                        .any(|tab| tab.session.as_deref() == Some(session))
                })
            })
            .cloned()
    }

    /// One tab as an agent reads it: the app's name, the title the tab
    /// shows on one line, and the ids `workspace_open` takes. An app
    /// removed since the report is named by its id.
    fn tab_words(&self, tab: &WorkspaceTab) -> String {
        let manifest = self.catalogue.manifest(&tab.app);
        let name = manifest
            .as_ref()
            .map(|m| m.name.as_str())
            .unwrap_or(&tab.app);
        let title: String = tab
            .title
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
            .chars()
            .take(TITLE_CHARS)
            .collect();
        format!(
            "{name}, \"{title}\" (app {}, surface {})",
            tab.app, tab.surface
        )
    }

    /// The surfaces an agent can open, in words.
    fn openable(&self) -> String {
        let choices: Vec<String> = self
            .catalogue
            .records()
            .into_iter()
            .filter(|record| self.catalogue.runnable(&record.id).is_none())
            .flat_map(|record| {
                let name = record.manifest.name.clone();
                let id = record.id.clone();
                record
                    .manifest
                    .surfaces
                    .into_iter()
                    .flatten()
                    .filter(tabbed)
                    .map(move |s| {
                        format!(
                            "app {id}, surface {} ({name}, \"{}\")",
                            s.id(),
                            title_of(&s)
                        )
                    })
            })
            .collect();
        if choices.is_empty() {
            "No enabled app has a surface to open.".into()
        } else {
            format!("The surfaces you can open are: {}.", choices.join("; "))
        }
    }

    /// The report a body makes, or the refusal of its first fault.
    fn checked(&self, body: Option<&Value>) -> Result<WorkspaceReport, Refusal> {
        let Some((object, tiles)) = body
            .and_then(Value::as_object)
            .and_then(|o| Some((o, o.get("tiles")?.as_array()?)))
        else {
            return Err(invalid("the report is { tiles, focus }"));
        };
        if tiles.is_empty() || tiles.len() > MAX_TILES {
            return Err(invalid(format!("a window holds 1 to {MAX_TILES} tiles")));
        }
        let tiles = tiles
            .iter()
            .enumerate()
            .map(|(index, tile)| self.tile_of(tile, index + 1))
            .collect::<Result<Vec<_>, _>>()?;
        let Some(focus) = index_in(object.get("focus"), tiles.len()) else {
            return Err(invalid("\"focus\" is the index of one of the tiles"));
        };
        Ok(WorkspaceReport { tiles, focus })
    }

    fn tile_of(&self, value: &Value, number: usize) -> Result<WorkspaceTile, Refusal> {
        let Some((object, tabs)) = value
            .as_object()
            .and_then(|o| Some((o, o.get("tabs")?.as_array()?)))
        else {
            return Err(invalid(format!("tile {number} is {{ tabs, active }}")));
        };
        let tabs = tabs
            .iter()
            .map(|tab| self.tab_of(tab, number))
            .collect::<Result<Vec<_>, _>>()?;
        let active = match object.get("active") {
            Some(Value::Null) => None,
            value => Some(index_in(value, tabs.len()).ok_or_else(|| {
                invalid(format!(
                    "tile {number}: \"active\" is the index of one of its tabs, or null"
                ))
            })?),
        };
        Ok(WorkspaceTile { tabs, active })
    }

    fn tab_of(&self, value: &Value, number: usize) -> Result<WorkspaceTab, Refusal> {
        let named = |o: &Map<String, Value>, key: &str| o.get(key)?.as_str().map(str::to_string);
        let Some((object, app, surface, title)) = value.as_object().and_then(|o| {
            Some((
                o,
                named(o, "app")?,
                named(o, "surface")?,
                named(o, "title")?,
            ))
        }) else {
            return Err(invalid(format!(
                "tile {number}: a tab is {{ app, surface, title, session? }}"
            )));
        };
        let Some(manifest) = self.catalogue.manifest(&app) else {
            return Err(invalid(format!(
                "tile {number}: no app \"{app}\" is installed"
            )));
        };
        if tab_surface(&manifest, &surface).is_none() {
            return Err(invalid(format!(
                "tile {number}: {} places no surface \"{surface}\" in the rail or a tab",
                manifest.name
            )));
        }
        let Some(session) = object.get("session") else {
            return Ok(WorkspaceTab {
                app,
                surface,
                title,
                session: None,
            });
        };
        let owned = session.as_str().filter(|id| {
            self.store
                .summary(id)
                .ok()
                .flatten()
                .is_some_and(|record| record.app == app)
        });
        let Some(session) = owned else {
            return Err(invalid(format!(
                "tile {number}: \"{}\" is no conversation of {}",
                js::string_of(session),
                manifest.name
            )));
        };
        Ok(WorkspaceTab {
            app,
            surface,
            title,
            session: Some(session.to_string()),
        })
    }
}

impl ports::workspace::Workspace for Workspaces {
    fn shown(&self, session: &str) -> Option<Shown> {
        let (_, report) = self.window_of(session, |_| true)?;
        let tiles = &report.tiles;
        let mut lines = vec![format!(
            "The window that shows this conversation has {}. Tile {} has the focus.",
            if tiles.len() == 1 {
                "one tile".to_string()
            } else {
                format!("{} tiles, left to right, then top to bottom", tiles.len())
            },
            report.focus + 1
        )];
        for (index, tile) in tiles.iter().enumerate() {
            let page = if tile.active.is_none() {
                " (a Hearthscale page in front)"
            } else {
                ""
            };
            let empty = if tile.tabs.is_empty() { " no app" } else { "" };
            lines.push(format!("Tile {}{page}:{empty}", index + 1));
            for (at, tab) in tile.tabs.iter().enumerate() {
                let mut marks = Vec::new();
                if tile.active == Some(at as u32) {
                    marks.push("in front");
                }
                if tab.session.as_deref() == Some(session) {
                    marks.push("this conversation");
                }
                let marked = if marks.is_empty() {
                    String::new()
                } else {
                    format!(": {}", marks.join(", "))
                };
                lines.push(format!("- {}{marked}", self.tab_words(tab)));
            }
        }
        let mut apps: Vec<String> = Vec::new();
        for tab in tiles.iter().flat_map(|tile| &tile.tabs) {
            if !apps.contains(&tab.app) {
                apps.push(tab.app.clone());
            }
        }
        for record in self.catalogue.records() {
            if record.state == AppState::Enabled
                && apps::manifest_kind(&record.manifest) == ManifestKind::Headless
                && !apps.contains(&record.id)
            {
                apps.push(record.id);
            }
        }
        Some(Shown {
            words: lines.join("\n"),
            apps,
        })
    }

    fn open(
        &self,
        from: &str,
        app: &str,
        surface: &str,
        path: Option<&str>,
        file: Option<OpenedFile>,
    ) -> Result<String, String> {
        let Some((attachment, _)) = self.window_of(from, |id| self.attachments.has_stream(id))
        else {
            return Err("No window shows this conversation, so nothing can open beside it.".into());
        };
        let manifest = self.catalogue.manifest(app);
        let Some((manifest, declared)) = manifest
            .as_ref()
            .and_then(|m| Some((m, tab_surface(m, surface)?)))
        else {
            return Err(format!(
                "{app} has no surface \"{surface}\" to open. {}",
                self.openable()
            ));
        };
        if let Some(refused) = self.catalogue.runnable(app) {
            return Err(format!("{refused}. {}", self.openable()));
        }
        if (path.is_some() || file.is_some()) && matches!(declared, SurfaceDeclaration::Web(_)) {
            return Err(format!(
                "\"{}\" is a web page, which opens on no address and no file",
                title_of(declared)
            ));
        }
        (self.emit)(PlatformEvent::WorkspaceOpen {
            to: attachment,
            open: WorkspaceOpen {
                app: app.to_string(),
                surface: surface.to_string(),
                from: from.to_string(),
                path: path.map(String::from),
                file,
            },
        });
        Ok(format!(
            "The window opens {}, \"{}\" beside this conversation.",
            manifest.name,
            title_of(declared)
        ))
    }
}

/// `PUT /workspace`: the calling window's whole report.
pub(crate) async fn report(
    State(views): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body: Option<Value> = serde_json::from_slice(&body).ok();
    match views
        .workspaces
        .report(&caller.attachment.id, body.as_ref())
    {
        Ok(()) => Json(json!({ "reported": true })).into_response(),
        Err(refused) => refused.into_response(),
    }
}
