//! The set-up after the package is on disk, driven over the Server this
//! window starts and holds: its first-boot fetch of the default engines
//! watched, the survey read into an offer, the pack and the models the
//! window agreed to downloaded, and the lease ended before the installed
//! program takes over with a Server of its own.

use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread::sleep;
use std::time::{Duration, Instant};

use serde_json::{json, Value};

const BASE: &str = "http://127.0.0.1:7283";

/// The end of a run the window names: the sentence it shows, and whether
/// starting again could end differently.
pub struct Fail {
    pub message: String,
    /// A machine that cannot run the engine stays that way; a broken
    /// connection does not.
    pub retry: bool,
}

fn again(message: String) -> Fail {
    Fail {
        message,
        retry: true,
    }
}

fn never(message: String) -> Fail {
    Fail {
        message,
        retry: false,
    }
}

/// The Server this process holds. It reads the stdin pipe as its owner's
/// lease and shuts its daemon down when the pipe closes.
pub struct Daemon {
    child: Mutex<Child>,
    token: String,
}

/// The machine's architecture as the engine set spells it.
fn arch() -> &'static str {
    match std::env::consts::ARCH {
        "x86_64" => "x64",
        "aarch64" => "arm64",
        other => other,
    }
}

/// Starts the Server hidden, waits for its port to answer, and reads the
/// install's bearer token — the Server mints it as it starts, so the read
/// follows the port.
pub fn start(program: &Path) -> Result<Daemon, Fail> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let mut child = Command::new(program)
        .arg("--no-tray")
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| again(format!("{} did not start. {e}", program.display())))?;
    let began = Instant::now();
    loop {
        if let Ok(Some(status)) = child.try_wait() {
            return Err(again(format!(
                "The engine exited with {status} before answering."
            )));
        }
        match ureq::get(&format!("{BASE}/control/health"))
            .timeout(Duration::from_secs(2))
            .call()
        {
            Ok(_) | Err(ureq::Error::Status(_, _)) => break,
            Err(e) if began.elapsed() > Duration::from_secs(60) => {
                let _ = child.kill();
                return Err(again(format!("The engine did not answer on its port. {e}")));
            }
            Err(_) => sleep(Duration::from_millis(300)),
        }
    }
    let token = keyring::Entry::new("hearthscale", "inference-token")
        .and_then(|entry| entry.get_password())
        .map_err(|e| {
            again(format!(
                "The install's token could not be read from the keychain. {e}"
            ))
        })?;
    Ok(Daemon {
        child: Mutex::new(child),
        token,
    })
}

impl Daemon {
    pub fn alive(&self) -> bool {
        matches!(
            self.child
                .lock()
                .expect("the child is reachable")
                .try_wait(),
            Ok(None)
        )
    }

    fn get(&self, path: &str) -> Result<Value, Fail> {
        let text = ureq::get(&format!("{BASE}{path}"))
            .set("Authorization", &format!("Bearer {}", self.token))
            .timeout(Duration::from_secs(10))
            .call()
            .map_err(|e| again(format!("The engine did not answer {path}. {e}")))?
            .into_string()
            .map_err(|e| again(e.to_string()))?;
        serde_json::from_str(&text).map_err(|e| again(format!("{path} answered badly. {e}")))
    }

    /// Posts and answers the body, or the engine's own error sentence.
    fn post(&self, path: &str, body: Value) -> Result<Value, Fail> {
        self.post_answer(path, body)?.map_err(again)
    }

    /// Posts and answers the body or the engine's own refusal of the
    /// request, a 400, in its sentence; any other error, and a request the
    /// engine did not answer, is the failure.
    fn post_answer(&self, path: &str, body: Value) -> Result<Result<Value, String>, Fail> {
        let response = ureq::post(&format!("{BASE}{path}"))
            .set("Authorization", &format!("Bearer {}", self.token))
            .timeout(Duration::from_secs(10))
            .send_json(body);
        match response {
            Ok(answer) => {
                let text = answer.into_string().map_err(|e| again(e.to_string()))?;
                Ok(Ok(serde_json::from_str(&text).unwrap_or(Value::Null)))
            }
            Err(ureq::Error::Status(code, answer)) => {
                let text = answer.into_string().unwrap_or_default();
                let message = serde_json::from_str::<Value>(&text)
                    .ok()
                    .and_then(|v| v["error"]["message"].as_str().map(str::to_owned))
                    .unwrap_or_else(|| format!("HTTP {code}"));
                if code == 400 {
                    Ok(Err(message))
                } else {
                    Err(again(message))
                }
            }
            Err(e) => Err(again(format!("The engine did not answer {path}. {e}"))),
        }
    }

    /// Ends the lease: the pipe closes, the Server shuts its daemon down
    /// and exits, and the port is free for the installed program's own
    /// copy. A Server that has not gone in fifteen seconds is killed.
    pub fn stop(&self) {
        let mut child = self.child.lock().expect("the child is reachable");
        drop(child.stdin.take());
        let began = Instant::now();
        while matches!(child.try_wait(), Ok(None)) {
            if began.elapsed() > Duration::from_secs(15) {
                let _ = child.kill();
                let _ = child.wait();
                break;
            }
            sleep(Duration::from_millis(200));
        }
    }
}

/// An engine row's fetch in flight.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineProgress {
    pub name: String,
    pub received: u64,
    pub total: u64,
}

fn rows(doc: &Value) -> Vec<Value> {
    doc["engines"].as_array().cloned().unwrap_or_default()
}

fn text(value: &Value) -> String {
    value.as_str().unwrap_or("").to_owned()
}

fn reason(row: &Value) -> String {
    match row["status"]["reason"].as_str() {
        Some(reason) => reason.to_owned(),
        None => text(&row["status"]["state"]),
    }
}

/// The polls, four a second, the set-up allows an engine row to sit neither
/// fetching nor on disk before it reads the fetch as failed: the Server
/// surveys one row before it starts the next.
const IDLE_POLLS: u32 = 20;

/// Waits for the Server to fetch the engine it selected for each kind,
/// reporting the row in flight, and ends once every selected row is on
/// disk and the text engine runs. A first boot selects this machine's
/// default rows; a Server data root kept from an earlier install keeps the
/// person's own selection, and only that is fetched. A text engine the
/// survey finds unusable ends the set-up: this machine has nothing to chat
/// on. A build of another family that cannot run here stays on the
/// Server's Runtime page, in its row's words, and the set-up goes on.
pub fn wait_engines(
    d: &Daemon,
    mut report: impl FnMut(Option<EngineProgress>),
) -> Result<(), Fail> {
    let mut idle = 0u32;
    loop {
        let doc = d.get("/local/engines")?;
        let selected: Vec<&str> = doc["selected"]
            .as_object()
            .map(|kinds| kinds.values().filter_map(Value::as_str).collect())
            .unwrap_or_default();
        let all = rows(&doc);
        let chosen: Vec<&Value> = all
            .iter()
            .filter(|r| {
                let name = format!("{}@{}", text(&r["name"]), text(&r["build"]));
                selected.contains(&name.as_str())
            })
            .collect();
        if let Some(row) = chosen.iter().find(|r| r["installing"].is_object()) {
            idle = 0;
            report(Some(EngineProgress {
                name: text(&row["gpu"]["framework"]),
                received: row["installing"]["receivedBytes"].as_u64().unwrap_or(0),
                total: row["installing"]["totalBytes"].as_u64().unwrap_or(0),
            }));
            sleep(Duration::from_millis(250));
            continue;
        }
        if let Some(row) = chosen.iter().find(|r| r["installed"] != true) {
            idle += 1;
            if idle > IDLE_POLLS {
                return Err(again(format!(
                    "The {} engine could not be fetched. {}",
                    text(&row["gpu"]["framework"]),
                    reason(row)
                )));
            }
            report(None);
            sleep(Duration::from_millis(250));
            continue;
        }
        let text_engine = text(&doc["selected"]["llama.cpp"]);
        if let Some(row) =
            row_named(&doc, &text_engine).filter(|r| r["status"]["state"] != "compatible")
        {
            return Err(never(format!(
                "The {} text engine cannot run on this computer: {}.",
                text(&row["gpu"]["framework"]),
                reason(&row)
            )));
        }
        return match wait_text_engine(d, &text_engine)? {
            None => Ok(()),
            Some(reason) => Err(again(reason)),
        };
    }
}

/// The row a selection names, `<name>@<build>`.
fn row_named(doc: &Value, selection: &str) -> Option<Value> {
    rows(doc)
        .into_iter()
        .find(|r| format!("{}@{}", text(&r["name"]), text(&r["build"])) == selection)
}

/// Waits for the text engine's process to be up on the build a selection
/// names, which is what the survey's devices and the recommended models
/// are read from; a build that did not take over answers its row's words.
fn wait_text_engine(d: &Daemon, selection: &str) -> Result<Option<String>, Fail> {
    let build = selection.rsplit_once('@').map_or("", |(_, build)| build);
    let began = Instant::now();
    loop {
        let health = d.get("/control/health")?;
        let engine = health["engines"]
            .as_array()
            .and_then(|e| e.iter().find(|x| x["name"] == "llama.cpp").cloned())
            .unwrap_or(Value::Null);
        if engine["state"] == "running" && engine["version"] == build {
            return Ok(None);
        }
        if let Some(error) = row_named(&d.get("/local/engines")?, selection)
            .and_then(|row| row["installError"].as_str().map(str::to_owned))
        {
            return Ok(Some(error));
        }
        if began.elapsed() > Duration::from_secs(60) {
            return Err(again(format!(
                "The text engine did not start. {}",
                text(&engine["reason"])
            )));
        }
        sleep(Duration::from_millis(400));
    }
}

/// A graphics device the text engine sees.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub name: String,
    pub total_mib: u64,
}

/// The engine pack the survey earns: the build for this machine's graphics
/// make, not yet on disk.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pack {
    pub name: String,
    /// The row as a selection names it: `<name>@<build>`.
    pub selection: String,
    pub framework: String,
    pub make: String,
    pub bytes: u64,
}

#[derive(Clone, serde::Deserialize, serde::Serialize)]
pub struct ModelIdentity {
    pub publisher: String,
    pub repository: Option<String>,
}

/// One recommended model, and whether it is on disk already.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Model {
    pub id: String,
    pub name: String,
    pub identity: ModelIdentity,
    pub bytes: u64,
    pub present: bool,
}

/// What the survey found and what the set-up offers to download.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Offer {
    pub devices: Vec<Device>,
    /// The machine's physical memory, in MiB.
    pub memory_mib: u64,
    pub pack: Option<Pack>,
    pub models: Vec<Model>,
}

fn present(state: &Value) -> bool {
    matches!(state.as_str(), Some("present" | "resident" | "loading"))
}

/// Reads the survey, the pack this machine's graphics make earns and the
/// models the Server recommends for it into one offer.
pub fn survey(d: &Daemon) -> Result<Offer, Fail> {
    let host = d.get("/local/host")?;
    let devices: Vec<Device> = host["devices"]
        .as_array()
        .map(|list| {
            list.iter()
                .map(|dv| Device {
                    name: text(&dv["name"]),
                    total_mib: dv["totalMib"].as_u64().unwrap_or(0),
                })
                .collect()
        })
        .unwrap_or_default();
    let memory_mib = host["memoryMib"].as_u64().unwrap_or(0);

    // A graphics make one of the surveyed devices carries.
    let carried = |make: &str| {
        devices
            .iter()
            .any(|dv| dv.name.to_uppercase().contains(&make.to_uppercase()))
    };
    let engines = d.get("/local/engines")?;
    // A text engine the Server already runs on this machine's graphics,
    // which a Server data root kept from an earlier install holds, is the
    // person's choice: no pack replaces it.
    let held = engines["selected"]["llama.cpp"].as_str();
    let accelerated = rows(&engines).iter().any(|row| {
        held == Some(format!("{}@{}", text(&row["name"]), text(&row["build"])).as_str())
            && row["installed"] == true
            && row["gpu"]["make"].as_str().is_some_and(carried)
    });
    let pack = rows(&engines).into_iter().find_map(|row| {
        let make = row["gpu"]["make"].as_str()?.to_owned();
        let fits = !accelerated
            && row["default"] == false
            && row["engine"] == "llama.cpp"
            && row["cpu"]["arch"] == arch()
            && row["installed"] != true
            && carried(&make);
        fits.then(|| Pack {
            name: text(&row["name"]),
            selection: format!("{}@{}", text(&row["name"]), text(&row["build"])),
            framework: text(&row["gpu"]["framework"]),
            make,
            bytes: row["fetchBytes"].as_u64().unwrap_or(0),
        })
    });

    let catalog = d.get("/control/models")?;
    let all = catalog["models"].as_array().cloned().unwrap_or_default();
    let mut recommended: Vec<&Value> = catalog["recommended"]
        .as_object()
        .into_iter()
        .flat_map(|by_role| by_role.values())
        .collect();
    recommended.sort_by_key(|id| id.as_str().unwrap_or(""));
    recommended.dedup();
    let models = recommended
        .into_iter()
        .filter_map(|id| all.iter().find(|m| m["id"] == *id))
        .map(|m| {
            Ok(Model {
                id: text(&m["id"]),
                name: text(&m["name"]),
                identity: serde_json::from_value(m["identity"].clone()).map_err(|error| {
                    never(format!(
                        "Server returned an invalid model identity: {error}"
                    ))
                })?,
                bytes: m["sizeBytes"].as_u64().unwrap_or(0),
                present: present(&m["state"]),
            })
        })
        .collect::<Result<Vec<_>, Fail>>()?;

    Ok(Offer {
        devices,
        memory_mib,
        pack,
        models,
    })
}

/// Installs the pack as the text engine: the Server downloads it, surveys
/// it and, where it runs here, makes it the text engine in place of the
/// build it had and removes that build. The set-up waits for the engine to
/// run on it. A pack the Server does not put to use, as when its survey
/// finds it unusable, a downloaded model's settings name an option the
/// build lacks or its runtime does not start, leaves the build the Server
/// had, and the answer carries the reason the pack's row gives. A text
/// engine that does not run on the pack in time is a failure a retry
/// installs again.
pub fn install_pack(
    d: &Daemon,
    pack: &Pack,
    mut report: impl FnMut(u64, u64),
) -> Result<Option<String>, Fail> {
    d.post("/local/engines/install", json!({ "name": pack.selection }))?;
    let mut idle = 0u32;
    loop {
        let engines = d.get("/local/engines")?;
        if engines["selected"]["llama.cpp"] == pack.selection.as_str() {
            break;
        }
        let Some(row) = row_named(&engines, &pack.selection) else {
            return Err(never(format!(
                "The engine set names no {}.",
                pack.selection
            )));
        };
        if let Some(error) = row["installError"].as_str() {
            return Ok(Some(error.to_owned()));
        }
        if row["installing"].is_object() {
            idle = 0;
            report(
                row["installing"]["receivedBytes"].as_u64().unwrap_or(0),
                row["installing"]["totalBytes"]
                    .as_u64()
                    .unwrap_or(pack.bytes),
            );
        } else {
            idle += 1;
            if idle > IDLE_POLLS {
                return Err(again(format!(
                    "The {} engine could not be fetched. {}",
                    pack.framework,
                    reason(&row)
                )));
            }
        }
        sleep(Duration::from_millis(250));
    }
    wait_text_engine(d, &pack.selection)
}

/// One model's download as the set-up watches it.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pull {
    pub id: String,
    pub name: String,
    pub identity: ModelIdentity,
    pub bytes: u64,
    pub received: u64,
    /// `waiting`, `downloading`, `present` or `failed`.
    pub state: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

/// The offer's models before any download has been asked for.
pub fn pulls_before(models: &[Model]) -> Vec<Pull> {
    models
        .iter()
        .map(|m| Pull {
            id: m.id.clone(),
            name: m.name.clone(),
            identity: m.identity.clone(),
            bytes: m.bytes,
            received: if m.present { m.bytes } else { 0 },
            state: if m.present { "present" } else { "waiting" }.to_owned(),
            reason: None,
        })
        .collect()
}

/// Asks the Server for every model of the offer not yet on disk and
/// watches the catalogue until each has landed. One that fails ends the
/// set-up with the Server's reason.
pub fn pull_models(
    d: &Daemon,
    models: &[Model],
    mut report: impl FnMut(Vec<Pull>),
) -> Result<(), Fail> {
    for model in models.iter().filter(|m| !m.present) {
        d.post("/local/models/pull", json!({ "catalogue": model.id }))
            .map_err(|e| {
                again(format!(
                    "{} could not be downloaded. {}",
                    model.name, e.message
                ))
            })?;
    }
    loop {
        let catalog = d.get("/control/models")?;
        let all = catalog["models"].as_array().cloned().unwrap_or_default();
        let pulls: Vec<Pull> = models
            .iter()
            .map(|model| {
                let row = all
                    .iter()
                    .find(|m| m["id"] == model.id.as_str())
                    .cloned()
                    .unwrap_or(Value::Null);
                let (state, received, reason) = match row["state"].as_str() {
                    Some("downloading") => (
                        "downloading",
                        row["progress"]["receivedBytes"].as_u64().unwrap_or(0),
                        None,
                    ),
                    Some("failed") => ("failed", 0, Some(text(&row["reason"]))),
                    _ if present(&row["state"]) => ("present", model.bytes, None),
                    _ => ("waiting", 0, None),
                };
                Pull {
                    id: model.id.clone(),
                    name: model.name.clone(),
                    identity: model.identity.clone(),
                    bytes: model.bytes,
                    received,
                    state: state.to_owned(),
                    reason,
                }
            })
            .collect();
        if let Some(failed) = pulls.iter().find(|p| p.state == "failed") {
            return Err(again(format!(
                "{} could not be downloaded. {}",
                failed.name,
                failed.reason.clone().unwrap_or_default()
            )));
        }
        let done = pulls.iter().all(|p| p.state == "present");
        report(pulls);
        if done {
            return Ok(());
        }
        sleep(Duration::from_millis(700));
    }
}
