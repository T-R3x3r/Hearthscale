//! Usage data: whether this computer shares it, the Server's events not
//! sent yet and the next weekly report, and what it sent, each printed
//! exactly as it leaves.

use anyhow::Result;
use clap::Subcommand;
use serde_json::json;

use hearthd::telemetry::TelemetryState;

use super::out;
use super::{ask, get, print_json};

#[derive(Subcommand)]
pub enum Command {
    /// Share usage data: the Server's usage events and a weekly report of
    /// how models ran here.
    On,
    /// Share no usage data, and delete the events not sent yet.
    Off,
    /// Print the events and the reports this computer sent.
    Sent,
}

pub async fn run(command: Option<Command>) -> Result<()> {
    match command {
        None => {
            let telemetry: TelemetryState = get("/local/telemetry").await?;
            println!(
                "{}",
                if telemetry.sharing {
                    "Sharing usage data is on: this computer sends what is below."
                } else {
                    "Sharing usage data is off. `hearthd telemetry on` sends what is below."
                }
            );
            println!(
                "{}",
                out::dim(&format!("Server id {}", telemetry.server_id))
            );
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
            "This computer shares usage data."
        } else {
            "This computer shares no usage data."
        }
    );
    Ok(())
}
