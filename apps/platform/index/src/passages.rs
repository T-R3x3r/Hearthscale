//! The cut of a document into passages: a page's paragraphs joined while
//! they stay within a passage's length, and a paragraph longer than that
//! cut at the last space before it. A passage never spans two pages.

use contract::backend::IndexPage;

/// The most characters one passage holds.
const LENGTH: usize = 1200;

/// Each passage with the page it is on.
pub(crate) fn cut(pages: &[IndexPage]) -> Vec<(Option<u32>, String)> {
    let mut passages = Vec::new();
    for page in pages {
        let text = page.text.replace("\r\n", "\n");
        let mut held = String::new();
        for paragraph in text.split("\n\n").map(str::trim) {
            for piece in pieces(paragraph) {
                if !held.is_empty() && held.chars().count() + 2 + piece.chars().count() > LENGTH {
                    passages.push((page.page, std::mem::take(&mut held)));
                }
                if !held.is_empty() {
                    held.push_str("\n\n");
                }
                held.push_str(piece);
            }
        }
        if !held.is_empty() {
            passages.push((page.page, held));
        }
    }
    passages
}

/// A paragraph in pieces of at most a passage's length, cut at the last
/// space within it where there is one.
fn pieces(paragraph: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut rest = paragraph;
    while !rest.is_empty() {
        let Some((limit, _)) = rest.char_indices().nth(LENGTH) else {
            out.push(rest);
            break;
        };
        let at = rest[..limit]
            .rfind(char::is_whitespace)
            .filter(|at| *at > 0)
            .unwrap_or(limit);
        out.push(rest[..at].trim_end());
        rest = rest[at..].trim_start();
    }
    out
}
