//! A PDF: one page for each of its pages, with the words of its text
//! layer on one line, and the label the document prints on a page where
//! it is not the page's number, such as `iv` or `A-3`.

use lopdf::{Document, Object, decode_text_string};

use crate::{Error, tidy};

pub fn pages(bytes: &[u8]) -> Result<Vec<(Option<String>, String)>, Error> {
    let document = Document::load_mem(bytes).map_err(|e| Error::Unreadable(e.to_string()))?;
    let ranges = label_ranges(&document);
    Ok(document
        .get_pages()
        .into_keys()
        .enumerate()
        .map(|(at, number)| {
            let text = document.extract_text(&[number]).unwrap_or_default();
            let label = label_of(&ranges, at).filter(|label| *label != number.to_string());
            (label, tidy(&text))
        })
        .collect())
}

/// One range of the document's page labels: the index of its first page,
/// counted from 0, its numbering style, its prefix and its first number.
struct Range {
    first: usize,
    style: Option<u8>,
    prefix: String,
    start: i64,
}

/// The ranges of the catalog's `/PageLabels` number tree, first page
/// first; none where the document has no labels.
fn label_ranges(document: &Document) -> Vec<Range> {
    let Some(tree) = document
        .catalog()
        .ok()
        .and_then(|catalog| catalog.get(b"PageLabels").ok())
    else {
        return Vec::new();
    };
    let mut ranges = Vec::new();
    collect(document, tree, &mut ranges, 0);
    ranges.sort_by_key(|range| range.first);
    ranges
}

/// The deepest a number tree is followed.
const DEPTH: usize = 16;

fn collect(document: &Document, node: &Object, ranges: &mut Vec<Range>, depth: usize) {
    let Some(node) = document
        .dereference(node)
        .ok()
        .and_then(|(_, node)| node.as_dict().ok())
    else {
        return;
    };
    if let Ok(nums) = node.get(b"Nums").and_then(Object::as_array) {
        for [first, label] in nums.as_chunks::<2>().0 {
            let (Ok(first), Some(label)) = (
                first.as_i64(),
                document
                    .dereference(label)
                    .ok()
                    .and_then(|(_, label)| label.as_dict().ok()),
            ) else {
                continue;
            };
            ranges.push(Range {
                first: usize::try_from(first).unwrap_or(0),
                style: label
                    .get(b"S")
                    .and_then(Object::as_name)
                    .ok()
                    .and_then(|name| name.first().copied()),
                prefix: label
                    .get(b"P")
                    .ok()
                    .and_then(|prefix| decode_text_string(prefix).ok())
                    .unwrap_or_default(),
                start: label.get(b"St").and_then(Object::as_i64).unwrap_or(1),
            });
        }
    }
    if depth < DEPTH
        && let Ok(kids) = node.get(b"Kids").and_then(Object::as_array)
    {
        for kid in kids {
            collect(document, kid, ranges, depth + 1);
        }
    }
}

/// The label of the page at an index, counted from 0.
fn label_of(ranges: &[Range], at: usize) -> Option<String> {
    let range = ranges.iter().rev().find(|range| range.first <= at)?;
    let number = range.start + (at - range.first) as i64;
    let numeral = match range.style {
        Some(b'D') => number.to_string(),
        Some(b'R') => roman(number).to_uppercase(),
        Some(b'r') => roman(number),
        Some(b'A') => letters(number).to_uppercase(),
        Some(b'a') => letters(number),
        _ => String::new(),
    };
    let label = format!("{}{numeral}", range.prefix);
    (!label.is_empty()).then_some(label)
}

fn roman(mut number: i64) -> String {
    const NUMERALS: [(i64, &str); 13] = [
        (1000, "m"),
        (900, "cm"),
        (500, "d"),
        (400, "cd"),
        (100, "c"),
        (90, "xc"),
        (50, "l"),
        (40, "xl"),
        (10, "x"),
        (9, "ix"),
        (5, "v"),
        (4, "iv"),
        (1, "i"),
    ];
    let mut out = String::new();
    for (value, numeral) in NUMERALS {
        while number >= value {
            out.push_str(numeral);
            number -= value;
        }
    }
    out
}

/// A number in the letters a PDF numbers pages with: `a` to `z`, then
/// `aa` to `zz`, and so on.
fn letters(number: i64) -> String {
    if number < 1 {
        return String::new();
    }
    let letter = char::from(b'a' + ((number - 1) % 26) as u8);
    std::iter::repeat_n(letter, ((number - 1) / 26 + 1) as usize).collect()
}
