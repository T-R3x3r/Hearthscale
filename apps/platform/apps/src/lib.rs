//! Apps: the manifest read and checked, the consent facts, the catalogue
//! of installed folders and dev-links, the capability bus, settings,
//! projects, readers, the Marketplace's client, the calls a window makes
//! of the apps' tools, the files and links a window opens, and the routes
//! that reach them.

mod agents;
pub mod backends;
pub mod calls;
pub mod capabilities;
pub mod catalogue;
mod issues;
mod manifest;
pub mod market;
pub mod mcp;
pub mod opens;
mod package;
pub mod projects;
pub mod readers;
mod routes;
pub mod settings;
mod stem;
mod tools;
mod watch;

pub use manifest::{is_headless, read_manifest};
pub use package::tool_fact;
pub use routes::{Apps, file_under, open_routes, routes};
