//! String, number, object and collation rules that match a JavaScript
//! runtime, so a value the platform writes, measures, cuts or orders reads
//! the same way to the app backends that run in V8 and to a model trained
//! on JavaScript output: an object lists its integer-like keys first, in
//! ascending order, then the rest in the order they came; a whole number
//! has no fraction; strings sort by their UTF-16 code units, measure and
//! cut in them, and compare by locale as ICU's root collation does; a
//! number is written as JavaScript writes it.

use std::cmp::Ordering;
use std::fmt::Write;
use std::sync::LazyLock;

use icu_collator::options::{CollatorOptions, Strength};
use icu_collator::{Collator, CollatorBorrowed};
use serde_json::{Map, Number, Value};

/// The length of a string as JavaScript counts it, in UTF-16 code units.
pub fn length(text: &str) -> usize {
    text.encode_utf16().count()
}

/// `text.slice(start, end)` in UTF-16 code units. A cut that splits a
/// surrogate pair leaves U+FFFD where JavaScript keeps the lone half.
pub fn slice(text: &str, start: usize, end: usize) -> String {
    let units: Vec<u16> = text.encode_utf16().collect();
    let end = end.min(units.len());
    if start >= end {
        return String::new();
    }
    String::from_utf16_lossy(&units[start..end])
}

/// `text.slice(start)` in UTF-16 code units.
pub fn slice_from(text: &str, start: usize) -> String {
    slice(text, start, usize::MAX)
}

/// `text.slice(-count)`: the last `count` UTF-16 code units.
pub fn slice_last(text: &str, count: usize) -> String {
    let total = length(text);
    slice(text, total.saturating_sub(count), total)
}

/// The index of `needle` in `text` in UTF-16 code units, as `indexOf`
/// answers it.
pub fn position(text: &str, needle: &str) -> Option<usize> {
    text.find(needle).map(|at| length(&text[..at]))
}

/// `JSON.stringify` of a value: the keys in the order the value holds
/// them, and each number in JavaScript's words.
pub fn stringify(value: &Value) -> String {
    let mut out = String::new();
    write_value(&mut out, value);
    out
}

fn write_value(out: &mut String, value: &Value) {
    match value {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => out.push_str(&number_words(n)),
        Value::String(s) => write_string(out, s),
        Value::Array(items) => {
            out.push('[');
            for (i, item) in items.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write_value(out, item);
            }
            out.push(']');
        }
        Value::Object(map) => {
            out.push('{');
            for (i, (key, item)) in map.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write_string(out, key);
                out.push(':');
                write_value(out, item);
            }
            out.push('}');
        }
    }
}

fn write_string(out: &mut String, text: &str) {
    out.push('"');
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\u{08}' => out.push_str("\\b"),
            '\u{0C}' => out.push_str("\\f"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

/// `JSON.stringify(value, null, 2)`: two spaces a level.
pub fn stringify_pretty(value: &Value) -> String {
    let mut out = String::new();
    write_pretty(&mut out, value, 0);
    out
}

fn write_pretty(out: &mut String, value: &Value, depth: usize) {
    let pad = |out: &mut String, depth: usize| {
        out.push('\n');
        out.push_str(&"  ".repeat(depth));
    };
    match value {
        Value::Array(items) if !items.is_empty() => {
            out.push('[');
            for (i, item) in items.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                pad(out, depth + 1);
                write_pretty(out, item, depth + 1);
            }
            pad(out, depth);
            out.push(']');
        }
        Value::Object(map) if !map.is_empty() => {
            out.push('{');
            for (i, (key, item)) in map.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                pad(out, depth + 1);
                write_string(out, key);
                out.push_str(": ");
                write_pretty(out, item, depth + 1);
            }
            pad(out, depth);
            out.push('}');
        }
        other => write_value(out, other),
    }
}

static COLLATOR: LazyLock<CollatorBorrowed<'static>> = LazyLock::new(|| {
    Collator::try_new(Default::default(), CollatorOptions::default())
        .expect("the root collation is compiled in")
});

/// Two strings compared as `a.localeCompare(b)` compares them.
pub fn locale_compare(a: &str, b: &str) -> Ordering {
    COLLATOR.compare(a, b)
}

static BASE_COLLATOR: LazyLock<CollatorBorrowed<'static>> = LazyLock::new(|| {
    let mut options = CollatorOptions::default();
    options.strength = Some(Strength::Primary);
    Collator::try_new(Default::default(), options).expect("the root collation is compiled in")
});

/// Two strings compared as `a.localeCompare(b, undefined, { sensitivity:
/// 'base' })` compares them: by their base letters, whatever their case
/// or accents.
pub fn locale_compare_base(a: &str, b: &str) -> Ordering {
    BASE_COLLATOR.compare(a, b)
}

/// Whether a key is an array index, which a JavaScript object lists first.
fn index_of(key: &str) -> Option<u32> {
    let canonical = !key.is_empty()
        && key.bytes().all(|b| b.is_ascii_digit())
        && (key == "0" || !key.starts_with('0'));
    canonical
        .then(|| key.parse::<u32>().ok())
        .flatten()
        .filter(|&n| n != u32::MAX)
}

/// The keys of an object in the order JavaScript lists them.
pub fn ordered<V>(map: impl IntoIterator<Item = (String, V)>) -> Vec<(String, V)> {
    let (mut indices, rest): (Vec<_>, Vec<_>) = map
        .into_iter()
        .partition(|(key, _)| index_of(key).is_some());
    indices.sort_by_key(|(key, _)| index_of(key));
    indices.extend(rest);
    indices
}

/// A whole number as an integer, so it is written with no fraction.
fn whole(number: Number) -> Number {
    match number.as_f64() {
        Some(n) if !number.is_i64() && !number.is_u64() && n.fract() == 0.0 => {
            if n.abs() <= 9_007_199_254_740_991.0 {
                Number::from(n as i64)
            } else {
                number
            }
        }
        _ => number,
    }
}

/// A parsed document as `JSON.parse` gives it.
pub fn as_parsed(value: Value) -> Value {
    match value {
        Value::Object(map) => Value::Object(
            ordered(map)
                .into_iter()
                .map(|(key, value)| (key, as_parsed(value)))
                .collect::<Map<String, Value>>(),
        ),
        Value::Array(items) => Value::Array(items.into_iter().map(as_parsed).collect()),
        Value::Number(number) => Value::Number(whole(number)),
        other => other,
    }
}

/// Two strings compared as JavaScript's default sort compares them.
pub fn compare(a: &str, b: &str) -> Ordering {
    a.encode_utf16().cmp(b.encode_utf16())
}

/// Sorts strings as JavaScript's default sort does.
pub fn sort(list: &mut [String]) {
    list.sort_by(|a, b| compare(a, b));
}

/// A number in the words JavaScript's `String(n)` gives.
pub fn number_words(number: &Number) -> String {
    if number.is_i64() || number.is_u64() {
        return number.to_string();
    }
    let n = number.as_f64().unwrap_or(f64::NAN);
    if n.fract() == 0.0 && n.abs() < 1e21 {
        return format!("{n:.0}");
    }
    if n != 0.0 && (n.abs() < 1e-6 || n.abs() >= 1e21) {
        let text = format!("{n:e}");
        return match text.split_once('e') {
            Some((digits, exponent)) if !exponent.starts_with('-') => {
                format!("{digits}e+{exponent}")
            }
            _ => text,
        };
    }
    format!("{n}")
}

/// Whether JavaScript's `\s` and `trim` count a character as white space.
pub fn is_space(c: char) -> bool {
    matches!(
        c,
        '\t' | '\n' | '\u{0B}' | '\u{0C}' | '\r' | ' ' | '\u{A0}' | '\u{1680}' | '\u{2000}'
            ..='\u{200A}'
                | '\u{2028}'
                | '\u{2029}'
                | '\u{202F}'
                | '\u{205F}'
                | '\u{3000}'
                | '\u{FEFF}'
    )
}

/// `String(value)`: a string as it is, anything else in JavaScript's words.
pub fn string_of(value: &Value) -> String {
    match value {
        Value::String(s) => s.clone(),
        Value::Null => "null".into(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => number_words(n),
        Value::Array(items) => items
            .iter()
            .map(|i| match i {
                Value::Null => String::new(),
                other => string_of(other),
            })
            .collect::<Vec<_>>()
            .join(","),
        Value::Object(_) => "[object Object]".into(),
    }
}

/// A text read as JavaScript's `Number` reads it.
pub fn number(text: &str) -> f64 {
    let text = trim(text);
    if text.is_empty() {
        0.0
    } else {
        text.parse().unwrap_or(f64::NAN)
    }
}

/// `text.trim()`.
pub fn trim(text: &str) -> &str {
    text.trim_matches(is_space)
}

/// `text.trimStart()`.
pub fn trim_start(text: &str) -> &str {
    text.trim_start_matches(is_space)
}

/// `text.trimEnd()`.
pub fn trim_end(text: &str) -> &str {
    text.trim_end_matches(is_space)
}
