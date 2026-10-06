//! The ops that are pure computation and touch neither a file nor the
//! network: base64, hashes, random bytes, and WHATWG URL parsing over the
//! `url` crate.

use base64::Engine;
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use deno_core::op2;
use deno_error::JsErrorBox;
use sha2::Digest;
use url::{Url, form_urlencoded, quirks};

#[op2]
#[string]
pub fn op_hs_base64_encode(#[anybuffer] bytes: &[u8], url: bool) -> String {
    if url {
        URL_SAFE_NO_PAD.encode(bytes)
    } else {
        STANDARD.encode(bytes)
    }
}

/// The value of one base64 character of either alphabet.
fn digit(c: u8) -> Option<u32> {
    Some(u32::from(match c {
        b'A'..=b'Z' => c - b'A',
        b'a'..=b'z' => c - b'a' + 26,
        b'0'..=b'9' => c - b'0' + 52,
        b'+' | b'-' => 62,
        b'/' | b'_' => 63,
        _ => return None,
    }))
}

/// Base64 of either alphabet as bytes, as Node decodes it: other
/// characters are skipped, and the first `=` ends the value.
fn decode(text: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(text.len() * 3 / 4);
    let mut value = 0u32;
    let mut bits = 0;
    for &c in text.iter().take_while(|c| **c != b'=') {
        let Some(d) = digit(c) else { continue };
        value = (value << 6) | d;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((value >> bits) as u8);
            value &= (1 << bits) - 1;
        }
    }
    out
}

#[op2]
#[buffer]
pub fn op_hs_base64_decode(#[string] text: &str) -> Vec<u8> {
    decode(text.as_bytes())
}

/// `atob`: forgiving base64 as a string of one character per byte; none
/// when the text is not base64.
#[op2]
#[string]
pub fn op_hs_atob(#[string] text: &str) -> Option<String> {
    let mut clean: Vec<u8> = text
        .bytes()
        .filter(|c| !matches!(c, b' ' | b'\t' | b'\n' | b'\x0c' | b'\r'))
        .collect();
    if clean.len().is_multiple_of(4) {
        for _ in 0..2 {
            if clean.last() == Some(&b'=') {
                clean.pop();
            }
        }
    }
    if clean.len() % 4 == 1
        || clean
            .iter()
            .any(|c| !(c.is_ascii_alphanumeric() || *c == b'+' || *c == b'/'))
    {
        return None;
    }
    Some(decode(&clean).into_iter().map(char::from).collect())
}

/// `btoa`: a string of characters up to U+00FF as base64; none when one
/// is above.
#[op2]
#[string]
pub fn op_hs_btoa(#[string] text: &str) -> Option<String> {
    let bytes: Option<Vec<u8>> = text.chars().map(|c| u8::try_from(c).ok()).collect();
    bytes.map(|bytes| STANDARD.encode(bytes))
}

#[op2]
#[buffer]
pub fn op_hs_hash(
    #[string] algorithm: &str,
    #[anybuffer] bytes: &[u8],
) -> Result<Vec<u8>, JsErrorBox> {
    Ok(match algorithm {
        "sha1" => sha1::Sha1::digest(bytes).to_vec(),
        "sha256" => sha2::Sha256::digest(bytes).to_vec(),
        "sha512" => sha2::Sha512::digest(bytes).to_vec(),
        "md5" => md5::Md5::digest(bytes).to_vec(),
        other => {
            return Err(JsErrorBox::generic(format!(
                "Digest method not supported: {other}"
            )));
        }
    })
}

#[op2]
#[buffer]
pub fn op_hs_random(#[smi] length: u32) -> Result<Vec<u8>, JsErrorBox> {
    let mut bytes = vec![0; length as usize];
    getrandom::fill(&mut bytes).map_err(|e| JsErrorBox::generic(e.to_string()))?;
    Ok(bytes)
}

/// A URL's parts in the order `URL_PARTS` of the server prelude names
/// them.
fn parts(url: &Url) -> Vec<String> {
    vec![
        quirks::href(url).to_string(),
        quirks::origin(url),
        quirks::protocol(url).to_string(),
        quirks::username(url).to_string(),
        quirks::password(url).to_string(),
        quirks::host(url).to_string(),
        quirks::hostname(url).to_string(),
        quirks::port(url).to_string(),
        quirks::pathname(url).to_string(),
        quirks::search(url).to_string(),
        quirks::hash(url).to_string(),
    ]
}

/// A URL parsed against an optional base; none when it does not parse.
#[op2]
#[serde]
pub fn op_hs_url_parse(
    #[string] href: &str,
    #[string] base: Option<String>,
) -> Option<Vec<String>> {
    let url = match base {
        Some(base) => Url::parse(&base).ok()?.join(href).ok()?,
        None => Url::parse(href).ok()?,
    };
    Some(parts(&url))
}

/// A URL with one part set as the URL standard's setter sets it; none
/// when `href` is set to what does not parse.
#[op2]
#[serde]
pub fn op_hs_url_set(
    #[string] href: &str,
    #[string] part: &str,
    #[string] value: &str,
) -> Option<Vec<String>> {
    let mut url = Url::parse(href).ok()?;
    match part {
        "href" => quirks::set_href(&mut url, value).ok()?,
        "protocol" => {
            let _ = quirks::set_protocol(&mut url, value);
        }
        "username" => {
            let _ = quirks::set_username(&mut url, value);
        }
        "password" => {
            let _ = quirks::set_password(&mut url, value);
        }
        "host" => {
            let _ = quirks::set_host(&mut url, value);
        }
        "hostname" => {
            let _ = quirks::set_hostname(&mut url, value);
        }
        "port" => {
            let _ = quirks::set_port(&mut url, value);
        }
        "pathname" => quirks::set_pathname(&mut url, value),
        "search" => quirks::set_search(&mut url, value),
        "hash" => quirks::set_hash(&mut url, value),
        _ => {}
    }
    Some(parts(&url))
}

#[op2]
#[serde]
pub fn op_hs_form_parse(#[string] text: &str) -> Vec<(String, String)> {
    form_urlencoded::parse(text.as_bytes())
        .into_owned()
        .collect()
}

#[op2]
#[string]
pub fn op_hs_form_serialize(#[serde] pairs: Vec<(String, String)>) -> String {
    form_urlencoded::Serializer::new(String::new())
        .extend_pairs(pairs)
        .finish()
}
