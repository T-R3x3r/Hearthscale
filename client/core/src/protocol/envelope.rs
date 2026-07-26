//! The envelope and its parser, mirroring `packages/protocol/src/envelope.ts`.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use super::errors::ParseError;
use super::messages::{Body, MESSAGE_TYPES, PROTOCOL_VERSION};

/// A fully validated protocol message: `{ v, type, id, payload }`.
///
/// `id` is fresh per message and used only for logging and correlation —
/// request/response correlation goes through `payload.requestId`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Message {
    pub v: u8,
    // Adjacently tagged, so this flattens into the sibling `type` and
    // `payload` keys the wire expects.
    #[serde(flatten)]
    pub body: Body,
    pub id: Uuid,
}

impl Message {
    /// Build a message with a fresh id at the current protocol version.
    pub fn new(body: Body) -> Self {
        Self { v: PROTOCOL_VERSION, body, id: Uuid::new_v4() }
    }

    pub fn type_name(&self) -> &'static str {
        self.body.type_name()
    }

    /// Serialising cannot fail: every `Body` variant is a plain data struct.
    pub fn to_json(&self) -> String {
        serde_json::to_string(self).expect("protocol messages are always serialisable")
    }
}

/// Parse an incoming frame.
///
/// Conformance rule 1: this never panics, on any input. Every failure comes
/// back as a typed [`ParseError`] so the caller can log it and **keep the
/// socket open** — an older broker talking to a newer client, or the reverse,
/// must not be able to disconnect either side by sending something unexpected.
///
/// The staged checks (envelope → version → type → payload) exist so those three
/// failures stay distinguishable; a single `serde_json::from_str::<Message>`
/// would collapse all of them into one opaque error, and the version and type
/// cases are precisely the ones a peer needs told apart from garbage.
pub fn parse_message(input: &str) -> Result<Message, ParseError> {
    let raw: Value = serde_json::from_str(input)
        .map_err(|err| ParseError::malformed(format!("not valid JSON: {err}")))?;

    let object = raw
        .as_object()
        .ok_or_else(|| ParseError::malformed("message is not a JSON object"))?;

    let version = object
        .get("v")
        .and_then(Value::as_u64)
        .ok_or_else(|| ParseError::malformed("missing or invalid envelope field: v"))?;
    if version != u64::from(PROTOCOL_VERSION) {
        return Err(ParseError::unsupported_version(format!(
            "unsupported protocol version {version} (expected {PROTOCOL_VERSION})"
        )));
    }

    let type_name = object
        .get("type")
        .and_then(Value::as_str)
        .ok_or_else(|| ParseError::malformed("missing or invalid envelope field: type"))?;
    if !MESSAGE_TYPES.contains(&type_name) {
        return Err(ParseError::unknown_type(format!("unknown message type \"{type_name}\"")));
    }

    let id = object
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| ParseError::malformed("missing or invalid envelope field: id"))?;
    let id = Uuid::parse_str(id)
        .map_err(|_| ParseError::malformed(format!("envelope id is not a uuid: {id}")))?;

    // Deserialised from the whole envelope: an adjacently tagged enum reads
    // `type`/`payload` and ignores the sibling keys. Unknown *fields* inside
    // the payload are ignored too, which is conformance rule 4.
    let body = Body::deserialize(&raw).map_err(|err| {
        ParseError::malformed(format!("invalid payload for \"{type_name}\": {err}"))
    })?;

    Ok(Message { v: PROTOCOL_VERSION, body, id })
}
