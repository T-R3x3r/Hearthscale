//! The pairing a computer that is not paired asks for over iroh, and the
//! routes under `/remote` a surface reaches: the switch, this computer's
//! endpoint id with the computers paired with it, and the unpairing.

use std::sync::Arc;

use authority::http::{body_of, fault, refused};
use authority::principals::Peer;
use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post};
use axum::{Extension, Json, Router};
use contract::principal::PrincipalRef;
use contract::remote::{PairAnswer, PairedComputer};
use contract::session::{AskFacts, AskKind, AskOption, CoreAskKind};
use contract::surface::ErrorCode;
use iroh::endpoint::Connection;
use ports::policy::OutsideCard;
use serde_json::Value;
use store::clock::now_iso;
use tokio_util::sync::CancellationToken;
use unicode_general_category::{GeneralCategory, get_general_category};

use crate::{Remote, computer_name};

type Shared = Arc<Remote>;

/// The most a computer's name may hold.
const NAME_MAX: usize = 64;

/// The routes under `/remote`, for the daemon to nest behind its
/// authentication.
pub fn routes(remote: Shared) -> Router {
    Router::new()
        .route("/", get(state).put(switch))
        .route("/paired/{endpoint}", delete(unpair))
        .with_state(remote)
}

/// What a computer that is not paired reaches: the pairing, whose card
/// closes when the connection does, and a refusal of every other request.
pub(crate) fn pairing(remote: Shared, connection: Connection) -> Router {
    Router::new()
        .route("/pair", post(pair))
        .fallback(not_paired)
        .layer(Extension(connection))
        .with_state(remote)
}

/// The words a computer that is not paired is refused with.
pub(crate) fn not_paired_words() -> String {
    format!(
        "{} does not list this computer among its paired computers",
        computer_name()
    )
}

async fn not_paired() -> Response {
    refused(ErrorCode::Unauthorized, not_paired_words())
}

async fn state(State(remote): State<Shared>) -> Response {
    Json(remote.state().await).into_response()
}

/// `PUT /remote` with `{ "on": bool }`.
async fn switch(State(remote): State<Shared>, body: Bytes) -> Response {
    let Some(on) = body_of(&body).get("on").and_then(Value::as_bool) else {
        return refused(ErrorCode::Invalid, "\"on\" is true or false");
    };
    match remote.set_on(on).await {
        Ok(()) => Json(remote.state().await).into_response(),
        Err(why) => fault(why),
    }
}

async fn unpair(State(remote): State<Shared>, Path(endpoint): Path<String>) -> Response {
    match remote.unpair(&endpoint) {
        Ok(true) => StatusCode::NO_CONTENT.into_response(),
        Ok(false) => refused(
            ErrorCode::NotFound,
            format!("no computer {endpoint} is paired"),
        ),
        Err(why) => fault(why),
    }
}

/// A computer that is paired already asks again: the answer is the same,
/// and no card is raised.
pub(crate) async fn paired() -> Response {
    Json(PairAnswer {
        name: computer_name(),
    })
    .into_response()
}

/// A computer's name as the card shows it: words with no control or
/// format character, which could hide or reorder what the card says.
fn shown(name: &str) -> bool {
    !name.is_empty()
        && name.chars().count() <= NAME_MAX
        && !name
            .chars()
            .any(|c| c.is_control() || get_general_category(c) == GeneralCategory::Format)
}

/// Raises the pairing card on this computer and answers once the person
/// answered it; one card of a computer at a time.
async fn pair(
    State(remote): State<Shared>,
    Extension(Peer(peer)): Extension<Peer>,
    Extension(connection): Extension<Connection>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let name = match body.get("name").and_then(Value::as_str).map(str::trim) {
        Some(name) if shown(name) => name.to_string(),
        _ => {
            return refused(
                ErrorCode::Invalid,
                format!(
                    "name is the computer's name: at most {NAME_MAX} characters, none of them a control or format character"
                ),
            );
        }
    };
    let _asking = match remote.ask(&peer) {
        Ok(asking) => asking,
        Err(words) => return refused(ErrorCode::Busy, words),
    };
    let signal = CancellationToken::new();
    let closed = signal.clone();
    let watched = tokio::spawn(async move {
        connection.closed().await;
        closed.cancel();
    });
    let resolution = remote
        .options
        .asks
        .ask_outside(OutsideCard {
            kind: AskKind::Core(CoreAskKind::Pair),
            principal: PrincipalRef::Core,
            chain: Vec::new(),
            facts: AskFacts {
                computer: Some(name.clone()),
                endpoint_id: Some(peer.clone()),
                ..AskFacts::default()
            },
            options: vec![AskOption {
                id: "yes".into(),
                label: "Pair".into(),
                pick: None,
                grant: None,
            }],
            deadline: None,
            signal,
        })
        .await;
    watched.abort();
    if !resolution.allow {
        return refused(
            ErrorCode::Refused,
            "the pairing was not confirmed on that computer",
        );
    }
    let computer = PairedComputer {
        endpoint_id: peer,
        name,
        paired_at: now_iso(),
    };
    if let Err(why) = remote.pair(computer) {
        return fault(why);
    }
    (
        StatusCode::CREATED,
        Json(PairAnswer {
            name: computer_name(),
        }),
    )
        .into_response()
}
