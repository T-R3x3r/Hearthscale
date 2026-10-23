//! A sign-in through the person's browser from the terminal: a loopback
//! listener of this process takes the browser's return, the browser opens
//! on the service's address, and what came back is the body the daemon
//! redeems.

use std::collections::HashMap;
use std::process::Stdio;
use std::time::Duration;

use axum::Router;
use axum::extract::Query;
use axum::routing::get;
use serde_json::{Map, Value};
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;

/// How long the browser may take to come back.
const CALLBACK_WAIT: Duration = Duration::from_secs(10 * 60);

/// Whether an address is a web page's, `https:` or `http:`: the system
/// hands an address of any other scheme to whatever program claims it.
fn is_web_address(url: &str) -> bool {
    url.split_once("://").is_some_and(|(scheme, _)| {
        scheme.eq_ignore_ascii_case("https") || scheme.eq_ignore_ascii_case("http")
    })
}

/// The listener the browser comes back to, until it is dropped.
pub struct Loopback {
    port: u16,
    callbacks: mpsc::Receiver<HashMap<String, String>>,
    served: CancellationToken,
}

impl Loopback {
    pub async fn bind() -> Result<Loopback, String> {
        let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0))
            .await
            .map_err(|e| e.to_string())?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        let (tx, callbacks) = mpsc::channel::<HashMap<String, String>>(1);
        let router = Router::new().route(
            "/callback",
            get(move |Query(params): Query<HashMap<String, String>>| {
                let tx = tx.clone();
                async move {
                    let _ = tx.send(params).await;
                    "You can return to Hearthscale."
                }
            }),
        );
        let served = CancellationToken::new();
        let shutdown = served.clone();
        tokio::spawn(async move {
            let _ = axum::serve(listener, router)
                .with_graceful_shutdown(async move { shutdown.cancelled().await })
                .await;
        });
        Ok(Loopback {
            port,
            callbacks,
            served,
        })
    }

    pub fn redirect_uri(&self) -> String {
        format!("http://127.0.0.1:{}/callback", self.port)
    }

    /// Opens the browser on the service's address and waits for its
    /// return; answers the fields the daemon redeems.
    pub async fn sign_in(&mut self, address: &str) -> Result<Map<String, Value>, String> {
        if !is_web_address(address) {
            return Err(format!(
                "refused: the sign-in address {address} is not a web address"
            ));
        }
        println!("sign in at {address}");
        open_in_browser(address);
        let params = tokio::time::timeout(CALLBACK_WAIT, self.callbacks.recv())
            .await
            .ok()
            .flatten()
            .ok_or("the browser never came back")?;
        Ok(["code", "state", "iss", "error"]
            .iter()
            .filter_map(|name| {
                params
                    .get(*name)
                    .map(|value| (name.to_string(), Value::String(value.clone())))
            })
            .collect())
    }
}

impl Drop for Loopback {
    fn drop(&mut self) {
        self.served.cancel();
    }
}

/// Hands a web address to the desktop's browser, with no shell that could
/// read a character of the address as its own. The address is also
/// printed, so a shell with no desktop can be followed by hand.
fn open_in_browser(url: &str) {
    let (program, args): (&str, Vec<&str>) = if cfg!(windows) {
        ("rundll32", vec!["url.dll,FileProtocolHandler", url])
    } else if cfg!(target_os = "macos") {
        ("open", vec![url])
    } else {
        ("xdg-open", vec![url])
    };
    let _ = std::process::Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn();
}
