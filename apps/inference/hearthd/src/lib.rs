//! The inference supervisor as a library: the CLI binary and the Tauri
//! shell both embed the same daemon.

pub mod client;
pub mod contract;
pub mod daemon;
pub mod download;
pub mod engines;
pub mod events;
pub mod fail;
pub mod gguf;
pub mod grants;
pub mod huggingface;
pub mod iroh_srv;
pub mod knocks;
pub mod library;
pub mod link;
pub mod load;
pub mod log;
pub mod paths;
pub mod render;
pub mod router;
pub mod sd;
pub mod server;
pub mod settings;
pub mod state;
pub mod supervise;
pub mod token;
