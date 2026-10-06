//! `hearthscale fsck`: the person-run check and repair of a data root.
//! Runs alone, never beside the daemon. It repairs each log's tail, checks
//! every line, every `seq`, every parent and every call's result, rebuilds
//! `index.db` from the logs, and reports asset rows without bytes, bytes
//! without rows, references to sessions that no longer exist, and folders
//! and files attached to sessions that are gone from disk. The asset
//! registry is never rebuilt: a missing row or missing bytes is reported,
//! not swept.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::process::ExitCode;
use std::sync::Arc;

use contract::asset::AssetOwnerKind;
use serde_json::Value;
use store::assets::AssetStore;
use store::lock::DataRootLock;
use store::sessions::SessionStore;
use toolkit::js;

use super::Outcome;
use crate::discovery::describe_holder;
use crate::log::LocalLog;

/// A value as a JavaScript template literal shows it.
fn shown(value: Option<&Value>) -> String {
    value.map_or("undefined".into(), js::string_of)
}

/// A key that tells values apart as a JavaScript `Set` does.
fn key(value: Option<&Value>) -> String {
    value.map_or("undefined".into(), Value::to_string)
}

/// A value as JavaScript compares it with a number.
fn numeric(value: Option<&Value>) -> f64 {
    value.and_then(Value::as_f64).unwrap_or(f64::NAN)
}

/// What one session log holds and what is wrong with it.
struct Report {
    problems: Vec<String>,
    repairs: Vec<String>,
}

impl Report {
    fn flag(&mut self, problem: String) {
        self.problems.push(problem);
    }
}

/// The session ids and the `seq` holders seen so far, across every log.
#[derive(Default)]
struct Seen {
    sessions: HashSet<String>,
    seqs: HashMap<String, String>,
    highest: f64,
    entries: u64,
}

fn check_session(dir: &Path, id: &str, seen: &mut Seen, report: &mut Report) {
    let file = dir.join(id).join("session.jsonl");
    let Ok(mut bytes) = fs::read(&file) else {
        report.flag(format!("{id}: session.jsonl is missing"));
        return;
    };
    // A torn last line is the mark of a crash mid-append; the log is cut
    // back to its last whole line.
    if !bytes.is_empty() && bytes.last() != Some(&b'\n') {
        let whole = bytes
            .iter()
            .rposition(|b| *b == b'\n')
            .map_or(0, |at| at + 1);
        let cut = fs::OpenOptions::new()
            .write(true)
            .open(&file)
            .and_then(|f| f.set_len(whole as u64));
        if cut.is_ok() {
            bytes.truncate(whole);
            report
                .repairs
                .push(format!("{id}: a torn last line was cut"));
        }
    }
    let text = String::from_utf8_lossy(&bytes);
    let mut parsed: Vec<Value> = Vec::new();
    for (i, line) in text.split('\n').filter(|l| !l.is_empty()).enumerate() {
        match serde_json::from_str::<Value>(line) {
            Ok(entry) => parsed.push(entry),
            Err(_) => report.flag(format!("{id}: line {} does not parse", i + 1)),
        }
    }
    if parsed
        .first()
        .and_then(|e| e.get("type"))
        .and_then(Value::as_str)
        != Some("session.created")
    {
        report.flag(format!("{id}: the first line is not session.created"));
    }
    let mut ids: HashSet<String> = HashSet::new();
    let mut last = 0f64;
    for entry in &parsed {
        seen.entries += 1;
        let seq = entry.get("seq");
        let number = numeric(seq);
        if number <= last {
            report.flag(format!("{id}: seq {} does not increase", shown(seq)));
        }
        last = if number.is_nan() || last.is_nan() {
            f64::NAN
        } else {
            last.max(number)
        };
        if let Some(holder) = seen.seqs.get(&key(seq)) {
            report.flag(format!("{id}: seq {} is also in {holder}", shown(seq)));
        }
        seen.seqs.insert(key(seq), id.to_string());
        seen.highest = if number.is_nan() || seen.highest.is_nan() {
            f64::NAN
        } else {
            seen.highest.max(number)
        };
        let entry_id = entry.get("id");
        if !ids.insert(key(entry_id)) {
            report.flag(format!("{id}: entry id {} is reused", shown(entry_id)));
        }
        if let Some(parent) = entry.get("parent")
            && !parent.is_null()
            && !ids.contains(&key(Some(parent)))
        {
            report.flag(format!(
                "{id}: entry {} names a parent {} that is not before it",
                shown(entry_id),
                shown(Some(parent))
            ));
        }
    }
    let of_type = |kind: &str, field: &str| -> HashSet<String> {
        parsed
            .iter()
            .filter(|e| e.get("type").and_then(Value::as_str) == Some(kind))
            .map(|e| key(e.get(field)))
            .collect()
    };
    let finished = of_type("turn.finished", "turn");
    let results = of_type("tool.result", "callId");
    for entry in &parsed {
        match entry.get("type").and_then(Value::as_str) {
            Some("call.prepared")
                if finished.contains(&key(entry.get("turn")))
                    && !results.contains(&key(entry.get("callId"))) =>
            {
                report.flag(format!(
                    "{id}: call {} ({}) has no result although its turn ended",
                    shown(entry.get("callId")),
                    shown(entry.get("name"))
                ));
            }
            Some("session.roots") => {
                for root in entry
                    .get("attached")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                {
                    let path = root.get("path").and_then(Value::as_str).unwrap_or("");
                    if !Path::new(path).exists() {
                        let what = if root.get("kind").and_then(Value::as_str) == Some("file") {
                            "file"
                        } else {
                            "folder"
                        };
                        report.flag(format!("{id}: the attached {what} {path} is gone"));
                    }
                }
            }
            _ => {}
        }
    }
}

pub fn fsck(data_root: &Path) -> Outcome {
    let shown_root = data_root.display();
    if !data_root.join("format.json").exists() {
        return Err(format!("{shown_root} is not a Hearthscale data root"));
    }
    let lock = DataRootLock::acquire(&data_root.join("hearthp.lock"), describe_holder(data_root))
        .map_err(|busy| format!("{}; stop it before fsck runs", busy.holder))?;
    let outcome = check(data_root);
    lock.release();
    outcome
}

fn check(data_root: &Path) -> Outcome {
    let mut report = Report {
        problems: Vec::new(),
        repairs: Vec::new(),
    };
    let mut seen = Seen::default();
    let sessions_dir = data_root.join("sessions");
    if sessions_dir.exists() {
        let dirs = fs::read_dir(&sessions_dir).map_err(|e| e.to_string())?;
        for dir in dirs.flatten() {
            if !dir.file_type().is_ok_and(|t| t.is_dir()) {
                continue;
            }
            let id = dir.file_name().to_string_lossy().into_owned();
            if id.ends_with(".deleting") {
                fs::remove_dir_all(dir.path()).map_err(|e| e.to_string())?;
                report
                    .repairs
                    .push(format!("{id}: an interrupted delete finished"));
                continue;
            }
            seen.sessions.insert(id.clone());
            check_session(&sessions_dir, &id, &mut seen, &mut report);
        }
    }

    // The index is derived: it is rebuilt from the logs it describes.
    for suffix in ["", "-wal", "-shm"] {
        let file = data_root.join(format!("index.db{suffix}"));
        match fs::remove_file(&file) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => {}
        }
    }
    let store = SessionStore::open(
        &sessions_dir,
        &data_root.join("index.db"),
        &data_root.join("seq"),
        Arc::new(LocalLog::new(&data_root.join("logs"))),
    )
    .map_err(|e| e.to_string())?;
    store.init().map_err(|e| e.to_string())?;
    store.close();
    report.repairs.push(format!(
        "index.db rebuilt for {} sessions",
        seen.sessions.len()
    ));

    let assets = AssetStore::open(data_root).map_err(|e| e.to_string())?;
    let rows = assets.all().map_err(|e| e.to_string())?;
    for asset in &rows {
        if !assets.path(&asset.id).exists() {
            report.flag(format!("asset {}: the row has no bytes", asset.id));
        }
        for reference in &asset.references {
            if reference.owner.kind == AssetOwnerKind::Session
                && !seen.sessions.contains(&reference.owner.id)
            {
                report.flag(format!(
                    "asset {}: a reference names the session {}, which is gone",
                    asset.id, reference.owner.id
                ));
            }
        }
    }
    let assets_dir = data_root.join("assets");
    if assets_dir.exists() {
        let shards = fs::read_dir(&assets_dir).map_err(|e| e.to_string())?;
        for shard in shards.flatten() {
            let name = shard.file_name().to_string_lossy().into_owned();
            let is_shard = name.len() == 2
                && name
                    .bytes()
                    .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
            if !is_shard {
                continue;
            }
            let held = fs::read_dir(shard.path()).map_err(|e| e.to_string())?;
            for file in held.flatten() {
                let id = file.file_name().to_string_lossy().into_owned();
                if assets.get(&id).map_err(|e| e.to_string())?.is_none() {
                    report.flag(format!(
                        "asset {id}: the bytes have no row; the next boot removes them"
                    ));
                }
            }
        }
    }
    assets.close();

    let ceiling = fs::read_to_string(data_root.join("seq")).unwrap_or_else(|_| "0".into());
    let ceiling = js::number(&ceiling);
    let ceiling = if ceiling.is_nan() || ceiling == 0.0 {
        0.0
    } else {
        ceiling
    };
    if seen.highest > ceiling {
        report.flag(format!(
            "the seq file's ceiling {} is below the highest entry seq {}",
            js::string_of(&Value::from(ceiling)),
            js::string_of(&Value::from(seen.highest))
        ));
    }

    println!(
        "fsck: {} sessions, {} entries, {} assets, root {}",
        seen.sessions.len(),
        seen.entries,
        rows.len(),
        data_root.display()
    );
    for repair in &report.repairs {
        println!("REPAIRED {repair}");
    }
    if report.problems.is_empty() {
        println!("clean");
        return Ok(ExitCode::SUCCESS);
    }
    for problem in &report.problems {
        println!("PROBLEM {problem}");
    }
    Ok(ExitCode::FAILURE)
}
