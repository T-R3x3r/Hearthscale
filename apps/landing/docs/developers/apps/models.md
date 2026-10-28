---
title: Run models
description: Get completions from your app's chat model or one you name, list the models you can run, ask the user to install one, run image, music, speech, transcription and embedding jobs, and list the other enabled apps.
---

Declare model requirements, not a specific model. `agent.model` covers
conversations; `models` covers direct backend requests.

## Declare the kinds of model your app uses {#declare-the-kinds-the-app-runs}

```json title="app.json"
"models": {
  "chat": { "required": false },
  "embedding": { "required": true },
  "image": { "required": false, "tasks": ["text-to-image"] }
}
```

Each key is a kind word: a lowercase letter, then lowercase letters, digits
and dashes. Use `chat` for completions and the kind of each job you run,
such as `embedding`, `image`, `music`, `speech`, `transcription`, or any
kind a runtime adds. The shared index searches with the app's `embedding`
and `rerank` models; see [Search text](/docs/developers/apps/search).
`required: true` adds a model requirement to the enable card and listing.

`tasks` names the Hugging Face tasks your app needs of the kind's model,
such as `text-to-image` or `image-to-image`. A model suits the app only
when its card states every one of them, so the pickers offer only those,
and a model the user picked that states fewer is refused with the reason.
A model whose provider states no tasks never suits a need that names
some. The tasks show on the enable card and the listing with the kind.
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

Deltas contain `{ text, reasoning?, logprobs? }`. The final delta is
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
| `options`    | What you ask of the runtime beyond `sampling`. See [completion options](#options).                                                                                                                                                                                                                                                                                                                                                                                                                     |

### Completion options {#options}

```javascript
for await (const delta of ctx.models.complete({
  messages: [{ role: 'user', content: 'Yes or no: is the sea salty?' }],
  options: { logprobs: true, topLogprobs: 3, stop: ['\n'] },
})) {
  for (const token of delta.logprobs ?? []) console.log(token.token, token.logprob, token.top);
}
```

| Option        | Value                                                                                                                 |
| ------------- | --------------------------------------------------------------------------------------------------------------------- |
| `logprobs`    | `true` puts the tokens of each text delta in its `logprobs`: `{ token, logprob, top }` for each token.                |
| `topLogprobs` | 0 to 20, with `logprobs`: how many of the likeliest other tokens `top` lists for each token, as `{ token, logprob }`. |
| `topK`        | Samples among this many likeliest tokens only; 0 turns it off.                                                        |
| `minP`        | 0 to 1: leaves out every token less likely than this share of the likeliest one.                                      |
| `grammar`     | A GBNF grammar the answer follows. A request with `format` names no grammar.                                          |
| `stop`        | Texts that end the answer where it would write them.                                                                  |
| `seed`        | The sampler's seed: the same request with the same seed gives the same answer, as far as the runtime allows.          |

Each card states the options its provider reads in `options`. A request
that names another is refused with the reason before it is sent: a
backend gets that reason in the last delta, and a view's call rejects.

| Provider                      | Options                                                                       |
| ----------------------------- | ----------------------------------------------------------------------------- |
| A Hearthscale Server          | `logprobs`, `topLogprobs`, `topK`, `minP`, `grammar`, `stop` and `seed`.      |
| Ollama                        | `logprobs`, `topLogprobs`, `stop` and `seed`.                                 |
| LM Studio                     | `topK`, `stop` and `seed`.                                                    |
| An OpenAI-compatible endpoint | `logprobs`, `topLogprobs`, `stop` and `seed`, as OpenAI's API documents them. |

## List the models you can run {#list}

```javascript
const { cards, chosen } = await ctx.models.list({ kind: 'image' });
for (const card of cards) console.log(card.id, card.label, card.jobs?.image?.input);
if (chosen.image?.card === null) console.log(chosen.image.reason);
```

`ctx.models.list({ kind?, task?, state? })` answers the models the user can
run now, of the kind and the Hugging Face task you name, in the order of the
user's catalogue, and `chosen`: the model your app runs each kind on when a
request names none, as `effective` answers it, by kind. With `kind`,
`chosen` holds that kind; without it, every kind there is a model of or an
app needs. With `state`, it answers the models in that state instead:
`absent` for the models a Hearthscale Server lists and does not hold yet,
which you can [ask to install](#install), `downloading` for the ones on
their way, and `unavailable` for the ones that cannot run on their
computer now. Each card has these fields:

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
| `options`                      | The [completion options](#options) a chat model takes.                                                                              |
| `state`                        | `ready`, `absent`, `downloading` or `unavailable`.                                                                                  |
| `memory`                       | What loading it takes now, where a Hearthscale Server plans it.                                                                     |

## Ask the user to install a model {#install}

```javascript
const { cards } = await ctx.models.list({ kind: 'image', state: 'absent' });
const allowed = await ctx.models.install(cards[0].id);
```

`ctx.models.install(card)` asks the user to install a model that a
Hearthscale Server lists and does not hold yet, by its card id, from the
tool a click in your view calls. Hearthscale shows a card at every
permission level that names the model and what it takes on disk, because
only the user decides what goes on their computer. It asks only inside a
call that a user's click started; at other times the call is refused.

`install` answers `true` when the user allowed it, and `false` when they
declined. On this computer's Server the download starts at once. A Server
on another computer installs the model once the person there approves it
too: its window shows the request with your app's id and the model's kind,
and until then the card stays `absent`. Follow the install with `list`:
the card moves to `downloading`, then to `ready`, and your app can then run
it. A model of another provider, one that is there or on its way, or a
Server that does not answer or refuses the install, rejects with the
reason. A model your app already asked for and the Server already took
answers `true` without a card.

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
agent's app can run now, and a call may name the model. Its result gives
the model the job's `data`, such as the seeds of its pictures or the
segments of a transcript, as text beside the outputs.

A job made in a conversation runs on the Server before the jobs apps make on
their own.

## Transcribe as people speak {#listen}

`ctx.models.listen()` opens a stream on the app's transcription model, or
on the transcription model `model` names, which must run on a Hearthscale
Server. Write 16 kHz mono 16-bit little-endian PCM
into it, at most 10 seconds per `write`, such as the parts of a
[microphone capture](/docs/developers/apps/sensors#sound):

```javascript
const listening = await ctx.models.listen({
  language: 'en',
  words: ['Kowalczyk', 'Hearthscale'],
});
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

`words` lists names and terms the speech holds, such as people, companies
and jargon, so the model writes them as you spell them. Only some models
take words, each within its own limit: see
[names and terms to expect](/docs/server/api/media#transcription-words).
`listen()` fails with the reason if the model takes no words or the words
pass its limit.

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
