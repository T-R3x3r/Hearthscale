//! A Word document: its body's paragraphs, headings, list items and
//! tables, in pages that start where Word last broke pages when it saved
//! the file and where the document breaks them itself.

use std::collections::HashMap;

use quick_xml::events::BytesStart;

use crate::package::{Package, Visit, attr, is_hidden, is_on, walk};
use crate::{Error, Table, lines_of};

pub fn pages(bytes: &[u8]) -> Result<Vec<(Option<String>, String)>, Error> {
    let mut package = Package::open(bytes)?;
    let main = package.main()?;
    let mut styles = Styles::default();
    let mut lists = Lists::default();
    for relationship in package.relationships(&main)? {
        if relationship.is("styles") {
            if let Some(xml) = package.part(&relationship.target)? {
                walk(&xml, &mut styles)?;
            }
        } else if relationship.is("numbering")
            && let Some(xml) = package.part(&relationship.target)?
        {
            walk(&xml, &mut lists)?;
        }
    }
    let xml = package.required(&main)?;
    let mut sections = Sections::default();
    walk(&xml, &mut sections)?;
    let mut sections = sections.new_page.into_iter();
    sections.next();
    let mut body = Body {
        sections,
        styles: &styles,
        lists: &lists,
        counters: HashMap::new(),
        pages: vec![Vec::new()],
        paragraphs: Vec::new(),
        tables: Vec::new(),
        properties: 0,
        in_text: false,
    };
    walk(&xml, &mut body)?;
    let mut pages = body.pages;
    if pages.len() > 1 && pages.last().is_some_and(Vec::is_empty) {
        pages.pop();
    }
    Ok(pages
        .into_iter()
        .map(|lines| (None, lines.join("\n")))
        .collect())
}

/// The most grid columns a table has in Word.
const COLUMNS: usize = 63;

/// The highest value Word starts a list's counter at.
const START: usize = 32_767;

fn number(element: &BytesStart) -> Option<usize> {
    number_attr(element, "val")
}

/// A paragraph style: its heading level from its outline level or its name
/// ("heading 2", "Title"), the style it is based on, and its list.
#[derive(Default)]
struct Style {
    /// 0 is body text.
    outline: Option<usize>,
    named: Option<usize>,
    based_on: Option<String>,
    list: Option<String>,
    list_level: Option<usize>,
}

#[derive(Default)]
struct Styles {
    styles: HashMap<String, Style>,
    current: Option<(String, Style)>,
}

impl Styles {
    /// The styles a style inherits from, itself first.
    fn chain<'s>(&'s self, id: &str) -> impl Iterator<Item = &'s Style> {
        let mut next = self.styles.get(id);
        std::iter::from_fn(move || {
            let style = next?;
            next = style.based_on.as_ref().and_then(|b| self.styles.get(b));
            Some(style)
        })
        .take(16)
    }

    fn heading(&self, id: &str) -> Option<usize> {
        self.chain(id)
            .find_map(|s| s.outline.or(s.named))
            .filter(|level| *level > 0)
    }

    fn list(&self, id: &str) -> Option<(String, usize)> {
        self.chain(id)
            .find_map(|s| Some((s.list.clone()?, s.list_level.unwrap_or(0))))
    }
}

impl Visit for Styles {
    fn open(&mut self, name: &str, element: &BytesStart) -> bool {
        if is_hidden(name) {
            return false;
        }
        if name == "style" {
            self.current = (attr(element, "type").as_deref() == Some("paragraph")).then(|| {
                (
                    attr(element, "styleId").unwrap_or_default(),
                    Style::default(),
                )
            });
            return true;
        }
        let Some((_, style)) = &mut self.current else {
            return true;
        };
        match name {
            "name" => {
                let named = attr(element, "val").unwrap_or_default().to_lowercase();
                style.named = if named == "title" {
                    Some(1)
                } else {
                    named.strip_prefix("heading ").and_then(|n| n.parse().ok())
                };
            }
            "outlineLvl" => style.outline = number(element).map(|l| (l + 1) % 10),
            "basedOn" => style.based_on = attr(element, "val"),
            "numId" => style.list = attr(element, "val"),
            "ilvl" => style.list_level = number(element),
            _ => {}
        }
        true
    }

    fn close(&mut self, name: &str) {
        if name == "style"
            && let Some((id, style)) = self.current.take()
        {
            self.styles.insert(id, style);
        }
    }

    fn text(&mut self, _: &str) {}
}

/// One level of a list: how its counter is written, the text of its
/// marker with `%1`…`%9` for the counters, and where it starts.
struct Level {
    format: String,
    text: String,
    start: usize,
}

struct List {
    of: String,
    starts: HashMap<usize, usize>,
}

/// The numbering part: the list definitions and the lists that use them.
#[derive(Default)]
struct Lists {
    definitions: HashMap<String, HashMap<usize, Level>>,
    lists: HashMap<String, List>,
    definition: Option<String>,
    level: Option<(usize, Level)>,
    list: Option<String>,
    overridden: Option<usize>,
}

impl Visit for Lists {
    fn open(&mut self, name: &str, element: &BytesStart) -> bool {
        if is_hidden(name) {
            return false;
        }
        match name {
            "abstractNum" => self.definition = attr(element, "abstractNumId"),
            "lvl" if self.definition.is_some() => {
                self.level = number_attr(element, "ilvl").map(|i| {
                    let level = Level {
                        format: "decimal".into(),
                        text: String::new(),
                        start: 1,
                    };
                    (i, level)
                });
            }
            "numFmt" | "lvlText" | "start" => {
                if let Some((_, level)) = &mut self.level {
                    match name {
                        "numFmt" => level.format = attr(element, "val").unwrap_or_default(),
                        "lvlText" => level.text = attr(element, "val").unwrap_or_default(),
                        _ => level.start = number(element).unwrap_or(1).min(START),
                    }
                }
            }
            "num" => {
                self.list = attr(element, "numId");
                if let Some(id) = &self.list {
                    self.lists.insert(
                        id.clone(),
                        List {
                            of: String::new(),
                            starts: HashMap::new(),
                        },
                    );
                }
            }
            "abstractNumId" => {
                if let Some(list) = self.list.as_ref().and_then(|id| self.lists.get_mut(id)) {
                    list.of = attr(element, "val").unwrap_or_default();
                }
            }
            "lvlOverride" => self.overridden = number_attr(element, "ilvl"),
            "startOverride" => {
                if let (Some(list), Some(level), Some(start)) = (
                    self.list.as_ref().and_then(|id| self.lists.get_mut(id)),
                    self.overridden,
                    number(element),
                ) {
                    list.starts.insert(level, start.min(START));
                }
            }
            _ => {}
        }
        true
    }

    fn close(&mut self, name: &str) {
        match name {
            "lvl" => {
                if let (Some(definition), Some((i, level))) = (&self.definition, self.level.take())
                {
                    self.definitions
                        .entry(definition.clone())
                        .or_default()
                        .insert(i, level);
                }
            }
            "abstractNum" => self.definition = None,
            "num" => self.list = None,
            "lvlOverride" => self.overridden = None,
            _ => {}
        }
    }

    fn text(&mut self, _: &str) {}
}

fn number_attr(element: &BytesStart, name: &str) -> Option<usize> {
    attr(element, name)?.parse().ok()
}

/// A counter as a list level writes it.
fn counter(format: &str, n: usize) -> String {
    match format {
        "lowerLetter" => letters(n).to_lowercase(),
        "upperLetter" => letters(n),
        "lowerRoman" => roman(n).to_lowercase(),
        "upperRoman" => roman(n),
        "decimalZero" => format!("{n:02}"),
        _ => n.to_string(),
    }
}

/// A, B, … Z, AA, BB, …, as Word counts in letters.
fn letters(n: usize) -> String {
    let Some(n) = n.checked_sub(1) else {
        return String::new();
    };
    let letter = char::from(b'A' + (n % 26) as u8);
    letter.to_string().repeat(n / 26 + 1)
}

fn roman(mut n: usize) -> String {
    const NUMERALS: [(usize, &str); 13] = [
        (1000, "M"),
        (900, "CM"),
        (500, "D"),
        (400, "CD"),
        (100, "C"),
        (90, "XC"),
        (50, "L"),
        (40, "XL"),
        (10, "X"),
        (9, "IX"),
        (5, "V"),
        (4, "IV"),
        (1, "I"),
    ];
    let mut out = String::new();
    for (value, numeral) in NUMERALS {
        while n >= value {
            out.push_str(numeral);
            n -= value;
        }
    }
    out
}

#[derive(Default)]
struct Paragraph {
    text: String,
    style: Option<String>,
    outline: Option<usize>,
    list: Option<String>,
    list_level: Option<usize>,
    /// The heading and list marker its first line starts with.
    prefix: String,
    /// Whether a part of it already stands on an earlier page.
    shown: bool,
    /// Whether a section ends with it.
    section_end: bool,
    /// How many tables are open around it.
    tables: usize,
    /// The lines of the text boxes that stand in it, shown after its text.
    boxes: Vec<String>,
}

/// Whether each section, in the document's order, starts on a new page.
#[derive(Default)]
struct Sections {
    new_page: Vec<bool>,
    inside: bool,
}

impl Visit for Sections {
    fn open(&mut self, name: &str, element: &BytesStart) -> bool {
        if is_hidden(name) {
            return false;
        }
        if name == "sectPr" {
            self.new_page.push(true);
            self.inside = true;
        } else if name == "type"
            && self.inside
            && let Some(new_page) = self.new_page.last_mut()
        {
            *new_page = matches!(
                attr(element, "val").as_deref(),
                None | Some("nextPage" | "oddPage" | "evenPage")
            );
        }
        true
    }

    fn close(&mut self, name: &str) {
        if name == "sectPr" {
            self.inside = false;
        }
    }

    fn text(&mut self, _: &str) {}
}

struct Body<'d> {
    /// Whether each section after the first starts on a new page.
    sections: std::vec::IntoIter<bool>,
    styles: &'d Styles,
    lists: &'d Lists,
    counters: HashMap<String, [Option<usize>; 9]>,
    pages: Vec<Vec<String>>,
    /// Paragraphs nest when a text box stands inside one.
    paragraphs: Vec<Paragraph>,
    tables: Vec<Table>,
    /// How deep the walk is inside paragraph properties.
    properties: usize,
    in_text: bool,
}

impl Body<'_> {
    fn push_text(&mut self, text: &str) {
        if let Some(paragraph) = self.paragraphs.last_mut() {
            paragraph.text.push_str(text);
        }
    }

    /// Lines into what holds them: the open paragraph whose text box they
    /// stand in, else the innermost open table cell, else the page.
    fn put(&mut self, lines: Vec<String>) {
        let tables = self.tables.len();
        if let Some(paragraph) = self.paragraphs.last_mut().filter(|p| p.tables == tables) {
            paragraph.boxes.extend(lines);
            return;
        }
        match self.tables.last_mut().and_then(|t| t.cell.as_mut()) {
            Some(cell) => cell.lines.extend(lines),
            None => self.page().extend(lines),
        }
    }

    fn page(&mut self) -> &mut Vec<String> {
        self.pages.last_mut().expect("a document has a page")
    }

    /// A page starts after what stands so far. Inside a table, the rows so
    /// far stay on the page that ends; inside a text box or a nested table
    /// the break is not marked.
    fn page_break(&mut self) {
        match (self.tables.len(), self.paragraphs.len()) {
            (0, 0) => {}
            (0, 1) => {
                let paragraph = self.paragraphs.last_mut().expect("one paragraph");
                let prefix = if paragraph.shown {
                    ""
                } else {
                    &paragraph.prefix
                };
                let mut lines = lines_of(prefix, &std::mem::take(&mut paragraph.text));
                paragraph.shown |= !lines.is_empty();
                lines.append(&mut paragraph.boxes);
                self.page().extend(lines);
            }
            (1, 1) => {
                let lines = self.tables[0].take_lines();
                self.page().extend(lines);
            }
            _ => return,
        }
        if !self.page().is_empty() {
            self.pages.push(Vec::new());
        }
    }

    /// The heading marks, outside a table, and the list marker of the open
    /// paragraph, from its own properties or its style's; a list's counters
    /// move on.
    fn prefix(&mut self) -> String {
        let Some(paragraph) = self.paragraphs.last() else {
            return String::new();
        };
        let style = paragraph.style.as_deref();
        let heading = match paragraph.outline {
            _ if self.tables.last().is_some_and(|t| t.cell.is_some()) => None,
            Some(level) => Some(level).filter(|l| *l > 0),
            None => style.and_then(|s| self.styles.heading(s)),
        };
        let list = match &paragraph.list {
            Some(id) => Some((id.clone(), paragraph.list_level.unwrap_or(0))),
            None => style.and_then(|s| self.styles.list(s)),
        };
        let mut prefix = heading.map_or(String::new(), |l| format!("{} ", "#".repeat(l.min(6))));
        if let Some((id, level)) = list
            && let Some(marker) = self.marker(&id, level.min(8))
        {
            prefix.push_str(&"  ".repeat(level.min(8)));
            prefix.push_str(&marker);
            prefix.push(' ');
        }
        prefix
    }

    fn marker(&mut self, id: &str, level: usize) -> Option<String> {
        let list = self.lists.lists.get(id)?;
        let levels = self.lists.definitions.get(&list.of)?;
        let start = |l: usize| {
            list.starts
                .get(&l)
                .copied()
                .or_else(|| levels.get(&l).map(|d| d.start))
                .unwrap_or(1)
        };
        let counts = self.counters.entry(id.to_string()).or_insert([None; 9]);
        counts[level] = Some(counts[level].map_or(start(level), |n| n + 1));
        for deeper in &mut counts[level + 1..] {
            *deeper = None;
        }
        let definition = levels.get(&level)?;
        match definition.format.as_str() {
            "bullet" => Some("-".into()),
            "none" => None,
            _ => {
                let mut marker = definition.text.clone();
                for (l, count) in counts.iter().enumerate().rev() {
                    let token = format!("%{}", l + 1);
                    if !marker.contains(&token) {
                        continue;
                    }
                    let format = levels.get(&l).map_or("decimal", |d| d.format.as_str());
                    let value = count.unwrap_or_else(|| start(l));
                    marker = marker.replace(&token, &counter(format, value));
                }
                Some(marker).filter(|m| !m.trim().is_empty())
            }
        }
    }
}

impl Visit for Body<'_> {
    fn open(&mut self, name: &str, element: &BytesStart) -> bool {
        if is_hidden(name) {
            return false;
        }
        let in_properties = self.properties > 0;
        match name {
            "p" => self.paragraphs.push(Paragraph {
                tables: self.tables.len(),
                ..Paragraph::default()
            }),
            "pPr" => self.properties += 1,
            "tbl" => self.tables.push(Table::default()),
            "tc" => {
                if let Some(table) = self.tables.last_mut() {
                    table.open_cell();
                }
            }
            "gridSpan" | "vMerge" => {
                if let Some(cell) = self.tables.last_mut().and_then(|t| t.cell.as_mut()) {
                    if name == "gridSpan" {
                        cell.span = number(element).unwrap_or(1).clamp(1, COLUMNS);
                    } else {
                        cell.merged = attr(element, "val").as_deref() != Some("restart");
                    }
                }
            }
            "t" => self.in_text = true,
            "tab" | "ptab" if !in_properties => self.push_text(" "),
            "br" => match attr(element, "type").as_deref() {
                Some("page") => self.page_break(),
                Some("column") => self.push_text(" "),
                _ => self.push_text("\n"),
            },
            "cr" => self.push_text("\n"),
            "noBreakHyphen" => self.push_text("-"),
            "lastRenderedPageBreak" => self.page_break(),
            "pageBreakBefore" if in_properties && is_on(element) => self.page_break(),
            "pStyle" | "outlineLvl" | "numId" | "ilvl" | "sectPr" if in_properties => {
                if let Some(paragraph) = self.paragraphs.last_mut() {
                    match name {
                        "pStyle" => paragraph.style = attr(element, "val"),
                        "outlineLvl" => paragraph.outline = number(element).map(|l| (l + 1) % 10),
                        "numId" => paragraph.list = attr(element, "val").filter(|id| id != "0"),
                        "ilvl" => paragraph.list_level = number(element),
                        _ => paragraph.section_end = true,
                    }
                }
            }
            _ => {}
        }
        true
    }

    fn close(&mut self, name: &str) {
        match name {
            "pPr" => {
                self.properties = self.properties.saturating_sub(1);
                if self.properties == 0 {
                    let prefix = self.prefix();
                    if let Some(paragraph) = self.paragraphs.last_mut() {
                        paragraph.prefix = prefix;
                    }
                }
            }
            "t" => self.in_text = false,
            "p" => {
                let Some(mut paragraph) = self.paragraphs.pop() else {
                    return;
                };
                let prefix = if paragraph.shown {
                    ""
                } else {
                    &paragraph.prefix
                };
                let mut lines = lines_of(prefix, &paragraph.text);
                lines.append(&mut paragraph.boxes);
                self.put(lines);
                if paragraph.section_end && self.sections.next() == Some(true) {
                    self.page_break();
                }
            }
            "tc" => {
                if let Some(table) = self.tables.last_mut() {
                    table.close_cell();
                }
            }
            "tr" => {
                if let Some(table) = self.tables.last_mut() {
                    table.close_row();
                }
            }
            "tbl" => {
                if let Some(mut table) = self.tables.pop() {
                    let lines = if self.tables.is_empty() {
                        table.take_lines()
                    } else {
                        Some(table.take_text())
                            .filter(|text| !text.is_empty())
                            .into_iter()
                            .collect()
                    };
                    self.put(lines);
                }
            }
            _ => {}
        }
    }

    fn text(&mut self, text: &str) {
        if self.in_text {
            self.push_text(text);
        }
    }
}
