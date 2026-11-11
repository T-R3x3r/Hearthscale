//! The `read` tool: a file's lines, each prefixed with its number, under a
//! cap that scales to the window; a folder's entries; a PDF page by page;
//! an attachment by its asset id. A NUL anywhere marks a file as binary,
//! checked after the PDF magic, because a document can carry pages of
//! ASCII before its first stream.

use std::path::Path;

use ports::async_trait;
use ports::contract::session::SessionRoot;
use ports::policy::Target;
use serde_json::json;
use toolkit::files::node_words;
use toolkit::js;
use toolkit::kinds::extension_of;
use toolkit::paths::{is_inside, is_inside_any};

use crate::dispatch::ToolRun;
use crate::roots::{nothing_at, resolve_for_body, resolve_in};
use crate::tools::{
    Answer, Args, Body, Outcome, Tool, definition, js_string, number_arg, number_text, output_cap,
    string_arg,
};

/// A single line longer than this is cut inside the line.
const LINE_CAP: usize = 2_000;
const PDF_MAGIC: &[u8] = b"%PDF-";

/// The root word that names an attachment instead of a folder: the
/// runtime's tool-call grammar needs both fields required, so an
/// attachment is read through the same two fields.
const ASSET_ROOT: &str = "asset";

/// Lines as the model sees them: `N|text`, unpadded.
pub fn numbered(lines: &[String], first: usize) -> String {
    lines
        .iter()
        .enumerate()
        .map(|(i, line)| format!("{}|{line}", first + i))
        .collect::<Vec<_>>()
        .join("\n")
}

/// The pages of a PDF as text, from the page or the range `pages` names,
/// under the cap.
fn read_pdf(bytes: &[u8], pages: Option<&str>, cap: usize) -> Result<String, String> {
    let document = lopdf::Document::load_mem(bytes).map_err(|e| e.to_string())?;
    let numbers: Vec<u32> = document.get_pages().keys().copied().collect();
    let total = numbers.len();
    if total == 0 {
        return Ok("[This PDF has 0 pages and no extractable text layer. It is likely a scan; no OCR is done here.]".into());
    }
    let range = pages.and_then(|p| {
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
    let last = range.map_or(total, |(_, l)| l.min(total));
    let mut out = String::new();
    let mut page = first;
    while page <= last {
        let words = document
            .extract_text(&[numbers[page - 1]])
            .unwrap_or_default()
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
        let page_text = format!("[page {page}]\n{words}");
        let next = if out.is_empty() {
            page_text
        } else {
            format!("{out}\n\n{page_text}")
        };
        if next.len() > cap && !out.is_empty() {
            break;
        }
        out = next;
        page += 1;
    }
    let bare: String = out
        .split('\n')
        .filter(|l| !(l.starts_with("[page ") && l.ends_with(']')))
        .collect();
    if js::trim(&bare).is_empty() {
        let plural = if total == 1 { "" } else { "s" };
        return Ok(format!(
            "[This PDF has {total} page{plural} and no extractable text layer. It is likely a scan; no OCR is done here.]"
        ));
    }
    let shown_to = (page - 1).min(last);
    if shown_to < total {
        return Ok(format!(
            "{out}\n\n[Showing pages {first}-{shown_to} of {total}. Use pages=\"{}-{total}\" to continue.]",
            shown_to + 1
        ));
    }
    Ok(out)
}

/// The lines of a file's bytes, or its pages for a PDF, under the cap.
fn read_bytes(bytes: &[u8], name: &str, args: &Args, cap: usize) -> Result<String, String> {
    let head = &bytes[..bytes.len().min(1024)];
    if extension_of(name) == ".pdf" || head.windows(PDF_MAGIC.len()).any(|w| w == PDF_MAGIC) {
        let pages = args.get("pages").map(|p| js_string(Some(p)));
        return read_pdf(bytes, pages.as_deref(), cap);
    }
    if bytes.contains(&0) {
        return Err(format!("{name} is a binary file"));
    }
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
        size += line.len() + (end + 1).to_string().len() + 2;
        if size > cap && !shown.is_empty() {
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
        let cap = output_cap(run.context_tokens);
        if args.get("root").and_then(|r| r.as_str()) == Some(ASSET_ROOT) {
            let id = string_arg(args, "path", true)?;
            let Some((bytes, _, name)) = run.read_asset(&id) else {
                return Err(
                    format!("this session holds no attachment with the asset id {id}").into(),
                );
            };
            return Ok(Answer::text(read_bytes(
                &bytes,
                name.as_deref().unwrap_or(&id),
                args,
                cap,
            )?));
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
        let extension = extension_of(&target);
        if extension != ".pdf" {
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            if let Some(text) = run.convert(&extension, &name, &bytes).await? {
                return Ok(Answer::text(read_bytes(
                    text.as_bytes(),
                    &target,
                    args,
                    cap,
                )?));
            }
        }
        Ok(Answer::text(read_bytes(&bytes, &target, args, cap)?))
    }
}

pub fn read_tool() -> Tool {
    Tool::core(
        definition(
            "read",
            "Reads a file as numbered lines (N|text), reads a PDF file page by page, lists a folder, or reads an attachment (root \"asset\", path its asset id). Output stops at a cap and says how to continue with offset, or with pages=\"3-5\" for a PDF. Use find or grep to locate a file first.",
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
                    "offset": { "type": "number", "description": "The first line to read (1-based)" },
                    "limit": { "type": "number", "description": "How many lines to read" },
                    "pages": { "type": "string", "description": "For a PDF: a page or a range, such as \"2-4\"" },
                },
                "required": ["root", "path"],
            }),
        ),
        "Read a file",
        false,
        false,
        Read,
    )
}
