//! The JS host of the platform: app backends, `exec` programs and bundled
//! MCP servers in V8 isolates, all inside one worker process the daemon
//! starts in the fence (`worker/`, the `hearthscale-jshost` program). This
//! crate is the daemon's side: the worker process and its isolates, the
//! backends' lifecycle, the methods their channels serve, the tool port
//! that sends an app's tool calls to its backend, and the servers with
//! the files, modules and network they reach.

pub mod accounts;
mod backends;
pub mod cells;
pub mod channel;
pub mod db;
mod deadline;
mod exec;
pub mod hosts;
pub mod logins;
pub mod servers;
pub mod surface;
pub mod tools;
pub mod wire;
pub mod worker;
