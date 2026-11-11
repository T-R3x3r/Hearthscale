//! A workbook: one page for each sheet, in the workbook's order, with one
//! line for each row that holds a value, each cell after its name. A merged
//! cell is named by its range; a formula with no value saved shows itself.

use std::collections::{BTreeMap, HashMap};
use std::io::Cursor;

use calamine::{
    Data, Dimensions, ExcelDateTime, Ods, OdsError, Range, Reader, SheetType, SheetVisible, Xls,
    XlsError, Xlsb, XlsbError, Xlsx, XlsxError,
};

use crate::package::Package;
use crate::{Error, Workbook, tidy};

pub fn pages(workbook: Workbook, bytes: &[u8]) -> Result<Vec<(Option<String>, String)>, Error> {
    if workbook != Workbook::Xls {
        Package::open(bytes)?;
    }
    let cursor = Cursor::new(bytes);
    match workbook {
        Workbook::Xlsx => {
            let mut book: Xlsx<_> = Xlsx::new(cursor).map_err(|e| unreadable(e.into()))?;
            sheets(&mut book, |book, name| book.merge_cells_by_sheet_name(name))
        }
        Workbook::Xls => {
            let mut book: Xls<_> = Xls::new(cursor).map_err(|e| unreadable(e.into()))?;
            sheets(&mut book, |book, name| book.merge_cells_by_sheet_name(name))
        }
        Workbook::Xlsb => {
            let mut book: Xlsb<_> = Xlsb::new(cursor).map_err(|e| unreadable(e.into()))?;
            sheets(&mut book, |_, _| Ok::<_, XlsbError>(Vec::new()))
        }
        Workbook::Ods => {
            let mut book: Ods<_> = Ods::new(cursor).map_err(|e| unreadable(e.into()))?;
            sheets(&mut book, |_, _| Ok::<_, OdsError>(Vec::new()))
        }
    }
}

fn unreadable(error: calamine::Error) -> Error {
    match error {
        calamine::Error::Xlsx(XlsxError::Password)
        | calamine::Error::Xls(XlsError::Password)
        | calamine::Error::Xlsb(XlsbError::Password)
        | calamine::Error::Ods(OdsError::Password) => Error::Locked,
        other => Error::Unreadable(format!("the file is damaged: {other}")),
    }
}

fn sheets<'a, R, E>(
    book: &mut R,
    merges: impl Fn(&mut R, &str) -> Result<Vec<Dimensions>, E>,
) -> Result<Vec<(Option<String>, String)>, Error>
where
    R: Reader<Cursor<&'a [u8]>>,
    calamine::Error: From<R::Error> + From<E>,
{
    let mut pages = Vec::new();
    for sheet in book.sheets_metadata().to_vec() {
        let mut label = format!("sheet \"{}\"", sheet.name);
        if sheet.visible != SheetVisible::Visible {
            label.push_str(", hidden");
        }
        let text = if sheet.typ == SheetType::WorkSheet {
            let values = book
                .worksheet_range(&sheet.name)
                .map_err(|e| unreadable(e.into()))?;
            let formulas = book
                .worksheet_formula(&sheet.name)
                .map_err(|e| unreadable(e.into()))?;
            let merged = merges(book, &sheet.name).map_err(|e| unreadable(e.into()))?;
            rows(&values, &formulas, &merged)
        } else {
            String::new()
        };
        pages.push((Some(label), text));
    }
    Ok(pages)
}

fn rows(values: &Range<Data>, formulas: &Range<String>, merged: &[Dimensions]) -> String {
    let mut cells: BTreeMap<(u32, u32), String> = BTreeMap::new();
    if let Some((top, left)) = values.start() {
        for (row, column, data) in values.used_cells() {
            if let Some(text) = value(data) {
                cells.insert((top + row as u32, left + column as u32), text);
            }
        }
    }
    if let Some((top, left)) = formulas.start() {
        for (row, column, formula) in formulas.used_cells() {
            if !formula.trim().is_empty() {
                cells
                    .entry((top + row as u32, left + column as u32))
                    .or_insert_with(|| format!("={}", formula.trim_start_matches('=')));
            }
        }
    }
    let ends: HashMap<(u32, u32), (u32, u32)> = merged.iter().map(|d| (d.start, d.end)).collect();
    let mut lines: Vec<String> = Vec::new();
    let mut line: Vec<String> = Vec::new();
    let mut current = None;
    for ((row, column), text) in cells {
        if current != Some(row) && !line.is_empty() {
            lines.push(line.join(" | "));
            line.clear();
        }
        current = Some(row);
        let name = match ends.get(&(row, column)) {
            Some(&(last_row, last_column)) => {
                format!(
                    "{}:{}",
                    cell_name(row, column),
                    cell_name(last_row, last_column)
                )
            }
            None => cell_name(row, column),
        };
        line.push(format!("{name}: {text}"));
    }
    if !line.is_empty() {
        lines.push(line.join(" | "));
    }
    lines.join("\n")
}

/// A cell's name, such as `B4`, from its row and column counted from 0.
fn cell_name(row: u32, column: u32) -> String {
    let mut letters = Vec::new();
    let mut n = column + 1;
    while n > 0 {
        n -= 1;
        letters.push(char::from(b'A' + (n % 26) as u8));
        n /= 26;
    }
    letters.iter().rev().collect::<String>() + &(row + 1).to_string()
}

/// A cell's value as text, none for an empty one. A date reads as
/// `2026-03-15`, a time as `14:30`, a number with at most 15 significant
/// digits, as a spreadsheet shows it.
fn value(data: &Data) -> Option<String> {
    let text = match data {
        Data::Empty => return None,
        Data::String(s) => s
            .lines()
            .map(tidy)
            .filter(|l| !l.is_empty())
            .collect::<Vec<_>>()
            .join("<br>")
            .replace('|', "\\|"),
        Data::Int(n) => n.to_string(),
        Data::Float(n) => number(*n),
        Data::Bool(b) => if *b { "TRUE" } else { "FALSE" }.to_string(),
        Data::DateTime(d) if d.is_duration() => duration(d.as_f64()),
        Data::DateTime(d) => date(d),
        Data::DateTimeIso(s) => s.trim_end_matches("T00:00:00").replacen('T', " ", 1),
        Data::DurationIso(s) => s.clone(),
        Data::Error(e) => e.to_string(),
    };
    Some(text).filter(|t| !t.is_empty())
}

fn number(n: f64) -> String {
    if n.fract() == 0.0 && n.abs() < 1e15 {
        return (n as i64).to_string();
    }
    let rounded: f64 = format!("{n:.14e}").parse().unwrap_or(n);
    if rounded != 0.0 && !(1e-6..1e15).contains(&rounded.abs()) {
        format!("{rounded:e}")
    } else {
        rounded.to_string()
    }
}

fn date(d: &ExcelDateTime) -> String {
    let (year, month, day, hour, minute, second, _) = d.to_ymd_hms_milli();
    let time = if second == 0 {
        format!("{hour:02}:{minute:02}")
    } else {
        format!("{hour:02}:{minute:02}:{second:02}")
    };
    let day = format!("{year:04}-{month:02}-{day:02}");
    if d.as_f64() < 1.0 {
        time
    } else if (hour, minute, second) == (0, 0, 0) {
        day
    } else {
        format!("{day} {time}")
    }
}

/// A duration as hours, minutes and seconds, such as `36:00:00`.
fn duration(days: f64) -> String {
    let seconds = (days * 86_400.0).round() as i64;
    let sign = if seconds < 0 { "-" } else { "" };
    let seconds = seconds.abs();
    format!(
        "{sign}{}:{:02}:{:02}",
        seconds / 3600,
        seconds / 60 % 60,
        seconds % 60
    )
}
