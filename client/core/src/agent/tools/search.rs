//! `search_files` — a work tool, not a code tool: it is how the agent finds
//! "the invoice from March". Built on ripgrep's own libraries (`ignore`,
//! `grep-searcher`) so gitignore handling, encoding detection and binary
//! skipping come for free.

use std::path::PathBuf;

use futures_util::future::BoxFuture;
use grep_regex::{RegexMatcher, RegexMatcherBuilder};
use grep_searcher::{BinaryDetection, SearcherBuilder};
use serde_json::{json, Value};

use super::super::policy::{Policy, Tier};
use super::{clamp_line, str_arg, Tool, ToolContext};

const MAX_MATCHES: usize = 60;
const MAX_MATCH_LINE_CHARS: usize = 240;

pub struct SearchFiles;

impl Tool for SearchFiles {
    fn name(&self) -> &'static str {
        "search_files"
    }

    fn description(&self) -> &'static str {
        "Search inside files under the granted folders and return matches as file:line:text. \
         Prefer this over reading files one by one when you are locating something. Read-only."
    }

    fn parameters(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "query": { "type": "string", "description": "text or regular expression to find" },
                "path": { "type": "string", "description": "folder to search (default: every granted folder)" },
            },
            "required": ["query"],
        })
    }

    fn tier(&self) -> Option<Tier> {
        Some(Tier::ReadLocal)
    }

    fn title(&self, args: &Value) -> String {
        match args.get("query").and_then(Value::as_str) {
            Some(query) => format!("Searching for “{}”", clamp_line(query, 60)),
            None => "Searching".to_owned(),
        }
    }

    fn run<'a>(
        &'a self,
        ctx: &'a ToolContext,
        args: &'a Value,
    ) -> BoxFuture<'a, Result<String, String>> {
        let policy = ctx.policy();
        let args = args.clone();
        Box::pin(async move {
            tokio::task::spawn_blocking(move || search(&policy, &args))
                .await
                .map_err(|error| format!("search_files crashed: {error}"))?
        })
    }
}

fn search(policy: &Policy, args: &Value) -> Result<String, String> {
    let query = str_arg(args, "query")?;

    let roots: Vec<PathBuf> = match args.get("path").and_then(Value::as_str) {
        Some(path) => vec![policy.check_path(path)?],
        None => {
            let folders: Vec<PathBuf> =
                policy.folders().iter().map(|folder| folder.path.clone()).collect();
            if folders.is_empty() {
                return Err(format!(
                    "there is nothing to search. Granted folders: {}",
                    policy.granted()
                ));
            }
            folders
        }
    };

    let matcher = build_matcher(query)?;
    let mut searcher =
        SearcherBuilder::new().binary_detection(BinaryDetection::quit(0)).line_number(true).build();

    let mut matches: Vec<String> = Vec::new();
    let mut walk = ignore::WalkBuilder::new(&roots[0]);
    for root in &roots[1..] {
        walk.add(root);
    }

    for entry in walk.build().flatten() {
        if matches.len() >= MAX_MATCHES {
            break;
        }
        if !entry.file_type().is_some_and(|kind| kind.is_file()) {
            continue;
        }
        let path = entry.path().to_path_buf();
        // A file the searcher cannot decode is skipped, not fatal — the
        // search still answers from everything it could read.
        let _ = searcher.search_path(
            &matcher,
            &path,
            grep_searcher::sinks::UTF8(|line_number, line| {
                matches.push(format!(
                    "{}:{line_number}:{}",
                    path.display(),
                    clamp_line(line.trim_end(), MAX_MATCH_LINE_CHARS)
                ));
                Ok(matches.len() < MAX_MATCHES)
            }),
        );
    }

    if matches.is_empty() {
        return Ok(format!(
            "no matches for “{query}” under {}",
            roots.iter().map(|r| r.display().to_string()).collect::<Vec<_>>().join(", ")
        ));
    }

    let capped = matches.len() >= MAX_MATCHES;
    let mut out = matches.join("\n");
    if capped {
        out.push_str(&format!(
            "\n\nshowing the first {MAX_MATCHES} matches — refine the query to narrow them"
        ));
    }
    Ok(out)
}

/// The query as a regex, or — when it is not a valid one — as literal text.
/// Smart case, like ripgrep: a lowercase query matches case-insensitively.
fn build_matcher(query: &str) -> Result<RegexMatcher, String> {
    let mut builder = RegexMatcherBuilder::new();
    builder.case_smart(true);
    builder
        .build(query)
        .or_else(|_| builder.build(&regex_escape(query)))
        .map_err(|error| format!("could not search for “{query}”: {error}"))
}

fn regex_escape(text: &str) -> String {
    text.chars()
        .flat_map(|c| {
            let escape = r"\.+*?()|[]{}^$#&-~".contains(c);
            escape.then_some('\\').into_iter().chain(std::iter::once(c))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn granted(dir: &std::path::Path) -> Policy {
        let mut policy = Policy::default();
        policy.grant_folder(dir.to_str().unwrap(), false).unwrap();
        policy
    }

    #[test]
    fn finds_content_and_reports_file_line_text() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("notes.md"), "milk\ninvoice from March\neggs").unwrap();

        let out = search(&granted(dir.path()), &json!({"query": "invoice"})).unwrap();
        assert!(out.contains("notes.md:2:invoice from March"), "got: {out}");
    }

    #[test]
    fn an_invalid_regex_falls_back_to_literal_text() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("a.txt"), "cost is $10 (net)").unwrap();

        let out = search(&granted(dir.path()), &json!({"query": "$10 ("})).unwrap();
        assert!(out.contains("a.txt:1:"), "literal fallback must still match: {out}");
    }

    #[test]
    fn no_grants_means_a_refusal_that_names_the_fix() {
        let error = search(&Policy::default(), &json!({"query": "x"})).unwrap_err();
        assert!(error.contains("none yet"), "got: {error}");
    }
}
