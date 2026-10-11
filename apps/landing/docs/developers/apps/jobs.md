---
title: Run model jobs
description: Make pictures, music, speech, transcriptions and embeddings from your app, and follow or cancel the work.
---

A job generates an image, music, speech, a transcription or embeddings. Your backend submits the work, follows its progress and reads the resulting assets. Jobs are for your app's own work. In a conversation, the agent makes the same things with the core `generate` tool.

## Submit a job {#submit-one}

`jobs` in `uses` gives the backend `ctx.jobs`. Declare the kind under `models`, so the user sees it on the enable card and can choose its model.

```json title="app.json"
"uses": ["jobs"],
"models": { "image": { "required": false } }
```

```javascript
const job = await ctx.jobs.submit('image', { prompt: 'A lighthouse at dusk', size: '1024x1024' });
```

The job runs on your app's model for that kind; see [Which model runs](/docs/developers/apps/models#effective). `submit` returns the job as submitted: its `id`, `kind`, `card` (the model it runs on), `status` (`queued`) and `submittedAt`. If no model can run that kind of job, `submit` rejects with an error explaining why. The input of each kind is in [Run a job](/docs/developers/apps/models#run-a-job).

## Follow a job {#follow-it}

```javascript
const stop = ctx.jobs.on('progress', (job) => {
  if (job.status === 'completed') console.log(job.result);
  if (job.status === 'failed') console.log(job.error);
});
```

`ctx.jobs.on('progress', fn)` calls `fn` on every change to your app's jobs while the backend runs. `ctx.jobs.get(id)` reads one job now. `ctx.jobs.cancel(id)` stops a queued or running job.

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

Hearthscale keeps finished jobs in memory until it restarts. On each submission, it removes older finished jobs until only the 200 most recently submitted finished jobs remain. Read results soon after a job ends; removing the job record does not remove its assets.

## Memory on a Hearthscale Server {#memory-for-a-job}

A Hearthscale Server plans a picture, music, speech or transcription job before it starts. It estimates the memory from the model, the request (the size of a picture, the length of a clip, a recording or a text) and the memory used by earlier jobs of the same model. For a model with no earlier jobs, it uses measurements from other models of the same runtime build and kind, and for the first job of a build, the model's weights alone.

- While busy models hold that memory, the job waits, and `waiting` says why.
- If a picture cannot get all the graphics memory it needs at full size, the Server draws it in tiles, when the tiled plan fits now or can wait.
- A job that does not fit at all fails before it starts. Its `error` says why, such as "… needs about 5.1 GB of system memory, and the computer has 4.6 GB free now. Close other programs to free 0.4 GB, or choose a smaller model."

## Progress on the tool call {#progress-on-the-call}

A job that a tool's function submits belongs to that call. While it runs, the transcript shows its progress on the call's row: the tool's title with the percentage completed, such as "Render the report, 40 %", and a bar under it. While the job waits for memory, the row shows the `waiting` text instead.

The agent's `generate` calls are jobs of your app too. They carry the conversation in `session` and the call in `callId`, and their row reads "Making" and what they make, such as "Making an image, 42 %".

## Read a job's results {#where-the-results-go}

- A job that a tool's function submits belongs to that conversation. If the function returns its assets as [asset parts](/docs/developers/apps/tools#answer-a-useful-result) of its result, they show in the transcript and the agent can refer to them. The function reads them with `ctx.assets.get(id)`.
- If a tool you offer to other apps submits a job in another app's conversation, your app holds the results too, until you release them with `ctx.assets.release(id)`.
- A job submitted anywhere else belongs to your app. Read its assets with `ctx.assets.get(id)`, or export one into a mount the user granted with `ctx.fs.export`.

## Run jobs from a view

A view with `jobs` in `uses` submits, reads and cancels your app's jobs with `hearthscale/jobs/submit`, `get` and `cancel`, and gets each change as `hearthscale/jobs/progress`. A job that a view submits belongs to your app.
