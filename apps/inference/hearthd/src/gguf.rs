//! Reads what a GGUF file states about itself: its architecture, the
//! context length the weights support, the layer count a fractional GPU
//! offload is taken of, and the parameter count summed from its tensor
//! shapes.

use std::collections::BTreeSet;
use std::io::{BufReader, Read};
use std::path::{Path, PathBuf};

use anyhow::{bail, Context, Result};

pub struct GgufInfo {
    pub architecture: String,
    pub name: Option<String>,
    pub general_type: Option<String>,
    /// The kind of an adapter's weights, as `lora`; none for a model.
    pub adapter_type: Option<String>,
    pub file_type: Option<u32>,
    pub split_count: Option<u32>,
    pub split_no: Option<u32>,
    pub has_token_embeddings: bool,
    pub causal_attention: Option<bool>,
    pub classifier_outputs: Option<u32>,
    pub context_length: Option<u32>,
    pub rope_frequency_base: Option<f64>,
    pub tools: bool,
    pub reasoning: bool,
    /// The default chat template, which a request's thinking is read from.
    pub chat_template: Option<String>,
    /// The model's transformer blocks, which `--n-gpu-layers` counts.
    pub block_count: Option<u32>,
    /// The experts of a mixture-of-experts model; none for a dense one.
    pub expert_count: Option<u32>,
    pub pooling_type: Option<u32>,
    /// A speech model's encoder keeps a cache from one stretch of sound to
    /// the next, so the model transcribes sound as it comes.
    pub streams: bool,
    /// A speech model in `transcribe.cpp`'s layout.
    pub stt: bool,
    pub languages: Vec<String>,
    /// A speech model tells the language by itself, where its file says.
    pub detects: Option<bool>,
    /// A speech model writes English from another language, where its file
    /// says.
    pub translates: Option<bool>,
    /// A speech model's decoder favours the phrases a request names: an
    /// RNNT head, with the SentencePiece model it reads phrases with.
    pub boosts: bool,
    /// The speakers a diarization model tells apart.
    pub speakers: Option<u32>,
    pub draft_type: Option<&'static str>,
    pub draft_max_tokens: Option<u32>,
    pub mtp_sidecar: bool,
    pub params: u64,
    nextn_predict_layers: Option<u32>,
    draft_block_size: Option<u32>,
    sample_from_anchor: Option<bool>,
    tensor_blocks: BTreeSet<u32>,
    nextn_blocks: BTreeSet<u32>,
    markov_head: bool,
}

pub fn inspect(path: &Path) -> Result<GgufInfo> {
    let mut r = BufReader::new(std::fs::File::open(path)?);
    inspect_reader(&mut r, |_, _| {})
}

pub fn inspect_files(paths: &[PathBuf]) -> Result<GgufInfo> {
    let first = paths.first().context("No GGUF files selected")?;
    let mut combined = inspect(first)?;
    anyhow::ensure!(
        combined.split_count.unwrap_or(1) as usize == paths.len(),
        "The GGUF shard set is incomplete"
    );
    if paths.len() > 1 {
        anyhow::ensure!(
            combined.split_no == Some(0),
            "The first GGUF shard is missing"
        );
    }
    for (index, path) in paths.iter().enumerate().skip(1) {
        let shard = inspect(path)?;
        anyhow::ensure!(
            shard.split_count == combined.split_count && shard.split_no == Some(index as u32),
            "GGUF shard {} does not match the selected shard set",
            index + 1
        );
        anyhow::ensure!(
            shard.architecture.is_empty() || shard.architecture == combined.architecture,
            "GGUF shards have conflicting architectures"
        );
        check_shard_value(&combined.general_type, &shard.general_type, "model type")?;
        check_shard_value(&combined.file_type, &shard.file_type, "quantization")?;
        check_shard_value(
            &combined.context_length,
            &shard.context_length,
            "context length",
        )?;
        check_shard_value(
            &combined.rope_frequency_base,
            &shard.rope_frequency_base,
            "position encoding frequency",
        )?;
        check_shard_value(&combined.block_count, &shard.block_count, "block count")?;
        check_shard_value(&combined.expert_count, &shard.expert_count, "expert count")?;
        check_shard_value(&combined.pooling_type, &shard.pooling_type, "pooling type")?;
        check_shard_value(
            &combined.causal_attention,
            &shard.causal_attention,
            "causal attention",
        )?;
        check_shard_value(
            &combined.nextn_predict_layers,
            &shard.nextn_predict_layers,
            "MTP layer count",
        )?;
        check_shard_value(
            &combined.draft_block_size,
            &shard.draft_block_size,
            "draft block size",
        )?;
        check_shard_value(
            &combined.sample_from_anchor,
            &shard.sample_from_anchor,
            "draft anchor sampling",
        )?;
        if let Some(outputs) = shard.classifier_outputs {
            anyhow::ensure!(
                combined
                    .classifier_outputs
                    .is_none_or(|previous| previous == outputs),
                "GGUF shards have conflicting classifier output counts"
            );
            combined.classifier_outputs = Some(outputs);
        }
        combined.has_token_embeddings |= shard.has_token_embeddings;
        combined.tools |= shard.tools;
        combined.reasoning |= shard.reasoning;
        combined.chat_template = combined.chat_template.or(shard.chat_template);
        combined.markov_head |= shard.markov_head;
        combined.tensor_blocks.extend(shard.tensor_blocks);
        combined.nextn_blocks.extend(shard.nextn_blocks);
        combined.params = combined
            .params
            .checked_add(shard.params)
            .context("GGUF parameter count overflow")?;
    }
    describe_draft(&mut combined);
    Ok(combined)
}

fn check_shard_value<T: PartialEq>(first: &Option<T>, shard: &Option<T>, key: &str) -> Result<()> {
    anyhow::ensure!(
        shard.is_none() || shard == first,
        "GGUF shards have conflicting {key}"
    );
    Ok(())
}

fn describe_draft(info: &mut GgufInfo) {
    info.draft_type = match info.architecture.as_str() {
        "eagle3" => Some("draft-eagle3"),
        "dflash" if info.markov_head => Some("draft-dspark"),
        "dflash" => Some("draft-dflash"),
        _ if info
            .block_count
            .is_some_and(|count| count > 0 && info.nextn_blocks.contains(&(count - 1))) =>
        {
            Some("draft-mtp")
        }
        _ => None,
    };
    info.draft_max_tokens = info.draft_block_size.map(|size| {
        if info.draft_type == Some("draft-dspark") && info.sample_from_anchor.unwrap_or(true) {
            size
        } else {
            size.saturating_sub(1)
        }
    });
    info.mtp_sidecar = info.draft_type == Some("draft-mtp")
        && match (info.block_count, info.nextn_predict_layers) {
            (Some(total), Some(nextn)) if nextn > 0 && nextn <= total => {
                let first = total - nextn;
                info.tensor_blocks.len() == nextn as usize
                    && info
                        .tensor_blocks
                        .iter()
                        .all(|index| (first..total).contains(index))
            }
            _ => false,
        };
}

pub(crate) fn inspect_reader(
    r: &mut impl Read,
    mut tensor: impl FnMut(&str, &[u64]),
) -> Result<GgufInfo> {
    let mut magic = [0u8; 4];
    r.read_exact(&mut magic)?;
    if &magic != b"GGUF" {
        bail!("The file is not GGUF");
    }
    let version = u32_of(r)?;
    if version != 3 && version != 2 {
        bail!("GGUF version {version} is not read");
    }
    let n_tensors = u64_of(r)?;
    let n_kv = u64_of(r)?;
    anyhow::ensure!(
        n_tensors <= 1_000_000 && n_kv <= 1_000_000,
        "GGUF contains too many entries"
    );

    let mut architecture = String::new();
    let mut name = None;
    let mut general_type = None;
    let mut adapter_type = None;
    let mut file_type = None;
    let mut split_count = None;
    let mut split_no = None;
    let mut causal_attention = None;
    let mut nextn_predict_layers = None;
    let mut context_length = None;
    let mut rope_frequency_base = None;
    let mut tools = false;
    let mut reasoning = false;
    let mut chat_template = None;
    let mut block_count = None;
    let mut expert_count = None;
    let mut pooling_type = None;
    let mut draft_block_size = None;
    let mut sample_from_anchor = None;
    let mut streams = false;
    let mut stt = false;
    let mut languages = Vec::new();
    let mut detects = None;
    let mut translates = None;
    let mut speakers = None;
    let mut rnnt = false;
    let mut phrase_tokenizer = false;
    for _ in 0..n_kv {
        let key = string_of(r)?;
        let kind = u32_of(r)?;
        if key == "general.languages" && kind == 9 {
            languages = strings_of(r)?;
            continue;
        }
        let value = value_of(r, kind)?;
        if key == "tokenizer.chat_template" || key.starts_with("tokenizer.chat_template.") {
            if let Value::Str(template) = &value {
                let features = template_capabilities(template);
                tools |= features.0;
                reasoning |= features.1;
                if key == "tokenizer.chat_template" {
                    chat_template = Some(template.clone());
                }
            }
        } else if key == "general.architecture" {
            if let Value::Str(s) = &value {
                architecture = s.clone();
            }
        } else if key == "general.name" {
            if let Value::Str(value) = value {
                name = Some(value);
            }
        } else if key == "general.type" {
            if let Value::Str(value) = value {
                general_type = Some(value);
            }
        } else if key == "adapter.type" {
            if let Value::Str(value) = value {
                adapter_type = Some(value);
            }
        } else if key == "general.file_type" {
            if let Value::Int(value) = value {
                file_type = Some(u32::try_from(value).context("invalid GGUF file type")?);
            }
        } else if key == "split.count" {
            if let Value::Int(value) = value {
                split_count = Some(u32::try_from(value).context("invalid GGUF split count")?);
            }
        } else if key == "split.no" {
            if let Value::Int(value) = value {
                split_no = Some(u32::try_from(value).context("invalid GGUF split index")?);
            }
        } else if key.ends_with(".attention.causal") {
            if let Value::Int(value) = value {
                anyhow::ensure!(
                    (0..=1).contains(&value),
                    "invalid GGUF causal attention value"
                );
                causal_attention = Some(value != 0);
            }
        } else if key.ends_with(".nextn_predict_layers") {
            if let Value::Int(value) = value {
                nextn_predict_layers =
                    Some(u32::try_from(value).context("invalid GGUF MTP layer count")?);
            }
        } else if key.ends_with(".context_length") {
            context_length = match value {
                Value::Int(n) => Some(u32::try_from(n).context("invalid GGUF context length")?),
                _ => None,
            };
        } else if key.ends_with(".rope.freq_base") {
            rope_frequency_base = match value {
                Value::Float(value) if value.is_finite() && value > 0.0 => Some(value),
                Value::Int(value) if value > 0 => Some(value as f64),
                _ => None,
            };
        } else if key.ends_with(".block_count") {
            block_count = match value {
                Value::Int(n) => Some(u32::try_from(n).context("invalid GGUF block count")?),
                _ => None,
            };
        } else if key.ends_with(".expert_count") {
            expert_count = match value {
                Value::Int(n) => Some(u32::try_from(n).context("invalid GGUF expert count")?),
                _ => None,
            };
        } else if key == "dflash.block_size" {
            if let Value::Int(value) = value {
                draft_block_size = Some(u32::try_from(value).context("invalid draft block size")?);
            }
        } else if key == "dflash.sample_from_anchor" {
            if let Value::Int(value) = value {
                anyhow::ensure!(
                    (0..=1).contains(&value),
                    "invalid GGUF draft anchor sampling"
                );
                sample_from_anchor = Some(value != 0);
            }
        } else if key == "asr.encoder.cache_supported" || key == "stt.capability.streaming" {
            if let Value::Int(value) = value {
                streams = value != 0;
            }
        } else if key == "stt.capability.lang_detect" {
            if let Value::Int(value) = value {
                detects = Some(value != 0);
            }
        } else if key == "stt.capability.translate" {
            if let Value::Int(value) = value {
                translates = Some(value != 0);
            }
        } else if key == "stt.variant" {
            stt = true;
        } else if key == "sortformer.num_speakers" {
            if let Value::Int(value) = value {
                speakers = u32::try_from(value).ok();
            }
        } else if key == "asr.head_type" {
            if let Value::Str(value) = value {
                rnnt = value == "rnnt";
            }
        } else if key == "asr.tokenizer.spm_model" {
            if let Value::Str(value) = value {
                phrase_tokenizer = !value.is_empty();
            }
        } else if key.ends_with(".pooling_type") {
            pooling_type = match value {
                Value::Int(n) => Some(u32::try_from(n).context("invalid GGUF pooling type")?),
                _ => None,
            };
        }
    }

    let mut params = 0u64;
    let mut markov_head = false;
    let mut nextn_blocks = BTreeSet::new();
    let mut tensor_blocks = BTreeSet::new();
    let mut has_token_embeddings = false;
    let mut classifier_outputs = None;
    for _ in 0..n_tensors {
        let name = string_of(r)?;
        // A video model's GGUF keeps its patch embedding's five
        // dimensions, which its runtime folds into ggml's four.
        let n_dims = u32_of(r)? as usize;
        anyhow::ensure!((1..=5).contains(&n_dims), "Invalid GGUF tensor dimensions");
        let mut dimensions = [0; 5];
        let mut count = 1u64;
        for dimension in &mut dimensions[..n_dims] {
            *dimension = u64_of(r)?;
            count = count.saturating_mul(*dimension);
        }
        u32_of(r)?;
        u64_of(r)?;
        tensor(&name, &dimensions[..n_dims]);
        has_token_embeddings |= name == "token_embd.weight";
        if name == "cls.output.weight" {
            anyhow::ensure!(n_dims == 2, "Invalid GGUF classifier tensor dimensions");
            classifier_outputs =
                Some(u32::try_from(dimensions[1]).context("invalid GGUF classifier output count")?);
        }
        if let Some(index) = name
            .strip_prefix("blk.")
            .and_then(|tail| tail.split('.').next())
            .and_then(|index| index.parse::<u32>().ok())
        {
            tensor_blocks.insert(index);
            if name == format!("blk.{index}.nextn.eh_proj.weight") {
                nextn_blocks.insert(index);
            }
        }
        markov_head |= name == "markov_w1.weight";
        params = params.saturating_add(count);
    }
    let mut info = GgufInfo {
        architecture,
        name,
        general_type,
        adapter_type,
        file_type,
        split_count,
        split_no,
        has_token_embeddings,
        causal_attention,
        classifier_outputs,
        context_length,
        rope_frequency_base,
        tools,
        reasoning,
        chat_template,
        block_count,
        expert_count,
        pooling_type,
        streams,
        stt,
        languages,
        detects,
        translates,
        boosts: rnnt && phrase_tokenizer,
        speakers,
        draft_type: None,
        draft_max_tokens: None,
        mtp_sidecar: false,
        params,
        nextn_predict_layers,
        draft_block_size,
        sample_from_anchor,
        tensor_blocks,
        nextn_blocks,
        markov_head,
    };
    describe_draft(&mut info);
    Ok(info)
}

pub fn template_capabilities(template: &str) -> (bool, bool) {
    let template = template.to_lowercase();
    (
        ["tool_calls", "tool_call", "tools", "[available_tools]"]
            .iter()
            .any(|mark| template.contains(mark)),
        [
            "<think>",
            "</think>",
            "enable_thinking",
            "reasoning_content",
            "<|analysis|>",
            "<|channel|>analysis",
        ]
        .iter()
        .any(|mark| template.contains(mark)),
    )
}

pub fn quantization(file_type: Option<u32>) -> Option<&'static str> {
    Some(match file_type? {
        0 => "F32",
        1 => "F16",
        2 => "Q4_0",
        3 => "Q4_1",
        7 => "Q8_0",
        8 => "Q5_0",
        9 => "Q5_1",
        10 => "Q2_K",
        11 => "Q3_K_S",
        12 => "Q3_K_M",
        13 => "Q3_K_L",
        14 => "Q4_K_S",
        15 => "Q4_K_M",
        16 => "Q5_K_S",
        17 => "Q5_K_M",
        18 => "Q6_K",
        19 => "IQ2_XXS",
        20 => "IQ2_XS",
        21 => "Q2_K_S",
        22 => "IQ3_XS",
        23 => "IQ3_XXS",
        24 => "IQ1_S",
        25 => "IQ4_NL",
        26 => "IQ3_S",
        27 => "IQ3_M",
        28 => "IQ2_S",
        29 => "IQ2_M",
        30 => "IQ4_XS",
        31 => "IQ1_M",
        32 => "BF16",
        36 => "TQ1_0",
        37 => "TQ2_0",
        38 => "MXFP4_MOE",
        39 => "NVFP4",
        40 => "Q1_0",
        41 => "Q2_0",
        _ => return None,
    })
}

/// Walks a GGUF's tensor directory: `each` takes every tensor's name and
/// its dimensions, innermost first.
pub(crate) fn tensors(reader: &mut impl Read, each: impl FnMut(&str, &[u64])) -> Result<()> {
    inspect_reader(reader, each).map(|_| ())
}

/// What a GGUF's metadata states ahead of its tensor directory: its
/// architecture, and the audio.cpp model spec where it carries one, as
/// JSON text.
pub(crate) struct Header {
    pub architecture: String,
    pub spec: Option<String>,
}

/// Reads the metadata only as far as the architecture and, for an
/// audio.cpp GGUF, its model spec.
pub(crate) fn header(bytes: &[u8]) -> Result<Header> {
    let r = &mut std::io::Cursor::new(bytes);
    let mut magic = [0u8; 4];
    r.read_exact(&mut magic)?;
    if &magic != b"GGUF" {
        bail!("The file is not GGUF");
    }
    let version = u32_of(r)?;
    if version != 3 && version != 2 {
        bail!("GGUF version {version} is not read");
    }
    u64_of(r)?;
    let n_kv = u64_of(r)?;
    let mut architecture = None;
    let mut spec = None;
    for _ in 0..n_kv {
        let key = string_of(r)?;
        let kind = u32_of(r)?;
        match (key.as_str(), value_of(r, kind)?) {
            ("general.architecture", Value::Str(value)) => architecture = Some(value),
            ("audiocpp.model_spec.json", Value::Str(value)) => spec = Some(value),
            _ => {}
        }
        let known = architecture
            .as_deref()
            .is_some_and(|value| value != crate::audiocpp::ARCHITECTURE || spec.is_some());
        if known {
            break;
        }
    }
    Ok(Header {
        architecture: architecture.unwrap_or_default(),
        spec,
    })
}

/// A file an audio.cpp GGUF embeds in its metadata, by its name; none
/// where the GGUF embeds no file of that name.
pub(crate) fn embedded(path: &Path, wanted: &str) -> Result<Option<Vec<u8>>> {
    use std::io::{Seek, SeekFrom};
    let mut r = BufReader::new(std::fs::File::open(path)?);
    let mut magic = [0u8; 4];
    r.read_exact(&mut magic)?;
    if &magic != b"GGUF" {
        bail!("The file is not GGUF");
    }
    let version = u32_of(&mut r)?;
    if version != 3 && version != 2 {
        bail!("GGUF version {version} is not read");
    }
    u64_of(&mut r)?;
    let n_kv = u64_of(&mut r)?;
    let mut names: Option<Vec<String>> = None;
    let mut offsets: Option<Vec<u64>> = None;
    let mut data = None;
    for _ in 0..n_kv {
        if names.is_some() && offsets.is_some() && data.is_some() {
            break;
        }
        let key = string_of(&mut r)?;
        let kind = u32_of(&mut r)?;
        match key.as_str() {
            "audiocpp.embedded_files.names"
            | "audiocpp.embedded_files.offsets"
            | "audiocpp.embedded_files.data"
                if kind == 9 =>
            {
                let item = u32_of(&mut r)?;
                let n = u64_of(&mut r)?;
                match (key.as_str(), item) {
                    ("audiocpp.embedded_files.names", 8) => {
                        anyhow::ensure!(n <= 1_000_000, "Oversized GGUF metadata array");
                        names = Some((0..n).map(|_| string_of(&mut r)).collect::<Result<_>>()?);
                    }
                    ("audiocpp.embedded_files.offsets", 10) => {
                        anyhow::ensure!(n <= 1_000_000, "Oversized GGUF metadata array");
                        offsets = Some((0..n).map(|_| u64_of(&mut r)).collect::<Result<_>>()?);
                    }
                    ("audiocpp.embedded_files.data", 0) => {
                        data = Some(r.stream_position()?);
                        r.seek_relative(i64::try_from(n).context("embedded data size")?)?;
                    }
                    _ => bail!("The GGUF's embedded files are not in the form audio.cpp writes"),
                }
            }
            _ => {
                value_of(&mut r, kind)?;
            }
        }
    }
    let (Some(names), Some(offsets), Some(data)) = (names, offsets, data) else {
        return Ok(None);
    };
    let Some(index) = names.iter().position(|name| name == wanted) else {
        return Ok(None);
    };
    let (Some(&start), Some(&end)) = (offsets.get(index), offsets.get(index + 1)) else {
        bail!("The GGUF's embedded files list no end for {wanted}");
    };
    anyhow::ensure!(
        start <= end && end - start <= 16 * 1024 * 1024,
        "The GGUF's embedded {wanted} is not a file of up to 16 MiB"
    );
    r.seek(SeekFrom::Start(data + start))?;
    let mut bytes = vec![0u8; usize::try_from(end - start).context("embedded file size")?];
    r.read_exact(&mut bytes)?;
    Ok(Some(bytes))
}

enum Value {
    Int(i64),
    Float(f64),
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
        6 => Value::Float(f64::from(f32::from_le_bytes(bytes_of::<4>(r)?))),
        8 => Value::Str(string_of(r)?),
        9 => {
            let kind = u32_of(r)?;
            let n = u64_of(r)?;
            anyhow::ensure!(
                kind != 9 && n <= 1_000_000,
                "Invalid or oversized GGUF metadata array"
            );
            for _ in 0..n {
                value_of(r, kind)?;
            }
            Value::Other
        }
        10 => Value::Int(u64::from_le_bytes(bytes_of::<8>(r)?) as i64),
        11 => Value::Int(i64::from_le_bytes(bytes_of::<8>(r)?)),
        12 => Value::Float(f64::from_le_bytes(bytes_of::<8>(r)?)),
        other => bail!("GGUF value type {other} is not read"),
    })
}

/// The strings of an array value, and nothing for an array of another kind.
fn strings_of(r: &mut impl Read) -> Result<Vec<String>> {
    let kind = u32_of(r)?;
    let n = u64_of(r)?;
    anyhow::ensure!(
        kind != 9 && n <= 1_000_000,
        "Invalid or oversized GGUF metadata array"
    );
    let mut strings = Vec::new();
    for _ in 0..n {
        if let Value::Str(text) = value_of(r, kind)? {
            strings.push(text);
        }
    }
    Ok(strings)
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
    anyhow::ensure!(len <= 16 * 1024 * 1024, "GGUF string exceeds 16 MiB");
    let mut buf = vec![0u8; usize::try_from(len).context("string length")?];
    r.read_exact(&mut buf)?;
    Ok(String::from_utf8_lossy(&buf).into_owned())
}
