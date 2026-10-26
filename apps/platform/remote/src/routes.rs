//! The pairing a computer that is not paired asks for over iroh, and the
//! routes under `/remote` a surface reaches: this computer's endpoint id
//! with the computers paired with it, and the unpairing.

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

use crate::{Remote, computer_name};

type Shared = Arc<Remote>;

/// The most a computer's name may hold.
const NAME_MAX: usize = 64;

/// The routes under `/remote`, for the daemon to nest behind its
/// authentication.
pub fn routes(remote: Shared) -> Router {
    Router::new()
        .route("/", get(state))
        .route("/paired/{endpoint}", delete(unpair))
        .with_state(remote)
}

/// What a computer that is not paired reaches: the pairing, whose card
/// closes when the connection does.
pub(crate) fn pairing(remote: Shared, connection: Connection) -> Router {
    Router::new()
        .route("/pair", post(pair))
        .layer(Extension(connection))
        .with_state(remote)
}

async fn state(State(remote): State<Shared>) -> Response {
    Json(remote.state()).into_response()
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

/// Raises the pairing card on this computer and answers once the person
/// answered it.
async fn pair(
    State(remote): State<Shared>,
    Extension(Peer(peer)): Extension<Peer>,
    Extension(connection): Extension<Connection>,
    body: Bytes,
) -> Response {
    let body = body_of(&body);
    let name = match body.get("name").and_then(Value::as_str).map(str::trim) {
        Some(name) if !name.is_empty() && name.chars().count() <= NAME_MAX => name.to_string(),
        _ => {
            return refused(
                ErrorCode::Invalid,
                format!("name is the computer's name, at most {NAME_MAX} characters"),
            );
        }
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
