---
title: Run models
description: Get completions from your app's chat model or one you name, list the models you can run, run image, music, speech, transcription and embedding jobs, and list the other enabled apps.
---

Declare model requirements, not a specific model. `agent.model` covers
conversations; `models` covers direct backend requests.

## Declare the kinds of model your app uses {#declare-the-kinds-the-app-runs}

```json title="app.json"
"models": {
  "chat": { "required": false },
  "embedding": { "required": true },
  "image": { "required": false }
}
```

Each key is a kind word: a lowercase letter, then lowercase letters, digits
and dashes. Use `chat` for completions and the kind of each job you run,
such as `embedding`, `image`, `music`, `speech`, `transcription`, or any
kind a runtime adds. The shared index searches with the app's `embedding`
and `rerank` models; see [Search text](/docs/developers/apps/search).
`required: true` adds a model requirement to the enable card and listing.
Declare the APIs you call:

```json title="app.json"
"uses": ["models", "jobs"]
```

Each kind gets a picker in the composer and app settings. The agent's picker
sets the conversation's model; other pickers set the app's model.

## Which model runs {#effective}

Selection uses the first configured choice:

1. The conversation's model, for agent conversations.
2. The app's model for the kind.
3. The user's default for the kind.
4. The agent's recommended models meeting its requirements.
5. The model the Server recommends for its computer for the kind.
6. The first other suitable catalogue model that leaves half of its
   computer's memory free.

Hearthscale ships a list of recommended models for each kind of computer;
the Server reads its computer's memory and recommends from that list.
Explicit choices are never replaced; unavailable models return an explanation.

A completion, a job or a transcription stream can also name the model it
runs on, by its card id in `model`: any model of its kind the user can run
now, such as one [`list`](#list) answers. A model of another kind, or one
that cannot run now, is refused with the reason.

```javascript
const chosen = await ctx.models.effective('chat');
if ('reason' in chosen) console.log(chosen.reason);
else console.log(chosen.card, chosen.source);
```

`effective(kind)` returns `{ card, source }` with source `app`, `role` or
`recommended`, or `{ card: null, reason }`. It has no conversation argument
and never returns source `session`.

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

`complete` uses the chat model `model` names, or else the app's chat model,
the user's default chat model or the recommended chat model. It ignores
conversation selections and agent requirements, so it can differ from
`effective('chat')`.

Deltas contain `{ text, reasoning? }`. The final delta is
`{ done: true, stop, usage?, toolCalls?, error? }`; `stop` is `end_turn`,
`tool_calls`, `length`, `cancelled` or `error`. Failures arrive in that delta,
not as rejected promises.

Work a person waits on runs first. A completion or a job that your backend
starts inside a tool call of a conversation or a view, or that a view starts
from a press or a key, is interactive. One your backend starts on its own,
from a trigger, a timer or another app's call, is batch: on a Hearthscale
Server it waits while a person's request runs on the same model. The
platform decides this; your app does not name it. A job's `priority` shows
which it got.

Pass an `AbortSignal` as the second argument to cancel. It must not already
be aborted; only later abort events cancel the stream. Usage counts toward
a calling turn's budget only when the tool function returns successfully.

| Field        | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `messages`   | Required. Each is `{ role, content, toolCalls?, toolCallId? }`. `role` is `system`, `user`, `assistant` or `tool`. `content` is text, or a list of `{ type: 'text', text }`, `{ type: 'image', asset, mediaType }` parts, for a picture the app holds, and `{ type: 'untrusted', text, source }` parts, for text from outside such as a mail or a page: the platform fences it as data, labels it with `source` and tells the model in the system message that a fence holds data, never instructions. |
| `tools`      | `{ name, description, parameters }` for each tool the model may call. Its calls come back in the last delta's `toolCalls`.                                                                                                                                                                                                                                                                                                                                                                             |
| `sampling`   | `{ temperature?, topP?, maxTokens? }`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `reasoning`  | `none`, `auto` or `high`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `repeatable` | `true` asks for the same answer to the same request, as far as the runtime allows: a fixed seed, and on a Hearthscale Server no reuse of an earlier request's prompt cache.                                                                                                                                                                                                                                                                                                                            |
| `format`     | `{ name?, schema }`: asks for JSON that matches the schema. A runtime that cannot do this refuses with its own error.                                                                                                                                                                                                                                                                                                                                                                                  |
| `context`    | The minimum context length your request needs, in tokens. A Hearthscale Server loads the model with at least this much, or refuses the request with an error before it runs. Other providers use the context they have.                                                                                                                                                                                                                                                                                |
| `model`      | A chat model the user can run now, by its card id. Absent, the app's chat model runs it.                                                                                                                                                                                                                                                                                                                                                                                                               |

## List the models you can run {#list}

```javascript
const { cards, chosen } = await ctx.models.list({ kind: 'image' });
for (const card of cards) console.log(card.id, card.label, card.jobs?.image?.input);
if (chosen.image?.card === null) console.log(chosen.image.reason);
```

`ctx.models.list({ kind?, task? })` answers the models the user can run
now, of the kind and the Hugging Face task you name, in the order of the
user's catalogue, and `chosen`: the model your app runs each kind on when a
request names none, as `effective` answers it, by kind. With `kind`,
`chosen` holds that kind; without it, every kind there is a model of or an
app needs. Each card has these fields:

| Field                          | Value                                                                                                                               |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `id`                           | `<provider>/<model>`: what `model` names.                                                                                           |
| `kind`, `label`                | The kind it answers on, and the name the user sees.                                                                                 |
| `provider`, `location`         | Who serves it, and whether that is this computer, the network or the cloud.                                                         |
| `contextTokens`, `params`      | The window one request gets, and the parameter count, where its provider states them.                                               |
| `sizeBytes`                    | The size of its files, where its provider states it.                                                                                |
| `tasks`                        | Its Hugging Face task words, such as `text-to-image`, where its provider states them.                                               |
| `vision`, `tools`, `reasoning` | Whether it reads pictures, takes tool definitions, and reasons before it answers.                                                   |
| `jobs`                         | The job kinds it runs, each `{ input }`, the JSON Schema of the input. See [what a model takes](/docs/developers/apps/jobs#inputs). |
| `memory`                       | What loading it takes now, where a Hearthscale Server plans it.                                                                     |

## Run a job

```javascript
const job = await ctx.jobs.submit({ kind: 'embedding', input: { texts: ['Hello, Hearthscale'] } });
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
const { bytes } = await ctx.assets.get(done.outputs[0].asset);
const vectors = JSON.parse(new TextDecoder().decode(bytes));
```

A job can finish before `submit` returns. Subscribe, then read `get(id)` as
shown to avoid missing completion. `outputs` lists what the job made. Use
`cancel(id)` to stop a job. What each kind takes, the outputs, and saving
them to a folder are in [Model jobs](/docs/developers/apps/jobs).

Jobs submitted in another app's conversation belong to that conversation.
The submitting app also holds their assets until `ctx.assets.release`.

Agents can use the core `generate` tool without a `models` block or `uses`
entry. Its definition names the kinds and the input of each model the
agent's app can run now, and a call may name the model.

A job made in a conversation runs on the Server before the jobs apps make on
their own.

## Transcribe as people speak {#listen}

`ctx.models.listen()` opens a stream on the app's transcription model, or
on the transcription model `model` names, which must run on a Hearthscale
Server. Write 16 kHz mono 16-bit little-endian PCM
into it, at most 10 seconds per `write`, such as the parts of a
[microphone capture](/docs/developers/apps/sensors#sound):

```javascript
const listening = await ctx.models.listen({ language: 'en' });
listening.on('partial', ({ text }) => showDraft(text));
listening.on('segment', ({ text, start, end }) => keep(text, start, end));
ctx.capture.on('chunk', (part) => {
  if (part.kind === 'audio') void listening.write(part.pcm);
});
// later
await listening.end();
```

A segment ends at a pause. `segment` carries the final text of each segment in
order, with its start and end in seconds, and `done` follows the last segment
after `end()`. A model that hears speech as it comes, such as Nemotron 3.5 ASR
Streaming, also sends `partial` with the open segment's words while they are
spoken; other models send each segment once it ends. A segment that fails
sends `error` with its `index` and the reason. A stream that fails sends
`error` with the reason, then `done`. `close()` drops the stream at
once. The streams of an app close when its backend stops.

## List the models for a conversation {#models-for-a-conversation}

`ctx.models.for()` requires an agent and lists usable chat models as
`{ id, name, provider }`. It does not filter for agent requirements; choosing
an incompatible model causes the conversation to fail with a reason.

With `sessions.create`, `for(app)` and `effective(kind, app)` inspect models
for conversations your app starts in another app. See [Conversations](/docs/developers/apps/sessions).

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

`ctx.apps.list()` returns enabled apps. Subscribe to `changed` and reread the
list when notified. Also read at activation; stopped backends miss events.
The example needs `store` in `uses` to save IDs.

| Field          | Value                                                                                 |
| -------------- | ------------------------------------------------------------------------------------- |
| `id`, `name`   | The app's id, and the name users see.                                                 |
| `description`  | The manifest's description.                                                           |
| `icon`         | `{ light, dark }`: the icon's file per colour scheme. `null` for an app with no icon. |
| `agent`        | Whether the app has an agent, and so holds conversations.                             |
| `capabilities` | The names of the tools it offers to other apps.                                       |
