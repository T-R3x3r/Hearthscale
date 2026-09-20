//! Per-model overrides, validation, persistence and request defaults.

use crate::{fail::fail, load::LoadConfig};
use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};

#[derive(Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum StructuredOutput {
    Text,
    JsonObject,
    JsonSchema {
        schema: serde_json::Map<String, Value>,
    },
}

#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
pub struct GenerationConfig {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub structured_output: Option<StructuredOutput>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub grammar: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub logit_bias: Option<BTreeMap<String, f64>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub logprobs: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub top_logprobs: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub temperature: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub top_k: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub top_p: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min_p: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub typical_p: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repeat_penalty: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repeat_last_n: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub presence_penalty: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub frequency_penalty: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_tokens: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub seed: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stop: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub xtc_probability: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub xtc_threshold: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dry_multiplier: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dry_base: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dry_allowed_length: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dry_penalty_last_n: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mirostat: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mirostat_tau: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mirostat_eta: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub n_keep: Option<i32>,
}
impl GenerationConfig {
    pub fn with(&self, over: &Self) -> Self {
        Self {
            structured_output: if over.grammar.is_some() && over.structured_output.is_none() {
                None
            } else {
                over.structured_output
                    .clone()
                    .or_else(|| self.structured_output.clone())
            },
            grammar: if over.structured_output.is_some() && over.grammar.is_none() {
                None
            } else {
                over.grammar.clone().or_else(|| self.grammar.clone())
            },
            logit_bias: over.logit_bias.clone().or_else(|| self.logit_bias.clone()),
            logprobs: over.logprobs.or(self.logprobs),
            top_logprobs: if over.logprobs == Some(false) && over.top_logprobs.is_none() {
                None
            } else {
                over.top_logprobs.or(self.top_logprobs)
            },
            temperature: over
                .temperature
                .clone()
                .or_else(|| self.temperature.clone()),
            top_k: over.top_k.clone().or_else(|| self.top_k.clone()),
            top_p: over.top_p.clone().or_else(|| self.top_p.clone()),
            min_p: over.min_p.clone().or_else(|| self.min_p.clone()),
            typical_p: over.typical_p.clone().or_else(|| self.typical_p.clone()),
            repeat_penalty: over
                .repeat_penalty
                .clone()
                .or_else(|| self.repeat_penalty.clone()),
            repeat_last_n: over
                .repeat_last_n
                .clone()
                .or_else(|| self.repeat_last_n.clone()),
            presence_penalty: over
                .presence_penalty
                .clone()
                .or_else(|| self.presence_penalty.clone()),
            frequency_penalty: over
                .frequency_penalty
                .clone()
                .or_else(|| self.frequency_penalty.clone()),
            max_tokens: over.max_tokens.clone().or_else(|| self.max_tokens.clone()),
            seed: over.seed.clone().or_else(|| self.seed.clone()),
            stop: over.stop.clone().or_else(|| self.stop.clone()),
            xtc_probability: over
                .xtc_probability
                .clone()
                .or_else(|| self.xtc_probability.clone()),
            xtc_threshold: over
                .xtc_threshold
                .clone()
                .or_else(|| self.xtc_threshold.clone()),
            dry_multiplier: over
                .dry_multiplier
                .clone()
                .or_else(|| self.dry_multiplier.clone()),
            dry_base: over.dry_base.clone().or_else(|| self.dry_base.clone()),
            dry_allowed_length: over
                .dry_allowed_length
                .clone()
                .or_else(|| self.dry_allowed_length.clone()),
            dry_penalty_last_n: over
                .dry_penalty_last_n
                .clone()
                .or_else(|| self.dry_penalty_last_n.clone()),
            mirostat: over.mirostat.clone().or_else(|| self.mirostat.clone()),
            mirostat_tau: over
                .mirostat_tau
                .clone()
                .or_else(|| self.mirostat_tau.clone()),
            mirostat_eta: over
                .mirostat_eta
                .clone()
                .or_else(|| self.mirostat_eta.clone()),
            n_keep: over.n_keep.clone().or_else(|| self.n_keep.clone()),
        }
    }
    pub fn is_empty(&self) -> bool {
        self == &Self::default()
    }
}

#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
pub struct PromptConfig {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub enable_thinking: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub chat_template_kwargs: Option<serde_json::Map<String, Value>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub system_prompt: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub chat_template: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reasoning_budget: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reasoning_budget_message: Option<String>,
}
impl PromptConfig {
    pub fn with(&self, over: &Self) -> Self {
        Self {
            enable_thinking: over.enable_thinking.or(self.enable_thinking),
            chat_template_kwargs: over
                .chat_template_kwargs
                .clone()
                .or_else(|| self.chat_template_kwargs.clone()),
            system_prompt: over
                .system_prompt
                .clone()
                .or_else(|| self.system_prompt.clone()),
            chat_template: over
                .chat_template
                .clone()
                .or_else(|| self.chat_template.clone()),
            reasoning_budget: over
                .reasoning_budget
                .clone()
                .or_else(|| self.reasoning_budget.clone()),
            reasoning_budget_message: over
                .reasoning_budget_message
                .clone()
                .or_else(|| self.reasoning_budget_message.clone()),
        }
    }
    pub fn is_empty(&self) -> bool {
        self == &Self::default()
    }
}

#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
pub struct ImageConfig {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub steps: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cfg_scale: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub seed: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub negative_prompt: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sampler: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scheduler: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub offload_to_cpu: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub clip_on_cpu: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub vae_on_cpu: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub vae_tiling: Option<bool>,
}
impl ImageConfig {
    pub fn with(&self, over: &Self) -> Self {
        Self {
            width: over.width.clone().or_else(|| self.width.clone()),
            height: over.height.clone().or_else(|| self.height.clone()),
            steps: over.steps.clone().or_else(|| self.steps.clone()),
            cfg_scale: over.cfg_scale.clone().or_else(|| self.cfg_scale.clone()),
            seed: over.seed.clone().or_else(|| self.seed.clone()),
            negative_prompt: over
                .negative_prompt
                .clone()
                .or_else(|| self.negative_prompt.clone()),
            sampler: over.sampler.clone().or_else(|| self.sampler.clone()),
            scheduler: over.scheduler.clone().or_else(|| self.scheduler.clone()),
            offload_to_cpu: over.offload_to_cpu.or(self.offload_to_cpu),
            clip_on_cpu: over.clip_on_cpu.or(self.clip_on_cpu),
            vae_on_cpu: over.vae_on_cpu.or(self.vae_on_cpu),
            vae_tiling: over.vae_tiling.or(self.vae_tiling),
        }
    }
    pub fn is_empty(&self) -> bool {
        self == &Self::default()
    }
}

#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
pub struct AudioConfig {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub threads: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub language: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub translate: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub speaker: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub speed: Option<f32>,
}
impl AudioConfig {
    pub fn with(&self, over: &Self) -> Self {
        Self {
            threads: over.threads.clone().or_else(|| self.threads.clone()),
            language: over.language.clone().or_else(|| self.language.clone()),
            translate: over.translate.clone().or_else(|| self.translate.clone()),
            speaker: over.speaker.clone().or_else(|| self.speaker.clone()),
            speed: over.speed.clone().or_else(|| self.speed.clone()),
        }
    }
    pub fn is_empty(&self) -> bool {
        self == &Self::default()
    }
}

#[derive(Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
pub struct ModelSettings {
    #[serde(skip_serializing_if = "crate::music::MusicConfig::is_empty")]
    pub music: crate::music::MusicConfig,
    pub load: LoadConfig,
    #[serde(skip_serializing_if = "GenerationConfig::is_empty")]
    pub generation: GenerationConfig,
    #[serde(skip_serializing_if = "PromptConfig::is_empty")]
    pub prompt: PromptConfig,
    #[serde(skip_serializing_if = "ImageConfig::is_empty")]
    pub image: ImageConfig,
    #[serde(skip_serializing_if = "AudioConfig::is_empty")]
    pub audio: AudioConfig,
}

impl ModelSettings {
    pub fn with(&self, over: &Self) -> Self {
        Self {
            load: self.load.with(&over.load),
            music: self.music.with(&over.music),
            generation: self.generation.with(&over.generation),
            prompt: self.prompt.with(&over.prompt),
            image: self.image.with(&over.image),
            audio: self.audio.with(&over.audio),
        }
    }
    pub fn validate(&self) -> Result<()> {
        crate::load::validate(&self.load)?;
        self.music.validate()?;
        self.generation.validate()?;
        self.prompt.validate()?;
        self.image.validate()?;
        self.audio.validate()
    }

    pub fn validate_for(
        &self,
        model: &crate::library::ModelRecord,
        options: &[String],
        values: &BTreeMap<String, Vec<String>>,
    ) -> Result<()> {
        self.validate()?;
        if model.role != "music" && !self.music.is_empty() {
            return Err(fail(
                "invalid_config",
                "Music settings require a music model",
            ));
        }
        if crate::library::is_draft(model) {
            if self != &Self::default() {
                return Err(fail("invalid_config", "Auxiliary draft settings belong to the target model's speculative decoding controls"));
            }
            return Ok(());
        }
        if model.engine == "llama.cpp" {
            if matches!(model.role.as_str(), "embedding" | "rerank")
                && (!self.generation.is_empty() || !self.prompt.is_empty())
            {
                return Err(fail(
                    "invalid_config",
                    "Embedding and reranking models do not use chat generation or prompt settings",
                ));
            }
            if !self.image.is_empty() || !self.audio.is_empty() {
                return Err(fail(
                    "invalid_config",
                    "Image and audio settings require their corresponding model runtimes",
                ));
            }
            crate::load::validate_supported(&self.load, model, options, values)?;
            for (set, option) in [
                (
                    self.generation
                        .structured_output
                        .as_ref()
                        .is_some_and(|value| !matches!(value, StructuredOutput::Text)),
                    "json-schema",
                ),
                (self.generation.grammar.is_some(), "grammar"),
                (self.generation.logit_bias.is_some(), "logit-bias"),
                (
                    self.prompt.enable_thinking.is_some()
                        || self.prompt.chat_template_kwargs.is_some(),
                    "chat-template-kwargs",
                ),
                (
                    self.prompt.enable_thinking.is_some()
                        || self.prompt.chat_template_kwargs.is_some(),
                    "jinja",
                ),
                (self.prompt.chat_template.is_some(), "chat-template-file"),
                (self.prompt.reasoning_budget.is_some(), "reasoning-budget"),
                (
                    self.prompt.reasoning_budget_message.is_some(),
                    "reasoning-budget-message",
                ),
            ] {
                if set
                    && !options
                        .iter()
                        .any(|value| value == option || value == &format!("--{option}"))
                {
                    return Err(fail(
                        "invalid_config",
                        format!("The selected runtime does not support {option}"),
                    ));
                }
            }
        } else {
            if self.load != LoadConfig::default()
                || !self.generation.is_empty()
                || !self.prompt.is_empty()
            {
                return Err(fail(
                    "invalid_config",
                    "Text settings require a text runtime",
                ));
            }
            if model.engine != "stable-diffusion.cpp" && !self.image.is_empty() {
                return Err(fail(
                    "invalid_config",
                    "Image settings require an image runtime",
                ));
            }
            if model.engine == "stable-diffusion.cpp" {
                self.image.validate_supported(options, values)?;
            }
            if !matches!(model.role.as_str(), "speech" | "transcription") && !self.audio.is_empty()
            {
                return Err(fail(
                    "invalid_config",
                    "Audio settings require an audio model",
                ));
            }
            if model.role == "speech" && self.audio.translate.is_some() {
                return Err(fail(
                    "invalid_config",
                    "Translation is a transcription setting",
                ));
            }
            if model.role == "speech"
                && self.audio.language.is_some()
                && !model.files.iter().any(|file| file.part == "kokoro")
            {
                return Err(fail(
                    "invalid_config",
                    "Language selection requires a Kokoro speech model",
                ));
            }
            if model.role == "transcription"
                && (self.audio.speaker.is_some() || self.audio.speed.is_some())
            {
                return Err(fail(
                    "invalid_config",
                    "Speaker and speed are speech generation settings",
                ));
            }
        }
        Ok(())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelSettingsDocument {
    pub overrides: ModelSettings,
    pub catalog: ModelSettings,
    pub effective: ModelSettings,
    pub loaded: Option<LoadConfig>,
    pub supported_options: Vec<String>,
    pub supported_values: BTreeMap<String, Vec<String>>,
    pub unavailable_settings: HashMap<String, String>,
    pub unavailable_values: HashMap<String, HashMap<String, String>>,
    pub files: Vec<ModelFileInfo>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelFileInfo {
    pub filename: String,
    pub size_bytes: u64,
    pub part: String,
}

fn range(name: &str, value: Option<f64>, min: f64, max: f64) -> Result<()> {
    if value.is_some_and(|v| !v.is_finite() || v < min || v > max) {
        return Err(fail(
            "invalid_config",
            format!("{name} must be between {min} and {max}"),
        ));
    }
    Ok(())
}

fn validate_json_setting(name: &str, value: &Value) -> Result<()> {
    let encoded = serde_json::to_string(value)?;
    if encoded.len() > 262144 || encoded.contains("\\u0000") {
        return Err(fail(
            "invalid_config",
            format!("{name} must be under 256 KiB without null characters"),
        ));
    }
    Ok(())
}

fn validate_schema_refs(value: &Value) -> Result<()> {
    match value {
        Value::Object(values) => {
            if let Some(reference) = values.get("$ref") {
                if !reference
                    .as_str()
                    .is_some_and(|value| value.starts_with('#'))
                {
                    return Err(fail(
                        "invalid_config",
                        "JSON schemas may reference local definitions only",
                    ));
                }
            }
            for value in values.values() {
                validate_schema_refs(value)?;
            }
        }
        Value::Array(values) => {
            for value in values {
                validate_schema_refs(value)?;
            }
        }
        _ => (),
    }
    Ok(())
}

impl GenerationConfig {
    pub fn validate(&self) -> Result<()> {
        for (name, value) in [
            ("topK", self.top_k),
            ("dryAllowedLength", self.dry_allowed_length),
        ] {
            if value.is_some_and(|value| value > i32::MAX as u32) {
                return Err(fail(
                    "invalid_config",
                    format!("{name} must fit a signed 32-bit integer"),
                ));
            }
        }
        if self.grammar.is_some()
            && self
                .structured_output
                .as_ref()
                .is_some_and(|value| !matches!(value, StructuredOutput::Text))
        {
            return Err(fail(
                "invalid_config",
                "Choose a JSON output format or a grammar, not both",
            ));
        }
        if self.grammar.as_ref().is_some_and(|value| {
            value.trim().is_empty() || value.len() > 262144 || value.contains('\0')
        }) {
            return Err(fail(
                "invalid_config",
                "Grammar must contain 1 to 262144 bytes without null characters",
            ));
        }
        if let Some(StructuredOutput::JsonSchema { schema }) = &self.structured_output {
            let value = Value::Object(schema.clone());
            validate_json_setting("JSON schema", &value)?;
            validate_schema_refs(&value)?;
        }
        if self.logit_bias.as_ref().is_some_and(|values| {
            values.len() > 4096
                || values.iter().any(|(key, value)| {
                    key.is_empty()
                        || !key.bytes().all(|ch| ch.is_ascii_digit())
                        || key.parse::<i32>().is_err()
                        || !value.is_finite()
                        || !(-100.0..=100.0).contains(value)
                })
        }) {
            return Err(fail(
                "invalid_config",
                "Logit bias requires at most 4096 token IDs with values from -100 to 100",
            ));
        }
        if self.top_logprobs.is_some_and(|value| value > 20)
            || (self.top_logprobs.is_some() && self.logprobs != Some(true))
        {
            return Err(fail(
                "invalid_config",
                "Top log probabilities must be 0 to 20 with log probabilities enabled",
            ));
        }
        if self
            .seed
            .is_some_and(|seed| !(-1..=i64::from(u32::MAX)).contains(&seed))
        {
            return Err(fail(
                "invalid_config",
                "Seed must be -1 or an unsigned 32-bit integer",
            ));
        }
        range("temperature", self.temperature, 0.0, 100.0)?;
        for (name, value) in [
            ("topP", self.top_p),
            ("minP", self.min_p),
            ("typicalP", self.typical_p),
            ("xtcProbability", self.xtc_probability),
            ("xtcThreshold", self.xtc_threshold),
        ] {
            range(name, value, 0.0, 1.0)?;
        }
        for (name, value) in [
            ("repeatPenalty", self.repeat_penalty),
            ("dryMultiplier", self.dry_multiplier),
            ("mirostatTau", self.mirostat_tau),
            ("mirostatEta", self.mirostat_eta),
        ] {
            range(name, value, 0.0, 1000.0)?;
        }
        range("dryBase", self.dry_base, 1.0, 1000.0)?;
        range("presencePenalty", self.presence_penalty, -2.0, 2.0)?;
        range("frequencyPenalty", self.frequency_penalty, -2.0, 2.0)?;
        if self.max_tokens.is_some_and(|n| n < -1 || n == 0) || self.n_keep.is_some_and(|n| n < -1)
        {
            return Err(fail(
                "invalid_config",
                "Token counts must be non-negative, or -1 for unlimited",
            ));
        }
        if self.repeat_last_n.is_some_and(|value| value < 0)
            || self.dry_penalty_last_n.is_some_and(|value| value < 0)
        {
            return Err(fail(
                "invalid_config",
                "Repetition lookback and DRY penalty range must be non-negative",
            ));
        }
        if self.mirostat.is_some_and(|v| v > 2) {
            return Err(fail("invalid_config", "Mirostat must be 0, 1 or 2"));
        }
        if self
            .stop
            .as_ref()
            .is_some_and(|v| v.len() > 64 || v.iter().any(|s| s.is_empty() || s.len() > 4096))
        {
            return Err(fail(
                "invalid_config",
                "Use at most 64 non-empty stop sequences, each at most 4096 bytes",
            ));
        }
        Ok(())
    }
    pub fn apply(&self, request: &mut serde_json::Map<String, Value>) {
        if !["response_format", "json_schema", "grammar"]
            .iter()
            .any(|key| request.contains_key(*key))
        {
            if let Some(grammar) = &self.grammar {
                request.insert("grammar".into(), json!(grammar));
            } else if let Some(format) = &self.structured_output {
                let format = match format {
                    StructuredOutput::Text => json!({"type": "text"}),
                    StructuredOutput::JsonObject => json!({"type": "json_object"}),
                    StructuredOutput::JsonSchema { schema } => {
                        json!({"type": "json_schema", "json_schema": {"name": "response", "schema": schema}})
                    }
                };
                request.insert("response_format".into(), format);
            }
        }
        if let Some(value) = &self.logit_bias {
            request.entry("logit_bias").or_insert_with(|| json!(value));
        }
        if let Some(value) = self.logprobs {
            request.entry("logprobs").or_insert(json!(value));
        }
        if request.get("logprobs").and_then(Value::as_bool) == Some(true) {
            if let Some(value) = self.top_logprobs {
                request.entry("top_logprobs").or_insert(json!(value));
            }
        }
        if let Some(value) = &self.temperature {
            request.entry("temperature").or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.top_k {
            request.entry("top_k").or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.top_p {
            request.entry("top_p").or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.min_p {
            request.entry("min_p").or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.typical_p {
            request.entry("typical_p").or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.repeat_penalty {
            request
                .entry("repeat_penalty")
                .or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.repeat_last_n {
            request
                .entry("repeat_last_n")
                .or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.presence_penalty {
            request
                .entry("presence_penalty")
                .or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.frequency_penalty {
            request
                .entry("frequency_penalty")
                .or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.max_tokens {
            if !request.contains_key("max_completion_tokens") {
                request.entry("max_tokens").or_insert_with(|| json!(value));
            }
        }
        if let Some(value) = &self.seed {
            request.entry("seed").or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.stop {
            request.entry("stop").or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.xtc_probability {
            request
                .entry("xtc_probability")
                .or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.xtc_threshold {
            request
                .entry("xtc_threshold")
                .or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.dry_multiplier {
            request
                .entry("dry_multiplier")
                .or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.dry_base {
            request.entry("dry_base").or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.dry_allowed_length {
            request
                .entry("dry_allowed_length")
                .or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.dry_penalty_last_n {
            request
                .entry("dry_penalty_last_n")
                .or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.mirostat {
            request.entry("mirostat").or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.mirostat_tau {
            request
                .entry("mirostat_tau")
                .or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.mirostat_eta {
            request
                .entry("mirostat_eta")
                .or_insert_with(|| json!(value));
        }
        if let Some(value) = &self.n_keep {
            request.entry("n_keep").or_insert_with(|| json!(value));
        }
    }
}

impl PromptConfig {
    pub fn validate(&self) -> Result<()> {
        if let Some(kwargs) = &self.chat_template_kwargs {
            validate_json_setting("Template parameters", &Value::Object(kwargs.clone()))?;
            if kwargs.contains_key("enable_thinking") {
                return Err(fail(
                    "invalid_config",
                    "Use the thinking setting instead of an enable_thinking template parameter",
                ));
            }
        }
        for value in [
            &self.system_prompt,
            &self.chat_template,
            &self.reasoning_budget_message,
        ]
        .into_iter()
        .flatten()
        {
            if value.len() > 262144 || value.contains('\0') {
                return Err(fail(
                    "invalid_config",
                    "Prompt settings must be under 256 KiB without null characters",
                ));
            }
        }
        if self.reasoning_budget.is_some_and(|v| v < -1) {
            return Err(fail(
                "invalid_config",
                "Reasoning budget must be -1 or non-negative",
            ));
        }
        Ok(())
    }
    pub fn apply(&self, request: &mut serde_json::Map<String, Value>) -> Result<()> {
        if self.enable_thinking.is_some() || self.chat_template_kwargs.is_some() {
            let kwargs = request
                .entry("chat_template_kwargs")
                .or_insert_with(|| json!({}))
                .as_object_mut()
                .context("chat_template_kwargs must be an object")?;
            if let Some(defaults) = &self.chat_template_kwargs {
                for (key, value) in defaults {
                    kwargs.entry(key.clone()).or_insert_with(|| value.clone());
                }
            }
            if let Some(thinking) = self.enable_thinking {
                kwargs.entry("enable_thinking").or_insert(json!(thinking));
            }
        }
        if let Some(budget) = self.reasoning_budget {
            if !request.contains_key("thinking_budget_tokens") {
                request
                    .entry("reasoning_budget_tokens")
                    .or_insert(json!(budget));
            }
        }
        if let Some(message) = &self.reasoning_budget_message {
            request
                .entry("reasoning_budget_message")
                .or_insert_with(|| json!(message));
        }
        let messages = request
            .get_mut("messages")
            .and_then(Value::as_array_mut)
            .context("messages must be an array")?;
        if let Some(system) = self.system_prompt.as_ref().filter(|s| !s.is_empty()) {
            if !messages.iter().any(|m| {
                matches!(
                    m.get("role").and_then(Value::as_str),
                    Some("system" | "developer")
                )
            }) {
                messages.insert(0, json!({"role": "system", "content": system}));
            }
        }
        Ok(())
    }
    pub fn preset_lines(&self) -> Result<String> {
        let mut out = String::new();
        if self.enable_thinking.is_some()
            || self.chat_template_kwargs.is_some()
            || self.chat_template.as_ref().is_some_and(|s| !s.is_empty())
        {
            out.push_str("jinja = true\n");
        }
        if let Some(template) = self.chat_template.as_ref().filter(|s| !s.is_empty()) {
            use sha2::{Digest, Sha256};
            let folder = crate::paths::data_dir().join("templates");
            std::fs::create_dir_all(&folder)?;
            let file = folder.join(format!(
                "{}.jinja",
                hex::encode(Sha256::digest(template.as_bytes()))
            ));
            if !file.exists() {
                std::fs::write(&file, template)?;
            }
            out.push_str(&crate::load::preset_line(
                "chat-template-file",
                &file.to_string_lossy(),
            )?);
        }
        Ok(out)
    }
}

impl ImageConfig {
    pub fn validate_supported(
        &self,
        options: &[String],
        values: &BTreeMap<String, Vec<String>>,
    ) -> Result<()> {
        self.validate()?;
        for (enabled, option) in [
            (self.offload_to_cpu, "--offload-to-cpu"),
            (self.clip_on_cpu, "--clip-on-cpu"),
            (self.vae_on_cpu, "--vae-on-cpu"),
            (self.vae_tiling, "--vae-tiling"),
        ] {
            if enabled == Some(true) && !options.iter().any(|value| value == option) {
                return Err(fail("invalid_config", format!("The selected image runtime does not support {option}. Choose another runtime or clear that setting.")));
            }
        }
        for (selected, option) in [
            (&self.sampler, "--sampling-method"),
            (&self.scheduler, "--scheduler"),
        ] {
            if let Some(selected) = selected {
                let choices = values.get(option).ok_or_else(|| fail("invalid_config", format!("The selected image runtime did not publish choices for {option}. Clear that setting to use its default.")))?;
                if !choices.contains(selected) {
                    return Err(fail(
                        "invalid_config",
                        format!("The selected image runtime does not support {option} {selected}"),
                    ));
                }
            }
        }
        Ok(())
    }

    pub fn validate(&self) -> Result<()> {
        for (name, value) in [("width", self.width), ("height", self.height)] {
            if value.is_some_and(|n| !(64..=8192).contains(&n) || n % 8 != 0) {
                return Err(fail(
                    "invalid_config",
                    format!("{name} must be a multiple of 8 between 64 and 8192"),
                ));
            }
        }
        if self.steps.is_some_and(|n| n == 0 || n > 1000) {
            return Err(fail(
                "invalid_config",
                "Image steps must be between 1 and 1000",
            ));
        }
        range("cfgScale", self.cfg_scale, 0.0, 100.0)?;
        for value in [&self.sampler, &self.scheduler].into_iter().flatten() {
            if value.is_empty()
                || value.len() > 64
                || !value
                    .bytes()
                    .all(|ch| ch.is_ascii_alphanumeric() || b"_+.-".contains(&ch))
            {
                return Err(fail(
                    "invalid_config",
                    "Image sampler and scheduler must be runtime option names",
                ));
            }
        }
        Ok(())
    }
}

impl AudioConfig {
    pub fn validate(&self) -> Result<()> {
        if self.speaker.is_some_and(|value| value > i32::MAX as u32) {
            return Err(fail(
                "invalid_config",
                "Speaker ID must fit a signed 32-bit integer",
            ));
        }
        if self.threads.is_some_and(|v| v == 0 || v > 256) {
            return Err(fail(
                "invalid_config",
                "Audio threads must be between 1 and 256",
            ));
        }
        range("speed", self.speed.map(f64::from), 0.25, 4.0)?;
        if self.language.as_ref().is_some_and(|s| {
            s.is_empty() || s.len() > 16 || !s.chars().all(|c| c.is_ascii_alphabetic() || c == '-')
        }) {
            return Err(fail("invalid_config", "Use a language code or auto"));
        }
        Ok(())
    }
}

pub fn read() -> Result<HashMap<String, ModelSettings>> {
    let path = crate::paths::model_settings_file();
    match std::fs::read_to_string(&path) {
        Ok(text) => {
            let settings: HashMap<String, ModelSettings> = serde_json::from_str(&text)
                .with_context(|| format!("Reading model settings at {}", path.display()))?;
            Ok(settings)
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(HashMap::new()),
        Err(e) => Err(e.into()),
    }
}

pub fn write(settings: &HashMap<String, ModelSettings>) -> Result<()> {
    let path = crate::paths::model_settings_file();
    let temp = path.with_extension("json.tmp");
    std::fs::write(&temp, serde_json::to_vec_pretty(settings)?)?;
    std::fs::rename(&temp, &path)?;
    Ok(())
}
