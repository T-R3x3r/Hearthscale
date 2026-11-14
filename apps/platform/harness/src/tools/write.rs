//! The `write` tool: an atomic write with parent creation. A file that
//! exists keeps its byte-order mark and its line ending, and is
//! overwritten only when the session has read it, so a model never
//! replaces what it has not seen. A written picture is also kept as an
//! asset, so the chat renders it. Text never goes into a PDF or an office
//! file, which it would leave unreadable.

use std::path::Path;

use ports::async_trait;
use ports::contract::session::SessionRoot;
use ports::policy::Target;
use serde_json::json;
use toolkit::edit_match::{detect_line_ending, restore_line_endings, strip_bom};
use toolkit::files::{atomic_write, node_words};
use toolkit::kinds::{extension_of, media_type_of};

use crate::dispatch::ToolRun;
use crate::roots::{resolve_for_body, resolve_in, slashed, write_refusal};
use crate::tools::{Answer, Args, Body, Outcome, Tool, definition, string_arg};

/// The path a file tool names, as the policy reads it.
pub fn file_target(args: &Args, roots: &[SessionRoot], path_required: bool) -> Target {
    match (
        string_arg(args, "root", true),
        string_arg(args, "path", path_required),
    ) {
        (Ok(root), Ok(path)) => resolve_in(roots, &root, &path),
        (Err(e), _) | (_, Err(e)) => Target::Refused(e),
    }
}

struct Write;

#[async_trait]
impl Body for Write {
    fn target(&self, args: &Args, roots: &[SessionRoot]) -> Target {
        file_target(args, roots, true)
    }

    async fn run(&self, args: &Args, run: &ToolRun) -> Outcome {
        let (root, target) = resolve_for_body(
            &run.roots,
            &string_arg(args, "root", true)?,
            &string_arg(args, "path", true)?,
        )?;
        if let Some(refusal) = write_refusal(&root) {
            return Err(refusal.into());
        }
        let extension = extension_of(&target);
        if extension == ".pdf" || extract::Format::of(&target).is_some() {
            return Err(format!(
                "write saves plain text, which cannot be a {extension} file: copy a file with bash (cp), and make a {extension} file with a program that writes the format"
            )
            .into());
        }
        let path = Path::new(&target);
        let content = string_arg(args, "content", true)?;
        let existing = std::fs::metadata(path).ok();
        if existing.as_ref().is_some_and(|m| m.is_dir()) {
            return Err(format!("{target} is a folder").into());
        }
        let mut data = content.clone();
        if existing.is_some() {
            if !run.has_read(&target) {
                return Err(format!(
                    "{target} exists and this session has not read it; read it first, or use edit"
                )
                .into());
            }
            let held = std::fs::read(path).map_err(|e| node_words(&e, "open", path))?;
            let held = String::from_utf8_lossy(&held);
            let (bom, old) = strip_bom(&held);
            data = format!(
                "{bom}{}",
                restore_line_endings(&content.replace("\r\n", "\n"), detect_line_ending(old))
            );
        }
        run.keep_previous(path)?;
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| node_words(&e, "mkdir", parent))?;
        }
        atomic_write(path, data.as_bytes()).map_err(|e| node_words(&e, "open", path))?;
        run.wrote(&target);
        run.mark_read(&target);
        let mut answer = Answer::text(format!(
            "Wrote {} bytes to {}",
            data.len(),
            slashed(&target)
        ));
        let media_type = media_type_of(&target);
        if media_type.starts_with("image/") {
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            answer
                .content
                .push(run.spill(data.as_bytes(), &name, media_type)?);
        }
        Ok(answer)
    }
}

pub fn write_tool() -> Tool {
    Tool::core(
        definition(
            "write",
            "Writes a whole file, creating parent folders. An existing file is overwritten only after you have read it in this session; use edit to change part of a file.",
            json!({
                "type": "object",
                "properties": {
                    "root": { "type": "string", "description": "The root handle the path is inside" },
                    "path": { "type": "string", "description": "The path inside the root, or an absolute path" },
                    "content": { "type": "string", "description": "The whole content of the file" },
                },
                "required": ["root", "path", "content"],
            }),
        ),
        "Write a file",
        true,
        false,
        Write,
    )
}
