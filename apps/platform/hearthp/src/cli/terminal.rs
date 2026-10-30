//! What a command shows and asks in the person's terminal: a line of text
//! others wrote, with its control characters escaped, and a yes-or-no
//! question for a card no window answered first.

use std::io::{IsTerminal, Write};

use contract::session::Ask;
use hyper::Method;
use serde_json::{Value, json};

use super::client::Client;

/// A line with each control character escaped, so an escape sequence that
/// an app or a view wrote into it does not act on the terminal.
pub fn printable(line: &str) -> String {
    line.chars()
        .map(|c| {
            if c.is_control() {
                c.escape_default().to_string()
            } else {
                c.to_string()
            }
        })
        .collect()
}

/// Asks the question of a card in the terminal and reads one line;
/// answers whether it says yes. With no terminal on standard input it
/// reads nothing and never answers: it says that the card waits for a
/// window, which answers it.
pub async fn confirm(question: &str) -> bool {
    let mut out = std::io::stdout();
    if !std::io::stdin().is_terminal() {
        let _ = writeln!(out, "{question} Answer its card in a window.");
        let _ = out.flush();
        return std::future::pending().await;
    }
    let _ = write!(out, "{question} [y/N] ");
    let _ = out.flush();
    let line = tokio::task::spawn_blocking(|| {
        let mut line = String::new();
        std::io::stdin().read_line(&mut line).map(|_| line)
    })
    .await;
    let answer = match line {
        Ok(Ok(line)) => line.trim().to_lowercase(),
        _ => String::new(),
    };
    answer == "y" || answer == "yes"
}

/// The card the daemon holds now that a test picks, if any.
pub async fn open_card(client: &Client, pick: impl Fn(&Ask) -> bool) -> Option<Ask> {
    let asks: Vec<Ask> = client.call(Method::GET, "/asks", None).await.ok()?;
    asks.into_iter().find(|ask| pick(ask))
}

/// Answers a card with one of its options, or refuses it with none.
pub async fn answer(client: &Client, ask: &str, option: Option<&str>) -> Result<(), String> {
    let body = match option {
        Some(option) => json!({ "allow": true, "option": option }),
        None => json!({ "allow": false }),
    };
    client
        .call::<Value>(Method::POST, &format!("/asks/{ask}"), Some(&body))
        .await
        .map(|_| ())
        .map_err(String::from)
}
