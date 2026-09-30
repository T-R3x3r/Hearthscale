//! Performance reports: one calendar week (Monday to Monday, UTC) of the
//! measurement record, summed up per model with the computer's hardware,
//! and sent to the api once the week is over while the person has sharing
//! on. A report names no person, account, device or file, and a model
//! imported from disk is only `custom`. Every report sent is kept in
//! `<data>/reports/` exactly as it left, and the next one can be read
//! before it leaves.
//!
//! The shapes mirror `packages/contract/src/reports.ts`.

use std::collections::BTreeMap;
use std::time::Duration;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use crate::{
    clock::unix_now, library::ModelRecord, measurements::Record, memory::probe, state::SharedState,
};

pub const FORMAT: u32 = 1;

const DAY: u64 = 24 * 3600;
const WEEK: u64 = 7 * DAY;

/// How many sent reports the computer keeps: half a year of weeks.
const KEPT: usize = 26;

/// The fewest new prompt tokens an answer reads for its prompt speed to
/// count, and the fewest tokens it writes for its answer speed to: shorter
/// ones measure the engine's start more than its speed.
const PROMPT_TOKENS: u32 = 128;
const ANSWER_TOKENS: u32 = 32;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub format: u32,
    pub nonce: String,
    pub week: String,
    pub server: String,
    pub system: System,
    pub models: Vec<ModelRow>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct System {
    pub os: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub os_version: Option<String>,
    pub arch: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cpu: Option<String>,
    pub threads: u32,
    pub memory_gb: u64,
    pub devices: Vec<Device>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub name: String,
    pub memory_gb: u64,
    pub unified: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub driver: Option<String>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelRow {
    pub model: String,
    pub build: String,
    pub format: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quantization: Option<String>,
    pub size_gb: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub params: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub loads: Option<Loads>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub answers: Option<Answers>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub jobs: Option<Vec<Jobs>>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Loads {
    pub ok: u32,
    pub failed: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub seconds: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub device_mib: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub host_mib: Option<u64>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Answers {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub prompt_per_second: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub answer_per_second: Option<f64>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Jobs {
    pub kind: String,
    pub ok: u32,
    pub failed: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub seconds: Option<f64>,
}

/// What `/local/reports` answers.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportsState {
    pub sharing: bool,
    pub next: Option<Report>,
    pub sent: Vec<Report>,
}

/// `<data>/reports.json`, present only while sharing is on.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Sharing {
    /// When the person turned sharing on: nothing measured before it is
    /// sent.
    since: u64,
    /// The end of the last week reported, or 0 before the first.
    through: u64,
    /// A finished week's report that has not reached the api yet, kept so
    /// a retry sends the same report with the same nonce.
    pending: Option<Pending>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Pending {
    report: Report,
    /// The end of the week it covers.
    end: u64,
}

fn sharing_file() -> std::path::PathBuf {
    crate::paths::data_dir().join("reports.json")
}

fn sent_dir() -> std::path::PathBuf {
    crate::paths::data_dir().join("reports")
}

fn sharing() -> Option<Sharing> {
    serde_json::from_slice(&std::fs::read(sharing_file()).ok()?).ok()
}

/// The start of the week `at` falls in: 1 January 1970 was a Thursday.
fn monday(at: u64) -> u64 {
    let days = at / DAY;
    (days - (days + 3) % 7) * DAY
}

/// A day as `2026-09-28`.
fn date(at: u64) -> String {
    // Days to a civil date, after Howard Hinnant's `civil_from_days`.
    let z = (at / DAY) as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}")
}

pub fn state(state: &SharedState) -> ReportsState {
    let sharing = sharing();
    let now = unix_now();
    let next = match &sharing {
        Some(Sharing {
            pending: Some(pending),
            ..
        }) => Some(pending.report.clone()),
        Some(on) => build(state, on.since.max(on.through).max(monday(now)), now + 1),
        None => build(state, monday(now), now + 1),
    };
    ReportsState {
        sharing: sharing.is_some(),
        next,
        sent: sent(),
    }
}

/// Turns sharing on from now, or off; off drops a report not yet sent.
pub async fn share(state: &SharedState, on: bool) -> Result<ReportsState> {
    {
        let _turn = state.reports.lock().await;
        match (on, sharing().is_some()) {
            (true, false) => crate::atomic::write_json(
                &sharing_file(),
                &Sharing {
                    since: unix_now(),
                    through: 0,
                    pending: None,
                },
            )?,
            (false, true) => std::fs::remove_file(sharing_file())?,
            _ => {}
        }
    }
    Ok(self::state(state))
}

/// Every report kept, newest first.
fn sent() -> Vec<Report> {
    let mut reports: Vec<Report> = std::fs::read_dir(sent_dir())
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| serde_json::from_slice(&std::fs::read(entry.path()).ok()?).ok())
        .collect();
    reports.sort_by(|a, b| b.week.cmp(&a.week));
    reports
}

fn keep(report: &Report) -> Result<()> {
    let dir = sent_dir();
    std::fs::create_dir_all(&dir)?;
    crate::atomic::write_json(&dir.join(format!("{}.json", report.week)), report)?;
    let mut names: Vec<_> = std::fs::read_dir(&dir)?
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.extension().is_some_and(|e| e == "json"))
        .collect();
    names.sort();
    for old in names.iter().rev().skip(KEPT) {
        std::fs::remove_file(old)?;
    }
    Ok(())
}

/// Five minutes after the start, then every hour: sends each finished week
/// the computer has not reported yet.
pub async fn run(state: SharedState) {
    tokio::time::sleep(Duration::from_secs(300)).await;
    loop {
        if let Err(e) = send_due(&state).await {
            tracing::warn!("performance report not sent, tried again within the hour: {e:#}");
        }
        tokio::time::sleep(Duration::from_secs(3600)).await;
    }
}

async fn send_due(state: &SharedState) -> Result<()> {
    let _turn = state.reports.lock().await;
    while let Some(mut on) = sharing() {
        // The file keeps the pending report until the api has answered.
        let Some(pending) = on.pending.take() else {
            let start = on.since.max(on.through);
            let end = monday(start) + WEEK;
            if unix_now() < end {
                return Ok(());
            }
            match build(state, start, end) {
                Some(report) => on.pending = Some(Pending { report, end }),
                None => on.through = end,
            }
            crate::atomic::write_json(&sharing_file(), &on)?;
            continue;
        };
        let base = crate::link::api_base();
        let answer = state
            .http
            .post(format!("{base}/api/reports"))
            .timeout(Duration::from_secs(30))
            .json(&pending.report)
            .send()
            .await
            .context("reaching the api")?;
        let status = answer.status();
        if status.is_server_error() || status == reqwest::StatusCode::TOO_MANY_REQUESTS {
            anyhow::bail!("the api answered {status}");
        }
        if status.is_success() {
            keep(&pending.report)?;
            tracing::info!(
                "performance report for the week of {} sent",
                pending.report.week
            );
        } else {
            tracing::warn!(
                "the api refused the performance report for the week of {} ({status}); it is dropped",
                pending.report.week
            );
        }
        on.through = pending.end;
        crate::atomic::write_json(&sharing_file(), &on)?;
    }
    Ok(())
}

/// The report of the records from `start` up to `end`, or none when no
/// model ran in it.
fn build(state: &SharedState, start: u64, end: u64) -> Option<Report> {
    let mut by_model: BTreeMap<String, Vec<Record>> = BTreeMap::new();
    for record in crate::measurements::since(start) {
        if record.at() >= end {
            continue;
        }
        let model = match &record {
            Record::Load { model, .. }
            | Record::Completion { model, .. }
            | Record::Job { model, .. } => model.clone(),
        };
        by_model.entry(model).or_default().push(record);
    }
    let models: Vec<ModelRow> = by_model
        .into_iter()
        .filter_map(|(id, records)| row(state, &state.model(&id)?, &records))
        .collect();
    if models.is_empty() {
        return None;
    }
    Some(Report {
        format: FORMAT,
        nonce: hex::encode(rand::random::<[u8; 16]>()),
        week: date(monday(start)),
        server: env!("CARGO_PKG_VERSION").to_owned(),
        system: system(state),
        models,
    })
}

/// How the report names a model: by the catalogue's id, by its public
/// source, else only as `custom`, because a file's own name can be
/// personal.
fn identity(state: &SharedState, record: &ModelRecord) -> String {
    if state.curated.contains(&record.id) {
        return format!("catalogue:{}", record.id);
    }
    let files: Vec<&str> = record
        .files
        .iter()
        .filter(|file| file.part == "weights" || file.part == "archive")
        .map(|file| file.path.as_str())
        .collect();
    let source = &record.source;
    let place = match source.kind.as_str() {
        "huggingface" => format!("huggingface:{}", source.repo),
        "github-release" => format!("github:{}/{}", source.repo, source.revision),
        _ => return "custom".to_owned(),
    };
    match files.as_slice() {
        [file] => format!("{place}/{file}"),
        _ => place,
    }
}

/// One model's week, or none when no build that ran it is known.
fn row(state: &SharedState, record: &ModelRecord, records: &[Record]) -> Option<ModelRow> {
    let mut loads = Loads {
        ok: 0,
        failed: 0,
        seconds: None,
        context: None,
        device_mib: None,
        host_mib: None,
    };
    let (mut load_seconds, mut contexts, mut device, mut host) = (vec![], vec![], vec![], vec![]);
    let (mut prompt, mut answer) = (vec![], vec![]);
    let mut jobs: BTreeMap<String, (u32, u32, Vec<f64>)> = BTreeMap::new();
    let mut build = None;
    for entry in records {
        match entry {
            Record::Load {
                build: loaded,
                context,
                seconds,
                ok,
                measured,
                ..
            } => {
                build = Some(loaded.clone());
                if !ok {
                    loads.failed += 1;
                    continue;
                }
                loads.ok += 1;
                load_seconds.push(*seconds);
                contexts.extend(context.map(f64::from));
                if let Some(claim) = measured {
                    device.push(claim.devices.values().sum::<u64>() as f64);
                    host.push(claim.host_mib as f64);
                }
            }
            Record::Completion {
                prompt_tokens,
                cached_tokens,
                prompt_per_second,
                answer_tokens,
                answer_per_second,
                ..
            } => {
                if prompt_tokens.saturating_sub(*cached_tokens) >= PROMPT_TOKENS {
                    prompt.push(*prompt_per_second);
                }
                if *answer_tokens >= ANSWER_TOKENS {
                    answer.push(*answer_per_second);
                }
            }
            Record::Job {
                job, seconds, ok, ..
            } => {
                let kind = jobs.entry(job.clone()).or_default();
                if *ok {
                    kind.0 += 1;
                    kind.2.push(*seconds);
                } else {
                    kind.1 += 1;
                }
            }
        }
    }
    loads.seconds = median(load_seconds).map(tenths);
    loads.context = median(contexts).map(|c| c as u32);
    loads.device_mib = median(device).map(|m| m as u64);
    loads.host_mib = median(host).map(|m| m as u64);
    let answers = Answers {
        prompt_per_second: median(prompt).map(tenths),
        answer_per_second: median(answer).map(tenths),
    };
    let build = build.or_else(|| {
        state
            .engines
            .lock()
            .unwrap()
            .selected_row(&record.engine)
            .map(|row| crate::engines::selection_name(&row.spec))
    })?;
    Some(ModelRow {
        model: identity(state, record),
        build,
        format: record.format.clone(),
        quantization: Some(record.quantization.clone()).filter(|q| !q.is_empty()),
        size_gb: tenths(record.files.iter().map(|f| f.size_bytes).sum::<u64>() as f64 / GIB),
        params: record.params,
        loads: (loads.ok + loads.failed > 0).then_some(loads),
        answers: (answers.prompt_per_second.is_some() || answers.answer_per_second.is_some())
            .then_some(answers),
        jobs: (!jobs.is_empty()).then(|| {
            jobs.into_iter()
                .map(|(kind, (ok, failed, seconds))| Jobs {
                    kind,
                    ok,
                    failed,
                    seconds: median(seconds).map(tenths),
                })
                .collect()
        }),
    })
}

const GIB: f64 = 1024.0 * 1024.0 * 1024.0;

fn tenths(value: f64) -> f64 {
    (value * 10.0).round() / 10.0
}

fn median(mut values: Vec<f64>) -> Option<f64> {
    values.sort_by(f64::total_cmp);
    let middle = values.len() / 2;
    match values.len() {
        0 => None,
        n if n % 2 == 1 => Some(values[middle]),
        _ => Some((values[middle - 1] + values[middle]) / 2.0),
    }
}

/// Memory in whole gigabytes.
fn gigabytes(mib: u64) -> u64 {
    (mib as f64 / 1024.0).round() as u64
}

fn system(state: &SharedState) -> System {
    use sysinfo::{CpuRefreshKind, RefreshKind};
    let listed = state.engines.lock().unwrap().devices.clone();
    let snapshot = probe::snapshot(&listed);
    let drivers = probe::drivers();
    let cpus = sysinfo::System::new_with_specifics(
        RefreshKind::nothing().with_cpu(CpuRefreshKind::nothing()),
    );
    let cpu = cpus
        .cpus()
        .first()
        .map(|cpu| cpu.brand().trim().to_owned())
        .filter(|brand| !brand.is_empty());
    let os_version = match std::env::consts::OS {
        "windows" => sysinfo::System::os_version().map(|v| format!("Windows {v}")),
        "linux" => {
            sysinfo::System::long_os_version().map(|v| match sysinfo::System::kernel_version() {
                Some(kernel) => format!("{v}, kernel {kernel}"),
                None => v,
            })
        }
        _ => sysinfo::System::long_os_version(),
    };
    System {
        os: std::env::consts::OS.to_owned(),
        os_version,
        arch: match std::env::consts::ARCH {
            "x86_64" => "x64",
            "aarch64" => "arm64",
            other => other,
        }
        .to_owned(),
        cpu,
        threads: std::thread::available_parallelism().map_or(1, |n| n.get() as u32),
        memory_gb: gigabytes(snapshot.system.total_mib),
        devices: snapshot
            .devices
            .into_iter()
            .map(|device| Device {
                driver: drivers
                    .iter()
                    .find(|(name, _)| name.eq_ignore_ascii_case(device.name.trim()))
                    .map(|(_, version)| version.clone()),
                name: device.name,
                memory_gb: gigabytes(device.total_mib),
                unified: device.unified,
            })
            .collect(),
    }
}
