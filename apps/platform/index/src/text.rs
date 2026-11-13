//! The text of a plain-text file: decoded by its byte order mark, else as
//! UTF-8 when it is valid, else as UTF-16 when every second byte of its
//! start is NUL, else as Windows-1252. A text with a NUL left in it is not
//! text.

use encoding_rs::{Encoding, UTF_16BE, UTF_16LE, WINDOWS_1252};

/// The extensions of files read as plain text.
pub(crate) const TEXT_KINDS: &[&str] = &[
    "txt", "text", "md", "markdown", "rst", "org", "adoc", "tex", "csv", "tsv", "json", "xml",
    "yaml", "yml", "toml", "ini", "srt", "vtt",
];

/// The bytes of a file's start that tell UTF-16 with no mark.
const SNIFF: usize = 4096;

pub(crate) fn is_text_kind(extension: &str) -> bool {
    TEXT_KINDS.contains(&extension)
}

pub(crate) fn decode(bytes: &[u8]) -> Option<String> {
    let text = if let Some((encoding, mark)) = Encoding::for_bom(bytes) {
        encoding
            .decode_without_bom_handling(&bytes[mark..])
            .0
            .into_owned()
    } else if let Ok(text) = std::str::from_utf8(bytes) {
        text.to_string()
    } else {
        let encoding = utf16_without_mark(bytes).unwrap_or(WINDOWS_1252);
        encoding.decode_without_bom_handling(bytes).0.into_owned()
    };
    (!text.contains('\0')).then_some(text)
}

fn utf16_without_mark(bytes: &[u8]) -> Option<&'static Encoding> {
    let start = &bytes[..bytes.len().min(SNIFF) & !1];
    let pairs = start.len() / 2;
    if pairs == 0 {
        return None;
    }
    let even = start.iter().step_by(2).filter(|b| **b == 0).count();
    let odd = start.iter().skip(1).step_by(2).filter(|b| **b == 0).count();
    if odd * 10 >= pairs * 4 && even == 0 {
        Some(UTF_16LE)
    } else if even * 10 >= pairs * 4 && odd == 0 {
        Some(UTF_16BE)
    } else {
        None
    }
}
