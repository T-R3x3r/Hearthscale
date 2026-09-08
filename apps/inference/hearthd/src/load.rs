//! The settings a model is loaded with: the five in the open and the seven
//! behind a disclosure, the one cross-field rule between them, the user's
//! per-model defaults, and how a resolved set reaches llama.cpp — as a
//! section body in the router preset, and as the arguments the fit
//! estimator projects device memory from.
//!
//! A field no layer states is left out, so the engine's own default
//! decides it.

use std::collections::HashMap;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use crate::fail::fail;
use crate::library::{self, ModelRecord};
use crate::paths;

/// How much of the model the device holds: a fraction of its layers, none
/// of them, or all of them.
#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum GpuOffload {
    Ratio(f64),
    Whole(OffloadEnd),
}

#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OffloadEnd {
    Off,
    Max,
}

/// A KV cache element type llama.cpp accepts.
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

impl CacheType {
    pub fn as_str(self) -> &'static str {
        match self {
            CacheType::F32 => "f32",
            CacheType::F16 => "f16",
            CacheType::Bf16 => "bf16",
            CacheType::Q8 => "q8_0",
            CacheType::Q51 => "q5_1",
            CacheType::Q50 => "q5_0",
            CacheType::Q41 => "q4_1",
            CacheType::Q40 => "q4_0",
            CacheType::Iq4Nl => "iq4_nl",
        }
    }
}

/// One layer of load settings: the catalogue's, the user's per-model
/// default, or a request's. Every field is optional, and the field a
/// layer leaves out is the field the layer below it decides.
#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
pub struct LoadConfig {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_length: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gpu_offload: Option<GpuOffload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub flash_attention: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub kv_cache_on_gpu: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub eval_batch_size: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub k_cache_quant: Option<CacheType>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub v_cache_quant: Option<CacheType>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cpu_threads: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parallel: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub keep_in_memory: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mmap: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub seed: Option<i64>,
}

impl LoadConfig {
    /// This set with every field `over` states replacing it — one step of
    /// the resolution order.
    pub fn with(&self, over: &LoadConfig) -> LoadConfig {
        LoadConfig {
            context_length: over.context_length.or(self.context_length),
            gpu_offload: over.gpu_offload.or(self.gpu_offload),
            flash_attention: over.flash_attention.or(self.flash_attention),
            kv_cache_on_gpu: over.kv_cache_on_gpu.or(self.kv_cache_on_gpu),
            eval_batch_size: over.eval_batch_size.or(self.eval_batch_size),
            k_cache_quant: over.k_cache_quant.or(self.k_cache_quant),
            v_cache_quant: over.v_cache_quant.or(self.v_cache_quant),
            cpu_threads: over.cpu_threads.or(self.cpu_threads),
            parallel: over.parallel.or(self.parallel),
            keep_in_memory: over.keep_in_memory.or(self.keep_in_memory),
            mmap: over.mmap.or(self.mmap),
            seed: over.seed.or(self.seed),
        }
    }
}

/// The rules a resolved set must meet before any engine is asked for it.
pub fn validate(config: &LoadConfig) -> Result<()> {
    if let Some(GpuOffload::Ratio(ratio)) = config.gpu_offload {
        if !(0.0..=1.0).contains(&ratio) {
            return Err(fail(
                "invalid_config",
                format!("gpuOffload {ratio} is outside 0..1; the ends are \"off\" and \"max\""),
            ));
        }
    }
    if let Some(v) = config.v_cache_quant {
        if v != CacheType::F16 && config.flash_attention != Some(true) {
            return Err(fail(
                "invalid_config",
                format!(
                    "vCacheQuant {} needs flashAttention on: llama.cpp holds a V cache in \
                     anything but f16 only with flash attention",
                    v.as_str()
                ),
            ));
        }
    }
    Ok(())
}

/// `--n-gpu-layers` for an offload setting: a ratio is taken of the layer
/// count the weights state.
fn gpu_layers(offload: GpuOffload, model: &ModelRecord) -> Result<String> {
    match offload {
        GpuOffload::Whole(OffloadEnd::Max) => Ok("all".into()),
        GpuOffload::Whole(OffloadEnd::Off) => Ok("0".into()),
        GpuOffload::Ratio(ratio) => {
            let weights = library::weights_path(model)
                .with_context(|| format!("{} has no weights file", model.id))?;
            let layers = crate::gguf::inspect(&weights)?
                .block_count
                .with_context(|| format!("{} states no layer count", model.id))?;
            Ok(((ratio * f64::from(layers)).round() as u32).to_string())
        }
    }
}

/// The model's section body in the router preset: one llama.cpp long
/// option per line, and no line for a setting no layer stated.
pub fn preset_lines(config: &LoadConfig, model: &ModelRecord) -> Result<String> {
    let mut out = String::new();
    let mut line = |key: &str, value: String| out.push_str(&format!("{key} = {value}\n"));
    if let Some(ctx) = config.context_length {
        line("ctx-size", ctx.to_string());
    }
    if let Some(offload) = config.gpu_offload {
        line("gpu-layers", gpu_layers(offload, model)?);
    }
    if let Some(fa) = config.flash_attention {
        line("flash-attn", if fa { "on".into() } else { "off".into() });
    }
    if let Some(kv) = config.kv_cache_on_gpu {
        line("kv-offload", kv.to_string());
    }
    if let Some(batch) = config.eval_batch_size {
        line("batch-size", batch.to_string());
    }
    if let Some(k) = config.k_cache_quant {
        line("cache-type-k", k.as_str().into());
    }
    if let Some(v) = config.v_cache_quant {
        line("cache-type-v", v.as_str().into());
    }
    if let Some(threads) = config.cpu_threads {
        line("threads", threads.to_string());
    }
    if let Some(parallel) = config.parallel {
        line("parallel", parallel.to_string());
    }
    if let Some(keep) = config.keep_in_memory {
        line("mlock", keep.to_string());
    }
    if let Some(mmap) = config.mmap {
        line("mmap", mmap.to_string());
    }
    if let Some(seed) = config.seed {
        line("seed", seed.to_string());
    }
    Ok(out)
}

/// The arguments `llama-fit-params` projects device memory from: the
/// settings that change what is allocated, and nothing else.
pub fn estimate_args(config: &LoadConfig, model: &ModelRecord) -> Result<Vec<String>> {
    let mut args = Vec::new();
    if let Some(ctx) = config.context_length {
        args.push("-c".into());
        args.push(ctx.to_string());
    }
    if let Some(offload) = config.gpu_offload {
        args.push("-ngl".into());
        args.push(gpu_layers(offload, model)?);
    }
    if let Some(fa) = config.flash_attention {
        args.push("-fa".into());
        args.push(if fa { "on".into() } else { "off".into() });
    }
    if config.kv_cache_on_gpu == Some(false) {
        args.push("--no-kv-offload".into());
    }
    if let Some(batch) = config.eval_batch_size {
        args.push("-b".into());
        args.push(batch.to_string());
    }
    if let Some(k) = config.k_cache_quant {
        args.push("-ctk".into());
        args.push(k.as_str().into());
    }
    if let Some(v) = config.v_cache_quant {
        args.push("-ctv".into());
        args.push(v.as_str().into());
    }
    if let Some(parallel) = config.parallel {
        args.push("-np".into());
        args.push(parallel.to_string());
    }
    Ok(args)
}

/// The user's per-model defaults, one JSON object under the data root:
/// model id → the settings that model loads with.
pub fn read_defaults() -> HashMap<String, LoadConfig> {
    std::fs::read_to_string(paths::model_defaults_file())
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

pub fn write_defaults(defaults: &HashMap<String, LoadConfig>) -> Result<()> {
    std::fs::write(
        paths::model_defaults_file(),
        serde_json::to_string_pretty(defaults).expect("model defaults serialise"),
    )?;
    Ok(())
}
