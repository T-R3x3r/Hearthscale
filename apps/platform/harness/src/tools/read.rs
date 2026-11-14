//! The `read` tool: a file's lines, each prefixed with its number, under a
//! cap that scales to the window; a folder's entries; a PDF, a Word
//! document, a workbook or a presentation page by page, a PDF's page with
//! no text of its own as the file index or the vision model reads its
//! picture; a picture as an asset the model sees; an attachment by its
//! asset id. A NUL anywhere marks any other file as binary, checked after
//! the PDF magic, because a document can carry pages of ASCII before its
//! first stream. A file read from disk, other than a note, a skill or a
//! file changed since the turn began, comes with a link to it, one at each
//! page shown of a paged file.

use std::path::Path;

use extract::Format;
use ports::async_trait;
use ports::contract::session::{Content, RootKind, SessionRoot};
use ports::policy::Target;
use serde_json::json;
use toolkit::files::node_words;
use toolkit::js;
use toolkit::kinds::{extension_of, is_image, media_type_of};
use toolkit::paths::{is_inside, is_inside_any};

use crate::dispatch::ToolRun;
use crate::roots::{nothing_at, resolve_for_body, resolve_in};
use crate::tools::{
    Answer, Args, Body, Outcome, Tool, definition, file_link, js_string, number_arg, number_text,
    string_arg,
};
use toolkit::tokens::tokens_of;

/// A single line longer than this is cut inside the line.
const LINE_CAP: usize = 2_000;
const PDF_MAGIC: &[u8] = b"%PDF-";

/// The root word that names an attachment instead of a folder: the
/// runtime's tool-call grammar needs both fields required, so an
/// attachment is read through the same two fields.
const ASSET_ROOT: &str = "asset";

/// The largest picture shown, in bytes, which a phone photo fits under. A
/// picture travels whole, as a base64 data URL, in every request while it
/// is in view, and three of this size fit the 50 MiB chat body the Server
/// reads.
const PICTURE_CAP: usize = 10_000_000;

/// Lines as the model sees them: `N|text`, unpadded.
pub fn numbered(lines: &[String], first: usize) -> String {
    lines
        .iter()
        .enumerate()
        .map(|(i, line)| format!("{}|{line}", first + i))
        .collect::<Vec<_>>()
        .join("\n")
}

/// The first and the last page the `pages` argument names, a page or a
/// range such as "3-5"; every page when it names none.
fn page_range(args: &Args, total: usize) -> (usize, usize) {
    let pages = args.get("pages").map(|p| js_string(Some(p)));
    let range = pages.as_deref().and_then(|p| {
        let (first, last) = p.split_once('-').map_or((p, None), |(a, b)| (a, Some(b)));
        let first: usize = first
            .parse()
            .ok()
            .filter(|_| first.chars().all(|c| c.is_ascii_digit()))?;
        let last: Option<usize> = match last {
            Some(last) if last.chars().all(|c| c.is_ascii_digit()) && !last.is_empty() => {
                Some(last.parse().ok()?)
            }
            Some(_) => return None,
            None => None,
        };
        Some((first, last.unwrap_or(first)))
    });
    let first = range.map_or(1, |(f, _)| f.max(1).min(total.max(1)));
    let last = range
        .map_or(total, |(_, l)| l.min(total))
        .max(first.min(total));
    (first, last)
}

/// Where the text of a page comes from.
enum Source {
    /// The document's own text.
    Own,
    /// The page's picture, as the file index or the vision model read it.
    Picture,
    /// Nowhere: the page holds no text of its own, and its picture gave
    /// none, for the reason held.
    Unread(String),
}

/// What [`show_pages`] showed of a document.
struct Shown {
    text: String,
    /// Whether any page shown holds text.
    any_text: bool,
    /// Why the first page shown that holds no text has none.
    unread: Option<String>,
    /// How many pages the text shows, from the first one asked for.
    pages: usize,
}

/// The pages of a document, each under its `[page N]` mark, from the range
/// `pages` names and from line `offset` of its first page, until they take
/// the room's tokens. A first page over the room shows the lines that fit
/// and says how to go on.
async fn show_pages<F: Future<Output = (Option<String>, String, Source)>>(
    total: usize,
    args: &Args,
    room: u64,
    mut page: impl FnMut(usize) -> F,
) -> Result<Shown, String> {
    let (first, last) = page_range(args, total);
    let offset = number_arg(args, "offset")?;
    let skip = match offset {
        Some(o) if o != 0.0 => (o.floor() - 1.0).max(0.0) as usize,
        _ => 0,
    };
    let mut out = String::new();
    let mut used = 0;
    let mut any_text = false;
    let mut unread: Option<String> = None;
    let mut number = first;
    while number <= last {
        let (label, text, source) = page(number).await;
        any_text |= !js::trim(&text).is_empty();
        let lines: Vec<&str> = if text.is_empty() {
            Vec::new()
        } else {
            text.split('\n').collect()
        };
        let from = if number == first { skip } else { 0 };
        if from > 0 && from >= lines.len() {
            let shown = offset.map_or_else(|| "undefined".into(), number_text);
            return Err(format!(
                "offset {shown} is beyond the end of page {number} ({} lines)",
                lines.len()
            ));
        }
        let mut mark = match label {
            Some(label) => format!("[page {number}: {label}"),
            None => format!("[page {number}"),
        };
        if from > 0 {
            mark.push_str(&format!(", from line {}", from + 1));
        }
        match source {
            Source::Own => {}
            Source::Picture => mark.push_str(", read from its picture"),
            Source::Unread(why) => {
                mark.push_str(&format!(", no text layer: {why}"));
                unread.get_or_insert(why);
            }
        }
        mark.push(']');
        let body = if lines.is_empty() {
            "(no text)".to_string()
        } else {
            lines[from..].join("\n")
        };
        let shown = format!("{mark}\n{body}");
        let cost = tokens_of(&shown) + u64::from(!out.is_empty());
        if used + cost <= room {
            if !out.is_empty() {
                out.push_str("\n\n");
            }
            out.push_str(&shown);
            used += cost;
            number += 1;
            continue;
        }
        if !out.is_empty() {
            break;
        }
        let mut size = tokens_of(&mark);
        let mut end = from;
        while end < lines.len() {
            let next = size + 1 + tokens_of(lines[end]);
            if next > room && end > from {
                break;
            }
            size = next;
            end += 1;
        }
        out = format!("{mark}\n{}", lines[from..end].join("\n"));
        if end < lines.len() {
            return Ok(Shown {
                text: format!(
                    "{out}\n\n[Showing lines {}-{end} of {} on page {number} of {total}. Use pages=\"{number}-{total}\" offset={} to continue.]",
                    from + 1,
                    lines.len(),
                    end + 1
                ),
                any_text,
                unread,
                pages: 1,
            });
        }
        number += 1;
        break;
    }
    let shown_to = (number - 1).min(last);
    if shown_to < total {
        out.push_str(&format!(
            "\n\n[Showing pages {first}-{shown_to} of {total}. Use pages=\"{}-{total}\" to continue.]",
            shown_to + 1
        ));
    }
    Ok(Shown {
        text: out,
        any_text,
        unread,
        pages: (shown_to + 1).saturating_sub(first),
    })
}

/// What a PDF shows when the pages read hold no text, and why their
/// pictures gave none.
fn scan_note(total: usize, why: &str) -> String {
    let plural = if total == 1 { "" } else { "s" };
    format!(
        "[This PDF has {total} page{plural} and no extractable text layer: it is likely a scan. {why}]"
    )
}

/// The pages a read shows, each with its label; none for a file read
/// whole.
type ShownPages = Vec<(u32, Option<String>)>;

/// A PDF, a Word document, a workbook or a presentation, page by page,
/// with the pages shown.
async fn read_document(
    format: Format,
    bytes: &[u8],
    name: &str,
    args: &Args,
    run: &ToolRun,
) -> Result<(String, ShownPages), String> {
    let mut pages = format
        .pages(bytes)
        .await
        .map_err(|e| format!("{name} cannot be read: {e}"))?;
    if pages.is_empty() {
        return Ok(("[This file has no pages.]".into(), Vec::new()));
    }
    let pdf = format == Format::Pdf;
    let index = run.harness().ports.index.as_ref();
    let signal = &run.signal;
    let total = pages.len();
    let mut read = ShownPages::new();
    let mut shown = show_pages(total, args, run.room, |number| {
        let page = &mut pages[number - 1];
        let label = page.label.take();
        read.push((number as u32, label.clone()));
        let text = std::mem::take(&mut page.text);
        async move {
            if !pdf || !extract::is_blank(&text) {
                return (label, text, Source::Own);
            }
            match index.page_text(bytes, number as u32, signal).await {
                Ok(read) => (label, read, Source::Picture),
                Err(why) => (label, text, Source::Unread(why)),
            }
        }
    })
    .await?;
    if !shown.any_text
        && let Some(why) = shown.unread.take()
    {
        return Ok((scan_note(total, &why), Vec::new()));
    }
    read.truncate(shown.pages);
    Ok((shown.text, read))
}

/// A file's bytes as pages for a PDF or an office document, with the pages
/// shown, else as lines.
async fn read_bytes(
    bytes: &[u8],
    name: &str,
    args: &Args,
    run: &ToolRun,
) -> Result<(String, ShownPages), String> {
    let head = &bytes[..bytes.len().min(1024)];
    let format = if head.windows(PDF_MAGIC.len()).any(|w| w == PDF_MAGIC) {
        Some(Format::Pdf)
    } else {
        Format::of(name)
    };
    if let Some(format) = format {
        return read_document(format, bytes, name, args, run).await;
    }
    if bytes.contains(&0) {
        return Err(format!("{name} is a binary file"));
    }
    Ok((read_lines(bytes, args, run.room)?, Vec::new()))
}

/// The media type a picture's bytes start as; none for bytes that are no
/// PNG, JPEG, GIF or WebP picture.
fn picture_type(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("image/jpeg")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("image/gif")
    } else if bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

/// Refuses a picture over the cap.
fn picture_fits(size: usize, name: &str) -> Result<(), String> {
    if size <= PICTURE_CAP {
        return Ok(());
    }
    Err(format!(
        "{name} is a picture of {:.1} MB, and read shows pictures of up to {} MB",
        size as f64 / 1e6,
        PICTURE_CAP / 1_000_000
    ))
}

/// An answer that shows a picture.
fn shows(picture: Content) -> Answer {
    Answer {
        content: vec![picture],
        ..Answer::default()
    }
}

/// The lines of a text, as many as take the room's tokens.
fn read_lines(bytes: &[u8], args: &Args, room: u64) -> Result<String, String> {
    let decoded = String::from_utf8_lossy(bytes);
    let decoded = decoded.strip_prefix('\u{FEFF}').unwrap_or(&decoded);
    let mut lines: Vec<&str> = decoded.split('\n').collect();
    let count = lines.len();
    for line in &mut lines[..count - 1] {
        *line = line.strip_suffix('\r').unwrap_or(line);
    }
    // A file that ends with a newline has no empty last line.
    if lines.len() > 1 && lines.last() == Some(&"") {
        lines.pop();
    }
    let offset = number_arg(args, "offset")?;
    // A limit of zero or less is a model's word for the whole file.
    let limit = number_arg(args, "limit")?.filter(|l| *l > 0.0);
    let start = match offset {
        Some(o) if o != 0.0 => (o.floor() - 1.0).max(0.0) as usize,
        _ => 0,
    };
    if start >= lines.len() {
        let shown = offset.map_or_else(|| "undefined".into(), number_text);
        return Err(format!(
            "offset {shown} is beyond the end of the file ({} lines)",
            lines.len()
        ));
    }
    let wanted = limit.map_or(lines.len(), |l| {
        start.saturating_add(l.floor() as usize).min(lines.len())
    });
    let mut shown: Vec<String> = Vec::new();
    let mut size = 0;
    let mut end = start;
    while end < wanted {
        let mut line = lines[end].to_string();
        let length = js::length(&line);
        if length > LINE_CAP {
            line = format!(
                "{} […cut: {} more characters on this line]",
                js::slice(&line, 0, LINE_CAP),
                length - LINE_CAP
            );
        }
        size += tokens_of(&format!("{}|{line}", end + 1)) + 1;
        if size > room && !shown.is_empty() {
            break;
        }
        shown.push(line);
        end += 1;
    }
    let mut out = numbered(&shown, start + 1);
    if end < lines.len() {
        out.push_str(&format!(
            "\n\n[Showing lines {}-{end} of {}. Use offset={} to continue.]",
            start + 1,
            lines.len(),
            end + 1
        ));
    }
    Ok(out)
}

struct Read;

#[async_trait]
impl Body for Read {
    fn target(&self, args: &Args, roots: &[SessionRoot]) -> Target {
        if args.get("root").and_then(|r| r.as_str()) == Some(ASSET_ROOT) {
            return Target::None;
        }
        match (
            string_arg(args, "root", true),
            string_arg(args, "path", false),
        ) {
            (Ok(root), Ok(path)) => resolve_in(roots, &root, &path),
            (Err(e), _) | (_, Err(e)) => Target::Refused(e),
        }
    }

    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        if args.get("root").and_then(|r| r.as_str()) == Some(ASSET_ROOT) {
            let id = string_arg(args, "path", true)?;
            let Some((bytes, media_type, name)) = run.read_asset(&id) else {
                return Err(
                    format!("this session holds no attachment with the asset id {id}").into(),
                );
            };
            let named = name.clone().unwrap_or_else(|| id.clone());
            if is_image(&media_type) {
                picture_fits(bytes.len(), &named)?;
                return Ok(shows(Content::Asset {
                    asset: id,
                    media_type,
                    name,
                }));
            }
            return Ok(Answer::text(read_bytes(&bytes, &named, args, run).await?.0));
        }
        let asked = string_arg(args, "path", false)?;
        let (root, target) =
            resolve_for_body(&run.roots, &string_arg(args, "root", true)?, &asked)?;
        let path = Path::new(&target);
        let info = std::fs::metadata(path).map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                nothing_at(&root, &target, &asked)
            } else {
                node_words(&e, "stat", path)
            }
        })?;
        if info.is_dir() {
            // A protected folder the policy let through lists its own
            // entries; protected folders beneath any other stay hidden.
            let deny: Vec<std::path::PathBuf> = run
                .deny_read()
                .iter()
                .filter(|d| !is_inside(path, d))
                .cloned()
                .collect();
            let mut entries: Vec<(String, bool)> = std::fs::read_dir(path)
                .map_err(|e| node_words(&e, "scandir", path))?
                .flatten()
                .map(|e| {
                    (
                        e.file_name().to_string_lossy().into_owned(),
                        e.file_type().is_ok_and(|t| t.is_dir()),
                    )
                })
                .filter(|(name, _)| !is_inside_any(&path.join(name), &deny))
                .collect();
            entries.sort_by(|a, b| js::locale_compare(&a.0, &b.0));
            run.mark_read(&target);
            let listing: Vec<String> = entries
                .into_iter()
                .map(|(name, dir)| if dir { format!("{name}/") } else { name })
                .collect();
            return Ok(Answer::text(if listing.is_empty() {
                "(an empty folder)".to_string()
            } else {
                listing.join("\n")
            }));
        }
        let bytes = std::fs::read(path).map_err(|e| node_words(&e, "open", path))?;
        run.mark_read(&target);
        // A file changed since the turn began is one the turn, or a program
        // it ran, made or changed: no source of its answer.
        let made = std::fs::metadata(path)
            .and_then(|meta| meta.modified())
            .ok()
            .zip(run.turn_began())
            .is_some_and(|(modified, began)| modified >= began);
        let linked = |mut answer: Answer, pages: ShownPages| {
            if made || matches!(root.kind, RootKind::Memory | RootKind::Skill) {
                return answer;
            }
            if pages.is_empty() {
                answer.content.extend(file_link(&target, None, None));
            }
            for (page, label) in pages {
                answer
                    .content
                    .extend(file_link(&target, Some(page), label.as_deref()));
            }
            answer
        };
        let extension = extension_of(&target);
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();
        if extension != ".pdf"
            && let Some(text) = run.convert(&extension, &name, &bytes).await?
        {
            return Ok(linked(
                Answer::text(read_lines(text.as_bytes(), args, run.room)?),
                Vec::new(),
            ));
        }
        if is_image(media_type_of(&target)) {
            let Some(media_type) = picture_type(&bytes) else {
                return Err(
                    format!("{target} does not hold a PNG, JPEG, GIF or WebP picture").into(),
                );
            };
            picture_fits(bytes.len(), &target)?;
            return Ok(linked(
                shows(run.spill(&bytes, &name, media_type)?),
                Vec::new(),
            ));
        }
        let (text, pages) = read_bytes(&bytes, &target, args, run).await?;
        Ok(linked(Answer::text(text), pages))
    }
}

pub fn read_tool() -> Tool {
    Tool::core(
        definition(
            "read",
            "Reads a file as numbered lines (N|text), reads a PDF, Word (.docx), Excel (.xlsx, .xls, .ods) or PowerPoint (.pptx) file page by page as text, shows a PNG, JPEG, GIF or WebP file as a picture, lists a folder, or reads an attachment (root \"asset\", path its asset id). A sheet or a slide is a page, and a sheet names each cell. Output stops at a cap and says how to continue with offset, or with pages=\"3-5\" for a paged file. Use find or grep to locate a file first.",
            json!({
                "type": "object",
                "properties": {
                    "root": {
                        "type": "string",
                        "description": "The root handle the path is inside, or \"asset\" for an attachment",
                    },
                    "path": {
                        "type": "string",
                        "description": "The path inside the root (\"\" for the root itself), an absolute path, or the attachment’s asset id",
                    },
                    "offset": { "type": "number", "description": "The first line to read (1-based); in a paged file, a line of its first page" },
                    "limit": { "type": "number", "description": "How many lines to read" },
                    "pages": { "type": "string", "description": "For a PDF, Word, Excel or PowerPoint file: a page or a range, such as \"2-4\"" },
                },
                "required": ["root", "path"],
            }),
        ),
        "Read a file",
        false,
        false,
        Read,
    )
    .brief("Reads a file as numbered lines (N|text), a PDF, Word, Excel or PowerPoint file page by page, a picture, a folder's listing, or an attachment (root \"asset\"). A long file goes on with offset, or with pages for a paged file.")
}
