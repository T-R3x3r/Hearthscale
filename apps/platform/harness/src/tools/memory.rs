//! The `memory` tool: the one way an agent keeps and drops notes in its
//! memory root. A note is `<slug>.md` with its frontmatter and the fact,
//! and one line in `index.md`, the index the prompt reads; the layout is
//! the tool's, so what is kept is always found. Every change keeps the
//! previous version of the file it touches.

use std::path::Path;

use chrono::{SecondsFormat, Utc};
use ports::async_trait;
use ports::contract::session::{MountMode, RootKind, SessionRoot};
use ports::policy::Target;
use serde_json::json;
use toolkit::files::{atomic_write, node_words};
use toolkit::js;

use crate::dispatch::ToolRun;
use crate::skills::{first_sentence, flat};
use crate::tools::{Answer, Args, Body, Outcome, Tool, definition, string_arg};

/// The longest line the index keeps for one note.
const INDEX_LINE_CHARS: usize = 150;

/// A note's file name from its title: lowercase words joined by dashes.
fn slug_of(title: &str) -> String {
    let mut slug = String::new();
    let mut dash = false;
    for c in title.to_lowercase().chars() {
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            if dash && !slug.is_empty() {
                slug.push('-');
            }
            dash = false;
            slug.push(c);
        } else {
            dash = true;
        }
    }
    let slug = js::slice(&slug, 0, 60);
    let slug = slug.trim_end_matches('-');
    if slug.is_empty() {
        "note".into()
    } else {
        slug.to_string()
    }
}

/// One index line, cut to the index's limit.
fn index_line(title: &str, file: &str, hook: &str) -> String {
    let head = format!("- [{title}]({file}) — ");
    let room = INDEX_LINE_CHARS.saturating_sub(js::length(&head));
    if js::length(hook) <= room {
        format!("{head}{hook}")
    } else {
        format!("{head}{}…", js::slice(hook, 0, room.saturating_sub(1)))
    }
}

fn read_index(path: &Path) -> Vec<String> {
    std::fs::read_to_string(path)
        .unwrap_or_default()
        .split('\n')
        .map(|l| l.strip_suffix('\r').unwrap_or(l).to_string())
        .filter(|l| !js::trim(l).is_empty())
        .collect()
}

fn memory_root(roots: &[SessionRoot]) -> Result<&SessionRoot, String> {
    let root = roots
        .iter()
        .find(|r| r.kind == RootKind::Memory)
        .ok_or("this session keeps no notes: memory is off, or the agent names no memory root")?;
    if root.mode != MountMode::ReadWrite {
        return Err("the notes here are the person's, and they are read only".into());
    }
    Ok(root)
}

/// The title a note's index line names, as `- [title](file)` writes it.
fn title_in(line: &str) -> Option<&str> {
    let rest = line.strip_prefix("- [")?;
    let end = rest.find(']')?;
    (end > 0).then(|| &rest[..end])
}

struct Memory;

#[async_trait]
impl Body for Memory {
    fn target(&self, args: &Args, roots: &[SessionRoot]) -> Target {
        let root = match memory_root(roots) {
            Ok(root) => root,
            Err(words) => return Target::Refused(words),
        };
        match string_arg(args, "title", true) {
            Ok(title) => Target::Inside {
                root: root.clone(),
                path: Path::new(&root.path)
                    .join(format!("{}.md", slug_of(&title)))
                    .to_string_lossy()
                    .into_owned(),
            },
            Err(e) => Target::Refused(e),
        }
    }

    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let root = memory_root(&run.roots)?.clone();
        let action = string_arg(args, "action", true)?;
        let title = flat(&string_arg(args, "title", true)?);
        let file = format!("{}.md", slug_of(&title));
        let folder = Path::new(&root.path);
        let path = folder.join(&file);
        let index = folder.join("index.md");
        let lines = read_index(&index);
        let mark = format!("]({file})");
        let others: Vec<String> = lines
            .iter()
            .filter(|l| !l.contains(&mark))
            .cloned()
            .collect();
        let write = |target: &Path, text: &str| {
            atomic_write(target, text.as_bytes()).map_err(|e| node_words(&e, "open", target))
        };
        let name = |p: &Path| p.to_string_lossy().into_owned();
        if action == "remember" {
            let fact = js::trim(&string_arg(args, "fact", false)?).to_string();
            if fact.is_empty() {
                return Err("\"fact\" is required to remember".into());
            }
            let hook = first_sentence(&fact);
            run.keep_previous(&path)?;
            let updated = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);
            write(
                &path,
                &format!(
                    "---\nname: {title}\ndescription: {hook}\nupdated: {updated}\n---\n\n{fact}\n"
                ),
            )?;
            run.wrote(&name(&path));
            run.keep_previous(&index)?;
            let mut kept = others;
            kept.push(index_line(&title, &file, &hook));
            write(&index, &format!("{}\n", kept.join("\n")))?;
            run.wrote(&name(&index));
            return Ok(Answer::text(format!("Saved the note \"{title}\".")));
        }
        if action != "forget" {
            return Err("\"action\" is \"remember\" or \"forget\"".into());
        }
        if others.len() == lines.len() {
            let titles: Vec<&str> = lines.iter().filter_map(|l| title_in(l)).collect();
            let listed = if titles.is_empty() {
                "nothing".to_string()
            } else {
                titles.join(", ")
            };
            return Err(format!("no note is titled \"{title}\"; the index lists: {listed}").into());
        }
        run.keep_previous(&path)?;
        match std::fs::remove_file(&path) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                return Err(node_words(&e, "rm", &path).into());
            }
            _ => {}
        }
        run.wrote(&name(&path));
        run.keep_previous(&index)?;
        write(
            &index,
            &if others.is_empty() {
                String::new()
            } else {
                format!("{}\n", others.join("\n"))
            },
        )?;
        run.wrote(&name(&index));
        Ok(Answer::text(format!("Forgot the note \"{title}\".")))
    }
}

pub fn memory_tool() -> Tool {
    Tool::core(
        definition(
            "memory",
            "Keeps a durable fact as a note for later sessions, or forgets a note. \"remember\" needs a short title and the fact; \"forget\" needs the title of a note the memory index lists.",
            json!({
                "type": "object",
                "properties": {
                    "action": { "type": "string", "enum": ["remember", "forget"] },
                    "title": { "type": "string", "description": "A title of a few words" },
                    "fact": { "type": "string", "description": "The fact to keep; for \"remember\" only" },
                },
                "required": ["action", "title"],
            }),
        ),
        "Keep a note",
        true,
        false,
        Memory,
    )
}
