//! Validated load settings and their llama.cpp preset projection.

use crate::fail::fail;
use crate::library::{self, ModelRecord};
use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum GpuOffload {
    Ratio(f64),
    Whole(OffloadEnd),
}
#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
pub enum OffloadEnd {
    #[serde(rename = "off")]
    Off,
    #[serde(rename = "max")]
    Max,
}
#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
pub enum CacheType {
    #[serde(rename = "f32")]
    F32,
    #[serde(rename = "f16")]
    F16,
    #[serde(rename = "bf16")]
    Bf16,
    #[serde(rename = "q8_0")]
    Q8,
    #[serde(rename = "q5_1")]
    Q51,
    #[serde(rename = "q5_0")]
    Q50,
    #[serde(rename = "q4_1")]
    Q41,
    #[serde(rename = "q4_0")]
    Q40,
    #[serde(rename = "iq4_nl")]
    Iq4Nl,
}
#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
pub enum LoadMode {
    #[serde(rename = "auto")]
    Auto,
    #[serde(rename = "none")]
    None,
    #[serde(rename = "mmap")]
    Mmap,
    #[serde(rename = "mlock")]
    Mlock,
    #[serde(rename = "mmap+mlock")]
    MmapMlock,
    #[serde(rename = "dio")]
    Dio,
}
#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
pub enum SplitMode {
    #[serde(rename = "none")]
    None,
    #[serde(rename = "layer")]
    Layer,
    #[serde(rename = "row")]
    Row,
    #[serde(rename = "tensor")]
    Tensor,
}
#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
pub enum RopeScaling {
    #[serde(rename = "none")]
    None,
    #[serde(rename = "linear")]
    Linear,
    #[serde(rename = "yarn")]
    Yarn,
}

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SpeculativeType {
    None,
    DraftSimple,
    DraftEagle3,
    DraftMtp,
    DraftDflash,
    DraftDspark,
    NgramSimple,
    NgramMapK,
    NgramMapK4v,
    NgramMod,
    NgramCache,
}

#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
pub struct LoadConfig {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub speculative_type: Option<SpeculativeType>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub draft_probability: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_length: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gpu_offload: Option<GpuOffload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gpu_layers: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub flash_attention: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kv_cache_on_gpu: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub eval_batch_size: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub micro_batch_size: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub k_cache_quant: Option<CacheType>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub v_cache_quant: Option<CacheType>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cpu_threads: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cpu_threads_batch: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parallel: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub load_mode: Option<LoadMode>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub seed: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cpu_moe: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cpu_moe_layers: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub main_gpu: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub split_mode: Option<SplitMode>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tensor_split: Option<Vec<f64>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub devices: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rope_scaling: Option<RopeScaling>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rope_frequency_base: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rope_frequency_scale: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub yarn_original_context: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unified_kv: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub continuous_batching: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub offload_projector: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub draft_model: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub draft_max_tokens: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub draft_min_tokens: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub draft_gpu_layers: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fit: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_checkpoints: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub swa_full: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub image_min_tokens: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub image_max_tokens: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_shift: Option<bool>,
}

impl LoadConfig {
    pub fn with(&self, over: &Self) -> Self {
        Self {
            speculative_type: over.speculative_type.or(self.speculative_type),
            draft_probability: over.draft_probability.or(self.draft_probability),
            context_length: over
                .context_length
                .clone()
                .or_else(|| self.context_length.clone()),
            gpu_offload: if over.gpu_layers.is_some() && over.gpu_offload.is_none() {
                None
            } else {
                over.gpu_offload.or(self.gpu_offload)
            },
            gpu_layers: if over.gpu_offload.is_some() && over.gpu_layers.is_none() {
                None
            } else {
                over.gpu_layers.or(self.gpu_layers)
            },
            flash_attention: over
                .flash_attention
                .clone()
                .or_else(|| self.flash_attention.clone()),
            kv_cache_on_gpu: over
                .kv_cache_on_gpu
                .clone()
                .or_else(|| self.kv_cache_on_gpu.clone()),
            eval_batch_size: over
                .eval_batch_size
                .clone()
                .or_else(|| self.eval_batch_size.clone()),
            micro_batch_size: over
                .micro_batch_size
                .clone()
                .or_else(|| self.micro_batch_size.clone()),
            k_cache_quant: over
                .k_cache_quant
                .clone()
                .or_else(|| self.k_cache_quant.clone()),
            v_cache_quant: over
                .v_cache_quant
                .clone()
                .or_else(|| self.v_cache_quant.clone()),
            cpu_threads: over
                .cpu_threads
                .clone()
                .or_else(|| self.cpu_threads.clone()),
            cpu_threads_batch: over
                .cpu_threads_batch
                .clone()
                .or_else(|| self.cpu_threads_batch.clone()),
            parallel: over.parallel.clone().or_else(|| self.parallel.clone()),
            load_mode: over.load_mode.clone().or_else(|| self.load_mode.clone()),
            seed: over.seed.clone().or_else(|| self.seed.clone()),
            cpu_moe: over.cpu_moe.clone().or_else(|| self.cpu_moe.clone()),
            cpu_moe_layers: over
                .cpu_moe_layers
                .clone()
                .or_else(|| self.cpu_moe_layers.clone()),
            main_gpu: over.main_gpu.clone().or_else(|| self.main_gpu.clone()),
            split_mode: over.split_mode.clone().or_else(|| self.split_mode.clone()),
            tensor_split: over
                .tensor_split
                .clone()
                .or_else(|| self.tensor_split.clone()),
            devices: over.devices.clone().or_else(|| self.devices.clone()),
            rope_scaling: over
                .rope_scaling
                .clone()
                .or_else(|| self.rope_scaling.clone()),
            rope_frequency_base: over
                .rope_frequency_base
                .clone()
                .or_else(|| self.rope_frequency_base.clone()),
            rope_frequency_scale: over
                .rope_frequency_scale
                .clone()
                .or_else(|| self.rope_frequency_scale.clone()),
            yarn_original_context: over
                .yarn_original_context
                .clone()
                .or_else(|| self.yarn_original_context.clone()),
            unified_kv: over.unified_kv.clone().or_else(|| self.unified_kv.clone()),
            continuous_batching: over
                .continuous_batching
                .clone()
                .or_else(|| self.continuous_batching.clone()),
            offload_projector: over
                .offload_projector
                .clone()
                .or_else(|| self.offload_projector.clone()),
            draft_model: over
                .draft_model
                .clone()
                .or_else(|| self.draft_model.clone()),
            draft_max_tokens: over
                .draft_max_tokens
                .clone()
                .or_else(|| self.draft_max_tokens.clone()),
            draft_min_tokens: over
                .draft_min_tokens
                .clone()
                .or_else(|| self.draft_min_tokens.clone()),
            draft_gpu_layers: over
                .draft_gpu_layers
                .clone()
                .or_else(|| self.draft_gpu_layers.clone()),
            fit: over.fit.clone().or_else(|| self.fit.clone()),
            context_checkpoints: over
                .context_checkpoints
                .clone()
                .or_else(|| self.context_checkpoints.clone()),
            context_shift: over
                .context_shift
                .clone()
                .or_else(|| self.context_shift.clone()),
            swa_full: over.swa_full.or(self.swa_full),
            image_min_tokens: over.image_min_tokens.or(self.image_min_tokens),
            image_max_tokens: over.image_max_tokens.or(self.image_max_tokens),
        }
    }
}

pub fn validate(config: &LoadConfig) -> Result<()> {
    for (name, value) in [
        ("contextLength", config.context_length),
        ("gpuLayers", config.gpu_layers),
        ("evalBatchSize", config.eval_batch_size),
        ("microBatchSize", config.micro_batch_size),
        ("cpuThreads", config.cpu_threads),
        ("cpuThreadsBatch", config.cpu_threads_batch),
        ("parallel", config.parallel),
        ("cpuMoeLayers", config.cpu_moe_layers),
        ("mainGpu", config.main_gpu),
        ("yarnOriginalContext", config.yarn_original_context),
        ("draftMaxTokens", config.draft_max_tokens),
        ("draftMinTokens", config.draft_min_tokens),
        ("draftGpuLayers", config.draft_gpu_layers),
        ("contextCheckpoints", config.context_checkpoints),
        ("imageMinTokens", config.image_min_tokens),
        ("imageMaxTokens", config.image_max_tokens),
    ] {
        if value.is_some_and(|value| value > i32::MAX as u32) {
            return Err(fail(
                "invalid_config",
                format!("{name} must fit a signed 32-bit integer"),
            ));
        }
    }
    for (name, value) in [
        ("imageMinTokens", config.image_min_tokens),
        ("imageMaxTokens", config.image_max_tokens),
    ] {
        if value == Some(0) {
            return Err(fail(
                "invalid_config",
                format!("{name} must be a positive 32-bit integer"),
            ));
        }
    }
    if matches!((config.image_min_tokens, config.image_max_tokens), (Some(min), Some(max)) if min > max)
    {
        return Err(fail(
            "invalid_config",
            "Minimum image tokens cannot exceed maximum image tokens",
        ));
    }
    if config
        .seed
        .is_some_and(|seed| !(-1..=i64::from(u32::MAX)).contains(&seed))
    {
        return Err(fail(
            "invalid_config",
            "Seed must be -1 or an unsigned 32-bit integer",
        ));
    }
    if config.context_length == Some(0) {
        return Err(fail(
            "invalid_config",
            "context_length must be greater than zero",
        ));
    }
    if config.eval_batch_size == Some(0) {
        return Err(fail(
            "invalid_config",
            "eval_batch_size must be greater than zero",
        ));
    }
    if config.micro_batch_size == Some(0) {
        return Err(fail(
            "invalid_config",
            "micro_batch_size must be greater than zero",
        ));
    }
    if config.cpu_threads == Some(0) {
        return Err(fail(
            "invalid_config",
            "cpu_threads must be greater than zero",
        ));
    }
    if config.cpu_threads_batch == Some(0) {
        return Err(fail(
            "invalid_config",
            "cpu_threads_batch must be greater than zero",
        ));
    }
    if config.parallel == Some(0) {
        return Err(fail("invalid_config", "parallel must be greater than zero"));
    }
    if config.unified_kv == Some(false) && config.parallel.is_none() {
        return Err(fail(
            "invalid_config",
            "Set Concurrent requests before turning off Unified KV cache",
        ));
    }
    if config.yarn_original_context == Some(0) {
        return Err(fail(
            "invalid_config",
            "yarn_original_context must be greater than zero",
        ));
    }
    if config.draft_max_tokens == Some(0) {
        return Err(fail(
            "invalid_config",
            "draft_max_tokens must be greater than zero",
        ));
    }
    if let Some(GpuOffload::Ratio(ratio)) = config.gpu_offload {
        if !ratio.is_finite() || !(0.0..=1.0).contains(&ratio) {
            return Err(fail("invalid_config", "gpuOffload must be between 0 and 1"));
        }
    }
    if config.gpu_layers.is_some() && config.gpu_offload.is_some() {
        return Err(fail(
            "invalid_config",
            "Choose GPU layers or a GPU offload fraction, not both",
        ));
    }
    if let (Some(batch), Some(micro)) = (config.eval_batch_size, config.micro_batch_size) {
        if micro > batch {
            return Err(fail(
                "invalid_config",
                "Physical batch size cannot exceed evaluation batch size",
            ));
        }
    }
    if config
        .v_cache_quant
        .is_some_and(|v| !matches!(v, CacheType::F16 | CacheType::F32 | CacheType::Bf16))
        && config.flash_attention != Some(true)
    {
        return Err(fail(
            "invalid_config",
            "Quantized V cache requires flash attention on",
        ));
    }
    for value in [config.rope_frequency_base, config.rope_frequency_scale]
        .into_iter()
        .flatten()
    {
        if !runtime_float(value) || value <= 0.0 {
            return Err(fail(
                "invalid_config",
                "RoPE values must be positive finite 32-bit numbers",
            ));
        }
    }
    if config.tensor_split.as_ref().is_some_and(|values| {
        values.is_empty()
            || values.len() > 16
            || values.iter().any(|v| !runtime_float(*v) || *v < 0.0)
            || values.iter().sum::<f64>() <= 0.0
            || values.iter().sum::<f64>() > f64::from(f32::MAX)
    }) {
        return Err(fail(
            "invalid_config",
            "GPU split must contain non-negative 32-bit proportions with a positive finite 32-bit total",
        ));
    }
    if config.devices.as_ref().is_some_and(|values| {
        values.is_empty()
            || values.iter().any(|v| {
                v.is_empty()
                    || !v
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
            })
    }) {
        return Err(fail(
            "invalid_config",
            "Device names must come from the runtime device list",
        ));
    }
    if config
        .draft_probability
        .is_some_and(|v| !runtime_float(v) || !(0.0..=1.0).contains(&v))
    {
        return Err(fail(
            "invalid_config",
            "Draft probability must be a finite 32-bit number between 0 and 1",
        ));
    }
    let needs_draft = matches!(
        config.speculative_type,
        Some(
            SpeculativeType::DraftSimple
                | SpeculativeType::DraftEagle3
                | SpeculativeType::DraftDflash
                | SpeculativeType::DraftDspark
        )
    );
    if config.draft_model.is_none()
        && (needs_draft
            || (config.speculative_type != Some(SpeculativeType::DraftMtp)
                && (config.draft_min_tokens.is_some()
                    || config.draft_max_tokens.is_some()
                    || config.draft_gpu_layers.is_some()
                    || config.draft_probability.is_some())))
    {
        return Err(fail(
            "invalid_config",
            "Draft settings require a draft model",
        ));
    }
    if config.speculative_type == Some(SpeculativeType::None) && config.draft_model.is_some() {
        return Err(fail(
            "invalid_config",
            "Clear the draft model when speculative decoding is disabled",
        ));
    }
    if let (Some(min), Some(max)) = (config.draft_min_tokens, config.draft_max_tokens) {
        if min > max {
            return Err(fail(
                "invalid_config",
                "Minimum draft tokens cannot exceed maximum draft tokens",
            ));
        }
    }
    Ok(())
}

fn runtime_float(value: f64) -> bool {
    value.is_finite()
        && value.abs() <= f64::from(f32::MAX)
        && (value == 0.0 || value.abs() >= f64::from(f32::MIN_POSITIVE))
}

fn value_string<T: Serialize>(value: &T) -> String {
    let value = serde_json::to_value(value).expect("setting serializes");
    value
        .as_str()
        .map(String::from)
        .unwrap_or_else(|| value.to_string())
}

fn gpu_layers(offload: GpuOffload, model: &ModelRecord) -> Result<String> {
    match offload {
        GpuOffload::Whole(OffloadEnd::Max) => Ok("all".into()),
        GpuOffload::Whole(OffloadEnd::Off) => Ok("0".into()),
        GpuOffload::Ratio(ratio) => {
            let layers = library::gguf_info(model)?
                .block_count
                .context("model states no layer count")?;
            Ok(((ratio * f64::from(layers)).round() as u32).to_string())
        }
    }
}

pub fn options(config: &LoadConfig, model: &ModelRecord) -> Result<Vec<(String, String)>> {
    validate(config)?;
    if library::is_draft(model) {
        return Err(fail(
            "invalid_config",
            "Auxiliary draft weights load through a target model's speculative decoding settings",
        ));
    }
    if (config.image_min_tokens.is_some() || config.image_max_tokens.is_some())
        && library::projector_path(model).is_none()
    {
        return Err(fail(
            "invalid_config",
            "Image token limits require a multimodal projector",
        ));
    }
    if matches!(model.role.as_str(), "embedding" | "rerank")
        && (config.speculative_type.is_some()
            || config.draft_model.is_some()
            || config.draft_probability.is_some()
            || config.draft_max_tokens.is_some()
            || config.draft_min_tokens.is_some()
            || config.draft_gpu_layers.is_some()
            || config.context_shift.is_some())
    {
        return Err(fail(
            "invalid_config",
            "Speculative decoding and context shifting require a generative language model",
        ));
    }
    let mut out = Vec::new();
    let mut add = |key: &str, value: String| out.push((key.to_string(), value));
    match model.role.as_str() {
        "embedding" => add("embedding", "true".into()),
        "rerank" => add("reranking", "true".into()),
        _ => (),
    }
    if let Some(value) = config.speculative_type {
        add("spec-type", value_string(&value));
    } else if config.draft_model.is_some() {
        add("spec-type", "draft-simple".into());
    }
    if let Some(value) = config.draft_probability {
        add("spec-draft-p-min", value.to_string());
    }
    if let Some(value) = &config.context_length {
        add("ctx-size", value_string(value));
    }
    if let Some(value) = config.gpu_offload {
        add("gpu-layers", gpu_layers(value, model)?);
    }
    if let Some(value) = &config.gpu_layers {
        add("gpu-layers", value_string(value));
    }
    if let Some(value) = &config.flash_attention {
        add(
            "flash-attn",
            if *value { "on".into() } else { "off".into() },
        );
    }
    if let Some(value) = &config.kv_cache_on_gpu {
        add("kv-offload", value_string(value));
    }
    if let Some(value) = &config.eval_batch_size {
        add("batch-size", value_string(value));
    }
    if let Some(value) = &config.micro_batch_size {
        add("ubatch-size", value_string(value));
    }
    if let Some(value) = &config.k_cache_quant {
        add("cache-type-k", value_string(value));
    }
    if let Some(value) = &config.v_cache_quant {
        add("cache-type-v", value_string(value));
    }
    if let Some(value) = &config.cpu_threads {
        add("threads", value_string(value));
    }
    if let Some(value) = &config.cpu_threads_batch {
        add("threads-batch", value_string(value));
    }
    if let Some(value) = &config.parallel {
        add("parallel", value_string(value));
    }
    if let Some(value) = &config.load_mode {
        add("load-mode", value_string(value));
    }
    if let Some(value) = &config.seed {
        add("seed", value_string(value));
    }
    if config.cpu_moe == Some(true) {
        add("cpu-moe", "true".into());
    }
    if let Some(value) = &config.cpu_moe_layers {
        add("n-cpu-moe", value_string(value));
    }
    if let Some(value) = &config.main_gpu {
        add("main-gpu", value_string(value));
    }
    if let Some(value) = &config.split_mode {
        add("split-mode", value_string(value));
    }
    if let Some(value) = &config.tensor_split {
        add(
            "tensor-split",
            value.iter().map(value_string).collect::<Vec<_>>().join(","),
        );
    }
    if let Some(value) = &config.devices {
        add(
            "device",
            value.iter().map(value_string).collect::<Vec<_>>().join(","),
        );
    }
    if let Some(value) = &config.rope_scaling {
        add("rope-scaling", value_string(value));
    }
    if let Some(value) = &config.rope_frequency_base {
        add("rope-freq-base", value_string(value));
    }
    if let Some(value) = &config.rope_frequency_scale {
        add("rope-freq-scale", value_string(value));
    }
    if let Some(value) = &config.yarn_original_context {
        add("yarn-orig-ctx", value_string(value));
    }
    if let Some(value) = &config.unified_kv {
        add("kv-unified", value_string(value));
    }
    if let Some(value) = &config.continuous_batching {
        add("cont-batching", value_string(value));
    }
    if let Some(value) = &config.offload_projector {
        add("mmproj-offload", value_string(value));
    }
    if let Some(id) = &config.draft_model {
        if id == &model.id {
            return Err(fail("invalid_config", "A model cannot draft for itself"));
        }
        let draft = library::scan()
            .into_iter()
            .find(|m| &m.id == id && m.engine == "llama.cpp" && library::present(m))
            .context("Draft model must be an installed llama.cpp model")?;
        let required_role = match config
            .speculative_type
            .unwrap_or(SpeculativeType::DraftSimple)
        {
            SpeculativeType::DraftSimple => None,
            SpeculativeType::DraftEagle3 => Some("draft-eagle3"),
            SpeculativeType::DraftDflash => Some("draft-dflash"),
            SpeculativeType::DraftDspark => Some("draft-dspark"),
            SpeculativeType::DraftMtp => Some("draft-mtp"),
            _ => {
                return Err(fail(
                    "invalid_config",
                    "This speculative decoding method does not use a draft model",
                ))
            }
        };
        if let Some(role) = required_role {
            if draft.role != role {
                return Err(fail(
                    "invalid_config",
                    format!("This speculative decoding method requires a {role} auxiliary model"),
                ));
            }
        } else if !matches!(draft.role.as_str(), "chat" | "utility") {
            return Err(fail("invalid_config", "Simple draft decoding requires a standalone chat model; auxiliary weights require their matching method"));
        }
        let path = library::weights_path(&draft).context("Draft model has no weights file")?;
        if let Some(role) = required_role {
            let info = library::gguf_info(&draft)?;
            if info.draft_type != Some(role) {
                return Err(fail(
                    "invalid_config",
                    "The installed draft weights do not match the selected speculative method",
                ));
            }
            if let Some(limit) = info.draft_max_tokens {
                if config.draft_max_tokens.is_some_and(|value| value > limit)
                    || config.draft_min_tokens.is_some_and(|value| value > limit)
                {
                    return Err(fail("invalid_config", format!("This auxiliary draft model supports at most {limit} draft tokens per block")));
                }
            }
        }
        add("spec-draft-model", path.to_string_lossy().into_owned());
    } else if config.speculative_type == Some(SpeculativeType::DraftMtp) {
        if library::gguf_info(model)?.draft_type != Some("draft-mtp") {
            return Err(fail(
                "invalid_config",
                "This model has no inline MTP weights; select its matching MTP auxiliary model",
            ));
        }
    }
    if let Some(value) = &config.draft_max_tokens {
        add("spec-draft-n-max", value_string(value));
    }
    if let Some(value) = &config.draft_min_tokens {
        add("spec-draft-n-min", value_string(value));
    }
    if let Some(value) = &config.draft_gpu_layers {
        add("spec-draft-ngl", value_string(value));
    }
    if let Some(value) = &config.fit {
        add("fit", if *value { "on".into() } else { "off".into() });
    }
    if let Some(value) = &config.context_checkpoints {
        add("ctx-checkpoints", value_string(value));
    }
    if config.swa_full == Some(true) {
        add("swa-full", "true".into());
    }
    if let Some(value) = &config.image_min_tokens {
        add("image-min-tokens", value_string(value));
    }
    if let Some(value) = &config.image_max_tokens {
        add("image-max-tokens", value_string(value));
    }
    if let Some(value) = &config.context_shift {
        add("context-shift", value_string(value));
    }
    Ok(out)
}

pub fn validate_supported(
    config: &LoadConfig,
    model: &ModelRecord,
    supported: &[String],
    values: &std::collections::BTreeMap<String, Vec<String>>,
) -> Result<()> {
    if let Some(method) = config.speculative_type.or_else(|| {
        config
            .draft_model
            .as_ref()
            .map(|_| SpeculativeType::DraftSimple)
    }) {
        let name = value_string(&method);
        if !values
            .get("--spec-type")
            .is_some_and(|choices| choices.contains(&name))
        {
            return Err(fail(
                "invalid_config",
                format!(
                    "The selected runtime does not publish support for speculative method {name}"
                ),
            ));
        }
    }
    if config.context_shift == Some(true) && library::projector_path(model).is_some() {
        return Err(fail(
            "invalid_config",
            "Context shifting is not supported when a multimodal projector is loaded. Use Stop at limit for this model.",
        ));
    }
    for (key, value) in options(config, model)? {
        preset_line(&key, &value)?;
        if !supported
            .iter()
            .any(|s| s == &key || s == &format!("--{key}"))
        {
            return Err(fail("invalid_config", format!("The selected runtime does not support {key}. Choose another runtime or clear that setting.")));
        }
    }
    Ok(())
}

pub fn preset_lines(config: &LoadConfig, model: &ModelRecord) -> Result<String> {
    options(config, model)?
        .into_iter()
        .map(|(key, value)| preset_line(&key, &value))
        .collect()
}

pub fn preset_line(key: &str, value: &str) -> Result<String> {
    if value.contains(['\r', '\n', '\0', ';', '#']) || value.trim() != value {
        return Err(fail("invalid_config", format!("The runtime preset cannot represent {key} containing line breaks, comment characters or edge whitespace")));
    }
    Ok(format!("{key} = {value}\n"))
}

pub fn estimate_args(config: &LoadConfig, model: &ModelRecord) -> Result<Vec<String>> {
    let memory = [
        "ctx-size",
        "gpu-layers",
        "flash-attn",
        "kv-offload",
        "batch-size",
        "ubatch-size",
        "cache-type-k",
        "cache-type-v",
        "parallel",
        "device",
        "main-gpu",
        "split-mode",
        "tensor-split",
        "cpu-moe",
        "n-cpu-moe",
        "kv-unified",
        "swa-full",
    ];
    let mut args = Vec::new();
    for (key, value) in options(config, model)? {
        if !memory.contains(&key.as_str()) {
            continue;
        }
        if matches!(
            key.as_str(),
            "kv-offload" | "kv-unified" | "cpu-moe" | "swa-full"
        ) {
            if value == "true" {
                args.push(format!("--{key}"));
            } else if !matches!(key.as_str(), "cpu-moe" | "swa-full") {
                args.push(format!("--no-{key}"));
            }
        } else {
            args.push(format!("--{key}"));
            args.push(value);
        }
    }
    Ok(args)
}
