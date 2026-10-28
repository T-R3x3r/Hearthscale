//! The person's accounts as an app's backend reaches them through
//! `ctx.accounts`: the platform holds every account and its sign-in, and
//! the backend reads only the credential of one attached to its app.

use contract::accounts::{AccountCredential, AppAccount};
use ports::async_trait;
use tokio_util::sync::CancellationToken;

use crate::logins::LoginAsk;

#[async_trait]
pub trait Accounts: Send + Sync {
    /// The accounts attached to an app whose manifest still uses their
    /// kind.
    fn attached(&self, app: &str) -> Result<Vec<AppAccount>, String>;
    /// The servers the accounts attached to an app reach, which its
    /// backend reaches with them.
    fn hosts_for(&self, app: &str) -> Vec<String>;
    /// Asks the person for an account of a provider the app's manifest
    /// uses, on cards at every level: a pick of one held, a form of a new
    /// one, or a sign-in. Answers the account, attached to the app, or
    /// none when the person declines; the signal ends the wait with none.
    async fn add(
        &self,
        app: &str,
        provider: &str,
        ask: &dyn LoginAsk,
        signal: CancellationToken,
    ) -> Result<Option<AppAccount>, String>;
    /// The credential of an account attached to the app.
    async fn credential(&self, app: &str, account: &str) -> Result<AccountCredential, String>;
}
