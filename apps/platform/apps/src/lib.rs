//! Apps: the manifest read and checked, the consent facts, the catalogue
//! of installed folders and dev-links, and the routes a surface reads it
//! and links a folder through.

mod agents;
mod capabilities;
pub mod catalogue;
mod issues;
mod manifest;
pub mod mcp;
mod package;
mod routes;
mod stem;
mod tools;

pub use manifest::{is_headless, read_manifest};
pub use routes::routes;
