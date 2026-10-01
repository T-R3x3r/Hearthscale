//! Apps: the manifest read and checked, the consent facts, the catalogue
//! of installed folders and dev-links, and the routes a surface reads it
//! and links a folder through.

pub mod catalogue;
mod issues;
mod js;
pub mod manifest;
pub mod package;
mod routes;
mod schemas;

use contract::app::AppState;

pub use routes::routes;

/// What the catalogue tells the windows.
#[derive(Debug, Clone, PartialEq)]
pub enum AppsEvent {
    /// An app's state or availability moved; `reason` says why it is not
    /// usable.
    AppChanged {
        id: String,
        state: AppState,
        available: bool,
        reason: Option<String>,
    },
    /// A grant was added.
    GrantChanged,
}
