//! Error-code catalog, mirroring `packages/protocol/src/errors.ts`.

use serde::{Deserialize, Serialize};
use std::fmt;

/// Codes valid inside an `inference.error` payload — the ones that travel.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum WireErrorCode {
    #[serde(rename = "DEVICE_OFFLINE")]
    DeviceOffline,
    #[serde(rename = "MODEL_NOT_LOADED")]
    ModelNotLoaded,
    #[serde(rename = "TIMEOUT")]
    Timeout,
    #[serde(rename = "CANCELLED")]
    Cancelled,
    #[serde(rename = "UNAUTHORIZED")]
    Unauthorized,
    #[serde(rename = "INTERNAL")]
    Internal,
}

impl fmt::Display for WireErrorCode {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let s = match self {
            Self::DeviceOffline => "DEVICE_OFFLINE",
            Self::ModelNotLoaded => "MODEL_NOT_LOADED",
            Self::Timeout => "TIMEOUT",
            Self::Cancelled => "CANCELLED",
            Self::Unauthorized => "UNAUTHORIZED",
            Self::Internal => "INTERNAL",
        };
        f.write_str(s)
    }
}

/// Why a received frame could not be turned into a [`Message`](super::Message).
///
/// Per the spec these are **local only** — they are never sent back to the
/// peer, which is exactly what makes a new client hard to debug
/// (`SHORTCUTS.md` §4.3). Log them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ParseErrorCode {
    MalformedMessage,
    UnsupportedVersion,
    UnknownMessageType,
}

impl fmt::Display for ParseErrorCode {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let s = match self {
            Self::MalformedMessage => "MALFORMED_MESSAGE",
            Self::UnsupportedVersion => "UNSUPPORTED_VERSION",
            Self::UnknownMessageType => "UNKNOWN_MESSAGE_TYPE",
        };
        f.write_str(s)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[error("{code}: {detail}")]
pub struct ParseError {
    pub code: ParseErrorCode,
    pub detail: String,
}

impl ParseError {
    pub(crate) fn malformed(detail: impl Into<String>) -> Self {
        Self { code: ParseErrorCode::MalformedMessage, detail: detail.into() }
    }

    pub(crate) fn unsupported_version(detail: impl Into<String>) -> Self {
        Self { code: ParseErrorCode::UnsupportedVersion, detail: detail.into() }
    }

    pub(crate) fn unknown_type(detail: impl Into<String>) -> Self {
        Self { code: ParseErrorCode::UnknownMessageType, detail: detail.into() }
    }
}
