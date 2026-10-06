//! The views a window hosts: the instance a window mints for a view that
//! fills a tab or a modal, or for the view of a tool result, with what it
//! needs to frame the view; and the window's calls on a view's behalf
//! under `/view/<instance>`. The view never holds a token: behind the
//! prefix the window's call acts as the view's app, on the routes of the
//! extensions its app names in `uses`.

use std::sync::Arc;

use apps::catalogue::Catalogue;
use apps::settings::AppSettings;
use authority::log::AuthorityLog;
use authority::principals::{Caller, Refusal};
use authority::tokens::Attachments;
use axum::body::Bytes;
use axum::extract::{OriginalUri, Request, State};
use axum::http::{Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{any, post};
use axum::{Extension, Json, Router};
use contract::app::{Manifest, Placement, SurfaceDeclaration, Uses, ViewSize};
use contract::authority::{AuthorityAct, TokenKind};
use contract::session::EntryBody;
use contract::surface::ErrorCode;
use contract::views::{HostedView, ViewPolicy};
use serde_json::{Value, json};
use store::sessions::SessionStore;

/// What the routes reach.
pub struct Views {
    pub attachments: Arc<Attachments>,
    pub catalogue: Arc<Catalogue>,
    pub settings: Arc<AppSettings>,
    pub store: Arc<SessionStore>,
    pub authority: Arc<AuthorityLog>,
}

type Shared = Arc<Views>;

/// `POST /views/instances`, and `reachable`, the routes a view reaches,
/// under `/view/<instance>`.
pub fn routes(views: Views, reachable: Router) -> Router {
    let shared = Arc::new(views);
    Router::new()
        .route("/views/instances", post(mint))
        .with_state(shared.clone())
        .nest(
            "/view/{instance}",
            reachable
                .route("/{*rest}", any(unserved))
                .layer(middleware::from_fn_with_state(shared, view_caller)),
        )
}

/// A route a view reaches that this daemon does not serve.
async fn unserved(method: Method, OriginalUri(uri): OriginalUri) -> Response {
    refused(ErrorCode::NotFound, format!("{method} {}", uri.path()))
}

/// A fault of a store, answered in words.
fn failed(message: impl std::fmt::Display) -> Response {
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        Json(json!({ "error": "refused", "message": message.to_string() })),
    )
        .into_response()
}

fn refused(code: ErrorCode, message: impl Into<String>) -> Response {
    let refusal = Refusal::new(code, message);
    let status =
        StatusCode::from_u16(refusal.status()).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    (status, Json(refusal.body())).into_response()
}

/// The `uses` entry that opens a route to a view, by method and path; none
/// for a route no view reaches.
fn uses_of(method: &Method, path: &str) -> Option<Uses> {
    let segments: Vec<&str> = path.strip_prefix('/')?.split('/').collect();
    if segments.iter().any(|s| s.is_empty()) {
        return None;
    }
    let method = method.as_str();
    Some(match (method, segments.as_slice()) {
        ("GET" | "POST", ["sessions"]) => Uses::Sessions,
        ("PATCH" | "DELETE", ["sessions", _]) => Uses::Sessions,
        ("POST", ["sessions", _, "fork" | "events"]) => Uses::Sessions,
        ("GET", ["sessions", _, "entries"]) => Uses::Sessions,
        ("GET" | "POST", ["projects"]) => Uses::Sessions,
        ("PATCH" | "DELETE", ["projects", _]) => Uses::Sessions,
        ("GET" | "PUT" | "DELETE", ["apps", _, "store", _]) => Uses::Store,
        ("GET", ["apps", _, "environment"]) => Uses::Roots,
        ("GET", ["fs", "list" | "read" | "raw"]) => Uses::Roots,
        ("GET", ["vcs", "repo" | "refs" | "diff" | "file"]) => Uses::Roots,
        ("POST", ["models", "complete"]) => Uses::Models,
        ("POST", ["models", "jobs"]) => Uses::Jobs,
        ("GET", ["models", "jobs", _]) => Uses::Jobs,
        ("POST", ["models", "jobs", _, "cancel"]) => Uses::Jobs,
        ("POST", ["terminals"]) => Uses::Terminals,
        ("GET", ["terminals", _, "stream"]) => Uses::Terminals,
        ("POST", ["terminals", _, "write" | "resize"]) => Uses::Terminals,
        ("DELETE", ["terminals", _]) => Uses::Terminals,
        ("GET" | "POST", ["apps", _, "rooms"]) => Uses::Peers,
        ("DELETE", ["apps", _, "rooms", _]) => Uses::Peers,
        ("POST", ["apps", _, "rooms", _, "messages"]) => Uses::Peers,
        _ => return None,
    })
}

/// Makes the caller of a call under `/view/<instance>` the view it names:
/// one the calling window hosts, calling a route its app's `uses` opens.
async fn view_caller(
    State(views): State<Shared>,
    Extension(caller): Extension<Caller>,
    OriginalUri(uri): OriginalUri,
    mut request: Request,
    next: Next,
) -> Response {
    let rest = uri.path().strip_prefix("/view/").unwrap_or_default();
    let (instance, path) = rest.split_at(rest.find('/').unwrap_or(rest.len()));
    let Some(view) = views.attachments.view_of(&caller.attachment.id, instance) else {
        return refused(ErrorCode::NotFound, "this window hosts no such view");
    };
    let method = request.method().clone();
    let Some(uses) = uses_of(&method, path) else {
        return refused(
            ErrorCode::NotFound,
            format!("a view reaches no {method} {path}"),
        );
    };
    let named = views
        .catalogue
        .manifest(&view.app)
        .and_then(|m| m.uses)
        .is_some_and(|all| all.contains(&uses));
    if !named {
        return refused(
            ErrorCode::Refused,
            format!("the app does not name \"{}\" in \"uses\"", uses.as_str()),
        );
    }
    request
        .extensions_mut()
        .insert(caller.for_view(&view.app, instance));
    next.run(request).await
}

/// The local host names a view may reach over plain `http:` and `ws:`.
const LOOPBACK: [&str; 2] = ["localhost", "127.0.0.1"];

/// What a view of an app may reach: each host its manifest's
/// `environment.network` declares, over `https:` and `wss:`, on the port
/// the entry names or else on any port; a host of this machine also over
/// `http:` and `ws:`; `*` any host over `https:` and `wss:`; and the
/// device capabilities the manifest names.
fn view_policy(manifest: &Manifest) -> ViewPolicy {
    let mut connect = Vec::new();
    let mut pages = Vec::new();
    let network = manifest
        .environment
        .as_ref()
        .and_then(|e| e.network.as_ref());
    for entry in network.into_iter().flatten() {
        let entry = entry.0.as_str();
        if entry == "*" {
            connect.extend(["https:".to_string(), "wss:".to_string()]);
            pages.push("https:".to_string());
            continue;
        }
        let port = entry.rfind(':').filter(|&at| {
            at + 1 < entry.len() && entry[at + 1..].bytes().all(|b| b.is_ascii_digit())
        });
        let host = match port {
            Some(_) => entry.to_string(),
            None => format!("{entry}:*"),
        };
        connect.push(format!("https://{host}"));
        connect.push(format!("wss://{host}"));
        pages.push(format!("https://{host}"));
        let name = port.map_or(entry, |at| &entry[..at]);
        if LOOPBACK.contains(&name) {
            connect.push(format!("http://{host}"));
            connect.push(format!("ws://{host}"));
            pages.push(format!("http://{host}"));
        }
    }
    ViewPolicy {
        connect_domains: connect,
        frame_domains: pages.clone(),
        resource_domains: pages,
        permissions: manifest.permissions.clone().unwrap_or_default(),
    }
}

/// The sizes a view surface may take: under a tool result where it is
/// placed inline, the whole of its tile where it is placed in the rail or
/// a tab.
fn surface_sizes(placements: &[Placement]) -> Vec<ViewSize> {
    let mut sizes = Vec::new();
    for placement in placements {
        let size = if *placement == Placement::Inline {
            ViewSize::Inline
        } else {
            ViewSize::Fullscreen
        };
        if !sizes.contains(&size) {
            sizes.push(size);
        }
    }
    sizes
}

/// What a host needs to frame a view an app declares: one of its views
/// or a surface of kind `view`; or why there is no such view.
fn framing(views: &Views, app: &str, view: &str) -> Result<Framed, String> {
    if view.starts_with("ui://") {
        return Err(format!("{app} serves no view {view}"));
    }
    let manifest = views.catalogue.manifest(app);
    let declared = manifest
        .as_ref()
        .and_then(|m| m.capabilities.as_ref())
        .and_then(|c| c.views.as_ref())
        .and_then(|all| all.iter().find(|v| v.id == view))
        .map(|v| (v.title.clone(), v.sizes.clone(), v.entry.0.clone()));
    let surface = manifest
        .as_ref()
        .and_then(|m| m.surfaces.as_ref())
        .and_then(|all| all.iter().find(|s| s.id() == view))
        .and_then(|s| match s {
            SurfaceDeclaration::View(v) => Some((
                v.title.clone(),
                surface_sizes(&v.placements),
                v.entry.clone(),
            )),
            SurfaceDeclaration::Web(_) => None,
        });
    let (Some(manifest), Some((title, sizes, entry))) = (manifest, declared.or(surface)) else {
        return Err(format!("{app} declares no view {view}"));
    };
    if entry.starts_with("ui://") {
        return Err(format!("{app} serves no view {entry}"));
    }
    Ok(Framed {
        title,
        sizes,
        manifest,
    })
}

/// A view's title and sizes, and the manifest of its app.
struct Framed {
    title: String,
    sizes: Vec<ViewSize>,
    manifest: Manifest,
}

/// A window hosts one view for one tool result of a session, or one view
/// outside any conversation: a view surface that fills a tab or a modal,
/// or the view of a result the window got from a settings button. The
/// answer is the instance the window names on the view's behalf, and what
/// framing the view needs.
async fn mint(
    State(views): State<Shared>,
    Extension(caller): Extension<Caller>,
    body: Bytes,
) -> Response {
    let body: Value = serde_json::from_slice(&body).unwrap_or_else(|_| json!({}));
    let (Some(app), Some(view)) = (
        body.get("app").and_then(Value::as_str),
        body.get("view").and_then(Value::as_str),
    ) else {
        return refused(ErrorCode::Invalid, "app and view name the view");
    };
    let (host, framed) = if body.get("session").is_none() && body.get("call").is_none() {
        if let Some(words) = views.catalogue.runnable(app) {
            return refused(ErrorCode::Refused, words);
        }
        let manifest = views.catalogue.manifest(app);
        let placed = manifest
            .as_ref()
            .and_then(|m| m.surfaces.as_ref())
            .is_some_and(|all| {
                all.iter().any(|s| {
                    matches!(s, SurfaceDeclaration::View(v) if v.id == view
                        && v.placements.iter().any(|p| *p != Placement::Inline))
                })
            });
        let result = manifest
            .as_ref()
            .and_then(|m| m.capabilities.as_ref())
            .and_then(|c| c.views.as_ref())
            .is_some_and(|all| all.iter().any(|v| v.id == view));
        if !placed && !result {
            return refused(
                ErrorCode::NotFound,
                format!("{app} places no view {view} in a tab or a modal"),
            );
        }
        if body
            .get("input")
            .is_some_and(|input| !input.is_null() && !input.is_object())
        {
            return refused(
                ErrorCode::Invalid,
                "input is the tool input the view opens with, an object",
            );
        }
        match framing(&views, app, view) {
            Ok(framed) => (app.to_string(), framed),
            Err(words) => return refused(ErrorCode::NotFound, words),
        }
    } else {
        let (Some(session), Some(call)) = (
            body.get("session").and_then(Value::as_str),
            body.get("call").and_then(Value::as_str),
        ) else {
            return refused(
                ErrorCode::Invalid,
                "session and call name the tool result the view renders",
            );
        };
        let framed = match framing(&views, app, view) {
            Ok(framed) => framed,
            Err(words) => return refused(ErrorCode::NotFound, words),
        };
        let summary = match views.store.summary(session) {
            Ok(Some(summary)) => summary,
            Ok(None) => return refused(ErrorCode::NotFound, "no such session"),
            Err(e) => return failed(e),
        };
        let entries = match views.store.entries(session) {
            Ok(entries) => entries.unwrap_or_default(),
            Err(e) => return failed(e),
        };
        let renders = entries.iter().any(|entry| {
            matches!(&entry.body, EntryBody::ToolResult { call_id, view: Some(shown), .. }
                if call_id == call && shown.app == app && shown.id == view)
        });
        if !renders {
            return refused(
                ErrorCode::Refused,
                "the session holds no result that renders this view",
            );
        }
        (summary.app, framed)
    };
    let Framed {
        title,
        sizes,
        manifest,
    } = framed;
    let settings = match manifest.settings {
        Some(_) => match views.settings.values(app) {
            Ok(values) => Some(values),
            Err(refusal) => return refused(refusal.code, refusal.message),
        },
        None => None,
    };
    let Some(minted) = views
        .attachments
        .mint_view(&caller.attachment.id, app, &host)
    else {
        return refused(ErrorCode::Unauthorized, "the attachment has ended");
    };
    if let Err(e) = views.authority.append(
        caller.principal.clone(),
        AuthorityAct::TokenMinted {
            kind: TokenKind::View,
            app: Some(app.to_string()),
        },
    ) {
        return failed(e);
    }
    (
        StatusCode::CREATED,
        Json(HostedView {
            instance: minted.instance,
            title,
            sizes,
            policy: view_policy(&manifest),
            uses: manifest.uses.unwrap_or_default(),
            settings,
        }),
    )
        .into_response()
}
