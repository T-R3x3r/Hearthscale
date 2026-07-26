//! Hearth — the device side of Hearthscale.
//!
//! All daemon logic lives here so the Tauri shell (`client/macos`) can stay a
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
//! Only [`hardware`] and [`storage::KeychainStore`] are macOS-specific, and
//! both sit behind traits.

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
