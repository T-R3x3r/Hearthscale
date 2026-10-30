//! Apps: the manifest read and checked, the consent facts, the catalogue
//! of installed folders and dev-links, the capability bus, settings,
//! projects, readers, the Marketplace's client, the calls a window makes
//! of the apps' tools, the files and links a window opens, the files and
//! assets one app hands another, the triggers that start a backend, the
//! notices the apps showed, and the routes that reach them.

mod agents;
pub mod backends;
pub mod calls;
pub mod capabilities;
pub mod catalogue;
pub mod hands;
mod issues;
mod manifest;
pub mod market;
pub mod mcp;
pub mod notices;
pub mod opens;
mod package;
pub mod projects;
pub mod readers;
mod routes;
pub mod settings;
mod stem;
mod tools;
pub mod triggers;
mod watch;

pub use manifest::{
    connector_server, manifest_kind, parse_manifest, parse_manifest_text, read_manifest,
};
pub use package::{PackageFiles, consent_facts, folder_files, package_problems};
pub use routes::{Apps, file_under, open_routes, path_under, routes};
