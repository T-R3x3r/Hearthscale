//! The model's view of a branch under compaction, by one rule for the
//! daemon that builds it and a transcript that marks it. A fold keeps its
//! verbatim entries and its tail. Tier 1 shows as one-line placeholders
//! the results outside the newest rounds and longer than its floor, and
//! the reads that a later read or write of the same path made obsolete;
//! only results at or before the watermark are subject to it.
//!
//! `packages/contract/src/compaction.ts` mirrors this rule by hand for the
//! transcript: a change to the rule or its constants changes both files in
//! the same commit.

use std::collections::{HashMap, HashSet};

use ports::contract::session::{Content, Entry, EntryBody, Structured};
use serde_json::Value;
use toolkit::js;

/// Tier 1 clears an old result only when it is longer than this.
const CLEAR_CHARS: usize = 1_000;

/// The most of a structured result a model reads, when no text of the
/// result carries it.
pub const STRUCTURED_CHARS: usize = 50_000;

/// A structured result as a model reads it: its JSON, cut past
/// `STRUCTURED_CHARS`.
pub fn structured_text(structured: &Structured) -> String {
    let json = js::stringify(&Value::Object(structured.0.clone()));
    let length = js::length(&json);
    if length <= STRUCTURED_CHARS {
        return json;
    }
    format!(
        "{}\n[cut here; the structured result has {length} characters]",
        js::slice(&json, 0, STRUCTURED_CHARS)
    )
}

/// A tool result's text as the model reads it.
pub fn tool_result_text(content: &[Content], structured: Option<&Structured>) -> String {
    let mut lines: Vec<String> = content
        .iter()
        .map(|c| match c {
            Content::Text { text } => text.clone(),
            Content::Asset { asset, .. } => format!("[asset {asset}]"),
            Content::ResourceLink { uri, .. } => format!("[link {uri}]"),
        })
        .collect();
    if let Some(structured) = structured
        && !content.iter().any(|c| matches!(c, Content::Text { .. }))
    {
        lines.push(structured_text(structured));
    }
    lines.join("\n")
}

/// The text of a `tool.result` entry as the model reads it.
pub fn entry_result_text(entry: &Entry) -> String {
    match &entry.body {
        EntryBody::ToolResult {
            content,
            structured,
            ..
        } => tool_result_text(content, structured.as_ref()),
        _ => String::new(),
    }
}

/// The file a read, write or edit call names, as `root/path`.
pub fn call_file_path(name: &str, arguments: &str) -> Option<String> {
    if !["read", "write", "edit"].contains(&name) {
        return None;
    }
    let args: Value = serde_json::from_str(arguments).ok()?;
    let path = args.get("path")?.as_str()?;
    let root = args.get("root").and_then(Value::as_str).unwrap_or("");
    Some(format!("{root}/{path}"))
}

/// The prepared calls of a log, by call id: their name, arguments and seq.
pub fn prepared_calls(log: &[Entry]) -> HashMap<&str, &Entry> {
    log.iter()
        .filter_map(|e| match &e.body {
            EntryBody::CallPrepared { call_id, .. } => Some((call_id.as_str(), e)),
            _ => None,
        })
        .collect()
}

/// The name and the arguments of a prepared call.
pub fn call_of(prepared: &Entry) -> (&str, &str) {
    match &prepared.body {
        EntryBody::CallPrepared {
            name, arguments, ..
        } => (name, arguments),
        _ => ("", ""),
    }
}

fn result_call_id(entry: &Entry) -> Option<&str> {
    match &entry.body {
        EntryBody::ToolResult { call_id, .. } => Some(call_id),
        _ => None,
    }
}

/// The calls whose results tier 1 replaces in a view, under a watermark at
/// `watermark` that keeps the newest `rounds` rounds.
fn cleared_in(view: &[Entry], log: &[Entry], watermark: u64, rounds: u64) -> HashSet<String> {
    let prepared = prepared_calls(log);
    let total_rounds = view
        .iter()
        .filter(|e| matches!(e.body, EntryBody::AgentMessage { .. }))
        .count() as u64;
    let keep_from = total_rounds.saturating_sub(rounds);
    let file_of = |entry: &Entry| {
        let call = result_call_id(entry).and_then(|id| prepared.get(id))?;
        let (name, arguments) = call_of(call);
        call_file_path(name, arguments).map(|file| (file, *call))
    };
    let mut last_touch: HashMap<String, u64> = HashMap::new();
    for entry in view {
        if let Some((file, call)) = file_of(entry) {
            let last = last_touch.entry(file).or_insert(0);
            *last = (*last).max(call.seq);
        }
    }
    let mut out = HashSet::new();
    let mut round = 0;
    for entry in view {
        if matches!(entry.body, EntryBody::AgentMessage { .. }) {
            round += 1;
        }
        let Some(call_id) = result_call_id(entry) else {
            continue;
        };
        if entry.seq > watermark {
            continue;
        }
        let obsolete = file_of(entry).is_some_and(|(file, call)| {
            call_of(call).0 == "read" && last_touch.get(&file).copied().unwrap_or(0) > call.seq
        });
        let old = round < keep_from && js::length(&entry_result_text(entry)) > CLEAR_CHARS;
        if obsolete || old {
            out.insert(call_id.to_string());
        }
    }
    out
}

/// What the newest fold keeps: where its tail starts and the entries
/// before the tail it keeps verbatim.
pub struct FoldMark<'a> {
    pub tail_start: &'a str,
    pub kept: &'a [String],
}

/// The ids of the entries of a branch that the newest fold leaves in the
/// model's view: the entries it keeps verbatim and its tail, or the whole
/// branch when the fold lies on another one.
pub fn in_view<'a>(path: &'a [Entry], fold: Option<&FoldMark>) -> HashSet<&'a str> {
    let tail_at = fold.and_then(|f| path.iter().position(|e| e.id == f.tail_start));
    match (fold, tail_at) {
        (Some(fold), Some(at)) => path[..at]
            .iter()
            .filter(|e| fold.kept.contains(&e.id))
            .chain(path[at..].iter())
            .map(|e| e.id.as_str())
            .collect(),
        _ => path.iter().map(|e| e.id.as_str()).collect(),
    }
}

/// What the newest clearing says: its watermark and the rounds it keeps.
pub struct ClearMark<'a> {
    pub watermark: &'a str,
    pub rounds: u64,
}

/// The model's view of a branch under the newest fold and clearing
/// watermark: the entries it sees, before tier 1's placeholders; whether
/// the fold applies; and the calls whose results tier 1 replaces. `log` is
/// the whole session, which holds the calls outside the tree. A fold or a
/// watermark written on another branch leaves this one as it is.
pub fn compacted_view(
    path: &[Entry],
    log: &[Entry],
    fold: Option<&FoldMark>,
    cleared: Option<&ClearMark>,
) -> (Vec<Entry>, bool, HashSet<String>) {
    let tail_at = fold.and_then(|f| path.iter().position(|e| e.id == f.tail_start));
    let shown = in_view(path, fold);
    let entries: Vec<Entry> = path
        .iter()
        .filter(|e| shown.contains(e.id.as_str()))
        .cloned()
        .collect();
    let watermark = cleared.and_then(|c| {
        path.iter()
            .find(|e| e.id == c.watermark)
            .map(|e| (e.seq, c.rounds))
    });
    let cleared = match watermark {
        Some((seq, rounds)) => cleared_in(&entries, log, seq, rounds),
        None => HashSet::new(),
    };
    (entries, tail_at.is_some(), cleared)
}
