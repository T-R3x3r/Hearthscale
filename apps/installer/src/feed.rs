//! The release manifest, and the payload it names.

use std::fs::File;
use std::io::{Read, Write};
use std::path::Path;

use base64::Engine;
use sha2::{Digest, Sha512};

/// The file one manifest publishes.
pub struct Payload {
    pub name: String,
    pub size: u64,
    /// The digest as electron-builder writes it: SHA-512, base64.
    pub sha512: String,
}

/// Reads a release manifest from the origin.
pub fn manifest(origin: &str, name: &str) -> Result<Payload, String> {
    let text = ureq::get(&format!("{origin}{name}"))
        .call()
        .map_err(|e| e.to_string())?
        .into_string()
        .map_err(|e| e.to_string())?;
    parse(&text).ok_or_else(|| format!("{name} names no payload"))
}

/// The manifest is flat keys and a `files` list whose first entry carries
/// the payload's name, size and digest; the keys below it repeat them.
fn parse(text: &str) -> Option<Payload> {
    let (mut name, mut size, mut sha512) = (None, None, None);
    let mut files = false;
    for line in text.lines() {
        if !line.starts_with(' ') && !line.starts_with('-') {
            if name.is_some() {
                break;
            }
            files = line.trim_end() == "files:";
            continue;
        }
        if !files {
            continue;
        }
        let Some((key, value)) = line.trim_start().trim_start_matches("- ").split_once(": ") else {
            continue;
        };
        match key {
            "url" => name = Some(value.trim().to_string()),
            "sha512" => sha512 = Some(value.trim().to_string()),
            "size" => size = value.trim().parse().ok().filter(|&bytes: &u64| bytes > 0),
            _ => {}
        }
    }
    Some(Payload {
        name: name?,
        size: size?,
        sha512: sha512?,
    })
}

/// Streams the payload into `file` and answers the digest of what landed,
/// calling `received` with the byte count as it grows.
pub fn download(
    origin: &str,
    payload: &Payload,
    file: &Path,
    received: impl Fn(u64),
) -> Result<String, String> {
    let mut source = ureq::get(&format!("{origin}{}", payload.name))
        .call()
        .map_err(|e| e.to_string())?
        .into_reader();
    let mut sink = File::create(file).map_err(|e| e.to_string())?;
    let mut digest = Sha512::new();
    let mut buffer = vec![0u8; 128 * 1024];
    let mut total = 0u64;
    let mut shown = 0u64;
    loop {
        let read = source.read(&mut buffer).map_err(|e| e.to_string())?;
        if read == 0 {
            break;
        }
        sink.write_all(&buffer[..read]).map_err(|e| e.to_string())?;
        digest.update(&buffer[..read]);
        total += read as u64;
        // One event per whole percent of the published size: a progress
        // line is not a message storm.
        if total * 100 / payload.size > shown {
            shown = total * 100 / payload.size;
            received(total);
        }
    }
    Ok(base64::engine::general_purpose::STANDARD.encode(digest.finalize()))
}
