---
title: Run models
description: Get completions from your app's chat model, run image, music, speech, transcription and embedding jobs, and list the other enabled apps.
---

Declare what your app needs from a model, rather than requiring a specific model. The agent's `model` block defines the requirements for conversations; `models` declares the kinds your backend uses directly. Hearthscale runs both on the user's available models.

## Declare the kinds of model your app uses {#declare-the-kinds-the-app-runs}

```json title="app.json"
"models": {
  "chat": { "required": false },
  "embedding": { "required": true },
  "image": { "required": false }
}
```

`models` names each kind your app runs itself, and whether the app works without it:

- `chat` is for the completions the backend asks for.
- `embedding`, `image`, `music`, `speech` and `transcription` are for jobs.
- `required: true` means the app does not work without a model of that kind. The enable card and the Marketplace listing then say that the app needs one.

The backend runs completions through `ctx.models` and jobs through `ctx.jobs`. Each one exists only if `uses` names it, so name the ones you call:

```json title="app.json"
"uses": ["models", "jobs"]
```

Each declared kind, and the kind of the app's agent, gets a model picker in the composer of the app's chat and a row on the app's settings page. The settings page sets the app's model for each kind. In the composer, the picker for the agent's kind sets the model of the conversation, and every other picker sets the app's model for its kind.

## Which model runs {#effective}

For each kind, Hearthscale takes the first of these that is set:

1. For the agent's conversations, the model the user picked for the conversation in the composer.
2. The model the user chose for the app: on its settings page, or in the composer for a kind other than the agent's.
3. The default model the user set for the kind under **Settings → Providers**.
4. For the agent's kind, the first model in the manifest's `agent.model.recommend` that meets the agent's need.
5. The first model in the catalogue that meets the need.

Steps 4 and 5 skip a model if its Hearthscale Server says this computer cannot hold it and still leave room for the user's other programs. This keeps automatic selection within the Server's memory limits. The picker shows a selection from the last three steps as **Automatic** with the model's name.

Hearthscale never substitutes another model for the user's selection. If that model is unavailable, or no model can run the requested kind, the request fails with an explanation. For example, the error may report that no model leaves enough memory for other programs.

```javascript
const chosen = await ctx.models.effective('chat');
if ('reason' in chosen) console.log(chosen.reason);
else console.log(chosen.card, chosen.source);
```

`ctx.models.effective(kind)` returns the model that would run, without running anything. It returns `{ card, source }`, where `source` is one of these:

- `app`: the app's model.
- `role`: the user's default.
- `automatic`: Hearthscale's own pick.

The shared result type also includes `session`, for a conversation's model. This method takes no conversation id, so it does not return that source. If nothing can run the kind, it returns `{ card: null, reason }`. For the `chat` kind of an app with an agent, a form can show the result as "Automatic" with the model's name from `ctx.models.for()`. That list holds chat models only, and `for()` rejects for an app with no agent.

## Get a completion from the chat model {#complete-on-the-chat-model}

```javascript
let text = '';
for await (const delta of ctx.models.complete({
  messages: [{ role: 'user', content: 'One sentence about the sea.' }],
})) {
  if ('text' in delta) {
    if (!delta.reasoning) text += delta.text;
  } else if (delta.stop === 'error') {
    throw new Error(delta.error);
  }
}
```

`ctx.models.complete(request)` streams one completion. It runs on the first of these:

1. The chat model the user chose for the app.
2. The default chat model under **Settings → Providers**.
3. Hearthscale's own pick: the first chat model that leaves room for the computer's other programs.

It does not use the model picked for a conversation, or what the agent's `model` block needs. For an app whose agent uses `chat`, the completion can therefore run on a different model from the one returned by `models.effective('chat')`.

Each delta is `{ text, reasoning? }`. A delta with `reasoning: true` carries the model's thinking. The stream ends with one last delta, `{ done: true, stop, usage?, toolCalls?, error? }`. `stop` is `end_turn`, `tool_calls`, `length`, `cancelled` or `error`.

The call never rejects. If no model can run the request, or the model fails, the last delta has `stop: 'error'` and the reason in `error`. To cancel the stream, pass an `AbortSignal` as the second argument. The stream then ends with `stop: 'cancelled'`. The signal must not already be aborted when you call `complete`; only an abort event after the call requests cancellation.

Model tokens used by completions inside a tool's function count against the calling turn's budget when the function returns successfully. If the function throws, that usage is not charged to the turn.

A request takes these fields:

| Field        | Value                                                                                                                                                                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `messages`   | Required. Each is `{ role, content, toolCalls?, toolCallId? }`. `role` is `system`, `user`, `assistant` or `tool`. `content` is text, or a list of `{ type: 'text', text }` and `{ type: 'image', asset, mediaType }` parts, for a picture the app holds. |
| `tools`      | `{ name, description, parameters }` for each tool the model may call. Its calls come back in the last delta's `toolCalls`.                                                                                                                                |
| `sampling`   | `{ temperature?, topP?, maxTokens? }`.                                                                                                                                                                                                                    |
| `reasoning`  | `none`, `auto` or `high`.                                                                                                                                                                                                                                 |
| `repeatable` | `true` asks for the same answer to the same request, as far as the runtime allows: a fixed seed, and on a Hearthscale Server no reuse of an earlier request's prompt cache.                                                                               |
| `format`     | `{ name?, schema }`: asks for JSON that matches the schema. A runtime that cannot do this refuses with its own error.                                                                                                                                     |
| `context`    | The minimum context length your request needs, in tokens. A Hearthscale Server loads the model with at least this much, or refuses the request with an error before it runs. Other providers use the context they have.                                   |

## Run a job

```javascript
const job = await ctx.jobs.submit('embedding', { texts: ['Hello, Hearthscale'] });
const done = await new Promise((resolve) => {
  const settle = (now) => {
    if (now.id !== job.id || now.status === 'queued' || now.status === 'running') return;
    stop();
    resolve(now);
  };
  const stop = ctx.jobs.on('progress', settle);
  ctx.jobs.get(job.id).then(settle);
});
if (done.status !== 'completed') throw new Error(done.error ?? done.status);
const { bytes } = await ctx.assets.get(done.result[0]);
const vectors = JSON.parse(new TextDecoder().decode(bytes));
```

`ctx.jobs.submit(kind, input)` starts one job on your app's model for that kind, and returns the job at once. A job can end before `submit` returns, so the listener alone can miss the end. Read the job with `ctx.jobs.get` once the listener is in place, as the example does.

A job's `result` lists the assets it made. `ctx.jobs.get(id)` reads the job later, and `ctx.jobs.cancel(id)` stops it. See [Run model jobs](/docs/developers/apps/jobs).

A job that a tool's function submits in another app's conversation, as a tool you offer to other apps does, belongs to that conversation. Your app holds its assets too, until it releases them with `ctx.assets.release`.

| Kind            | Input                                                        | Result                     |
| --------------- | ------------------------------------------------------------ | -------------------------- |
| `image`         | `{ prompt, size? }`, such as `size: '1024x1024'`             | One picture asset.         |
| `music`         | `{ prompt, seconds, lyrics? }`, `seconds` from 1 to 300      | One WAV asset.             |
| `speech`        | `{ text, voice? }`                                           | One WAV asset.             |
| `transcription` | `{ audio, language? }`, `audio` a mono, 16-bit PCM WAV asset | One text asset.            |
| `embedding`     | `{ texts }`                                                  | One JSON asset of vectors. |

An agent whose `tools` name the core `generate` tool makes pictures, music, speech, transcriptions and embeddings itself, on the user's models. The app needs no `models` block and no entry in `uses` for this.

## List the models for a conversation {#models-for-a-conversation}

For an app with an agent, `ctx.models.for()` lists the chat models Hearthscale can run now, each as `{ id, name, provider }`. The list does not check them against the agent's `model` block. A conversation on a model that lacks what the agent needs fails with an error that says why.

With `sessions.create`, `ctx.models.for(app)` and `ctx.models.effective(kind, app)` return the same for another app, for a conversation your app starts there. See [Start conversations](/docs/developers/apps/sessions).

## List the other apps {#the-other-apps}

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

`ctx.apps.list()` returns the enabled apps, for example to offer a task for each app with an agent. `ctx.apps.on('changed', fn)` calls `fn` each time the set of enabled apps changes, for example when an app is enabled, disabled or removed. Read the list again in `fn`. A backend that is not running receives no change events, so also read the list when the backend starts. The example keeps the ids in `ctx.store`, which needs `store` in `uses`.

| Field          | Value                                                                                 |
| -------------- | ------------------------------------------------------------------------------------- |
| `id`, `name`   | The app's id, and the name users see.                                                 |
| `description`  | The manifest's description.                                                           |
| `icon`         | `{ light, dark }`: the icon's file per colour scheme. `null` for an app with no icon. |
| `agent`        | Whether the app has an agent, and so holds conversations.                             |
| `capabilities` | The names of the tools it offers to other apps.                                       |
