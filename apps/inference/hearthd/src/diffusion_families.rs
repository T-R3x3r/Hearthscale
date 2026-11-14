//! The model families stable-diffusion.cpp draws pictures and makes video
//! with, told apart by the tensor layout of a weights file as its model
//! loader tells them apart, never by a file's or a repository's name; two
//! families that share one network are told apart by their VAE. A family
//! names the companion files it loads beside its diffusion weights, in
//! sd-cli's vocabulary, the size, steps and guidance its models start
//! from, and for video what a clip of it is. A family the Server does not
//! run is named in the words of its refusal.
//!
//! The layout is read from the tensor directory of a GGUF file or the
//! header of a safetensors file, each tensor's dimensions innermost first,
//! as GGUF and the model loader state them.

use std::collections::HashMap;
use std::io::Read;
use std::path::Path;

use anyhow::{bail, Context, Result};

use crate::model_settings::{ImageConfig, VideoConfig};

/// One model family the Server runs.
#[derive(Debug, PartialEq)]
pub struct Family {
    pub name: &'static str,
    /// The companion roles it loads beside its diffusion weights; none for
    /// a checkpoint that holds every part.
    pub companions: &'static [&'static str],
    /// The companion roles it loads where a pull names a file for them:
    /// the vision part of its language model encoder, through which it
    /// reads reference pictures, which a GGUF encoder does not hold.
    pub offers: &'static [&'static str],
    width: u32,
    height: u32,
    steps: u32,
    guidance: f64,
    /// The noise levels the family samples at, as sd-cli's `--sigmas`
    /// takes them, which set its steps.
    pub sigmas: Option<&'static str>,
    /// What a clip of a family that makes video is.
    pub clip: Option<Clip>,
}

/// What a video family makes, by the rules of the runtime's video pipeline.
#[derive(Debug, PartialEq)]
pub struct Clip {
    /// A frame's width and height are multiples of this: the factor the
    /// family's VAE and diffusion network scale a side by.
    pub side_step: u32,
    /// The fewest frames, and how many more a longer clip has: the runtime
    /// compresses frames by the family's temporal factor.
    pub fewest_frames: u32,
    pub frame_step: u32,
    frames: u32,
    frame_rate: u32,
    /// The family's network makes this one frame rate, whatever is asked.
    pub rate_fixed: bool,
    /// Whether a job can start from a picture and end on one.
    pub starts: bool,
    pub ends: bool,
}

impl Clip {
    /// Every length of a clip the family makes, up to `most` frames.
    pub fn lengths(&self, most: u32) -> Vec<u32> {
        (self.fewest_frames..=most)
            .step_by(self.frame_step as usize)
            .collect()
    }
}

impl Family {
    /// Whether one file holds every part the family loads.
    pub fn complete(&self) -> bool {
        self.companions.is_empty()
    }

    /// The role of a model of the family.
    pub fn role(&self) -> &'static str {
        if self.clip.is_some() {
            "video"
        } else {
            "image"
        }
    }

    /// The image settings the family's models start from.
    pub fn settings(&self) -> ImageConfig {
        ImageConfig {
            width: Some(self.width),
            height: Some(self.height),
            steps: Some(self.steps),
            cfg_scale: Some(self.guidance),
            ..Default::default()
        }
    }

    /// The length and frame rate the family's video models start from.
    pub fn video_settings(&self) -> VideoConfig {
        self.clip
            .as_ref()
            .map_or_else(VideoConfig::default, |clip| VideoConfig {
                frames: Some(clip.frames),
                frame_rate: Some(clip.frame_rate),
            })
    }
}

const fn family(
    name: &'static str,
    companions: &'static [&'static str],
    (width, height): (u32, u32),
    steps: u32,
    guidance: f64,
) -> Family {
    Family {
        name,
        companions,
        offers: &[],
        width,
        height,
        steps,
        guidance,
        sigmas: None,
        clip: None,
    }
}

/// A family whose encoder reads its reference pictures.
const fn sees(family: Family) -> Family {
    Family {
        offers: &["llm_vision"],
        ..family
    }
}

/// A family that makes video, starting from a frame size and a length its
/// clip takes.
const fn makes(clip: Clip, family: Family) -> Family {
    assert!(
        family.width.is_multiple_of(clip.side_step)
            && family.height.is_multiple_of(clip.side_step)
            && (clip.frames - clip.fewest_frames).is_multiple_of(clip.frame_step),
        "a video family starts from a frame size and a length its clip takes"
    );
    Family {
        clip: Some(clip),
        ..family
    }
}

/// The frames of the families that compress time by four: a first frame,
/// then four to each latent frame.
const fn by_four(side_step: u32, frame_rate: u32, starts: bool, ends: bool) -> Clip {
    Clip {
        side_step,
        fewest_frames: 5,
        frame_step: 4,
        frames: 33,
        frame_rate,
        rate_fixed: false,
        starts,
        ends,
    }
}

const SQUARE: (u32, u32) = (1024, 1024);
const VAE_LLM: &[&str] = &["vae", "llm"];

// The steps and guidance of a family whose releases share one layout but
// draw with different values, a distilled release beside its base, are
// the ones every release draws a sound picture with: guidance 1, which a
// distilled release needs and a base release draws with, and the base
// release's steps.
const SD1: Family = family("Stable Diffusion 1.x", &[], (512, 512), 20, 7.5);
const SDXS: Family = family("SDXS", &[], (512, 512), 1, 1.0);
const SD2: Family = family("Stable Diffusion 2.x", &[], (768, 768), 20, 7.5);
const SDXL: Family = family("Stable Diffusion XL", &[], SQUARE, 20, 5.0);
const SD3: Family = family(
    "Stable Diffusion 3",
    &["vae", "clip_l", "clip_g", "t5xxl"],
    SQUARE,
    20,
    4.5,
);
const FLUX_GUIDED: Family = family("FLUX.1", &["vae", "clip_l", "t5xxl"], SQUARE, 20, 1.0);
const FLUX: Family = family("FLUX.1", &["vae", "clip_l", "t5xxl"], SQUARE, 4, 1.0);
const CHROMA: Family = family("Chroma", &["vae", "t5xxl"], SQUARE, 20, 3.0);
const CHROMA_RADIANCE: Family = family("Chroma Radiance", &["t5xxl"], SQUARE, 20, 3.5);
const OVIS: Family = family("Ovis-Image", VAE_LLM, SQUARE, 20, 5.0);
const LONGCAT: Family = sees(family("LongCat-Image", VAE_LLM, (1344, 768), 20, 4.0));
const FLUX2: Family = family("FLUX.2", VAE_LLM, SQUARE, 20, 1.0);
const FLUX2_KLEIN: Family = family("FLUX.2 klein", VAE_LLM, SQUARE, 20, 1.0);
const SEFI: Family = family("SeFi-Image", VAE_LLM, SQUARE, 20, 1.0);
const FLUX3: Family = family("FLUX.3 klein", VAE_LLM, SQUARE, 20, 1.0);
const QWEN_IMAGE: Family = sees(family("Qwen-Image", VAE_LLM, SQUARE, 20, 4.0));
const QWEN_IMAGE_LAYERED: Family = family("Qwen-Image-Layered", VAE_LLM, (640, 640), 20, 4.0);
const QWEN_IMAGE_2_1: Family = sees(family("Qwen-Image 2.1", VAE_LLM, SQUARE, 20, 1.0));
const MAGE_FLOW: Family = sees(family("Mage-Flow", VAE_LLM, SQUARE, 20, 1.0));
const KREA2: Family = sees(family("Krea 2", VAE_LLM, SQUARE, 20, 1.0));
const ANIMA: Family = family("Anima", VAE_LLM, SQUARE, 20, 4.0);
const Z_IMAGE: Family = family("Z-Image", VAE_LLM, SQUARE, 20, 1.0);
const Z_IMAGE_L2P: Family = family("Z-Image L2P", &["llm"], SQUARE, 20, 2.0);
const BOOGU: Family = sees(family("Boogu-Image", VAE_LLM, SQUARE, 20, 4.0));
const ERNIE: Family = family("ERNIE-Image", VAE_LLM, SQUARE, 20, 1.0);
const FIBO2: Family = sees(family("FIBO 2", VAE_LLM, SQUARE, 20, 1.0));
const IRIS: Family = family("Iris", &["llm"], SQUARE, 20, 3.0);
const PIXART: Family = family("PixArt", &["vae", "t5xxl"], SQUARE, 20, 4.5);
const MINIT2I: Family = family("MiniT2I", &["t5xxl"], (512, 512), 20, 2.5);
const HIDREAM_O1: Family = family("HiDream-O1", &[], SQUARE, 20, 1.0);
const LENS: Family = family("Lens", &["vae", "llm", "tokenizer"], SQUARE, 20, 1.0);
const MOSS: Family = family("MOSS-Image", &["vae", "llm", "tokenizer"], SQUARE, 20, 3.0);

const VAE_T5: &[&str] = &["vae", "t5xxl"];
const WIDE: (u32, u32) = (832, 480);

const WAN: Family = makes(
    by_four(16, 16, false, false),
    family("Wan", VAE_T5, WIDE, 20, 6.0),
);
const WAN_I2V: Family = makes(
    by_four(16, 16, true, false),
    family("Wan I2V", &["vae", "t5xxl", "clip_vision"], WIDE, 20, 5.0),
);
const WAN_FLF2V: Family = makes(
    by_four(16, 16, true, true),
    family("Wan FLF2V", &["vae", "t5xxl", "clip_vision"], WIDE, 20, 5.0),
);
const WAN_2_2_I2V: Family = makes(
    by_four(16, 16, true, true),
    family("Wan 2.2 I2V", VAE_T5, WIDE, 20, 3.5),
);
const WAN_2_2_TI2V: Family = makes(
    by_four(32, 24, true, true),
    family("Wan 2.2 TI2V", VAE_T5, WIDE, 20, 5.0),
);
const HUNYUAN_VIDEO: Family = makes(
    by_four(16, 24, true, true),
    family(
        "HunyuanVideo",
        &["vae", "llm", "t5xxl"],
        (1280, 720),
        20,
        6.0,
    ),
);
const LINGBOT_VIDEO: Family = makes(
    by_four(16, 16, true, false),
    sees(family("LingBot-Video", VAE_LLM, WIDE, 20, 3.0)),
);
const LTX_CLIP: Clip = Clip {
    side_step: 32,
    fewest_frames: 9,
    frame_step: 8,
    frames: 33,
    frame_rate: 24,
    rate_fixed: false,
    starts: true,
    ends: true,
};
const LTX_2: Family = makes(
    LTX_CLIP,
    family(
        "LTX-2",
        &["vae", "audio_vae", "llm", "embeddings_connectors"],
        (768, 512),
        20,
        1.0,
    ),
);
const LTX_2_5: Family = makes(
    LTX_CLIP,
    family("LTX-2.5", &["vae", "audio_vae", "llm"], (768, 512), 20, 1.0),
);
const MINIMAX_H3: Family = makes(
    Clip {
        side_step: 32,
        fewest_frames: 5,
        frame_step: 17,
        frames: 56,
        frame_rate: 24,
        rate_fixed: true,
        starts: true,
        ends: true,
    },
    sees(family(
        "MiniMax-H3",
        &["vae", "audio_vae", "llm"],
        (864, 480),
        20,
        1.0,
    )),
);
const P_H3_IMAGE: Family = sees(Family {
    sigmas: Some("p-h3-image"),
    ..family("P-H3-Image", VAE_LLM, (2048, 2048), 8, 1.0)
});
const MINIMAX_H3_IMAGE: Family = sees(Family {
    sigmas: Some("minimax-h3-image"),
    ..family("MiniMax-H3-Image", VAE_LLM, (2048, 2048), 6, 1.0)
});

/// Families that load one diffusion network, each beside a VAE of its own,
/// told apart as the runtime tells them apart: by the width of the VAE
/// decoder's output, three colours times the pixels and frames one latent
/// decodes to.
const TWINS: [(&Family, &Family, u64); 1] = [(&MINIMAX_H3, &P_H3_IMAGE, 768)];

/// The family sharing this family's network that plays `role`, where one
/// does; else the family itself.
pub fn in_role(family: &'static Family, role: &str) -> &'static Family {
    TWINS
        .iter()
        .find(|(network, ..)| std::ptr::eq(*network, family))
        .map(|(_, twin, _)| *twin)
        .filter(|twin| twin.role() == role)
        .unwrap_or(family)
}

/// The family of a model's diffusion weights and the VAE it loads beside
/// them.
pub fn of_files(weights: &Path, vae: Option<&Path>) -> Result<&'static Family> {
    let family = of_file(weights)?;
    let (Some(vae), Some((_, twin, width))) = (
        vae,
        TWINS
            .iter()
            .find(|(network, ..)| std::ptr::eq(*network, family)),
    ) else {
        return Ok(family);
    };
    let tensors = file_tensors(vae)?;
    let decoded = ["", "first_stage_model.", "vae."]
        .iter()
        .find_map(|prefix| tensors.exact(&format!("{prefix}decoder.proj_out.weight")))
        .and_then(|dims| dims.get(1).copied());
    Ok(if decoded == Some(*width) {
        twin
    } else {
        family
    })
}

/// What the loader keeps of a file's tensors: every name, with the
/// dimensions of the few tensors whose sizes tell families apart.
#[derive(Default)]
struct Tensors {
    names: HashMap<String, Vec<u64>>,
}

/// The prefixes a file of separate diffusion weights may give its tensors.
const DIFFUSION_PREFIXES: [&str; 2] = ["model.diffusion_model.", "diffusion_model."];

/// The prefixes of a VAE's and a text encoder's tensors inside a file.
const PART_PREFIXES: [&str; 6] = [
    "first_stage_model.",
    "vae.",
    "cond_stage_model.",
    "conditioner.",
    "text_encoders.",
    "te.",
];

impl Tensors {
    fn add(&mut self, name: &str, dimensions: &[u64]) {
        self.names.insert(name.to_owned(), dimensions.to_vec());
    }

    /// A diffusion tensor by its name below the diffusion prefix.
    fn diffusion(&self, name: &str) -> Option<&[u64]> {
        DIFFUSION_PREFIXES
            .iter()
            .find_map(|prefix| self.names.get(&format!("{prefix}{name}")))
            .or_else(|| self.names.get(name))
            .map(Vec::as_slice)
    }

    fn has(&self, name: &str) -> bool {
        self.diffusion(name).is_some()
    }

    /// Whether a tensor's name below the diffusion prefix starts so.
    fn starts(&self, start: &str) -> bool {
        self.names.keys().any(|name| {
            let below = DIFFUSION_PREFIXES
                .iter()
                .find_map(|prefix| name.strip_prefix(prefix))
                .unwrap_or(name);
            below.starts_with(start)
        })
    }

    /// Whether any tensor's full name holds this.
    fn holds(&self, part: &str) -> bool {
        self.names.keys().any(|name| name.contains(part))
    }

    fn exact(&self, name: &str) -> Option<&[u64]> {
        self.names.get(name).map(Vec::as_slice)
    }

    /// Whether the file holds a VAE or a text encoder.
    fn parts(&self) -> bool {
        self.names
            .keys()
            .any(|name| PART_PREFIXES.iter().any(|prefix| name.starts_with(prefix)))
    }

    /// The first dimension of a diffusion tensor.
    fn first(&self, name: &str) -> Option<u64> {
        self.diffusion(name).and_then(|dims| dims.first().copied())
    }
}

/// The family of a GGUF's tensor directory, read from its start.
pub fn of_gguf(bytes: &[u8]) -> Result<&'static Family> {
    of(&gguf_tensors(&mut std::io::Cursor::new(bytes))?)
}

/// The family of a safetensors file's header, read from its start.
pub fn of_safetensors(bytes: &[u8]) -> Result<&'static Family> {
    of(&safetensors_tensors(&mut std::io::Cursor::new(bytes))?)
}

/// The family of a weights file on disk.
pub fn of_file(path: &Path) -> Result<&'static Family> {
    of(&file_tensors(path)?)
}

fn file_tensors(path: &Path) -> Result<Tensors> {
    let mut reader = std::io::BufReader::new(std::fs::File::open(path)?);
    match path.extension().and_then(|ext| ext.to_str()) {
        Some(ext) if ext.eq_ignore_ascii_case("gguf") => gguf_tensors(&mut reader),
        Some(ext) if ext.eq_ignore_ascii_case("safetensors") => safetensors_tensors(&mut reader),
        _ => bail!("The Server reads the layout of GGUF and safetensors files only"),
    }
}

fn gguf_tensors(reader: &mut impl Read) -> Result<Tensors> {
    let mut tensors = Tensors::default();
    crate::gguf::tensors(reader, |name, dims| tensors.add(name, dims))?;
    Ok(tensors)
}

/// The most bytes a safetensors header may take.
const HEADER_MOST: u64 = 64 << 20;

/// A safetensors header's tensors, each shape turned innermost first.
fn safetensors_tensors(reader: &mut impl Read) -> Result<Tensors> {
    let mut tensors = Tensors::default();
    safetensors(reader, |name, dims| tensors.add(name, dims))?;
    Ok(tensors)
}

/// A safetensors file's header, read from its start, and the offset in the
/// file where the tensors' data starts.
fn safetensors_header(
    reader: &mut impl Read,
) -> Result<(serde_json::Map<String, serde_json::Value>, u64)> {
    let mut length = [0u8; 8];
    reader.read_exact(&mut length)?;
    let length = u64::from_le_bytes(length);
    anyhow::ensure!(
        length <= HEADER_MOST,
        "The safetensors header exceeds 64 MiB"
    );
    let mut header = vec![0u8; usize::try_from(length).context("header length")?];
    reader.read_exact(&mut header)?;
    let header = serde_json::from_slice(&header).context("The safetensors header is not JSON")?;
    Ok((header, 8 + length))
}

/// The most bytes the runtime's loader reads of a layer's quantisation
/// settings.
const QUANTISATION_MOST: u64 = 64 << 10;

/// Where a safetensors file keeps the settings of a layer ComfyUI
/// quantised, as a range of the file's bytes: of the first layer with a
/// codebook, the kind whose group size the runtime checks, or else of the
/// first quantised layer; none where no layer is.
pub fn quantisation(bytes: &[u8]) -> Result<Option<std::ops::Range<u64>>> {
    let (header, start) = safetensors_header(&mut std::io::Cursor::new(bytes))?;
    let quantised = || {
        header
            .iter()
            .filter_map(|(name, entry)| Some((name.strip_suffix(".comfy_quant")?, entry)))
    };
    let Some((_, entry)) = quantised()
        .find(|(layer, _)| header.contains_key(&format!("{layer}.weight_codebook")))
        .or_else(|| quantised().next())
    else {
        return Ok(None);
    };
    let offsets: Vec<u64> = entry["data_offsets"]
        .as_array()
        .context("A safetensors tensor states no data offsets")?
        .iter()
        .map(|offset| {
            offset
                .as_u64()
                .context("A safetensors data offset is not a count")
        })
        .collect::<Result<_>>()?;
    let [begin, end] = offsets[..] else {
        bail!("A safetensors tensor states no data offsets");
    };
    anyhow::ensure!(
        begin < end && end - begin <= QUANTISATION_MOST,
        "The quantisation settings of a layer are empty or exceed 64 KiB"
    );
    Ok(Some(start + begin..start + end))
}

/// Refuses the quantisation settings of a layer that stable-diffusion.cpp's
/// loader refuses: it loads ComfyUI's 4-bit format with a codebook only
/// where the settings state a group size of 16.
pub fn readable_quantisation(settings: &[u8]) -> Result<()> {
    let settings: serde_json::Value = serde_json::from_slice(settings)
        .context("The quantisation settings of a layer are not JSON")?;
    anyhow::ensure!(
        settings["format"] != "asym_w4a8_int8" || settings["group_size"] == 16,
        "This file stores 4-bit ComfyUI weights without the group size stable-diffusion.cpp needs to read them; choose another file"
    );
    Ok(())
}

pub(crate) fn safetensors(
    reader: &mut impl Read,
    mut tensor: impl FnMut(&str, &[u64]),
) -> Result<()> {
    let (header, _) = safetensors_header(reader)?;
    for (name, entry) in header.iter().filter(|(name, _)| *name != "__metadata__") {
        let shape: Vec<u64> = entry["shape"]
            .as_array()
            .context("A safetensors tensor states no shape")?
            .iter()
            .map(|dim| dim.as_u64().context("A safetensors shape is not counts"))
            .collect::<Result<_>>()?;
        let dims: Vec<u64> = shape.into_iter().rev().collect();
        tensor(name, &dims);
    }
    Ok(())
}

/// Why the Server does not run a family it tells apart.
fn unrun(name: &str, why: &str) -> anyhow::Error {
    anyhow::anyhow!("This is a {name} model, which {why}")
}

const NEEDS_PICTURE: &str =
    "draws only from a picture with a mask or a control picture, which the Server's image jobs do not give it";

/// The family of a tensor layout, by the rules and in the order of
/// stable-diffusion.cpp's model loader.
fn of(t: &Tensors) -> Result<&'static Family> {
    if t.has("perceiver.latent_queries") {
        return separate(t, &FIBO2);
    }
    if t.has("emb_in.image.weight") && t.has("txt_mode_blocks.0.q_proj.weight") {
        return separate(t, &FLUX3);
    }
    if t.has("video_embedder.weight") && t.has("shared_block_modulation.weight") {
        return separate(t, &MOSS);
    }
    if t.holds("net.lq_proj.latent_proj.0.weight") {
        return Err(unrun(
            "PiD",
            "decodes another model's picture at a larger size, which the Server's image jobs do not do",
        ));
    }
    if t.holds("embed_image_indicator.weight") {
        return Err(unrun(
            "Ideogram 4",
            "loads its unconditional model beside it, which the Server does not take",
        ));
    }
    if t.has("txtfusion.projector.weight") || t.has("text_fusion.projector.weight") {
        return separate(t, &KREA2);
    }
    if t.starts("nerf_final_layer_conv.") {
        return separate(t, &CHROMA_RADIANCE);
    }
    if t.starts("joint_blocks.") {
        return separate(t, &SD3);
    }
    if t.exact("model.x_embedder.proj1.weight").is_some()
        && t.exact("model.language_model.layers.0.self_attn.q_proj.weight")
            .is_some()
    {
        return Ok(&HIDREAM_O1);
    }
    if t.has("transformer_blocks.0.attn.norm_added_q.weight")
        && t.has("transformer_blocks.0.img_mlp.w1.weight")
    {
        return separate(t, &LENS);
    }
    if t.holds("net.img_embedder.proj1.weight") {
        return separate(t, &MINIT2I);
    }
    if t.holds("language_model.model.layers.0.self_attn.q_proj_mot_gen.weight") {
        return Err(unrun(
            "SenseNova-U1.5",
            "loads as a folder of files, which the Server does not take",
        ));
    }
    if t.has("txt_in.text_norm.weight") {
        return separate(t, &QWEN_IMAGE_2_1);
    }
    if t.has("transformer_blocks.0.img_mod.1.weight") {
        if t.first("img_in.weight") == Some(128) {
            return separate(t, &MAGE_FLOW);
        }
        if t.has("time_text_embed.addition_t_embedding.weight") {
            return separate(t, &QWEN_IMAGE_LAYERED);
        }
        return separate(t, &QWEN_IMAGE);
    }
    if t.has("txt_in.individual_token_refiner.blocks.0.adaLN_modulation.1.weight") {
        return separate(t, &HUNYUAN_VIDEO);
    }
    if t.holds("llm_adapter.blocks.0.cross_attn.q_proj.weight") {
        return separate(t, &ANIMA);
    }
    if t.holds("dual_time_embed.semantic_embedder.linear_1.weight") {
        return separate(t, &SEFI);
    }
    if t.has("double_blocks.0.img_mlp.gate_proj.weight") {
        return separate(t, &OVIS);
    }
    if t.has("sigvq_embedder.1.weight") {
        return Err(unrun(
            "LLaDA-Image",
            "loads a connectors file and a tokenizer beside its encoder, which the Server does not take",
        ));
    }
    if t.has("cap_embedder.0.weight") {
        if t.has("local_decoder.out_conv.weight") {
            return separate(t, &Z_IMAGE_L2P);
        }
        return separate(t, &Z_IMAGE);
    }
    if t.holds("double_stream_layers.0.img_instruct_attn.processor.img_to_q.weight") {
        return separate(t, &BOOGU);
    }
    if t.has("layers.0.adaLN_sa_ln.weight") {
        return separate(t, &ERNIE);
    }
    let audio = t.has("audio_patchify_proj.weight");
    if t.has("t_block.1.weight") && t.has("x_embedder.proj.weight") && !audio {
        return separate(t, &PIXART);
    }
    if t.has("adaln_single.emb.timestep_embedder.linear_1.bias") {
        if t.has("pos_embed.proj.weight") && t.has("adaln_single.linear.weight") && !audio {
            return separate(t, &PIXART);
        }
        // LTX-2.5 carries its text projection in its encoder, which LTX-2.3
        // loads as a file of its own.
        if t.has("keyframes_abs_pos_embedding") {
            return separate(t, &LTX_2_5);
        }
        return separate(t, &LTX_2);
    }
    if t.has("video_patch_proj.weight") && t.has("audio_patch_proj.weight") {
        return separate(t, &MINIMAX_H3);
    }
    if t.has("video_patch_proj.weight") && t.has("condition_proj.weight") {
        return separate(t, &MINIMAX_H3_IMAGE);
    }
    if t.has("y_embedder.layer_pool.weight") && t.has("modulation_cores.adaln_img.weight") {
        return separate(t, &IRIS);
    }
    if t.has("blocks.0.cross_attn.norm_k.weight") {
        return wan(t);
    }
    if t.has("patch_embedder.weight") {
        return separate(t, &LINGBOT_VIDEO);
    }
    if t.has("input_blocks.8.0.time_mixer.mix_factor") {
        return Err(unrun(
            "Stable Video Diffusion",
            "takes no prompt, which every video job of the Server has",
        ));
    }
    let flux = t.starts("double_blocks.") || t.starts("single_transformer_blocks.");
    if t.has("double_stream_modulation_img.lin.weight") {
        if t.holds("single_blocks.47.linear1.weight") {
            return separate(t, &FLUX2);
        }
        return separate(t, &FLUX2_KLEIN);
    }
    if flux {
        if t.holds("distilled_guidance_layer.in_proj.weight") {
            return separate(t, &CHROMA);
        }
        let context = t
            .first("txt_in.weight")
            .or_else(|| t.first("context_embedder.weight"));
        if context == Some(3584) {
            return separate(t, &LONGCAT);
        }
        let input = t.first("img_in.weight");
        if matches!(input, Some(384 | 128 | 196)) {
            return Err(unrun("FLUX.1 Fill, Control or Flex.2", NEEDS_PICTURE));
        }
        if t.has("guidance_in.in_layer.weight") || t.holds("guidance_embedder.") {
            return separate(t, &FLUX_GUIDED);
        }
        return separate(t, &FLUX);
    }
    unet(t)
}

/// The kind of a Wan network, by the rules of the runtime's loader: its
/// first convolution takes this many channels times its width, which sets
/// a Wan 2.2 network apart; a Wan 2.1 network that reads a picture holds an
/// image embedding, with a position embedding where it reads two.
fn wan(t: &Tensors) -> Result<&'static Family> {
    if t.starts("casual_audio_encoder.") || t.starts("audio_injector.") {
        return Err(unrun(
            "Wan S2V",
            "makes a video from a recording of speech, which the Server's video jobs do not give it",
        ));
    }
    if t.starts("vace_blocks.") {
        return Err(unrun(
            "Wan VACE",
            "follows a control video, which the Server's video jobs do not give it",
        ));
    }
    let channels: u64 = t
        .diffusion("patch_embedding.weight")
        .map_or(0, |dims| dims.iter().skip(3).product());
    if t.starts("img_emb.") {
        return separate(
            t,
            if t.has("img_emb.emb_pos") {
                &WAN_FLF2V
            } else {
                &WAN_I2V
            },
        );
    }
    match channels {
        184_320 => separate(t, &WAN_2_2_I2V),
        147_456 => separate(t, &WAN_2_2_TI2V),
        _ => separate(t, &WAN),
    }
}

/// A family of separate diffusion weights, from a file that holds no VAE
/// and no text encoder of its own.
fn separate(t: &Tensors, family: &'static Family) -> Result<&'static Family> {
    if t.parts() {
        bail!(
            "This {} file holds its VAE or text encoders beside its diffusion weights; choose the file of its diffusion weights alone",
            family.name
        )
    }
    Ok(family)
}

/// A Stable Diffusion UNet checkpoint, which the Server takes complete:
/// with its VAE and the text encoders its cross-attention reads.
fn unet(t: &Tensors) -> Result<&'static Family> {
    let input = t
        .diffusion("input_blocks.0.0.weight")
        .or_else(|| t.exact("unet.conv_in.weight"));
    let Some(channels) = input.and_then(|dims| dims.get(2).copied()) else {
        bail!("The tensor layout is not one of a model family stable-diffusion.cpp draws pictures with")
    };
    let token = [
        "cond_stage_model.transformer.text_model.embeddings.token_embedding.weight",
        "cond_stage_model.model.token_embedding.weight",
        "text_model.embeddings.token_embedding.weight",
        "te.text_model.embeddings.token_embedding.weight",
        "conditioner.embedders.0.model.token_embedding.weight",
        "conditioner.embedders.0.transformer.text_model.embeddings.token_embedding.weight",
    ]
    .iter()
    .find_map(|name| t.exact(name).and_then(|dims| dims.first().copied()));
    let second = t.names.keys().any(|name| {
        name.starts_with("conditioner.embedders.1")
            || name.starts_with("cond_stage_model.1")
            || name.starts_with("te.1")
    });
    let vae = t
        .exact("first_stage_model.decoder.conv_in.weight")
        .is_some()
        || t.exact("vae.decoder.conv_in.weight").is_some();
    let cross = t
        .names
        .iter()
        .find(|(name, _)| {
            name.ends_with(".attn2.to_k.weight")
                && (name.starts_with("model.diffusion_model.") || name.starts_with("unet."))
        })
        .and_then(|(_, dims)| dims.first().copied());
    let family = match (token, second) {
        (Some(768), true) => &SDXL,
        (Some(768), false) => {
            let middle = t.starts("middle_block.1.") || t.holds("unet.mid_block.resnets.1.");
            let late = t.starts("output_blocks.7.1") || t.holds("unet.up_blocks.2.attentions.1");
            if !middle && !late {
                &SDXS
            } else {
                &SD1
            }
        }
        (Some(1024), false) => &SD2,
        _ => bail!(
            "This Stable Diffusion checkpoint holds no text encoder the Server reads; choose a complete checkpoint, with its VAE and text encoder"
        ),
    };
    match channels {
        4 => {}
        9 | 8 => {
            return Err(unrun(
                &format!("{} inpainting or editing", family.name),
                NEEDS_PICTURE,
            ))
        }
        _ => bail!("This {} checkpoint's UNet takes {channels} input channels, which the Server does not read", family.name),
    }
    let encoder = match cross {
        Some(768 | 1024) => token == cross,
        Some(2048) => token == Some(768) && second,
        _ => false,
    };
    anyhow::ensure!(
        vae && encoder,
        "This {} checkpoint lacks its VAE or its text encoder; choose a complete checkpoint",
        family.name
    );
    Ok(family)
}
