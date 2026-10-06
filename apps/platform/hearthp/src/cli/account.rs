//! `hearthscale account [link|unlink|cancel]`: the link state and the
//! account's computers; `link` prints the approval address and waits for
//! the approval; `cancel` stops a link in flight; `unlink` revokes this
//! computer's row.

use std::path::PathBuf;
use std::process::ExitCode;
use std::time::Duration;

use contract::account::{AccountDirectory, AccountState};
use hyper::Method;
use serde_json::Value;

use super::Outcome;
use super::attach::with_daemon;
use super::model::word;

/// How often a link in flight is read again.
const POLL: Duration = Duration::from_secs(2);

#[derive(serde::Deserialize)]
struct Linking {
    linking: String,
}

pub async fn account(data_root: PathBuf, verb: Option<String>) -> Outcome {
    with_daemon(&data_root, |client, _| async move {
        match verb.as_deref() {
            None => {
                let state: AccountState = client.call(Method::GET, "/account", None).await?;
                let shown = if state.linked {
                    "linked".to_string()
                } else {
                    match state.linking.as_deref().filter(|l| !l.is_empty()) {
                        Some(linking) => format!("approval pending at {linking}"),
                        None => "not linked".into(),
                    }
                };
                println!("{}: {shown}", state.origin);
                if !state.linked {
                    return Ok(ExitCode::SUCCESS);
                }
                let directory: AccountDirectory =
                    client.call(Method::GET, "/account/directory", None).await?;
                println!("account {}", directory.account.name);
                for device in &directory.devices {
                    println!(
                        "  {}: {}, endpoint {}",
                        device.name,
                        word(&device.kind),
                        device.endpoint_id
                    );
                }
                Ok(ExitCode::SUCCESS)
            }
            Some("link") => {
                let started: Linking = client.call(Method::POST, "/account/link", None).await?;
                println!("approve this computer at {}", started.linking);
                println!(
                    "waiting for the approval; press Ctrl-C to keep waiting in the background"
                );
                loop {
                    tokio::time::sleep(POLL).await;
                    let state: AccountState = client.call(Method::GET, "/account", None).await?;
                    if state.linked {
                        println!("linked");
                        return Ok(ExitCode::SUCCESS);
                    }
                    if state.linking.as_deref().is_none_or(str::is_empty) {
                        println!("the link ended before it was approved");
                        return Ok(ExitCode::FAILURE);
                    }
                }
            }
            Some("cancel") => {
                client
                    .call::<Value>(Method::DELETE, "/account/link", None)
                    .await?;
                println!("the link was cancelled");
                Ok(ExitCode::SUCCESS)
            }
            Some("unlink") => {
                client
                    .call::<Value>(Method::POST, "/account/unlink", None)
                    .await?;
                println!("unlinked");
                Ok(ExitCode::SUCCESS)
            }
            Some(_) => Err("usage: hearthscale account [link | unlink | cancel]".into()),
        }
    })
    .await
}
