//! The stable-diffusion.cpp family on the job shape: the image and upscale
//! adapters' inputs, and the selected `sd-cli` run once per job — the
//! model loads, draws its pictures one after another or enlarges one,
//! exits — with its progress read off its own output and its preview
//! picture off its file as it runs. `crate::video` runs the same program
//! for a clip.

use std::path::{Path, PathBuf};
use std::time::SystemTime;

use anyhow::Result;
use futures_util::future::BoxFuture;
use serde::Deserialize;
use serde_json::{json, Map, Value};

use crate::adapters::{asset, defaults, model as model_field, object, typed, Published};
use crate::fail::fail;
use crate::library::ModelRecord;
use crate::memory::probe::Peak;
use crate::model_settings::{ImageConfig, ModelSettings};
use crate::render::{Drawing, ImageInput, Input, Job, Made, Output, Priority};
use crate::state::SharedState;
use crate::uploads::Asset;

pub const ENGINE: &str = "stable-diffusion.cpp";

/// The longest prompt and negative prompt, in characters, so that both
/// fit one command line.
const PROMPT_CHARS: u32 = 4096;

/// The most pictures one job draws.
const MOST_PICTURES: u32 = 4;

/// The most reference pictures one job reads: the engine sets no limit,
/// and ten is the most a model it runs is made to read.
const MOST_REFERENCES: u32 = 10;

/// The steps' field in a schema.
pub fn steps_schema() -> Value {
    json!({ "type": "integer", "minimum": 1, "maximum": 1000 })
}

/// A prompt's field in a schema.
pub fn prompt_schema() -> Value {
    json!({ "type": "string", "minLength": 1, "maxLength": PROMPT_CHARS })
}

/// A negative prompt's field in a schema, of what the job makes.
pub fn negative_prompt_schema(what: &str) -> Value {
    json!({ "type": "string", "maxLength": PROMPT_CHARS, "description": format!("What the {what} must not show.") })
}

/// How far a job moves from the picture it starts from, where it states
/// no strength.
const STRENGTH: f64 = 0.75;

/// sd.cpp reads adapters from this prompt tag, so only the Server writes it.
const ADAPTER_TAG: &str = "<lora:";

/// The input of an image job on a model of the family, each field's
/// default the model's saved settings. The fields the model's family does
/// not read and the selected build has no option for are left out.
pub fn input(
    model: &ModelRecord,
    settings: &ModelSettings,
    published: &Published,
) -> Option<Value> {
    if model.role != "image" || model.engine != ENGINE {
        return None;
    }
    let side =
        json!({ "type": "integer", "minimum": 64, "maximum": LARGEST_SIDE, "multipleOf": 64 });
    let mut properties = Map::new();
    properties.insert("prompt".into(), prompt_schema());
    properties.insert("negativePrompt".into(), negative_prompt_schema("picture"));
    properties.insert("width".into(), side.clone());
    properties.insert("height".into(), side);
    if takes_steps(model) {
        properties.insert("steps".into(), steps_schema());
    }
    properties.insert(
        "seed".into(),
        json!({ "type": "integer", "minimum": 0, "maximum": u32::MAX }),
    );
    properties.insert(
        "guidance".into(),
        json!({ "type": "number", "minimum": 0, "maximum": 100, "description": "How closely the picture follows the prompt." }),
    );
    method_choices(&mut properties, published);
    let supports = |option| crate::load::supports(&published.options, option);
    if supports("batch-count") {
        properties.insert(
            "count".into(),
            json!({ "type": "integer", "minimum": 1, "maximum": MOST_PICTURES, "description": "How many pictures to draw, each with the next seed." }),
        );
    }
    let mut needs = Map::new();
    if supports("init-img") && supports("strength") {
        properties.insert(
            "image".into(),
            asset("image/*", "A PNG or JPEG picture to start from."),
        );
        properties.insert(
            "strength".into(),
            json!({ "type": "number", "minimum": 0, "maximum": 1, "default": STRENGTH, "description": "How far the job moves from the picture, from 0 to 1." }),
        );
        needs.insert("strength".into(), json!(["image"]));
        if supports("mask") {
            properties.insert(
                "mask".into(),
                asset(
                    "image/*",
                    "A PNG or JPEG mask of the picture: its white part is drawn anew.",
                ),
            );
            needs.insert("mask".into(), json!(["image"]));
        }
    }
    // The complete checkpoints the Server takes are UNets of SD 1.x, 2.x
    // and XL, which have no reference input. A diffusion network loaded
    // beside its encoders takes references; its weights decide whether it
    // follows them.
    if supports("ref-image") && separate(model.files.iter().map(|file| file.part.as_str())) {
        properties.insert(
            "references".into(),
            json!({
                "type": "array",
                "items": asset("image/*", "A PNG or JPEG picture."),
                "minItems": 1,
                "maxItems": MOST_REFERENCES,
                "description": "Pictures the prompt refers to: a picture to change as the prompt says, or the people, things and styles to draw from. A model made for editing follows them.",
            }),
        );
        if supports("img-cfg-scale") {
            properties.insert(
                "imageGuidance".into(),
                json!({ "type": "number", "minimum": 0, "maximum": 100, "description": "How closely the picture keeps to its references." }),
            );
            needs.insert("imageGuidance".into(), json!(["references"]));
        }
    }
    if supports("lora-model-dir") {
        properties.insert(
            "loras".into(),
            json!({
                "type": "array",
                "items": object(
                    [
                        (
                            "adapter".to_owned(),
                            model_field("An installed LoRA adapter that fits the model."),
                        ),
                        (
                            "weight".to_owned(),
                            json!({ "type": "number", "minimum": -crate::loras::MOST_WEIGHT, "maximum": crate::loras::MOST_WEIGHT, "default": 1, "description": "How strongly the adapter applies: 1 at full strength, 0 not at all, below 0 in reverse." }),
                        ),
                    ]
                    .into_iter()
                    .collect(),
                    &["adapter"],
                    Map::new(),
                ),
                "description": "LoRA adapters the picture is drawn with, each with its weight.",
            }),
        );
    }
    let mut schema = object(properties, &["prompt"], needs);
    let image = &settings.image;
    defaults(
        &mut schema,
        [
            ("width", image.width.map(|v| json!(v))),
            ("height", image.height.map(|v| json!(v))),
            ("steps", image.steps.map(|v| json!(v))),
            ("guidance", image.cfg_scale.map(|v| json!(v))),
            (
                "seed",
                image.seed.filter(|seed| *seed >= 0).map(|v| json!(v)),
            ),
            (
                "negativePrompt",
                image.negative_prompt.clone().map(Value::from),
            ),
            ("sampler", image.sampler.clone().map(Value::from)),
            ("scheduler", image.scheduler.clone().map(Value::from)),
        ],
    );
    Some(schema)
}

/// The samplers and schedulers the selected build lists, as a schema's
/// fields.
pub fn method_choices(properties: &mut Map<String, Value>, published: &Published) {
    for (field, option) in [
        ("sampler", "--sampling-method"),
        ("scheduler", "--scheduler"),
    ] {
        if let Some(choices) = published.values.get(option) {
            properties.insert(field.into(), json!({ "type": "string", "enum": choices }));
        }
    }
}

/// Whether a model's parts are a diffusion network the engine loads
/// beside its own encoders, as `--diffusion-model`, rather than a complete
/// checkpoint.
fn separate<'a>(mut parts: impl Iterator<Item = &'a str>) -> bool {
    parts.any(|part| part == "diffusion_model")
}

/// An image job's input, as the adapter's schema states it.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ImageJob {
    prompt: String,
    negative_prompt: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    steps: Option<u32>,
    seed: Option<u32>,
    guidance: Option<f64>,
    sampler: Option<String>,
    scheduler: Option<String>,
    count: Option<u32>,
    image: Option<Asset>,
    strength: Option<f64>,
    mask: Option<Asset>,
    references: Option<Vec<Asset>>,
    image_guidance: Option<f64>,
    loras: Option<Vec<crate::loras::Applied>>,
}

/// `name`: the weights' path below `--lora-model-dir`.
pub struct Adapter {
    pub name: String,
    pub weight: f64,
    pub size_bytes: u64,
}

fn adapters(
    model: &ModelRecord,
    job: &[crate::loras::Applied],
    library: &[ModelRecord],
) -> Result<Vec<Adapter>> {
    let root = crate::paths::models_dir();
    crate::loras::resolve(job, model, library)
        .map_err(|error| fail("invalid_request", format!("{error:#}")))?
        .into_iter()
        .map(|(adapter, weight)| {
            let path = crate::library::weights_path(adapter)
                .ok_or_else(|| fail("invalid_request", "The LoRA adapter has no weights file"))?;
            let below = path.strip_prefix(&root).map_err(|_| {
                fail(
                    "invalid_request",
                    format!("{} lies outside the models folder", adapter.id),
                )
            })?;
            let name = below
                .components()
                .map(|part| part.as_os_str().to_string_lossy())
                .collect::<Vec<_>>()
                .join("/");
            Ok(Adapter {
                name,
                weight,
                size_bytes: adapter.files.iter().map(|file| file.size_bytes).sum(),
            })
        })
        .collect()
}

pub fn queue<'a>(
    state: &'a SharedState,
    requester: &'a str,
    model: &'a str,
    input: Value,
    priority: Priority,
) -> BoxFuture<'a, Result<String>> {
    Box::pin(async move { submit(state, requester, model, priority, typed(input)?).await })
}

/// A model the library holds on disk.
pub fn present_model(state: &SharedState, id: &str) -> Result<ModelRecord> {
    let model = state
        .model(id)
        .ok_or_else(|| fail("model_unknown", format!("no model named {id}")))?;
    if !crate::library::present(&model) {
        return Err(fail("model_unavailable", format!("{id} is not downloaded")));
    }
    Ok(model)
}

/// Whether a job's prompts hold the tag the engine reads adapters from.
pub fn names_adapter(prompt: &str, negative: Option<&str>) -> bool {
    prompt.contains(ADAPTER_TAG) || negative.is_some_and(|words| words.contains(ADAPTER_TAG))
}

/// Whether a job on the model states its steps: a family that samples at
/// noise levels of its own takes as many steps as they set.
pub fn takes_steps(model: &ModelRecord) -> bool {
    model.family.is_none_or(|family| family.sigmas.is_none())
}

/// What a job on the model draws with, from its settings resolved under
/// what the job states.
pub fn drawing(
    model: &ModelRecord,
    config: ImageConfig,
    width: u32,
    height: u32,
    steps: u32,
    seed: i64,
) -> Drawing {
    Drawing {
        negative: config.negative_prompt.unwrap_or_default(),
        width,
        height,
        steps,
        seed,
        cfg_scale: config.cfg_scale,
        sampler: config.sampler,
        scheduler: config.scheduler,
        sigmas: model.family.and_then(|family| family.sigmas),
        offload_to_cpu: config.offload_to_cpu.unwrap_or(false),
        clip_on_cpu: config.clip_on_cpu.unwrap_or(false),
        vae_on_cpu: config.vae_on_cpu.unwrap_or(false),
        vae_tiling: config.vae_tiling.unwrap_or(false),
        model_args: config.model_args.unwrap_or_default(),
    }
}

/// A seed the Server draws. It has 31 bits, so the seed of every picture
/// of a job that starts from it stays within the schema's range.
pub fn drawn_seed() -> i64 {
    i64::from(rand::random::<u32>() >> 1)
}

/// Queues an image job under the model's saved settings, with what the
/// job states over them. The engine draws each picture of a job with the
/// seed after the one before, so a job whose last seed would pass the
/// schema's range is refused.
async fn submit(
    state: &SharedState,
    requester: &str,
    model_id: &str,
    priority: Priority,
    job: ImageJob,
) -> Result<String> {
    let _plan = state.residency.lock().await;
    let model = present_model(state, model_id)?;
    if names_adapter(&job.prompt, job.negative_prompt.as_deref()) {
        return Err(fail(
            "invalid_request",
            format!("A prompt cannot hold {ADAPTER_TAG}; name LoRA adapters in loras"),
        ));
    }
    let loras = adapters(
        &model,
        job.loras.as_deref().unwrap_or_default(),
        &state.models(),
    )?;
    let (options, values) = {
        let engines = state.engines.lock().unwrap();
        engines.selected_binary(ENGINE)?;
        (
            engines.selected_options(ENGINE),
            engines.selected_values(ENGINE),
        )
    };
    let config = state.resolved_settings(&model).image.with(&ImageConfig {
        width: job.width,
        height: job.height,
        steps: job.steps,
        cfg_scale: job.guidance,
        seed: job.seed.map(i64::from),
        negative_prompt: job.negative_prompt,
        sampler: job.sampler,
        scheduler: job.scheduler,
        ..Default::default()
    });
    config.validate_supported(&options, &values)?;
    if !loras.is_empty() && !crate::load::supports(&options, "lora-model-dir") {
        return Err(fail(
            "invalid_request",
            "The selected image runtime does not support --lora-model-dir. Choose another runtime or send no loras.",
        ));
    }
    let init = match &job.image {
        Some(image) => Some(Init {
            picture: Picture::of(image)?,
            strength: job.strength.unwrap_or(STRENGTH),
            mask: job.mask.as_ref().map(Picture::of).transpose()?,
        }),
        None => None,
    };
    let references = job
        .references
        .iter()
        .flatten()
        .map(Picture::of)
        .collect::<Result<Vec<_>>>()?;
    let label = state.label(&model);
    let (Some((width, height)), Some(steps)) = (config.size(), config.steps) else {
        return Err(fail(
            "invalid_request",
            format!(
                "{label} states no picture size or steps: send width, height and steps, or set them in its settings"
            ),
        ));
    };
    let seed = config
        .seed
        .filter(|seed| *seed >= 0)
        .unwrap_or_else(drawn_seed);
    let count = job.count.unwrap_or(1);
    let last = seed + i64::from(count) - 1;
    if last > i64::from(u32::MAX) {
        return Err(fail(
            "invalid_request",
            format!(
                "The seed {seed} leaves no room for {count} pictures: each takes the next seed, and a seed is at most {}",
                u32::MAX
            ),
        ));
    }
    let drawing = drawing(&model, config, width, height, steps, seed);
    state.renders.submit(Job::new(
        requester,
        model.id,
        job.prompt,
        Input::Image(ImageInput {
            drawing,
            count,
            init,
            references,
            image_cfg_scale: job.image_guidance,
            loras,
        }),
        priority,
    ))
}

/// The side of the picture to enlarge the catalogue plans an upscale for.
pub const PLANNED_SIDE: u32 = 1024;

/// The input of an upscale job on an ESRGAN model of the family, where the
/// selected build enlarges pictures.
pub fn upscale_input(
    model: &ModelRecord,
    _: &ModelSettings,
    published: &Published,
) -> Option<Value> {
    if model.role != "upscale"
        || model.engine != ENGINE
        || !crate::load::supports(&published.options, "upscale-model")
    {
        return None;
    }
    let mut properties = Map::new();
    properties.insert(
        "image".into(),
        asset("image/*", "A PNG or JPEG picture to enlarge."),
    );
    Some(object(properties, &["image"], Map::new()))
}

/// An upscale job's input, as the adapter's schema states it.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct UpscaleJob {
    image: Asset,
}

/// A picture to enlarge, with its size.
pub struct Upscale {
    picture: Picture,
    pub width: u32,
    pub height: u32,
}

pub fn upscale_queue<'a>(
    state: &'a SharedState,
    requester: &'a str,
    model_id: &'a str,
    input: Value,
    priority: Priority,
) -> BoxFuture<'a, Result<String>> {
    Box::pin(async move {
        let job: UpscaleJob = typed(input)?;
        let picture = Picture::of(&job.image)?;
        let (width, height) = (picture.width, picture.height);
        let _plan = state.residency.lock().await;
        let model = present_model(state, model_id)?;
        state.engines.lock().unwrap().selected_binary(ENGINE)?;
        state.renders.submit(Job::new(
            requester,
            model.id,
            format!("a picture of {width} by {height}"),
            Input::Upscale(Upscale {
                picture,
                width,
                height,
            }),
            priority,
        ))
    })
}

/// The long option `upscale` always puts on `sd-cli`'s command line.
pub const UPSCALE: crate::engines::Required = crate::engines::Required {
    program: None,
    help: &["--help"],
    options: &["--upscale-model"],
};

/// Enlarges a picture with an ESRGAN model: one `sd-cli -M upscale`,
/// whose progress over the picture's tiles is read off its bars. Answers
/// `image.png` and the most memory the engine held. Blocks on the child;
/// call it from a blocking task.
pub fn upscale(
    exe: &Path,
    weights: &Path,
    upscale: Upscale,
    ceiling: crate::job::Ceiling,
    cancelled: impl Fn() -> bool,
    mut on_progress: impl FnMut(f64) + Send,
) -> Result<(Made, Peak)> {
    let folder = crate::render::scratch("hearthscale-upscale-")?;
    let output = folder.path().join("image.png");
    let mut command = std::process::Command::new(exe);
    command
        .current_dir(exe.parent().unwrap_or(Path::new(".")))
        .args(["-M", "upscale", "--upscale-model"])
        .arg(weights)
        .arg("-i")
        .arg(&upscale.picture.path)
        .arg("-o")
        .arg(&output);
    let finished = crate::job::run(ENGINE, command, None, ceiling, cancelled, |line| {
        if let Some((done, total)) = bar(line).filter(|(_, total)| *total > 0) {
            on_progress(f64::from(done.min(total)) / f64::from(total));
        }
    })?;
    let picture = Output::kept("image.png", "image/png", &output).map_err(|e| {
        fail(
            "engine_failed",
            format!(
                "stable-diffusion.cpp wrote no picture ({e}): {}",
                crate::diagnostics::reason(&finished.stderr)
            ),
        )
    })?;
    Ok((Made::one(picture), finished.peak))
}

/// The longest side of a picture a job draws or reads.
pub const LARGEST_SIDE: u32 = 8192;

/// The bytes a picture file of a size may take beside its pixels at 16
/// bits to each of four channels, stored without compression: room for
/// the format's own chunks.
const PICTURE_ROOM: u64 = 1024 * 1024;

/// A picture a job reads: its upload's file, which the runtime reads, and
/// its width and height.
pub struct Picture {
    pub path: PathBuf,
    pub width: u32,
    pub height: u32,
}

impl Picture {
    /// A PNG or JPEG upload whose header states a size the runtime takes,
    /// on a file no larger than such a picture holds.
    pub fn of(asset: &Asset) -> Result<Self> {
        let png = match asset.media_type.as_str() {
            "image/png" => true,
            "image/jpeg" => false,
            other => {
                return Err(fail(
                    "invalid_request",
                    format!("stable-diffusion.cpp reads PNG and JPEG pictures, not {other}"),
                ))
            }
        };
        let (width, height) = size_of(&asset.path, png)?;
        if width == 0 || height == 0 || width > LARGEST_SIDE || height > LARGEST_SIDE {
            return Err(fail(
                "invalid_request",
                format!(
                    "The picture is {width} by {height}, and stable-diffusion.cpp reads pictures of 1 to {LARGEST_SIDE} on each side"
                ),
            ));
        }
        let bytes = std::fs::metadata(&asset.path)?.len();
        let most = u64::from(width) * u64::from(height) * 8 + PICTURE_ROOM;
        if bytes > most {
            return Err(fail(
                "invalid_request",
                format!(
                    "The picture's file holds {bytes} bytes, more than a picture of {width} by {height} takes"
                ),
            ));
        }
        Ok(Self {
            path: asset.path.clone(),
            width,
            height,
        })
    }
}

/// A picture's width and height, as its PNG header or its JPEG frame
/// header states them, read from its file.
fn size_of(path: &Path, png: bool) -> Result<(u32, u32)> {
    use std::io::{Read, Seek, SeekFrom};
    let unreadable = || fail("invalid_request", "The picture's size cannot be read");
    let mut file = std::io::BufReader::new(std::fs::File::open(path)?);
    if png {
        let mut head = [0u8; 24];
        file.read_exact(&mut head).map_err(|_| unreadable())?;
        if &head[12..16] != b"IHDR" {
            return Err(unreadable());
        }
        let side =
            |at: usize| u32::from_be_bytes([head[at], head[at + 1], head[at + 2], head[at + 3]]);
        return Ok((side(16), side(20)));
    }
    file.seek(SeekFrom::Start(2))?;
    loop {
        let mut marker = [0u8; 4];
        file.read_exact(&mut marker).map_err(|_| unreadable())?;
        if marker[0] != 0xFF {
            return Err(unreadable());
        }
        let length = u16::from_be_bytes([marker[2], marker[3]]);
        // The start-of-frame markers, less the ones that are not frames.
        if (0xC0..=0xCF).contains(&marker[1]) && !matches!(marker[1], 0xC4 | 0xC8 | 0xCC) {
            let mut frame = [0u8; 5];
            file.read_exact(&mut frame).map_err(|_| unreadable())?;
            let side = |at: usize| u32::from(u16::from_be_bytes([frame[at], frame[at + 1]]));
            return Ok((side(3), side(1)));
        }
        file.seek_relative(i64::from(length) - 2)?;
    }
}

/// The picture a job starts from: how far it moves from it, and the mask
/// of the part it draws anew.
pub struct Init {
    pub picture: Picture,
    pub strength: f64,
    pub mask: Option<Picture>,
}

pub struct RenderArgs {
    pub exe: PathBuf,
    pub weights: PathBuf,
    pub files: Vec<(String, PathBuf)>,
    pub prompt: String,
    /// Whether the build draws a preview picture as it samples.
    pub preview: bool,
    /// Whether the build's `--auto-fit` takes `on` or `off`; else it is a
    /// flag that turns the automatic placement on.
    pub fit_switch: bool,
    /// The graphics memory the memory broker gave the render, in MiB.
    pub budget_mib: Option<u64>,
    /// The memory the render's process runs within.
    pub ceiling: crate::job::Ceiling,
}

/// Whether a build's `--auto-fit` takes `on` or `off`, as its help lists
/// them. Such a build keeps a part's weights on disk where memory has no room
/// for them.
pub fn fit_switch(values: &std::collections::BTreeMap<String, Vec<String>>) -> bool {
    values
        .get("--auto-fit")
        .is_some_and(|choices| choices.iter().any(|value| value == "on"))
}

/// Whether a build writes a preview picture to a file as it samples.
pub fn previews(options: &[String]) -> bool {
    crate::load::supports(options, "preview") && crate::load::supports(options, "preview-path")
}

/// The long option `generate` always puts on `sd-cli`'s command line.
pub const GENERATE: crate::engines::Required = crate::engines::Required {
    program: None,
    help: &["--help"],
    options: &["--steps"],
};

/// The selected `sd-cli` with a model's files and what a job draws with: its
/// prompts, size, steps, seed and how its parts are placed in memory.
/// `vision`: whether the job has a picture its encoder reads through its
/// vision part.
pub fn command(
    args: &RenderArgs,
    drawing: &Drawing,
    prompt: &str,
    vision: bool,
) -> std::process::Command {
    let mut command = std::process::Command::new(&args.exe);
    let weight_arg = if separate(args.files.iter().map(|(part, _)| part.as_str())) {
        "--diffusion-model"
    } else {
        "-m"
    };
    for (part, path) in &args.files {
        let option = match part.as_str() {
            "clip_l" => "--clip_l",
            "clip_g" => "--clip_g",
            "t5xxl" => "--t5xxl",
            "vae" => "--vae",
            "llm" => "--llm",
            "tokenizer" => "--tokenizer",
            "audio_vae" => "--audio-vae",
            "clip_vision" => "--clip_vision",
            "embeddings_connectors" => "--embeddings-connectors",
            "high_noise_diffusion_model" => "--high-noise-diffusion-model",
            // The encoder reads pictures through its vision part, which it
            // loads only where a job has some.
            "llm_vision" if vision => "--llm_vision",
            _ => continue,
        };
        command.arg(option).arg(path);
    }
    if let Some(scale) = drawing.cfg_scale {
        command.arg("--cfg-scale").arg(scale.to_string());
    }
    if let Some(sampler) = &drawing.sampler {
        command.arg("--sampling-method").arg(sampler);
    }
    if let Some(scheduler) = &drawing.scheduler {
        command.arg("--scheduler").arg(scheduler);
    }
    if let Some(sigmas) = drawing.sigmas {
        command.arg("--sigmas").arg(sigmas);
    }
    for (enabled, option) in [
        (drawing.offload_to_cpu, "--offload-to-cpu"),
        (drawing.vae_tiling, "--vae-tiling"),
    ] {
        if enabled {
            command.arg(option);
        }
    }
    if !drawing.model_args.is_empty() {
        let list: Vec<String> = drawing
            .model_args
            .iter()
            .map(|(key, value)| format!("{key}={value}"))
            .collect();
        command
            .arg(crate::model_settings::MODEL_ARGS)
            .arg(list.join(","));
    }
    let placements: Vec<&str> = [
        (drawing.clip_on_cpu, "te=cpu"),
        (drawing.vae_on_cpu, "vae=cpu"),
    ]
    .into_iter()
    .filter_map(|(on, assignment)| on.then_some(assignment))
    .collect();
    if !placements.is_empty() {
        command.arg("--backend").arg(placements.join(","));
    }
    // With a budget and no placement of the person's own, the engine
    // places each part inside the budget itself; otherwise its automatic
    // placement is off, so the person's placement holds. A build whose
    // `--auto-fit` is a flag places nothing itself without it.
    match args
        .budget_mib
        .filter(|_| placements.is_empty() && !drawing.offload_to_cpu)
    {
        Some(budget) => {
            command.arg("--auto-fit");
            if args.fit_switch {
                command.arg("on");
            }
            command
                .arg("--max-vram")
                .arg(format!("{:.2}", budget as f64 / 1024.0));
        }
        None if args.fit_switch => {
            command.args(["--auto-fit", "off"]);
        }
        None => {}
    }
    command
        .current_dir(args.exe.parent().unwrap_or(Path::new(".")))
        .arg(weight_arg)
        .arg(&args.weights)
        .args(["-p", prompt, "-n", &drawing.negative])
        .args([
            "-W",
            &drawing.width.to_string(),
            "-H",
            &drawing.height.to_string(),
            "--steps",
            &drawing.steps.to_string(),
            "-s",
            &drawing.seed.to_string(),
        ]);
    command
}

/// Draws a job's pictures and answers them as PNG files with their seeds,
/// and the most memory the engine held. `on_progress` receives the share
/// of the sampling done as the engine prints it, `on_preview` each new
/// preview picture. Blocks on the child; call it from a blocking task.
pub fn generate(
    args: RenderArgs,
    input: ImageInput,
    cancelled: impl Fn() -> bool,
    mut on_progress: impl FnMut(f64) + Send,
    mut on_preview: impl FnMut(Vec<u8>) + Send,
) -> Result<(Made, Peak)> {
    let folder = crate::render::scratch("hearthscale-render-")?;
    let pictures = folder.path().join("pictures");
    std::fs::create_dir(&pictures)?;
    let mut prompt = args.prompt.clone();
    for adapter in &input.loras {
        prompt.push_str(&format!(
            " {ADAPTER_TAG}{}:{}>",
            adapter.name, adapter.weight
        ));
    }
    let mut command = command(&args, &input.drawing, &prompt, !input.references.is_empty());
    if let Some(init) = &input.init {
        command
            .arg("--init-img")
            .arg(&init.picture.path)
            .arg("--strength")
            .arg(init.strength.to_string());
        if let Some(mask) = &init.mask {
            command.arg("--mask").arg(&mask.path);
        }
    }
    // The engine reads references as the model's family takes them, the
    // positions of several included; `--increase-ref-index` would put
    // every family on increasing positions.
    for reference in &input.references {
        command.arg("--ref-image").arg(&reference.path);
    }
    if let Some(scale) = input.image_cfg_scale {
        command.arg("--img-cfg-scale").arg(scale.to_string());
    }
    if input.count > 1 {
        command.arg("--batch-count").arg(input.count.to_string());
    }
    if !input.loras.is_empty() {
        command
            .arg("--lora-model-dir")
            .arg(crate::paths::models_dir());
    }
    let preview = args.preview.then(|| folder.path().join("preview.png"));
    if let Some(path) = &preview {
        command
            .args(["--preview", "proj", "--preview-path"])
            .arg(path);
    }
    command.arg("-o").arg(pictures.join("image.png"));
    let count = input.count;
    let mut sampling = Sampling::default();
    let mut seen = None;
    let finished = crate::job::run(
        ENGINE,
        command,
        None,
        args.ceiling,
        cancelled,
        move |line| {
            if let Some((picture, done, total)) = sampling.read(line) {
                let picture = picture.min(count - 1);
                on_progress(
                    (f64::from(picture) + f64::from(done) / f64::from(total)) / f64::from(count),
                );
            }
            if let Some(png) = preview
                .as_deref()
                .and_then(|path| fresh(path, &mut seen, whole_png))
            {
                on_preview(png);
            }
        },
    )?;
    let mut drawn: Vec<PathBuf> = std::fs::read_dir(&pictures)?
        .filter_map(|entry| Some(entry.ok()?.path()))
        .collect();
    drawn.sort();
    if drawn.len() != count as usize {
        return Err(fail(
            "engine_failed",
            format!(
                "stable-diffusion.cpp drew {} of {count} pictures",
                drawn.len()
            ),
        ));
    }
    let outputs = drawn
        .iter()
        .enumerate()
        .map(|(n, path)| Output::kept(format!("image-{}.png", n + 1), "image/png", path))
        .collect::<Result<Vec<_>>>()?;
    // The engine draws the picture at index n with the job's seed plus n.
    let seeds: Vec<i64> = (0..i64::from(count))
        .map(|n| input.drawing.seed + n)
        .collect();
    Ok((
        Made {
            outputs,
            data: Some(json!({ "seeds": seeds })),
        },
        finished.peak,
    ))
}

/// Where the engine's sampling stands, read off its output. The engine
/// names each picture's sampling as it starts, `generating image: 2/4 -
/// seed 43`, and as it ends, `sampling completed, taking 3.10s`; the bar
/// in iterations between the two is that picture's sampling, whatever
/// number of steps it counts. The tiled encode of a picture the job starts
/// from and the tiled decode of its pictures draw bars in iterations too,
/// outside the sampling.
#[derive(Default)]
struct Sampling {
    /// The pictures whose sampling has started.
    started: u32,
    /// Whether a picture's sampling runs now.
    running: bool,
}

impl Sampling {
    /// The picture a line's bar samples, counted from 0, with the steps
    /// done and the steps in all, where the line is a bar of the sampling.
    fn read(&mut self, line: &str) -> Option<(u32, u32, u32)> {
        if line.contains("generating image:") {
            self.started += 1;
            self.running = true;
            return None;
        }
        if line.contains("sampling completed") {
            self.running = false;
            return None;
        }
        if !self.running {
            return None;
        }
        let (done, total) = bar(line).filter(|(_, total)| *total > 0)?;
        Some((self.started - 1, done.min(total), total))
    }
}

/// The steps done and the steps in all of an iteration bar. Bar lines look
/// like `|=====>    | 6/20 - 4.9it/s`, separated by carriage returns while
/// a bar is redrawn. Loading draws bars of its own in MB/s, which are not
/// iteration bars.
pub fn bar(line: &str) -> Option<(u32, u32)> {
    let rest = line.rsplit('|').next()?.trim();
    if !rest.contains("it/s") && !rest.contains("s/it") {
        return None;
    }
    let (done, total) = rest.split_once('/')?;
    let done = done.trim().parse().ok()?;
    let total = total.split_whitespace().next()?.parse().ok()?;
    Some((done, total))
}

/// The closing chunk of a PNG file, which only a whole file ends with.
const IEND: [u8; 12] = [0, 0, 0, 0, b'I', b'E', b'N', b'D', 0xAE, 0x42, 0x60, 0x82];

fn whole_png(bytes: &[u8]) -> bool {
    bytes.ends_with(&IEND)
}

/// The preview picture, where the engine has written a whole new one
/// since the one written at `seen`.
pub fn fresh(
    path: &Path,
    seen: &mut Option<SystemTime>,
    whole: fn(&[u8]) -> bool,
) -> Option<Vec<u8>> {
    let written = std::fs::metadata(path)
        .and_then(|meta| meta.modified())
        .ok()?;
    if *seen == Some(written) {
        return None;
    }
    let picture = std::fs::read(path).ok()?;
    if !whole(&picture) {
        return None;
    }
    *seen = Some(written);
    Some(picture)
}
