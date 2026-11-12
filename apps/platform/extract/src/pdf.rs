//! A PDF: one page for each of its pages, with the words of its text
//! layer on one line.

use crate::{Error, tidy};

pub fn pages(bytes: &[u8]) -> Result<Vec<(Option<String>, String)>, Error> {
    let document =
        lopdf::Document::load_mem(bytes).map_err(|e| Error::Unreadable(e.to_string()))?;
    Ok(document
        .get_pages()
        .into_keys()
        .map(|number| {
            let text = document.extract_text(&[number]).unwrap_or_default();
            (None, tidy(&text))
        })
        .collect())
}
