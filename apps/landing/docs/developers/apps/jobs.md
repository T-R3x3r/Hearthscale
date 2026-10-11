---
title: Run model jobs
description: Make pictures, music, speech, transcriptions and embeddings from your app, and follow or cancel the work.
---

Jobs generate images, music, speech, transcripts or embeddings. Backends use
`ctx.jobs`; agents use the core `generate` tool.

## Submit a job {#submit-one}

Declare `jobs` and the model kinds your app uses:

```json title="app.json"
"uses": ["jobs"],
"models": { "image": { "required": false } }
```

```javascript
const job = await ctx.jobs.submit('image', { prompt: 'A lighthouse at dusk', size: '1024x1024' });
```

`submit` returns `{ id, kind, card, status: 'queued', submittedAt }`, or
rejects if no model can run it. See [model selection](/docs/developers/apps/models#effective)
and [job inputs](/docs/developers/apps/models#run-a-job).

## Follow a job {#follow-it}

```javascript
const stop = ctx.jobs.on('progress', (job) => {
  if (job.status === 'completed') console.log(job.result);
  if (job.status === 'failed') console.log(job.error);
});
```

Subscribe to progress, then read `get(id)` to catch jobs that already finished.
`cancel(id)` stops queued or running jobs.

| Field        | Value                                                                                              |
| ------------ | -------------------------------------------------------------------------------------------------- |
| `status`     | `queued`, `running`, `completed`, `failed` or `cancelled`.                                         |
| `progress`   | `{ fraction }` while it runs, if the runtime reports one.                                          |
| `waiting`    | Why a running job has not started on its machine, such as busy models holding the memory it needs. |
| `result`     | The assets it made, one id per output.                                                             |
| `error`      | Why it failed.                                                                                     |
| `finishedAt` | When it ended.                                                                                     |
| `session`    | The conversation it belongs to, if a tool's function submitted it.                                 |
| `callId`     | The tool call that submitted it, if a tool's function submitted it.                                |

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

Read assets with `ctx.assets.get(id)` or export through `ctx.fs.export`.
Tool-submitted jobs belong to their conversation; return assets as
[content parts](/docs/developers/apps/tools#answer-a-useful-result) to show them.
For calls from another app's conversation, your app also holds the assets
until released. Jobs outside tool calls belong to the app.

## Run jobs from a view

Declare `jobs` for `hearthscale/jobs/submit`, `get` and `cancel`.
Changes arrive as `hearthscale/jobs/progress`. View-submitted jobs belong to the app.
