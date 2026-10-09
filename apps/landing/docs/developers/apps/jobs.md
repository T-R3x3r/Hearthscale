---
title: Jobs
description: Long-running model work outside a conversation, with progress and cancellation.
---

A job is one piece of model work that takes a while: a picture, a piece of music, speech, a transcription or a batch of embeddings. A backend submits it, hears its progress, and reads the assets it made. A conversation's agent makes the same things with the core `generate` tool; jobs are for the app's own work.

## Submit one

Name `jobs` in `uses`, which gives the backend `ctx.jobs`, and declare the kind under `models`, so the person sees it on the enable card and can choose its model:

```json title="app.json"
"uses": ["jobs"],
"models": { "image": { "required": false } }
```

```javascript
const job = await ctx.jobs.submit('image', { prompt: 'A lighthouse at dusk', size: '1024x1024' });
```

The job runs on the model the app runs that kind on; see [which model runs](/docs/developers/apps/models#effective). The answer is the job as submitted: its `id` and `kind`, `card`, the model it runs on, `status`, which is `queued`, and `submittedAt`. When no model runs the kind, `submit` rejects with the reason in words. The input of each kind is in [Run a job](/docs/developers/apps/models#run-a-job).

## Follow it

`ctx.jobs.on('progress', fn)` hears every move of this app's jobs while the backend runs; `ctx.jobs.get(id)` reads one job now:

```javascript
const stop = ctx.jobs.on('progress', (job) => {
  if (job.status === 'completed') console.log(job.result);
  if (job.status === 'failed') console.log(job.error);
});
```

| Field        | Value                                                                                                           |
| ------------ | --------------------------------------------------------------------------------------------------------------- |
| `status`     | `queued`, `running`, `completed`, `failed` or `cancelled`.                                                      |
| `progress`   | `{ fraction }` while it runs, when the runtime reports one.                                                     |
| `waiting`    | Why a running job has not started on the machine that runs it, such as busy models holding the memory it needs. |
| `result`     | The assets it made, one id per output.                                                                          |
| `error`      | Why it failed.                                                                                                  |
| `finishedAt` | When it ended.                                                                                                  |
| `session`    | The conversation it belongs to, when submitted from a tool body.                                                |
| `callId`     | The tool call that submitted it, when submitted from a tool body.                                               |

`ctx.jobs.cancel(id)` stops a queued or running job. Hearthscale keeps the 200 most recent ended jobs until it restarts, so read a job's result soon after it ends; the assets it made stay.

## Memory for a job

On a Hearthscale Server, a picture, music, speech or transcription job is planned before it starts. The Server weighs the memory it needs from its model, its request (the size of a picture, the length of a clip or of a recording, the length of a text) and what earlier jobs of the same model held. While busy models hold that memory, the job waits, and `waiting` says why. A picture whose whole size does not get the graphics memory it needs now is drawn in tiles. A job that does not fit at all fails before it starts, and its `error` says what it needs and what is free, such as "… needs about 5.1 GB of system memory, and the computer has 4.6 GB free now. Close other programs to free 0.4 GB, or choose a smaller model."

## Progress on the call

A job submitted from a tool body belongs to that call. While it runs, the transcript shows its progress on the call's row, as the tool's title with the share done, such as "Render the report, 40 %", and a bar under it. The same holds for the agent's own `generate` calls, which are jobs of the app too: they carry the conversation in `session` and the call in `callId`.

## Where the results go

A job submitted from a tool body belongs to that conversation. Its assets show in the transcript, and the agent can refer to them, when the body answers them as [asset parts](/docs/developers/apps/tools#answer-a-useful-result) of its result. The body reads them with `ctx.assets.get(id)`. When an offered tool submits a job in another app's conversation, your app holds the results too, until you release them with `ctx.assets.release(id)`. A job submitted elsewhere belongs to the app; read its assets with `ctx.assets.get(id)`, or export one into a mount the person granted with `ctx.fs.export`.

A view with `jobs` in `uses` submits, reads and cancels the app's jobs with `hearthscale/jobs/submit`, `get` and `cancel`, and hears each move as `hearthscale/jobs/progress`. A job a view submits belongs to the app.
