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
    pub tools: bool,
    pub reasoning: bool,
    /// The model's transformer blocks, which `--n-gpu-layers` counts.
    pub block_count: Option<u32>,
    /// The experts of a mixture-of-experts model; none for a dense one.
    pub expert_count: Option<u32>,
    pub pooling_type: Option<u32>,
    /// A speech model's encoder keeps a cache from one stretch of sound to
    /// the next, so the model transcribes sound as it comes.
    pub streams: bool,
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

fn inspect_reader(r: &mut impl Read, mut tensor: impl FnMut(&str, &[u64])) -> Result<GgufInfo> {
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
    let mut tools = false;
    let mut reasoning = false;
    let mut block_count = None;
    let mut expert_count = None;
    let mut pooling_type = None;
    let mut draft_block_size = None;
    let mut sample_from_anchor = None;
    let mut streams = false;
    let mut speakers = None;
    let mut rnnt = false;
    let mut phrase_tokenizer = false;
    for _ in 0..n_kv {
        let key = string_of(r)?;
        let kind = u32_of(r)?;
        let value = value_of(r, kind)?;
        if key == "tokenizer.chat_template" || key.starts_with("tokenizer.chat_template.") {
            if let Value::Str(template) = &value {
                let features = template_capabilities(template);
                tools |= features.0;
                reasoning |= features.1;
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
        } else if key == "asr.encoder.cache_supported" {
            if let Value::Int(value) = value {
                streams = value != 0;
            }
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
        let n_dims = u32_of(r)? as usize;
        anyhow::ensure!((1..=4).contains(&n_dims), "Invalid GGUF tensor dimensions");
        let mut dimensions = [0; 4];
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
        tools,
        reasoning,
        block_count,
        expert_count,
        pooling_type,
        streams,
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

/// The tensor layouts stable-diffusion.cpp loads: one complete checkpoint,
/// or diffusion weights that load beside separately supplied companions.
#[derive(Clone, Copy, PartialEq)]
pub(crate) enum ImageLayout {
    Complete,
    Flux,
    Flux2,
    Sd3,
    QwenImage,
}

impl ImageLayout {
    /// The companion roles the layout loads beside its diffusion weights,
    /// in sd-cli's vocabulary.
    pub(crate) fn companions(self) -> &'static [&'static str] {
        match self {
            ImageLayout::Complete => &[],
            ImageLayout::Flux => &["vae", "clip_l", "t5xxl"],
            ImageLayout::Flux2 => &["vae", "llm"],
            ImageLayout::Sd3 => &["vae", "clip_l", "clip_g", "t5xxl"],
            ImageLayout::QwenImage => &["vae", "llm"],
        }
    }
}

/// Reads the tensor directory only. Component signatures match sd.cpp's
/// model loader; filenames and optional architecture metadata do not
/// distinguish complete checkpoints from diffusion-only weights.
pub(crate) fn image_layout(bytes: &[u8]) -> Result<ImageLayout> {
    image_layout_reader(&mut std::io::Cursor::new(bytes))
}

pub(crate) fn image_layout_file(path: &Path) -> Result<ImageLayout> {
    image_layout_reader(&mut BufReader::new(std::fs::File::open(path)?))
}

fn image_layout_reader(reader: &mut impl Read) -> Result<ImageLayout> {
    let mut input_channels = None;
    let mut clip_width = None;
    let mut cross_attention_width = None;
    let mut second_clip = false;
    let mut vae = false;
    let mut flux = false;
    let mut flux2 = false;
    let mut sd3 = false;
    let mut qwen_text = false;
    let mut qwen_modulation = false;
    let mut qwen_last_block = false;
    let mut flux_input = None;
    let mut flux_context = None;
    inspect_reader(reader, |name, dimensions| {
        if matches!(
            name,
            "model.diffusion_model.input_blocks.0.0.weight" | "unet.conv_in.weight"
        ) {
            input_channels = dimensions.get(2).copied();
        }
        if matches!(name,
            "cond_stage_model.transformer.text_model.embeddings.token_embedding.weight" |
            "cond_stage_model.model.token_embedding.weight" |
            "text_model.embeddings.token_embedding.weight" |
            "te.text_model.embeddings.token_embedding.weight" |
            "conditioner.embedders.0.model.token_embedding.weight" |
            "conditioner.embedders.0.transformer.text_model.embeddings.token_embedding.weight"
        ) {
            clip_width = dimensions.first().copied();
        }
        second_clip |= name.starts_with("conditioner.embedders.1.")
            || name.starts_with("cond_stage_model.1.")
            || name.starts_with("te.1.");
        vae |= matches!(
            name,
            "first_stage_model.decoder.conv_in.weight" | "vae.decoder.conv_in.weight"
        );
        let diffusion = name.strip_prefix("model.diffusion_model.").unwrap_or(name);
        if name.ends_with(".attn2.to_k.weight")
            && (name.starts_with("model.diffusion_model.") || name.starts_with("unet."))
        {
            cross_attention_width = dimensions.first().copied();
        }
        qwen_text |= diffusion == "txt_in.in_layer.weight" && dimensions.first() == Some(&4096);
        qwen_modulation |= diffusion == "modulation.1.weight";
        qwen_last_block |= diffusion.starts_with("transformer_blocks.31.");
        flux |= diffusion.starts_with("double_blocks.")
            || diffusion.starts_with("single_transformer_blocks.");
        flux2 |= diffusion == "double_stream_modulation_img.lin.weight";
        sd3 |= diffusion.starts_with("joint_blocks.");
        if diffusion == "img_in.weight" {
            flux_input = dimensions.first().copied();
        }
        if matches!(diffusion, "txt_in.weight" | "context_embedder.weight") {
            flux_context = dimensions.first().copied();
        }
    })?;
    let complete_encoder = match cross_attention_width {
        Some(768 | 1024) => clip_width == cross_attention_width,
        Some(2048) => clip_width == Some(768) && second_clip,
        _ => false,
    };
    if input_channels == Some(4) && vae && complete_encoder {
        return Ok(ImageLayout::Complete);
    }
    if sd3 && !vae && clip_width.is_none() && !second_clip {
        return Ok(ImageLayout::Sd3);
    }
    if qwen_text && qwen_modulation && qwen_last_block && flux_input == Some(64) {
        return Ok(ImageLayout::QwenImage);
    }
    if flux
        && !flux2
        && flux_input == Some(64)
        && flux_context == Some(4096)
        && !vae
        && clip_width.is_none()
        && !second_clip
    {
        return Ok(ImageLayout::Flux);
    }
    if flux && flux2 && flux_input == Some(128) && !vae && clip_width.is_none() && !second_clip {
        return Ok(ImageLayout::Flux2);
    }
    bail!("GGUF tensor layout is not a complete SD1/SD2/SDXL text-to-image checkpoint or supported separate Flux/Flux.2/SD3/Qwen Image model. Required components cannot be determined safely")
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
    anyhow::ensure!(len <= 16 * 1024 * 1024, "GGUF string exceeds 16 MiB");
    let mut buf = vec![0u8; usize::try_from(len).context("string length")?];
    r.read_exact(&mut buf)?;
    Ok(String::from_utf8_lossy(&buf).into_owned())
}
