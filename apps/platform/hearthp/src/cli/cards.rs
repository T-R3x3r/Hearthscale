//! `hearthscale cards`: the cards open on the daemon, each with the
//! options it offers, and the answer to one: one of its options, or no.

use std::process::ExitCode;

use contract::session::{Ask, AskFacts};
use hyper::Method;
use serde_json::{Value, json};

use super::Outcome;
use super::attach::{Target, with_daemon};
use super::authority::card_words;
use super::terminal::printable;

/// What a card is about, as one short line: its command, path, tool,
/// question or computer.
fn about(facts: &AskFacts) -> Option<&str> {
    facts
        .command
        .as_deref()
        .or(facts.path.as_deref())
        .or(facts.question.as_deref())
        .or(facts.computer.as_deref())
        .or(facts.title.as_deref())
        .or(facts.tool.as_deref())
}

pub async fn cards(target: Target, words: Vec<String>) -> Outcome {
    with_daemon(&target, |client, _| async move {
        match words.as_slice() {
            [] => {
                let open: Vec<Ask> = client.call(Method::GET, "/asks", None).await?;
                if open.is_empty() {
                    println!("no card is open");
                }
                for ask in open {
                    let about = about(&ask.facts)
                        .map(|a| format!(": {}", printable(a)))
                        .unwrap_or_default();
                    println!("{} {}{about}", ask.id, card_words(&ask.kind));
                    for option in &ask.options {
                        println!("  {} {}", option.id, printable(&option.label));
                    }
                }
                Ok(ExitCode::SUCCESS)
            }
            [id, answer] => {
                let body = if answer == "no" {
                    json!({ "allow": false })
                } else {
                    json!({ "allow": true, "option": answer })
                };
                client
                    .call::<Value>(Method::POST, &format!("/asks/{id}"), Some(&body))
                    .await?;
                println!("answered");
                Ok(ExitCode::SUCCESS)
            }
            _ => Err("usage: hearthscale cards [<card> <option>|no]".into()),
        }
    })
    .await
}
