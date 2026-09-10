//! The installed Server, started hidden and driven over its loopback API
//! while the window is up: it surveys the machine, fetches the engine pack
//! the graphics card takes and downloads the tier the machine's memory
//! earns, exactly as it would on its own first start.

use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::thread::sleep;
use std::time::Duration;

use serde_json::{json, Value};

const ORIGIN: &str = "http://127.0.0.1:7283";

/// The daemon's contract, as `hearthd` names its own.
const CONTRACT_VERSION: &str = "0.1.0";

/// How long the daemon gets to answer its first hello.
const BOOT: Duration = Duration::from_secs(90);

/// A running daemon and the install's bearer token.
pub struct Daemon {
    token: String,
    agent: ureq::Agent,
}

/// Starts the Server with no tray and waits until its daemon answers a
/// hello under the install's token, which the daemon mints into the
/// keychain as it starts and every route of its own asks for.
pub fn start(exe: &Path) -> Result<(Child, Daemon), String> {
    let mut child = Command::new(exe)
        .arg("--no-tray")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("it could not start. {e}"))?;
    let agent = ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(5))
        .build();
    let deadline = std::time::Instant::now() + BOOT;
    loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            return Err(format!("it exited with {status} before it answered"));
        }
        let token = keyring::Entry::new("hearthscale", "inference-token")
            .and_then(|entry| entry.get_password())
            .ok();
        let hello = token.as_ref().and_then(|token| {
            agent
                .post(&format!("{ORIGIN}/hello"))
                .set("Authorization", &format!("Bearer {token}"))
                .send_json(json!({ "contractVersion": CONTRACT_VERSION }))
                .ok()
        });
        if let (Some(token), Some(_)) = (token, hello) {
            return Ok((child, Daemon { token, agent }));
        }
        if std::time::Instant::now() > deadline {
            let _ = child.kill();
            return Err("it did not answer within 90 s".to_string());
        }
        sleep(Duration::from_millis(250));
    }
}

impl Daemon {
    pub fn get(&self, path: &str) -> Result<Value, String> {
        self.agent
            .get(&format!("{ORIGIN}{path}"))
            .set("Authorization", &format!("Bearer {}", self.token))
            .call()
            .map_err(|e| e.to_string())?
            .into_json()
            .map_err(|e| e.to_string())
    }

    pub fn post(&self, path: &str, body: Value) -> Result<(), String> {
        self.agent
            .post(&format!("{ORIGIN}{path}"))
            .set("Authorization", &format!("Bearer {}", self.token))
            .send_json(body)
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
}

/// The publishing account's picture on Hugging Face, or none when the
/// account has none.
pub fn avatar(account: &str) -> Option<String> {
    let agent = ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(10))
        .build();
    ["organizations", "users"].iter().find_map(|kind| {
        agent
            .get(&format!("https://huggingface.co/api/{kind}/{account}/avatar"))
            .call()
            .ok()?
            .into_json::<Value>()
            .ok()?
            .get("avatarUrl")?
            .as_str()
            .map(str::to_string)
    })
}
