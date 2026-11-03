use std::net::SocketAddr;

use anyhow::{Context, Result};
use axum::extract::{Path, Request, State};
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
use crate::server::error;
use crate::state::SharedState;

#[derive(Clone)]
struct Page {
    state: SharedState,
    endpoint_id: String,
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
}

#[derive(Serialize)]
struct LinkPage {
    url: String,
}

#[derive(Deserialize)]
struct Answer {
    allow: bool,
}

pub async fn serve(state: SharedState, endpoint_id: String, address: SocketAddr) -> Result<()> {
    let listener = tokio::net::TcpListener::bind(address)
        .await
        .with_context(|| format!("cannot serve the setup page on {address}"))?;
    let folder = crate::paths::bundle_root().join("setup");
    let files = ServeDir::new(&folder).fallback(ServeFile::new(folder.join("setup.html")));
    let router = Router::new()
        .route("/setup/state", get(shown))
        .route("/setup/link", post(link))
        .route("/setup/requests/{endpoint_id}", post(answer))
        .layer(axum::middleware::from_fn(json_only))
        .with_state(Page { state, endpoint_id })
        .fallback_service(files);
    tracing::info!("setup page: http://{address}");
    tokio::spawn(async move { axum::serve(listener, router).await });
    Ok(())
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

async fn shown(State(page): State<Page>) -> Response {
    let managed = crate::link::has_manager();
    let asking = if managed {
        Vec::new()
    } else {
        crate::knocks::list()
            .into_iter()
            .filter(|knock| knock.approved.is_none())
            .collect()
    };
    Json(Shown {
        name: crate::link::hostname(),
        endpoint_id: page.endpoint_id,
        linked: crate::link::stored_token().is_some(),
        linking: page.state.account.approval_page(),
        managed,
        asking,
    })
    .into_response()
}

async fn link(State(page): State<Page>) -> Response {
    if crate::link::has_manager() {
        return set_up();
    }
    match crate::link::approval(&page.state).await {
        Ok(Some(url)) => Json(LinkPage { url }).into_response(),
        Ok(None) => set_up(),
        Err(e) => error(StatusCode::BAD_GATEWAY, e),
    }
}

async fn answer(
    State(page): State<Page>,
    Path(endpoint_id): Path<String>,
    Json(answer): Json<Answer>,
) -> Response {
    if crate::link::has_manager() {
        return set_up();
    }
    match crate::knocks::answer(&endpoint_id, answer.allow, answer.allow) {
        Ok(_) => {
            page.state.events.local(LocalEvent::KnocksChanged);
            StatusCode::NO_CONTENT.into_response()
        }
        Err(e) => error(StatusCode::BAD_REQUEST, e),
    }
}
