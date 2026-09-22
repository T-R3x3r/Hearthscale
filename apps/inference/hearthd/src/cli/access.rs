//! Access: the computers that reach this Server over iroh. One table
//! holds those connected now, those allowed, and those that dialled
//! without being allowed, and the answers are allow, refuse and revoke.
//! The dashboard's API & access page shows the same table.

use anyhow::{bail, Result};
use clap::Subcommand;
use serde_json::{json, Value};

use super::out::{self, cell, span, Span, Tone};
use super::{get, post, print_json, text};

#[derive(Subcommand)]
pub enum Command {
    /// Allow a computer that dialled; without one, pick it.
    Allow { endpoint: Option<String> },
    /// Refuse a computer that waits for an answer; without one, pick it.
    Refuse { endpoint: Option<String> },
    /// Take a computer's allowance back, which ends its connection;
    /// without one, pick it.
    Revoke { endpoint: Option<String> },
}

pub async fn run(command: Option<Command>, json: bool) -> Result<()> {
    let Some(command) = command else {
        return list(json).await;
    };
    let said = match command {
        Command::Allow { endpoint } => {
            let endpoint = named_or_picked(
                endpoint,
                "Allow which computer?",
                "No computer that dialled waits to be allowed.",
                Computer::allowable,
            )
            .await?;
            answer(&endpoint, true).await?
        }
        Command::Refuse { endpoint } => {
            let endpoint = named_or_picked(
                endpoint,
                "Refuse which computer?",
                "No computer is waiting for an answer.",
                Computer::waiting,
            )
            .await?;
            answer(&endpoint, false).await?
        }
        Command::Revoke { endpoint } => {
            let endpoint = named_or_picked(
                endpoint,
                "Take which computer's allowance back?",
                "No computer is allowed to reach this Server.",
                |computer| computer.allowed,
            )
            .await?;
            revoke(&endpoint).await?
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
    pub allowed: bool,
    knock: Option<Value>,
}

impl Computer {
    fn named(id: String) -> Computer {
        Computer {
            id,
            connected_at: None,
            allowed: false,
            knock: None,
        }
    }

    /// A computer that dialled and waits for an answer.
    pub fn waiting(&self) -> bool {
        !self.allowed
            && self
                .knock
                .as_ref()
                .is_some_and(|knock| knock["approved"].is_null())
    }

    /// A computer that dialled and is not allowed now: one that waits, one
    /// that was refused, or one whose allowance was taken back.
    pub fn allowable(&self) -> bool {
        !self.allowed && self.knock.is_some()
    }

    /// Connected computers first, then those waiting for an answer.
    fn rank(&self) -> u8 {
        match (self.connected_at, self.waiting(), self.allowed) {
            (Some(_), _, _) => 0,
            (None, true, _) => 1,
            (None, false, true) => 2,
            (None, false, false) => 3,
        }
    }

    pub fn cells(&self) -> Vec<Vec<Span>> {
        let approved = self.knock.as_ref().map(|knock| knock["approved"].as_bool());
        let state = match (self.connected_at, approved) {
            (Some(at), _) => vec![
                span("connected", Tone::Good),
                span(format!(" for {}", out::seconds(since(at))), Tone::Dim),
            ],
            (None, _) if self.allowed => cell("allowed"),
            (None, Some(None)) => vec![span("waiting for you", Tone::Warn)],
            (None, Some(Some(false))) => vec![span("refused", Tone::Bad)],
            // An approval without a grant is an allowance taken back since;
            // the computer's next dial makes it wait for an answer again.
            (None, Some(Some(true))) => vec![span("allowance taken back", Tone::Dim)],
            (None, None) => Vec::new(),
        };
        let (dials, last) = match &self.knock {
            Some(knock) => (
                knock["dials"].as_u64().unwrap_or_default().to_string(),
                format!(
                    "{} ago",
                    out::seconds(since(knock["lastSeen"].as_u64().unwrap_or_default()))
                ),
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

/// Every computer the Server knows of, from the connections, the grants
/// and the knocks.
pub fn computers(peers: &Value, grants: &Value, knocks: &Value) -> Vec<Computer> {
    let mut known: std::collections::BTreeMap<String, Computer> = Default::default();
    for peer in peers.as_array().into_iter().flatten() {
        let id = text(&peer["id"]).to_owned();
        known
            .entry(id.clone())
            .or_insert_with(|| Computer::named(id))
            .connected_at = peer["connectedAt"].as_u64();
    }
    for grant in grants.as_array().into_iter().flatten() {
        let id = text(grant).to_owned();
        known
            .entry(id.clone())
            .or_insert_with(|| Computer::named(id))
            .allowed = true;
    }
    for knock in knocks.as_array().into_iter().flatten() {
        let id = text(&knock["endpointId"]).to_owned();
        known
            .entry(id.clone())
            .or_insert_with(|| Computer::named(id))
            .knock = Some(knock.clone());
    }
    let mut computers: Vec<Computer> = known.into_values().collect();
    computers.sort_by_key(Computer::rank);
    computers
}

/// Seconds since a Unix-seconds stamp.
fn since(stamp: u64) -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|now| now.as_secs().saturating_sub(stamp))
        .unwrap_or_default()
}

/// The connections, the grants and the knocks.
async fn documents() -> Result<(Value, Value, Value)> {
    tokio::try_join!(
        get("/local/peers"),
        get("/local/grants"),
        get("/local/knocks")
    )
}

async fn read() -> Result<Vec<Computer>> {
    let (peers, grants, knocks) = documents().await?;
    Ok(computers(&peers, &grants, &knocks))
}

async fn list(json: bool) -> Result<()> {
    let (connected, allowed, dialled) = documents().await?;
    if json {
        return print_json(&json!({
            "connected": connected,
            "allowed": allowed,
            "dialled": dialled,
        }));
    }
    let rows: Vec<Vec<Vec<Span>>> = computers(&connected, &allowed, &dialled)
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

/// The computer the command line names, or the one a person picks from
/// those `fits` keeps. A typed prefix names the one computer it starts;
/// anything this Server does not know is passed on as it was typed, and
/// the daemon judges whether it is an endpoint id at all.
async fn named_or_picked(
    endpoint: Option<String>,
    question: &str,
    none: &str,
    fits: impl Fn(&Computer) -> bool,
) -> Result<String> {
    let known = read().await?;
    if let Some(endpoint) = endpoint {
        let matches: Vec<&Computer> = known
            .iter()
            .filter(|computer| computer.id.starts_with(&endpoint))
            .collect();
        return match matches.as_slice() {
            [one] => Ok(one.id.clone()),
            [] => Ok(endpoint),
            many => bail!(
                "{} computers start with {endpoint}. Name more of it.",
                many.len()
            ),
        };
    }
    let fitting: Vec<&Computer> = known.iter().filter(|computer| fits(computer)).collect();
    let rows: Vec<Vec<Vec<Span>>> = fitting.iter().map(|computer| computer.cells()).collect();
    let index = out::choose(
        question,
        out::aligned(&rows),
        none,
        "Name the computer, as `hearthd access` prints it.",
    )?;
    Ok(fitting[index].id.clone())
}

/// Answers a computer that dialled: allowing it lets it reach this Server,
/// refusing allows nothing.
pub async fn answer(endpoint: &str, allow: bool) -> Result<String> {
    post(
        &format!("/local/knocks/{endpoint}"),
        json!({ "approve": allow }),
    )
    .await?;
    Ok(if allow {
        format!("{endpoint} may reach this Server.")
    } else {
        format!("{endpoint} was refused.")
    })
}

/// Takes an allowance back, which also ends the computer's connection.
pub async fn revoke(endpoint: &str) -> Result<String> {
    post("/local/revoke", json!({ "id": endpoint })).await?;
    Ok(format!("{endpoint} may no longer reach this Server."))
}
