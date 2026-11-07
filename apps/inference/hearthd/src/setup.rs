use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::sync::Arc;

use anyhow::{Context, Result};
use axum::extract::{ConnectInfo, Path, Request, State};
use axum::http::{header, Method, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use tower_http::services::{ServeDir, ServeFile};

use crate::events::LocalEvent;
use crate::fail::fail;
use crate::knocks::Knock;
use crate::server::{error, LinkPage};
use crate::state::SharedState;

#[derive(Clone)]
struct Page {
    state: SharedState,
    turn: Arc<tokio::sync::Mutex<()>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Shown {
    name: String,
    endpoint_id: String,
    linked: bool,
    linking: Option<String>,
    managed: bool,
    asking: Vec<Knock>,
    catalog: Offered,
}

#[derive(Deserialize)]
struct Answer {
    allow: bool,
}

/// The part of the catalogue document the page's model step reads.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Offered {
    models: Vec<crate::contract::CatalogModel>,
    recommendations: crate::contract::Recommendations,
}

#[derive(Deserialize)]
struct Chosen {
    ids: Vec<String>,
}

pub async fn serve(state: SharedState, address: SocketAddr) -> Result<()> {
    let listener = tokio::net::TcpListener::bind(address)
        .await
        .with_context(|| format!("cannot serve the setup page on {address}"))?;
    let folder = crate::paths::setup_dir();
    let files = ServeDir::new(&folder).fallback(ServeFile::new(folder.join("setup.html")));
    let page = Page {
        state,
        turn: Arc::default(),
    };
    let router = Router::new()
        .route("/setup/state", get(shown))
        .route("/setup/link", post(link))
        .route("/setup/requests/{endpoint_id}", post(answer))
        .route("/setup/models", post(models))
        .route("/setup/publishers/{owner}", get(publisher))
        .layer(axum::middleware::from_fn(json_only))
        .with_state(page)
        .fallback_service(files)
        .layer(axum::middleware::from_fn(on_this_network));
    tracing::info!("setup page: http://{address}");
    tokio::spawn(async move {
        axum::serve(
            listener,
            router.into_make_service_with_connect_info::<SocketAddr>(),
        )
        .await
    });
    Ok(())
}

/// With no sign-in, the page answers only this network, by an address or a local name.
async fn on_this_network(
    ConnectInfo(from): ConnectInfo<SocketAddr>,
    req: Request,
    next: Next,
) -> Response {
    let named = req
        .headers()
        .get(header::HOST)
        .and_then(|value| value.to_str().ok())
        .is_some_and(local_name);
    if !(nearby(from.ip()) && named) {
        return (
            StatusCode::FORBIDDEN,
            "Open this page at the Server's address on your network.",
        )
            .into_response();
    }
    next.run(req).await
}

fn nearby(ip: IpAddr) -> bool {
    match ip.to_canonical() {
        IpAddr::V4(ip) => {
            let [first, second, ..] = ip.octets();
            ip.is_loopback()
                || ip.is_private()
                || ip.is_link_local()
                || (first == 100 && second & 0xc0 == 64)
        }
        IpAddr::V6(ip) => ip.is_loopback() || ip.is_unique_local() || ip.is_unicast_link_local(),
    }
}

fn local_name(host: &str) -> bool {
    if let Some(rest) = host.strip_prefix('[') {
        return rest
            .split_once(']')
            .is_some_and(|(ip, _)| ip.parse::<Ipv6Addr>().is_ok());
    }
    let name = host.rsplit_once(':').map_or(host, |(name, _)| name);
    if name.parse::<Ipv4Addr>().is_ok() {
        return true;
    }
    let name = name.trim_end_matches('.').to_ascii_lowercase();
    let labels: Vec<&str> = name.split('.').collect();
    let valid = labels.iter().all(|label| {
        !label.is_empty() && label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    });
    valid
        && (labels.len() == 1
            || name.ends_with(".home.arpa")
            || matches!(
                labels[labels.len() - 1],
                "local" | "lan" | "home" | "internal"
            ))
}

/// A cross-site page cannot send JSON without a preflight, which this listener never answers.
async fn json_only(req: Request, next: Next) -> Response {
    let json = req
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value.starts_with("application/json"));
    if req.method() == Method::POST && !json {
        return error(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            fail("invalid_request", "a change takes a JSON body"),
        );
    }
    next.run(req).await
}

fn set_up() -> Response {
    error(
        StatusCode::CONFLICT,
        fail(
            "invalid_request",
            "This Server is set up. Manage it from Hearthscale.",
        ),
    )
}

fn waiting() -> Vec<Knock> {
    crate::knocks::list()
        .into_iter()
        .filter(|knock| knock.approved.is_none())
        .collect()
}

/// The rows of the first install's offer, with what is on the way, so a page
/// reads how far they have come.
async fn offered(state: &SharedState) -> Offered {
    let document = state.catalog_document().await;
    let ids: Vec<String> = document
        .recommendations
        .first_install
        .iter()
        .map(|offer| offer.id.clone())
        .collect();
    Offered {
        models: document
            .models
            .into_iter()
            .filter(|model| ids.contains(&model.id))
            .collect(),
        recommendations: document.recommendations,
    }
}

async fn shown(State(page): State<Page>) -> Response {
    let managed = crate::link::has_manager();
    let catalog = offered(&page.state).await;
    Json(Shown {
        name: crate::link::hostname(),
        endpoint_id: page.state.key.public().to_string(),
        linked: crate::link::stored_token().is_some(),
        linking: (!managed)
            .then(|| page.state.account.approval_page())
            .flatten(),
        managed,
        asking: if managed { Vec::new() } else { waiting() },
        catalog,
    })
    .into_response()
}

async fn link(State(page): State<Page>) -> Response {
    let _turn = page.turn.lock().await;
    if crate::link::has_manager() {
        return set_up();
    }
    match crate::link::approval(&page.state).await {
        Ok(Some(url)) => Json(LinkPage { url }).into_response(),
        Ok(None) => set_up(),
        Err(e) => error(StatusCode::BAD_GATEWAY, e),
    }
}

/// Starts the downloads a person chose of the offer. The page has no sign-in, so
/// it takes only the offer's own models, and only on a Server that holds no model
/// and is downloading none.
async fn models(State(page): State<Page>, Json(chosen): Json<Chosen>) -> Response {
    let _turn = page.turn.lock().await;
    let state = &page.state;
    let held = state
        .catalog_document()
        .await
        .models
        .into_iter()
        .any(|model| {
            !matches!(
                model.state,
                crate::contract::CatalogModelState::Absent
                    | crate::contract::CatalogModelState::Unavailable
            )
        });
    if held {
        return error(
            StatusCode::CONFLICT,
            fail(
                "invalid_request",
                "This Server has models already. Manage them from Hearthscale.",
            ),
        );
    }
    let first = state.recommended.first_install();
    for id in chosen.ids {
        let offer = first
            .iter()
            .any(|offer| offer.id == id)
            .then(|| state.model(&id))
            .flatten();
        let Some(model) = offer else {
            return error(
                StatusCode::NOT_FOUND,
                fail("model_unknown", format!("no model named {id}")),
            );
        };
        if let Err(e) = state.pull(model).await {
            return error(StatusCode::BAD_REQUEST, e);
        }
    }
    StatusCode::NO_CONTENT.into_response()
}

async fn publisher(State(page): State<Page>, Path(owner): Path<String>) -> Response {
    crate::server::picture_of(&page.state, &owner).await
}

async fn answer(
    State(page): State<Page>,
    Path(endpoint_id): Path<String>,
    Json(answer): Json<Answer>,
) -> Response {
    let _turn = page.turn.lock().await;
    if crate::link::has_manager() {
        return set_up();
    }
    if !waiting()
        .iter()
        .any(|knock| knock.endpoint_id == endpoint_id)
    {
        return error(
            StatusCode::NOT_FOUND,
            fail(
                "invalid_request",
                "This computer does not ask to use this Server.",
            ),
        );
    }
    match crate::knocks::answer(&endpoint_id, answer.allow, answer.allow) {
        Ok(_) => {
            page.state.events.local(LocalEvent::KnocksChanged);
            StatusCode::NO_CONTENT.into_response()
        }
        Err(e) => error(StatusCode::BAD_REQUEST, e),
    }
}
