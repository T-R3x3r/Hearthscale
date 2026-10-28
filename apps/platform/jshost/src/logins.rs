//! What a sign-in the platform runs for an app needs from the app's
//! host: the app it is for, and a way to raise its card where the call
//! that asked for it is. The platform runs the grant and keeps the tokens.

use std::future::Future;
use std::pin::Pin;

use ports::policy::Resolution;
use tokio_util::sync::CancellationToken;

use crate::channel::AppCard;

/// The app a sign-in is for: its name for a registered client, and the
/// hosts it may reach now.
#[derive(Debug, Clone)]
pub struct LoginCaller {
    pub app: String,
    pub name: String,
    pub hosts: Vec<String>,
}

/// Raises a sign-in card where the call that asked for it is, and waits
/// for it to close; the signal closes it.
pub trait LoginAsk: Send + Sync {
    fn ask(
        &self,
        card: AppCard,
        signal: CancellationToken,
    ) -> Pin<Box<dyn Future<Output = Resolution> + Send + '_>>;
}
