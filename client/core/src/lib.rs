//! Hearth — the device side of Hearthscale.
//!
//! All daemon logic lives here so the Tauri shell (`client/app`) can stay a
//! thin tray + onboarding webview over it. The pieces, in dependency order:
//!
//! - [`protocol`] — the wire format, mirroring `packages/protocol`
//! - [`hardware`] — what this Mac is, in the shape `device.hello` needs
//! - [`catalog`] — which model to recommend for that hardware
//! - [`download`] — fetching it, resumably and verified
//! - [`engine`] — supervising `llama-server` and streaming from it
//! - [`pairing`] — the HTTPS device-code exchange
//! - [`link`] — the persistent broker socket
//! - [`daemon`] — the state machine that ties them together
//!
//! Platform differences live behind two traits — [`hardware::HardwareProbe`]
//! and [`storage::TokenStore`] — plus per-platform internals in [`singleton`]
//! and [`engine`]. [`system_store`] and [`system_probe`] pick the platform's
//! real implementations, in one place, for every binary that embeds this
//! crate.

pub mod agent;
pub mod backoff;
pub mod catalog;
pub mod config;
pub mod daemon;
pub mod download;
pub mod engine;
pub mod hardware;
pub mod link;
pub mod pairing;
pub mod protocol;
pub mod singleton;
pub mod storage;

pub use config::Config;
pub use daemon::{Daemon, DaemonEvent, DaemonState, Outcome};
pub use hardware::system_probe;
pub use storage::system_store;
