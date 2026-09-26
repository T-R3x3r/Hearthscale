---
title: Run models
description: Complete on the app's chat model, and run image, music, speech, transcription and embedding jobs.
---

An app never names a model the person must have. An agent's `model` block states what a conversation needs; `models` states which other kinds the app itself uses; and the backend runs both on the cards the person has.

## Complete on the chat model

`ctx.models.complete(request)` streams one completion on the card this app runs chat on, or on the chat role when the app has no agent:

```javascript
let text = '';
for await (const delta of ctx.models.complete({
  messages: [{ role: 'user', content: 'One sentence about the sea.' }],
})) {
  if (delta.text) text += delta.text;
}
```

A request takes `messages`, `tools`, `sampling`, `reasoning` and `format`, which asks for JSON against a schema. A call from inside a tool body counts against that conversation's budget.

## Declare the kinds the app runs

`models` names each kind the app runs jobs on, and whether the app works without it:

```json title="app.json"
"models": {
  "embedding": { "required": true },
  "image": { "required": false, "recommend": ["stable-diffusion-3.5-medium"] }
}
```

The kinds are `embedding`, `image`, `music`, `speech` and `transcription`. A required kind with no card on this computer leaves the app unavailable, with the reason on its settings page. `recommend` names models the app is known to run well on, as a catalogue spells them; the Server prefers a match when it picks. The person chooses the card each kind runs on, per app, on the app's settings page.

## Run a job

`ctx.jobs.submit(kind, input)` starts one job on the card this app runs that kind on, and answers the job at once:

```javascript
const job = await ctx.jobs.submit('embedding', { texts: ['Hello, Hearthscale'] });
const done = await new Promise((resolve) => {
  const stop = ctx.jobs.on('progress', (update) => {
    if (update.id === job.id && update.status !== 'running' && update.status !== 'queued') {
      stop();
      resolve(update);
    }
  });
});
const [vectors] = done.result;
```

| Kind            | Input                            | Result                     |
| --------------- | -------------------------------- | -------------------------- |
| `image`         | `{ prompt, size? }`              | One picture asset.         |
| `music`         | `{ prompt, seconds }`            | One WAV asset.             |
| `speech`        | `{ text, voice? }`               | One WAV asset.             |
| `transcription` | `{ audio, language? }`, an asset | One text asset.            |
| `embedding`     | `{ texts }`                      | One JSON asset of vectors. |

A job's `result` lists the assets it made; `ctx.jobs.get(id)` reads it later and `ctx.jobs.cancel(id)` stops it. A job submitted from a tool body belongs to that conversation, so its assets show there; a job submitted elsewhere belongs to the app.

## Models for a conversation

`ctx.models.for()` lists the chat cards this app's conversations may run on; `ctx.models.for(app)` lists another app's, for a conversation this app starts there under `sessions.create`. See [Start conversations](/docs/developers/apps/sessions).

`ctx.models.effective(kind, app?)` answers the card a kind runs on when nobody picks one: `{ card, source }`, where `source` is `automatic` for Hearthscale's own choice, or `{ card: null, reason }` when nothing can run it. A form shows it as "Automatic" with the card's name from `models.for`.

An agent makes pictures, music, speech and transcriptions itself with the core `generate` tool, on the person's models; the app needs no `models` entry for that.
