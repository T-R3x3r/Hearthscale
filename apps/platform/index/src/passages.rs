//! The cut of a document into passages of about 350 tokens and at most
//! 512, as the one token estimator counts them. A passage never spans two
//! pages. A Markdown heading (`#` to `######` and a space) starts a new
//! passage once the one before holds 100 tokens; then blank lines end
//! paragraphs, which join while they fit. A longer paragraph is cut at
//! line ends, a longer line at sentence ends, a longer sentence at spaces;
//! each piece of a table keeps the table's first row while that row fits
//! beside it. Each passage keeps the path of the headings above it, each
//! heading clipped to `HEADING` bytes, and its first and last line on its
//! page.

use std::rc::Rc;

use toolkit::tokens::tokens_of;

const TARGET: u64 = 350;
const MOST: u64 = 512;
const LEAST: u64 = 100;
/// The bytes of one heading a path keeps.
const HEADING: usize = 100;

/// One page of a document's text.
pub(crate) struct PageText<'a> {
    pub number: Option<u32>,
    pub label: Option<&'a str>,
    pub text: &'a str,
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Passage {
    pub page: Option<u32>,
    pub label: Option<String>,
    /// The headings above the passage, outermost first, joined by ` > `.
    pub heading: String,
    pub start: u32,
    pub end: u32,
    pub text: String,
}

/// Lines of a page that belong together.
struct Block {
    start: u32,
    end: u32,
    lines: Vec<String>,
    heading: Rc<str>,
    /// The block is a heading's line.
    opens: bool,
}

/// A passage being filled.
struct Held {
    start: u32,
    end: u32,
    parts: Vec<String>,
    heading: Rc<str>,
    tokens: u64,
}

pub(crate) fn cut(pages: &[PageText<'_>]) -> Vec<Passage> {
    let mut out = Vec::new();
    let mut headings: Vec<(usize, String)> = Vec::new();
    for page in pages {
        let first = out.len();
        let mut held: Option<Held> = None;
        blocks_of(page.text, &mut headings, |block| {
            for piece in split(block) {
                let tokens = tokens_of(&piece.lines.join("\n"));
                let full = held.as_ref().is_some_and(|held| {
                    let room = if held.tokens < LEAST { MOST } else { TARGET };
                    (piece.opens && held.tokens >= LEAST) || held.tokens + tokens > room
                });
                if full && let Some(done) = held.take() {
                    out.push(finished(done, page));
                }
                match &mut held {
                    Some(held) => {
                        held.parts.push(piece.lines.join("\n"));
                        held.end = piece.end;
                        held.tokens += tokens;
                    }
                    None => {
                        held = Some(Held {
                            start: piece.start,
                            end: piece.end,
                            parts: vec![piece.lines.join("\n")],
                            heading: piece.heading,
                            tokens,
                        });
                    }
                }
            }
        });
        if let Some(done) = held {
            out.push(finished(done, page));
        }
        merge_short_last(&mut out, first);
    }
    out
}

fn finished(held: Held, page: &PageText<'_>) -> Passage {
    Passage {
        page: page.number,
        label: page.label.map(str::to_string),
        heading: held.heading.to_string(),
        start: held.start,
        end: held.end,
        text: held.parts.join("\n\n"),
    }
}

/// Joins the last passage of a page to the one before it on the page
/// when it is short and the two fit in one.
fn merge_short_last(out: &mut Vec<Passage>, first: usize) {
    if out.len() < first + 2 {
        return;
    }
    let last = &out[out.len() - 1];
    let before = &out[out.len() - 2];
    let (last_tokens, before_tokens) = (tokens_of(&last.text), tokens_of(&before.text));
    if last_tokens < LEAST && last_tokens + before_tokens <= MOST {
        let last = out.pop().expect("two passages are there");
        let before = out.last_mut().expect("one passage is there");
        before.text = format!("{}\n\n{}", before.text, last.text);
        before.end = last.end;
    }
}

/// The level and words of a Markdown heading line, the words clipped to
/// `HEADING` bytes.
fn heading_of(line: &str) -> Option<(usize, &str)> {
    let level = line.bytes().take_while(|b| *b == b'#').count();
    let rest = &line[level..];
    let words = rest.trim();
    if !(1..=6).contains(&level) || !rest.starts_with([' ', '\t']) || words.is_empty() {
        return None;
    }
    Some((
        level,
        words[..words.floor_char_boundary(HEADING)].trim_end(),
    ))
}

fn path_of(headings: &[(usize, String)]) -> String {
    headings
        .iter()
        .map(|(_, words)| words.as_str())
        .collect::<Vec<_>>()
        .join(" > ")
}

/// Hands over a page's blocks in order: each heading's line, and each run
/// of lines between blank lines and headings. The path of headings
/// carries over from the pages before; the blocks under one heading share
/// one copy of it.
fn blocks_of(text: &str, headings: &mut Vec<(usize, String)>, mut each: impl FnMut(Block)) {
    let mut path: Rc<str> = path_of(headings).into();
    let mut open: Option<Block> = None;
    for (at, line) in text.lines().enumerate() {
        let number = at as u32 + 1;
        let line = line.trim_end();
        if line.trim().is_empty() {
            if let Some(block) = open.take() {
                each(block);
            }
            continue;
        }
        if let Some((level, words)) = heading_of(line.trim_start()) {
            if let Some(block) = open.take() {
                each(block);
            }
            headings.retain(|(held, _)| *held < level);
            headings.push((level, words.to_string()));
            path = path_of(headings).into();
            each(Block {
                start: number,
                end: number,
                lines: vec![line.to_string()],
                heading: path.clone(),
                opens: true,
            });
            continue;
        }
        match &mut open {
            Some(block) => {
                block.lines.push(line.to_string());
                block.end = number;
            }
            None => {
                open = Some(Block {
                    start: number,
                    end: number,
                    lines: vec![line.to_string()],
                    heading: path.clone(),
                    opens: false,
                });
            }
        }
    }
    if let Some(block) = open {
        each(block);
    }
}

/// A block in pieces of at most `MOST` tokens.
fn split(block: Block) -> Vec<Block> {
    if tokens_of(&block.lines.join("\n")) <= MOST {
        return vec![block];
    }
    let table = block.lines.iter().all(|line| line.starts_with('|'));
    let header =
        (table && tokens_of(&block.lines[0]) <= MOST - TARGET).then(|| block.lines[0].clone());
    let mut pieces: Vec<Block> = Vec::new();
    let mut held: Option<(Block, u64)> = None;
    for (at, line) in block.lines.iter().enumerate() {
        let number = block.start + at as u32;
        for part in line_pieces(line) {
            let tokens = tokens_of(&part);
            let full = held
                .as_ref()
                .is_some_and(|(_, held)| held + tokens > TARGET);
            if full && let Some((done, _)) = held.take() {
                pieces.push(done);
            }
            match &mut held {
                Some((piece, held)) => {
                    piece.lines.push(part);
                    piece.end = number;
                    *held += tokens;
                }
                None => {
                    let mut lines = Vec::new();
                    if let Some(header) = header.as_ref().filter(|_| !pieces.is_empty()) {
                        lines.push(header.clone());
                    }
                    lines.push(part);
                    held = Some((
                        Block {
                            start: number,
                            end: number,
                            heading: block.heading.clone(),
                            opens: block.opens && pieces.is_empty(),
                            lines,
                        },
                        tokens,
                    ));
                }
            }
        }
    }
    pieces.extend(held.map(|(piece, _)| piece));
    pieces
}

/// A line in pieces of at most `MOST` tokens: cut after sentence ends,
/// then at spaces, then between characters.
fn line_pieces(line: &str) -> Vec<String> {
    if tokens_of(line) <= MOST {
        return vec![line.to_string()];
    }
    let mut pieces = Vec::new();
    let mut held = String::new();
    for sentence in sentences(line) {
        for word in pieces_of(sentence) {
            if !held.is_empty() && tokens_of(&held) + tokens_of(word) > TARGET {
                pieces.push(std::mem::take(&mut held).trim().to_string());
            }
            held.push_str(word);
        }
    }
    if !held.trim().is_empty() {
        pieces.push(held.trim().to_string());
    }
    pieces
}

/// A line's sentences, each with the space after it.
fn sentences(line: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut from = 0;
    let bytes = line.as_bytes();
    for (at, byte) in bytes.iter().enumerate() {
        if matches!(byte, b'.' | b'!' | b'?' | b';')
            && bytes.get(at + 1).is_some_and(|next| *next == b' ')
        {
            out.push(&line[from..at + 2]);
            from = at + 2;
        }
    }
    if from < line.len() {
        out.push(&line[from..]);
    }
    out
}

/// A sentence in runs short enough to join: its words when it is longer
/// than a passage, each with the space after it, and a word longer than a
/// passage in runs of characters.
fn pieces_of(sentence: &str) -> Vec<&str> {
    if tokens_of(sentence) <= TARGET {
        return vec![sentence];
    }
    let mut out = Vec::new();
    for word in sentence.split_inclusive(' ') {
        if tokens_of(word) <= TARGET {
            out.push(word);
            continue;
        }
        let mut from = 0;
        let mut count = 0;
        for (at, _) in word.char_indices() {
            if count == TARGET as usize {
                out.push(&word[from..at]);
                from = at;
                count = 0;
            }
            count += 1;
        }
        out.push(&word[from..]);
    }
    out
}
