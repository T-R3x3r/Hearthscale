//! Performance reports: whether this computer shares them, the report it
//! sends next, and every report it sent, each printed exactly as it
//! leaves.

use anyhow::Result;
use clap::Subcommand;
use serde_json::json;

use hearthd::reports::ReportsState;

use super::out;
use super::{ask, get, print_json};

#[derive(Subcommand)]
pub enum Command {
    /// Send a report of how models ran here once a week.
    On,
    /// Send no more reports.
    Off,
    /// Print every report this computer sent.
    Sent,
}

pub async fn run(command: Option<Command>) -> Result<()> {
    match command {
        None => {
            let reports: ReportsState = get("/local/reports").await?;
            println!(
                "{}",
                if reports.sharing {
                    "Sharing is on: this computer sends the report below once its week is over."
                } else {
                    "Sharing is off. `hearthd reports on` sends the report below once its week is over."
                }
            );
            match &reports.next {
                Some(report) => print_json(report),
                None => {
                    println!("{}", out::dim("Nothing to report yet."));
                    Ok(())
                }
            }
        }
        Some(Command::On) => share(true).await,
        Some(Command::Off) => share(false).await,
        Some(Command::Sent) => print_json(&get::<ReportsState>("/local/reports").await?.sent),
    }
}

async fn share(on: bool) -> Result<()> {
    ask::<ReportsState>("PUT", "/local/reports/sharing", json!({ "on": on })).await?;
    println!(
        "{} {}",
        out::good("✓"),
        if on {
            "This computer sends a performance report once a week."
        } else {
            "This computer sends no performance reports."
        }
    );
    Ok(())
}
