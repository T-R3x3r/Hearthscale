//! Access: the computers that reach this Server over iroh. One table
//! holds those connected now, those allowed, those on the account, and
//! those that dialled without being allowed, and the answers are allow,
//! refuse, revoke and manage. The dashboard's API & access page shows the same table.

use std::str::FromStr;

use anyhow::{bail, Result};
use clap::Subcommand;
use serde::de::IgnoredAny;
use serde_json::json;

use hearthd::knocks::Knock;
use hearthd::server::{Connection, SurfaceRow, Switch};

use super::out::{self, cell, span, Span, Tone};
use super::{get, post, print_json, put};

#[derive(Subcommand)]
pub enum Command {
    /// Allow a computer that dialled; without one, pick it.
    Allow {
        endpoint: Option<String>,
        /// Let it manage this Server too.
        #[arg(long)]
        manage: bool,
    },
    /// Refuse a computer that waits for an answer; without one, pick it.
    Refuse { endpoint: Option<String> },
    /// Take a computer's allowance back, which ends its connection;
    /// without one, pick it.
    Revoke { endpoint: Option<String> },
    /// Let a computer on the account or an allowed one manage this Server
    /// from Hearthscale; without one, pick it.
    Manage {
        endpoint: Option<String>,
        /// Stop it managing this Server.
        #[arg(long)]
        off: bool,
    },
}

pub async fn run(command: Option<Command>, json: bool) -> Result<()> {
    let Some(command) = command else {
        return list(json).await;
    };
    let said = match command {
        Command::Allow { endpoint, manage } => {
            let endpoint = match endpoint {
                Some(typed) => match prefixed(&typed, Computer::allowable).await? {
                    Some(id) => id,
                    None if iroh::EndpointId::from_str(&typed).is_ok() => typed,
                    None => bail!("No computer that dialled starts with {typed}."),
                },
                None => {
                    picked(
                        "Allow which computer?",
                        "No computer that dialled waits to be allowed.",
                        Computer::allowable,
                    )
                    .await?
                }
            };
            answer(&endpoint, true, manage).await?
        }
        Command::Refuse { endpoint } => {
            let endpoint = match endpoint {
                Some(typed) => prefixed(&typed, Computer::waiting).await?.ok_or_else(|| {
                    anyhow::anyhow!("No computer that waits for an answer starts with {typed}.")
                })?,
                None => {
                    picked(
                        "Refuse which computer?",
                        "No computer is waiting for an answer.",
                        Computer::waiting,
                    )
                    .await?
                }
            };
            answer(&endpoint, false, false).await?
        }
        Command::Revoke { endpoint } => {
            let endpoint = match endpoint {
                Some(typed) => prefixed(&typed, |computer| computer.allowed)
                    .await?
                    .ok_or_else(|| anyhow::anyhow!("No allowed computer starts with {typed}."))?,
                None => {
                    picked(
                        "Take which computer's allowance back?",
                        "No computer is allowed to reach this Server.",
                        |computer| computer.allowed,
                    )
                    .await?
                }
            };
            revoke(&endpoint).await?
        }
        Command::Manage { endpoint, off } => {
            let named: fn(&Computer) -> bool = if off {
                |computer| computer.manages
            } else {
                |computer| !computer.manages && (computer.allowed || computer.account)
            };
            let fits: fn(&Computer) -> bool = if off {
                |computer| computer.switchable() && computer.manages
            } else {
                |computer| computer.switchable() && !computer.manages
            };
            let endpoint = match endpoint {
                Some(typed) => prefixed(&typed, named).await?.ok_or_else(|| {
                    anyhow::anyhow!(if off {
                        format!("No computer that manages this Server starts with {typed}.")
                    } else {
                        format!("No computer that does not manage this Server starts with {typed}.")
                    })
                })?,
                None if off => {
                    picked(
                        "Which computer stops managing this Server?",
                        "No computer you can stop manages this Server.",
                        fits,
                    )
                    .await?
                }
                None => {
                    picked(
                        "Which computer may manage this Server?",
                        "Every computer you can let manage this Server manages it.",
                        fits,
                    )
                    .await?
                }
            };
            manage(&endpoint, !off).await?
        }
    };
    println!("{} {said}", out::good("✓"));
    Ok(())
}

/// A computer the Server knows of: connected now, allowed, or one that
/// dialled.
pub struct Computer {
    pub id: String,
    connected_at: Option<u64>,
    account: bool,
    pub allowed: bool,
    pub manages: bool,
    /// How this Server lets its management change; none for a computer
    /// it keeps managing.
    pub switch: Option<Switch>,
    knock: Option<Knock>,
}

impl Computer {
    fn named(id: String) -> Computer {
        Computer {
            id,
            connected_at: None,
            account: false,
            allowed: false,
            manages: false,
            switch: None,
            knock: None,
        }
    }

    pub fn switchable(&self) -> bool {
        self.switch.is_some_and(Switch::changes)
    }

    /// Whether its allowance can be taken back.
    pub fn revocable(&self) -> bool {
        self.allowed && self.switch != Some(Switch::Only)
    }

    /// A computer that dialled and waits for an answer.
    pub fn waiting(&self) -> bool {
        !self.allowed
            && self
                .knock
                .as_ref()
                .is_some_and(|knock| knock.approved.is_none())
    }

    /// A computer that dialled and is not allowed now: one that waits, one
    /// that was refused, or one whose allowance was taken back.
    pub fn allowable(&self) -> bool {
        !self.allowed && self.knock.is_some()
    }

    /// Connected computers first, then those waiting for an answer.
    fn rank(&self) -> u8 {
        match (
            self.connected_at,
            self.waiting(),
            self.allowed || self.account,
        ) {
            (Some(_), _, _) => 0,
            (None, true, _) => 1,
            (None, false, true) => 2,
            (None, false, false) => 3,
        }
    }

    pub fn cells(&self) -> Vec<Vec<Span>> {
        let approved = self.knock.as_ref().map(|knock| knock.approved);
        let state = match (self.connected_at, approved) {
            (Some(at), _) => vec![
                span("connected", Tone::Good),
                span(
                    format!(
                        " for {}{}{}",
                        out::seconds(since(at)),
                        if self.account && !self.allowed {
                            ", on the account"
                        } else {
                            ""
                        },
                        if self.manages { ", manages" } else { "" }
                    ),
                    Tone::Dim,
                ),
            ],
            (None, _) if self.allowed && self.manages => cell("allowed, manages"),
            (None, _) if self.allowed => cell("allowed"),
            (None, _) if self.account && self.manages => cell("on the account, manages"),
            (None, _) if self.account => cell("on the account"),
            (None, Some(None)) => vec![span("waiting for you", Tone::Warn)],
            (None, Some(Some(false))) => vec![span("refused", Tone::Bad)],
            // An approval without a grant is an allowance taken back since;
            // the computer's next dial makes it wait for an answer again.
            (None, Some(Some(true))) => vec![span("allowance taken back", Tone::Dim)],
            (None, None) => Vec::new(),
        };
        let (dials, last) = match &self.knock {
            Some(knock) => (
                knock.dials.to_string(),
                format!("{} ago", out::seconds(since(knock.last_seen))),
            ),
            None => (String::new(), String::new()),
        };
        vec![
            cell(&self.id),
            state,
            cell(dials),
            vec![span(last, Tone::Dim)],
        ]
    }
}

pub const HEADINGS: [&str; 4] = ["COMPUTER", "STATE", "DIALS", "LAST DIAL"];

/// Every computer the Server knows of, from the connections, the
/// surfaces and the knocks.
pub fn computers(peers: &[Connection], surfaces: &[SurfaceRow], knocks: &[Knock]) -> Vec<Computer> {
    let mut known: std::collections::BTreeMap<String, Computer> = Default::default();
    for peer in peers {
        let computer = known
            .entry(peer.id.clone())
            .or_insert_with(|| Computer::named(peer.id.clone()));
        computer.connected_at = Some(peer.connected_at);
        computer.account = peer.account;
    }
    for row in surfaces {
        let allowed = match row.kind.as_str() {
            "peer" => true,
            "account" => false,
            _ => continue,
        };
        let computer = known
            .entry(row.id.clone())
            .or_insert_with(|| Computer::named(row.id.clone()));
        computer.allowed |= allowed;
        computer.account |= !allowed;
        computer.manages = row.manages;
        computer.switch = row.switch;
    }
    for knock in knocks {
        known
            .entry(knock.endpoint_id.clone())
            .or_insert_with(|| Computer::named(knock.endpoint_id.clone()))
            .knock = Some(knock.clone());
    }
    let mut computers: Vec<Computer> = known.into_values().collect();
    computers.sort_by_key(Computer::rank);
    computers
}

/// Seconds since a Unix-seconds stamp.
fn since(stamp: u64) -> u64 {
    hearthd::clock::unix_now().saturating_sub(stamp)
}

/// The connections, the surfaces and the knocks.
async fn documents() -> Result<(Vec<Connection>, Vec<SurfaceRow>, Vec<Knock>)> {
    tokio::try_join!(
        get("/local/peers"),
        get("/local/surfaces"),
        get("/local/knocks")
    )
}

/// The computers `fits` keeps.
async fn fitting(fits: fn(&Computer) -> bool) -> Result<Vec<Computer>> {
    let (peers, surfaces, knocks) = documents().await?;
    Ok(computers(&peers, &surfaces, &knocks)
        .into_iter()
        .filter(fits)
        .collect())
}

async fn list(json: bool) -> Result<()> {
    let (connected, surfaces, dialled) = documents().await?;
    if json {
        return print_json(&json!({
            "connected": connected,
            "surfaces": surfaces,
            "dialled": dialled,
        }));
    }
    let rows: Vec<Vec<Vec<Span>>> = computers(&connected, &surfaces, &dialled)
        .iter()
        .map(Computer::cells)
        .collect();
    if rows.is_empty() {
        println!("No computer has reached or dialled this Server.");
        return Ok(());
    }
    out::table(&HEADINGS, &rows);
    Ok(())
}

/// The one computer `fits` keeps whose id starts with what was typed.
async fn prefixed(typed: &str, fits: fn(&Computer) -> bool) -> Result<Option<String>> {
    let fitting = fitting(fits).await?;
    Ok(out::prefixed(
        &fitting,
        typed,
        |computer| computer.id.as_str(),
        "computers",
    )?
    .map(|computer| computer.id.clone()))
}

/// The computer a person picks from those `fits` keeps.
async fn picked(question: &str, none: &str, fits: fn(&Computer) -> bool) -> Result<String> {
    let fitting = fitting(fits).await?;
    let picked = out::pick(
        question,
        &fitting,
        Computer::cells,
        none,
        "Name the computer, as `hearthd access` prints it.",
    )?;
    Ok(picked.id.clone())
}

/// Answers a computer that dialled: allowing it lets it reach this Server,
/// refusing allows nothing.
pub async fn answer(endpoint: &str, allow: bool, manage: bool) -> Result<String> {
    post::<IgnoredAny>(
        &format!("/local/knocks/{endpoint}"),
        json!({ "approve": allow, "manage": manage }),
    )
    .await?;
    Ok(match (allow, manage) {
        (true, true) => format!("{endpoint} may reach and manage this Server."),
        (true, false) => format!("{endpoint} may reach this Server."),
        (false, _) => format!("{endpoint} was refused."),
    })
}

pub async fn manage(endpoint: &str, on: bool) -> Result<String> {
    put::<IgnoredAny>(
        &format!("/local/grants/{endpoint}/manage"),
        json!({ "manage": on }),
    )
    .await?;
    Ok(if on {
        format!("{endpoint} may manage this Server.")
    } else {
        format!("{endpoint} no longer manages this Server.")
    })
}

/// Takes an allowance back, which also ends the computer's connection.
pub async fn revoke(endpoint: &str) -> Result<String> {
    post::<IgnoredAny>("/local/revoke", json!({ "id": endpoint })).await?;
    Ok(format!("{endpoint} may no longer reach this Server."))
}
