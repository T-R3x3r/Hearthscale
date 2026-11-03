//! What the dashboard shows, read again whenever the daemon's event
//! streams say something changed, every few seconds besides, and at once
//! after each action.

use std::sync::Arc;
use std::time::Duration;

use anyhow::Result;
use futures_util::StreamExt;
use tokio::sync::{mpsc, Notify};

use hearthd::client;
use hearthd::contract::ModelCatalog;
use hearthd::diagnostics::{Entry, Page};
use hearthd::knocks::Knock;
use hearthd::server::{Account, Connection, Host, Plans, Runtimes, TokenHeld};

use crate::cli::get;

/// How long the dashboard goes without reading while the streams are
/// quiet.
const QUIET: Duration = Duration::from_secs(3);

pub struct Snapshot {
    pub host: Host,
    pub models: ModelCatalog,
    pub runtimes: Runtimes,
    pub plans: Plans,
    pub knocks: Vec<Knock>,
    pub surfaces: Vec<hearthd::server::SurfaceRow>,
    pub peers: Vec<Connection>,
    pub account: Account,
    pub token: TokenHeld,
    pub update: hearthd::server_update::Shown,
    /// The log entries written since the reading before.
    pub logs: Vec<Entry>,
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
        let streams = futures_util::future::join(
            follow("/control/events", &now),
            follow("/local/events", &now),
        );
        let reading = async {
            let mut cursor = 0;
            loop {
                let next = match read(&mut cursor).await {
                    Ok(snapshot) => Feed::Read(Box::new(snapshot)),
                    Err(error) => match client::running().await {
                        Ok(false) => Feed::Gone,
                        Ok(true) => Feed::Failed(format!("{error:#}")),
                        Err(error) => Feed::Failed(format!("{error:#}")),
                    },
                };
                let gone = matches!(next, Feed::Gone);
                if feed.send(next).await.is_err() || gone {
                    return;
                }
                tokio::select! {
                    () = tokio::time::sleep(QUIET) => {}
                    () = now.notified() => {}
                }
            }
        };
        tokio::select! {
            () = reading => {}
            _ = streams => {}
        }
    })
}

/// Follows one of the daemon's event streams, waking the reader when the
/// stream opens and on every event it carries, and opens it again when it
/// ends.
async fn follow(path: &str, changed: &Notify) {
    loop {
        if let Ok(stream) = client::loopback_stream(path).await {
            changed.notify_one();
            let mut stream = std::pin::pin!(stream);
            let mut buffer = Vec::new();
            while let Some(Ok(chunk)) = stream.next().await {
                buffer.extend_from_slice(&chunk);
                while let Some(cut) = buffer.windows(2).position(|pair| pair == b"\n\n") {
                    if buffer.starts_with(b"data: ") {
                        changed.notify_one();
                    }
                    buffer.drain(..cut + 2);
                }
            }
        }
        tokio::time::sleep(Duration::from_secs(2)).await;
    }
}

async fn read(cursor: &mut u64) -> Result<Snapshot> {
    let logs_after = format!("/local/logs?after={cursor}");
    let (host, models, runtimes, plans, knocks, surfaces, peers, account, token, update, logs) = tokio::try_join!(
        get("/local/host"),
        get("/control/models"),
        get("/local/engines"),
        get("/local/plans"),
        get("/local/knocks"),
        get("/local/surfaces"),
        get("/local/peers"),
        get("/local/account"),
        get("/local/hf-token"),
        get("/local/server-update"),
        get::<Page>(&logs_after),
    )?;
    *cursor = logs.cursor;
    Ok(Snapshot {
        host,
        models,
        runtimes,
        plans,
        knocks,
        surfaces,
        peers,
        account,
        token,
        update,
        logs: logs.entries,
    })
}
