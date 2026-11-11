//! The set-up after the package is on disk, driven over the Server this
//! window starts and holds: its first-boot fetch of the default engines
//! watched, the survey read into an offer, the models moved to the folder
//! the window chose, the pack and the models it agreed to downloaded, and
//! the lease ended before the installed
//! program takes over with a Server of its own.

use std::path::Path;
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::Mutex;
use std::thread::sleep;
use std::time::{Duration, Instant, SystemTime};

use serde_json::{json, Value};

const PORT: u16 = 7283;

fn url(path: &str) -> String {
    format!("http://127.0.0.1:{PORT}{path}")
}

/// The end of a run the window names: the sentence it shows, and whether
/// starting again could end differently.
pub struct Fail {
    pub message: String,
    /// A machine that cannot run the engine stays that way; a broken
    /// connection does not.
    pub retry: bool,
}

pub(crate) fn again(message: String) -> Fail {
    Fail {
        message,
        retry: true,
    }
}

pub(crate) fn never(message: String) -> Fail {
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

/// The architecture of the engine rows the installed Server runs, as the
/// engine set spells it: the Server's own, which is this program's.
const ARCH: &str = crate::vc_runtime::ARCH;

/// The longest the set-up waits for a Server to open its port: a Server
/// whose data root holds runtimes surveys each one before it does.
const OPENING: Duration = Duration::from_secs(600);

/// The install's bearer token, which the Server mints as it starts.
fn token() -> Result<String, keyring::Error> {
    keyring::Entry::new("hearthscale", "inference-token").and_then(|entry| entry.get_password())
}

/// What the Server's port answers.
#[derive(PartialEq)]
enum Port {
    /// Nothing listens on it.
    Free,
    /// hearthd's own health, read with the install's token.
    Health,
    /// hearthd refusing a request without its token.
    Refused,
    /// Another program.
    Other,
}

fn port(token: Option<&str>) -> Port {
    let mut request = ureq::get(&url("/control/health")).timeout(Duration::from_secs(2));
    if let Some(token) = token {
        request = request.set("Authorization", &format!("Bearer {token}"));
    }
    let (status, text) = match request.call() {
        Ok(answer) => (answer.status(), answer.into_string().unwrap_or_default()),
        Err(ureq::Error::Status(code, answer)) => (code, answer.into_string().unwrap_or_default()),
        Err(ureq::Error::Transport(e)) if e.kind() == ureq::ErrorKind::ConnectionFailed => {
            return Port::Free
        }
        Err(_) => return Port::Other,
    };
    let body: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    match status {
        200 if body["version"].is_string() && body["runtimeUpdates"].is_array() => Port::Health,
        401 if body["error"]["code"] == "not_approved" => Port::Refused,
        _ => Port::Other,
    }
}

/// The sentence that names what holds the Server's port, where something
/// does.
fn held() -> Option<String> {
    match port(token().ok().as_deref()) {
        Port::Free => None,
        Port::Health | Port::Refused => Some(
            "Hearthscale Server is already running on this computer. Quit Hearthscale and Hearthscale Server, then press Retry."
                .to_string(),
        ),
        Port::Other => Some(format!(
            "Another program uses port {PORT}, which Hearthscale Server needs. Close that program, then press Retry."
        )),
    }
}

/// The sentence for a Server that ended before it opened its port: its
/// exit status, and the last line its log gained since it started.
fn stopped(status: ExitStatus, began: SystemTime) -> String {
    let log = std::env::var_os("LOCALAPPDATA")
        .map(|local| Path::new(&local).join(r"Hearthscale\inference\logs\hearthd.log"));
    let last = log
        .filter(|log| {
            std::fs::metadata(log)
                .and_then(|m| m.modified())
                .is_ok_and(|at| at >= began)
        })
        .and_then(|log| std::fs::read_to_string(log).ok())
        .and_then(|text| {
            text.lines().last().map(|line| {
                // A line reads `<time>  <level> <module>: <message>`.
                line.split_once(": ")
                    .map_or(line, |(_, message)| message)
                    .trim()
                    .to_owned()
            })
        });
    match last {
        Some(line) => format!("Hearthscale Server stopped before it was ready ({status}): {line}"),
        None if status.success() => "Hearthscale Server closed before it was ready. If Hearthscale or Hearthscale Server is open, quit it, then press Retry.".to_string(),
        None => format!("Hearthscale Server stopped before it was ready ({status})."),
    }
}

/// Starts the Server hidden and waits, for as long as it lives and up to
/// ten minutes, for its port to answer with its own health. The bearer
/// token is read on each try: the Server mints it as it starts. A port
/// that something else already holds ends the start before it begins.
pub fn start(program: &Path) -> Result<Daemon, Fail> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    if let Some(holder) = held() {
        return Err(again(holder));
    }
    let began = SystemTime::now();
    let mut child = Command::new(program)
        .arg("--no-tray")
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| again(format!("{} did not start. {e}", program.display())))?;
    let waited = Instant::now();
    loop {
        if let Ok(Some(status)) = child.try_wait() {
            return Err(again(held().unwrap_or_else(|| stopped(status, began))));
        }
        let token = token();
        if let Ok(token) = &token {
            if port(Some(token)) == Port::Health {
                return Ok(Daemon {
                    child: Mutex::new(child),
                    token: token.clone(),
                });
            }
        }
        if waited.elapsed() > OPENING {
            let _ = child.kill();
            let _ = child.wait();
            return Err(again(match token {
                Err(e) => format!(
                    "The install's token could not be read from the Windows Credential Manager. {e}"
                ),
                Ok(_) => "The Hearthscale Server port did not open within ten minutes.".to_string(),
            }));
        }
        sleep(Duration::from_millis(300));
    }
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

    pub(crate) fn get(&self, path: &str) -> Result<Value, Fail> {
        let text = ureq::get(&url(path))
            .set("Authorization", &format!("Bearer {}", self.token))
            .timeout(Duration::from_secs(10))
            .call()
            .map_err(|e| again(format!("Hearthscale Server did not answer {path}. {e}")))?
            .into_string()
            .map_err(|e| again(e.to_string()))?;
        serde_json::from_str(&text).map_err(|e| again(format!("{path} answered badly. {e}")))
    }

    /// A publisher's picture as an address the window can show; none where
    /// the Server knows none.
    pub fn picture(&self, owner: &str) -> Option<String> {
        use base64::Engine;
        use std::io::Read;
        let path = format!("/v1/publishers/{owner}/picture");
        let response = ureq::get(&url(&path))
            .set("Authorization", &format!("Bearer {}", self.token))
            .timeout(Duration::from_secs(20))
            .call()
            .ok()?;
        let kind = response.content_type().to_owned();
        let mut bytes = Vec::new();
        response.into_reader().read_to_end(&mut bytes).ok()?;
        let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
        Some(format!("data:{kind};base64,{encoded}"))
    }

    /// Posts and answers the body; a refusal is the Server's own sentence.
    pub fn post(&self, path: &str, body: Value) -> Result<Value, Fail> {
        let mut request =
            ureq::post(&url(path)).set("Authorization", &format!("Bearer {}", self.token));
        // The recommendations take as long as the Server's question and
        // checks, which end by their own limits.
        let timeout = match path {
            "/local/models/folder/check" => Some(90),
            "/local/models/recommendations" => None,
            _ => Some(10),
        };
        if let Some(seconds) = timeout {
            request = request.timeout(Duration::from_secs(seconds));
        }
        let response = request.send_json(body);
        match response {
            Ok(answer) => {
                let text = answer.into_string().map_err(|e| again(e.to_string()))?;
                Ok(serde_json::from_str(&text).unwrap_or(Value::Null))
            }
            Err(ureq::Error::Status(code, answer)) => {
                let text = answer.into_string().unwrap_or_default();
                Err(again(
                    serde_json::from_str::<Value>(&text)
                        .ok()
                        .and_then(|v| v["error"]["message"].as_str().map(str::to_owned))
                        .unwrap_or_else(|| format!("HTTP {code}")),
                ))
            }
            Err(e) => Err(again(format!(
                "Hearthscale Server did not answer {path}. {e}"
            ))),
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

/// A download in flight: what it brings, and its bytes so far. The total
/// is 0 where the source names no size.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Fetch {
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

/// A row as a selection names it, `<name>@<build>`.
fn selection(row: &Value) -> String {
    format!("{}@{}", text(&row["name"]), text(&row["build"]))
}

/// The polls, four a second, the set-up allows an engine row to sit neither
/// fetching nor on disk before it reads the fetch as failed: the Server
/// surveys one row before it starts the next.
const IDLE_POLLS: u32 = 20;

/// The polls, four a second, the set-up waits for a selected row the Server
/// has not tried while no selected row downloads, before it reads the row
/// as never fetched: between two rows the Server starts the runtime of the
/// row it fetched.
const UNTRIED_POLLS: u32 = 240;

/// Where a selected runtime stands.
#[derive(PartialEq)]
enum Standing {
    Fetching,
    /// Not on disk, and no download of it has ended.
    Untried,
    /// Its download failed, in the row's words.
    Failed(String),
    /// On disk, and its survey finds it cannot run here.
    Unusable,
    Usable,
}

fn standing(row: &Value) -> Standing {
    if row["installing"].is_object() {
        Standing::Fetching
    } else if row["installed"] == true {
        if row["status"]["state"] == "compatible" {
            Standing::Usable
        } else {
            Standing::Unusable
        }
    } else if let Some(error) = row["installError"].as_str() {
        Standing::Failed(error.to_owned())
    } else {
        Standing::Untried
    }
}

/// The rows the Server selects, one per family, as `(family, row)`.
fn selected(doc: &Value) -> Vec<(String, Value)> {
    doc["selected"]
        .as_object()
        .map(|kinds| {
            kinds
                .iter()
                .filter_map(|(kind, name)| Some((kind.clone(), row_named(doc, name.as_str()?)?)))
                .collect()
        })
        .unwrap_or_default()
}

/// How the text engine stands once it is no longer on its way.
pub enum Engines {
    /// The text engine runs.
    Ready,
    /// The text engine's build cannot load a library it needs: the row's
    /// words.
    MissingLibraries(String),
}

/// The download of a family's row in flight.
fn fetch_of(kind: &str, row: &Value) -> Fetch {
    Fetch {
        name: kind.to_owned(),
        received: row["installing"]["receivedBytes"].as_u64().unwrap_or(0),
        total: row["installing"]["totalBytes"].as_u64().unwrap_or(0),
    }
}

/// Waits for the Server to fetch and start the text engine, following the
/// selection as a first boot moves it to the next default row. The other
/// families download on behind the offer, and [`wait_runtimes`] waits for
/// them before the Server is handed over. Only the text engine ends the
/// set-up where it cannot be fetched or run: this machine then has nothing
/// to chat on.
pub fn wait_engines(d: &Daemon, mut report: impl FnMut(Option<Fetch>)) -> Result<Engines, Fail> {
    let mut idle = 0u32;
    loop {
        let doc = d.get("/local/engines")?;
        let chosen = selected(&doc);
        let Some((_, text_row)) = chosen.iter().find(|(kind, _)| kind == "llama.cpp") else {
            return Err(never(
                "This release has no text engine for this computer.".to_string(),
            ));
        };
        match standing(text_row) {
            Standing::Fetching => {
                idle = 0;
                report(Some(fetch_of("llama.cpp", text_row)));
            }
            // The Server fetches one row at a time, so another family's
            // download can come first.
            Standing::Untried => match chosen
                .iter()
                .find(|(_, row)| standing(row) == Standing::Fetching)
            {
                Some((kind, row)) => {
                    idle = 0;
                    report(Some(fetch_of(kind, row)));
                }
                None if idle < UNTRIED_POLLS => {
                    idle += 1;
                    report(None);
                }
                None => {
                    return Err(again(
                        "Hearthscale Server did not download the text engine, llama.cpp."
                            .to_string(),
                    ))
                }
            },
            Standing::Failed(error) => {
                return Err(again(format!(
                    "The text engine, llama.cpp, could not be downloaded. {error}"
                )))
            }
            Standing::Unusable if text_row["status"]["state"] == "missingLibraries" => {
                return Ok(Engines::MissingLibraries(reason(text_row)))
            }
            Standing::Unusable => {
                return Err(never(format!(
                    "The text engine, llama.cpp, cannot run on this computer: {}.",
                    reason(text_row)
                )))
            }
            Standing::Usable => {
                return match wait_text_engine(d, &selection(text_row))? {
                    None => Ok(Engines::Ready),
                    Some(reason) => Err(again(reason)),
                }
            }
        }
        sleep(Duration::from_millis(250));
    }
}

/// Waits while the Server fetches the runtimes of the other families,
/// reporting each download in flight. A family that fails stays on the
/// Server's Runtime page, and one the Server has not tried by the end of
/// the wait is fetched by the installed program's Server.
pub fn wait_runtimes(d: &Daemon, mut report: impl FnMut(Option<Fetch>)) -> Result<(), Fail> {
    let mut idle = 0u32;
    loop {
        let doc = d.get("/local/engines")?;
        let chosen = selected(&doc);
        if let Some((kind, row)) = chosen
            .iter()
            .find(|(_, row)| standing(row) == Standing::Fetching)
        {
            idle = 0;
            report(Some(fetch_of(kind, row)));
        } else if idle < UNTRIED_POLLS
            && chosen
                .iter()
                .any(|(_, row)| standing(row) == Standing::Untried)
        {
            idle += 1;
            report(None);
        } else {
            return Ok(());
        }
        sleep(Duration::from_millis(250));
    }
}

/// Asks the Server again for each selected runtime whose download failed:
/// the Server fetches its defaults once per start, so a run started again
/// over the same Server asks for them. The text engine's refusal ends the
/// run; another family's stays on the Server's Runtime page.
pub fn refetch(d: &Daemon) -> Result<(), Fail> {
    let doc = d.get("/local/engines")?;
    for (kind, row) in selected(&doc) {
        if !matches!(standing(&row), Standing::Failed(_)) {
            continue;
        }
        let asked = d.post("/local/engines/install", json!({ "name": selection(&row) }));
        if kind == "llama.cpp" {
            asked.map_err(|e| {
                again(format!(
                    "The text engine, llama.cpp, could not be downloaded. {}",
                    e.message
                ))
            })?;
        }
    }
    Ok(())
}

/// The row a selection names, `<name>@<build>`.
fn row_named(doc: &Value, name: &str) -> Option<Value> {
    rows(doc).into_iter().find(|r| selection(r) == name)
}

/// Asks the Server for each family's first default row for this machine
/// where the family selects another, and waits until each switch asked
/// for has ended. A first boot whose runtime could not load its libraries
/// moved the family on and removed the first row, which a repaired runtime
/// lets run; where it still cannot, the family keeps the row it has.
pub fn restore_defaults(d: &Daemon, mut report: impl FnMut(Option<Fetch>)) -> Result<(), Fail> {
    let doc = d.get("/local/engines")?;
    let all = rows(&doc);
    let mut asked = Vec::new();
    for (kind, row) in selected(&doc) {
        let first = all.iter().find(|r| {
            r["engine"] == kind.as_str() && r["default"] == true && r["cpu"]["arch"] == ARCH
        });
        if let Some(first) = first
            .map(selection)
            .filter(|first| *first != selection(&row))
        {
            d.post("/local/engines/install", json!({ "name": first }))?;
            asked.push((kind, first));
        }
    }
    loop {
        let doc = d.get("/local/engines")?;
        let Some((kind, name)) = asked
            .iter()
            .find(|(kind, _)| doc["switches"].get(kind).is_some())
        else {
            return Ok(());
        };
        report(
            row_named(&doc, name)
                .filter(|row| row["installing"].is_object())
                .map(|row| fetch_of(kind, &row)),
        );
        sleep(Duration::from_millis(250));
    }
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

/// One model the person chose, as its download is followed.
#[derive(Clone)]
pub struct Model {
    pub id: String,
    pub name: String,
    pub identity: ModelIdentity,
    pub bytes: u64,
    pub present: bool,
}

/// A chosen model from its row of the Server's catalogue.
pub fn model_of(row: &Value) -> Result<Model, Fail> {
    Ok(Model {
        id: text(&row["id"]),
        name: text(&row["label"]),
        identity: serde_json::from_value(row["identity"].clone()).map_err(|error| {
            never(format!(
                "Server returned an invalid model identity: {error}"
            ))
        })?,
        bytes: row["sizeBytes"].as_u64().unwrap_or(0),
        present: present(&row["state"]),
    })
}

/// What the survey found and what the set-up offers to download.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Offer {
    pub devices: Vec<Device>,
    /// The machine's physical memory, in MiB.
    pub memory_mib: u64,
    pub pack: Option<Pack>,
    /// The rows of the Server's catalogue and its recommendations, which the
    /// window makes the offer's rows of.
    pub models: Vec<Value>,
    pub recommendations: Value,
    /// The folder the Server keeps its models in, and the space free on
    /// its drive, in bytes.
    pub models_folder: String,
    pub models_free: u64,
}

/// The Server's `GET /local/models/folder`: the folder its models are in,
/// the move into another while one runs, and why the last move failed.
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ModelsFolder {
    path: String,
    moving: Option<Move>,
    error: Option<String>,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Move {
    moved_bytes: u64,
    total_bytes: u64,
}

fn models_folder(answer: Value) -> Result<ModelsFolder, Fail> {
    serde_json::from_value(answer)
        .map_err(|e| again(format!("/local/models/folder answered badly. {e}")))
}

/// Asks the Server to keep its models in the folder and waits while it
/// moves the ones on disk there, reporting the bytes moved of the total. A
/// refusal or a move that fails ends the run with the Server's sentence.
pub fn move_models(d: &Daemon, path: &str, mut report: impl FnMut(u64, u64)) -> Result<(), Fail> {
    let mut folder = models_folder(d.post("/local/models/folder", json!({ "path": path }))?)?;
    loop {
        if let Some(error) = folder.error {
            return Err(again(error));
        }
        let Some(moving) = folder.moving else {
            return Ok(());
        };
        report(moving.moved_bytes, moving.total_bytes);
        sleep(Duration::from_millis(250));
        folder = models_folder(d.get("/local/models/folder")?)?;
    }
}

fn present(state: &Value) -> bool {
    matches!(state.as_str(), Some("present" | "resident" | "loading"))
}

/// Whether the device already holds a model a person can chat with.
pub fn holds_chat_model(offer: &Offer) -> bool {
    offer.models.iter().any(|row| {
        matches!(row["role"].as_str(), Some("chat" | "vision")) && present(&row["state"])
    })
}

/// Reads into one offer the survey, the pack this machine's graphics make
/// earns, the models the Server recommends for it and the folder they go
/// into.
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
        held == Some(selection(row).as_str())
            && row["installed"] == true
            && row["gpu"]["make"].as_str().is_some_and(carried)
    });
    let pack = rows(&engines).into_iter().find_map(|row| {
        let make = row["gpu"]["make"].as_str()?.to_owned();
        let fits = !accelerated
            && row["default"] == false
            && row["engine"] == "llama.cpp"
            && row["cpu"]["arch"] == ARCH
            && row["installed"] != true
            && carried(&make);
        fits.then(|| Pack {
            name: text(&row["name"]),
            selection: selection(&row),
            framework: text(&row["gpu"]["framework"]),
            make,
            bytes: row["fetchBytes"].as_u64().unwrap_or(0),
        })
    });

    // The computer is known now that the text engine runs, so the Server asks
    // for its models for what it just measured.
    d.post("/local/models/recommendations", json!({}))?;
    let catalog = d.get("/control/models")?;
    let models = catalog["models"].as_array().cloned().unwrap_or_default();
    let recommendations = catalog["recommendations"].clone();

    let models_folder = models_folder(d.get("/local/models/folder")?)?.path;
    let models_free = crate::report::free_bytes(Path::new(&models_folder)).map_err(|e| {
        again(format!(
            "The free space of {models_folder} could not be read. {e}"
        ))
    })?;

    Ok(Offer {
        devices,
        memory_mib,
        pack,
        models,
        recommendations,
        models_folder,
        models_free,
    })
}

/// Installs the pack as the text engine and waits for the engine to run
/// on it. A pack the Server does not put to use leaves the build it had,
/// and the answer is the reason the pack's row gives.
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
