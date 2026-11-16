//! The session API's wire vocabulary the platform's crates read and write:
//! the Rust types own each shape, and the JSON Schema documents and the
//! TypeScript types are generated from them.

pub mod account;
pub mod accounts;
pub mod app;
pub mod asset;
pub mod authority;
pub mod backend;
pub mod catalogue;
pub mod connectors;
pub mod consent;
pub mod db;
pub mod events;
pub mod files;
pub mod harness;
pub mod index;
pub mod manifest;
pub mod model_api;
pub mod models;
pub mod names;
pub mod peers;
pub mod principal;
pub mod relay;
pub mod remote;
pub mod schema;
pub mod sensors;
pub mod session;
pub mod surface;
pub mod views;

/// The session API major.
pub const PLATFORM_API: u32 = 3;
