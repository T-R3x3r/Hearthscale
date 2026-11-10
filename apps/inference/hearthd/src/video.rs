//! Video on the stable-diffusion.cpp family's job shape: the video adapter's
//! input, by what the model's family makes, and the selected `sd-cli` run
//! once per job in its video mode. It writes one WebM file, with the sound
//! of a model that makes sound, its progress read off its own output and an
//! animated preview off its file as it runs.

use anyhow::Result;
use futures_util::future::BoxFuture;
use serde::Deserialize;
use serde_json::{json, Map, Value};

use crate::adapters::{asset, defaults, object, typed, Published};
use crate::fail::fail;
use crate::library::ModelRecord;
use crate::memory::probe::Peak;
use crate::model_settings::{ImageConfig, ModelSettings, VideoConfig};
use crate::render::{Drawing, Input, Job, Made, Output, Priority};
use crate::sd::{Picture, RenderArgs, ENGINE, LARGEST_SIDE};
use crate::state::SharedState;
use crate::uploads::Asset;

/// The most frames of a clip: 20 seconds at 24 frames a second.
pub const MOST_FRAMES: u32 = 481;

pub const MOST_FRAME_RATE: u32 = 60;

/// The input of a video job on a present model of the family, each field's
/// default the model's saved settings. The fields the model's family does
/// not read and the selected build has no option for are left out.
pub fn input(
    model: &ModelRecord,
    settings: &ModelSettings,
    published: &Published,
) -> Option<Value> {
    if model.role != "video" || model.engine != ENGINE {
        return None;
    }
    let clip = model.family?.clip.as_ref()?;
    let supports = |option| crate::load::supports(&published.options, option);
    if !supports("video-frames") {
        return None;
    }
    let side = json!({
        "type": "integer",
        "minimum": clip.side_step,
        "maximum": LARGEST_SIDE,
        "multipleOf": clip.side_step,
    });
    let mut properties = Map::new();
    properties.insert("prompt".into(), crate::sd::prompt_schema());
    properties.insert(
        "negativePrompt".into(),
        crate::sd::negative_prompt_schema("video"),
    );
    properties.insert("width".into(), side.clone());
    properties.insert("height".into(), side);
    properties.insert(
        "frames".into(),
        json!({ "type": "integer", "enum": clip.lengths(MOST_FRAMES), "description": "How many frames the clip has. A model makes clips of these lengths only." }),
    );
    if !clip.rate_fixed && supports("fps") {
        properties.insert(
            "frameRate".into(),
            json!({ "type": "integer", "minimum": 1, "maximum": MOST_FRAME_RATE, "description": "How many frames the clip shows each second." }),
        );
    }
    if crate::sd::takes_steps(model) {
        properties.insert("steps".into(), crate::sd::steps_schema());
    }
    properties.insert(
        "seed".into(),
        json!({ "type": "integer", "minimum": 0, "maximum": u32::MAX }),
    );
    properties.insert(
        "guidance".into(),
        json!({ "type": "number", "minimum": 0, "maximum": 100, "description": "How closely the clip follows the prompt." }),
    );
    crate::sd::method_choices(&mut properties, published);
    let mut needs = Map::new();
    if clip.starts && supports("init-img") {
        properties.insert(
            "image".into(),
            asset("image/*", "A PNG or JPEG picture the clip starts from."),
        );
        if clip.ends && supports("end-img") {
            properties.insert(
                "endImage".into(),
                asset("image/*", "A PNG or JPEG picture the clip ends on."),
            );
            needs.insert("endImage".into(), json!(["image"]));
        }
    }
    let mut schema = object(properties, &["prompt"], needs);
    let (image, video) = (&settings.image, &settings.video);
    defaults(
        &mut schema,
        [
            ("width", image.width.map(|v| json!(v))),
            ("height", image.height.map(|v| json!(v))),
            ("frames", video.frames.map(|v| json!(v))),
            ("frameRate", video.frame_rate.map(|v| json!(v))),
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

/// A video job's input, as the adapter's schema states it.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct VideoJob {
    prompt: String,
    negative_prompt: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    frames: Option<u32>,
    frame_rate: Option<u32>,
    steps: Option<u32>,
    seed: Option<u32>,
    guidance: Option<f64>,
    sampler: Option<String>,
    scheduler: Option<String>,
    image: Option<Asset>,
    end_image: Option<Asset>,
}

pub struct VideoInput {
    pub drawing: Drawing,
    pub frames: u32,
    pub frame_rate: u32,
    /// The pictures the clip starts from and ends on.
    pub start: Option<Picture>,
    pub end: Option<Picture>,
}

/// The size of a clip in the units its memory grows with, and in the plan's
/// words.
pub fn size(width: u32, height: u32, frames: u32) -> (u64, String) {
    (
        u64::from(width) * u64::from(height) * u64::from(frames),
        format!("a video of {width} by {height}, {frames} frames"),
    )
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

/// Queues a video job under the model's saved settings, with what the job
/// states over them. A saved size or length the model's family does not
/// make is refused here, since the runtime would change it unasked.
async fn submit(
    state: &SharedState,
    requester: &str,
    model_id: &str,
    priority: Priority,
    job: VideoJob,
) -> Result<String> {
    let _plan = state.residency.lock().await;
    let model = crate::sd::present_model(state, model_id)?;
    let label = state.label(&model);
    let clip = model
        .family
        .and_then(|family| family.clip.as_ref())
        .ok_or_else(|| fail("invalid_request", format!("{label} makes no video")))?;
    if crate::sd::names_adapter(&job.prompt, job.negative_prompt.as_deref()) {
        return Err(fail("invalid_request", "A prompt cannot hold <lora:"));
    }
    let (options, values) = {
        let engines = state.engines.lock().unwrap();
        engines.selected_binary(ENGINE)?;
        (
            engines.selected_options(ENGINE),
            engines.selected_values(ENGINE),
        )
    };
    let settings = state.resolved_settings(&model);
    let config = settings.image.with(&ImageConfig {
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
    let video = settings.video.with(&VideoConfig {
        frames: job.frames,
        frame_rate: job.frame_rate,
    });
    let (Some((width, height)), Some(steps), Some(frames), Some(frame_rate)) =
        (config.size(), config.steps, video.frames, video.frame_rate)
    else {
        return Err(fail(
            "invalid_request",
            format!(
                "{label} states no video size, frames, frame rate or steps: send them, or set them in its settings"
            ),
        ));
    };
    if width % clip.side_step != 0 || height % clip.side_step != 0 {
        return Err(fail(
            "invalid_request",
            format!(
                "{label} makes frames whose sides are multiples of {}, not {width} by {height}",
                clip.side_step
            ),
        ));
    }
    if !clip.lengths(MOST_FRAMES).contains(&frames) {
        return Err(fail(
            "invalid_request",
            format!(
                "{label} makes clips of {} frames and each {} more, not {frames}",
                clip.fewest_frames, clip.frame_step
            ),
        ));
    }
    let seed = config
        .seed
        .filter(|seed| *seed >= 0)
        .unwrap_or_else(crate::sd::drawn_seed);
    let start = job.image.as_ref().map(Picture::of).transpose()?;
    let end = job.end_image.as_ref().map(Picture::of).transpose()?;
    let drawing = crate::sd::drawing(&model, config, width, height, steps, seed);
    state.renders.submit(Job::new(
        requester,
        model.id,
        job.prompt,
        Input::Video(VideoInput {
            drawing,
            frames,
            frame_rate,
            start,
            end,
        }),
        priority,
    ))
}

/// Where the engine's sampling stands, read off its output. A model with a
/// high-noise network samples twice over the job's steps, and names the end
/// of each pass; the bars in iterations of a tiled encode and decode lie
/// outside the sampling.
#[derive(Default)]
struct Sampling {
    /// Whether a pass runs now.
    running: bool,
    /// The steps of the passes that ended, and the steps of the one that runs.
    ended: u32,
    pass: u32,
}

impl Sampling {
    /// The steps done over the job, where a line is a bar of the sampling.
    fn read(&mut self, line: &str) -> Option<u32> {
        if starts_sampling(line) {
            self.running = true;
            return None;
        }
        if line.contains("sampling(high noise) completed") {
            self.ended += self.pass;
            self.pass = 0;
            return None;
        }
        if line.contains("sampling completed") {
            self.running = false;
            return None;
        }
        if !self.running {
            return None;
        }
        let (done, total) = crate::sd::bar(line).filter(|(_, total)| *total > 0)?;
        self.pass = total;
        Some(self.ended + done.min(total))
    }
}

/// Whether a line is the one the runtime writes as a clip's sampling starts,
/// which later names the whole run's end in the same words.
fn starts_sampling(line: &str) -> bool {
    line.contains("generate_video ") && !line.contains("completed")
}

/// Whether a RIFF file's bytes hold as much as its header states, as a whole
/// file does.
fn whole_webp(bytes: &[u8]) -> bool {
    let [b'R', b'I', b'F', b'F', a, b, c, d, ..] = *bytes else {
        return false;
    };
    u32::from_le_bytes([a, b, c, d]) as usize + 8 == bytes.len()
}

/// What the runtime's log says of the step a job is at.
fn phase_of(line: &str) -> Option<&'static str> {
    if starts_sampling(line) {
        Some("Sampling")
    } else if line.contains("generating latent video completed") {
        Some("Decoding")
    } else {
        None
    }
}

/// The line the runtime writes once it has decoded a clip's sound.
const SOUND_DECODED: &str = "decoding audio latent completed";

/// Makes a job's clip and answers it as a WebM file, with its seed, length
/// and whether it holds sound, and the most memory the engine held.
/// `on_phase` receives the step the job is at, `on_progress` the share of
/// the sampling done as the engine prints it and `on_preview` each new
/// animated preview. Blocks on the child; call it from a blocking task.
pub fn generate(
    args: RenderArgs,
    input: VideoInput,
    cancelled: impl Fn() -> bool,
    mut on_phase: impl FnMut(&str) + Send,
    mut on_progress: impl FnMut(f64) + Send,
    mut on_preview: impl FnMut(Vec<u8>) + Send,
) -> Result<(Made, Peak)> {
    let folder = crate::render::scratch("hearthscale-video-")?;
    let output = folder.path().join("video.webm");
    let drawing = &input.drawing;
    let mut command = crate::sd::command(&args, drawing, &args.prompt, input.start.is_some());
    command
        .args(["-M", "vid_gen", "-o"])
        .arg(&output)
        .args(["--video-frames", &input.frames.to_string()])
        .args(["--fps", &input.frame_rate.to_string()]);
    if let Some(start) = &input.start {
        command.arg("--init-img").arg(&start.path);
    }
    if let Some(end) = &input.end {
        command.arg("--end-img").arg(&end.path);
    }
    // A model's two networks sample one schedule with one guidance and one
    // method, and the high-noise pass has its own defaults otherwise: `-1`
    // has the runtime split the job's steps at the networks' boundary.
    if args
        .files
        .iter()
        .any(|(part, _)| part == "high_noise_diffusion_model")
    {
        command.args(["--high-noise-steps", "-1"]);
        if let Some(scale) = drawing.cfg_scale {
            command.arg("--high-noise-cfg-scale").arg(scale.to_string());
        }
        if let Some(sampler) = &drawing.sampler {
            command.arg("--high-noise-sampling-method").arg(sampler);
        }
    }
    let preview = args.preview.then(|| folder.path().join("preview.webp"));
    if let Some(path) = &preview {
        command
            .args(["--preview", "proj", "--preview-path"])
            .arg(path);
    }
    let steps = drawing.steps;
    let sound = std::sync::atomic::AtomicBool::new(false);
    let mut sampling = Sampling::default();
    let mut seen = None;
    let finished = crate::job::run(ENGINE, command, None, args.ceiling, cancelled, |line| {
        if let Some(phase) = phase_of(line) {
            on_phase(phase);
        }
        if line.contains(SOUND_DECODED) {
            sound.store(true, std::sync::atomic::Ordering::Relaxed);
        }
        if let Some(done) = sampling.read(line) {
            on_progress(f64::from(done.min(steps)) / f64::from(steps));
        }
        if let Some(picture) = preview
            .as_deref()
            .and_then(|path| crate::sd::fresh(path, &mut seen, whole_webp))
        {
            on_preview(picture);
        }
    })?;
    let clip = Output::kept("video.webm", "video/webm", &output).map_err(|e| {
        fail(
            "engine_failed",
            format!(
                "stable-diffusion.cpp wrote no video ({e}): {}",
                crate::diagnostics::reason(&finished.stderr)
            ),
        )
    })?;
    Ok((
        Made {
            outputs: vec![clip],
            data: Some(json!({
                "seed": drawing.seed,
                "frames": input.frames,
                "frameRate": input.frame_rate,
                "seconds": f64::from(input.frames) / f64::from(input.frame_rate),
                "sound": sound.into_inner(),
            })),
        },
        finished.peak,
    ))
}
