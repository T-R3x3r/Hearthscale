//! What a command shows and asks in the person's terminal: a line of text
//! others wrote, with its control characters escaped, and a yes-or-no
//! question for a card no window answered first.

use std::io::Write;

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

/// Prints the question and reads one line; answers whether it says yes.
pub async fn confirm(question: String) -> bool {
    let mut out = std::io::stdout();
    let _ = out.write_all(question.as_bytes());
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
