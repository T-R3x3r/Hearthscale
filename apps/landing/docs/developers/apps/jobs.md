---
title: Jobs
description: Long-running model work outside a conversation, with progress and cancellation.
---

A job is one piece of model work that takes a while: a picture, a piece of music, speech, a transcription or a batch of embeddings. A backend submits it, hears its progress, and reads the assets it made. A conversation's agent makes the same things with the core `generate` tool; jobs are for the app's own work.

## Submit one

```javascript
const job = await ctx.jobs.submit('image', { prompt: 'A lighthouse at dusk', size: '1024x1024' });
```

The kind is one the manifest declares under `models`, and the job runs on the card the person chose for that kind on the app's settings page. The answer is the job as submitted: its `id`, `kind`, `status` and `submittedAt`.

## Follow it

`ctx.jobs.on('progress', fn)` hears every move of this app's jobs; `ctx.jobs.get(id)` reads one job now:

```javascript
const stop = ctx.jobs.on('progress', (job) => {
  if (job.status === 'completed') console.log(job.result);
  if (job.status === 'failed') console.log(job.error);
});
```

| Field      | Value                                                            |
| ---------- | ---------------------------------------------------------------- |
| `status`   | `queued`, `running`, `completed`, `failed` or `cancelled`.       |
| `progress` | `{ fraction }` while it runs, when the runtime reports one.      |
| `result`   | The assets it made, one id per output.                           |
| `error`    | Why it failed.                                                   |
| `session`  | The conversation it belongs to, when submitted from a tool body. |

`ctx.jobs.cancel(id)` stops a queued or running job.

## Where the results go

A job submitted from a tool body belongs to that conversation: its assets show in the transcript and the agent can refer to them. A job submitted elsewhere belongs to the app; read its assets with `ctx.assets.get(id)`, or export one into a mount the person granted with `ctx.fs.export`.

A page hears the same jobs through `client.jobs.watch(fn)` and submits its own with `client.jobs.submit(kind, input)`.
