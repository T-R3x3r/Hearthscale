---
title: Run model jobs
description: Make pictures, music, speech, transcriptions and embeddings from your app, on the model you pick or the one set for the kind, and follow, cancel or save the work.
---

Jobs run a model of a kind other than chat: they generate images, music,
speech, transcripts, embeddings, or any other kind a runtime adds. Backends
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
| `kind`  | Required. The kind word, such as `image`, `music`, `speech`, `transcription` or `embedding`.                                                                          |
| `input` | Required. The input the model takes for the kind, an object. See [what a model takes](#inputs).                                                                       |
| `model` | A model the user can run now, by its card id, such as one [`ctx.models.list`](/docs/developers/apps/models#list) answers. Absent, the model set for the kind runs it. |
| `save`  | `{ root, path }`: a folder of one of your app's writable mounts the outputs are written to. Absent, the outputs are assets.                                           |

`submit` returns `{ id, kind, model, status: 'queued', submittedAt }`, or
rejects with the reason in words: no model of the kind can run, the model
you named is of another kind or cannot run now, or the input does not match
what the model takes. See [model selection](/docs/developers/apps/models#effective).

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

| Kind            | Input                                                                                                                                                                                     | Outputs                                                       |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `image`         | `prompt`, and where the model reads them `negativePrompt`, `width`, `height`, `steps`, `seed`, `guidance`, `sampler`, `scheduler`, `count` (1 to 4), `image` with `strength`, and `mask`. | `image-1.png` and on; `data.seeds`, the seed of each picture. |
| `music`         | `prompt`, and where the model reads them `seconds`, `lyrics` and `seed`.                                                                                                                  | `music.wav`.                                                  |
| `speech`        | `text`, and where the model reads them `voice` and `speed`.                                                                                                                               | `speech.wav`.                                                 |
| `transcription` | `audio`, and `language`.                                                                                                                                                                  | `transcript.txt`; `data.segments` where the model times them. |
| `embedding`     | `texts`.                                                                                                                                                                                  | `embeddings.json`, one vector per text, in order.             |

A field of `"format": "asset"` takes the id of an asset your app holds, or
a conversation of your app holds, such as a picture to change or a
recording to transcribe. Its `contentMediaType`, such as `image/*`, names
what it takes; an asset of another type is refused. A recording to
transcribe is a mono, 16-bit PCM WAV of at most 25 MiB.

## Follow a job {#follow-it}

```javascript
const stop = ctx.jobs.on('progress', (job) => {
  if (job.progress?.preview) showPreview(job.progress.preview);
  if (job.status === 'completed') console.log(job.outputs);
  if (job.status === 'failed') console.log(job.error);
});
```

Subscribe to progress, then read `get(id)` to catch jobs that already finished.
`cancel(id)` stops queued or running jobs.

| Field        | Value                                                                                                                                                                                   |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `model`      | The model that runs it, by card id.                                                                                                                                                     |
| `status`     | `queued`, `running`, `completed`, `failed` or `cancelled`.                                                                                                                              |
| `progress`   | While it runs: `fraction`, the share done; `phase`, the step it is on in the runtime's words; and `preview`, the asset of the latest picture of the work, where the runtime makes them. |
| `waiting`    | Why a running job has not started on its machine, such as busy models holding the memory it needs.                                                                                      |
| `outputs`    | What it made: `{ name, mediaType, asset }` for each output, or `{ name, mediaType, path }` for one written to `save`.                                                                   |
| `data`       | What the job states beside its outputs, such as `seeds` or `segments`.                                                                                                                  |
| `error`      | Why it failed.                                                                                                                                                                          |
| `finishedAt` | When it ended.                                                                                                                                                                          |
| `session`    | The conversation it belongs to, if a tool's function submitted it.                                                                                                                      |
| `callId`     | The tool call that submitted it, if a tool's function submitted it.                                                                                                                     |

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
only inside a tool declared `mutating`.

## Run jobs from a view

Declare `jobs` for `hearthscale/jobs/submit`, `get` and `cancel`. A view
names `kind`, `input` and `model`; its outputs are assets of the app.
Changes arrive as `hearthscale/jobs/progress`. View-submitted jobs belong to
the app.
