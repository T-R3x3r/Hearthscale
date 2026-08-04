//! `read_file` and `list_files`.
//!
//! `read_file` transparently extracts text from Office documents and PDFs —
//! a work agent is pointed at a folder of those on its first outing, and
//! returning binary garbage there is the product failing at the thing it was
//! asked to do. It pages by **line** and returns numbered lines, which is what
//! a continuation hint can reference and what `edit_file` will later anchor
//! `find` strings against.

use std::path::Path;
use std::time::SystemTime;

use futures_util::future::BoxFuture;
use serde_json::{json, Value};

use super::super::policy::Tier;
use super::{clamp_line, str_arg, Tool, ToolContext};

const DEFAULT_MAX_LINES: u64 = 300;
const MAX_LINE_CHARS: usize = 500;
/// Total cap per result: one `read_file` on a log must not evict the whole
/// conversation from an 8K window.
const MAX_RESULT_BYTES: usize = 16 * 1024;
const MAX_FILE_BYTES: u64 = 50 * 1024 * 1024;
const MAX_LIST_ENTRIES: usize = 200;

pub struct ReadFile;

impl Tool for ReadFile {
    fn name(&self) -> &'static str {
        "read_file"
    }

    fn description(&self) -> &'static str {
        "Read a file and return its text as numbered lines. Understands Word, Excel, PowerPoint \
         and PDF documents as well as plain text. Read-only."
    }

    fn parameters(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "path": { "type": "string", "description": "absolute path of the file to read" },
                "start_line": { "type": "integer", "description": "first line to return (default: 1)" },
                "max_lines": { "type": "integer", "description": "how many lines to return (default: 300)" },
            },
            "required": ["path"],
        })
    }

    fn tier(&self) -> Option<Tier> {
        Some(Tier::ReadLocal)
    }

    fn title(&self, args: &Value) -> String {
        format!("Reading {}", file_name(args))
    }

    fn run<'a>(
        &'a self,
        ctx: &'a ToolContext,
        args: &'a Value,
    ) -> BoxFuture<'a, Result<String, String>> {
        let policy = ctx.policy.clone();
        let args = args.clone();
        Box::pin(async move {
            // Extraction can chew on a large PDF for a while; keep the
            // runtime's other work (heartbeats, the socket) unblocked.
            tokio::task::spawn_blocking(move || {
                let path = policy.check_path(str_arg(&args, "path")?)?;
                let start = args["start_line"].as_u64().unwrap_or(1).max(1) as usize;
                let max_lines =
                    args["max_lines"].as_u64().unwrap_or(DEFAULT_MAX_LINES).clamp(1, 2_000)
                        as usize;
                page(&extract_text(&path)?, start, max_lines)
            })
            .await
            .map_err(|error| format!("read_file crashed: {error}"))?
        })
    }
}

/// The whole file as text, whatever its format.
fn extract_text(path: &Path) -> Result<String, String> {
    let shown = path.display();
    let meta = std::fs::metadata(path).map_err(|_| {
        format!("{shown} does not exist. Use list_files to see what is actually there.")
    })?;
    if meta.is_dir() {
        return Err(format!("{shown} is a folder — use list_files to see its contents."));
    }
    if meta.len() > MAX_FILE_BYTES {
        return Err(format!(
            "{shown} is {} — too large to read. Use search_files to find the part you need.",
            size(meta.len())
        ));
    }

    let extension = path
        .extension()
        .map(|ext| ext.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    match extension.as_str() {
        "docx" | "xlsx" | "pptx" | "doc" | "xls" | "ppt" => office_oxide::Document::open(path)
            .map(|doc| doc.plain_text())
            .map_err(|error| format!("could not read {shown}: {error}")),
        "pdf" => {
            let doc = pdf_oxide::PdfDocument::open(path)
                .map_err(|error| format!("could not read {shown}: {error}"))?;
            let pages = doc
                .page_count()
                .map_err(|error| format!("could not read {shown}: {error}"))?;
            let mut text = String::new();
            for index in 0..pages {
                if !text.is_empty() {
                    text.push_str("\n\n");
                }
                text.push_str(
                    &doc.extract_text(index)
                        .map_err(|error| format!("page {} of {shown}: {error}", index + 1))?,
                );
            }
            Ok(text)
        }
        _ => {
            let bytes = std::fs::read(path).map_err(|error| format!("{shown}: {error}"))?;
            if bytes.iter().take(8_192).any(|byte| *byte == 0) {
                return Err(format!(
                    "{shown} looks like a binary file; read_file handles text and \
                     Word/Excel/PowerPoint/PDF documents."
                ));
            }
            Ok(String::from_utf8_lossy(&bytes).into_owned())
        }
    }
}

/// Numbered lines with a continuation hint whenever anything was left out.
fn page(text: &str, start: usize, max_lines: usize) -> Result<String, String> {
    let lines: Vec<&str> = text.lines().collect();
    let total = lines.len();
    if total == 0 {
        return Ok("(the file is empty)".to_owned());
    }
    if start > total {
        return Err(format!(
            "start_line={start} is past the end — the file has {total} lines."
        ));
    }

    let mut out = String::new();
    let mut last = start - 1;
    for (offset, line) in lines[start - 1..].iter().take(max_lines).enumerate() {
        out.push_str(&format!("{}: {}\n", start + offset, clamp_line(line, MAX_LINE_CHARS)));
        last = start + offset;
        if out.len() >= MAX_RESULT_BYTES {
            break;
        }
    }

    if last < total {
        out.push_str(&format!(
            "\nshowing lines {start}–{last} of {total} — call again with start_line={} for more",
            last + 1
        ));
    }
    Ok(out)
}

pub struct ListFiles;

impl Tool for ListFiles {
    fn name(&self) -> &'static str {
        "list_files"
    }

    fn description(&self) -> &'static str {
        "List a folder's entries with each file's size and how recently it changed. Prefer \
         search_files when you are looking for content rather than names. Read-only."
    }

    fn parameters(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "path": { "type": "string", "description": "absolute path of the folder to list" },
                "pattern": { "type": "string", "description": "only show names matching this glob, e.g. *.xlsx" },
            },
            "required": ["path"],
        })
    }

    fn tier(&self) -> Option<Tier> {
        Some(Tier::ReadLocal)
    }

    fn title(&self, args: &Value) -> String {
        format!("Listing {}", file_name(args))
    }

    fn run<'a>(
        &'a self,
        ctx: &'a ToolContext,
        args: &'a Value,
    ) -> BoxFuture<'a, Result<String, String>> {
        let policy = ctx.policy.clone();
        let args = args.clone();
        Box::pin(async move {
            tokio::task::spawn_blocking(move || list(&policy, &args))
                .await
                .map_err(|error| format!("list_files crashed: {error}"))?
        })
    }
}

fn list(policy: &crate::agent::policy::Policy, args: &Value) -> Result<String, String> {
    let path = policy.check_path(str_arg(args, "path")?)?;
    let shown = path.display();

    let glob = match args.get("pattern").and_then(Value::as_str) {
        Some(pattern) => Some(
            globset::GlobBuilder::new(pattern)
                .case_insensitive(true)
                .build()
                .map_err(|error| format!("pattern {pattern} is not a valid glob: {error}"))?
                .compile_matcher(),
        ),
        None => None,
    };

    let entries = std::fs::read_dir(&path).map_err(|error| {
        format!("could not list {shown}: {error}. Use list_files on a folder that exists.")
    })?;

    let mut total = 0usize;
    let mut rows: Vec<(String, String)> = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if let Some(glob) = &glob {
            if !glob.is_match(&name) {
                continue;
            }
        }
        total += 1;
        if rows.len() >= MAX_LIST_ENTRIES {
            continue;
        }
        let describe = match entry.metadata() {
            Ok(meta) if meta.is_dir() => "folder".to_owned(),
            Ok(meta) => format!(
                "{}, modified {}",
                size(meta.len()),
                meta.modified().map(age).unwrap_or_else(|_| "unknown".to_owned())
            ),
            Err(_) => "unreadable".to_owned(),
        };
        rows.push((name, describe));
    }

    if total == 0 {
        return Ok(match glob {
            Some(_) => format!("nothing in {shown} matches that pattern."),
            None => format!("{shown} is empty."),
        });
    }

    rows.sort_by(|a, b| a.0.to_lowercase().cmp(&b.0.to_lowercase()));
    let mut out: String =
        rows.iter().map(|(name, describe)| format!("{name} — {describe}\n")).collect();
    if total > MAX_LIST_ENTRIES {
        out.push_str(&format!(
            "\nshowing {MAX_LIST_ENTRIES} of {total} entries — pass pattern to narrow the list"
        ));
    }
    Ok(out)
}

/// `notes.md`, or the raw argument when it has no final component.
fn file_name(args: &Value) -> String {
    let raw = args.get("path").and_then(Value::as_str).unwrap_or("…");
    Path::new(raw)
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| raw.to_owned())
}

fn size(bytes: u64) -> String {
    match bytes {
        0..=1_023 => format!("{bytes} B"),
        1_024..=1_048_575 => format!("{:.1} KB", bytes as f64 / 1_024.0),
        1_048_576..=1_073_741_823 => format!("{:.1} MB", bytes as f64 / 1_048_576.0),
        _ => format!("{:.1} GB", bytes as f64 / 1_073_741_824.0),
    }
}

/// "2h ago" — precise enough for "the most recent one", with no date library.
fn age(modified: SystemTime) -> String {
    let Ok(elapsed) = SystemTime::now().duration_since(modified) else {
        return "just now".to_owned();
    };
    let seconds = elapsed.as_secs();
    match seconds {
        0..=59 => "just now".to_owned(),
        60..=3_599 => format!("{}m ago", seconds / 60),
        3_600..=86_399 => format!("{}h ago", seconds / 3_600),
        _ => format!("{}d ago", seconds / 86_400),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paging_hints_at_the_continuation() {
        let text = (1..=10).map(|n| format!("line {n}")).collect::<Vec<_>>().join("\n");
        let out = page(&text, 1, 4).unwrap();
        assert!(out.starts_with("1: line 1\n"));
        assert!(out.contains("showing lines 1–4 of 10"), "got: {out}");
        assert!(out.contains("start_line=5"), "the hint must say how to continue: {out}");
    }

    #[test]
    fn a_full_read_carries_no_hint() {
        let out = page("only line", 1, 300).unwrap();
        assert_eq!(out, "1: only line\n");
    }

    #[test]
    fn reading_past_the_end_explains_the_file_length() {
        let error = page("one\ntwo", 9, 10).unwrap_err();
        assert!(error.contains("2 lines"), "got: {error}");
    }

    #[test]
    fn a_multibyte_line_is_cut_at_a_char_boundary() {
        let long = "é".repeat(MAX_LINE_CHARS);
        let out = page(&long, 1, 1).unwrap();
        assert!(out.contains("[line truncated]"));
    }

    #[test]
    fn sizes_and_ages_read_like_a_human_wrote_them() {
        assert_eq!(size(512), "512 B");
        assert_eq!(size(4_198), "4.1 KB");
        assert_eq!(age(SystemTime::now() - std::time::Duration::from_secs(7_200)), "2h ago");
    }
}
