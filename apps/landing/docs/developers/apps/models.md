---
title: Run models
description: Complete on the app's chat model, run image, music, speech, transcription and embedding jobs, and read what other apps run.
---

An app never names a model the person must have. An agent's `model` block states what a conversation needs; `models` states which kinds the app itself uses; and the backend runs both on the models the person has.

## Declare the kinds the app runs

`models` names each kind the app itself runs, and whether the app works without it:

```json title="app.json"
"models": {
  "chat": { "required": false },
  "embedding": { "required": true },
  "image": { "required": false }
}
```

The kinds are `chat`, for the completions the backend asks for, and `embedding`, `image`, `music`, `speech` and `transcription`, for jobs. `required: true` says the app does not work without a model of that kind: its enable card and its Marketplace listing say it needs one.

The backend runs completions through `ctx.models` and jobs through `ctx.jobs`, and each is there only when `uses` names it, so name the ones you call:

```json title="app.json"
"uses": ["models", "jobs"]
```

Each declared kind, and the kind of the app's agent, gets a model picker in the window's header while the app is on screen, and a row on the app's settings page. The settings page chooses the model each kind runs on for the app. In the header, the picker of the agent's kind chooses the model of the conversation on screen, and every other picker chooses the app's model for its kind.

## Which model runs {#effective}

For a kind of the app, Hearthscale takes the first of these that is set:

1. For the agent's conversations, the model the person picked for the conversation in the header.
2. The model the person chose for the app: on its settings page, or in the header for a kind other than the agent's.
3. The default model the person set for the kind under **Settings → Providers**.
4. For the agent's kind, a model the manifest's `agent.model.recommend` names that meets the agent's need.
5. The first model on the computer that meets the need.

A model the person chose is never replaced: when it is not available, the request fails with the reason. When nothing runs a kind, the request fails with the reason in words. The header shows a choice from the last three steps as **Automatic** with the model's name.

`ctx.models.effective(kind)` answers the effective choice without running anything:

```javascript
const chosen = await ctx.models.effective('chat');
if (chosen.card === null) console.log(chosen.reason);
else console.log(chosen.card, chosen.source);
```

The answer is `{ card, source }`, where `source` is `session`, `app`, `role` for the person's default, or `automatic` for Hearthscale's own pick; or `{ card: null, reason }` when nothing can run the kind. For the `chat` kind of an app with an agent, a form can show it as "Automatic" with the model's name from `ctx.models.for()`; that list holds chat models only, and it throws for an app with no agent.

## Complete on the chat model

`ctx.models.complete(request)` streams one completion on the chat model the person chose for the app; with none chosen, on the default chat model under **Settings → Providers**, and else on the first chat model on the computer. It does not use the model picked for a conversation, nor what the agent's `model` block needs, so for an app whose agent runs on `chat` it can run on another model than `models.effective('chat')` names.

```javascript
let text = '';
for await (const delta of ctx.models.complete({
  messages: [{ role: 'user', content: 'One sentence about the sea.' }],
})) {
  if (delta.text && !delta.reasoning) text += delta.text;
  if (delta.stop === 'error') throw new Error(delta.error);
}
```

A delta with `reasoning: true` carries the model's thinking. The stream ends with one last delta, `{ done: true, stop, usage?, toolCalls?, error? }`, where `stop` is `end_turn`, `tool_calls`, `length`, `cancelled` or `error`. The call never rejects: when no model can run the request, or the model fails, the last delta has `stop: 'error'` and the reason in `error`.

A request takes `messages`, `tools`, `sampling`, `reasoning` and `format`, which asks for JSON against a schema. A call from inside a tool body counts against the budget of the turn that made the call.

## Run a job

`ctx.jobs.submit(kind, input)` starts one job on the model the app runs that kind on, and answers the job at once:

```javascript
const job = await ctx.jobs.submit('embedding', { texts: ['Hello, Hearthscale'] });
const ended = (j) => j.status !== 'queued' && j.status !== 'running';
let stop;
const done = await new Promise((resolve) => {
  stop = ctx.jobs.on('progress', (update) => {
    if (update.id === job.id && ended(update)) resolve(update);
  });
  ctx.jobs.get(job.id).then((now) => ended(now) && resolve(now));
});
stop();
if (done.status !== 'completed') throw new Error(done.error ?? done.status);
const [asset] = done.result;
const vectors = JSON.parse(new TextDecoder().decode((await ctx.assets.get(asset)).bytes));
```

A job can end before `submit` answers, so the listener alone may never hear its end: read the job with `ctx.jobs.get` once the listener is in place. A job that a tool body submits in another app's conversation, as a plugin's tool does, belongs to that conversation, and `ctx.assets.get` refuses its assets.

| Kind            | Input                            | Result                     |
| --------------- | -------------------------------- | -------------------------- |
| `image`         | `{ prompt, size? }`              | One picture asset.         |
| `music`         | `{ prompt, seconds, lyrics? }`   | One WAV asset.             |
| `speech`        | `{ text, voice? }`               | One WAV asset.             |
| `transcription` | `{ audio, language? }`, an asset | One text asset.            |
| `embedding`     | `{ texts }`                      | One JSON asset of vectors. |

A job's `result` lists the assets it made; `ctx.jobs.get(id)` reads it later and `ctx.jobs.cancel(id)` stops it. See [Jobs](/docs/developers/apps/jobs).

An agent makes pictures, music, speech and transcriptions itself with the core `generate` tool, on the person's models; the app needs neither a `models` block nor an entry in `uses` for that.

## Models for a conversation

`ctx.models.for()` lists the chat models Hearthscale can run now, each `{ id, name, provider }`, for an app with an agent. The list does not check them against the agent's `model` block: a conversation on a model that lacks what the agent needs fails with the reason. With `sessions.create`, `ctx.models.for(app)` and `ctx.models.effective(kind, app)` answer the same for another app, for a conversation this app starts there. See [Start conversations](/docs/developers/apps/sessions).

## The other apps

`ctx.apps.list()` answers the enabled apps, so an app can reason about the others, such as offering a task for each app with an agent:

| Field          | Value                                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `name`   | The app's id and the name people see.                                                                                                 |
| `description`  | The manifest's description.                                                                                                           |
| `icon`         | `{ light, dark }`: the icon's file per colour scheme, which a page loads from `/apps/<id>/ui/<file>`; `null` for an app with no icon. |
| `agent`        | Whether the app has an agent, and so holds conversations.                                                                             |
| `capabilities` | The names of the tools it offers other apps.                                                                                          |

`ctx.apps.on('changed', fn)` calls `fn` each time the set of enabled apps changes, as when an app is enabled, disabled or removed. Read the list again there. A backend that is not running hears nothing, so read the list when it starts as well. This example keeps the ids in `ctx.store`, which needs `store` in `uses`:

```javascript
const refresh = async () => {
  const withAgents = (await ctx.apps.list()).filter((app) => app.agent);
  await ctx.store.set(
    'targets',
    withAgents.map((app) => app.id),
  );
};
ctx.apps.on('changed', () => void refresh());
```
