//! The `find` tool: files and folders under a root whose name or path
//! matches a glob or a plain query, ranked by how closely they match, with
//! a trailing slash on a folder. The walk prunes the deny-read set and says
//! when it stopped at its cap.

use std::path::{Path, PathBuf};

use ports::async_trait;
use ports::contract::session::SessionRoot;
use ports::policy::Target;
use serde_json::json;
use toolkit::js;
use toolkit::paths::is_inside;
use toolkit::walk::{
    WalkEntry, glob_order, glob_to_regex, is_glob, rank_matches, relative_to, walk_root,
};

use crate::dispatch::ToolRun;
use crate::roots::{nothing_at, resolve_for_body};
use crate::tools::write::file_target;
use crate::tools::{Answer, Args, Body, Outcome, Tool, definition, number_arg, string_arg};

const DEFAULT_LIMIT: f64 = 50.0;
const MAX_LIMIT: f64 = 200.0;

/// The deny-read set below a walk's start: a protected folder the policy
/// let through is walked, and protected folders beneath any other are
/// pruned.
pub fn deny_below(run: &ToolRun, start: &Path) -> Vec<PathBuf> {
    run.deny_read()
        .iter()
        .filter(|d| !is_inside(start, d))
        .cloned()
        .collect()
}

/// The base name of a relative path with `/` separators.
pub fn base_name(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

struct Find;

#[async_trait]
impl Body for Find {
    fn target(&self, args: &Args, roots: &[SessionRoot]) -> Target {
        file_target(args, roots, false)
    }

    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let asked = string_arg(args, "path", false)?;
        let (root, target) =
            resolve_for_body(&run.roots, &string_arg(args, "root", true)?, &asked)?;
        let start = Path::new(&target);
        if !start.exists() {
            return Err(nothing_at(&root, &target, &asked).into());
        }
        let query = js::trim(&string_arg(args, "query", true)?).to_string();
        let walk = walk_root(start, &deny_below(run, start));
        let limit = number_arg(args, "limit")?
            .unwrap_or(DEFAULT_LIMIT)
            .floor()
            .clamp(1.0, MAX_LIMIT) as usize;
        let matches: Vec<WalkEntry> = if is_glob(&query) {
            let pattern = glob_to_regex(&query.replace('\\', "/"));
            let mut found: Vec<WalkEntry> = walk
                .entries
                .iter()
                .map(|e| WalkEntry {
                    path: relative_to(start, Path::new(&e.path)),
                    dir: e.dir,
                })
                .filter(|e| {
                    pattern.is_match(&e.path).unwrap_or(false)
                        || pattern.is_match(base_name(&e.path)).unwrap_or(false)
                })
                .collect();
            found.sort_by(glob_order);
            found.truncate(limit);
            found
        } else {
            rank_matches(&walk.entries, &query, start, limit)
        };
        let inside = relative_to(Path::new(&root.path), start);
        let where_ = if inside == start.to_string_lossy() {
            root.handle.clone()
        } else {
            format!("{}/{inside}", root.handle)
        };
        if matches.is_empty() {
            let capped = if walk.truncated {
                " The walk stopped at its cap, so narrow it with path."
            } else {
                ""
            };
            return Ok(Answer::text(format!(
                "No file or folder under {where_} matches \"{query}\".{capped}"
            )));
        }
        let lines = matches
            .iter()
            .map(|m| {
                if m.dir {
                    format!("{}/", m.path)
                } else {
                    m.path.clone()
                }
            })
            .collect::<Vec<_>>()
            .join("\n");
        Ok(Answer::text(if walk.truncated {
            format!(
                "{lines}\n\n[The walk stopped at its cap; narrow it with path or a longer query.]"
            )
        } else {
            lines
        }))
    }
}

pub fn find_tool() -> Tool {
    Tool::core(
        definition(
            "find",
            "Finds files and folders by name under a root: a glob such as \"**/*.md\" or a plain name, ranked by closeness, folders with a trailing slash. 50 results by default, 200 at most; narrow with path. Use grep to search inside files.",
            json!({
                "type": "object",
                "properties": {
                    "root": { "type": "string", "description": "The root handle to search in" },
                    "query": { "type": "string", "description": "A glob or a name to match" },
                    "path": {
                        "type": "string",
                        "description": "A folder inside the root, or an absolute folder, to narrow the search to",
                    },
                    "limit": { "type": "number", "description": "How many results (default 50)" },
                },
                "required": ["root", "query"],
            }),
        ),
        "Find files",
        false,
        false,
        Find,
    )
    .brief("Finds files and folders by name or by a glob such as \"**/*.pdf\" under a root.")
}
