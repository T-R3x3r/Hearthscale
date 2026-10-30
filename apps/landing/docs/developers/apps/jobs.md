---
title: Run model jobs
description: Make pictures, music, speech, transcriptions, stems, upscaled pictures, speaker turns and embeddings from your app, on the model you pick or the one set for the kind, and follow, cancel or save the work.
---

Jobs run a model of a kind other than chat: they generate images, music,
speech, transcripts, stems, upscaled pictures, speaker turns, embeddings,
or any other kind a runtime adds. Backends
use `ctx.jobs`; agents use the core `generate` tool, whose result shows the
outputs to the user and gives the model the job's [`data`](#follow-it) as
text.

A model that is not on the user's computer yet can be installed first: see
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
| `kind`  | Required. The kind word, such as `image`, `music`, `speech`, `transcription`, `separation`, `upscale`, `diarization` or `embedding`.                                  |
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
longest clip, are the schema's. Hearthscale checks the input against the
schema of the model that runs the job, and refuses one that does not match.

An embedding takes `{ texts }`, from 1 to 256 texts, on every embedding
model. The inputs of the first other kinds:

| Kind            | Input                                                                                                                                                                                                                                       | Outputs                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `image`         | `prompt`, and where the model reads them `negativePrompt`, `width`, `height`, `steps`, `seed`, `guidance`, `sampler`, `scheduler`, `count` (1 to 4), `image` with `strength`, `mask`, and [`references`](#references) with `imageGuidance`. | `image-1.png` and on; `data.seeds`, the seed of each picture.                   |
| `music`         | `prompt`, and where the model reads them `seconds`, `lyrics`, `seed`, `steps`, `guidance`, a source `audio`, and the other options the model names.                                                                                         | `music.wav`, or `music-1.wav` and on for more than one.                         |
| `speech`        | `text`, and where the model reads them `voice` and `speed`.                                                                                                                                                                                 | `speech.wav`.                                                                   |
| `transcription` | `audio`, and where the model reads them `language` and `words`, the [names and terms to expect](/docs/server/api/media#transcription-words).                                                                                                | `transcript.txt`; `data.segments`, each `{ start, end, text }`.                 |
| `separation`    | `audio`, a 44.1 kHz recording, and `stems`, the names of the stems to keep; every stem without it.                                                                                                                                          | One WAV per stem, such as `vocals.wav`.                                         |
| `upscale`       | `image`.                                                                                                                                                                                                                                    | `image.png`.                                                                    |
| `diarization`   | `audio`.                                                                                                                                                                                                                                    | No file; `data.turns`, each `{ start, end, speaker }`, speakers counted from 1. |
| `embedding`     | `texts`.                                                                                                                                                                                                                                    | `embeddings.json`, one vector per text, in order.                               |

A field of `"format": "asset"` takes the id of an asset your app holds, or
a conversation of your app holds, such as a picture to change or a
recording to transcribe. An array of them, such as `references`, takes a
list of ids. Its `contentMediaType`, such as `image/*`, names what it
takes; an asset of another type is refused. Its `description` states the
limits the model sets, such as the longest source a music model changes
or how many speakers a diarization model tells apart.

A recording can be any length: a whole song to separate, or a whole
meeting to transcribe and diarize. A recording to transcribe or to diarize
is a mono, 16-bit PCM WAV; a recording to separate is a 44.1 kHz PCM WAV.
Before the job starts, Hearthscale streams each asset to the Server,
on this computer or another one, so the job waits while a large file
travels. The Server refuses a file its disk has no room for, and a job
that needs more memory than the Server's computer has fails with the
reason. How each engine hears a long recording is in
[Long recordings](/docs/server/api/media#long).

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
Server draws one. `count` draws that many pictures, each with the next
seed. `image` starts from a picture, and `strength`, from 0 to 1, sets how
far the job moves from it. `mask` needs `image`: a picture whose white
part is drawn anew. An `upscale` job takes one `image` and returns it
larger.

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
edit model's card. A complete Stable Diffusion 1.x, 2.x or XL checkpoint
reads no references, and its schema has none.

### Make music {#music}

Music models differ more than other kinds, so read each one's schema
before you offer an action:

- `prompt` describes the music. Where its `description` says so, the model
  reads it as comma-separated tags, such as `lo-fi, piano, 80 bpm`.
- `seconds` is from 1 to 300, where the model takes a length.
- `lyrics`, `seed`, `steps` and `guidance` are there where the model takes
  them.
- `audio` is there where the model changes or continues a recording. Its
  `description` states the longest source the model takes, and a longer
  one is refused with that limit.
- Every other field is the model's own option, by its name in camel case,
  with the `enum`, bounds, `default` and `description` the model states.
  ACE-Step 1.5, for example, has `route`, its mode, such as `text2music`,
  `repaint`, `cover` or `lego`, with `repaintingStart` and `repaintingEnd`
  for the stretch it redoes, and `bpm` and `keyscale`.

Offer only the actions the schema of the chosen model has: a field it
does not list is refused.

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
kept when the cancel arrives completes with them.

A job's record has these fields:

| Field         | Value                                                                                                                                                                                   |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | The job's id.                                                                                                                                                                           |
| `kind`        | The kind word it runs.                                                                                                                                                                  |
| `app`         | The app that submitted it.                                                                                                                                                              |
| `session`     | The conversation it belongs to, if a tool's function submitted it.                                                                                                                      |
| `callId`      | The tool call that submitted it, if a tool's function submitted it.                                                                                                                     |
| `model`       | The model that runs it, by card id.                                                                                                                                                     |
| `priority`    | `interactive` for a job the user waits on, submitted inside a tool call of the user's turn or from a view; `batch` for one your backend submits on its own. Interactive jobs run first. |
| `status`      | `queued`, `running`, `completed`, `failed` or `cancelled`.                                                                                                                              |
| `submittedAt` | When it was submitted.                                                                                                                                                                  |
| `waiting`     | Why a running job has not started on its machine, such as busy models holding the memory it needs.                                                                                      |
| `progress`    | While it runs: `fraction`, the share done; `phase`, the step it is on in the runtime's words; and `preview`, the asset of the latest picture of the work, where the runtime makes them. |
| `outputs`     | What it made: `{ name, mediaType, asset }` for each output, or `{ name, mediaType, path }` for one written to `save`.                                                                   |
| `data`        | What the job states beside its outputs, such as `seeds` or `segments`.                                                                                                                  |
| `error`       | Why it failed.                                                                                                                                                                          |
| `finishedAt`  | When it ended.                                                                                                                                                                          |

A preview asset lasts until the next preview or the end of the job: show
it while the job runs, and the outputs once it ends.

Finished records remain in memory until restart, with the 200 most recently
submitted finished jobs retained after each submission. Removing records
leaves assets intact.

## Memory on a Hearthscale Server {#memory-for-a-job}

The Server estimates memory from model weights, request size and earlier
measurements. Jobs wait for busy models, use tiled image generation when
possible, or fail with an explanation if they cannot fit.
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
Changes arrive as `hearthscale/jobs/progress`. View-submitted jobs belong to
the app.

A view shows a picture or plays a song or a recording straight from its
asset's address, streamed and by range, instead of reading it whole in
base64: see [Stream an asset](/docs/developers/views/context#asset-bytes).
