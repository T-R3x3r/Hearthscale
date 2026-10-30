//! What a hosted view reads, writes and watches: an asset its conversation
//! references, or its app holds; a file a person opened in its app, a
//! resource the host owns at the address the file's opening gave; and any
//! other resource its source's MCP servers serve.
//!
//! Only a view of the app a file was opened in reaches it. A read answers
//! the bytes as text, or as a base64 blob for a file with a NUL byte or
//! when the view asks for one, with an ETag of the bytes. A write replaces
//! the bytes while the file on disk still has the ETag the view names; a
//! file another app handed the view's app is read and never written. A
//! view that subscribes hears of every other change of the bytes as
//! `view.resource.updated`, until it unsubscribes or its window releases
//! it or ends. A call the view makes to its app's MCP server carries the
//! file's path, which the view itself never sees.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, Weak};
use std::time::Duration;

use apps::hands::Hands;
use apps::opens::{ASSET_SCHEME, FILE_SCHEME, Opened, Opens};
use authority::Error;
use authority::http::{body_of, fault, ranged_body, refused};
use authority::principals::{Caller, Refusal};
use authority::tokens::{Attachments, ViewInstance};
use axum::Extension;
use axum::Json;
use axum::body::Bytes;
use axum::extract::{Path as RoutePath, State};
use axum::http::{HeaderMap, HeaderValue, header};
use axum::response::{IntoResponse, Response};
use base64::Engine;
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use contract::asset::Asset;
use contract::events::PlatformEvent;
use contract::surface::ErrorCode;
use contract::views::ResourceWriteResult;
use indexmap::IndexMap;
use notify::{EventKind, RecursiveMode, Watcher};
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};
use tokio::runtime::Handle;
use tokio::task::JoinHandle;
use toolkit::files::Kind;

use crate::contexts::BASE64;
use crate::messages::owner_of;
use crate::{Emit, Shared, Views};

/// The most bytes one write may carry.
const WRITE_BYTES: usize = 64 * 1024 * 1024;

/// How long the bytes on disk must stay still before a change is told.
const SETTLE: Duration = Duration::from_millis(150);

/// One opened file the views of its app subscribed to.
struct Watched {
    _watcher: notify::RecommendedWatcher,
    /// The ETag of the bytes last written or told.
    known: Option<String>,
    views: IndexMap<String, ViewInstance>,
    timer: Option<JoinHandle<()>>,
}

/// The files a person opened in an app, as the app's views reach them.
pub struct OpenedFiles {
    opens: Arc<Opens>,
    hands: Arc<Hands>,
    attachments: Arc<Attachments>,
    emit: Emit,
    watched: Mutex<HashMap<String, Watched>>,
    me: Weak<OpenedFiles>,
}

fn etag_of(bytes: &[u8]) -> String {
    let encoded = URL_SAFE_NO_PAD.encode(Sha256::digest(bytes));
    encoded[..22].to_string()
}

/// Replaces a file's bytes atomically while keeping the mode it had: a
/// sibling temporary file takes the old file's permissions before it is
/// renamed over the file.
fn write_keeping_mode(file: &Path, bytes: &[u8], held: &std::fs::Metadata) -> std::io::Result<()> {
    let name = file
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let temp = file.with_file_name(format!(".{name}.{}.tmp", toolkit::ids::random_hex(4)));
    std::fs::write(&temp, bytes)?;
    std::fs::set_permissions(&temp, held.permissions()).inspect_err(|_| {
        let _ = std::fs::remove_file(&temp);
    })?;
    std::fs::rename(&temp, file).inspect_err(|_| {
        let _ = std::fs::remove_file(&temp);
    })
}

impl OpenedFiles {
    pub fn new(
        opens: Arc<Opens>,
        hands: Arc<Hands>,
        attachments: Arc<Attachments>,
        emit: Emit,
    ) -> Arc<OpenedFiles> {
        Arc::new_cyclic(|me| OpenedFiles {
            opens,
            hands,
            attachments,
            emit,
            watched: Mutex::new(HashMap::new()),
            me: me.clone(),
        })
    }

    fn lock(&self) -> MutexGuard<'_, HashMap<String, Watched>> {
        self.watched.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// The file behind an opened file's address, for a view of `app`; a
    /// file another app handed it only while that app still reaches it.
    fn opened_of(&self, app: &str, uri: &str) -> Result<Opened, Refusal> {
        let file = match self.opens.file_of(uri) {
            Some(file) if file.app == app => file,
            _ => {
                return Err(Refusal::new(
                    ErrorCode::NotFound,
                    format!("{app} has no opened file {uri}"),
                ));
            }
        };
        if file.by.is_some()
            && let Some(words) = self.hands.refusal(app, &file.path)
        {
            return Err(Refusal::new(ErrorCode::Refused, words));
        }
        Ok(file)
    }

    /// The path behind an opened file's address, for a view of `app`.
    fn path_of(&self, app: &str, uri: &str) -> Result<PathBuf, Refusal> {
        self.opened_of(app, uri).map(|file| file.path)
    }

    /// The path of the opened file a view's tool input names in
    /// `file.resourceUri`, as JSON, when it was opened in `app`.
    pub fn path_in(&self, app: &str, arguments: &str) -> Option<String> {
        let input: Value = serde_json::from_str(arguments).ok()?;
        let uri = input.get("file")?.get("resourceUri")?.as_str()?;
        let opened = self.opened_of(app, uri).ok()?;
        Some(opened.path.to_string_lossy().into_owned())
    }

    fn read_bytes(path: &Path) -> Result<Vec<u8>, Refusal> {
        std::fs::read(path).map_err(|e| {
            Refusal::new(
                ErrorCode::Invalid,
                toolkit::files::read_words(&e, Kind::File, "open", path),
            )
        })
    }

    pub fn read(
        &self,
        app: &str,
        uri: &str,
        meta: Option<&Map<String, Value>>,
    ) -> Result<Value, Refusal> {
        let opened = self.opened_of(app, uri)?;
        let path = opened.path;
        let bytes = Self::read_bytes(&path)?;
        let asked = meta
            .and_then(|m| m.get("openai/resource"))
            .and_then(|r| r.get("representation"))
            .and_then(Value::as_str);
        let blob = asked == Some("blob") || (asked != Some("text") && bytes.contains(&0));
        let writable = opened.by.is_none()
            && std::fs::metadata(&path).is_ok_and(|m| !m.permissions().readonly());
        let mut content = Map::new();
        content.insert("uri".into(), json!(uri));
        content.insert(
            "mimeType".into(),
            json!(toolkit::kinds::media_type_of(&path.to_string_lossy())),
        );
        if blob {
            content.insert("blob".into(), json!(STANDARD.encode(&bytes)));
        } else {
            content.insert("text".into(), json!(String::from_utf8_lossy(&bytes)));
        }
        content.insert(
            "_meta".into(),
            json!({ "openai/resource": { "etag": etag_of(&bytes), "writable": writable } }),
        );
        Ok(json!({ "contents": [content] }))
    }

    /// Replaces an opened file's bytes, and tells the other views that
    /// subscribed to it.
    pub fn write(
        &self,
        view: &ViewInstance,
        uri: &str,
        if_match: Option<&str>,
        bytes: Vec<u8>,
    ) -> Result<ResourceWriteResult, Refusal> {
        let opened = self.opened_of(&view.app, uri)?;
        if opened.by.is_some() {
            return Err(Refusal::new(
                ErrorCode::Refused,
                "another app handed this file to be read, so it is not written",
            ));
        }
        let path = opened.path;
        if bytes.len() > WRITE_BYTES {
            return Ok(ResourceWriteResult::TooLarge {
                max_bytes: WRITE_BYTES as u64,
            });
        }
        // A link is written at the file it names, so the link stays; a
        // read-only file is not written, as the read's `writable: false`
        // says.
        let file = toolkit::paths::real(&path);
        let held = std::fs::metadata(&file).map_err(|e| {
            Refusal::new(
                ErrorCode::Invalid,
                toolkit::files::read_words(&e, Kind::File, "open", &file),
            )
        })?;
        if held.permissions().readonly() {
            return Err(Refusal::new(
                ErrorCode::Refused,
                "this file is read only, so it is not written",
            ));
        }
        let current = etag_of(&Self::read_bytes(&file)?);
        if if_match.is_some_and(|tag| tag != current) {
            return Ok(ResourceWriteResult::Conflict { etag: current });
        }
        write_keeping_mode(&file, &bytes, &held).map_err(|e| {
            Refusal::new(
                ErrorCode::Refused,
                toolkit::files::node_words(&e, "open", &file),
            )
        })?;
        let etag = etag_of(&bytes);
        let mut watched = self.lock();
        if let Some(held) = watched.get_mut(uri) {
            held.known = Some(etag.clone());
            self.tell(&mut watched, uri, Some(&view.instance));
        }
        Ok(ResourceWriteResult::Saved { etag })
    }

    /// Tells a view of every change of an opened file's bytes. The folder
    /// is watched, so a file another program replaces stays watched.
    pub fn subscribe(&self, view: &ViewInstance, uri: &str) -> Result<(), Refusal> {
        let path = self.path_of(&view.app, uri)?;
        let mut watched = self.lock();
        if let Some(held) = watched.get_mut(uri) {
            held.views.insert(view.instance.clone(), view.clone());
            return Ok(());
        }
        let name = path.file_name().map(|n| n.to_os_string());
        let known = std::fs::read(&path).ok().map(|b| etag_of(&b));
        let me = self.me.clone();
        let runtime = Handle::current();
        let address = uri.to_string();
        let file = path.clone();
        let handler = move |event: notify::Result<notify::Event>| {
            let Some(files) = me.upgrade() else {
                return;
            };
            match event {
                Err(_) => files.drop_watch(&address),
                // A read changes no bytes; on Linux the watch's own reads
                // are reported too.
                Ok(event) if matches!(event.kind, EventKind::Access(_)) => {}
                Ok(event) => {
                    let ours = event.paths.is_empty()
                        || event
                            .paths
                            .iter()
                            .any(|p| p.file_name().map(|n| n.to_os_string()) == name);
                    if ours {
                        files.settle(&runtime, &address, &file);
                    }
                }
            }
        };
        let mut watcher = notify::recommended_watcher(handler)
            .map_err(|e| Refusal::new(ErrorCode::Refused, e.to_string()))?;
        let folder = path.parent().unwrap_or(Path::new("."));
        watcher
            .watch(folder, RecursiveMode::NonRecursive)
            .map_err(|e| Refusal::new(ErrorCode::Refused, e.to_string()))?;
        let mut views = IndexMap::new();
        views.insert(view.instance.clone(), view.clone());
        watched.insert(
            uri.to_string(),
            Watched {
                _watcher: watcher,
                known,
                views,
                timer: None,
            },
        );
        Ok(())
    }

    pub fn unsubscribe(&self, view: &ViewInstance, uri: &str) {
        let mut watched = self.lock();
        let Some(held) = watched.get_mut(uri) else {
            return;
        };
        held.views.shift_remove(&view.instance);
        if held.views.is_empty() {
            Self::forget(&mut watched, uri);
        }
    }

    /// A window released a view: it watches nothing more.
    pub fn released(&self, instance: &str) {
        let mut watched = self.lock();
        let emptied: Vec<String> = watched
            .iter_mut()
            .filter_map(|(uri, held)| {
                held.views.shift_remove(instance);
                held.views.is_empty().then(|| uri.clone())
            })
            .collect();
        for uri in emptied {
            Self::forget(&mut watched, &uri);
        }
    }

    /// A change on disk restarts the wait for the bytes to stay still.
    fn settle(&self, runtime: &Handle, uri: &str, path: &Path) {
        let mut watched = self.lock();
        let Some(held) = watched.get_mut(uri) else {
            return;
        };
        if let Some(timer) = held.timer.take() {
            timer.abort();
        }
        let me = self.me.clone();
        let uri = uri.to_string();
        let path = path.to_path_buf();
        held.timer = Some(runtime.spawn(async move {
            tokio::time::sleep(SETTLE).await;
            if let Some(files) = me.upgrade() {
                files.changed(&uri, &path);
            }
        }));
    }

    /// The bytes on disk moved: each subscribed view hears of it once per
    /// new ETag.
    fn changed(&self, uri: &str, path: &Path) {
        let etag = std::fs::read(path).ok().map(|b| etag_of(&b));
        let mut watched = self.lock();
        let Some(held) = watched.get_mut(uri) else {
            return;
        };
        held.timer = None;
        if etag.is_none() || etag == held.known {
            return;
        }
        held.known = etag;
        self.tell(&mut watched, uri, None);
    }

    /// Sends the update notice to every subscribed view its window still
    /// hosts, but `except`; the file stops being watched once none is
    /// left.
    fn tell(&self, watched: &mut HashMap<String, Watched>, uri: &str, except: Option<&str>) {
        let Some(held) = watched.get_mut(uri) else {
            return;
        };
        held.views.retain(|instance, view| {
            self.attachments
                .view_of(&view.attachment, instance)
                .is_some()
        });
        for (instance, view) in &held.views {
            if Some(instance.as_str()) != except {
                (self.emit)(PlatformEvent::ViewResourceUpdated {
                    to: view.attachment.clone(),
                    instance: instance.clone(),
                    uri: uri.to_string(),
                });
            }
        }
        if held.views.is_empty() {
            Self::forget(watched, uri);
        }
    }

    fn drop_watch(&self, uri: &str) {
        Self::forget(&mut self.lock(), uri);
    }

    fn forget(watched: &mut HashMap<String, Watched>, uri: &str) {
        if let Some(held) = watched.remove(uri)
            && let Some(timer) = held.timer
        {
            timer.abort();
        }
    }

    /// Stops every watch, as the daemon closes.
    pub fn close_all(&self) {
        let mut watched = self.lock();
        let all: Vec<String> = watched.keys().cloned().collect();
        for uri in all {
            Self::forget(&mut watched, &uri);
        }
    }
}

/// `POST /views/resources/read`, a hosted view's `resources/read`: an
/// asset the owning session references, or its app holds, by its asset
/// address, with its media type and its bytes in base64; an opened file
/// of its app; any other address its source serves.
pub(crate) async fn read(
    State(views): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let view = match views.instance_of(&caller, body.get("instance")) {
        Ok(view) => view,
        Err(no) => return no.into_response(),
    };
    let Some(uri) = body.get("uri").and_then(Value::as_str) else {
        return refused(ErrorCode::Invalid, "uri names the resource");
    };
    let meta = match body.get("meta") {
        None => None,
        Some(Value::Object(meta)) => Some(meta.clone()),
        Some(_) => return refused(ErrorCode::Invalid, "meta is an object"),
    };
    let Some(id) = uri.strip_prefix(ASSET_SCHEME) else {
        if uri.starts_with(FILE_SCHEME) {
            return match views.opened.read(&view.app, uri, meta.as_ref()) {
                Ok(read) => Json(read).into_response(),
                Err(no) => no.into_response(),
            };
        }
        return match views.mcp.read(&view.app, uri, meta).await {
            Ok(read) => Json(read).into_response(),
            Err(words) => refused(ErrorCode::NotFound, words),
        };
    };
    let asset = match held_by(&views, &view, id) {
        Ok(asset) => asset,
        Err(no) => return no.into_response(),
    };
    let bytes = match std::fs::read(views.assets.path(id)) {
        Ok(bytes) => bytes,
        Err(e) => return fault(e),
    };
    Json(json!({
        "contents": [{ "uri": uri, "mimeType": asset.media_type, "blob": STANDARD.encode(bytes) }]
    }))
    .into_response()
}

/// An asset the view's conversation references, or else its app holds;
/// the refusal for any other.
fn held_by(views: &Views, view: &ViewInstance, id: &str) -> Result<Asset, Error> {
    let failed = |e: store::Error| Error::Failed(e.to_string());
    let asset = views.assets.get(id).map_err(failed)?;
    let held = views.assets.held(id, &owner_of(view)).map_err(failed)?;
    asset.filter(|_| held).ok_or_else(|| {
        let words = match view.session {
            Some(_) => "the session references no such asset".to_string(),
            None => format!("{} holds no such asset", view.app),
        };
        Error::Refused(Refusal::new(ErrorCode::NotFound, words))
    })
}

/// `GET /apps/{app}/views/{instance}/assets/{asset}`, which answers before
/// any token, at the address a view's host context names: the bytes of an
/// asset the view's conversation references, or else its app holds, whole
/// or by one `Range`, as its media type. The instance, which only the view
/// and the window that hosts it know, stands for the view, and answers
/// only while the view is hosted.
pub(crate) async fn bytes(
    State(views): State<Shared>,
    RoutePath((app, instance, id)): RoutePath<(String, String, String)>,
    headers: HeaderMap,
) -> Response {
    let Some(view) = views.attachments.view(&instance).filter(|v| v.app == app) else {
        return refused(ErrorCode::NotFound, "no such view");
    };
    let asset = match held_by(&views, &view, &id) {
        Ok(asset) => asset,
        Err(no) => return no.into_response(),
    };
    let path = views.assets.path(&id);
    let size = match tokio::fs::metadata(&path).await {
        Ok(meta) => meta.len(),
        Err(e) => return fault(e),
    };
    let range = headers.get(header::RANGE).and_then(|v| v.to_str().ok());
    let mut answer = match ranged_body(&path, size, range).await {
        Ok(answer) => answer,
        Err(e) => return fault(e),
    };
    let out = answer.headers_mut();
    if let Ok(value) = asset.media_type.parse() {
        out.insert(header::CONTENT_TYPE, value);
    }
    out.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("private, max-age=31536000, immutable"),
    );
    answer
}

/// `GET /apps/{app}/views/{instance}/data/{path}`, which answers before any
/// token, at the address a view's host context names: the bytes of a file
/// of the app's data folder, whole or by one `Range`, as the media type of
/// its extension. The path lies inside the folder by its name and by every
/// link it leads through. The instance stands for the view, as it does for
/// the view's assets.
pub(crate) async fn data_bytes(
    State(views): State<Shared>,
    RoutePath((app, instance, path)): RoutePath<(String, String, String)>,
    headers: HeaderMap,
) -> Response {
    let Some(view) = views.attachments.view(&instance).filter(|v| v.app == app) else {
        return refused(ErrorCode::NotFound, "no such view");
    };
    let folder = views.app_data_dir.join(&view.app);
    let file = apps::path_under(&folder, &path).filter(|file| file.is_file());
    let Some(file) = file else {
        return refused(
            ErrorCode::NotFound,
            format!("{} keeps no file {path} in its data folder", view.app),
        );
    };
    let size = match tokio::fs::metadata(&file).await {
        Ok(meta) => meta.len(),
        Err(e) => return fault(e),
    };
    let range = headers.get(header::RANGE).and_then(|v| v.to_str().ok());
    let mut answer = match ranged_body(&file, size, range).await {
        Ok(answer) => answer,
        Err(e) => return fault(e),
    };
    let out = answer.headers_mut();
    out.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static(toolkit::kinds::media_type_of(&file.to_string_lossy())),
    );
    out.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    answer
}

/// `POST /views/resources/write`, a hosted view's `openai/resources/write`
/// of a file opened in its app.
pub(crate) async fn write(
    State(views): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let view = match views.instance_of(&caller, body.get("instance")) {
        Ok(view) => view,
        Err(no) => return no.into_response(),
    };
    let Some(uri) = body.get("uri").and_then(Value::as_str) else {
        return refused(ErrorCode::Invalid, "uri names the file");
    };
    let if_match = match body.get("ifMatch") {
        None => None,
        Some(Value::String(tag)) => Some(tag.as_str()),
        Some(_) => return refused(ErrorCode::Invalid, "ifMatch is an ETag"),
    };
    let bytes = match (
        body.get("text").and_then(Value::as_str),
        body.get("blob").and_then(Value::as_str),
    ) {
        (Some(text), None) => text.as_bytes().to_vec(),
        (None, Some(blob)) => match BASE64.decode(blob) {
            Ok(bytes) => bytes,
            Err(e) => return fault(e),
        },
        _ => return refused(ErrorCode::Invalid, "the bytes are one of text and blob"),
    };
    if !uri.starts_with(FILE_SCHEME) {
        return refused(
            ErrorCode::Refused,
            format!("{uri} is no opened file; only an opened file is written"),
        );
    }
    match views.opened.write(&view, uri, if_match, bytes) {
        Ok(written) => Json(written).into_response(),
        Err(no) => no.into_response(),
    }
}

/// `POST /views/resources/subscribe`, a hosted view's
/// `resources/subscribe` of a file opened in its app; each change is
/// `view.resource.updated`.
pub(crate) async fn subscribe(
    State(views): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let view = match views.instance_of(&caller, body.get("instance")) {
        Ok(view) => view,
        Err(no) => return no.into_response(),
    };
    let Some(uri) = body.get("uri").and_then(Value::as_str) else {
        return refused(ErrorCode::Invalid, "uri names the file");
    };
    if !uri.starts_with(FILE_SCHEME) {
        return refused(
            ErrorCode::Refused,
            format!("{uri} is no opened file; only an opened file is watched"),
        );
    }
    match views.opened.subscribe(&view, uri) {
        Ok(()) => Json(json!({})).into_response(),
        Err(no) => no.into_response(),
    }
}

/// `POST /views/resources/unsubscribe`.
pub(crate) async fn unsubscribe(
    State(views): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let view = match views.instance_of(&caller, body.get("instance")) {
        Ok(view) => view,
        Err(no) => return no.into_response(),
    };
    let Some(uri) = body.get("uri").and_then(Value::as_str) else {
        return refused(ErrorCode::Invalid, "uri names the file");
    };
    views.opened.unsubscribe(&view, uri);
    Json(json!({})).into_response()
}
