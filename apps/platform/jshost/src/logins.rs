//! The sign-ins an app's backend makes to online services of its own, as
//! its channel reaches them through `ctx.oauth`: the platform runs the
//! grant and keeps the tokens, and the backend gets only the access token.

use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;

use contract::principal::PrincipalRef;
use contract::session::{AskFacts, AskKind, AskOption};
use ports::async_trait;
use ports::policy::Resolution;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

/// The app a sign-in is for: its name for a registered client, and the
/// hosts it may reach now.
#[derive(Debug, Clone)]
pub struct LoginCaller {
    pub app: String,
    pub name: String,
    pub hosts: Vec<String>,
}

/// A sign-in card, raised where the call that asked for it is; a deadline,
/// in epoch ms, replaces the card's own.
pub struct LoginCard {
    pub kind: AskKind,
    pub facts: AskFacts,
    pub options: Vec<AskOption>,
    pub deadline: Option<i64>,
}

/// Raises a sign-in card and waits for it to close; the signal closes it.
pub type LoginAsk = Arc<
    dyn Fn(LoginCard, CancellationToken) -> Pin<Box<dyn Future<Output = Resolution> + Send>>
        + Send
        + Sync,
>;

#[async_trait]
pub trait Logins: Send + Sync {
    /// True once a token for the issuer covers the scopes the request
    /// names: at once when one is held, else after the card and the grant.
    /// The signal ends the wait with false; a request that does not fit
    /// fails in words.
    async fn login(
        &self,
        caller: LoginCaller,
        params: &Value,
        ask: LoginAsk,
        signal: CancellationToken,
    ) -> Result<bool, String>;
    /// The access token for the issuer, refreshed past half its lifetime;
    /// none when none is held or it expired beyond a refresh.
    async fn token(&self, app: &str, hosts: &[String], issuer: &str) -> Option<String>;
    /// Forgets the app's tokens for the issuer, revoked at the service
    /// where it can be; the words when the service may still hold the
    /// access.
    async fn logout(&self, caller: &LoginCaller, issuer: &str, by: PrincipalRef)
    -> Option<String>;
}
