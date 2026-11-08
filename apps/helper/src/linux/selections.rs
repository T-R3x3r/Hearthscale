//! What the selections of a Wayland desktop hold, read through the compositor's data
//! control protocol, which a program may use with no window and no focus. KWin shows an
//! XWayland program the clipboard only while an XWayland window has the focus, and a
//! desktop with no such protocol answers null: GNOME, whose XWayland always sees it.

use std::collections::HashSet;
use std::io::Read;
use std::thread;

use base64::prelude::{BASE64_STANDARD, Engine};
use serde_json::{Map, Value, json};
use wl_clipboard_rs::paste::{ClipboardType, Error, MimeType, Seat, get_contents, get_mime_types};

use crate::protocol::send;

/// The bytes one selection holds in one format; none where it holds nothing.
fn bytes(of: ClipboardType, kind: MimeType) -> Option<Vec<u8>> {
    let (mut pipe, _) = get_contents(of, Seat::Unspecified, kind).ok()?;
    let mut all = vec![];
    pipe.read_to_end(&mut all).ok()?;
    Some(all)
}

fn text(of: ClipboardType, kind: MimeType) -> Option<Value> {
    bytes(of, kind).map(|all| Value::String(String::from_utf8_lossy(&all).into_owned()))
}

/// The clipboard's formats that the client puts back.
fn clipboard(types: &HashSet<String>) -> Value {
    let regular = ClipboardType::Regular;
    let mut held = Map::new();
    if let Some(value) = text(regular, MimeType::Text) {
        held.insert("text".to_owned(), value);
    }
    if types.contains("text/html")
        && let Some(value) = text(regular, MimeType::Specific("text/html"))
    {
        held.insert("html".to_owned(), value);
    }
    if types.contains("text/rtf")
        && let Some(value) = text(regular, MimeType::Specific("text/rtf"))
    {
        held.insert("rtf".to_owned(), value);
    }
    if types.contains("image/png")
        && let Some(all) = bytes(regular, MimeType::Specific("image/png"))
    {
        held.insert("png".to_owned(), BASE64_STANDARD.encode(all).into());
    }
    Value::Object(held)
}

/// The clipboard's formats; none where the compositor lets no program with no focus
/// read the selections.
fn formats() -> Option<HashSet<String>> {
    match get_mime_types(ClipboardType::Regular, Seat::Unspecified) {
        Ok(types) => Some(types),
        Err(Error::MissingProtocol { .. } | Error::WaylandConnection(_)) => None,
        Err(_) => Some(HashSet::new()),
    }
}

fn selections() -> Value {
    let Some(types) = formats() else {
        return Value::Null;
    };
    json!({
        "clipboard": clipboard(&types),
        "primary": text(ClipboardType::Primary, MimeType::Text),
    })
}

fn texts() -> Value {
    if formats().is_none() {
        return Value::Null;
    }
    json!({
        "clipboard": text(ClipboardType::Regular, MimeType::Text),
        "primary": text(ClipboardType::Primary, MimeType::Text),
    })
}

/// Answers what the selections hold, on a thread of its own, for a program that holds a
/// selection can take long to give it.
pub fn read(id: u64) {
    thread::spawn(move || send(json!({ "id": id, "selections": selections() })));
}

/// Answers the text alone of each selection, on a thread of its own.
pub fn read_texts(id: u64) {
    thread::spawn(move || send(json!({ "id": id, "texts": texts() })));
}
