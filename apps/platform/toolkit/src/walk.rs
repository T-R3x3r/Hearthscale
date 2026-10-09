//! The workspace walker: one bounded breadth-first walk under a root, and
//! the ranking every search result is ordered by. The walk prunes each
//! deny-read subtree, so a broad granted root never becomes a way to
//! enumerate a credential store, and it prunes `.git` and `node_modules`,
//! which no search is ever asking for.

use std::cmp::Ordering;
use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use fancy_regex::{Regex, RegexBuilder};

use crate::js;
use crate::paths::{is_inside, is_inside_any, resolve};

/// The caps: a walk answers a keystroke, so it stops at whichever comes
/// first and says so.
const MAX_ENTRIES: usize = 20_000;
const MAX_TIME: Duration = Duration::from_millis(250);

/// One entry the walk found, by its absolute path or, once ranked, its
/// path relative to the base.
#[derive(Debug, Clone, PartialEq)]
pub struct WalkEntry {
    pub path: String,
    pub dir: bool,
}

pub struct Walk {
    pub entries: Vec<WalkEntry>,
    /// The walk stopped at a cap.
    pub truncated: bool,
}

pub fn walk_root(root: &Path, deny: &[PathBuf]) -> Walk {
    let mut entries = Vec::new();
    let deadline = Instant::now() + MAX_TIME;
    let mut queue = VecDeque::from([resolve(root)]);
    let mut truncated = false;
    while let Some(dir) = queue.pop_front() {
        if Instant::now() > deadline {
            truncated = true;
            break;
        }
        let Ok(listing) = std::fs::read_dir(&dir) else {
            continue;
        };
        for item in listing.flatten() {
            let is_dir = item.file_type().is_ok_and(|t| t.is_dir());
            let name = item.file_name().to_string_lossy().into_owned();
            if is_dir && (name == ".git" || name == "node_modules") {
                continue;
            }
            let path = dir.join(&name);
            if is_inside_any(&path, deny) {
                continue;
            }
            entries.push(WalkEntry {
                path: path.to_string_lossy().into_owned(),
                dir: is_dir,
            });
            if is_dir {
                queue.push_back(path);
            }
            if entries.len() >= MAX_ENTRIES {
                truncated = true;
                break;
            }
        }
        if truncated {
            break;
        }
    }
    Walk { entries, truncated }
}

/// How well one string answers the query: exact, then prefix, then a hit
/// that starts at a word boundary, then a plain substring, then nothing.
fn tier(text: &str, query: &str) -> u8 {
    if text == query {
        return 4;
    }
    if text.starts_with(query) {
        return 3;
    }
    match text.find(query) {
        None => 0,
        Some(at) => match text[..at].chars().last() {
            Some('-' | '_' | '/' | '.') => 2,
            _ => 1,
        },
    }
}

/// A match on the name always outranks a match on the rest of the path.
fn score(name: &str, path: &str, query: &str) -> u8 {
    let named = tier(name, query);
    if named > 0 {
        named + 4
    } else {
        tier(path, query)
    }
}

/// The entries that answer the query, each with how well it does, its path
/// made relative to `base` and its separators written as `/`, the form a
/// match is scored against. A path outside `base` keeps its absolute form.
pub fn matches(entries: &[WalkEntry], query: &str, base: &Path) -> Vec<(WalkEntry, u8)> {
    let wanted = js::trim(query).to_lowercase().replace('\\', "/");
    let mut scored: Vec<(WalkEntry, u8)> = Vec::new();
    for entry in entries {
        let path = relative_to(base, Path::new(&entry.path));
        let lower = path.to_lowercase();
        let name = lower.rsplit('/').next().unwrap_or(&lower);
        let found = if wanted.is_empty() {
            1
        } else {
            score(name, &lower, &wanted)
        };
        if found == 0 {
            continue;
        }
        scored.push((
            WalkEntry {
                path,
                dir: entry.dir,
            },
            found,
        ));
    }
    scored
}

/// Orders matches best first: the better score, then the shorter path,
/// then the paths in locale order.
pub fn best_first<T>(scored: &mut [(T, u8)], path: impl Fn(&T) -> &str) {
    scored.sort_by(|a, b| {
        b.1.cmp(&a.1)
            .then_with(|| js::length(path(&a.0)).cmp(&js::length(path(&b.0))))
            .then_with(|| js::locale_compare(path(&a.0), path(&b.0)))
    });
}

/// The ranked answer: the matches best first, at most `limit`.
pub fn rank_matches(
    entries: &[WalkEntry],
    query: &str,
    base: &Path,
    limit: usize,
) -> Vec<WalkEntry> {
    let mut scored = matches(entries, query, base);
    best_first(&mut scored, |e| &e.path);
    scored.into_iter().take(limit).map(|(e, _)| e).collect()
}

/// A path relative to `base` with `/` separators, or the path as it is
/// when it is `base` itself or lies outside it.
pub fn relative_to(base: &Path, path: &Path) -> String {
    let base = resolve(base);
    let path = resolve(path);
    if !is_inside(&path, &base) || crate::paths::same_path(&path, &base) {
        return path.to_string_lossy().into_owned();
    }
    let depth = base.components().count();
    path.components()
        .skip(depth)
        .map(|c| c.as_os_str().to_string_lossy().into_owned())
        .collect::<Vec<_>>()
        .join("/")
}

/// A glob over a relative path with `/` separators: `*` inside a segment,
/// `**` across segments, `?` one character; matched without regard to
/// case.
pub fn glob_to_regex(glob: &str) -> Regex {
    let chars: Vec<char> = glob.chars().collect();
    let mut out = String::from("^");
    let mut i = 0;
    while i < chars.len() {
        match chars[i] {
            '*' if chars.get(i + 1) == Some(&'*') => {
                out.push_str(".*");
                i += 1;
                if chars.get(i + 1) == Some(&'/') {
                    i += 1;
                }
            }
            '*' => out.push_str("[^/]*"),
            '?' => out.push_str("[^/]"),
            c if ".+^${}()|[]\\".contains(c) => {
                out.push('\\');
                out.push(c);
            }
            c => out.push(c),
        }
        i += 1;
    }
    out.push('$');
    RegexBuilder::new(&out)
        .case_insensitive(true)
        .build()
        .expect("an escaped glob is a regular expression")
}

/// Whether a find query is a glob rather than a name.
pub fn is_glob(query: &str) -> bool {
    query.contains(['*', '?', '['])
}

/// Sorts the matches of a glob: shorter paths first, then by locale.
pub fn glob_order(a: &WalkEntry, b: &WalkEntry) -> Ordering {
    js::length(&a.path)
        .cmp(&js::length(&b.path))
        .then_with(|| js::locale_compare(&a.path, &b.path))
}
