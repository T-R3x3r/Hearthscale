//! The JS host of the platform: app backends and `exec` programs in V8
//! isolates, all inside one worker process the daemon starts in the fence
//! (`worker/`, the `hearthscale-jshost` program). This crate is the
//! daemon's side: the worker process and its isolates, the backends'
//! lifecycle, the methods their channels serve, and the tool port that
//! sends an app's tool calls to its backend.

mod backends;
pub mod cells;
pub mod channel;
mod deadline;
mod exec;
pub mod hosts;
pub mod surface;
pub mod tools;
pub mod wire;
pub mod worker;
