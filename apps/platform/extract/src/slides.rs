//! A presentation: one page for each slide, in the presentation's order,
//! with the title as a heading, the text of its shapes and tables, and its
//! speaker notes.

use std::collections::HashMap;

use quick_xml::events::BytesStart;

use crate::package::{Package, Visit, attr, damaged, is_hidden, prefixed_attr, walk};
use crate::{Error, Table, lines_of};

pub fn pages(bytes: &[u8]) -> Result<Vec<(Option<String>, String)>, Error> {
    let mut package = Package::open(bytes)?;
    let main = package.main()?;
    let targets: HashMap<String, String> = package
        .relationships(&main)?
        .into_iter()
        .filter(|r| r.is("slide"))
        .map(|r| (r.id, r.target))
        .collect();
    let mut order = Order(Vec::new());
    walk(&package.required(&main)?, &mut order)?;
    let mut pages = Vec::new();
    for id in order.0 {
        let target = targets
            .get(&id)
            .ok_or_else(|| damaged(format!("the slide {id} is missing")))?;
        let mut slide = Slide::new(false);
        walk(&package.required(target)?, &mut slide)?;
        let notes = package
            .relationships(target)?
            .into_iter()
            .find(|r| r.is("notesSlide"));
        if let Some(xml) = match notes {
            Some(notes) => package.part(&notes.target)?,
            None => None,
        } {
            let mut notes = Slide::new(true);
            walk(&xml, &mut notes)?;
            if !notes.lines.is_empty() {
                slide.lines.push("Notes:".into());
                slide.lines.extend(notes.lines);
            }
        }
        pages.push((
            slide.hidden.then(|| "hidden slide".to_string()),
            slide.lines.join("\n"),
        ));
    }
    Ok(pages)
}

/// The relationship ids of the slides, in the presentation's order.
struct Order(Vec<String>);

impl Visit for Order {
    fn open(&mut self, name: &str, element: &BytesStart) -> bool {
        if name == "sldId" {
            self.0.extend(prefixed_attr(element, "id"));
        }
        true
    }

    fn close(&mut self, _: &str) {}

    fn text(&mut self, _: &str) {}
}

/// A slide, or the notes page of one, which shows only its notes.
struct Slide {
    notes: bool,
    hidden: bool,
    lines: Vec<String>,
    /// Whether the open shape is the title, and whether its text shows: a
    /// footer, a date or a slide number does not.
    title: bool,
    shown: bool,
    paragraph: Option<(String, usize)>,
    tables: Vec<Table>,
    in_text: bool,
}

impl Slide {
    fn new(notes: bool) -> Slide {
        Slide {
            notes,
            hidden: false,
            lines: Vec::new(),
            title: false,
            shown: !notes,
            paragraph: None,
            tables: Vec::new(),
            in_text: false,
        }
    }
}

impl Visit for Slide {
    fn open(&mut self, name: &str, element: &BytesStart) -> bool {
        if is_hidden(name) {
            return false;
        }
        match name {
            "sld" => self.hidden = attr(element, "show").as_deref() == Some("0"),
            "ph" => {
                let kind = attr(element, "type");
                let kind = kind.as_deref().unwrap_or("obj");
                self.title = matches!(kind, "title" | "ctrTitle");
                self.shown = if self.notes {
                    kind == "body"
                } else {
                    !matches!(kind, "sldNum" | "dt" | "ftr")
                };
            }
            "p" => self.paragraph = Some((String::new(), 0)),
            "pPr" => {
                if let Some((_, level)) = &mut self.paragraph {
                    *level = attr(element, "lvl")
                        .and_then(|l| l.parse().ok())
                        .unwrap_or(0);
                }
            }
            "t" => self.in_text = true,
            "br" => {
                if let Some((text, _)) = &mut self.paragraph {
                    text.push('\n');
                }
            }
            "tbl" => self.tables.push(Table::default()),
            "tc" => {
                if let Some(table) = self.tables.last_mut() {
                    table.open_cell();
                    if let Some(cell) = &mut table.cell {
                        cell.merged = is_merge(element, "hMerge") || is_merge(element, "vMerge");
                    }
                }
            }
            _ => {}
        }
        true
    }

    fn close(&mut self, name: &str) {
        match name {
            "t" => self.in_text = false,
            "p" => {
                let Some((text, level)) = self.paragraph.take() else {
                    return;
                };
                if let Some(cell) = self.tables.last_mut().and_then(|t| t.cell.as_mut()) {
                    cell.lines.extend(lines_of("", &text));
                } else if self.shown {
                    let prefix = if self.title {
                        "# ".to_string()
                    } else {
                        "  ".repeat(level.min(8))
                    };
                    self.lines.extend(lines_of(&prefix, &text));
                }
            }
            "sp" => {
                self.title = false;
                self.shown = !self.notes;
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
                    let lines = table.take_lines();
                    match self.tables.last_mut().and_then(|t| t.cell.as_mut()) {
                        Some(cell) => cell.lines.extend(lines),
                        None => self.lines.extend(lines),
                    }
                }
            }
            _ => {}
        }
    }

    fn text(&mut self, text: &str) {
        if self.in_text
            && let Some((paragraph, _)) = &mut self.paragraph
        {
            paragraph.push_str(text);
        }
    }
}

/// Whether a table cell's merge attribute is on.
fn is_merge(element: &BytesStart, merge: &str) -> bool {
    matches!(attr(element, merge).as_deref(), Some("1" | "true" | "on"))
}
