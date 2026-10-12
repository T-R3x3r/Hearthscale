//! Usage data: whether this Server shares it, and while it does, the
//! events not sent yet and the next weekly report; and what it sent. Each
//! is printed exactly as it leaves.

use anyhow::Result;
use clap::Subcommand;
use serde_json::json;

use hearthd::telemetry::TelemetryState;

use super::out;
use super::{ask, get, print_json};

#[derive(Subcommand)]
pub enum Command {
    /// Share this Server's usage data.
    On,
    /// Stop sharing this Server's usage data, and delete the events not sent
    /// yet.
    Off,
    /// Print the events and the weekly reports this Server sent, as JSON.
    Sent,
}

pub async fn run(command: Option<Command>) -> Result<()> {
    match command {
        None => {
            let telemetry: TelemetryState = get("/local/telemetry").await?;
            println!(
                "{}",
                if telemetry.sharing {
                    "Sharing usage data is on. This Server sends what is below."
                } else {
                    "Sharing usage data is off. This Server sends nothing; `hearthd telemetry on` turns it on."
                }
            );
            println!(
                "{}",
                out::dim(&format!("Server id {}", telemetry.server_id))
            );
            if !telemetry.sharing {
                return Ok(());
            }
            println!();
            println!("{}", out::bold("Events not sent yet"));
            if telemetry.queue.is_empty() {
                println!("{}", out::dim("None."));
            } else {
                print_json(&telemetry.queue)?;
            }
            println!();
            println!("{}", out::bold("Next weekly report"));
            match &telemetry.next_report {
                Some(report) => print_json(report),
                None => {
                    println!("{}", out::dim("Nothing to report yet."));
                    Ok(())
                }
            }
        }
        Some(Command::On) => share(true).await,
        Some(Command::Off) => share(false).await,
        Some(Command::Sent) => {
            let telemetry: TelemetryState = get("/local/telemetry").await?;
            print_json(&json!({
                "events": telemetry.sent,
                "reports": telemetry.sent_reports,
            }))
        }
    }
}

async fn share(on: bool) -> Result<()> {
    ask::<TelemetryState>("PUT", "/local/telemetry/sharing", json!({ "on": on })).await?;
    println!(
        "{} {}",
        out::good("✓"),
        if on {
            "This Server shares usage data."
        } else {
            "This Server shares no usage data. The events not sent yet are deleted."
        }
    );
    Ok(())
}
