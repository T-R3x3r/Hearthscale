//! The views a window hosts: the document a view runs in and what it may
//! reach; the instance a window mints for a view that fills a tab or a
//! modal, or for the view of a tool result, with what it needs to frame
//! the view; the calls a hosted view makes of its app's tools; the
//! resources it reads, writes and watches; the context it pushes, which
//! becomes the window's chips; the messages it sends; and the window's
//! calls on a view's behalf under `/view/<instance>`. The view never holds
//! a token: behind the prefix the window's call acts as the view's app, on
//! the routes of the extensions its app names in `uses`. Beside them, the
//! workspace each window reports.

mod app_store;
mod calls;
mod contexts;
mod framing;
mod messages;
mod previews;
mod resources;
mod workspace;

pub use contexts::ViewContexts;
pub use resources::OpenedFiles;
pub use workspace::Workspaces;

use std::path::PathBuf;
use std::sync::Arc;

use apps::calls::AppCalls;
use apps::catalogue::Catalogue;
use apps::mcp::Mcp;
use apps::settings::AppSettings;
use authority::http::{body_of, fault, refused};
use authority::log::AuthorityLog;
use authority::principals::{Caller, Refusal};
use authority::tokens::{Attachments, Hosting, ViewInstance};
use axum::body::Bytes;
use axum::extract::{DefaultBodyLimit, OriginalUri, Path, Request, State};
use axum::http::{HeaderMap, Method, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{any, delete, get, post, put};
use axum::{Extension, Json, Router};
use consent::asks::Asks;
use contract::app::Uses;
use contract::authority::{AuthorityAct, TokenKind};
use contract::events::PlatformEvent;
use contract::session::EntryBody;
use contract::surface::ErrorCode;
use contract::views::HostedView;
use harness::Harness;
use jshost::surface::Surface;
use ports::capabilities::CapabilityIndex;
use serde_json::{Value, json};
use store::assets::AssetStore;
use store::sessions::SessionStore;

/// Hands one event to the event stream.
pub type Emit = Arc<dyn Fn(PlatformEvent) + Send + Sync>;

/// The most bytes a request of a view may carry as one body. A view's own
/// requests check their size themselves, a context or a message by its
/// characters, a write by its bytes; the largest, 64 MiB in base64, is
/// about 86 MiB. An upload streams into the asset store and is held to
/// the room the disk gives it.
const BODY_BYTES: usize = 128 * 1024 * 1024;

/// What the routes reach.
pub struct Views {
    pub attachments: Arc<Attachments>,
    pub catalogue: Arc<Catalogue>,
    pub settings: Arc<AppSettings>,
    pub store: Arc<SessionStore>,
    pub assets: Arc<AssetStore>,
    pub authority: Arc<AuthorityLog>,
    pub harness: Arc<Harness>,
    pub capabilities: Arc<dyn CapabilityIndex>,
    pub mcp: Arc<dyn Mcp>,
    /// The open cards, whose forms name their previews.
    pub asks: Arc<Asks>,
    /// The calls a person's act makes of an app's tools.
    pub calls: AppCalls,
    pub contexts: Arc<ViewContexts>,
    pub opened: Arc<OpenedFiles>,
    /// What each window reports it shows.
    pub workspaces: Arc<Workspaces>,
    /// The windows that run the sessions' surface commands.
    pub surface: Arc<Surface>,
    /// `app-data`: each app's data folder, which holds its store.
    pub app_data_dir: PathBuf,
    pub emit: Emit,
}

type Shared = Arc<Views>;

/// The view routes, and `reachable`, the routes a view reaches, with the
/// store a view alone reaches: at the root for the window itself, and
/// under `/view/<instance>` for the views it hosts. Beside them, the routes
/// that answer before any token: an asset's bytes and the bytes of a file
/// of the app's data folder, at the addresses a view's host context
/// names.
pub fn routes(views: Views, reachable: Router) -> (Router, Router) {
    let shared = Arc::new(views);
    let reachable = reachable.merge(app_store::routes().with_state(shared.clone()));
    let open = Router::new()
        .route(
            "/apps/{app}/views/{instance}/assets/{asset}",
            get(resources::bytes),
        )
        .route(
            "/apps/{app}/views/{instance}/data/{*path}",
            get(resources::data_bytes),
        )
        .with_state(shared.clone());
    let guarded = Router::new()
        .route("/views/instances", post(mint))
        .route("/views/instances/{instance}", delete(release))
        .route("/views/policy/{app}/{view}", get(framing::policy))
        .route("/views/{app}/{view}", get(framing::document))
        .route("/views/calls", post(calls::call))
        .route("/views/resources/read", post(resources::read))
        .route("/views/resources/write", post(resources::write))
        .route("/views/resources/subscribe", post(resources::subscribe))
        .route("/views/resources/unsubscribe", post(resources::unsubscribe))
        .route("/views/assets", post(messages::upload))
        .route("/views/context", get(contexts::list).post(contexts::update))
        .route("/views/context/{chip}", delete(contexts::remove))
        .route("/views/messages", post(messages::message))
        .route("/asks/{id}/previews", post(previews::preview))
        .route("/workspace", put(workspace::report))
        .layer(DefaultBodyLimit::max(BODY_BYTES))
        .with_state(shared.clone())
        .merge(reachable.clone())
        .nest(
            "/view/{instance}",
            reachable
                .route("/{*rest}", any(unserved))
                .layer(middleware::from_fn_with_state(shared, view_caller)),
        );
    (guarded, open)
}

/// A route a view reaches that this daemon does not serve.
async fn unserved(method: Method, OriginalUri(uri): OriginalUri) -> Response {
    refused(ErrorCode::NotFound, format!("{method} {}", uri.path()))
}

impl Views {
    /// The instance a window names in a body, or the refusal for one it
    /// does not host.
    fn instance_of(&self, caller: &Caller, raw: Option<&Value>) -> Result<ViewInstance, Refusal> {
        raw.and_then(Value::as_str)
            .and_then(|instance| self.attachments.view_of(&caller.attachment.id, instance))
            .ok_or_else(|| Refusal::new(ErrorCode::NotFound, "this window hosts no such view"))
    }
}

/// What opens a route to a view.
enum Opens {
    /// Every view: the route itself keeps the view to its own app.
    Every,
    /// A view whose app names this entry in `uses`.
    Named(Uses),
}

/// What opens a route to a view, by method and path; none for a route no
/// view reaches. The file reads are open to every view, as they reach
/// only the app's own data folder and the folders and files the person
/// gave it.
fn opens(method: &Method, path: &str) -> Option<Opens> {
    let segments: Vec<&str> = path.strip_prefix('/')?.split('/').collect();
    if segments.iter().any(|s| s.is_empty()) {
        return None;
    }
    let method = method.as_str();
    if let ("GET", ["fs", "list" | "read" | "raw"]) = (method, segments.as_slice()) {
        return Some(Opens::Every);
    }
    Some(Opens::Named(match (method, segments.as_slice()) {
        ("GET" | "POST", ["sessions"]) => Uses::Sessions,
        ("PATCH" | "DELETE", ["sessions", _]) => Uses::Sessions,
        ("POST", ["sessions", _, "fork" | "events"]) => Uses::Sessions,
        ("GET", ["sessions", _, "entries"]) => Uses::Sessions,
        ("GET" | "POST", ["projects"]) => Uses::Sessions,
        ("PATCH" | "DELETE", ["projects", _]) => Uses::Sessions,
        ("GET" | "PUT" | "DELETE", ["apps", _, "store", _]) => Uses::Store,
        ("POST", ["apps", _, "db", "query" | "exec" | "batch"]) => Uses::Db,
        ("GET", ["apps", _, "environment"]) => Uses::Roots,
        ("GET", ["vcs", "repo" | "refs" | "log" | "diff" | "file"]) => Uses::Roots,
        ("POST", ["models", "complete"]) => Uses::Models,
        ("GET", ["models", "cards"]) => Uses::Models,
        ("GET", ["models", "recommended", _]) => Uses::Models,
        ("GET", ["models", "servers"]) => Uses::Models,
        ("GET", ["models", "servers", _, "discover"]) => Uses::Models,
        ("GET", ["models", "servers", _, "discover", _, _]) => Uses::Models,
        ("POST", ["apps", _, "models", "install"]) => Uses::Models,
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
        ("POST", ["opens", "hand"] | ["opens", "hand", "check"]) => Uses::SurfacesOpen,
        ("POST", ["index", "search"]) => Uses::Index,
        _ => return None,
    }))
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
    let Some(opens) = opens(&method, path) else {
        return refused(
            ErrorCode::NotFound,
            format!("a view reaches no {method} {path}"),
        );
    };
    if let Opens::Named(uses) = opens {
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
    }
    request
        .extensions_mut()
        .insert(caller.for_view(&view.app, instance));
    next.run(request).await
}

/// A window hosts one view for one tool result of a session, or one view
/// outside any conversation: a view surface that fills a tab or a modal,
/// or the view of a result the window got from a settings button, a quick
/// action or a form's preview, a view surface the app declares or a
/// `ui://` view its MCP server serves, with the tool input it opens with.
/// The answer is the instance the window names on the view's behalf, and
/// what framing the view needs.
async fn mint(
    State(views): State<Shared>,
    Extension(caller): Extension<Caller>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let (Some(app), Some(view)) = (
        body.get("app").and_then(Value::as_str),
        body.get("view").and_then(Value::as_str),
    ) else {
        return refused(ErrorCode::Invalid, "app and view name the view");
    };
    let rendered = match (body.get("session"), body.get("call")) {
        (None, None) => None,
        (Some(Value::String(session)), Some(Value::String(call))) => Some((session, call)),
        _ => {
            return refused(
                ErrorCode::Invalid,
                "session and call name the tool result the view renders",
            );
        }
    };
    let input = match rendered {
        Some(_) => None,
        None => {
            if let Some(words) = views.catalogue.runnable(app) {
                return refused(ErrorCode::Refused, words);
            }
            match body.get("input") {
                None | Some(Value::Null) => Some(json!({})),
                Some(input) if input.is_object() => Some(input.clone()),
                Some(_) => {
                    return refused(
                        ErrorCode::Invalid,
                        "input is the tool input the view opens with, an object",
                    );
                }
            }
        }
    };
    let framed = match framing::framing(&views, app, view).await {
        Ok(framed) => framed,
        Err(no) => return no.into_response(),
    };
    let hosting = if let Some((session, call)) = rendered {
        let summary = match views.store.summary(session) {
            Ok(Some(summary)) => summary,
            Ok(None) => return refused(ErrorCode::NotFound, "no such session"),
            Err(e) => return fault(e),
        };
        let entries = match views.store.entries(session) {
            Ok(entries) => entries.unwrap_or_default(),
            Err(e) => return fault(e),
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
        Hosting {
            app: app.to_string(),
            host: summary.app,
            session: Some(session.to_string()),
            call: Some(call.to_string()),
            input: None,
        }
    } else {
        Hosting {
            app: app.to_string(),
            host: app.to_string(),
            session: None,
            call: None,
            input: input.as_ref().map(toolkit::js::stringify),
        }
    };
    let Some(host) = headers.get(header::HOST).and_then(|h| h.to_str().ok()) else {
        return refused(ErrorCode::Invalid, "the request names no host");
    };
    let Some(minted) = views.attachments.mint_view(&caller.attachment.id, hosting) else {
        return refused(ErrorCode::Unauthorized, "the attachment has ended");
    };
    if let Err(e) = views.authority.append(
        caller.principal.clone(),
        AuthorityAct::TokenMinted {
            kind: TokenKind::View,
            app: Some(app.to_string()),
        },
    ) {
        return fault(e);
    }
    (
        StatusCode::CREATED,
        Json(HostedView {
            assets: format!("http://{host}/apps/{app}/ui/assets/"),
            asset_bytes: format!("http://{host}/apps/{app}/views/{}/assets/", minted.instance),
            data_bytes: format!("http://{host}/apps/{app}/views/{}/data/", minted.instance),
            data: views.app_data_dir.join(app).to_string_lossy().into_owned(),
            instance: minted.instance,
            title: framed.title,
            sizes: framed.sizes,
            policy: framed.policy,
            uses: framed.uses,
            settings: framed.settings,
            prefers_border: framed.prefers_border,
        }),
    )
        .into_response()
}

/// `DELETE /views/instances/{instance}`: the window lets go of a view whose
/// frame is gone. The instance no longer answers, and what the view kept
/// goes: its context updates and mutes, and its watches of opened files.
/// Its chips stay with the window.
async fn release(
    State(views): State<Shared>,
    Extension(caller): Extension<Caller>,
    Path(instance): Path<String>,
) -> Response {
    let Some(view) = views
        .attachments
        .release_view(&caller.attachment.id, &instance)
    else {
        return refused(ErrorCode::NotFound, "this window hosts no such view");
    };
    views.contexts.released(&view);
    views.opened.released(&view.instance);
    Json(json!({ "released": true })).into_response()
}
