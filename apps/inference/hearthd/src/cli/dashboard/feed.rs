//! What the dashboard shows, read from the daemon every second, and at
//! once after each action.

use std::sync::Arc;
use std::time::Duration;

use anyhow::Result;
use serde_json::Value;
use tokio::sync::{mpsc, Notify};

use hearthd::client;

use crate::cli::get;

pub struct Snapshot {
    pub host: Value,
    pub models: Value,
    pub runtimes: Value,
    pub plans: Value,
    pub knocks: Value,
    pub grants: Value,
    pub peers: Value,
    pub account: Value,
    pub token: Value,
    /// The log entries written since the reading before.
    pub logs: Vec<Value>,
}

pub enum Feed {
    Read(Box<Snapshot>),
    /// A reading failed while the Server still answers.
    Failed(String),
    /// The Server no longer answers.
    Gone,
}

/// Reads until the dashboard stops listening or the Server goes away.
/// `now` cuts the wait short.
pub fn spawn(feed: mpsc::Sender<Feed>, now: Arc<Notify>) -> tokio::task::JoinHandle<()> {
    tokio::spawn(async move {
        let mut cursor = 0;
        loop {
            let next = match read(&mut cursor).await {
                Ok(snapshot) => Feed::Read(Box::new(snapshot)),
                Err(error) => match client::running().await {
                    Ok(true) => Feed::Failed(format!("{error:#}")),
                    _ => Feed::Gone,
                },
            };
            let gone = matches!(next, Feed::Gone);
            if feed.send(next).await.is_err() || gone {
                return;
            }
            tokio::select! {
                () = tokio::time::sleep(Duration::from_secs(1)) => {}
                () = now.notified() => {}
            }
        }
    })
}

async fn read(cursor: &mut u64) -> Result<Snapshot> {
    let logs_after = format!("/local/logs?after={cursor}");
    let (host, models, runtimes, plans, knocks, grants, peers, account, token, logs) = tokio::try_join!(
        get("/local/host"),
        get("/control/models"),
        get("/local/engines"),
        get("/local/plans"),
        get("/local/knocks"),
        get("/local/grants"),
        get("/local/peers"),
        get("/local/account"),
        get("/local/hf-token"),
        get(&logs_after),
    )?;
    *cursor = logs["cursor"].as_u64().unwrap_or(*cursor);
    Ok(Snapshot {
        host,
        models,
        runtimes,
        plans,
        knocks,
        grants,
        peers,
        account,
        token,
        logs: logs["entries"].as_array().cloned().unwrap_or_default(),
    })
}
