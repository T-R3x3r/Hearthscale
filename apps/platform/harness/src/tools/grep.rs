//! The `grep` tool: content search under a root as a walk, grouped by file
//! with `N: text` lines cut at 500 characters, honouring the roots and the
//! deny-read set. Binary files and files over a size bound are skipped.

use std::path::Path;

use fancy_regex::RegexBuilder;
use ports::async_trait;
use ports::contract::session::SessionRoot;
use ports::policy::Target;
use serde_json::{Value, json};
use toolkit::js;
use toolkit::walk::{glob_to_regex, relative_to, walk_root};

use crate::dispatch::ToolRun;
use crate::roots::{nothing_at, resolve_for_body};
use crate::tools::find::{base_name, deny_below};
use crate::tools::write::file_target;
use crate::tools::{
    Answer, Args, Body, Outcome, Tool, definition, number_arg, output_cap, string_arg,
};

const DEFAULT_LIMIT: f64 = 100.0;
const MAX_LIMIT: f64 = 500.0;
const LINE_CAP: usize = 500;
/// Files larger than this are not searched.
const FILE_CAP: u64 = 4 * 1024 * 1024;

/// A flag argument: true, or the word true.
fn flag(args: &Args, name: &str) -> bool {
    matches!(args.get(name), Some(Value::Bool(true)))
        || args.get(name).and_then(Value::as_str) == Some("true")
}

/// A literal text as a regular expression that matches it.
fn escaped(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for c in raw.chars() {
        if ".*+?^${}()|[]\\".contains(c) {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

struct Grep;

#[async_trait]
impl Body for Grep {
    fn target(&self, args: &Args, roots: &[SessionRoot]) -> Target {
        file_target(args, roots, false)
    }

    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let asked = string_arg(args, "path", false)?;
        let (root, target) =
            resolve_for_body(&run.roots, &string_arg(args, "root", true)?, &asked)?;
        let start = Path::new(&target);
        let raw = string_arg(args, "pattern", true)?;
        let source = if flag(args, "literal") {
            escaped(&raw)
        } else {
            raw.clone()
        };
        let pattern = RegexBuilder::new(&source)
            .case_insensitive(flag(args, "ignoreCase"))
            .build()
            .map_err(|e| format!("the pattern does not parse: {e}"))?;
        let only = match args.get("glob") {
            Some(Value::String(glob)) if !glob.is_empty() => {
                Some(glob_to_regex(&glob.replace('\\', "/")))
            }
            _ => None,
        };
        let context = number_arg(args, "context")?.unwrap_or(0.0).floor().max(0.0) as usize;
        let limit = number_arg(args, "limit")?
            .unwrap_or(DEFAULT_LIMIT)
            .floor()
            .clamp(1.0, MAX_LIMIT) as usize;
        let cap = output_cap(run.room);

        let walk = walk_root(start, &deny_below(run, start));
        let single = !std::fs::metadata(start)
            .map_err(|e| {
                if e.kind() == std::io::ErrorKind::NotFound {
                    nothing_at(&root, &target, &asked)
                } else {
                    toolkit::files::node_words(&e, "stat", start)
                }
            })?
            .is_dir();
        let candidates: Vec<String> = if single {
            vec![start.to_string_lossy().into_owned()]
        } else {
            walk.entries
                .iter()
                .filter(|e| !e.dir)
                .map(|e| e.path.clone())
                .collect()
        };
        let mut groups: Vec<String> = Vec::new();
        let mut hits = 0;
        let mut size = 0;
        let mut stopped = false;
        for file in candidates {
            if run.signal.is_cancelled() {
                break;
            }
            let rel = relative_to(start, Path::new(&file));
            if let Some(only) = &only
                && !only.is_match(&rel).unwrap_or(false)
                && !only.is_match(base_name(&rel)).unwrap_or(false)
            {
                continue;
            }
            let Ok(info) = std::fs::metadata(&file) else {
                continue;
            };
            if info.len() > FILE_CAP {
                continue;
            }
            let Ok(bytes) = std::fs::read(&file) else {
                continue;
            };
            if bytes[..bytes.len().min(8192)].contains(&0) {
                continue;
            }
            let text = String::from_utf8_lossy(&bytes);
            let mut lines: Vec<&str> = text.split('\n').collect();
            let count = lines.len();
            for line in &mut lines[..count - 1] {
                *line = line.strip_suffix('\r').unwrap_or(line);
            }
            let mut rows: Vec<String> = Vec::new();
            for i in 0..lines.len() {
                if !pattern.is_match(lines[i]).unwrap_or(false) {
                    continue;
                }
                hits += 1;
                let from = i.saturating_sub(context);
                let to = lines.len().min(i + context + 1);
                for (k, line) in lines.iter().enumerate().take(to).skip(from) {
                    let shown = if js::length(line) > LINE_CAP {
                        format!("{} […]", js::slice(line, 0, LINE_CAP))
                    } else {
                        line.to_string()
                    };
                    let mark = if k == i { ':' } else { '-' };
                    rows.push(format!("{}{mark} {shown}", k + 1));
                }
                if context > 0 {
                    rows.push("--".into());
                }
                if hits >= limit {
                    break;
                }
            }
            if rows.is_empty() {
                continue;
            }
            let label = if single { root.handle.clone() } else { rel };
            let group = format!("{label}\n{}", rows.join("\n"));
            size += group.len() + 2;
            if size > cap {
                stopped = true;
                break;
            }
            groups.push(group);
            if hits >= limit {
                stopped = true;
                break;
            }
        }
        if groups.is_empty() {
            let capped = if walk.truncated {
                " The walk stopped at its cap."
            } else {
                ""
            };
            return Ok(Answer::text(format!(
                "No line under {} matches /{raw}/.{capped}",
                root.handle
            )));
        }
        let mut out = groups.join("\n\n");
        if stopped {
            out.push_str(&format!(
                "\n\n[Stopped at {hits} hits; narrow the search with path, glob or a longer pattern.]"
            ));
        } else if walk.truncated {
            out.push_str("\n\n[The walk stopped at its cap; narrow it with path.]");
        }
        Ok(Answer::text(out))
    }
}

pub fn grep_tool() -> Tool {
    Tool::core(
        definition(
            "grep",
            "Searches inside files under a root for a regular expression (or a literal with literal=true), answering hits grouped by file as \"N: text\". 100 hits by default; narrow with path or glob. Use read to open a file it names.",
            json!({
                "type": "object",
                "properties": {
                    "root": { "type": "string", "description": "The root handle to search in" },
                    "pattern": {
                        "type": "string",
                        "description": "A regular expression, or a literal string with literal=true",
                    },
                    "path": {
                        "type": "string",
                        "description": "A folder inside the root, or an absolute folder, to narrow the search to",
                    },
                    "glob": { "type": "string", "description": "Only files whose path matches, such as \"**/*.ts\"" },
                    "ignoreCase": { "type": "boolean" },
                    "literal": { "type": "boolean", "description": "Match the pattern as plain text" },
                    "context": { "type": "number", "description": "Lines of context around each hit" },
                    "limit": { "type": "number", "description": "How many hits (default 100)" },
                },
                "required": ["root", "pattern"],
            }),
        ),
        "Search in files",
        false,
        false,
        Grep,
    )
    .brief("Searches inside the files under a root for a regular expression, or for plain text with literal=true.")
}
