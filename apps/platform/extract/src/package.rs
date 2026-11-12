//! A zip package of XML parts: its parts by name with the limits on their
//! size, the relationships between them, and a walk over a part's XML.

use std::collections::HashMap;
use std::io::{Cursor, Read};

use quick_xml::events::{BytesStart, Event};
use quick_xml::{Reader, XmlVersion};
use zip::ZipArchive;

use crate::{Error, PART_LIMIT, TOTAL_LIMIT};

/// The signature of a compound file: an Office file in an older binary
/// format, or a newer one encrypted with a password.
const COMPOUND_MAGIC: &[u8] = &[0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];

pub struct Package<'a> {
    zip: ZipArchive<Cursor<&'a [u8]>>,
    /// Part names are case-insensitive.
    names: HashMap<String, usize>,
    /// The bytes unpacked so far; a part read twice counts twice.
    unpacked: u64,
}

pub struct Relationship {
    pub id: String,
    pub kind: String,
    /// The target part's name inside the package.
    pub target: String,
}

impl Relationship {
    /// Whether the relationship's type ends with `/{kind}`; the
    /// transitional and strict schemas share that last word.
    pub fn is(&self, kind: &str) -> bool {
        self.kind.rsplit('/').next() == Some(kind)
    }
}

pub fn damaged(error: impl std::fmt::Display) -> Error {
    Error::Unreadable(format!("the file is damaged: {error}"))
}

impl<'a> Package<'a> {
    pub fn open(bytes: &'a [u8]) -> Result<Package<'a>, Error> {
        if bytes.starts_with(COMPOUND_MAGIC) {
            let encrypted: Vec<u8> = "EncryptedPackage"
                .encode_utf16()
                .flat_map(u16::to_le_bytes)
                .collect();
            return Err(if bytes.windows(encrypted.len()).any(|w| w == encrypted) {
                Error::Locked
            } else {
                Error::Unreadable("the file is in an older binary format".into())
            });
        }
        let mut zip = ZipArchive::new(Cursor::new(bytes)).map_err(damaged)?;
        let mut names = HashMap::new();
        let mut total = 0u64;
        for index in 0..zip.len() {
            let entry = zip.by_index_raw(index).map_err(damaged)?;
            if entry.size() > PART_LIMIT {
                return Err(Error::TooLarge);
            }
            total += entry.size();
            names.insert(entry.name().map_err(damaged)?.to_lowercase(), index);
        }
        if total > TOTAL_LIMIT {
            return Err(Error::TooLarge);
        }
        Ok(Package {
            zip,
            names,
            unpacked: 0,
        })
    }

    /// A part's text, or none when the package has no such part.
    pub fn part(&mut self, name: &str) -> Result<Option<String>, Error> {
        let Some(&index) = self.names.get(&name.to_lowercase()) else {
            return Ok(None);
        };
        let most = PART_LIMIT.min(TOTAL_LIMIT - self.unpacked);
        let entry = self.zip.by_index(index).map_err(damaged)?;
        let mut bytes = Vec::new();
        entry
            .take(most + 1)
            .read_to_end(&mut bytes)
            .map_err(damaged)?;
        if bytes.len() as u64 > most {
            return Err(Error::TooLarge);
        }
        self.unpacked += bytes.len() as u64;
        let text = String::from_utf8(bytes).map_err(damaged)?;
        Ok(Some(match text.strip_prefix('\u{FEFF}') {
            Some(rest) => rest.to_string(),
            None => text,
        }))
    }

    /// A part's text; its absence means the file is damaged.
    pub fn required(&mut self, name: &str) -> Result<String, Error> {
        self.part(name)?
            .ok_or_else(|| damaged(format!("the part {name} is missing")))
    }

    /// The relationships from a part to the parts inside the package; the
    /// empty name stands for the package itself.
    pub fn relationships(&mut self, from: &str) -> Result<Vec<Relationship>, Error> {
        let (folder, file) = from.rsplit_once('/').unwrap_or(("", from));
        let rels = if folder.is_empty() {
            format!("_rels/{file}.rels")
        } else {
            format!("{folder}/_rels/{file}.rels")
        };
        let Some(xml) = self.part(&rels)? else {
            return Ok(Vec::new());
        };
        let mut found = Relations {
            folder,
            found: Vec::new(),
        };
        walk(&xml, &mut found)?;
        Ok(found.found)
    }

    /// The name of the package's main part: the document, the workbook or
    /// the presentation.
    pub fn main(&mut self) -> Result<String, Error> {
        self.relationships("")?
            .into_iter()
            .find(|r| r.is("officeDocument"))
            .map(|r| r.target)
            .ok_or_else(|| damaged("it names no main document"))
    }
}

struct Relations<'f> {
    folder: &'f str,
    found: Vec<Relationship>,
}

impl Visit for Relations<'_> {
    fn open(&mut self, name: &str, element: &BytesStart) -> bool {
        if name == "Relationship"
            && attr(element, "TargetMode").as_deref() != Some("External")
            && let (Some(id), Some(kind), Some(target)) = (
                attr(element, "Id"),
                attr(element, "Type"),
                attr(element, "Target"),
            )
        {
            self.found.push(Relationship {
                id,
                kind,
                target: resolve(self.folder, &target),
            });
        }
        true
    }

    fn close(&mut self, _: &str) {}

    fn text(&mut self, _: &str) {}
}

/// A relationship's target as a part name: from the package's root when it
/// starts with `/`, else from the folder of the part it starts at.
fn resolve(folder: &str, target: &str) -> String {
    let mut parts: Vec<&str> = match target.strip_prefix('/') {
        Some(_) => Vec::new(),
        None => folder.split('/').filter(|p| !p.is_empty()).collect(),
    };
    for part in target.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            part => parts.push(part),
        }
    }
    parts.join("/")
}

/// What a walk over XML tells its visitor, with element names local.
pub trait Visit {
    /// An element starts; answering false skips everything inside it, and
    /// its `close` never comes.
    fn open(&mut self, name: &str, element: &BytesStart) -> bool;
    fn close(&mut self, name: &str);
    fn text(&mut self, text: &str);
}

pub fn walk(xml: &str, visit: &mut impl Visit) -> Result<(), Error> {
    let mut reader = Reader::from_str(xml);
    loop {
        match reader.read_event().map_err(damaged)? {
            Event::Start(element) => {
                let qualified = element.name();
                let name = qualified.local_name();
                if !visit.open(name.as_ref(), &element) {
                    reader.read_to_end(qualified).map_err(damaged)?;
                }
            }
            Event::Empty(element) => {
                let name = element.local_name();
                if visit.open(name.as_ref(), &element) {
                    visit.close(name.as_ref());
                }
            }
            Event::End(element) => visit.close(element.local_name().as_ref()),
            Event::Text(text) => visit.text(&text.xml10_content()),
            Event::CData(text) => visit.text(&text),
            Event::GeneralRef(reference) => {
                if let Some(c) = reference.resolve_char_ref().map_err(damaged)? {
                    visit.text(c.encode_utf8(&mut [0; 4]));
                } else if let Some(s) = quick_xml::escape::resolve_predefined_entity(&reference) {
                    visit.text(s);
                }
            }
            Event::Eof => return Ok(()),
            Event::Comment(_) | Event::Decl(_) | Event::PI(_) | Event::DocType(_) => {}
        }
    }
}

/// An attribute's value by its local name.
pub fn attr(element: &BytesStart, name: &str) -> Option<String> {
    element
        .attributes()
        .with_checks(false)
        .flatten()
        .find(|a| a.key.local_name().as_ref() == name)
        .and_then(|a| a.normalized_value(XmlVersion::Implicit1_0).ok())
        .map(|v| v.into_owned())
}

/// An attribute's value by its local name, among the attributes in a
/// namespace, such as `r:id` beside a plain `id`.
pub fn prefixed_attr(element: &BytesStart, name: &str) -> Option<String> {
    element
        .attributes()
        .with_checks(false)
        .flatten()
        .find(|a| a.key.prefix().is_some() && a.key.local_name().as_ref() == name)
        .and_then(|a| a.normalized_value(XmlVersion::Implicit1_0).ok())
        .map(|v| v.into_owned())
}

/// Whether an on/off property is on: present with no value, or a true value.
pub fn is_on(element: &BytesStart) -> bool {
    !matches!(attr(element, "val").as_deref(), Some("0" | "false" | "off"))
}

/// Elements whose content is not the document's current text: deleted and
/// moved-away runs, the earlier properties tracked changes keep, and the
/// fallback copies of content that stands elsewhere too.
pub fn is_hidden(name: &str) -> bool {
    name.ends_with("Change") || matches!(name, "Fallback" | "del" | "moveFrom")
}
