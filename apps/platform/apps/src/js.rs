//! What a manifest is to the JavaScript side that reads and writes the same
//! files: an object lists its integer-like keys first, in ascending order,
//! then the rest in the order they came; a whole number has no fraction;
//! strings sort by their UTF-16 code units; a number is written as
//! JavaScript writes it.

use std::cmp::Ordering;

use serde_json::{Map, Number, Value};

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
