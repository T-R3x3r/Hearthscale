//! A yes-or-no question a command asks the person in the terminal, for a
//! card no window answered first.

use std::io::Write;

use contract::session::Ask;
use hyper::Method;
use serde_json::{Value, json};

use super::client::Client;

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

/// Answers a card: a yes takes its `yes` option.
pub async fn answer(client: &Client, ask: &str, allow: bool) -> Result<(), String> {
    let body = if allow {
        json!({ "allow": true, "option": "yes" })
    } else {
        json!({ "allow": false })
    };
    client
        .call::<Value>(Method::POST, &format!("/asks/{ask}"), Some(&body))
        .await
        .map(|_| ())
        .map_err(String::from)
}
