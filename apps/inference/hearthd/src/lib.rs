//! The inference supervisor as a library: the CLI binary and the Tauri
//! shell both embed the same daemon.

pub mod client;
pub mod contract;
pub mod daemon;
pub mod download;
pub mod engine;
pub mod engines;
pub mod fail;
pub mod grants;
pub mod iroh_srv;
pub mod link;
pub mod manifest;
pub mod paths;
pub mod probe;
pub mod sd;
pub mod server;
pub mod state;
