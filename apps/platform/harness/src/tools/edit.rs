//! The `edit` tool: exact-text replacements with the fuzzy space and the
//! uniqueness rules of the matcher. The answer is the changed region with
//! its line numbers, so no second read is needed; a miss names the lines
//! nearest to what was looked for.

use std::collections::HashSet;
use std::path::Path;

use ports::async_trait;
use ports::contract::session::SessionRoot;
use ports::policy::Target;
use serde_json::{Value, json};
use toolkit::edit_match::{
    Edit, apply_edits, detect_line_ending, normalize_to_lf, restore_line_endings, strip_bom,
};
use toolkit::files::{atomic_write, node_words};
use toolkit::js;

use crate::dispatch::ToolRun;
use crate::roots::{nothing_at, resolve_for_body, write_refusal};
use crate::tools::read::numbered;
use crate::tools::write::file_target;
use crate::tools::{Answer, Args, Body, Outcome, Tool, definition, string_arg};

/// Lines of context shown around a changed region.
const CONTEXT: usize = 2;

/// The words of a line as JavaScript's `\W+` splits them.
fn words(line: &str) -> Vec<String> {
    line.to_lowercase()
        .split(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
        .map(String::from)
        .collect()
}

/// The lines of a file that look most like the first line of a missed
/// edit: the same trimmed text, else the most shared words.
fn nearest(lines: &[&str], wanted: &str) -> String {
    let probe = wanted
        .split('\n')
        .find(|l| !js::trim(l).is_empty())
        .unwrap_or("");
    let wanted_words: HashSet<String> = words(probe).into_iter().filter(|w| w.len() > 2).collect();
    let mut best_at: Option<usize> = None;
    let mut best = 0usize;
    let mut exact = false;
    for (i, line) in lines.iter().enumerate() {
        if !js::trim(probe).is_empty() && js::trim(line) == js::trim(probe) {
            best_at = Some(i);
            exact = true;
            continue;
        }
        if exact {
            continue;
        }
        let shared = words(line)
            .iter()
            .filter(|w| wanted_words.contains(*w))
            .count();
        if shared > best {
            best = shared;
            best_at = Some(i);
        }
    }
    let Some(at) = best_at else {
        return String::new();
    };
    let from = at.saturating_sub(CONTEXT);
    let to = lines.len().min(at + CONTEXT + 1);
    let shown: Vec<String> = lines[from..to].iter().map(|l| l.to_string()).collect();
    format!("\nThe nearest lines:\n{}", numbered(&shown, from + 1))
}

fn check_edits(value: Option<&Value>) -> Result<Vec<Edit>, String> {
    let Some(Value::Array(edits)) = value.filter(|v| v.as_array().is_some_and(|a| !a.is_empty()))
    else {
        return Err("\"edits\" must be a non-empty list".into());
    };
    edits
        .iter()
        .enumerate()
        .map(|(i, edit)| {
            match (
                edit.get("oldText").and_then(Value::as_str),
                edit.get("newText").and_then(Value::as_str),
            ) {
                (Some(old), Some(new)) => Ok(Edit {
                    old_text: old.to_string(),
                    new_text: new.to_string(),
                }),
                _ => Err(format!("edits[{i}] must have oldText and newText strings")),
            }
        })
        .collect()
}

/// The lines that differ between two versions, with context and the new
/// numbering: the first and last changed line bound the region.
fn changed_region(before: &[&str], after: &[&str]) -> String {
    let mut head = 0;
    while head < before.len() && head < after.len() && before[head] == after[head] {
        head += 1;
    }
    let mut tail_before = before.len() as isize - 1;
    let mut tail_after = after.len() as isize - 1;
    while tail_before >= head as isize
        && tail_after >= head as isize
        && before[tail_before as usize] == after[tail_after as usize]
    {
        tail_before -= 1;
        tail_after -= 1;
    }
    let from = head.saturating_sub(CONTEXT);
    let to = after.len().min((tail_after + 1) as usize + CONTEXT);
    let removed = tail_before - head as isize + 1;
    let added = tail_after - head as isize + 1;
    let plural = if removed == 1 { "" } else { "s" };
    let shown: Vec<String> = after[from..to.max(from)]
        .iter()
        .map(|l| l.to_string())
        .collect();
    format!(
        "Replaced {removed} line{plural} with {added} at line {}.\n{}",
        head + 1,
        numbered(&shown, from + 1)
    )
}

struct EditTool;

#[async_trait]
impl Body for EditTool {
    fn target(&self, args: &Args, roots: &[SessionRoot]) -> Target {
        file_target(args, roots, true)
    }

    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let asked = string_arg(args, "path", true)?;
        let (root, target) =
            resolve_for_body(&run.roots, &string_arg(args, "root", true)?, &asked)?;
        if let Some(refusal) = write_refusal(&root) {
            return Err(refusal.into());
        }
        let path = Path::new(&target);
        let edits = check_edits(args.get("edits"))?;
        let held = std::fs::read(path).map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                nothing_at(&root, &target, &asked)
            } else {
                node_words(&e, "open", path)
            }
        })?;
        let held = String::from_utf8_lossy(&held);
        let (bom, original) = strip_bom(&held);
        let ending = detect_line_ending(original);
        let before = normalize_to_lf(original);
        let after = apply_edits(&before, &edits, &target).map_err(|message| {
            // The message names the edit it missed as edits[i] when there
            // are several.
            let index = message
                .split_once("edits[")
                .and_then(|(_, rest)| rest.split_once(']'))
                .and_then(|(n, _)| n.parse::<usize>().ok())
                .unwrap_or(0);
            let missed = if message.starts_with("Could not find") {
                let lines: Vec<&str> = before.split('\n').collect();
                nearest(&lines, &edits[index.min(edits.len() - 1)].old_text)
            } else {
                String::new()
            };
            format!("{message}{missed}")
        })?;
        run.keep_previous(path)?;
        atomic_write(
            path,
            format!("{bom}{}", restore_line_endings(&after, ending)).as_bytes(),
        )
        .map_err(|e| node_words(&e, "open", path))?;
        run.wrote(&target);
        run.mark_read(&target);
        let before_lines: Vec<&str> = before.split('\n').collect();
        let after_lines: Vec<&str> = after.split('\n').collect();
        Ok(Answer::text(changed_region(&before_lines, &after_lines)))
    }
}

pub fn edit_tool() -> Tool {
    Tool::core(
        definition(
            "edit",
            "Replaces exact text in a file. Each oldText must appear exactly once; include enough surrounding lines to make it unique. Minor whitespace differences are tolerated. Answers with the changed lines and their numbers.",
            json!({
                "type": "object",
                "properties": {
                    "root": { "type": "string", "description": "The root handle the path is inside" },
                    "path": { "type": "string", "description": "The path inside the root, or an absolute path" },
                    "edits": {
                        "type": "array",
                        "description": "Replacements to apply, in order",
                        "items": {
                            "type": "object",
                            "properties": {
                                "oldText": { "type": "string", "description": "Exact text to replace" },
                                "newText": { "type": "string", "description": "Text to replace it with" },
                            },
                            "required": ["oldText", "newText"],
                        },
                    },
                },
                "required": ["root", "path", "edits"],
            }),
        ),
        "Edit a file",
        true,
        false,
        EditTool,
    )
}
