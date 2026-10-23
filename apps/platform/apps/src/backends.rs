//! What the apps module reaches of the apps' backends: the mounts a
//! backend gets, the one that runs now, the reader calls a backend
//! answers, and the events that start one. The JS host implements it.

use contract::catalogue::{Mount, RunningHost};
use contract::principal::CallContext;
use ports::{CancellationToken, async_trait};
use serde_json::Value;

#[async_trait]
pub trait Backends: Send + Sync {
    /// The mounts an app's backend gets now: its data folder and the
    /// folders and files the person granted it.
    fn mounts_of(&self, app: &str) -> Vec<Mount>;
    /// The backend of an app that runs now, with the instance a call binds
    /// to; none while it is stopped.
    fn running(&self, app: &str) -> Option<(RunningHost, String)>;
    /// Starts an app's backend when it is not up, answering its instance.
    async fn instance_of(&self, app: &str) -> Result<String, String>;
    /// Tells an app's backend an event, starting the backend when it is
    /// not up.
    fn deliver(&self, app: &str, name: &str, data: Value);
    /// One file read through a format an app's backend registered, as a
    /// call that changes nothing and reaches nowhere; the bytes come in
    /// base64.
    async fn read(
        &self,
        app: &str,
        format: &str,
        name: &str,
        bytes: &str,
        context: &CallContext,
        signal: CancellationToken,
    ) -> Result<String, String>;
}
