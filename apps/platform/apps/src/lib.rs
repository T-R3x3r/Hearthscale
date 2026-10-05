//! Apps: the manifest read and checked, the consent facts, the catalogue
//! of installed folders and dev-links, and the routes a surface reads it
//! and links a folder through.

pub mod catalogue;
mod issues;
mod js;
mod manifest;
mod package;
mod routes;
mod schemas;

pub use routes::routes;
