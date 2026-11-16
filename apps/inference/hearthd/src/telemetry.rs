//! Usage data: the Server's identity, the person's Share usage data switch
//! and the Server's usage events. The switch covers the events and the
//! daily performance reports; it is on from the first start and stays as
//! the person set it across restarts. An event is recorded only while it is
//! on, into `<data>/telemetry/queue.jsonl`, and sent in batches to the
//! api's `POST /api/telemetry` at start, every few minutes and at quit;
//! the last ones sent stay in `sent.jsonl`. Each line is the bytes it was
//! queued as, so what the person reads is what leaves. Turning the switch
//! off deletes the queue at once.
//!
//! The shapes and the numbers mirror `packages/contract/src/telemetry.ts`.

use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;
use sha2::{Digest, Sha256};

use crate::events::LocalEvent;
use crate::library::ModelRecord;
use crate::measurements::Record as Measured;
use crate::memory::Claim;
use crate::reports::Report;
use crate::state::AppState;

/// A queued event older than this is dropped.
const QUEUE_DAYS: u64 = 30;
/// The most events the queue holds; above it the oldest are dropped.
const QUEUE_EVENTS: usize = 10_000;
/// The queue is sent at start, at quit and this often between.
const SEND_SECONDS: u64 = 300;
/// After a send fails the wait doubles from `SEND_SECONDS` up to this.
const BACKOFF_SECONDS: u64 = 3600;
/// The most events in one batch.
const BATCH_EVENTS: usize = 100;
/// The sent events kept for the person to read.
const SENT_KEPT: usize = 200;

/// How long a call to the api waits: a batch, which the api answers after
/// it waited up to 10 seconds for PostHog, or a read of the directory.
const ANSWER_SECONDS: u64 = 15;
/// How long the send at quit may hold the Server's exit.
const QUIT_SECONDS: u64 = 20;
/// How often each model's chat requests are summed up.
const USAGE_SECONDS: u64 = 3600;

const VERSION: &str = env!("CARGO_PKG_VERSION");

/// What `/local/telemetry` answers.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TelemetryState {
    pub sharing: bool,
    pub server_id: String,
    /// The events not sent yet, oldest first, as they will leave.
    pub queue: Vec<Box<RawValue>>,
    /// The last events sent, newest first, exactly as they left.
    pub sent: Vec<Box<RawValue>>,
    pub next_report: Option<Report>,
    pub sent_reports: Vec<Report>,
}

/// One graphics device of `server_started`.
#[derive(Serialize)]
struct Gpu {
    name: String,
    memory_gb: u64,
    unified: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    driver: Option<String>,
}

/// Where a chat request came from: this computer, or another over iroh.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Origin {
    ThisComputer,
    AnotherComputer,
}

#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
pub enum DownloadOutcome {
    Completed,
    Failed,
    /// The person paused it.
    Cancelled,
}

#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
enum LoadOutcome {
    Completed,
    Failed,
}

/// Whether all, some or none of a model's layers are on graphics devices.
#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
enum Offload {
    Full,
    Partial,
    None,
}

/// The Server's events, each with its own properties.
#[derive(Serialize)]
#[serde(tag = "event", content = "properties", rename_all = "snake_case")]
enum ServerEvent {
    ServerInstalled {},
    ServerStarted {
        #[serde(skip_serializing_if = "Option::is_none")]
        cpu: Option<String>,
        threads: u32,
        memory_gb: u64,
        gpus: Vec<Gpu>,
    },
    ServerUpdated {
        from: String,
        to: String,
    },
    ModelDownloadFinished {
        model: String,
        format: &'static str,
        #[serde(skip_serializing_if = "Option::is_none")]
        quantization: Option<String>,
        size_gb: f64,
        seconds: f64,
        outcome: DownloadOutcome,
        #[serde(skip_serializing_if = "Option::is_none")]
        error_kind: Option<&'static str>,
    },
    ModelLoadFinished {
        model: String,
        build: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        quantization: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        context: Option<u32>,
        #[serde(skip_serializing_if = "Option::is_none")]
        offload: Option<Offload>,
        #[serde(skip_serializing_if = "Option::is_none")]
        device_mib: Option<u64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        host_mib: Option<u64>,
        seconds: f64,
        outcome: LoadOutcome,
        #[serde(skip_serializing_if = "Option::is_none")]
        error_kind: Option<&'static str>,
    },
    ModelUsage {
        model: String,
        origin: Origin,
        requests: u64,
        prompt_tokens: u64,
        answer_tokens: u64,
        #[serde(skip_serializing_if = "Option::is_none")]
        prompt_per_second: Option<f64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        answer_per_second: Option<f64>,
    },
    RuntimeFailed {
        build: String,
        error_kind: &'static str,
        #[serde(skip_serializing_if = "Option::is_none")]
        model: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        exit_code: Option<i64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        signal: Option<i32>,
        #[serde(skip_serializing_if = "Option::is_none")]
        place: Option<String>,
    },
}

/// The properties every Server event carries.
#[derive(Serialize)]
struct Common {
    app_version: &'static str,
    os: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    os_version: Option<String>,
    arch: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    device_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    account_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    installation_id: Option<String>,
}

/// What a device id hashes before the machine id.
const DEVICE_ID_PREFIX: &str = "hearthscale-device:";

/// This computer's device id, as the contract's `device_id` makes it: from
/// the Server's id in a container, else from the system's machine id. None
/// where the system states none.
fn device_id(server_id: &str) -> Option<String> {
    let machine = if std::env::var_os("HEARTHSCALE_CONTAINER").is_some() {
        server_id.to_owned()
    } else {
        machine_id()?
    };
    let text = format!("{DEVICE_ID_PREFIX}{}", machine.trim().to_lowercase());
    Some(hex::encode(Sha256::digest(text)))
}

#[cfg(target_os = "linux")]
fn machine_id() -> Option<String> {
    match std::fs::read_to_string("/etc/machine-id") {
        Ok(id) => Some(id.trim().to_owned()).filter(|id| !id.is_empty()),
        Err(e) => {
            tracing::info!("/etc/machine-id not read: {e}");
            None
        }
    }
}

#[cfg(windows)]
fn machine_id() -> Option<String> {
    use windows_sys::Win32::System::Registry::{
        RegGetValueW, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ, RRF_SUBKEY_WOW6464KEY,
    };
    let key: Vec<u16> = "SOFTWARE\\Microsoft\\Cryptography\0"
        .encode_utf16()
        .collect();
    let name: Vec<u16> = "MachineGuid\0".encode_utf16().collect();
    let mut value = [0u16; 64];
    let mut bytes = std::mem::size_of_val(&value) as u32;
    // SAFETY: both names end in a NUL, and `bytes` is the size of `value`.
    let status = unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            key.as_ptr(),
            name.as_ptr(),
            RRF_RT_REG_SZ | RRF_SUBKEY_WOW6464KEY,
            std::ptr::null_mut(),
            value.as_mut_ptr().cast(),
            &mut bytes,
        )
    };
    if status != 0 {
        tracing::info!("MachineGuid not read: error {status}");
        return None;
    }
    // `bytes` counts the closing NUL.
    let chars = (bytes as usize / 2).saturating_sub(1);
    Some(String::from_utf16_lossy(&value[..chars]))
}

#[cfg(target_os = "macos")]
fn machine_id() -> Option<String> {
    let output = std::process::Command::new("ioreg")
        .args(["-rd1", "-c", "IOPlatformExpertDevice"])
        .output()
        .inspect_err(|e| tracing::info!("IOPlatformUUID not read: {e}"))
        .ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    let rest = text.split("\"IOPlatformUUID\" = \"").nth(1)?;
    Some(rest.split('"').next()?.to_owned())
}

/// The answer of `POST /api/telemetry` with status 200.
#[derive(Deserialize)]
struct TelemetryAnswer {
    refused: Vec<TelemetryRefusal>,
}

/// One event of a batch the api refused.
#[derive(Deserialize)]
struct TelemetryRefusal {
    id: String,
    reason: String,
    field: Option<String>,
}

/// `<data>/telemetry/server.json`.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Record {
    /// A random UUID made at the first start, never the iroh key.
    server_id: String,
    sharing: bool,
    /// The installation of this computer's desktop client, once it told
    /// the Server.
    #[serde(skip_serializing_if = "Option::is_none")]
    installation_id: Option<String>,
    /// The version that ran last.
    version: String,
}

/// One model's chat requests from one origin since the last sum.
#[derive(Default)]
struct Usage {
    requests: u64,
    prompt_tokens: u64,
    answer_tokens: u64,
    prompt_speeds: Vec<f64>,
    answer_speeds: Vec<f64>,
}

pub struct Telemetry {
    record: Mutex<Record>,
    /// Serialises every change of the queue and the sent events with the
    /// switch, so no event is queued once the switch is off.
    files: Mutex<()>,
    /// Serialises the sends, so a batch never leaves twice at once.
    sending: tokio::sync::Mutex<()>,
    /// The system's release, as an event names it.
    os_version: Option<String>,
    device_id: Option<String>,
    usage: Mutex<BTreeMap<(String, Origin), Usage>>,
    /// Where `telemetry/changed` goes.
    local: tokio::sync::broadcast::Sender<LocalEvent>,
}

pub fn dir() -> PathBuf {
    crate::paths::data_dir().join("telemetry")
}

fn record_file() -> PathBuf {
    dir().join("server.json")
}

fn queue_file() -> PathBuf {
    dir().join("queue.jsonl")
}

fn sent_file() -> PathBuf {
    dir().join("sent.jsonl")
}

/// The switch the desktop client on this computer set while this Server
/// did not answer. The Server takes it at start, before it records
/// anything, and any switch the Server is given later replaces it.
fn client_switch_file() -> PathBuf {
    dir().join("client-switch.json")
}

#[derive(Deserialize)]
struct ClientSwitch {
    on: bool,
}

/// The switch `client-switch.json` holds; none when there is no file.
fn client_switch() -> Result<Option<bool>> {
    let path = client_switch_file();
    match std::fs::read(&path) {
        Ok(bytes) => Ok(Some(
            serde_json::from_slice::<ClientSwitch>(&bytes)
                .with_context(|| format!("reading {}", path.display()))?
                .on,
        )),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e).with_context(|| format!("reading {}", path.display())),
    }
}

/// The id and the time every queued line opens with.
#[derive(Deserialize)]
struct Head {
    id: String,
    time: String,
}

/// The lines of a JSON Lines file whose event reads, oldest first.
fn read_lines(path: &Path) -> Vec<String> {
    let Ok(text) = std::fs::read_to_string(path) else {
        return Vec::new();
    };
    text.lines()
        .filter(|line| serde_json::from_str::<Head>(line).is_ok())
        .map(str::to_owned)
        .collect()
}

fn write_lines(path: &Path, lines: &[String]) -> Result<()> {
    if lines.is_empty() {
        return remove(path);
    }
    let mut text = lines.join("\n");
    text.push('\n');
    crate::atomic::write(path, text.as_bytes())
}

fn remove(path: &Path) -> Result<()> {
    match std::fs::remove_file(path) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
        _ => Ok(()),
    }
}

fn id_of(line: &str) -> Option<String> {
    serde_json::from_str::<Head>(line).ok().map(|head| head.id)
}

/// The queue without the events past its age and its size, oldest first.
fn capped(mut lines: Vec<String>) -> Vec<String> {
    let oldest =
        crate::clock::iso(crate::clock::unix_millis().saturating_sub(QUEUE_DAYS * 86_400_000));
    lines.retain(|line| serde_json::from_str::<Head>(line).is_ok_and(|head| head.time >= oldest));
    let over = lines.len().saturating_sub(QUEUE_EVENTS);
    lines.drain(..over);
    lines
}

fn raw(lines: impl Iterator<Item = String>) -> Vec<Box<RawValue>> {
    lines
        .filter_map(|line| RawValue::from_string(line).ok())
        .collect()
}

impl Telemetry {
    /// The record, made at the first start with a new Server id and the
    /// switch on. A switch the desktop client left in `client-switch.json`
    /// is taken first. A first start records `server_installed`, a start of
    /// another version `server_updated`. The daily reports follow the
    /// switch.
    pub fn open(local: tokio::sync::broadcast::Sender<LocalEvent>) -> Result<Telemetry> {
        std::fs::create_dir_all(dir())?;
        let path = record_file();
        let (mut record, began) = match std::fs::read(&path) {
            Ok(bytes) => (
                serde_json::from_slice::<Record>(&bytes)
                    .with_context(|| format!("reading {}", path.display()))?,
                None,
            ),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (
                Record {
                    server_id: uuid::Uuid::new_v4().to_string(),
                    sharing: true,
                    installation_id: None,
                    version: VERSION.to_owned(),
                },
                Some(ServerEvent::ServerInstalled {}),
            ),
            Err(e) => return Err(e).with_context(|| format!("reading {}", path.display())),
        };
        let taken = client_switch()?;
        if let Some(on) = taken {
            record.sharing = on;
        }
        let began = began.or_else(|| {
            (record.version != VERSION).then(|| ServerEvent::ServerUpdated {
                from: record.version.clone(),
                to: VERSION.to_owned(),
            })
        });
        crate::reports::follow(record.sharing)?;
        let telemetry = Telemetry {
            device_id: device_id(&record.server_id),
            record: Mutex::new(record),
            files: Mutex::new(()),
            sending: tokio::sync::Mutex::new(()),
            os_version: crate::reports::os_version().and_then(|v| system_name(&v)),
            usage: Mutex::new(BTreeMap::new()),
            local,
        };
        telemetry.change(|record| record.version = VERSION.to_owned())?;
        if taken == Some(false) {
            remove(&queue_file())?;
        }
        if taken.is_some() {
            remove(&client_switch_file())?;
        }
        if let Some(event) = began {
            telemetry.record(event);
        }
        Ok(telemetry)
    }

    pub fn server_id(&self) -> String {
        self.record.lock().unwrap().server_id.clone()
    }

    pub fn sharing(&self) -> bool {
        self.record.lock().unwrap().sharing
    }

    fn change(&self, edit: impl FnOnce(&mut Record)) -> Result<()> {
        let mut record = self.record.lock().unwrap();
        let mut changed = record.clone();
        edit(&mut changed);
        crate::atomic::write_json(&record_file(), &changed)?;
        *record = changed;
        Ok(())
    }

    fn changed(&self) {
        let _ = self.local.send(LocalEvent::TelemetryChanged);
    }

    /// Queues one event while the switch is on. An event that cannot be
    /// queued is logged and dropped: usage data is never a reason for
    /// anything else to fail.
    fn record(&self, event: ServerEvent) {
        let _files = self.files.lock().unwrap();
        let queued = (|| -> Result<()> {
            let Some(line) = self.line(event)? else {
                return Ok(());
            };
            let mut lines = read_lines(&queue_file());
            lines.push(line);
            write_lines(&queue_file(), &capped(lines))?;
            self.changed();
            Ok(())
        })();
        if let Err(e) = queued {
            tracing::warn!("usage event not recorded: {e:#}");
        }
    }

    /// The event as it leaves, with the envelope and the common properties;
    /// none while the switch is off.
    fn line(&self, event: ServerEvent) -> Result<Option<String>> {
        let record = self.record.lock().unwrap().clone();
        if !record.sharing {
            return Ok(None);
        }
        let mut event = serde_json::to_value(event)?;
        let common = serde_json::to_value(Common {
            app_version: VERSION,
            os: std::env::consts::OS,
            os_version: self.os_version.clone(),
            arch: crate::reports::arch(),
            device_id: self.device_id.clone(),
            account_id: crate::link::stored_token()
                .and_then(|stored| stored.account_id)
                .filter(|id| id.len() == 32 && id.bytes().all(|b| b.is_ascii_alphanumeric())),
            installation_id: record.installation_id,
        })?;
        let (Some(properties), serde_json::Value::Object(common)) =
            (event["properties"].as_object_mut(), common)
        else {
            anyhow::bail!("an event serialises as an object");
        };
        properties.extend(common);
        let envelope = serde_json::json!({
            "id": uuid::Uuid::new_v4().to_string(),
            "time": crate::clock::iso(crate::clock::unix_millis()),
            "source": "server",
            "distinct_id": record.server_id,
            "event": event["event"],
            "properties": event["properties"],
        });
        Ok(Some(serde_json::to_string(&envelope)?))
    }

    /// The next batch, oldest first; none while the switch is off. The queue
    /// loses what is past its age and its size first.
    fn batch(&self) -> Result<Vec<String>> {
        let _files = self.files.lock().unwrap();
        if !self.sharing() {
            return Ok(Vec::new());
        }
        let lines = read_lines(&queue_file());
        let kept = capped(lines.clone());
        if kept.len() != lines.len() {
            write_lines(&queue_file(), &kept)?;
        }
        Ok(kept.into_iter().take(BATCH_EVENTS).collect())
    }

    /// Takes a batch the api answered out of the queue and keeps it among
    /// the sent events.
    fn sent(&self, batch: &[String]) -> Result<()> {
        let _files = self.files.lock().unwrap();
        let ids: HashSet<String> = batch.iter().filter_map(|line| id_of(line)).collect();
        let mut queue = read_lines(&queue_file());
        queue.retain(|line| id_of(line).is_none_or(|id| !ids.contains(&id)));
        write_lines(&queue_file(), &queue)?;
        let mut sent = read_lines(&sent_file());
        sent.extend(batch.iter().cloned());
        let over = sent.len().saturating_sub(SENT_KEPT);
        sent.drain(..over);
        write_lines(&sent_file(), &sent)?;
        self.changed();
        Ok(())
    }
}

pub fn state(state: &AppState) -> TelemetryState {
    TelemetryState {
        sharing: state.telemetry.sharing(),
        server_id: state.telemetry.server_id(),
        queue: raw(read_lines(&queue_file()).into_iter()),
        sent: raw(read_lines(&sent_file()).into_iter().rev()),
        next_report: crate::reports::next(state),
        sent_reports: crate::reports::sent(),
    }
}

/// Turns the switch on from now, or off: off deletes the events not sent
/// yet, the requests not summed up yet and a daily report not sent yet.
pub async fn share(state: &AppState, on: bool) -> Result<TelemetryState> {
    {
        let _turn = state.reports.lock().await;
        let _files = state.telemetry.files.lock().unwrap();
        state.telemetry.change(|record| record.sharing = on)?;
        crate::reports::follow(on)?;
        remove(&client_switch_file())?;
        if !on {
            state.telemetry.usage.lock().unwrap().clear();
            remove(&queue_file())?;
        }
    }
    state.telemetry.changed();
    Ok(self::state(state))
}

/// Keeps the installation id this computer's desktop client told.
pub fn tell_installation(state: &AppState, installation_id: uuid::Uuid) -> Result<()> {
    state
        .telemetry
        .change(|record| record.installation_id = Some(installation_id.to_string()))
}

/// Sends the queue at start, then every `SEND_SECONDS`, waiting twice as
/// long after each send that fails, up to `BACKOFF_SECONDS`; and sums up
/// each model's chat requests every `USAGE_SECONDS`.
pub async fn run(state: crate::state::SharedState) {
    let summing = state.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(USAGE_SECONDS)).await;
            sum_usage(&summing);
        }
    });
    let mut wait = SEND_SECONDS;
    loop {
        learn_account(&state).await;
        match send(&state).await {
            Ok(()) => wait = SEND_SECONDS,
            Err(e) => {
                wait = (wait * 2).min(BACKOFF_SECONDS);
                tracing::warn!(
                    "usage events not sent, tried again in {}: {e:#}",
                    crate::clock::duration_words(wait)
                );
            }
        }
        tokio::time::sleep(Duration::from_secs(wait)).await;
    }
}

/// Reads the account's usage id from the directory while the switch is on
/// and this Server keeps a token with no usage id beside it, so that its
/// events carry `account_id` while it is linked. A read that fails is
/// logged and made again before the next send.
async fn learn_account(state: &crate::state::SharedState) {
    if !state.telemetry.sharing()
        || crate::link::stored_token().is_none_or(|stored| stored.account_id.is_some())
    {
        return;
    }
    let read = tokio::time::timeout(
        Duration::from_secs(ANSWER_SECONDS),
        crate::link::read(state),
    )
    .await;
    match read {
        Ok(Ok(_)) => {}
        Ok(Err(e)) => tracing::warn!("the account of the usage events not read: {e:#}"),
        Err(_) => tracing::warn!("the account of the usage events not read: no answer in time"),
    }
}

/// At quit: the requests not summed up yet become events, and the queue
/// is sent once more, for at most `QUIT_SECONDS`.
pub async fn quit(state: &AppState) {
    sum_usage(state);
    match tokio::time::timeout(Duration::from_secs(QUIT_SECONDS), send(state)).await {
        Ok(Ok(())) => {}
        Ok(Err(e)) => tracing::warn!("usage events not sent at quit: {e:#}"),
        Err(_) => tracing::warn!("usage events not sent at quit: the api did not answer in time"),
    }
}

/// Sends batch after batch until the queue is empty. A batch the api
/// answered leaves the queue for the sent events: with 200 every event it
/// did not refuse went on, and with 400 or 413 the batch can never be
/// taken. Any other answer keeps the batch, and the send fails.
async fn send(state: &AppState) -> Result<()> {
    let telemetry = &state.telemetry;
    let _turn = telemetry.sending.lock().await;
    let base = crate::link::api_base();
    loop {
        let batch = telemetry.batch()?;
        if batch.is_empty() {
            return Ok(());
        }
        let body = format!("{{\"events\":[{}]}}", batch.join(","));
        let answer = state
            .http
            .post(format!("{base}/api/telemetry"))
            .timeout(Duration::from_secs(ANSWER_SECONDS))
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .body(body)
            .send()
            .await
            .context("reaching the api")?;
        let status = answer.status();
        match status.as_u16() {
            200 => {
                let answer: TelemetryAnswer =
                    answer.json().await.context("reading the api's answer")?;
                for refused in answer.refused {
                    tracing::warn!(
                        "the api refused usage event {}: {}{}",
                        refused.id,
                        refused.reason,
                        refused
                            .field
                            .map(|f| format!(" at {f}"))
                            .unwrap_or_default()
                    );
                }
            }
            400 | 413 => tracing::warn!(
                "the api refused a batch of {} usage events ({status}); it is dropped",
                batch.len()
            ),
            _ => anyhow::bail!("the api answered {status}"),
        }
        telemetry.sent(&batch)?;
    }
}

/// `server_started`: this computer's hardware, as the daily reports state
/// it. The caller waits until the default runtimes are in, so the
/// graphics devices are known.
pub fn started(state: &AppState) {
    if !state.telemetry.sharing() {
        return;
    }
    let system = crate::reports::system(state);
    let gpus = system
        .devices
        .into_iter()
        .filter_map(|device| {
            Some(Gpu {
                name: system_name(&device.name)?,
                memory_gb: device.memory_gb.min(65_536),
                unified: device.unified,
                driver: device.driver.as_deref().and_then(system_name),
            })
        })
        .take(16)
        .collect();
    state.telemetry.record(ServerEvent::ServerStarted {
        cpu: system.cpu.as_deref().and_then(system_name),
        threads: system.threads.clamp(1, 1024),
        memory_gb: system.memory_gb.min(65_536),
        gpus,
    });
}

/// `model_download_finished`, for a download from the model's source.
pub fn download_finished(
    state: &AppState,
    model: &ModelRecord,
    seconds: f64,
    outcome: DownloadOutcome,
    error_kind: Option<&'static str>,
) {
    let Some(format) = format(&model.format) else {
        return;
    };
    let bytes: u64 = model.files.iter().map(|file| file.size_bytes).sum();
    state.telemetry.record(ServerEvent::ModelDownloadFinished {
        model: model_name(model),
        format,
        quantization: quantization(&model.quantization),
        size_gb: crate::reports::tenths(bytes as f64 / crate::reports::GIB).min(10_000.0),
        seconds: crate::reports::tenths(seconds),
        outcome,
        error_kind,
    });
}

/// What a load that ran to its end left: the context the runtime
/// allocated, the layers it placed on graphics devices of all the model's
/// layers, and the memory the model holds.
pub struct Loaded {
    pub context: Option<u32>,
    pub layers: Option<(u32, u32)>,
    pub measured: Option<Claim>,
}

/// `model_load_finished`: a load that ran to its end, or the code it
/// failed with.
pub fn load_finished(
    state: &AppState,
    model: &ModelRecord,
    build: &str,
    seconds: f64,
    outcome: std::result::Result<Loaded, &'static str>,
) {
    let Some(build) = runtime_build(build) else {
        return;
    };
    let (loaded, error_kind) = match outcome {
        Ok(loaded) => (Some(loaded), None),
        Err(code) => (None, Some(code)),
    };
    let measured = loaded.as_ref().and_then(|l| l.measured.as_ref());
    state.telemetry.record(ServerEvent::ModelLoadFinished {
        model: model_name(model),
        build,
        quantization: quantization(&model.quantization),
        context: loaded.as_ref().and_then(|l| l.context),
        offload: loaded
            .as_ref()
            .and_then(|l| l.layers)
            .map(|(on, all)| match on {
                0 => Offload::None,
                on if on >= all => Offload::Full,
                _ => Offload::Partial,
            }),
        device_mib: measured.map(|claim| claim.devices.values().sum()),
        host_mib: measured.map(|claim| claim.host_mib),
        seconds: crate::reports::tenths(seconds),
        outcome: if loaded.is_some() {
            LoadOutcome::Completed
        } else {
            LoadOutcome::Failed
        },
        error_kind,
    });
}

/// `runtime_failed`: a runtime's process that did not start, ended on its
/// own, or failed a media job, with the model it ran and how it ended
/// where the Server knows them.
pub fn runtime_failed(
    state: &AppState,
    build: &str,
    error_kind: &'static str,
    model: Option<&ModelRecord>,
    ended: crate::fail::Ended,
) {
    let Some(build) = runtime_build(build) else {
        return;
    };
    state.telemetry.record(ServerEvent::RuntimeFailed {
        build,
        error_kind,
        model: model.map(model_name),
        exit_code: ended.exit_code,
        signal: ended.signal,
        place: ended.place,
    });
}

/// Counts one chat request toward its model's next `model_usage`, while
/// the switch is on. Its speeds count as the daily reports count them.
pub fn count(state: &AppState, origin: Origin, completion: &Measured) {
    let Measured::Completion {
        model,
        prompt_tokens,
        cached_tokens,
        prompt_per_second,
        answer_tokens,
        answer_per_second,
        ..
    } = completion
    else {
        return;
    };
    if !state.telemetry.sharing() {
        return;
    }
    let mut usage = state.telemetry.usage.lock().unwrap();
    let sum = usage.entry((model.clone(), origin)).or_default();
    sum.requests += 1;
    sum.prompt_tokens += u64::from(*prompt_tokens);
    sum.answer_tokens += u64::from(*answer_tokens);
    if prompt_tokens.saturating_sub(*cached_tokens) >= crate::reports::PROMPT_TOKENS {
        sum.prompt_speeds.extend(*prompt_per_second);
    }
    if *answer_tokens >= crate::reports::ANSWER_TOKENS {
        sum.answer_speeds.extend(*answer_per_second);
    }
}

/// One `model_usage` for each model and origin that answered since the
/// last sum.
fn sum_usage(state: &AppState) {
    let usage = std::mem::take(&mut *state.telemetry.usage.lock().unwrap());
    for ((id, origin), sum) in usage {
        let Some(model) = state.model(&id) else {
            continue;
        };
        let speed = |speeds| {
            crate::reports::median(speeds).map(|s| crate::reports::tenths(s).min(1_000_000.0))
        };
        state.telemetry.record(ServerEvent::ModelUsage {
            model: model_name(&model),
            origin,
            requests: sum.requests,
            prompt_tokens: sum.prompt_tokens,
            answer_tokens: sum.answer_tokens,
            prompt_per_second: speed(sum.prompt_speeds),
            answer_per_second: speed(sum.answer_speeds),
        });
    }
}

/// A name the system gives, in the characters the contract allows and at
/// most 128 of them; none where nothing of it is left.
fn system_name(text: &str) -> Option<String> {
    let kept: String = text
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || " ()[]@.,:;+/_#*!~-".contains(c) {
                c
            } else {
                ' '
            }
        })
        .collect();
    let name: String = kept
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(128)
        .collect();
    let name = name.trim_end().to_owned();
    (!name.is_empty()).then_some(name)
}

/// A run of the characters `[\w.-]`, as long as the contract allows.
fn word(text: &str, most: usize) -> bool {
    (1..=most).contains(&text.len())
        && text
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'-'))
}

/// A runtime build as the engine set names it: `<name>@<build>`.
fn runtime_build(build: &str) -> Option<String> {
    let (name, at) = build.split_once('@')?;
    (word(name, 100) && word(at, 100)).then(|| build.to_owned())
}

/// A quantization as the model states it: `Q4_K_M`.
fn quantization(text: &str) -> Option<String> {
    ((1..=32).contains(&text.len())
        && text
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-')))
    .then(|| text.to_owned())
}

fn format(text: &str) -> Option<&'static str> {
    ["gguf", "safetensors", "ckpt", "ggml", "onnx", "diffusers"]
        .into_iter()
        .find(|format| *format == text)
}

/// Whether a model name fits the contract: `custom`,
/// `huggingface:<owner>/<repo>` with the path of a file, or
/// `github:<owner>/<repo>/<release>` with the name of a file.
fn fits_model(name: &str) -> bool {
    let path_part = |part: &str| {
        !part.is_empty()
            && part
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "_.()+=,@~ -".contains(c))
    };
    name.len() <= 200
        && (name == "custom"
            || name.strip_prefix("github:").is_some_and(|rest| {
                let parts: Vec<&str> = rest.split('/').collect();
                matches!(parts.len(), 3 | 4)
                    && parts[..3].iter().all(|part| word(part, 200))
                    && parts[3..].iter().all(|part| path_part(part))
            })
            || name.strip_prefix("huggingface:").is_some_and(|rest| {
                let parts: Vec<&str> = rest.split('/').collect();
                parts.len() >= 2
                    && word(parts[0], 200)
                    && word(parts[1], 200)
                    && parts[2..].iter().all(|part| path_part(part))
            }))
}

/// A model as the daily reports name it, where that fits the contract;
/// else its source alone, the Hugging Face repository or the GitHub
/// release, without the file; else `custom`.
fn model_name(model: &ModelRecord) -> String {
    let name = crate::reports::identity(model);
    if fits_model(&name) {
        return name;
    }
    let source = [("huggingface:", 2), ("github:", 3)]
        .into_iter()
        .find_map(|(kind, parts)| {
            let rest = name.strip_prefix(kind)?;
            Some(format!(
                "{kind}{}",
                rest.split('/').take(parts).collect::<Vec<_>>().join("/")
            ))
        });
    source
        .filter(|source| fits_model(source))
        .unwrap_or_else(|| "custom".to_owned())
}
