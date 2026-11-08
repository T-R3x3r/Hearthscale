//! What a host needs to frame a view: the document the view runs in, what
//! the view may reach, the sizes it may take, and the extensions its app
//! names. A packaged view's document is its entry wrapped in one that
//! loads the kit (the design system's sheet and the Remix Icon font) and
//! the MCP Apps SDK from this daemon; a `ui://` view's is the document its
//! source's MCP server serves.

use axum::Json;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use contract::app::{Manifest, Placement, SurfaceDeclaration, Uses, ViewSize};
use contract::surface::ErrorCode;
use contract::views::ViewPolicy;
use serde::Deserialize;
use serde_json::{Map, Value, json};

use apps::mcp::ServedView;
use authority::http::refused;
use authority::principals::Refusal;

use crate::{Shared, Views};

/// The kind of every document a host frames.
const DOCUMENT_TYPE: &str = "text/html;profile=mcp-app";

/// The view a route names by its app and its id.
#[derive(Deserialize)]
pub(crate) struct Named {
    app: String,
    view: String,
}

/// The local host names a view may reach over plain `http:` and `ws:`.
const LOOPBACK: [&str; 2] = ["localhost", "127.0.0.1"];

/// What a view of an app may reach: each host its manifest's
/// `environment.network` declares, over `https:` and `wss:`, on the port
/// the entry names or else on any port; a host of this machine also over
/// `http:` and `ws:`; `*` any host over `https:` and `wss:`; and the
/// device capabilities the manifest names. A source with no manifest, a
/// connector, reaches nothing.
fn view_policy(manifest: Option<&Manifest>) -> ViewPolicy {
    let mut connect = Vec::new();
    let mut pages = Vec::new();
    let network = manifest
        .and_then(|m| m.environment.as_ref())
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
        permissions: manifest
            .and_then(|m| m.permissions.clone())
            .unwrap_or_default(),
    }
}

/// The port each scheme a policy names takes when an address names none.
fn default_port(scheme: &str) -> Option<&'static str> {
    match scheme {
        "http:" | "ws:" => Some("80"),
        "https:" | "wss:" => Some("443"),
        _ => None,
    }
}

/// A scheme alone, as a source expression names it: `https:`.
fn is_scheme(source: &str) -> bool {
    let Some(name) = source.strip_suffix(':') else {
        return false;
    };
    let mut chars = name.chars();
    chars.next().is_some_and(|c| c.is_ascii_lowercase())
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || "+.-".contains(c))
}

/// A source expression of a scheme and a host: its scheme, whether `*.`
/// stands before the host, the host, and the port it names.
struct HostSource<'a> {
    scheme: &'a str,
    wildcard: bool,
    host: &'a str,
    port: Option<&'a str>,
}

fn host_source(source: &str) -> Option<HostSource<'_>> {
    let at = source.find("//")?;
    let scheme = &source[..at];
    if !is_scheme(scheme) {
        return None;
    }
    let rest = &source[at + 2..];
    let (wildcard, rest) = match rest.strip_prefix("*.") {
        Some(rest) => (true, rest),
        None => (false, rest),
    };
    let (host, port) = match rest.find(':') {
        Some(colon) => {
            let port = &rest[colon + 1..];
            let numeric = !port.is_empty() && port.bytes().all(|b| b.is_ascii_digit());
            if !(numeric || port == "*") {
                return None;
            }
            (&rest[..colon], Some(port))
        }
        None => (rest, None),
    };
    if host.is_empty() || host.contains('/') {
        return None;
    }
    Some(HostSource {
        scheme,
        wildcard,
        host,
        port,
    })
}

/// Whether a source expression of a policy covers `target`, an origin or
/// a narrower source expression of the same form. A scheme alone covers
/// that scheme. A scheme and a host covers the same scheme on that host;
/// with `*.` before the host, on the hosts under it; on the port it names,
/// on any port for `*`, or else on the scheme's own.
fn covers(source: &str, target: &str) -> bool {
    if is_scheme(source) {
        return target == source || target.starts_with(&format!("{source}//"));
    }
    let (Some(s), Some(t)) = (host_source(source), host_source(target)) else {
        return false;
    };
    if s.scheme != t.scheme {
        return false;
    }
    let named = |port: Option<&str>| {
        port.map(str::to_string)
            .or_else(|| default_port(s.scheme).map(str::to_string))
    };
    if s.port != Some("*") && named(s.port) != named(t.port) {
        return false;
    }
    if !s.wildcard {
        return !t.wildcard && t.host == s.host;
    }
    if t.host == s.host {
        t.wildcard
    } else {
        t.host.ends_with(&format!(".{}", s.host))
    }
}

/// A policy narrowed to what a `ui://` view's server declares: each domain
/// of its `_meta.ui.csp` that the policy covers.
fn narrowed(policy: ViewPolicy, served: &ServedView) -> ViewPolicy {
    let within = |allowed: &[String], declared: &[String]| -> Vec<String> {
        declared
            .iter()
            .filter(|domain| allowed.iter().any(|source| covers(source, domain)))
            .cloned()
            .collect()
    };
    ViewPolicy {
        connect_domains: within(&policy.connect_domains, &served.connect_domains),
        resource_domains: within(&policy.resource_domains, &served.resource_domains),
        frame_domains: within(&policy.frame_domains, &served.frame_domains),
        permissions: policy.permissions,
    }
}

/// The sizes a view surface may take in the main window: under a tool
/// result where it is placed inline, the whole of a tab or a modal over
/// its tile where it is placed in the rail, a tab or a modal. An overlay
/// and a popover are windows of their own, which no view moves into.
fn surface_sizes(placements: &[Placement]) -> Vec<ViewSize> {
    let mut sizes = Vec::new();
    for placement in placements {
        let size = match placement {
            Placement::Inline => ViewSize::Inline,
            Placement::Rail | Placement::Tab | Placement::Modal => ViewSize::Fullscreen,
            Placement::Overlay | Placement::Popover => continue,
        };
        if !sizes.contains(&size) {
            sizes.push(size);
        }
    }
    sizes
}

/// A view surface an app declares under an id: its title, the sizes it
/// may take and its entry.
struct Declared {
    manifest: Manifest,
    title: String,
    sizes: Vec<ViewSize>,
    entry: String,
}

fn declared(views: &Views, app: &str, view: &str) -> Result<Declared, Refusal> {
    let manifest = views.catalogue.manifest(app);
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
    match (manifest, surface) {
        (Some(manifest), Some((title, sizes, entry))) => Ok(Declared {
            manifest,
            title,
            sizes,
            entry,
        }),
        (manifest, _) => Err(Refusal::new(
            ErrorCode::NotFound,
            format!(
                "{} declares no view {view}",
                manifest.map_or_else(|| app.to_string(), |m| m.name)
            ),
        )),
    }
}

/// A `ui://` view a source's MCP server serves, or the refusal.
async fn served(views: &Views, source: &str, uri: &str) -> Result<ServedView, Refusal> {
    match views.mcp.view(source, uri).await {
        Ok(Some(served)) => Ok(served),
        Ok(None) => Err(Refusal::new(
            ErrorCode::NotFound,
            format!("{source} serves no view {uri}"),
        )),
        Err(words) => Err(Refusal::new(ErrorCode::Unavailable, words)),
    }
}

/// What a host needs to frame a view.
pub(crate) struct Framed {
    pub title: String,
    pub sizes: Vec<ViewSize>,
    pub policy: ViewPolicy,
    pub uses: Vec<Uses>,
    pub settings: Option<Map<String, Value>>,
    pub prefers_border: Option<bool>,
}

/// The settings of an app that declares any, for its view.
fn settings_of(
    views: &Views,
    app: &str,
    manifest: Option<&Manifest>,
) -> Result<Option<Map<String, Value>>, Refusal> {
    if manifest.and_then(|m| m.settings.as_ref()).is_none() {
        return Ok(None);
    }
    views.settings.values(app).map(Some)
}

/// What a host needs to frame a view: its title, the sizes it may take,
/// what it may reach, the `uses` of its app, which gate the extensions it
/// calls, its app's settings when the app declares any, and whether a
/// `ui://` view's server asks for a border. An app that may not run now
/// frames none: a host and a `uses` entry of an update that waits for a
/// review are not the person's yes.
pub(crate) async fn framing(views: &Views, app: &str, view: &str) -> Result<Framed, Refusal> {
    let manifest = views.catalogue.manifest(app);
    if manifest.is_some()
        && let Some(words) = views.catalogue.runnable(app)
    {
        return Err(Refusal::new(ErrorCode::Refused, words));
    }
    if view.starts_with("ui://") {
        let served = served(views, app, view).await?;
        return Ok(Framed {
            title: served.title.clone(),
            sizes: served.modes.clone(),
            policy: narrowed(view_policy(manifest.as_ref()), &served),
            uses: manifest
                .as_ref()
                .and_then(|m| m.uses.clone())
                .unwrap_or_default(),
            settings: settings_of(views, app, manifest.as_ref())?,
            prefers_border: served.prefers_border,
        });
    }
    let declared = declared(views, app, view)?;
    let served = match declared.entry.starts_with("ui://") {
        true => Some(served(views, app, &declared.entry).await?),
        false => None,
    };
    let policy = view_policy(Some(&declared.manifest));
    Ok(Framed {
        title: declared.title,
        sizes: declared.sizes,
        policy: match &served {
            Some(served) => narrowed(policy, served),
            None => policy,
        },
        uses: declared.manifest.uses.clone().unwrap_or_default(),
        settings: settings_of(views, app, Some(&declared.manifest))?,
        prefers_border: served.and_then(|s| s.prefers_border),
    })
}

/// Where the host writes its look into a view's document before the first
/// paint; the script after it follows the host's changes of scheme and
/// look.
const APPEARANCE: &str = r#"<!--hearthscale:appearance-->
<script>addEventListener('message', (event) => {
  const message = event.data;
  if (event.source !== parent || !message || message.method !== 'ui/notifications/host-context-changed') return;
  const context = message.params || {};
  const root = document.documentElement;
  if (context.theme === 'light' || context.theme === 'dark') {
    root.dataset.theme = context.theme;
    root.style.colorScheme = context.theme;
  }
  const look = context['hearthscale/appearance'];
  const sheet = document.getElementById('hs-appearance');
  if (typeof look === 'string' && sheet) sheet.textContent = look;
});</script>"#;

/// An entry's text with every `</script`, in any case, written so it
/// cannot end the script it is inlined in.
fn inlined(entry: &str) -> String {
    const CLOSE: &str = "</script";
    let lower = entry.to_ascii_lowercase();
    let mut out = String::with_capacity(entry.len());
    let mut from = 0;
    while let Some(at) = lower[from..].find(CLOSE) {
        out.push_str(&entry[from..from + at]);
        out.push_str(r"<\/script");
        from += at + CLOSE.len();
    }
    out.push_str(&entry[from..]);
    out
}

/// The document a view's entry runs in: the kit (the design system's
/// sheet with its tokens and `hs-*` classes, and the Remix Icon font with
/// its `ri-*` classes) and the SDK from this daemon, the host's look, and
/// the entry inlined. The host frames it under the policy `framing`
/// answers. The rule that leaves the page transparent comes before the
/// kit's sheet: a frame painted between that sheet's arrival and a later
/// rule would wear the kit's window background.
fn resource_document(origin: &str, title: &str, entry: &str) -> String {
    let import_map = json!({
        "imports": { "@modelcontextprotocol/ext-apps": format!("{origin}/ui/mcp-apps.js") }
    });
    format!(
        "<!doctype html>\n<html class=\"hs-shell hs-view\"><head><meta charset=\"utf-8\">\n<title>{title}</title>\n<style>html,body{{margin:0;background:transparent}}</style>\n<link rel=\"stylesheet\" href=\"{origin}/ui/ui.css\">\n<link rel=\"stylesheet\" href=\"{origin}/ui/remixicon/remixicon.css\">\n{APPEARANCE}\n<script type=\"importmap\">{import_map}</script>\n</head><body>\n<script type=\"module\">{}</script>\n</body></html>",
        inlined(entry)
    )
}

fn document_answer(html: String) -> Response {
    (
        StatusCode::OK,
        [(header::CONTENT_TYPE, DOCUMENT_TYPE)],
        html,
    )
        .into_response()
}

/// `GET /views/{app}/{view}`: the document a host frames for a view.
pub(crate) async fn document(
    State(views): State<Shared>,
    Path(Named { app, view }): Path<Named>,
    headers: HeaderMap,
) -> Response {
    if view.starts_with("ui://") {
        return match served(&views, &app, &view).await {
            Ok(served) => document_answer(served.html),
            Err(no) => no.into_response(),
        };
    }
    let declared = match declared(&views, &app, &view) {
        Ok(declared) => declared,
        Err(no) => return no.into_response(),
    };
    if declared.entry.starts_with("ui://") {
        return match served(&views, &app, &declared.entry).await {
            Ok(served) => document_answer(served.html),
            Err(no) => no.into_response(),
        };
    }
    let entry = views
        .catalogue
        .dir_of(&app)
        .and_then(|dir| apps::file_under(&dir, &declared.entry));
    let Some(entry) = entry else {
        return refused(
            ErrorCode::NotFound,
            format!("{} has no file {}", declared.manifest.name, declared.entry),
        );
    };
    let host = headers
        .get(header::HOST)
        .and_then(|h| h.to_str().ok())
        .unwrap_or_default();
    document_answer(resource_document(
        &format!("http://{host}"),
        &format!("{}: {}", declared.manifest.name, declared.title),
        &String::from_utf8_lossy(&entry),
    ))
}

/// `GET /views/policy/{app}/{view}`: what a view may reach, for the host
/// that frames it.
pub(crate) async fn policy(
    State(views): State<Shared>,
    Path(Named { app, view }): Path<Named>,
) -> Response {
    match framing(&views, &app, &view).await {
        Ok(framed) => Json(framed.policy).into_response(),
        Err(no) => no.into_response(),
    }
}
