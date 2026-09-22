//! What the command line prints: the mark at the head of what it says,
//! colour where a person is reading it, aligned tables, sizes in the units
//! the product states, the questions a person answers with the arrow keys,
//! and a download's progress on one line. The tones are shared with the
//! dashboard, which styles the same spans the command line paints.

use std::io::{IsTerminal, Write};
use std::time::Instant;

use inquire::ui::{Attributes, RenderConfig, StyleSheet, Styled};
use inquire::InquireError;

/// The Server's white mark, in the terminal's own text colour, as
/// `web/brand/generate-terminal-mark.mjs` writes it from the canonical mark.
pub const MARK: &str = include_str!("../../../../../web/brand/terminal-mark.txt");

/// Colour is for a person at a terminal; a redirected stream and
/// `NO_COLOR` both take plain text.
pub fn colour() -> bool {
    std::io::stdout().is_terminal() && std::env::var_os("NO_COLOR").is_none()
}

fn paint(code: &str, text: &str) -> String {
    if colour() {
        format!("\x1b[{code}m{text}\x1b[0m")
    } else {
        text.to_owned()
    }
}

pub fn dim(text: &str) -> String {
    paint("2", text)
}

pub fn bold(text: &str) -> String {
    paint("1", text)
}

pub fn good(text: &str) -> String {
    paint("32", text)
}

pub fn warn(text: &str) -> String {
    paint("33", text)
}

pub fn bad(text: &str) -> String {
    paint("31", text)
}

/// How a run of text reads: in the terminal's own colour, or in one of the
/// quiet tones the command line and the dashboard share.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Tone {
    Plain,
    Dim,
    Bold,
    Good,
    Warn,
    Bad,
}

/// A run of text in one tone. A table cell or a summary line is a list of
/// them.
pub type Span = (String, Tone);

pub fn span(text: impl Into<String>, tone: Tone) -> Span {
    (text.into(), tone)
}

/// Spans as the command line prints them.
pub fn painted(spans: &[Span]) -> String {
    spans
        .iter()
        .map(|(text, tone)| match tone {
            Tone::Plain => text.clone(),
            Tone::Dim => dim(text),
            Tone::Bold => bold(text),
            Tone::Good => good(text),
            Tone::Warn => warn(text),
            Tone::Bad => bad(text),
        })
        .collect()
}

/// A share of 100 drawn in `cells` block characters.
pub fn bar(share: u64, cells: usize) -> String {
    let filled = (share as f64 / 100.0 * cells as f64).round() as usize;
    format!(
        "{}{}",
        "█".repeat(filled),
        "░".repeat(cells.saturating_sub(filled))
    )
}

/// A cell of one run in the terminal's own colour.
pub fn cell(text: impl Into<String>) -> Vec<Span> {
    vec![span(text, Tone::Plain)]
}

pub fn width(spans: &[Span]) -> usize {
    spans.iter().map(|(text, _)| text.chars().count()).sum()
}

/// How many characters a line may hold before the terminal wraps it, where
/// a person reads the stream; a program reading it takes every line whole.
/// A few are kept back for a picker's own marker before each row.
fn room() -> Option<usize> {
    if !std::io::stdout().is_terminal() {
        return None;
    }
    crossterm::terminal::size()
        .ok()
        .map(|(columns, _)| usize::from(columns).saturating_sub(3))
}

/// The narrowest a column is cut to when the rows do not fit.
const FLOOR: usize = 10;

/// Narrows the widest column, then the next, until the row fits `room` or
/// every column is down to the floor.
pub fn fit(widths: &mut [usize], room: usize) {
    loop {
        let total = widths.iter().sum::<usize>() + 2 * widths.len().saturating_sub(1);
        let Some((widest, &wide)) = widths.iter().enumerate().max_by_key(|(_, w)| **w) else {
            return;
        };
        if total <= room || wide <= FLOOR {
            return;
        }
        widths[widest] = wide.saturating_sub(total - room).max(FLOOR);
    }
}

/// A cell cut to `limit` characters, the last of them an ellipsis.
pub fn clip(cell: &[Span], limit: usize) -> Vec<Span> {
    if width(cell) <= limit {
        return cell.to_vec();
    }
    let mut left = limit.saturating_sub(1);
    let mut clipped = Vec::new();
    for (text, tone) in cell {
        let kept: String = text.chars().take(left).collect();
        left -= kept.chars().count();
        clipped.push((kept, *tone));
        if left == 0 {
            break;
        }
    }
    clipped.push(span("…", Tone::Dim));
    clipped
}

/// Rows of cells as lines, each column as wide as its widest cell. Where
/// that is wider than the terminal, the widest columns are cut to fit.
pub fn aligned(rows: &[Vec<Vec<Span>>]) -> Vec<String> {
    let mut widths: Vec<usize> = Vec::new();
    for row in rows {
        for (column, cell) in row.iter().enumerate() {
            if widths.len() <= column {
                widths.push(0);
            }
            widths[column] = widths[column].max(width(cell));
        }
    }
    if let Some(room) = room() {
        fit(&mut widths, room);
    }
    rows.iter()
        .map(|row| {
            let mut line = String::new();
            for (column, cell) in row.iter().enumerate() {
                let cell = clip(cell, widths[column]);
                line.push_str(&painted(&cell));
                if column + 1 < row.len() {
                    line.push_str(&" ".repeat(widths[column] - width(&cell) + 2));
                }
            }
            line.trim_end().to_owned()
        })
        .collect()
}

/// A left-aligned table under dim headings.
pub fn table(headings: &[&str], rows: &[Vec<Vec<Span>>]) {
    let mut all = vec![headings
        .iter()
        .map(|heading| vec![span(*heading, Tone::Dim)])
        .collect()];
    all.extend_from_slice(rows);
    for line in aligned(&all) {
        println!("{line}");
    }
}

/// One `label  value` line of a summary, the labels aligned by the caller.
pub fn field(label: &str, value: &str) {
    println!("  {}  {value}", dim(&format!("{label:<10}")));
}

/// A size as the product states it.
pub fn bytes(n: u64) -> String {
    let n = n as f64;
    if n >= 1e9 {
        format!("{:.1} GB", n / 1e9)
    } else if n >= 1e6 {
        format!("{:.0} MB", n / 1e6)
    } else if n >= 1e3 {
        format!("{:.0} kB", n / 1e3)
    } else {
        format!("{n:.0} B")
    }
}

/// How far a transfer has come, which is nothing until its size is known.
pub fn share(received: u64, total: u64) -> u64 {
    received
        .saturating_mul(100)
        .checked_div(total)
        .unwrap_or_default()
        .min(100)
}

/// A duration in seconds, as a person reads it.
pub fn seconds(n: u64) -> String {
    match n {
        0..=59 => format!("{n}s"),
        60..=3599 => format!("{}m", n / 60),
        _ => format!("{}h", n / 3600),
    }
}

/// A title and the lines under it, beside the mark where a person reads
/// the stream, and alone where a program does.
pub fn masthead(title: &str, lines: &[String]) {
    if !std::io::stdout().is_terminal() {
        println!("{title}");
        for line in lines {
            println!("{line}");
        }
        return;
    }
    let mark: Vec<&str> = MARK.lines().collect();
    let blank = " ".repeat(mark[0].chars().count());
    let mut beside = vec![String::new(), String::new(), bold(title)];
    beside.extend(lines.iter().cloned());
    println!();
    for index in 0..mark.len().max(beside.len()) {
        let row = mark.get(index).copied().unwrap_or(&blank);
        let text = beside.get(index).map(String::as_str).unwrap_or_default();
        println!("{}", format!("  {row}   {text}").trim_end());
    }
    println!();
}

/// Whether a person can answer a question on this stream.
pub fn interactive() -> bool {
    std::io::stdin().is_terminal() && std::io::stdout().is_terminal()
}

/// How the questions look: in the command line's own quiet colours, or in
/// none where colour is off.
pub fn prompts() -> RenderConfig<'static> {
    if !colour() {
        return RenderConfig::empty();
    }
    RenderConfig::default()
        .with_prompt_prefix(Styled::new("?"))
        .with_highlighted_option_prefix(Styled::new("›"))
        .with_selected_option(Some(StyleSheet::new().with_attr(Attributes::BOLD)))
        .with_answer(StyleSheet::new().with_attr(Attributes::BOLD))
        .with_help_message(StyleSheet::new().with_attr(Attributes::ITALIC))
}

/// Asks before something that downloads, deletes or replaces. Nothing
/// asks a stream no person is reading: there `--yes` is the answer, and
/// its absence stops the command.
pub fn agreed(yes: bool, question: &str) -> anyhow::Result<bool> {
    if yes {
        return Ok(true);
    }
    if !interactive() {
        anyhow::bail!("Add --yes to run this without being asked.");
    }
    match inquire::Confirm::new(question).with_default(false).prompt() {
        Ok(answer) => Ok(answer),
        Err(InquireError::OperationCanceled | InquireError::OperationInterrupted) => Ok(false),
        Err(error) => Err(error.into()),
    }
}

/// The one of `labels` a person picks with the arrow keys, by its index.
/// A stream no person reads cannot pick, so it is told what to name on
/// the command line instead.
pub fn choose(
    question: &str,
    labels: Vec<String>,
    none: &str,
    name_it: &str,
) -> anyhow::Result<usize> {
    if labels.is_empty() {
        anyhow::bail!("{none}");
    }
    if !interactive() {
        anyhow::bail!("{name_it}");
    }
    match inquire::Select::new(question, labels)
        .with_page_size(12)
        .raw_prompt()
    {
        Ok(picked) => Ok(picked.index),
        Err(InquireError::OperationCanceled | InquireError::OperationInterrupted) => {
            anyhow::bail!("Nothing was chosen.")
        }
        Err(error) => Err(error.into()),
    }
}

/// A secret typed or pasted without being echoed, so it never stands on
/// the screen.
pub fn secret(question: &str) -> anyhow::Result<String> {
    match inquire::Password::new(question)
        .without_confirmation()
        .with_display_mode(inquire::PasswordDisplayMode::Hidden)
        .prompt()
    {
        Ok(typed) => Ok(typed.trim().to_owned()),
        Err(InquireError::OperationCanceled | InquireError::OperationInterrupted) => {
            anyhow::bail!("Nothing was given.")
        }
        Err(error) => Err(error.into()),
    }
}

const CELLS: usize = 24;

/// A download's progress, redrawn in place. A stream no person is
/// watching takes no bar: the command's own result speaks for it.
pub struct Meter {
    rate: f64,
    sampled: Option<(Instant, u64)>,
    drawn: bool,
}

impl Meter {
    pub fn new() -> Self {
        Self {
            rate: 0.0,
            sampled: None,
            drawn: false,
        }
    }

    /// The bar for a transfer whose size is known.
    pub fn draw(&mut self, label: &str, received: u64, total: u64) {
        let now = Instant::now();
        if let Some((at, bytes)) = self.sampled {
            let elapsed = now.duration_since(at).as_secs_f64();
            if elapsed >= 1.0 {
                let sample = received.saturating_sub(bytes) as f64 / elapsed;
                self.rate = if self.rate == 0.0 {
                    sample
                } else {
                    self.rate * 0.6 + sample * 0.4
                };
                self.sampled = Some((now, received));
            }
        } else {
            self.sampled = Some((now, received));
        }
        let share = share(received, total);
        let bar = bar(share, CELLS);
        let rate = if self.rate > 0.0 {
            format!("  {}/s", bytes(self.rate as u64))
        } else {
            String::new()
        };
        self.line(&format!(
            "{label}  {bar} {share:>3}%  {} / {}{rate}",
            bytes(received),
            bytes(total)
        ));
    }

    /// What is happening while nothing counts bytes.
    pub fn message(&mut self, text: &str) {
        self.line(text);
    }

    fn line(&mut self, text: &str) {
        if !std::io::stdout().is_terminal() {
            return;
        }
        print!("\r\x1b[K  {text}");
        let _ = std::io::stdout().flush();
        self.drawn = true;
    }

    /// Leaves the line to whatever the command prints next.
    pub fn clear(&mut self) {
        if self.drawn {
            print!("\r\x1b[K");
            let _ = std::io::stdout().flush();
            self.drawn = false;
        }
    }
}
