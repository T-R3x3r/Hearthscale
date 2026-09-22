//! What the command line prints: colour where a person is reading it,
//! aligned tables, sizes in the units the product states, and a
//! download's progress on one line.

use std::io::{IsTerminal, Write};
use std::time::Instant;

/// Colour is for a person at a terminal; a redirected stream and
/// `NO_COLOR` both take plain text.
fn colour() -> bool {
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

/// The printed width of a cell, to which the colour escapes add nothing.
fn width(text: &str) -> usize {
    let mut width = 0;
    let mut chars = text.chars();
    while let Some(c) = chars.next() {
        if c == '\x1b' {
            for c in chars.by_ref() {
                if c == 'm' {
                    break;
                }
            }
        } else {
            width += 1;
        }
    }
    width
}

/// A left-aligned table under dim headings, each column as wide as its
/// widest cell.
pub fn table(headings: &[&str], rows: &[Vec<String>]) {
    let mut widths: Vec<usize> = headings.iter().map(|h| h.len()).collect();
    for row in rows {
        for (column, cell) in row.iter().enumerate() {
            if let Some(w) = widths.get_mut(column) {
                *w = (*w).max(width(cell));
            }
        }
    }
    let line = |cells: &[String]| {
        let mut out = String::new();
        for (column, cell) in cells.iter().enumerate() {
            out.push_str(cell);
            if column + 1 < cells.len() {
                out.push_str(&" ".repeat(widths[column].saturating_sub(width(cell)) + 2));
            }
        }
        println!("{}", out.trim_end());
    };
    line(&headings.iter().map(|h| dim(h)).collect::<Vec<_>>());
    for row in rows {
        line(row);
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

/// Whether a person can answer a question on this stream.
fn interactive() -> bool {
    std::io::stdin().is_terminal() && std::io::stdout().is_terminal()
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
    print!("{question} {} ", dim("[y/N]"));
    std::io::stdout().flush()?;
    let mut answer = String::new();
    std::io::stdin().read_line(&mut answer)?;
    Ok(matches!(answer.trim(), "y" | "Y" | "yes"))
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
        let filled = (share as f64 / 100.0 * CELLS as f64).round() as usize;
        let bar = format!(
            "{}{}",
            "█".repeat(filled),
            "░".repeat(CELLS.saturating_sub(filled))
        );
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
