//! What a route reads from a request: a body that is not JSON is an empty
//! object, and a query value is decoded as a browser's URL search
//! parameters decode it.

use axum::body::Bytes;
use serde_json::{Value, json};

/// The body of a request as JSON, or an empty object when it is none.
pub fn body_of(bytes: &Bytes) -> Value {
    serde_json::from_slice(bytes).unwrap_or_else(|_| json!({}))
}

/// The first value of a query parameter, decoded.
pub fn query_value(query: Option<&str>, name: &str) -> Option<String> {
    url::form_urlencoded::parse(query?.as_bytes())
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.into_owned())
}
