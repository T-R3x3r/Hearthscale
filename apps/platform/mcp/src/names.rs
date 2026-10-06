//! The names a model calls MCP tools by. An MCP tool name may carry dots
//! and slashes, which model APIs refuse in a function name, and a model API
//! takes at most 64 characters. A tool is offered as `<source>_<name>`
//! with every character outside `[A-Za-z0-9_-]` turned into `_`. A name
//! past 64 characters, and a changed name that meets another name of the
//! same source, is cut and ends in eight characters of a hash of the
//! tool's own name, so each tool keeps one name of its own.

use std::collections::HashMap;

use sha2::{Digest, Sha256};

const MAX: usize = 64;

fn hashed(name: &str, tool: &str) -> String {
    let hash: String = Sha256::digest(tool.as_bytes())
        .iter()
        .take(4)
        .map(|b| format!("{b:02x}"))
        .collect();
    format!("{}_{hash}", &name[..name.len().min(MAX - hash.len() - 1)])
}

/// `<source>_<tool>` with each UTF-16 unit outside the safe set as `_`.
fn safe(source: &str, tool: &str) -> String {
    let mapped: String = tool
        .encode_utf16()
        .map(|unit| match char::from_u32(u32::from(unit)) {
            Some(c) if c.is_ascii_alphanumeric() || c == '_' || c == '-' => c,
            _ => '_',
        })
        .collect();
    format!("{source}_{mapped}")
}

fn mapped(source: &str, tool: &str) -> String {
    let name = safe(source, tool);
    if name.len() <= MAX {
        name
    } else {
        hashed(&name, tool)
    }
}

/// The model's name for each of a source's tools.
pub fn model_names(source: &str, tools: &[&str]) -> HashMap<String, String> {
    let mut counts: HashMap<String, usize> = HashMap::new();
    let mut seen: Vec<&str> = Vec::new();
    for tool in tools {
        if !seen.contains(tool) {
            seen.push(tool);
            *counts.entry(mapped(source, tool)).or_default() += 1;
        }
    }
    tools
        .iter()
        .map(|tool| {
            let name = mapped(source, tool);
            let shared = counts[&name] > 1 && name != format!("{source}_{tool}");
            let name = if shared { hashed(&name, tool) } else { name };
            ((*tool).to_string(), name)
        })
        .collect()
}
