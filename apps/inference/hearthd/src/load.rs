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
    pub fn is_empty(&self) -> bool {
        self == &Self::default()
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
    value: fn(&LoadConfig, &ModelRecord, &[ModelRecord]) -> Result<Option<String>>,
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
    Field {
        name: "speculativeType",
        option: "spec-type",
        value: |c, _, _| {
            Ok(c.speculative_type
                .map(|v| value_string(&v))
                .or_else(|| c.draft_model.as_ref().map(|_| "draft-simple".to_owned())))
        },
    },
    Field {
        name: "draftProbability",
        option: "spec-draft-p-min",
        value: |c, _, _| Ok(c.draft_probability.map(|v| v.to_string())),
    },
    Field {
        name: "contextLength",
        option: "ctx-size",
        value: |c, _, _| Ok(c.context_length.map(|v| value_string(&v))),
    },
    Field {
        name: "gpuOffload",
        option: "gpu-layers",
        value: |c, model, _| c.gpu_offload.map(|v| gpu_layers(v, model)).transpose(),
    },
    Field {
        name: "gpuLayers",
        option: "gpu-layers",
        value: |c, _, _| Ok(c.gpu_layers.map(|v| value_string(&v))),
    },
    Field {
        name: "flashAttention",
        option: "flash-attn",
        value: |c, _, _| Ok(on_off(c.flash_attention)),
    },
    Field {
        name: "kvCacheOnGpu",
        option: "kv-offload",
        value: |c, _, _| Ok(c.kv_cache_on_gpu.map(|v| value_string(&v))),
    },
    Field {
        name: "evalBatchSize",
        option: "batch-size",
        value: |c, _, _| Ok(c.eval_batch_size.map(|v| value_string(&v))),
    },
    Field {
        name: "microBatchSize",
        option: "ubatch-size",
        value: |c, _, _| Ok(c.micro_batch_size.map(|v| value_string(&v))),
    },
    Field {
        name: "kCacheQuant",
        option: "cache-type-k",
        value: |c, _, _| Ok(c.k_cache_quant.map(|v| value_string(&v))),
    },
    Field {
        name: "vCacheQuant",
        option: "cache-type-v",
        value: |c, _, _| Ok(c.v_cache_quant.map(|v| value_string(&v))),
    },
    Field {
        name: "cpuThreads",
        option: "threads",
        value: |c, _, _| Ok(c.cpu_threads.map(|v| value_string(&v))),
    },
    Field {
        name: "cpuThreadsBatch",
        option: "threads-batch",
        value: |c, _, _| Ok(c.cpu_threads_batch.map(|v| value_string(&v))),
    },
    Field {
        name: "parallel",
        option: "parallel",
        value: |c, _, _| Ok(c.parallel.map(|v| value_string(&v))),
    },
    Field {
        name: "loadMode",
        option: "load-mode",
        value: |c, _, _| Ok(c.load_mode.map(|v| value_string(&v))),
    },
    Field {
        name: "cpuMoe",
        option: "cpu-moe",
        value: |c, _, _| Ok(flag(c.cpu_moe)),
    },
    Field {
        name: "cpuMoeLayers",
        option: "n-cpu-moe",
        value: |c, _, _| Ok(c.cpu_moe_layers.map(|v| value_string(&v))),
    },
    Field {
        name: "mainGpu",
        option: "main-gpu",
        value: |c, _, _| Ok(c.main_gpu.map(|v| value_string(&v))),
    },
    Field {
        name: "splitMode",
        option: "split-mode",
        value: |c, _, _| Ok(c.split_mode.map(|v| value_string(&v))),
    },
    Field {
        name: "tensorSplit",
        option: "tensor-split",
        value: |c, _, _| Ok(list(c.tensor_split.as_ref())),
    },
    Field {
        name: "devices",
        option: "device",
        value: |c, _, _| Ok(list(c.devices.as_ref())),
    },
    Field {
        name: "ropeScaling",
        option: "rope-scaling",
        value: |c, _, _| Ok(c.rope_scaling.map(|v| value_string(&v))),
    },
    Field {
        name: "ropeFrequencyBase",
        option: "rope-freq-base",
        value: |c, _, _| Ok(c.rope_frequency_base.map(|v| value_string(&v))),
    },
    Field {
        name: "ropeFrequencyScale",
        option: "rope-freq-scale",
        value: |c, _, _| Ok(c.rope_frequency_scale.map(|v| value_string(&v))),
    },
    Field {
        name: "yarnOriginalContext",
        option: "yarn-orig-ctx",
        value: |c, _, _| Ok(c.yarn_original_context.map(|v| value_string(&v))),
    },
    Field {
        name: "unifiedKv",
        option: "kv-unified",
        value: |c, _, _| Ok(c.unified_kv.map(|v| value_string(&v))),
    },
    Field {
        name: "continuousBatching",
        option: "cont-batching",
        value: |c, _, _| Ok(c.continuous_batching.map(|v| value_string(&v))),
    },
    Field {
        name: "offloadProjector",
        option: "mmproj-offload",
        value: |c, _, _| Ok(c.offload_projector.map(|v| value_string(&v))),
    },
    Field {
        name: "draftModel",
        option: "spec-draft-model",
        value: draft_model_path,
    },
    Field {
        name: "draftMaxTokens",
        option: "spec-draft-n-max",
        value: |c, _, _| Ok(c.draft_max_tokens.map(|v| value_string(&v))),
    },
    Field {
        name: "draftMinTokens",
        option: "spec-draft-n-min",
        value: |c, _, _| Ok(c.draft_min_tokens.map(|v| value_string(&v))),
    },
    Field {
        name: "draftGpuLayers",
        option: "spec-draft-ngl",
        value: |c, _, _| Ok(c.draft_gpu_layers.map(|v| value_string(&v))),
    },
    Field {
        name: "fit",
        option: "fit",
        value: |c, _, _| Ok(on_off(c.fit)),
    },
    Field {
        name: "contextCheckpoints",
        option: "ctx-checkpoints",
        value: |c, _, _| Ok(c.context_checkpoints.map(|v| value_string(&v))),
    },
    Field {
        name: "swaFull",
        option: "swa-full",
        value: |c, _, _| Ok(flag(c.swa_full)),
    },
    Field {
        name: "imageMinTokens",
        option: "image-min-tokens",
        value: |c, _, _| Ok(c.image_min_tokens.map(|v| value_string(&v))),
    },
    Field {
        name: "imageMaxTokens",
        option: "image-max-tokens",
        value: |c, _, _| Ok(c.image_max_tokens.map(|v| value_string(&v))),
    },
    Field {
        name: "contextShift",
        option: "context-shift",
        value: |c, _, _| Ok(c.context_shift.map(|v| value_string(&v))),
    },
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
        .find(|m| &m.id == id && m.engine == "llama.cpp" && library::present(m))
        .ok_or_else(|| {
            fail(
                "invalid_config",
                "Draft model must be an installed llama.cpp model",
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
    for field in FIELDS {
        if let Some(value) = (field.value)(config, model, library)? {
            out.push((field.option.to_owned(), value));
        }
    }
    Ok(out)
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

pub fn estimate_args(
    config: &LoadConfig,
    model: &ModelRecord,
    library: &[ModelRecord],
) -> Result<Vec<String>> {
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
    for (key, value) in options(config, model, library)? {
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
