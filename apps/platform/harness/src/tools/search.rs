//! The `file_search` tool: the person's files in the places of the file index,
//! by their words and their meaning, as far as the conversation may read
//! them without a card: inside its roots, and at Full access and Bypass
//! all permissions wherever a read reaches. The conversation's place, when
//! the person chose one, narrows it. Each hit names its file, its page and
//! lines, and the root and path `read` opens it by, and comes with a link
//! to the file at that page. A search that points at one file, whose file
//! holds the two best hits or the only one, gives that file whole when its
//! text takes at most 45 % of the call's room in the window. The answer's
//! first line says which way the search answered.

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use ports::async_trait;
use ports::contract::authority::PermissionLevel;
use ports::contract::backend::IndexHit;
use ports::contract::index::{IndexLeg, IndexPlace, IndexPlaceKind};
use ports::contract::session::{Content, RootKind, SessionRoot, Structured};
use ports::index::{Page, Reads, Search as Asked};
use serde_json::{Value, json};
use toolkit::fence::fenced;
use toolkit::paths::{is_inside, is_inside_any, resolve};
use toolkit::tokens::tokens_of;

use crate::dispatch::ToolRun;
use crate::roots::{root_holds, slashed};
use crate::tools::{
    Answer, Args, Body, Outcome, Tool, definition, file_link, number_arg, page_words,
};

/// The hits a search answers when the call names no limit.
const LIMIT: usize = 8;
/// The most hits a call may ask for.
const MOST: usize = 20;
/// The share of the call's room, in percent, a file given whole may take.
const WHOLE: u64 = 45;
/// The share of the call's room, in percent, the answer fills, short of
/// the room for the estimator's error.
const FILL: u64 = 90;

struct Search;

#[async_trait]
impl Body for Search {
    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let queries = queries_of(args);
        if queries.is_empty() {
            return Err("\"queries\" names at least one query".into());
        }
        let phrase = match args.get("phrase") {
            Some(Value::Bool(phrase)) => *phrase,
            Some(Value::String(phrase)) => phrase == "true",
            _ => false,
        };
        let limit = number_arg(args, "limit")?
            .map_or(LIMIT, |limit| (limit.floor().max(1.0) as usize).min(MOST));
        let index = &run.harness().ports.index;
        let places = index.places();
        if places.is_empty() {
            return Ok(Answer::text(unindexed(run)));
        }
        let place = run.search_place().map(String::from);
        let scope = match &place {
            None => "every place this conversation may read".to_string(),
            Some(id) => match places.iter().find(|held| held.id == *id) {
                Some(held) => place_words(held),
                None => return Err("The place the person chose for this conversation's searches is no longer in the index. The person can choose another place, or every place, in the composer.".into()),
            },
        };
        let found = index
            .search(
                &run.app,
                Asked {
                    queries,
                    phrase,
                    place,
                    limit,
                },
                reads_of(run),
                &run.signal,
            )
            .await?;
        let mut notes: Vec<String> = found
            .unavailable
            .iter()
            .map(|missing| {
                let leg = match missing.leg {
                    IndexLeg::Words => "The words were not searched",
                    IndexLeg::Vectors => "The meanings were not searched",
                    IndexLeg::Rerank => "The rerank model did not order the hits",
                };
                format!("{leg}: {}", missing.reason)
            })
            .collect();
        if found.hits.is_empty() {
            let waiting: u64 = index
                .status()
                .map(|status| status.places.iter().map(|held| held.waiting).sum())
                .unwrap_or(0);
            let mut text = format!("Searched {scope}: nothing matches.");
            if waiting > 0 {
                text.push_str(&format!(
                    " The index has not read {waiting} files yet, so a later search may find more."
                ));
            }
            notes.insert(0, text);
            return Ok(Answer::text(notes.join("\n")));
        }
        let room = run.room * FILL / 100;
        let whole_room = run.room * WHOLE / 100;
        let first = &found.hits[0];
        let pointed = found
            .hits
            .get(1)
            .is_none_or(|second| second.source == first.source);
        let whole = if pointed && first.id.starts_with(['p', 'f']) {
            index
                .pages(&first.id, whole_room as usize * 4)?
                .map(|pages| pages_text(&pages))
                .filter(|text| tokens_of(text) <= whole_room)
        } else {
            None
        };
        let mut body: Vec<String> = Vec::new();
        let mut links: Vec<Content> = Vec::new();
        let mut used = tokens_of(&scope) + notes.iter().map(|note| tokens_of(note)).sum::<u64>();
        let first_name = first
            .title
            .clone()
            .unwrap_or_else(|| file_name(&first.source));
        if let Some(text) = &whole {
            let block = format!(
                "{first_name}, {}\n{text}",
                where_words(&first.source, &run.roots)
            );
            used += tokens_of(&block);
            body.push(block);
            links.extend(link_of(first, false));
        }
        let mut shown: Vec<&IndexHit> = Vec::new();
        let mut left = 0;
        for hit in found
            .hits
            .iter()
            .filter(|hit| whole.is_none() || hit.source != first.source)
        {
            let block = hit_words(shown.len() + 1, hit, &run.roots);
            let link = link_of(hit, true);
            let cost =
                tokens_of(&block) + link.as_ref().map_or(0, |link| tokens_of(&link_text(link)));
            if used + cost > room {
                left += 1;
                continue;
            }
            used += cost;
            shown.push(hit);
            body.push(block);
            links.extend(link);
        }
        let files = shown
            .iter()
            .map(|hit| hit.source.as_str())
            .collect::<HashSet<_>>()
            .len();
        let passages = format!(
            "{} {} from {files} {}",
            shown.len(),
            if shown.len() == 1 {
                "passage"
            } else {
                "passages"
            },
            if files == 1 { "file" } else { "files" },
        );
        notes.insert(
            0,
            match (&whole, shown.is_empty()) {
                (Some(_), true) => format!(
                    "Searched {scope}. Read whole: {first_name}, which the best hits lie in and which fits in the window."
                ),
                (Some(_), false) => format!(
                    "Searched {scope}. Read whole: {first_name}, which the best hits lie in and which fits in the window; then {passages} of other files."
                ),
                (None, _) => format!("Searched {scope}: {passages}."),
            },
        );
        if left > 0 {
            notes.push(format!(
                "{left} more {} did not fit in the window; read a page for more.",
                if left == 1 { "hit" } else { "hits" }
            ));
        }
        let mut content = vec![Content::Text {
            text: format!("{}\n\n{}", notes.join("\n"), body.join("\n\n")),
        }];
        content.extend(links);
        Ok(Answer {
            content,
            structured: json!({ "whole": whole.is_some() })
                .as_object()
                .cloned()
                .map(Structured),
            ..Answer::default()
        })
    }
}

/// What a search answers while the index holds no place: the tools that
/// search the files themselves, the folders the person attached first,
/// then the home folder, each by its handle and its path as the roots
/// list gives them.
fn unindexed(run: &ToolRun) -> String {
    let (own, _) = run.harness().tools_seen(&run.session, &run.app);
    let holds = |name: &str| own.iter().any(|n| n == name);
    let places: Vec<&SessionRoot> = [RootKind::Folder, RootKind::Home]
        .iter()
        .flat_map(|kind| run.roots.iter().filter(move |root| root.kind == *kind))
        .collect();
    let mut lines = vec![
        "The file index holds no place yet, so file_search reads nothing. Search the files themselves instead.".to_string(),
    ];
    if places.is_empty() {
        return lines.join(" ");
    }
    if holds("grep") && holds("find") {
        let wheres: Vec<String> = places
            .iter()
            .map(|root| format!("root \"{}\" ({})", root.handle, slashed(&root.path)))
            .collect();
        lines.push(format!(
            "grep finds words inside files and find finds files by name, in {}.",
            wheres.join(" or ")
        ));
    }
    if holds("bash") {
        let path = slashed(&places[0].path);
        lines.push(format!(
            "In bash: grep -ril \"<word>\" \"{path}\" lists the files that hold a word, and find \"{path}\" -iname \"*<name>*\" finds files by name."
        ));
    }
    lines.join(" ")
}

// The queries a call names: an array of them, or one as a string.
fn queries_of(args: &Args) -> Vec<String> {
    let trimmed = |query: &str| Some(query.trim().to_string()).filter(|query| !query.is_empty());
    match args.get("queries") {
        Some(Value::Array(queries)) => queries
            .iter()
            .filter_map(Value::as_str)
            .filter_map(trimmed)
            .collect(),
        Some(Value::String(query)) => trimmed(query).into_iter().collect(),
        _ => Vec::new(),
    }
}

fn reads_of(run: &ToolRun) -> Reads {
    reach(run.roots.clone(), run.level(), run.deny_read())
}

/// What a conversation may read without a card: inside its roots; at
/// Full access every path outside the deny-read set, and at Bypass all
/// permissions every path.
pub(crate) fn reach(roots: Vec<SessionRoot>, level: PermissionLevel, deny: &[PathBuf]) -> Reads {
    let wide = match level {
        PermissionLevel::Bypass => Some(Vec::new()),
        PermissionLevel::Skip => Some(deny.to_vec()),
        PermissionLevel::Manual | PermissionLevel::Auto => None,
    };
    Arc::new(move |path: &Path| {
        roots.iter().any(|root| root_holds(root, path))
            || wide.as_ref().is_some_and(|deny| !is_inside_any(path, deny))
    })
}

/// The places of the file index a conversation's search reads, as the
/// turn block names them, and what search does there: the place the
/// person chose, or else each place the conversation may read at least
/// part of; none when no such place is in the index.
pub(crate) fn places_fact(
    places: &[IndexPlace],
    chosen: Option<&str>,
    roots: &[SessionRoot],
    reads: &Reads,
) -> Option<String> {
    const USE: &str =
        "Use file_search to find what the person's files there say; find matches file names only.";
    if let Some(id) = chosen {
        let place = places.iter().find(|place| place.id == id)?;
        return Some(format!(
            "The person chose one place of the file index for this conversation's searches:\n{}\n{USE}",
            fenced("search place", &place_words(place))
        ));
    }
    let readable: Vec<String> = places
        .iter()
        .filter(|place| match &place.path {
            Some(path) => {
                reads(Path::new(path))
                    || roots
                        .iter()
                        .any(|root| is_inside(Path::new(&root.path), Path::new(path)))
            }
            None => true,
        })
        .map(place_words)
        .collect();
    (!readable.is_empty()).then(|| {
        format!(
            "The file index holds the person's files in these places:\n{}\n{USE}",
            fenced("index places", &readable.join("\n"))
        )
    })
}

fn place_words(place: &IndexPlace) -> String {
    match (&place.kind, &place.path) {
        (IndexPlaceKind::Folder, Some(path)) => path.clone(),
        _ => "this device".into(),
    }
}

fn file_name(path: &str) -> String {
    Path::new(path).file_name().map_or_else(
        || path.to_string(),
        |name| name.to_string_lossy().into_owned(),
    )
}

/// The root and path `read` opens a file by: the deepest root that holds
/// it, or its own path outside every root.
fn where_words(path: &str, roots: &[SessionRoot]) -> String {
    let at = Path::new(path);
    let holder = roots
        .iter()
        .filter(|root| root_holds(root, at))
        .max_by_key(|root| resolve(Path::new(&root.path)).components().count());
    match holder {
        Some(root) if root.kind == RootKind::File => {
            format!("root \"{}\", path \"{}\"", root.handle, file_name(path))
        }
        Some(root) => {
            let skip = resolve(Path::new(&root.path)).components().count();
            let below: Vec<String> = resolve(at)
                .components()
                .skip(skip)
                .map(|part| part.as_os_str().to_string_lossy().into_owned())
                .collect();
            format!("root \"{}\", path \"{}\"", root.handle, below.join("/"))
        }
        None => format!("path \"{path}\""),
    }
}

/// One hit as the model reads it: its number, its file, page and lines,
/// where `read` opens it, then its text.
fn hit_words(number: usize, hit: &IndexHit, roots: &[SessionRoot]) -> String {
    let mut head = vec![format!(
        "[{number}] {}",
        hit.title.clone().unwrap_or_else(|| file_name(&hit.source))
    )];
    if let Some(page) = page_words(hit.page, hit.label.as_deref()) {
        head.push(page);
    }
    if let (Some(start), Some(end)) = (hit.start, hit.end) {
        head.push(if start == end {
            format!("line {start}")
        } else {
            format!("lines {start}-{end}")
        });
    }
    match (hit.id.starts_with('a'), hit.id.starts_with('f')) {
        (true, _) => head.push("kept by this app".into()),
        (_, true) => head.push(format!(
            "found by its name, {}",
            where_words(&hit.source, roots)
        )),
        _ => head.push(where_words(&hit.source, roots)),
    }
    format!("{}\n{}", head.join(", "), hit.text)
}

/// The link a hit's file comes with, at the hit's page where `paged`;
/// none for a document an app put.
fn link_of(hit: &IndexHit, paged: bool) -> Option<Content> {
    if hit.id.starts_with('a') {
        None
    } else if paged {
        file_link(&hit.source, hit.page, hit.label.as_deref())
    } else {
        file_link(&hit.source, None, None)
    }
}

fn link_text(link: &Content) -> String {
    match link {
        Content::ResourceLink { uri, name } => {
            format!("[link {uri} {}]", name.as_deref().unwrap_or_default())
        }
        _ => String::new(),
    }
}

/// A file's pages under the marks `read` gives them.
fn pages_text(pages: &[Page]) -> String {
    pages
        .iter()
        .map(|page| match (page.page, &page.label) {
            (Some(number), Some(label)) => format!("[page {number}: {label}]\n{}", page.text),
            (Some(number), None) => format!("[page {number}]\n{}", page.text),
            (None, _) => page.text.clone(),
        })
        .collect::<Vec<_>>()
        .join("\n\n")
}

pub fn search_tool() -> Tool {
    Tool::core(
        definition(
            "file_search",
            "Finds what the person's documents say: searches the text of every file in the places of the file index this conversation may read, by words and meaning, and answers the best passages with their file and page. Use it first for a question about the content of the person's files, such as an amount on a bill or a date in a letter; find matches file names only. Write each query as the words a passage would hold, several key terms, names and numbers together, in the language of the files, such as \"Fahrrad Diebstahl Entschädigung\"; add a second query only for another wording or language of the question, never one word per query. Read a hit's page with read for more; a short file comes whole. Set phrase for exact words in a row.",
            json!({
                "type": "object",
                "properties": {
                    "queries": {
                        "type": "array",
                        "items": { "type": "string" },
                        "description": "Each query holds the key words of one question; give a second one for another wording or language",
                    },
                    "phrase": {
                        "type": "boolean",
                        "description": "Find only passages that hold each query's words in this order",
                    },
                    "limit": {
                        "type": "number",
                        "description": "How many hits to answer, 8 by default, at most 20",
                    },
                },
                "required": ["queries"],
            }),
        ),
        "Search your files",
        false,
        false,
        Search,
    )
    .brief("Searches the text of the person's indexed documents and answers the best passages with their file and page. Use it first for what their documents say. Each query holds several key words of the question, in the language of the files.")
}
