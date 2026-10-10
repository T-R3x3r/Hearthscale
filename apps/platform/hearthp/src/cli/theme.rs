//! A theme folder as `pack` reads it: its `manifest.json`, checked in the
//! words the theme parser of `packages/contract` gives, and the lint every
//! sheet passes before it ships.

use std::sync::OnceLock;

use contract::catalogue::ThemeManifest;
use regex::Regex;
use serde_json::Value;

/// The sheets a theme folder may hold, each worn on its own axis.
pub const THEME_SHEETS: [&str; 3] = ["theme.css", "light.css", "dark.css"];

/// The folders a theme may hold beside its sheets.
pub const THEME_FOLDERS: [&str; 2] = ["icons", "fonts"];

/// The fields of a theme's manifest.
const FIELDS: [&str; 6] = ["id", "name", "version", "description", "author", "payment"];

const PAYMENT_KINDS: [&str; 3] = ["free", "optional", "paid"];

/// The type word of a value as the parser reports it.
fn received(value: Option<&Value>) -> &'static str {
    match value {
        None => "undefined",
        Some(Value::Null) => "null",
        Some(Value::Bool(_)) => "boolean",
        Some(Value::Number(_)) => "number",
        Some(Value::String(_)) => "string",
        Some(Value::Array(_)) => "array",
        Some(Value::Object(_)) => "object",
    }
}

/// Whether a word is an app id: lowercase letters, digits and hyphens,
/// starting with a letter or a digit.
fn kebab(id: &str) -> bool {
    let mut chars = id.chars();
    chars
        .next()
        .is_some_and(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// The problem of one text field, if it has one.
fn text_problem(field: &str, value: Option<&Value>, optional: bool) -> Option<String> {
    match value {
        None if optional => None,
        Some(Value::String(text)) if text.is_empty() => Some(format!(
            "\"{field}\" Too small: expected string to have >=1 characters"
        )),
        Some(Value::String(text)) if field == "id" && !kebab(text) => {
            Some("\"id\" must be lowercase kebab-case".into())
        }
        Some(Value::String(_)) => None,
        other => Some(format!(
            "\"{field}\" Invalid input: expected string, received {}",
            received(other)
        )),
    }
}

/// Parses and validates a theme's `manifest.json`; refuses it with every
/// problem it finds.
pub fn parse_theme_manifest(text: &str) -> Result<ThemeManifest, String> {
    let value: Value = serde_json::from_str(text).map_err(|e| e.to_string())?;
    let Value::Object(fields) = &value else {
        return Err(format!(
            "manifest.json: Invalid input: expected object, received {}",
            received(Some(&value))
        ));
    };
    let mut problems: Vec<String> = Vec::new();
    for field in ["id", "name", "version", "description"] {
        problems.extend(text_problem(field, fields.get(field), false));
    }
    problems.extend(text_problem("author", fields.get("author"), true));
    match fields.get("payment") {
        None => {}
        Some(Value::String(kind)) if PAYMENT_KINDS.contains(&kind.as_str()) => {}
        Some(_) => problems.push(format!(
            "\"payment\" Invalid option: expected one of {}",
            PAYMENT_KINDS
                .iter()
                .map(|k| format!("\"{k}\""))
                .collect::<Vec<_>>()
                .join("|")
        )),
    }
    let unknown: Vec<String> = fields
        .keys()
        .filter(|key| !FIELDS.contains(&key.as_str()))
        .map(|key| format!("\"{key}\""))
        .collect();
    match unknown.len() {
        0 => {}
        1 => problems.push(format!("Unrecognized key: {}", unknown[0])),
        _ => problems.push(format!("Unrecognized keys: {}", unknown.join(", "))),
    }
    if !problems.is_empty() {
        return Err(format!("manifest.json: {}", problems.join("; ")));
    }
    serde_json::from_value(value).map_err(|e| format!("manifest.json: {e}"))
}

/// The 1-based line a byte index falls on.
fn line_at(css: &str, index: usize) -> usize {
    css[..index].matches('\n').count() + 1
}

/// The forms the lint refuses, matched without case as CSS reads names:
/// an `@import`; a `url()` or a quoted string that starts with `http:`,
/// `https:` or `//`; and `!important`, spaces and comments allowed after
/// the `!`. The TypeScript lint of `packages/contract` holds the same
/// three patterns.
const IMPORT: &str = r"(?i)@import";
const REMOTE: &str = r#"(?i)(?:url\(\s*['"]?|['"])\s*(?:https?:|//)"#;
const IMPORTANT: &str = r"(?i)!(?:\s|/\*[\s\S]*?\*/)*important";

/// Every place a sheet reaches off the machine or outranks the layer
/// above it, with why: each `@import`, then each remote source, then
/// each `!important`.
fn banned(css: &str) -> Vec<(usize, &'static str)> {
    static PATTERNS: OnceLock<[Regex; 3]> = OnceLock::new();
    let [import, remote, important] = PATTERNS.get_or_init(|| {
        [IMPORT, REMOTE, IMPORTANT].map(|p| Regex::new(p).expect("a fixed pattern parses"))
    });
    let mut found: Vec<(usize, &'static str)> = import
        .find_iter(css)
        .map(|m| (m.start(), "@import — a theme reads nothing off the network"))
        .collect();
    found.extend(remote.find_iter(css).map(|m| {
        let in_url = m
            .as_str()
            .get(..4)
            .is_some_and(|start| start.eq_ignore_ascii_case("url("));
        let why = if in_url {
            "a remote url() — a theme reads nothing off the network"
        } else {
            "a remote address — a theme reads nothing off the network"
        };
        (m.start(), why)
    }));
    found.extend(important.find_iter(css).map(|m| {
        (
            m.start(),
            "!important — it would outrank the colourway above it",
        )
    }));
    found
}

/// The line of the brace that does not balance, with what is wrong with
/// it, or none when the sheet returns to depth zero exactly at its end.
/// Braces inside a string or a comment are text, not structure. A sheet
/// is applied by wrapping it in `@layer hs.theme { … }`, so one stray
/// brace would close that wrapper and leave the rest of the sheet
/// unlayered, above everything.
fn brace_problem(css: &str) -> Option<String> {
    let chars: Vec<char> = css.chars().collect();
    let mut depth: i64 = 0;
    let mut line = 1;
    let mut quote: Option<char> = None;
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        if c == '\n' {
            line += 1;
        }
        if let Some(q) = quote {
            if c == '\\' {
                i += 1;
            } else if c == q {
                quote = None;
            }
        } else if c == '"' || c == '\'' {
            quote = Some(c);
        } else if c == '/' && chars.get(i + 1) == Some(&'*') {
            i += 2;
            while i < chars.len() && !(chars[i] == '*' && chars.get(i + 1) == Some(&'/')) {
                if chars[i] == '\n' {
                    line += 1;
                }
                i += 1;
            }
            i += 1;
        } else if c == '{' {
            depth += 1;
        } else if c == '}' {
            depth -= 1;
            if depth < 0 {
                return Some(format!("{line}: a closing brace with no rule to close"));
            }
        }
        i += 1;
    }
    (depth > 0).then(|| {
        let rules = if depth == 1 { "rule" } else { "rules" };
        format!("{line}: {depth} {rules} left open")
    })
}

/// The sheets of one scheme's colours, whose `--bg` and `--capt` the
/// window's frame reads.
const SCHEME_SHEETS: [&str; 2] = ["light.css", "dark.css"];

/// A colour the frame reads: hex with three to eight digits, `rgb()` or
/// `rgba()`.
const COLOUR: &str = r"^(#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))$";

/// A scheme sheet's `--bg` or `--capt` written as anything but a plain
/// colour, which would leave the frame a colour the shell does not wear.
/// The last declaration of each counts, as within one sheet. The
/// TypeScript lint of `packages/contract` holds the same check.
fn frame_problems(file: &str, css: &str) -> Vec<String> {
    static PATTERNS: OnceLock<[Regex; 3]> = OnceLock::new();
    let [colour, bg, capt] = PATTERNS.get_or_init(|| {
        [COLOUR, r"--bg:\s*([^;}]+)", r"--capt:\s*([^;}]+)"]
            .map(|p| Regex::new(p).expect("a fixed pattern parses"))
    });
    if !SCHEME_SHEETS.contains(&file) {
        return Vec::new();
    }
    let mut problems = Vec::new();
    for (token, declaration) in [("bg", bg), ("capt", capt)] {
        let Some(last) = declaration.captures_iter(css).last() else {
            continue;
        };
        let (Some(whole), Some(value)) = (last.get(0), last.get(1)) else {
            continue;
        };
        let value = value.as_str().trim();
        if colour.is_match(value) {
            continue;
        }
        problems.push(format!(
            "{file}:{}: --{token} is \"{value}\", which the window frame cannot read; it takes a plain colour",
            line_at(css, whole.start())
        ));
    }
    problems
}

/// Every problem in one sheet, each naming the file and the line.
pub fn lint_theme_sheet(file: &str, css: &str) -> Vec<String> {
    let mut problems: Vec<String> = banned(css)
        .into_iter()
        .map(|(at, why)| format!("{file}:{}: {why}", line_at(css, at)))
        .collect();
    if let Some(brace) = brace_problem(css) {
        problems.push(format!("{file}:{brace}"));
    }
    problems.extend(frame_problems(file, css));
    problems
}
