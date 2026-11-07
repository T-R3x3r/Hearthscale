//! The model type an ONNX file's metadata states. ONNX writes a model's
//! metadata entries after its graph, so they lie at the end of the file.

use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use anyhow::{Context, Result};

/// How many bytes at a file's end hold its metadata.
pub const TAIL: u64 = 64 * 1024;

/// The `model_type` entry that the end of an ONNX file states.
pub fn model_type(tail: &[u8]) -> Result<String> {
    // A metadata entry is a message of a key, field 1, and a value, field 2,
    // each written as its length and its bytes.
    const KEY: &[u8] = b"\x0a\x0amodel_type\x12";
    let start = tail
        .windows(KEY.len())
        .rposition(|window| window == KEY)
        .context("The ONNX file states no model type")?
        + KEY.len();
    let (length, read) =
        varint(&tail[start..]).context("The ONNX file's model type does not read")?;
    let value = tail
        .get(start + read..start + read + length)
        .context("The ONNX file's model type does not read")?;
    String::from_utf8(value.to_vec()).context("The ONNX file's model type is not text")
}

/// The model type that an ONNX file on disk states.
pub fn model_type_of(path: &Path) -> Result<String> {
    let mut file = std::fs::File::open(path)?;
    let size = file.metadata()?.len();
    file.seek(SeekFrom::Start(size.saturating_sub(TAIL)))?;
    let mut tail = Vec::new();
    file.read_to_end(&mut tail)?;
    model_type(&tail)
}

/// A protobuf varint, and how many bytes it takes.
fn varint(bytes: &[u8]) -> Option<(usize, usize)> {
    let mut value = 0;
    for (index, byte) in bytes.iter().take(4).enumerate() {
        value |= usize::from(byte & 0x7f) << (7 * index);
        if byte & 0x80 == 0 {
            return Some((value, index + 1));
        }
    }
    None
}
