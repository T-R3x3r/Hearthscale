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

/// The `devices` entry that keeps a load off every graphics device.
pub const NO_DEVICE: &str = "none";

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
    pub loras: Option<Vec<crate::loras::Applied>>,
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
    pub fn is_empty(&self) -> bool {
        self == &Self::default()
    }

    /// The slots that split the context between them: one where the slots
    /// share a unified KV cache, as they do when the runtime sets their
    /// number itself.
    pub fn slots(&self) -> u32 {
        match (self.unified_kv, self.parallel) {
            (Some(true), _) | (_, None) => 1,
            (_, Some(parallel)) => parallel.max(1),
        }
    }

    /// This set with every field `over` states replacing it — one step of
    /// the resolution order. A layer that names GPU layers or an offload
    /// fraction clears the other, since the two exclude each other.
    pub fn with(&self, over: &Self) -> Self {
        Self {
            speculative_type: over.speculative_type.or(self.speculative_type),
            draft_probability: over.draft_probability.or(self.draft_probability),
            context_length: over.context_length.or(self.context_length),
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
            flash_attention: over.flash_attention.or(self.flash_attention),
            kv_cache_on_gpu: over.kv_cache_on_gpu.or(self.kv_cache_on_gpu),
            eval_batch_size: over.eval_batch_size.or(self.eval_batch_size),
            micro_batch_size: over.micro_batch_size.or(self.micro_batch_size),
            k_cache_quant: over.k_cache_quant.or(self.k_cache_quant),
            v_cache_quant: over.v_cache_quant.or(self.v_cache_quant),
            cpu_threads: over.cpu_threads.or(self.cpu_threads),
            cpu_threads_batch: over.cpu_threads_batch.or(self.cpu_threads_batch),
            parallel: over.parallel.or(self.parallel),
            load_mode: over.load_mode.or(self.load_mode),
            cpu_moe: over.cpu_moe.or(self.cpu_moe),
            cpu_moe_layers: over.cpu_moe_layers.or(self.cpu_moe_layers),
            main_gpu: over.main_gpu.or(self.main_gpu),
            split_mode: over.split_mode.or(self.split_mode),
            tensor_split: over
                .tensor_split
                .clone()
                .or_else(|| self.tensor_split.clone()),
            devices: over.devices.clone().or_else(|| self.devices.clone()),
            rope_scaling: over.rope_scaling.or(self.rope_scaling),
            rope_frequency_base: over.rope_frequency_base.or(self.rope_frequency_base),
            rope_frequency_scale: over.rope_frequency_scale.or(self.rope_frequency_scale),
            yarn_original_context: over.yarn_original_context.or(self.yarn_original_context),
            unified_kv: over.unified_kv.or(self.unified_kv),
            continuous_batching: over.continuous_batching.or(self.continuous_batching),
            offload_projector: over.offload_projector.or(self.offload_projector),
            draft_model: over
                .draft_model
                .clone()
                .or_else(|| self.draft_model.clone()),
            draft_max_tokens: over.draft_max_tokens.or(self.draft_max_tokens),
            draft_min_tokens: over.draft_min_tokens.or(self.draft_min_tokens),
            draft_gpu_layers: over.draft_gpu_layers.or(self.draft_gpu_layers),
            loras: over.loras.clone().or_else(|| self.loras.clone()),
            fit: over.fit.or(self.fit),
            context_checkpoints: over.context_checkpoints.or(self.context_checkpoints),
            context_shift: over.context_shift.or(self.context_shift),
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
    for (name, value) in [
        ("contextLength", config.context_length),
        ("evalBatchSize", config.eval_batch_size),
        ("microBatchSize", config.micro_batch_size),
        ("cpuThreads", config.cpu_threads),
        ("cpuThreadsBatch", config.cpu_threads_batch),
        ("parallel", config.parallel),
        ("yarnOriginalContext", config.yarn_original_context),
        ("draftMaxTokens", config.draft_max_tokens),
    ] {
        if value == Some(0) {
            return Err(fail(
                "invalid_config",
                format!("{name} must be greater than zero"),
            ));
        }
    }
    if config.unified_kv == Some(false) && config.parallel.is_none() {
        return Err(fail(
            "invalid_config",
            "Set Concurrent requests before turning off Unified KV cache",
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

/// One load setting: the field the settings document names it by, the
/// llama-server option it becomes, and the value the resolved config
/// states for it. A field whose option the selected runtime does not
/// publish is unavailable, whatever its value.
struct Field {
    name: &'static str,
    option: &'static str,
    value: Value,
}

/// How a field's value is read: from the config alone, or resolved
/// against the model and the library.
enum Value {
    Plain(fn(&LoadConfig) -> Option<String>),
    Resolved(fn(&LoadConfig, &ModelRecord, &[ModelRecord]) -> Result<Option<String>>),
}

impl Field {
    fn value(
        &self,
        config: &LoadConfig,
        model: &ModelRecord,
        library: &[ModelRecord],
    ) -> Result<Option<String>> {
        match self.value {
            Value::Plain(read) => Ok(read(config)),
            Value::Resolved(read) => read(config, model, library),
        }
    }
}

const fn plain_field(
    name: &'static str,
    option: &'static str,
    read: fn(&LoadConfig) -> Option<String>,
) -> Field {
    Field {
        name,
        option,
        value: Value::Plain(read),
    }
}

const fn field(
    name: &'static str,
    option: &'static str,
    read: fn(&LoadConfig, &ModelRecord, &[ModelRecord]) -> Result<Option<String>>,
) -> Field {
    Field {
        name,
        option,
        value: Value::Resolved(read),
    }
}

fn plain<T: Serialize>(value: Option<T>) -> Option<String> {
    value.map(|value| value_string(&value))
}

fn on_off(value: Option<bool>) -> Option<String> {
    value.map(|on| if on { "on" } else { "off" }.to_owned())
}

fn flag(value: Option<bool>) -> Option<String> {
    (value == Some(true)).then(|| "true".to_owned())
}

fn list<T: Serialize>(values: Option<&Vec<T>>) -> Option<String> {
    values.map(|values| {
        values
            .iter()
            .map(value_string)
            .collect::<Vec<_>>()
            .join(",")
    })
}

const FIELDS: &[Field] = &[
    plain_field("speculativeType", "spec-type", |c| {
        plain(c.speculative_type)
            .or_else(|| c.draft_model.as_ref().map(|_| "draft-simple".to_owned()))
    }),
    plain_field("draftProbability", "spec-draft-p-min", |c| {
        plain(c.draft_probability)
    }),
    plain_field("contextLength", "ctx-size", |c| plain(c.context_length)),
    field("gpuOffload", "gpu-layers", |c, model, _| {
        c.gpu_offload.map(|v| gpu_layers(v, model)).transpose()
    }),
    plain_field("gpuLayers", "gpu-layers", |c| plain(c.gpu_layers)),
    plain_field("flashAttention", "flash-attn", |c| {
        on_off(c.flash_attention)
    }),
    plain_field("kvCacheOnGpu", "kv-offload", |c| plain(c.kv_cache_on_gpu)),
    plain_field("evalBatchSize", "batch-size", |c| plain(c.eval_batch_size)),
    plain_field("microBatchSize", "ubatch-size", |c| {
        plain(c.micro_batch_size)
    }),
    plain_field("kCacheQuant", "cache-type-k", |c| plain(c.k_cache_quant)),
    plain_field("vCacheQuant", "cache-type-v", |c| plain(c.v_cache_quant)),
    plain_field("cpuThreads", "threads", |c| plain(c.cpu_threads)),
    plain_field("cpuThreadsBatch", "threads-batch", |c| {
        plain(c.cpu_threads_batch)
    }),
    plain_field("parallel", "parallel", |c| plain(c.parallel)),
    plain_field("loadMode", "load-mode", |c| plain(c.load_mode)),
    plain_field("cpuMoe", "cpu-moe", |c| flag(c.cpu_moe)),
    plain_field("cpuMoeLayers", "n-cpu-moe", |c| plain(c.cpu_moe_layers)),
    plain_field("mainGpu", "main-gpu", |c| plain(c.main_gpu)),
    plain_field("splitMode", "split-mode", |c| plain(c.split_mode)),
    plain_field("tensorSplit", "tensor-split", |c| {
        list(c.tensor_split.as_ref())
    }),
    plain_field("devices", "device", |c| list(c.devices.as_ref())),
    plain_field("ropeScaling", "rope-scaling", |c| plain(c.rope_scaling)),
    plain_field("ropeFrequencyBase", "rope-freq-base", |c| {
        plain(c.rope_frequency_base)
    }),
    plain_field("ropeFrequencyScale", "rope-freq-scale", |c| {
        plain(c.rope_frequency_scale)
    }),
    plain_field("yarnOriginalContext", "yarn-orig-ctx", |c| {
        plain(c.yarn_original_context)
    }),
    plain_field("unifiedKv", "kv-unified", |c| plain(c.unified_kv)),
    plain_field("continuousBatching", "cont-batching", |c| {
        plain(c.continuous_batching)
    }),
    plain_field("offloadProjector", "mmproj-offload", |c| {
        plain(c.offload_projector)
    }),
    field("draftModel", "spec-draft-model", draft_model_path),
    field("loras", "lora", lora_paths),
    plain_field("draftMaxTokens", "spec-draft-n-max", |c| {
        plain(c.draft_max_tokens)
    }),
    plain_field("draftMinTokens", "spec-draft-n-min", |c| {
        plain(c.draft_min_tokens)
    }),
    plain_field("draftGpuLayers", "spec-draft-ngl", |c| {
        plain(c.draft_gpu_layers)
    }),
    plain_field("fit", "fit", |c| on_off(c.fit)),
    plain_field("contextCheckpoints", "ctx-checkpoints", |c| {
        plain(c.context_checkpoints)
    }),
    plain_field("swaFull", "swa-full", |c| flag(c.swa_full)),
    plain_field("imageMinTokens", "image-min-tokens", |c| {
        plain(c.image_min_tokens)
    }),
    plain_field("imageMaxTokens", "image-max-tokens", |c| {
        plain(c.image_max_tokens)
    }),
    plain_field("contextShift", "context-shift", |c| plain(c.context_shift)),
];

/// The load fields only a generative language model takes.
const GENERATIVE_ONLY: &[&str] = &[
    "speculativeType",
    "draftModel",
    "draftProbability",
    "draftMaxTokens",
    "draftMinTokens",
    "draftGpuLayers",
    "contextShift",
    "loras",
];

/// The weights file of the draft model a config names, once the draft is
/// a present llama.cpp model whose weights match the speculative method.
fn draft_model_path(
    config: &LoadConfig,
    model: &ModelRecord,
    library: &[ModelRecord],
) -> Result<Option<String>> {
    let Some(id) = &config.draft_model else {
        return Ok(None);
    };
    if id == &model.id {
        return Err(fail("invalid_config", "A model cannot draft for itself"));
    }
    let draft = library
        .iter()
        .find(|m| &m.id == id && m.engine == model.engine && library::present(m))
        .ok_or_else(|| {
            fail(
                "invalid_config",
                format!("Draft model must be an installed {} model", model.engine),
            )
        })?;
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
    let path = library::weights_path(draft)
        .ok_or_else(|| fail("invalid_config", "Draft model has no weights file"))?;
    if let Some(role) = required_role {
        let info = library::gguf_info(draft)?;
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
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// llama.cpp splits `--lora` at commas; the weights go with each request,
/// as its `FILE:SCALE` form breaks on a drive's colon.
fn lora_paths(
    config: &LoadConfig,
    model: &ModelRecord,
    library: &[ModelRecord],
) -> Result<Option<String>> {
    let Some(applied) = config.loras.as_deref().filter(|list| !list.is_empty()) else {
        return Ok(None);
    };
    let paths = crate::loras::resolve(applied, model, library)?
        .into_iter()
        .map(|(adapter, _)| {
            let path = library::weights_path(adapter)
                .ok_or_else(|| fail("invalid_config", "The LoRA adapter has no weights file"))?
                .to_string_lossy()
                .into_owned();
            if path.contains(',') {
                return Err(fail(
                    "invalid_config",
                    format!(
                        "The runtime cannot load a LoRA adapter from a path with a comma: {path}"
                    ),
                ));
            }
            Ok(path)
        })
        .collect::<Result<Vec<_>>>()?;
    Ok(Some(paths.join(",")))
}

/// Why context shifting is refused for a model with a projector, as the
/// settings document and the refusal both state it.
pub const NO_SHIFT_WITH_PROJECTOR: &str =
    "Context shifting is not supported with a multimodal projector. Use Stop at limit.";

/// Whether a runtime's published options include one, spelled with or
/// without its dashes.
pub fn supports(published: &[String], option: &str) -> bool {
    published
        .iter()
        .any(|s| s == option || s.strip_prefix("--") == Some(option))
}

/// The load fields whose option the runtime does not publish, named as
/// the settings document keys them.
pub fn unsupported(published: &[String]) -> Vec<&'static str> {
    FIELDS
        .iter()
        .filter(|field| !supports(published, field.option))
        .map(|field| field.name)
        .collect()
}

/// The load fields only a generative language model takes, named as the
/// settings document keys them.
pub fn generative_only() -> &'static [&'static str] {
    GENERATIVE_ONLY
}

/// The engine options a resolved set states, as `(option, value)` pairs
/// without the leading dashes. `library` is where a draft model is looked
/// up; only a present llama.cpp model may draft.
pub fn options(
    config: &LoadConfig,
    model: &ModelRecord,
    library: &[ModelRecord],
) -> Result<Vec<(String, String)>> {
    validate(config)?;
    if library::is_draft(model) {
        return Err(fail(
            "invalid_config",
            "Auxiliary draft weights load through a target model's speculative decoding settings",
        ));
    }
    if library::is_adapter(model) {
        return Err(fail(
            "invalid_config",
            "A LoRA adapter loads on its base model, chosen in the base model's settings",
        ));
    }
    if (config.image_min_tokens.is_some()
        || config.image_max_tokens.is_some()
        || config.offload_projector.is_some())
        && library::projector_path(model).is_none()
    {
        return Err(fail(
            "invalid_config",
            "Projector settings require a multimodal projector",
        ));
    }
    if matches!(model.role.as_str(), "embedding" | "rerank") {
        for field in FIELDS.iter().filter(|f| GENERATIVE_ONLY.contains(&f.name)) {
            if field.value(config, model, library)?.is_some() {
                return Err(fail(
                    "invalid_config",
                    "Speculative decoding and context shifting require a generative language model",
                ));
            }
        }
    }
    if config.draft_model.is_none()
        && config.speculative_type == Some(SpeculativeType::DraftMtp)
        && library::gguf_info(model)?.draft_type != Some("draft-mtp")
    {
        return Err(fail(
            "invalid_config",
            "This model has no inline MTP weights; select its matching MTP auxiliary model",
        ));
    }
    let mut out = Vec::new();
    match model.role.as_str() {
        "embedding" => out.push(("embedding".to_owned(), "true".to_owned())),
        "rerank" => out.push(("reranking".to_owned(), "true".to_owned())),
        _ => (),
    }
    // An embedding or rerank model serves an index's work: its process
    // runs below every program of normal priority, so the processor goes
    // to the person's chat model first.
    if matches!(model.role.as_str(), "embedding" | "rerank") {
        out.push(("prio".to_owned(), LOW_PRIORITY.to_owned()));
    }
    // The runtime reads each input of a model that pools a whole input in
    // one physical batch, so an embedding or rerank model's physical batch
    // is its logical one.
    if matches!(model.role.as_str(), "embedding" | "rerank") && config.micro_batch_size.is_none() {
        let batch = config.eval_batch_size.unwrap_or(VECTOR_BATCH);
        out.push(("ubatch-size".to_owned(), batch.to_string()));
    }
    for field in FIELDS {
        if let Some(value) = field.value(config, model, library)? {
            out.push((field.option.to_owned(), value));
        }
    }
    Ok(out)
}

/// The logical batch of an embedding or rerank model whose settings set
/// none, in tokens: the runtime's own.
const VECTOR_BATCH: u32 = 2048;

/// The runtime's `prio` value of a process below normal priority.
const LOW_PRIORITY: &str = "-1";

/// The context a load asks for: the one its settings set, else, for an
/// embedding or rerank model, one logical batch, the longest input the
/// runtime reads at once; its slots share that context.
pub fn asked_context(config: &LoadConfig, model: &ModelRecord) -> Option<u32> {
    config.context_length.or_else(|| {
        matches!(model.role.as_str(), "embedding" | "rerank")
            .then(|| config.eval_batch_size.unwrap_or(VECTOR_BATCH))
    })
}

pub fn validate_supported(
    config: &LoadConfig,
    model: &ModelRecord,
    library: &[ModelRecord],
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
        return Err(fail("invalid_config", NO_SHIFT_WITH_PROJECTOR));
    }
    for (key, value) in options(config, model, library)? {
        preset_line(&key, &value)?;
        if !supports(supported, &key) {
            return Err(fail("invalid_config", format!("The selected runtime does not support {key}. Choose another runtime or clear that setting.")));
        }
    }
    Ok(())
}

pub fn preset_lines(
    config: &LoadConfig,
    model: &ModelRecord,
    library: &[ModelRecord],
) -> Result<String> {
    options(config, model, library)?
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

/// The slots `llama-server` serves where no count is set: four sequences
/// sharing one unified cache.
pub const SERVER_SLOTS: u32 = 4;

/// The engine arguments that change what a load takes, as the fit tool
/// reads them, at the context the load asks for. The tool estimates the
/// server's slots, each with its own recurrent state; a unified cache
/// holds as many cells as one per slot, and the tool takes no argument for
/// it.
pub fn estimate_args(
    config: &LoadConfig,
    model: &ModelRecord,
    library: &[ModelRecord],
) -> Result<Vec<String>> {
    let config = &LoadConfig {
        context_length: asked_context(config, model),
        ..config.clone()
    };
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
        "swa-full",
    ];
    let mut args = Vec::new();
    for (key, value) in options(config, model, library)? {
        if !memory.contains(&key.as_str()) {
            continue;
        }
        if matches!(key.as_str(), "kv-offload" | "cpu-moe" | "swa-full") {
            if value == "true" {
                args.push(format!("--{key}"));
            } else if key == "kv-offload" {
                args.push("--no-kv-offload".to_owned());
            }
        } else {
            args.push(format!("--{key}"));
            args.push(value);
        }
    }
    if config.parallel.is_none() {
        args.push("--parallel".to_owned());
        args.push(SERVER_SLOTS.to_string());
    }
    Ok(args)
}
