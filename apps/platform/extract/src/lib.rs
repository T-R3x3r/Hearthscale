//! The text of PDFs and office documents, page by page: a PDF's pages, a
//! Word document's pages as its page breaks mark them, each sheet of a
//! workbook, each slide of a presentation. Office text is compact and
//! Markdown-like: headings as `#`, list items with their markers, table
//! rows as `| a | b |`, and each cell of a sheet after its name
//! (`B4: 12.5`).
//!
//! A file is read in a child process of the running program, whose memory
//! and time are bounded; the program starts [`child`] when its first
//! argument is [`CHILD`].

mod child;
mod package;
mod pdf;
mod picture;
mod sheets;
mod slides;
mod word;

use std::fmt;

use serde::{Deserialize, Serialize};

pub use child::{CHILD, child};
pub use picture::Picture;

/// A page with fewer characters holds no text.
const BLANK: usize = 16;

/// Whether a page's text is too short to count as its text, as on a
/// scanned page.
pub fn is_blank(text: &str) -> bool {
    text.trim().chars().count() < BLANK
}

/// One page of a document.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Page {
    /// Counts from 1, in the document's order.
    pub number: usize,
    /// What a person calls the page beside its number, such as
    /// `sheet "Kosten"`.
    pub label: Option<String>,
    pub text: String,
}

/// Why a file yields no pages.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum Error {
    /// The file is encrypted with a password.
    Locked,
    /// The file unpacks to more than `PART_LIMIT` in one part, or its
    /// parts are read to more than `TOTAL_LIMIT` in all.
    TooLarge,
    /// Reading the file asks for more memory than the child is given.
    OutOfMemory,
    /// Reading the file takes longer than the child is given.
    OutOfTime,
    /// The file is not a well-formed file of its format; the words say why.
    Unreadable(String),
}

pub(crate) const PART_LIMIT: u64 = 128 << 20;
pub(crate) const TOTAL_LIMIT: u64 = 512 << 20;

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Locked => f.write_str("the file is protected with a password"),
            Error::TooLarge => write!(
                f,
                "the file unpacks to more than {} MiB in one part or {} MiB in all",
                PART_LIMIT >> 20,
                TOTAL_LIMIT >> 20
            ),
            Error::OutOfMemory => write!(
                f,
                "the file needs more than {} GiB of memory to read",
                child::MEMORY_LIMIT >> 30
            ),
            Error::OutOfTime => write!(
                f,
                "the file takes longer than {} seconds to read",
                child::TIME_LIMIT.as_secs()
            ),
            Error::Unreadable(why) => f.write_str(why),
        }
    }
}

impl std::error::Error for Error {}

/// A format this crate reads.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Pdf,
    Word,
    Slides,
    Workbook(Workbook),
}

/// The workbook formats, each read by its own reader.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Workbook {
    Xlsx,
    Xlsb,
    Xls,
    Ods,
}

impl Format {
    /// The format the extension of a file name names, if this crate reads it.
    pub fn of(name: &str) -> Option<Format> {
        let extension = name.rsplit_once('.')?.1.to_ascii_lowercase();
        Some(match extension.as_str() {
            "pdf" => Format::Pdf,
            "docx" | "docm" | "dotx" | "dotm" => Format::Word,
            "pptx" | "pptm" | "ppsx" | "ppsm" | "potx" | "potm" => Format::Slides,
            "xlsx" | "xlsm" | "xltx" | "xltm" | "xlam" => Format::Workbook(Workbook::Xlsx),
            "xlsb" => Format::Workbook(Workbook::Xlsb),
            "xls" | "xla" => Format::Workbook(Workbook::Xls),
            "ods" => Format::Workbook(Workbook::Ods),
            _ => return None,
        })
    }

    /// The extension that names this format to the child.
    fn word(self) -> &'static str {
        match self {
            Format::Pdf => "pdf",
            Format::Word => "docx",
            Format::Slides => "pptx",
            Format::Workbook(Workbook::Xlsx) => "xlsx",
            Format::Workbook(Workbook::Xlsb) => "xlsb",
            Format::Workbook(Workbook::Xls) => "xls",
            Format::Workbook(Workbook::Ods) => "ods",
        }
    }

    /// The pages of a file of this format, read in a child process.
    pub async fn pages(self, bytes: &[u8]) -> Result<Vec<Page>, Error> {
        child::pages(self, bytes).await
    }

    /// The picture a page of a file of this format shows, counting from 1,
    /// read in a child process: a PDF page's largest image, for a page that
    /// holds no text; none where the page holds no picture or the format
    /// keeps none.
    pub async fn picture(self, bytes: &[u8], page: usize) -> Result<Option<Picture>, Error> {
        child::picture(self, bytes, page).await
    }

    /// The picture of a page, read in this process.
    fn picture_here(self, bytes: &[u8], page: usize) -> Result<Option<Picture>, Error> {
        match self {
            Format::Pdf => picture::of_pdf(bytes, page),
            _ => Ok(None),
        }
    }

    /// The pages of a file of this format, read in this process.
    fn read(self, bytes: &[u8]) -> Result<Vec<Page>, Error> {
        let pages = match self {
            Format::Pdf => pdf::pages(bytes)?,
            Format::Word => word::pages(bytes)?,
            Format::Slides => slides::pages(bytes)?,
            Format::Workbook(workbook) => sheets::pages(workbook, bytes)?,
        };
        Ok(pages
            .into_iter()
            .enumerate()
            .map(|(i, (label, text))| Page {
                number: i + 1,
                label,
                text,
            })
            .collect())
    }
}

/// A line as a page shows it: its runs of white space as one space.
fn tidy(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// A paragraph's text as lines, the first after the prefix.
fn lines_of(prefix: &str, text: &str) -> Vec<String> {
    text.split('\n')
        .map(tidy)
        .filter(|line| !line.is_empty())
        .enumerate()
        .map(|(i, line)| {
            if i == 0 {
                format!("{prefix}{line}")
            } else {
                line
            }
        })
        .collect()
}

/// A table being read, row by row and cell by cell.
#[derive(Default)]
struct Table {
    rows: Vec<Vec<String>>,
    row: Vec<String>,
    cell: Option<Cell>,
}

/// A cell being read: its lines, the grid columns it spans (at least one),
/// and whether it continues a cell merged from the row above or the column
/// before.
struct Cell {
    lines: Vec<String>,
    span: usize,
    merged: bool,
}

impl Table {
    fn open_cell(&mut self) {
        self.cell = Some(Cell {
            lines: Vec::new(),
            span: 1,
            merged: false,
        });
    }

    fn close_cell(&mut self) {
        if let Some(cell) = self.cell.take() {
            self.row.push(if cell.merged {
                String::new()
            } else {
                cell.lines.join("<br>")
            });
            self.row
                .extend(std::iter::repeat_n(String::new(), cell.span - 1));
        }
    }

    fn close_row(&mut self) {
        let row = std::mem::take(&mut self.row);
        self.rows.push(row);
    }

    /// The rows so far as `| a | b |` lines; a row with no text is left out.
    fn take_lines(&mut self) -> Vec<String> {
        std::mem::take(&mut self.rows)
            .into_iter()
            .filter(|row| row.iter().any(|cell| !cell.is_empty()))
            .map(|row| {
                let cells: Vec<String> = row.iter().map(|cell| cell.replace('|', "\\|")).collect();
                format!("| {} |", cells.join(" | "))
            })
            .collect()
    }

    /// The rows as the text of the cell a table stands in: the cells of a
    /// row joined by `; `, the rows by `<br>`.
    fn take_text(&mut self) -> String {
        std::mem::take(&mut self.rows)
            .into_iter()
            .map(|row| {
                row.into_iter()
                    .filter(|cell| !cell.is_empty())
                    .collect::<Vec<_>>()
                    .join("; ")
            })
            .filter(|row| !row.is_empty())
            .collect::<Vec<_>>()
            .join("<br>")
    }
}
