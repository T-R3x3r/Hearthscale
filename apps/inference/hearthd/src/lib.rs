//! The inference supervisor as a library: the CLI binary and the Tauri
//! shell both embed the same daemon.

pub mod audio;
pub mod client;
pub mod contract;
pub mod daemon;
pub mod download;
pub mod download_intents;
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
pub mod local_import;
pub mod log;
pub mod managed_python;
pub mod model_identity;
pub mod model_packs;
pub mod model_settings;
pub mod model_tasks;
pub mod music;
pub mod paths;
pub mod render;
pub mod router;
pub mod runtime_catalog;
pub mod sd;
pub mod server;
pub mod settings;
pub mod state;
pub mod supervise;
pub mod token;
pub mod vectors;

pub mod diagnostics;
