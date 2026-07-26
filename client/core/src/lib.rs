//! Hearth — the device side of Hearthscale.
//!
//! All daemon logic lives here so the Tauri shell (`client/macos`) can stay a
//! thin tray + onboarding webview over it.

pub mod catalog;
pub mod download;
pub mod engine;
pub mod hardware;
pub mod pairing;
pub mod protocol;
pub mod storage;
