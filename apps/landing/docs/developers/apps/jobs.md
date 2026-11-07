---
title: Run model jobs
description: Make pictures, video, music, speech, transcriptions, stems, upscaled pictures, speaker turns and embeddings from your app, on the model you pick or the one set for the kind, and follow, cancel or save the work.
---

Jobs run a model of a kind other than chat: they generate images, video, music,
speech, transcripts, stems, upscaled pictures, speaker turns, embeddings,
or any other kind a runtime adds. Backends
use `ctx.jobs`; agents use the core `generate` tool, whose result shows the
outputs to the user and gives the model the job's [`data`](#follow-it) as
text.

A model that is not on the user's device yet can be installed first: see
[Ask the user to install a model](/docs/developers/apps/models#install).

## Submit a job {#submit-one}

Declare `jobs` and the model kinds your app uses:

```json title="app.json"
"uses": ["jobs"],
"models": { "image": { "required": false } }
```

```javascript
const job = await ctx.jobs.submit({
  kind: 'image',
  input: { prompt: 'A lighthouse at dusk', width: 1024, height: 768 },
});
```

A request has these fields:

| Field   | Value                                                                                                                                                                 |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kind`  | Required. The kind word, such as `image`, `video`, `music`, `speech`, `transcription`, `separation`, `upscale`, `diarization` or `embedding`.                         |
| `input` | Required. The input the model takes for the kind, an object. See [what a model takes](#inputs).                                                                       |
| `model` | A model the user can run now, by its card id, such as one [`ctx.models.list`](/docs/developers/apps/models#list) answers. Absent, the model set for the kind runs it. |
| `save`  | `{ root, path }`: a folder of one of your app's writable mounts the outputs are written to. Absent, the outputs are assets.                                           |

`submit` returns the [job's record](#follow-it) with `status: 'queued'`,
or rejects with the reason in words: no model of the kind can run, the
model you named is of another kind or cannot run now, the input does not
match what the model takes, or `save` does not name a folder your app may
write. See [model selection](/docs/developers/apps/models#effective).

## What a model takes {#inputs}

Each model lists the job kinds it runs, each with a JSON Schema of its
input, in `jobs` on its card. Read it with
[`ctx.models.list({ kind })`](/docs/developers/apps/models#list) and build
your form or your request from it: a field the model does not read is left
out of its schema, and its limits, such as the largest picture or the
longest clip, are the schema's. A field's `default` is what the job takes
when your input leaves the field out: the model's saved settings, such as
an image model's size, steps and guidance. Hearthscale checks the input
against the schema of the model that runs the job, and refuses one that
does not match.

An embedding takes `{ texts }`, from 1 to 256 texts, on every embedding
model. The inputs of the first other kinds:

| Kind            | Input                                                                                                                                                                                                                                                          | Outputs                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `image`         | `prompt`, and where the model reads them `negativePrompt`, `width`, `height`, `steps`, `seed`, `guidance`, `sampler`, `scheduler`, `count` (1 to 4), `image` with `strength`, `mask`, [`references`](#references) with `imageGuidance`, and [`loras`](#loras). | `image-1.png` and on; `data.seeds`, the seed of each picture.                   |
| `video`         | `prompt`, and where the model reads them `negativePrompt`, `width`, `height`, `frames`, `frameRate`, `steps`, `seed`, `guidance`, `sampler`, `scheduler`, `image` and `endImage`. See [Make a video](#video).                                                  | `video.webm`; `data`: `seed`, `frames`, `frameRate`, `seconds`, `sound`.        |
| `music`         | `prompt`, and where the model reads them `seconds`, `lyrics`, `seed`, `steps`, `guidance`, a source `audio`, and the other options the model names.                                                                                                            | `music.wav`, or `music-1.wav` and on for more than one.                         |
| `speech`        | `text`, and where the model reads them `voice` and `speed`.                                                                                                                                                                                                    | `speech.wav`.                                                                   |
| `transcription` | `audio`, and where the model reads them `language` and `words`, the [names and terms to expect](/docs/server/api/media#transcription-words).                                                                                                                   | `transcript.txt`; `data.segments`, each `{ start, end, text }`.                 |
| `separation`    | `audio`, a 44.1 kHz recording, and `stems`, the names of the stems to keep; every stem without it.                                                                                                                                                             | One WAV per stem, such as `vocals.wav`.                                         |
| `upscale`       | `image`.                                                                                                                                                                                                                                                       | `image.png`.                                                                    |
| `diarization`   | `audio`.                                                                                                                                                                                                                                                       | No file; `data.turns`, each `{ start, end, speaker }`, speakers counted from 1. |
| `embedding`     | `texts`.                                                                                                                                                                                                                                                       | `embeddings.json`, one vector per text, in order.                               |

A field of `"format": "asset"` takes the id of an asset your app holds, or
a conversation of your app holds, such as a picture to change or a
recording to transcribe. An array of them, such as `references`, takes a
list of ids. Its `contentMediaType`, such as `image/*`, names what it
takes; an asset of another type is refused. Its `description` states the
limits the model sets, such as the longest source a music model changes
or how many speakers a diarization model tells apart.

A field of `"format": "model"` takes the card id of another model on the
Server that runs the job, such as a LoRA adapter in `loras`. A card of
another provider is refused.

### Files a job reads {#files}

| Field                                              | Takes                                          |
| -------------------------------------------------- | ---------------------------------------------- |
| `image`, `mask` and `references` of an `image` job | PNG or JPEG, at most 8192 pixels on each side. |
| `image` and `endImage` of a `video` job            | PNG or JPEG, at most 8192 pixels on each side. |
| `image` of an `upscale` job                        | PNG or JPEG, at most 8192 pixels on each side. |
| `audio` of a `transcription` or `diarization` job  | Mono 16-bit PCM WAV, at 8 to 384 kHz.          |
| `audio` of a `separation` job                      | PCM WAV at 44.1 kHz, mono or stereo.           |
| `audio` of a `music` job                           | WAV, no longer than its `description` states.  |

A recording can be any length: a whole song to separate, or a whole
meeting to transcribe and diarize. Before the job starts, Hearthscale
streams each asset to the Server, on this device or another one, so the
job waits while a large file travels. The Server refuses a file the disk
has no space for, and a job that needs more memory than the Server's
device has fails with the reason. How each engine handles a long recording
is in [Long recordings](/docs/server/api/media#long).

To run a job on the user's own file, take it in the view from an
`<input type="file">` or a `drop` event, and pass the `File`, a `Blob`, to
`hearthscale/ui/upload-file`; the answer's asset goes in the job's input.
A file in another format is yours to convert first. Decode a sound, such as
an MP3, with the Web Audio API's `decodeAudioData` in an
`OfflineAudioContext` of the rate the job takes, and write its samples as a
WAV. Draw a picture of another format on a canvas and take it as PNG with
`canvas.toBlob`. See
[Save, pick and upload files](/docs/developers/views/context#files-the-view-hands-over-and-files-it-asks-for).

### Draw a picture again, or a part of it {#pictures}

```javascript
const job = await ctx.jobs.submit({
  kind: 'image',
  input: { prompt: 'A red door', image: photo, mask: doorMask, strength: 0.9, count: 2 },
});
// done.data.seeds: [1734554122, 1734554123]
```

Each picture comes back with its seed in `data.seeds`. Send that `seed`
with the same input to draw the same picture again; without a seed, the
Server draws one. A seed is from 0 to 4294967295, and `count` draws that
many pictures, each with the next seed, so `seed` plus `count` less one
stays within that bound. `width` and `height` are multiples of 64 from 64
to 8192; without them, the job draws at the schema's `default` size: the
size of the model's family, such as 512 by 512 for Stable Diffusion 1.5 and
1024 by 1024 for FLUX.2, unless the user saved another. `image` starts from a picture, and
`strength`, from 0 to 1, sets how far the job moves from it. `mask` needs
`image`: a picture whose white part is drawn anew. Make `mask` the size of
`image`, and give the job that size in `width` and `height`: scale or crop
both pictures to multiples of 64 first.

An `upscale` job takes one `image` and returns it as many times larger as
the model makes it, four times on each side for Real-ESRGAN x4plus. The
kit's [`PictureCompare`](/docs/developers/views/kit#pictures) draws both of
its pictures at the width of its box, so pass the picture and its upscale
as they are to compare them.

### Make a picture from pictures {#references}

An image model that reads reference pictures has `references` in its
schema: 1 to 10 PNG or JPEG pictures. The prompt says what to do with
them: change one picture, or draw the people, things and styles of
several in a new one.

```javascript
const job = await ctx.jobs.submit({
  kind: 'image',
  model: card.id,
  input: {
    prompt: 'Make the sky a stormy evening, keep everything else',
    references: [photo],
    width: 1024,
    height: 768,
  },
});
```

`imageGuidance` sets how closely the picture keeps to its references,
where the model takes it. Each reference costs about as much memory and
time as the picture the job draws.

The schema offers `references` on every model that loads as a separate
diffusion model beside its encoders, but only a model made for editing
follows them. FLUX.1 Kontext, FLUX.2 and Qwen-Image-Edit models do. A
text-to-image model such as FLUX.1 dev, Qwen-Image or Z-Image Turbo reads
the pictures but was not trained on them, and Stable Diffusion 3 ignores
them. Hearthscale cannot tell an edit model from a text-to-image model of
the same family by its files, so let the user pick the model, or name an
edit model's card. A Qwen-Image-Edit model with a GGUF encoder reads its
references well only when it was installed with the encoder's vision
projector; see [install a model](/docs/developers/apps/models#install). A complete Stable Diffusion 1.x, 2.x or XL checkpoint
reads no references, and its schema has none.

### Draw with LoRA adapters {#loras}

A LoRA adapter changes what an image model draws, such as its style or a
person it learned. When an image model's schema has `loras`, pass a list
of `{ adapter, weight? }`.

```javascript
const { cards } = await ctx.models.list({ kind: 'adapter' });
const style = cards.find((c) => c.fits?.includes(card.id));
const job = await ctx.jobs.submit({
  kind: 'image',
  model: card.id,
  input: {
    prompt: ['A lighthouse at dusk', ...(style.triggers ?? [])].join(', '),
    loras: [{ adapter: style.id, weight: 0.8 }],
  },
});
```

`adapter` is the card id of an adapter compatible with the model. Name each
adapter once. An adapter's card lists the models it is compatible with in `fits`. Its
`triggers` are the words a prompt needs for the adapter to take effect, as its repository
gives them. Add them to your prompt.

`weight` goes from -2 to 2, and is 1 if you leave it out. At 1, the adapter
applies at full strength. At 0, it has no effect. Below 0, it applies in
reverse. A prompt that contains `<lora:` is refused.

To let the user find more adapters, open the Server's Explore page from a
view when the user clicks. Call
[`hearthscale/ui/open-explore`](/docs/developers/reference/bridge#ui) with
`{ kind: 'adapter' }`.

### Make a video {#video}

Declare the kind, and read what the model makes from its schema:

```json title="app.json"
"uses": ["jobs"],
"models": { "video": { "required": false } }
```

```javascript
const { cards } = await ctx.models.list({ kind: 'video' });
const input = cards[0].jobs.video.input;
const lengths = input.properties.frames.enum; // [5, 9, 13, 17, ...]
const starts = 'image' in input.properties;

const job = await ctx.jobs.submit({
  kind: 'video',
  model: cards[0].id,
  input: { prompt: 'A red fox runs through deep snow', width: 832, height: 480, frames: 33 },
});
// done.outputs: [{ name: 'video.webm', mediaType: 'video/webm', asset }]
// done.data: { seed, frames: 33, frameRate: 16, seconds: 2.0625, sound: false }
```

- `width` and `height` are multiples of the `multipleOf` their schema states, which differs between families.
- `frames` is one of the lengths in its `enum`. Any other length is refused, so offer those or snap to the nearest. The Server never changes the length you ask for.
- `frameRate` sets how many frames the clip shows each second. It is absent on a model that makes one rate.
- `image` is a picture to start from, and `endImage` a picture to end on. A field is absent on a model that does not read it. `endImage` needs `image`.
- `data.sound` says whether the clip holds sound. It holds sound where the model makes it, such as LTX-2 and MiniMax-H3. Your prompt describes the sound too.
- `data.seed` draws the same clip again with the same input. The Server places a model by the memory free, and another placement rounds the frames a little otherwise.

A job's `progress` covers its sampling, and its `phase` is then `Sampling`. Then it decodes the frames: `fraction` stays at 1 and `phase` is `Decoding`. The preview is an animated picture of the clip so far. Show the clip in a `<video>` element, from its [asset's address](/docs/developers/views/context#asset-bytes).

### Make music {#music}

Music models differ more than other kinds, so read each one's schema
before you offer an action:

- `prompt` describes the music. Where its `description` says so, the model
  reads it as comma-separated tags, such as `lo-fi, piano, 80 bpm`.
- `seconds` is the longest the music may run, from 1 to 300, where the
  model takes a length. The clip can come out shorter.
- `lyrics`, `seed`, `steps` and `guidance` are there where the model takes
  them.
- `audio` is there where the model changes or continues a recording. Its
  `description` states the longest source the model takes, and a longer
  one is refused with that limit.
- Every other field is the model's own option, by its name in camel case,
  with the `enum`, bounds, `default` and `description` the model states.

A model that works in several modes names them in one of those fields.
Read them from the model card before you show an action:

```javascript
const { cards } = await ctx.models.list({ kind: 'music' });
const input = cards[0].jobs.music.input;
const modes = input.properties.route?.enum ?? [];
const sings = 'lyrics' in input.properties;
```

ACE-Step 1.5 names its modes in `route`. `text2music`, its default, makes a
song from `prompt` and `lyrics`. `cover` makes the source `audio` again in
the style of the prompt, as closely as `audioCoverStrength` says. `repaint`
makes the stretch from `repaintingStart` to `repaintingEnd`, in seconds,
again and keeps the rest. `lego` adds the track `trackName`, such as
`drums`, to the source, `extract` takes that track out of it, and
`complete` adds the tracks `completeTrackClasses` names. Stable Audio 3
models name theirs in `audioInputKind`: `init_audio` starts from the
source, and `inpaint_audio` redraws the stretches `inpaintMaskStartSec`
and `inpaintMaskEndSec` name. A mode such as "continue" or "extend" is
there only where a model's schema names it. Offer only the actions the
schema of the chosen model has: a field it does not list is refused.

A music job writes a WAV at the model's own sample rate, which differs
from model to model: read it from the file's header before you mix the
clip with other sound. A separation writes its stems at 44.1 kHz.

### Who said what, and stems {#recordings}

A transcript and its speakers are two jobs on one recording: a
`transcription` job for `data.segments` and a `diarization` job for
`data.turns`. Give each segment the speaker whose turn overlaps it most.

A `separation` job writes one WAV for each stem it keeps, such as
`vocals.wav` and `drums.wav`. Name `stems` to keep some of them. A stem
the model does not write fails the job, and the reason names the stems
it writes.

## Follow a job {#follow-it}

```javascript
const stop = ctx.jobs.on('progress', (job) => {
  if (job.progress?.preview) showPreview(job.progress.preview);
  if (job.status === 'completed') console.log(job.outputs);
  if (job.status === 'failed') console.log(job.error);
});
```

Subscribe to progress, then read `get(id)` to catch jobs that already finished.
`cancel(id)` stops queued or running jobs. A job whose outputs are being
kept when the cancel arrives completes with them. `on('progress')` hears
every job of your app, also the ones your views submit.

A `music`, `separation` or `diarization` job reports no progress before it
ends: its `fraction` stays at 0 until it completes, so show that it runs,
not how far it is.

A job's record has these fields:

| Field         | Value                                                                                                                                                                                                           |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | The job's id.                                                                                                                                                                                                   |
| `kind`        | The kind word it runs.                                                                                                                                                                                          |
| `app`         | The app that submitted it.                                                                                                                                                                                      |
| `session`     | The conversation it belongs to, if a tool's function submitted it.                                                                                                                                              |
| `callId`      | The tool call that submitted it, if a tool's function submitted it.                                                                                                                                             |
| `model`       | The model that runs it, by card id.                                                                                                                                                                             |
| `priority`    | `interactive` for a job the user waits on, submitted inside a tool call of the user's turn, from a view or within 30 seconds of a press of the app's hotkey; `batch` for any other. Interactive jobs run first. |
| `status`      | `queued`, `running`, `completed`, `failed` or `cancelled`.                                                                                                                                                      |
| `submittedAt` | When it was submitted.                                                                                                                                                                                          |
| `waiting`     | Why a running job has not started on its machine, such as busy models holding the memory it needs.                                                                                                              |
| `progress`    | While it runs: `fraction`, the share done; `phase`, the step it is on in the runtime's words; and `preview`, the asset of the latest picture of the work, where the runtime makes them.                         |
| `outputs`     | What it made: `{ name, mediaType, asset }` for each output, or `{ name, mediaType, path }` for one written to `save`.                                                                                           |
| `data`        | What the job states beside its outputs, such as `seeds` or `segments`.                                                                                                                                          |
| `error`       | Why it failed.                                                                                                                                                                                                  |
| `finishedAt`  | When it ended.                                                                                                                                                                                                  |

A preview asset lasts until the next preview or the end of the job: show
it while the job runs, and the outputs once it ends.

Finished records remain in memory until restart, with the 200 most recently
submitted finished jobs retained after each submission. Removing records
leaves assets intact.

## Memory on a Hearthscale Server {#memory-for-a-job}

The Server estimates memory from model weights, request size and earlier
measurements. Jobs wait for busy models, use tiled image generation when
possible, or fail with an explanation if they cannot fit. The card's
`memory` is the check a job of the size its words name meets as it starts:
`ready` is `false` where the job would be refused now, and its `words` name
the limit, the memory free or Windows' commit limit, and what helps.
See [Server memory planning](/docs/server/models/memory#media).

## Progress on the tool call {#progress-on-the-call}

Jobs submitted inside tools show progress or waiting reasons on the call's
transcript row. Agent `generate` jobs also carry `session` and `callId`.

## Read a job's results {#where-the-results-go}

Read output assets with `ctx.assets.get(id)` or export them through
`ctx.fs.export`. Tool-submitted jobs belong to their conversation; return
assets as [content parts](/docs/developers/apps/tools#answer-a-useful-result)
to show them. For calls from another app's conversation, your app also
holds the assets until released. Jobs outside tool calls belong to the app.

## Save the outputs to a folder {#save}

With `save`, each output is written into the folder under its name, and
replaces a file of that name; the folder is made if it does not exist.
Outputs of one kind have the same names, such as `music.wav`, so give
each job a folder of its own, such as `tracks/<song id>`.
`path` names a folder: a file there, or a mount of one file, is refused.
The output then carries `path`, its path inside the mount, instead of
`asset`:

```javascript
const job = await ctx.jobs.submit({
  kind: 'music',
  input: { prompt: 'Calm piano', seconds: 30 },
  save: { root: 'data', path: 'tracks' },
});
// done.outputs: [{ name: 'music.wav', mediaType: 'audio/wav', path: 'tracks/music.wav' }]
```

`save` follows the rule of [`ctx.fs.write`](/docs/developers/apps/files):
your app's `data` mount takes it from any call, and another writable mount
only inside a tool declared `mutating`. The folder is checked when the job
is submitted and again when its outputs are written: if the user took the
folder back, or a link in it now leads outside the mount, the job fails.
A job that fails keeps none of its outputs.

## Run jobs from a view

Declare `jobs` for `hearthscale/jobs/submit`, `get` and `cancel`. A view
names `kind`, `input` and `model`; its outputs are assets of the app.
`save` is the backend's alone: to keep a view's outputs in a folder, pass
their assets to a tool that calls `ctx.fs.export`. View-submitted jobs
belong to the app. A view hears `hearthscale/jobs/progress` for every job
of the app, the ones the app's backend submits included, and `get` and `cancel`
reach each of them.

A view shows a picture or plays a video, a song or a recording straight from its
asset's address, streamed and by range, instead of reading it whole in
base64: see [Stream an asset](/docs/developers/views/context#asset-bytes).
