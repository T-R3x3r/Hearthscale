//! The helpers the agent harness and the platform share: path
//! containment, atomic writes, short ids and lowercase hex, JavaScript's
//! own words and orders for the files and answers the platform writes,
//! JSON Schema checks worded as the checks of `packages/contract` word
//! them, the one token estimator, and a lock that a panic does not poison.

pub mod addresses;
pub mod edit_match;
pub mod fence;
pub mod files;
pub mod ids;
pub mod js;
pub mod kinds;
pub mod paths;
pub mod schema_text;
pub mod schemas;
pub mod tokens;
pub mod walk;

use std::sync::{Mutex, MutexGuard, PoisonError};

/// The guard of a lock, also after a thread panicked while it held it.
pub fn locked<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}
