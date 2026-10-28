//! An app's database as its requests carry it: values as JSON, bytes as
//! `{ "$bytes": "<base64>" }`, and what a statement changed.

use indexmap::IndexMap;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;

/// One value of a statement or a row: null, a boolean (stored as 0 or 1),
/// an integer, a real, text, or bytes.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum DbValue {
    Null,
    Bool(bool),
    Integer(i64),
    Real(f64),
    Text(String),
    Bytes {
        #[serde(rename = "$bytes")]
        bytes: String,
    },
}

/// A statement's parameters: in order for `?` and `?N`, or by name for
/// `:name`, `@name` and `$name`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum DbParams {
    Ordered(Vec<DbValue>),
    Named(IndexMap<String, DbValue>),
}

/// What a statement changed: the rows, and the row id it last inserted.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct DbChange {
    pub changes: u64,
    pub last_insert_rowid: i64,
}

/// One statement of a batch.
#[skip_serializing_none]
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct DbStatement {
    pub sql: String,
    pub params: Option<DbParams>,
}
