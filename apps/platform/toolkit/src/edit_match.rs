//! The edit tool's matching engine, after pi-agent-core's edit-diff (MIT).
//! An exact match is tried first; failing that, matching runs in a
//! normalized space (trailing white space stripped, smart quotes, Unicode
//! dashes and special spaces folded to ASCII), and the replacements are
//! overlaid back onto the original so untouched lines keep their bytes.

use icu_normalizer::ComposingNormalizerBorrowed;

use crate::js;

pub struct Edit {
    pub old_text: String,
    pub new_text: String,
}

struct Matched {
    edit_index: usize,
    at: usize,
    length: usize,
    new_text: String,
}

/// The line ending a text uses: CRLF when its first line break is one.
pub fn detect_line_ending(content: &str) -> &'static str {
    match (content.find("\r\n"), content.find('\n')) {
        (Some(crlf), Some(lf)) if crlf < lf => "\r\n",
        _ => "\n",
    }
}

pub fn normalize_to_lf(text: &str) -> String {
    text.replace("\r\n", "\n").replace('\r', "\n")
}

pub fn restore_line_endings(text: &str, ending: &str) -> String {
    if ending == "\r\n" {
        text.replace('\n', "\r\n")
    } else {
        text.to_string()
    }
}

/// A UTF-8 byte-order mark split off, so it can be written back.
pub fn strip_bom(content: &str) -> (&'static str, &str) {
    match content.strip_prefix('\u{FEFF}') {
        Some(rest) => ("\u{FEFF}", rest),
        None => ("", content),
    }
}

fn normalize_for_fuzzy_match(text: &str) -> String {
    let normal = ComposingNormalizerBorrowed::new_nfkc().normalize(text);
    normal
        .split('\n')
        .map(js::trim_end)
        .collect::<Vec<_>>()
        .join("\n")
        .chars()
        .map(|c| match c {
            '\u{2018}'..='\u{201B}' => '\'',
            '\u{201C}'..='\u{201F}' => '"',
            '\u{2010}'..='\u{2015}' | '\u{2212}' => '-',
            '\u{A0}' | '\u{2002}'..='\u{200A}' | '\u{202F}' | '\u{205F}' | '\u{3000}' => ' ',
            c => c,
        })
        .collect()
}

/// The lines of a text, each with its line feed; none for an empty text.
fn split_lines_with_endings(content: &str) -> Vec<&str> {
    content.split_inclusive('\n').collect()
}

/// The byte span of each line in a text.
fn line_spans(content: &str) -> Vec<(usize, usize)> {
    let mut offset = 0;
    split_lines_with_endings(content)
        .into_iter()
        .map(|line| {
            let span = (offset, offset + line.len());
            offset = span.1;
            span
        })
        .collect()
}

fn replacement_line_range(
    lines: &[(usize, usize)],
    replacement: &Matched,
) -> Result<(usize, usize), String> {
    let start = replacement.at;
    let end = replacement.at + replacement.length;
    let outside = || "Replacement range is outside the base content.".to_string();
    let start_line = lines
        .iter()
        .position(|&(s, e)| start >= s && start < e)
        .ok_or_else(outside)?;
    let mut end_line = start_line;
    while end_line < lines.len() && lines[end_line].1 < end {
        end_line += 1;
    }
    if end_line >= lines.len() {
        return Err(outside());
    }
    Ok((start_line, end_line + 1))
}

fn apply_replacements(content: &str, replacements: &[&Matched], offset: usize) -> String {
    let mut result = content.to_string();
    for replacement in replacements.iter().rev() {
        let at = replacement.at - offset;
        result.replace_range(at..at + replacement.length, &replacement.new_text);
    }
    result
}

/// Replacements matched in the normalized base, applied back onto the
/// original: replaced line ranges are rewritten from the normalized base,
/// every other line keeps its original bytes.
fn apply_preserving_unchanged_lines(
    original: &str,
    base: &str,
    replacements: &[Matched],
) -> Result<String, String> {
    let original_lines = split_lines_with_endings(original);
    let base_lines = line_spans(base);
    if original_lines.len() != base_lines.len() {
        return Err(
            "Cannot preserve unchanged lines because the base content has a different line count."
                .into(),
        );
    }
    let mut sorted: Vec<&Matched> = replacements.iter().collect();
    sorted.sort_by_key(|m| m.at);
    let mut groups: Vec<(usize, usize, Vec<&Matched>)> = Vec::new();
    for replacement in sorted {
        let (start, end) = replacement_line_range(&base_lines, replacement)?;
        if let Some(current) = groups.last_mut()
            && start < current.1
        {
            current.1 = current.1.max(end);
            current.2.push(replacement);
            continue;
        }
        groups.push((start, end, vec![replacement]));
    }
    let mut index = 0;
    let mut result = String::new();
    for (start, end, group) in groups {
        result.push_str(&original_lines[index..start].concat());
        let from = base_lines[start].0;
        let to = base_lines[end - 1].1;
        result.push_str(&apply_replacements(&base[from..to], &group, from));
        index = end;
    }
    result.push_str(&original_lines[index..].concat());
    Ok(result)
}

/// Where an old text is found: its offset, the length it matched, and
/// whether the match needed the normalized space.
fn fuzzy_find(content: &str, old_text: &str) -> Option<(usize, usize, bool)> {
    if let Some(at) = content.find(old_text) {
        return Some((at, old_text.len(), false));
    }
    let fuzzy_content = normalize_for_fuzzy_match(content);
    let fuzzy_old = normalize_for_fuzzy_match(old_text);
    fuzzy_content
        .find(&fuzzy_old)
        .map(|at| (at, fuzzy_old.len(), true))
}

fn count_occurrences(content: &str, old_text: &str) -> usize {
    normalize_for_fuzzy_match(content)
        .matches(&normalize_for_fuzzy_match(old_text))
        .count()
}

/// Applies exact-text replacements to LF-normalized content. Every edit
/// matches against the same original content; replacements apply in
/// reverse order so offsets stay stable. When any edit needed the
/// normalized space, the result is overlaid so untouched lines keep their
/// original bytes.
pub fn apply_edits(content: &str, edits: &[Edit], path: &str) -> Result<String, String> {
    let edits: Vec<(String, String)> = edits
        .iter()
        .map(|e| (normalize_to_lf(&e.old_text), normalize_to_lf(&e.new_text)))
        .collect();
    let one = edits.len() == 1;
    for (i, (old, _)) in edits.iter().enumerate() {
        if old.is_empty() {
            return Err(if one {
                format!("oldText must not be empty in {path}.")
            } else {
                format!("edits[{i}].oldText must not be empty in {path}.")
            });
        }
    }
    let fuzzy = edits
        .iter()
        .any(|(old, _)| fuzzy_find(content, old).is_some_and(|(_, _, f)| f));
    let base = if fuzzy {
        normalize_for_fuzzy_match(content)
    } else {
        content.to_string()
    };
    let mut matched: Vec<Matched> = Vec::new();
    for (i, (old, new)) in edits.iter().enumerate() {
        let Some((at, length, _)) = fuzzy_find(&base, old) else {
            return Err(if one {
                format!(
                    "Could not find the exact text in {path}. The old text must match exactly including all whitespace and newlines."
                )
            } else {
                format!(
                    "Could not find edits[{i}] in {path}. The oldText must match exactly including all whitespace and newlines."
                )
            });
        };
        let occurrences = count_occurrences(&base, old);
        if occurrences > 1 {
            return Err(if one {
                format!(
                    "Found {occurrences} occurrences of the text in {path}. The text must be unique. Please provide more context to make it unique."
                )
            } else {
                format!(
                    "Found {occurrences} occurrences of edits[{i}] in {path}. Each oldText must be unique. Please provide more context to make it unique."
                )
            });
        }
        matched.push(Matched {
            edit_index: i,
            at,
            length,
            new_text: new.clone(),
        });
    }
    matched.sort_by_key(|m| m.at);
    for pair in matched.windows(2) {
        if pair[0].at + pair[0].length > pair[1].at {
            return Err(format!(
                "edits[{}] and edits[{}] overlap in {path}. Merge them into one edit or target disjoint regions.",
                pair[0].edit_index, pair[1].edit_index
            ));
        }
    }
    let changed = if fuzzy {
        apply_preserving_unchanged_lines(content, &base, &matched)?
    } else {
        apply_replacements(&base, &matched.iter().collect::<Vec<_>>(), 0)
    };
    if changed == content {
        return Err(if one {
            format!("No changes made to {path}. The replacement produced identical content.")
        } else {
            format!("No changes made to {path}. The replacements produced identical content.")
        });
    }
    Ok(changed)
}
