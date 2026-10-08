//! A theme folder as `pack` reads it: its `manifest.json`, checked in the
//! words the theme parser of `packages/contract` gives, and the lint every
//! sheet passes before it ships.

use serde_json::Value;
use toolkit::js;

/// The sheets a theme folder may hold, each worn on its own axis.
pub const THEME_SHEETS: [&str; 3] = ["theme.css", "light.css", "dark.css"];

/// The folders a theme may hold beside its sheets.
pub const THEME_FOLDERS: [&str; 2] = ["icons", "fonts"];

/// The fields of a theme's manifest.
const FIELDS: [&str; 6] = ["id", "name", "version", "description", "author", "payment"];

const PAYMENT_KINDS: [&str; 3] = ["free", "optional", "paid"];

/// A theme's manifest: what its zip is named by and the tag it carries.
pub struct ThemeManifest {
    pub id: String,
    pub version: String,
}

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
    let text = |field: &str| {
        fields
            .get(field)
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string()
    };
    Ok(ThemeManifest {
        id: text("id"),
        version: text("version"),
    })
}

/// The 1-based line a byte index falls on.
fn line_at(css: &str, index: usize) -> usize {
    css[..index].matches('\n').count() + 1
}

/// Every place a sheet reaches off the machine or outranks the layer
/// above it, with why: each `@import`, then each remote `url()`, then
/// each `!important`.
fn banned(css: &str) -> Vec<(usize, &'static str)> {
    let mut found: Vec<(usize, &'static str)> = css
        .match_indices("@import")
        .map(|(at, _)| (at, "@import — a theme reads nothing off the network"))
        .collect();
    for (at, _) in css.match_indices("url(") {
        let rest = css[at + 4..].trim_start_matches(js::is_space);
        let rest = rest.strip_prefix(['\'', '"']).unwrap_or(rest);
        let rest = rest
            .strip_prefix("https:")
            .or_else(|| rest.strip_prefix("http:"))
            .unwrap_or(rest);
        if rest.starts_with("//") {
            found.push((at, "a remote url() — a theme reads nothing off the network"));
        }
    }
    found.extend(
        css.match_indices("!important")
            .map(|(at, _)| (at, "!important — it would outrank the colourway above it")),
    );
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

/// Every problem in one sheet, each naming the file and the line.
pub fn lint_theme_sheet(file: &str, css: &str) -> Vec<String> {
    let mut problems: Vec<String> = banned(css)
        .into_iter()
        .map(|(at, why)| format!("{file}:{}: {why}", line_at(css, at)))
        .collect();
    if let Some(brace) = brace_problem(css) {
        problems.push(format!("{file}:{brace}"));
    }
    problems
}
