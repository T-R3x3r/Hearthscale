//! The release manifest, and the payload it names.

use std::fs::File;
use std::io::Read;
use std::path::Path;

use base64::Engine;
use sha2::{Digest, Sha512};

/// The file one manifest publishes, and the release it belongs to.
pub struct Payload {
    pub version: String,
    pub name: String,
    pub size: u64,
    /// The digest as electron-builder writes it: SHA-512, base64.
    pub sha512: String,
}

/// Reads a release manifest from the origin.
pub fn manifest(origin: &str, name: &str) -> Result<Payload, String> {
    let text = crate::net::get(&format!("{origin}{name}"))?
        .call()
        .map_err(|e| e.to_string())?
        .into_string()
        .map_err(|e| e.to_string())?;
    parse(&text).ok_or_else(|| format!("{name} names no payload"))
}

/// The manifest is flat keys, `version` among them, and a `files` list
/// whose first entry carries the payload's name, size and digest; the keys
/// below it repeat them.
fn parse(text: &str) -> Option<Payload> {
    let (mut version, mut name, mut size, mut sha512) = (None, None, None, None);
    let mut files = false;
    for line in text.lines() {
        if !line.starts_with(' ') && !line.starts_with('-') {
            if let Some(value) = line.strip_prefix("version:") {
                version = Some(value.trim().trim_matches(['\'', '"']).to_string());
            }
            files = name.is_none() && line.trim_end() == "files:";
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
        version: version?,
        name: name?,
        size: size?,
        sha512: sha512?,
    })
}

/// Downloads the payload into `file`, resuming a download cut short, and
/// answers the digest of what landed, calling `received` with the byte
/// count as it grows.
pub fn download(
    origin: &str,
    payload: &Payload,
    file: &Path,
    received: impl Fn(u64),
) -> Result<String, String> {
    crate::net::download(&format!("{origin}{}", payload.name), file, |bytes, _| {
        received(bytes)
    })?;
    let mut source = File::open(file).map_err(|e| e.to_string())?;
    let mut digest = Sha512::new();
    let mut buffer = vec![0u8; 1024 * 1024];
    loop {
        let read = source.read(&mut buffer).map_err(|e| e.to_string())?;
        if read == 0 {
            break;
        }
        digest.update(&buffer[..read]);
    }
    Ok(base64::engine::general_purpose::STANDARD.encode(digest.finalize()))
}
