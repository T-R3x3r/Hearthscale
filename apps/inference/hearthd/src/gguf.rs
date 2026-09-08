//! Reads what a GGUF file states about itself: its architecture, the
//! context length the weights support, the layer count a fractional GPU
//! offload is taken of, and the parameter count summed from its tensor
//! shapes.

use std::io::{BufReader, Read};
use std::path::Path;

use anyhow::{bail, Context, Result};

pub struct GgufInfo {
    pub architecture: String,
    pub context_length: Option<u32>,
    /// The model's transformer blocks, which `--n-gpu-layers` counts.
    pub block_count: Option<u32>,
    pub params: u64,
}

pub fn inspect(path: &Path) -> Result<GgufInfo> {
    let mut r = BufReader::new(std::fs::File::open(path)?);
    let mut magic = [0u8; 4];
    r.read_exact(&mut magic)?;
    if &magic != b"GGUF" {
        bail!("{} is not a GGUF file", path.display());
    }
    let version = u32_of(&mut r)?;
    if version != 3 && version != 2 {
        bail!("GGUF version {version} is not read");
    }
    let n_tensors = u64_of(&mut r)?;
    let n_kv = u64_of(&mut r)?;

    let mut architecture = String::new();
    let mut context_length = None;
    let mut block_count = None;
    for _ in 0..n_kv {
        let key = string_of(&mut r)?;
        let kind = u32_of(&mut r)?;
        let value = value_of(&mut r, kind)?;
        if key == "general.architecture" {
            if let Value::Str(s) = &value {
                architecture = s.clone();
            }
        } else if key.ends_with(".context_length") {
            context_length = match value {
                Value::Int(n) => Some(n as u32),
                _ => None,
            };
        } else if key.ends_with(".block_count") {
            block_count = match value {
                Value::Int(n) => Some(n as u32),
                _ => None,
            };
        }
    }

    let mut params = 0u64;
    for _ in 0..n_tensors {
        string_of(&mut r)?;
        let n_dims = u32_of(&mut r)?;
        let mut count = 1u64;
        for _ in 0..n_dims {
            count = count.saturating_mul(u64_of(&mut r)?);
        }
        u32_of(&mut r)?;
        u64_of(&mut r)?;
        params = params.saturating_add(count);
    }
    Ok(GgufInfo {
        architecture,
        context_length,
        block_count,
        params,
    })
}

enum Value {
    Int(i64),
    Str(String),
    Other,
}

fn value_of(r: &mut impl Read, kind: u32) -> Result<Value> {
    Ok(match kind {
        0 | 1 | 7 => Value::Int(i64::from(bytes_of::<1>(r)?[0])),
        2 => Value::Int(i64::from(u16::from_le_bytes(bytes_of::<2>(r)?))),
        3 => Value::Int(i64::from(i16::from_le_bytes(bytes_of::<2>(r)?))),
        4 => Value::Int(i64::from(u32::from_le_bytes(bytes_of::<4>(r)?))),
        5 => Value::Int(i64::from(i32::from_le_bytes(bytes_of::<4>(r)?))),
        6 => {
            bytes_of::<4>(r)?;
            Value::Other
        }
        8 => Value::Str(string_of(r)?),
        9 => {
            let kind = u32_of(r)?;
            let n = u64_of(r)?;
            for _ in 0..n {
                value_of(r, kind)?;
            }
            Value::Other
        }
        10 => Value::Int(u64::from_le_bytes(bytes_of::<8>(r)?) as i64),
        11 => Value::Int(i64::from_le_bytes(bytes_of::<8>(r)?)),
        12 => {
            bytes_of::<8>(r)?;
            Value::Other
        }
        other => bail!("GGUF value type {other} is not read"),
    })
}

fn bytes_of<const N: usize>(r: &mut impl Read) -> Result<[u8; N]> {
    let mut buf = [0u8; N];
    r.read_exact(&mut buf)?;
    Ok(buf)
}

fn u32_of(r: &mut impl Read) -> Result<u32> {
    Ok(u32::from_le_bytes(bytes_of::<4>(r)?))
}

fn u64_of(r: &mut impl Read) -> Result<u64> {
    Ok(u64::from_le_bytes(bytes_of::<8>(r)?))
}

fn string_of(r: &mut impl Read) -> Result<String> {
    let len = u64_of(r)?;
    let mut buf = vec![0u8; usize::try_from(len).context("string length")?];
    r.read_exact(&mut buf)?;
    Ok(String::from_utf8_lossy(&buf).into_owned())
}
