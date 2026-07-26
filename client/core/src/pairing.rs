//! The HTTPS device-code exchange.
//!
//! Pairing does not use the WebSocket — the client has no token to connect
//! with yet. `POST /pair/init` mints a short code, the user types it at
//! `app.hearthscale.com/app/pair`, and `POST /pair/poll` answers `complete`
//! with the credentials once they do.
//!
//! Both endpoints are rate limited (10/min and 120/min per IP), so the poll
//! loop honours `pollIntervalSeconds` and any `retry-after`. Polling faster
//! than told cannot make pairing quicker — it can only get this IP throttled,
//! which on a shared NAT means throttling someone else too.

use std::time::Duration;

use tokio::time::{sleep, Instant};

use crate::protocol::{PairInitResponse, PairPollResponse};
use crate::storage::DeviceCredentials;

/// Codes live 10 minutes (`docs/mvp/protocol.md`). The local cap is generous
/// against that so a slow clock or a slow user never ends a session early —
/// the broker's `expired` remains the real authority.
const POLL_DEADLINE: Duration = Duration::from_secs(15 * 60);

/// Floor on the poll interval. The broker asks for 5 s; this stops a
/// misconfigured or hostile response from turning the loop into a hot spin.
const MIN_POLL_INTERVAL: Duration = Duration::from_secs(1);

#[derive(Debug, thiserror::Error)]
pub enum PairingError {
    #[error("cannot reach the broker at {url}: {source}")]
    Unreachable { url: String, source: reqwest::Error },
    #[error("broker answered {status} for {url}")]
    Status { url: String, status: u16 },
    #[error("broker sent a response this client cannot read: {0}")]
    Malformed(String),
    #[error("the pairing code expired before it was entered")]
    Expired,
    #[error("gave up waiting for the code to be entered")]
    TimedOut,
}

/// Progress a UI can render. The shell shows the code; `hearthd` prints it.
#[derive(Debug, Clone)]
pub enum PairingEvent {
    /// Show this code and this URL to the user.
    CodeIssued { code: String, expires_at: String, verification_url: String },
    /// One poll came back `pending`; still waiting on the user.
    StillWaiting,
    /// The broker asked us to slow down; the loop is obeying.
    Throttled { retry_after: Duration },
}

#[derive(Debug, Clone)]
pub struct PairingClient {
    http: reqwest::Client,
    /// Broker origin, without a trailing slash.
    broker_url: String,
    /// Where the user types the code.
    verification_url: String,
}

impl PairingClient {
    pub fn new(broker_url: impl Into<String>, verification_url: impl Into<String>) -> Self {
        Self {
            http: reqwest::Client::new(),
            broker_url: broker_url.into().trim_end_matches('/').to_owned(),
            verification_url: verification_url.into(),
        }
    }

    pub fn with_client(mut self, http: reqwest::Client) -> Self {
        self.http = http;
        self
    }

    pub async fn init(&self) -> Result<PairInitResponse, PairingError> {
        let url = format!("{}/pair/init", self.broker_url);
        let response = self
            .http
            .post(&url)
            .send()
            .await
            .map_err(|source| PairingError::Unreachable { url: url.clone(), source })?;

        if !response.status().is_success() {
            return Err(PairingError::Status { url, status: response.status().as_u16() });
        }

        response
            .json::<PairInitResponse>()
            .await
            .map_err(|err| PairingError::Malformed(err.to_string()))
    }

    async fn poll_once(&self, code: &str) -> Result<PollOutcome, PairingError> {
        let url = format!("{}/pair/poll", self.broker_url);
        let response = self
            .http
            .post(&url)
            .json(&serde_json::json!({ "code": code }))
            .send()
            .await
            .map_err(|source| PairingError::Unreachable { url: url.clone(), source })?;

        if response.status() == reqwest::StatusCode::TOO_MANY_REQUESTS {
            let retry_after = response
                .headers()
                .get(reqwest::header::RETRY_AFTER)
                .and_then(|value| value.to_str().ok())
                .and_then(|value| value.parse::<u64>().ok())
                .map_or(Duration::from_secs(5), Duration::from_secs);
            return Ok(PollOutcome::Throttled(retry_after));
        }

        if !response.status().is_success() {
            return Err(PairingError::Status { url, status: response.status().as_u16() });
        }

        let body = response
            .json::<PairPollResponse>()
            .await
            .map_err(|err| PairingError::Malformed(err.to_string()))?;

        Ok(match body {
            PairPollResponse::Pending => PollOutcome::Pending,
            PairPollResponse::Expired => PollOutcome::Expired,
            PairPollResponse::Complete { device_id, device_token } => {
                PollOutcome::Complete(DeviceCredentials { device_id, device_token })
            }
        })
    }

    /// Run the whole exchange: mint a code, report it, then poll until the
    /// user enters it.
    ///
    /// Transport failures mid-poll are **not** fatal: the user's Wi-Fi
    /// dropping for one request should not force them to start over with a new
    /// code they have to re-read off the screen. Only an expired code, a
    /// refusing broker, or the deadline ends the loop.
    pub async fn pair(
        &self,
        on_event: &mut (dyn FnMut(PairingEvent) + Send),
    ) -> Result<DeviceCredentials, PairingError> {
        let issued = self.init().await?;
        on_event(PairingEvent::CodeIssued {
            code: issued.code.clone(),
            expires_at: issued.expires_at.clone(),
            verification_url: self.verification_url.clone(),
        });

        self.await_confirmation(&issued, on_event).await
    }

    /// The second half of [`pair`](Self::pair): poll an already-issued code.
    ///
    /// Separate because minting a code and waiting on it are two different
    /// moments for a caller. The shell shows the code as soon as `init`
    /// returns, and if the user closes and reopens the window it should keep
    /// waiting on the code already on screen rather than mint a second one —
    /// which would leave the first, still-valid code able to pair a device
    /// nobody is watching for.
    pub async fn await_confirmation(
        &self,
        issued: &PairInitResponse,
        on_event: &mut (dyn FnMut(PairingEvent) + Send),
    ) -> Result<DeviceCredentials, PairingError> {
        let interval =
            Duration::from_secs(u64::from(issued.poll_interval_seconds)).max(MIN_POLL_INTERVAL);
        let deadline = Instant::now() + POLL_DEADLINE;

        loop {
            sleep(interval).await;
            if Instant::now() >= deadline {
                return Err(PairingError::TimedOut);
            }

            match self.poll_once(&issued.code).await {
                Ok(PollOutcome::Complete(credentials)) => return Ok(credentials),
                Ok(PollOutcome::Pending) => on_event(PairingEvent::StillWaiting),
                Ok(PollOutcome::Expired) => return Err(PairingError::Expired),
                Ok(PollOutcome::Throttled(retry_after)) => {
                    on_event(PairingEvent::Throttled { retry_after });
                    sleep(retry_after).await;
                }
                Err(PairingError::Unreachable { .. }) => on_event(PairingEvent::StillWaiting),
                Err(other) => return Err(other),
            }
        }
    }
}

enum PollOutcome {
    Pending,
    Complete(DeviceCredentials),
    Expired,
    Throttled(Duration),
}
