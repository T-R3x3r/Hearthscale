//! How a route answers and reads: a refusal answers the one error body
//! with the status its code names, a fault answers 500 in words, and a
//! request's body that is not JSON reads as `{}`.

use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use contract::surface::{ErrorBody, ErrorCode};
use serde_json::{Value, json};

use crate::Error;
use crate::principals::Refusal;

impl IntoResponse for Refusal {
    fn into_response(self) -> Response {
        let status = match self.code {
            ErrorCode::Unauthorized => StatusCode::UNAUTHORIZED,
            ErrorCode::Scope | ErrorCode::Refused | ErrorCode::CapabilityDenied => {
                StatusCode::FORBIDDEN
            }
            ErrorCode::NotFound => StatusCode::NOT_FOUND,
            ErrorCode::Invalid => StatusCode::BAD_REQUEST,
            ErrorCode::Busy
            | ErrorCode::StorageFull
            | ErrorCode::StaleLeaf
            | ErrorCode::TurnRunning
            | ErrorCode::CallSettled
            | ErrorCode::TerminalBound => StatusCode::CONFLICT,
            ErrorCode::Unavailable => StatusCode::SERVICE_UNAVAILABLE,
        };
        let body = ErrorBody {
            error: self.code,
            message: self.message,
        };
        (status, Json(body)).into_response()
    }
}

impl IntoResponse for Error {
    fn into_response(self) -> Response {
        match self {
            Error::Refused(refusal) => refusal.into_response(),
            Error::Failed(message) => {
                let body = ErrorBody {
                    error: ErrorCode::Refused,
                    message,
                };
                (StatusCode::INTERNAL_SERVER_ERROR, Json(body)).into_response()
            }
        }
    }
}

/// A refusal with its code and words, answered.
pub fn refused(code: ErrorCode, message: impl Into<String>) -> Response {
    Refusal::new(code, message).into_response()
}

/// A fault no refusal foresaw, answered.
pub fn fault(message: impl std::fmt::Display) -> Response {
    Error::Failed(message.to_string()).into_response()
}

/// A request's body as JSON; one that does not parse reads as `{}`.
pub fn body_of(bytes: &[u8]) -> Value {
    serde_json::from_slice(bytes).unwrap_or_else(|_| json!({}))
}
