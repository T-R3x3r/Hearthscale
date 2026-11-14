//! Figures a reply states that nothing the model was given holds while its
//! turn read data: a sum, an average or another number worked out in the
//! reply's words rather than by a program. Numbers are read by their digits
//! and separators, so the check reads every language alike.

use std::collections::HashSet;

use ports::contract::harness::{ChatContent, ChatContentPart, ChatMessage, ChatRole};

/// Separators that group thousands, beside `.` and `,`.
const GROUPING: [char; 5] = [' ', '\'', '’', '\u{a0}', '\u{202f}'];

/// A figure stated with fewer significant digits and no fraction is a
/// count or an ordinal, which a reply may name freely.
const LEAST_DIGITS: usize = 3;

/// The decimal places up to which a figure of the data, rounded, matches
/// the reply's.
const ROUNDED_PLACES: u32 = 4;

/// The longest run of digits read as a figure; a longer one is an id.
const MOST_DIGITS: usize = 30;

/// A non-negative decimal: `mantissa` × 10^-`scale`, with no trailing zero
/// in its fraction.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
struct Figure {
    mantissa: u128,
    scale: u32,
}

impl Figure {
    fn new(digits: &str, scale: u32) -> Option<Figure> {
        if digits.len() > MOST_DIGITS {
            return None;
        }
        let mut figure = Figure {
            mantissa: digits.parse().ok()?,
            scale,
        };
        while figure.scale > 0 && figure.mantissa.is_multiple_of(10) {
            figure.mantissa /= 10;
            figure.scale -= 1;
        }
        Some(figure)
    }

    /// The figure rounded half up to `places` decimal places.
    fn rounded(self, places: u32) -> Figure {
        if self.scale <= places {
            return self;
        }
        let unit = 10u128.pow(self.scale - places);
        let mut mantissa = self.mantissa / unit;
        if (self.mantissa % unit) * 2 >= unit {
            mantissa += 1;
        }
        let digits = mantissa.to_string();
        Figure::new(&digits, places).unwrap_or(self)
    }
}

/// A number as written: its runs of digits and the separators between them.
struct Written {
    groups: Vec<String>,
    separators: Vec<char>,
}

impl Written {
    /// What the number can stand for: grouped thousands, a decimal
    /// fraction after the last `.` or `,`, or both where either reading
    /// holds. None for a date, a version or another dotted id.
    fn figures(&self) -> Vec<Figure> {
        let Some((last, rest)) = self.separators.split_last() else {
            return Figure::new(&self.groups[0], 0).into_iter().collect();
        };
        let mut out = Vec::new();
        let same = |seps: &[char]| seps.iter().all(|s| *s == seps[0]);
        let threes = |groups: &[String]| groups.iter().all(|g| g.len() == 3);
        if self.groups[0].len() <= 3 && threes(&self.groups[1..]) && same(&self.separators) {
            out.extend(Figure::new(&self.groups.concat(), 0));
        }
        let (whole, fraction) = self.groups.split_at(self.groups.len() - 1);
        if matches!(last, '.' | ',')
            && !rest.contains(last)
            && same(rest)
            && threes(&whole[1..])
            && (rest.is_empty() || whole[0].len() <= 3)
        {
            let digits = format!("{}{}", whole.concat(), fraction[0]);
            out.extend(Figure::new(&digits, fraction[0].len() as u32));
        }
        out
    }

    /// Whether a reply may state the number as it is: a short count, or a
    /// date, which is no figure.
    fn plain(&self, figures: &[Figure]) -> bool {
        let fraction = figures.iter().any(|f| f.scale > 0)
            || self
                .separators
                .last()
                .is_some_and(|s| matches!(s, '.' | ','));
        let digits = self.groups.concat();
        figures.is_empty() || (!fraction && digits.trim_start_matches('0').len() < LEAST_DIGITS)
    }
}

/// The numbers of a text. A digit that follows a letter belongs to a name,
/// such as `Q3` or `mp4`, and starts none.
fn numbers(text: &str) -> Vec<Written> {
    let chars: Vec<char> = text.chars().collect();
    let digits_from = |mut at: usize| {
        let from = at;
        while at < chars.len() && chars[at].is_ascii_digit() {
            at += 1;
        }
        (chars[from..at].iter().collect::<String>(), at)
    };
    let mut out = Vec::new();
    let mut at = 0;
    while at < chars.len() {
        let joined = at > 0 && (chars[at - 1].is_alphanumeric() || chars[at - 1] == '_');
        let tail = at > 1 && matches!(chars[at - 1], '.' | ',') && chars[at - 2].is_ascii_digit();
        if !chars[at].is_ascii_digit() || joined || tail {
            at += 1;
            continue;
        }
        let (first, mut end) = digits_from(at);
        let mut written = Written {
            groups: vec![first],
            separators: Vec::new(),
        };
        while end + 1 < chars.len()
            && (matches!(chars[end], '.' | ',') || GROUPING.contains(&chars[end]))
            && chars[end + 1].is_ascii_digit()
        {
            let (run, next) = digits_from(end + 1);
            if GROUPING.contains(&chars[end]) && (run.len() != 3 || written.groups[0].len() > 3) {
                break;
            }
            written.separators.push(chars[end]);
            written.groups.push(run);
            end = next;
        }
        out.push(written);
        at = end;
    }
    out
}

/// The text of a message's words.
fn words_of(content: &ChatContent) -> String {
    match content {
        ChatContent::Text(text) => text.clone(),
        ChatContent::Parts(parts) => parts
            .iter()
            .filter_map(|p| match p {
                ChatContentPart::Text { text } | ChatContentPart::Untrusted { text, .. } => {
                    Some(text.as_str())
                }
                ChatContentPart::Image { .. } => None,
            })
            .collect::<Vec<_>>()
            .join("\n"),
    }
}

/// A tool result without the line numbers `read` puts before each line.
fn unnumbered(text: &str) -> String {
    text.lines()
        .map(|line| {
            let digits = line
                .trim_start()
                .trim_start_matches(|c: char| c.is_ascii_digit());
            match digits.strip_prefix('|') {
                Some(rest) if digits.len() < line.trim_start().len() => rest,
                _ => line,
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// The figures the model was given, each also rounded, and every run of
/// digits on its own, so a part of a date matches too.
struct Known {
    exact: HashSet<Figure>,
    rounded: Vec<HashSet<Figure>>,
}

impl Known {
    fn of(texts: &[String]) -> Known {
        let mut exact = HashSet::new();
        for text in texts {
            for written in numbers(text) {
                exact.extend(written.figures());
                exact.extend(written.groups.iter().filter_map(|g| Figure::new(g, 0)));
            }
        }
        let rounded = (0..=ROUNDED_PLACES)
            .map(|places| exact.iter().map(|f| f.rounded(places)).collect())
            .collect();
        Known { exact, rounded }
    }

    fn holds(&self, written: &Written, figures: &[Figure]) -> bool {
        let parts = written.groups.len() > 1
            && written
                .groups
                .iter()
                .all(|g| Figure::new(g, 0).is_some_and(|f| self.exact.contains(&f)));
        parts
            || figures.iter().any(|f| {
                self.exact.contains(f)
                    || self
                        .rounded
                        .get(f.scale as usize)
                        .is_some_and(|set| set.contains(f))
            })
    }
}

/// The figures of a text that a reply may not state freely.
fn figures_in(text: &str) -> usize {
    numbers(text)
        .iter()
        .filter(|written| !written.plain(&written.figures()))
        .count()
}

/// Whether a message carries a picture.
fn pictured(content: &ChatContent) -> bool {
    matches!(content, ChatContent::Parts(parts)
        if parts.iter().any(|p| matches!(p, ChatContentPart::Image { .. })))
}

/// Whether a reply states a figure that nothing the model was given holds,
/// while the results of the calls of its own turn that read a file,
/// `reads`, hold data: two figures or more. What it was given is every
/// tool result, every message of the person and the replies before the
/// first call of its turn, `turn`. A picture holds figures that no text
/// shows, so a request that carries one is not checked.
pub fn unheld(
    reply: &str,
    messages: &[ChatMessage],
    turn: &HashSet<&str>,
    reads: &HashSet<&str>,
) -> bool {
    let mut data = Vec::new();
    let mut given = Vec::new();
    let mut earlier = true;
    for message in messages {
        if pictured(&message.content) {
            return false;
        }
        let words = words_of(&message.content);
        match message.role {
            ChatRole::Tool => {
                let read = message
                    .tool_call_id
                    .as_deref()
                    .is_some_and(|id| reads.contains(id));
                let text = unnumbered(&words);
                if read {
                    data.push(text);
                } else {
                    given.push(text);
                }
            }
            ChatRole::User => given.push(words),
            ChatRole::Assistant => {
                earlier &= !message
                    .tool_calls
                    .iter()
                    .flatten()
                    .any(|c| turn.contains(c.id.as_str()));
                if earlier {
                    given.push(words);
                }
            }
            ChatRole::System => {}
        }
    }
    if data.iter().map(|text| figures_in(text)).sum::<usize>() < 2 {
        return false;
    }
    data.extend(given);
    let known = Known::of(&data);
    numbers(reply).iter().any(|written| {
        let figures = written.figures();
        !written.plain(&figures) && !known.holds(written, &figures)
    })
}
