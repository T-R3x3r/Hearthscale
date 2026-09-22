//! The dashboard a bare `hearthd` opens in a terminal: the Server on one
//! screen that keeps itself current, and the verbs' actions on the keys.
//! It reads and acts through the local plane, as every verb does. Where
//! no Server runs, it starts one in this process, which stops when the
//! dashboard closes.

use std::io::stdout;
use std::sync::Arc;
use std::time::Duration;

use anyhow::{bail, Result};
use crossterm::event::{DisableBracketedPaste, EnableBracketedPaste, EventStream};
use crossterm::execute;
use futures_util::StreamExt;
use ratatui::DefaultTerminal;
use tokio::sync::{mpsc, Notify};

use hearthd::{client, daemon};

use super::out;

mod app;
mod draw;
mod feed;

use app::App;
use feed::Feed;

pub async fn run() -> Result<()> {
    if !out::interactive() {
        bail!("The dashboard needs a terminal. Serve with `hearthd run`; `hearthd --help` lists every command.");
    }
    let owned = if client::running().await? {
        None
    } else {
        super::starting();
        hearthd::log::init(false)?;
        Some(daemon::start().await?)
    };
    let closed = show(owned.as_ref()).await;
    if let Some(daemon) = owned {
        println!("Stopping the Server…");
        daemon.shutdown().await;
    }
    if let Some(reason) = closed? {
        println!("{reason}");
    }
    Ok(())
}

/// The terminal, given over to the dashboard and given back as it was.
/// Answers why the dashboard closed where the Server went away.
async fn show(owned: Option<&daemon::Daemon>) -> Result<Option<&'static str>> {
    let mut terminal = ratatui::try_init()?;
    execute!(stdout(), EnableBracketedPaste)?;
    let closed = session(&mut terminal, owned).await;
    let pasting = execute!(stdout(), DisableBracketedPaste);
    ratatui::restore();
    pasting?;
    closed
}

async fn session(
    terminal: &mut DefaultTerminal,
    owned: Option<&daemon::Daemon>,
) -> Result<Option<&'static str>> {
    let refresh = Arc::new(Notify::new());
    let (feed_tx, mut feed) = mpsc::channel(1);
    let reader = feed::spawn(feed_tx, refresh.clone());
    let (replies_tx, mut replies) = mpsc::unbounded_channel();
    let mut app = App::new(owned.is_some(), replies_tx, refresh);
    let mut keys = EventStream::new();
    let mut tick = tokio::time::interval(Duration::from_millis(200));
    let stopped = async {
        match owned {
            Some(daemon) => daemon.state.quit.notified().await,
            None => std::future::pending().await,
        }
    };
    tokio::pin!(stopped);
    let closed = loop {
        terminal.draw(|frame| draw::frame(frame, &mut app))?;
        tokio::select! {
            event = keys.next() => match event {
                Some(event) => app.event(event?),
                None => break None,
            },
            read = feed.recv() => match read {
                Some(Feed::Read(snapshot)) => app.read(*snapshot),
                Some(Feed::Failed(error)) => app.failed(error),
                Some(Feed::Gone) | None => break Some("The Server stopped."),
            },
            Some((job, outcome)) = replies.recv() => app.reply(job, outcome),
            () = &mut stopped => break Some("The Server stopped."),
            _ = tick.tick() => {}
        }
        if app.closing {
            break None;
        }
    };
    reader.abort();
    Ok(closed)
}
