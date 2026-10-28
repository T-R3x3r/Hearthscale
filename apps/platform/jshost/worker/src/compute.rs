//! The ops that are pure computation and touch neither a file nor the
//! network: UTF-8, base64, hashes, random bytes, WHATWG URL parsing over
//! the `url` crate, and the decoders of the WHATWG encodings over
//! `encoding_rs`. An op that makes bytes the code keeps writes them
//! into a buffer the code made, so the isolate's cap on array buffers
//! counts them.

use base64::Engine;
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use std::collections::HashMap;

use deno_core::{OpState, op2, v8};
use deno_error::JsErrorBox;
use encoding_rs::{DecoderResult, Encoding};
use sha2::Digest;
use url::{Url, form_urlencoded, quirks};

fn string_of<'s>(text: v8::Local<'s, v8::Value>) -> Result<v8::Local<'s, v8::String>, JsErrorBox> {
    v8::Local::<v8::String>::try_from(text).map_err(|_| JsErrorBox::type_error("Invalid argument"))
}

/// The bytes a string takes as UTF-8, a lone surrogate as U+FFFD.
#[op2(fast)]
pub fn op_hs_utf8_length<'s, 'i>(
    scope: &mut v8::PinScope<'s, 'i>,
    text: v8::Local<'s, v8::Value>,
) -> Result<u32, JsErrorBox> {
    let length = string_of(text)?.utf8_length(scope);
    u32::try_from(length).map_err(|_| JsErrorBox::range_error("the string is too long"))
}

/// Writes a string as UTF-8 into `out`, a lone surrogate as U+FFFD;
/// answers the bytes written.
#[op2(fast)]
pub fn op_hs_utf8_write<'s, 'i>(
    scope: &mut v8::PinScope<'s, 'i>,
    text: v8::Local<'s, v8::Value>,
    #[buffer] out: &mut [u8],
) -> Result<u32, JsErrorBox> {
    let written =
        string_of(text)?.write_utf8_v2(scope, out, v8::WriteFlags::kReplaceInvalidUtf8, None);
    u32::try_from(written).map_err(|_| JsErrorBox::range_error("the string is too long"))
}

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
/// characters are skipped, and the first `=` ends the value. Each byte
/// goes to `put`.
fn decode(text: &[u8], mut put: impl FnMut(u8)) {
    let mut value = 0u32;
    let mut bits = 0;
    for &c in text.iter().take_while(|c| **c != b'=') {
        let Some(d) = digit(c) else { continue };
        value = (value << 6) | d;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            put((value >> bits) as u8);
            value &= (1 << bits) - 1;
        }
    }
}

/// Writes base64 as bytes into `out`, which holds at least three bytes for
/// each four characters before the first `=`; answers the bytes written.
#[op2(fast)]
pub fn op_hs_base64_decode(#[string] text: &str, #[buffer] out: &mut [u8]) -> u32 {
    let mut written = 0;
    decode(text.as_bytes(), |byte| {
        if let Some(slot) = out.get_mut(written) {
            *slot = byte;
            written += 1;
        }
    });
    u32::try_from(written).unwrap_or(u32::MAX)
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
    let mut decoded = String::with_capacity(clean.len() * 3 / 4);
    decode(&clean, |byte| decoded.push(char::from(byte)));
    Some(decoded)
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
        "sha384" => sha2::Sha384::digest(bytes).to_vec(),
        "sha512" => sha2::Sha512::digest(bytes).to_vec(),
        "md5" => md5::Md5::digest(bytes).to_vec(),
        other => {
            return Err(JsErrorBox::generic(format!(
                "Digest method not supported: {other}"
            )));
        }
    })
}

/// Fills `out` with random bytes.
#[op2(fast)]
pub fn op_hs_random_fill(#[buffer] out: &mut [u8]) -> Result<(), JsErrorBox> {
    getrandom::fill(out).map_err(|e| JsErrorBox::generic(e.to_string()))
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

/// The decoders of an isolate's `TextDecoder`s, by the number each one
/// holds: a decoder keeps its state between the parts of a stream.
#[derive(Default)]
pub struct Decoders {
    next: u32,
    held: HashMap<u32, Held>,
}

struct Held {
    encoding: &'static Encoding,
    ignore_bom: bool,
    decoder: encoding_rs::Decoder,
}

fn decoder_of(encoding: &'static Encoding, ignore_bom: bool) -> encoding_rs::Decoder {
    if ignore_bom {
        encoding.new_decoder_without_bom_handling()
    } else {
        encoding.new_decoder_with_bom_removal()
    }
}

/// The WHATWG name of the encoding a label names; empty for a label that
/// names none a decoder may take.
#[op2]
#[string]
pub fn op_hs_encoding_name(#[string] label: &str) -> String {
    Encoding::for_label_no_replacement(label.trim().as_bytes())
        .map(|encoding| encoding.name().to_ascii_lowercase())
        .unwrap_or_default()
}

/// A new decoder of an encoding a WHATWG name names; answers its number.
#[op2(fast)]
pub fn op_hs_decoder_new(
    state: &mut OpState,
    #[string] name: &str,
    ignore_bom: bool,
) -> Result<u32, JsErrorBox> {
    let encoding = Encoding::for_label_no_replacement(name.as_bytes())
        .ok_or_else(|| JsErrorBox::range_error(format!("no encoding is named {name}")))?;
    let decoders = state.borrow_mut::<Decoders>();
    let id = decoders.next;
    decoders.next += 1;
    decoders.held.insert(
        id,
        Held {
            encoding,
            ignore_bom,
            decoder: decoder_of(encoding, ignore_bom),
        },
    );
    Ok(id)
}

/// The text of a part of a decoder's bytes. A part with `stream` keeps an
/// unfinished sequence for the next part; a part without it ends the
/// stream, and the decoder starts again. With `fatal`, malformed bytes
/// fail the part instead of becoming U+FFFD.
#[op2]
#[string]
pub fn op_hs_decoder_decode(
    state: &mut OpState,
    id: u32,
    #[anybuffer] bytes: &[u8],
    stream: bool,
    fatal: bool,
) -> Result<String, JsErrorBox> {
    let held = state
        .borrow_mut::<Decoders>()
        .held
        .get_mut(&id)
        .ok_or_else(|| JsErrorBox::type_error("the decoder is closed"))?;
    let last = !stream;
    let room = held
        .decoder
        .max_utf8_buffer_length(bytes.len())
        .ok_or_else(|| JsErrorBox::range_error("the bytes are too many to decode"))?;
    // The longest text the bytes can make, so one call decodes them all.
    let mut text = String::with_capacity(room);
    let malformed = if fatal {
        let (result, _) = held
            .decoder
            .decode_to_string_without_replacement(bytes, &mut text, last);
        matches!(result, DecoderResult::Malformed(..))
    } else {
        let _ = held.decoder.decode_to_string(bytes, &mut text, last);
        false
    };
    if last || malformed {
        held.decoder = decoder_of(held.encoding, held.ignore_bom);
    }
    if malformed {
        return Err(JsErrorBox::type_error(format!(
            "The encoded data was not valid for encoding {}",
            held.encoding.name().to_ascii_lowercase()
        )));
    }
    Ok(text)
}

/// Ends a decoder whose `TextDecoder` is gone.
#[op2(fast)]
pub fn op_hs_decoder_drop(state: &mut OpState, id: u32) {
    state.borrow_mut::<Decoders>().held.remove(&id);
}
