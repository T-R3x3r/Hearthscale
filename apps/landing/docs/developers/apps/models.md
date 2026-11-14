---
title: Run models
description: Get completions from your app's chat model or one you name, list the models you can run, find models on Hugging Face, ask the user to install one and follow its download, run image, music, speech, transcription and embedding jobs, and list the other enabled apps.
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

Each key is a kind word: the word for what a model does, a lowercase
letter, then lowercase letters, digits and dashes. Use `chat` for
completions and the kind of each job you run, such as `embedding`, `image`,
`video`, `music`, `speech`, `transcription`, `separation`, `upscale`, `diarization`,
or any kind a runtime adds. The [file index](/docs/developers/apps/search)
searches with the device's own `embedding` and `rerank` models, not with your
app's.
`required: true` adds a model requirement to the enable card and listing.
`input` names the [setting](/docs/developers/apps/settings#options-from) that holds
the name of the microphone for a transcription model. **Test** on your app's page
records from it.

Each model the user can run has a **model card**: its entry in
[`ctx.models.list`](#list), named by its card id, `<provider>/<model>`. Other
pages say **card** for a request the user answers in the window, such as the
install card.

A LoRA adapter's card has the kind `adapter`. You don't send requests to an
adapter. An image job names the adapters it draws with, as in
[draw with LoRA adapters](/docs/developers/apps/jobs#loras). A language
model loads with the adapters the user sets in the Server's
[model settings](/docs/server/models/settings#lora).

`tasks` names the Hugging Face tasks your app needs of the kind's model,
such as `text-to-image` or `image-to-image`. A model suits the app only
when its model card states every one of them, so the pickers offer only
those, and a model the user picked that states fewer is refused with the
reason. A model whose provider states no tasks never suits a need that
names some. The tasks show on the enable card and the listing with the
kind. `task` in [`list`](#list) takes the same Hugging Face words;
[`discover`](#discover) has words of its own, in its table below.

A Hearthscale Server's model card states the tasks of the Hugging Face
repository it was installed from, and always the task of its kind:

| Kind            | Task                           |
| --------------- | ------------------------------ |
| `chat`          | `text-generation`              |
| `image`         | `text-to-image`                |
| `upscale`       | `image-to-image`               |
| `video`         | `text-to-video`                |
| `speech`        | `text-to-speech`               |
| `transcription` | `automatic-speech-recognition` |
| `diarization`   | `voice-activity-detection`     |
| `music`         | `text-to-audio`                |
| `separation`    | `audio-to-audio`               |
| `embedding`     | `feature-extraction`           |
| `rerank`        | `text-ranking`                 |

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
5. The model the Server recommends for that device and kind.
6. The first other suitable catalogue model that leaves half of its
   device's memory free.

The Server asks Hearthscale which models suit the device, from the device's memory
and the Server's runtimes, and keeps the last answer. A recommended model is small enough to load whole
on the graphics card, with room for its context, or to run on the processor in half of
the device's memory, as on a device with no graphics card. Before the Server offers a
recommended chat model, its own memory plan checks that the model holds the context of
the shell's first turn on that device.
Explicit choices are never replaced; unavailable models return an explanation.
A model installed for your app, from the app's
[introduction card](/docs/developers/apps/manifest#onboarding) or with
[`install`](#install) after the user's yes, becomes the app's model for that
kind once it is ready, if `models` or your agent names that kind and the app
has no model of it. A restart in between does not lose it, and a disabled
app takes it once it is enabled again. An install that ends without the
model, because it was declined, cancelled or failed, or the model was
deleted, chooses nothing.

A completion, a job or a transcription stream can also name the model it
runs on, by its card id in `model`: any model of its kind the user can run
now, such as one [`list`](#list) answers. A model of another kind, or one
that cannot run now, is refused with the reason.

```javascript
const chosen = await ctx.models.effective('chat');
if ('reason' in chosen) console.log(chosen.reason);
else console.log(chosen.card, chosen.source);
```

`languages()` returns the short codes of the languages the user chose on your app's
page, or an empty list. Pass one as `language` to a stream if your model supports it.

`effective(kind)` returns `{ card, source }` with source `app`, `role` or
`recommended`, or `{ card: null, reason }`. It has no conversation argument
and never returns source `session`.

### Let the user choose a model {#choose}

Draw no model picker of your own. Where your view lets the user choose the
model of a kind, place a [model slot](/docs/developers/views/slots#model):
Hearthscale draws a picker there, with each model's publisher picture,
the memory it takes and its download, and a pick sets your app's model of
that kind, the same choice as your app's page in **Settings → Apps**. Your
requests then run on it without naming `model`. To show the Server's models
in a list of your own, such as two models side by side or Discover results,
use the kit's [`ModelAvatar`](/docs/developers/views/kit#models).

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

A completion, a job, a transcription stream, a Discover search or an install
whose provider does not answer fails in words that name it as the user knows
it, which you can show as they are: `This device’s Hearthscale Server does
not answer. Start it, then try again.`, a paired Server by the device's
name, or another provider by its name. The technical cause goes to the log.

Work a person waits on runs first. A completion or a job is interactive if your
backend starts it inside a tool call of a conversation or a view, or within 30 seconds
of a press of your app's hotkey, or if a view starts it from a click or a key. Any
other is batch, such as one from a timer or another app's call: on a Hearthscale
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
| `reasoning`  | How much reasoning comes before the answer: `none`, `low`, `medium`, `high` or `max`. On a Hearthscale Server, a model that lacks the level runs at the nearest one it has.                                                                                                                                                                                                                                                                                                                            |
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
`chosen` holds that kind, and it is empty for `adapter`. Without `kind`, it
holds every kind there is a model of or an app needs. With `state`, it answers the models in
that state instead: `absent` for the models a Hearthscale Server lists and
does not hold yet, which you can [ask to install](#install), `downloading`
for the ones on their way, and `unavailable` for the ones that cannot run on
their device now. A kind of `chosen` with no model holds `reason`: plain
words for the user, such as why the chosen model cannot run and what to do,
which a view shows as it is. Each card has these fields:

| Field                               | Value                                                                                                                               |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                | `<provider>/<model>`: what `model` names.                                                                                           |
| `kind`, `label`                     | The kind it answers on, and the name the user sees.                                                                                 |
| `provider`, `location`              | Who serves it, and whether that is this device, the network or the cloud.                                                           |
| `contextTokens`, `params`           | The window one request gets, and the parameter count, where its provider states them.                                               |
| `sizeBytes`                         | The size of its files, where its provider states it.                                                                                |
| `tasks`                             | Its Hugging Face task words, such as `text-to-image`, where its provider states them.                                               |
| `speech`                            | For a transcription model, what its Hugging Face card and its file state. See [speech facts](#speech-facts).                        |
| `vision`, `tools`, `reasoning`      | Whether it reads pictures, takes tool definitions, and reasons before it answers.                                                   |
| `reasoningLevels`, `reasoningLevel` | The levels it thinks at, least first, and the level a request that names none gets, where its provider states them.                 |
| `jobs`                              | The job kinds it runs, each `{ input }`, the JSON Schema of the input. See [what a model takes](/docs/developers/apps/jobs#inputs). |
| `options`                           | The [completion options](#options) a chat model takes.                                                                              |
| `state`                             | `ready`, `absent`, `downloading` or `unavailable`.                                                                                  |
| `reason`                            | Why it cannot run, or why its last download failed, where its provider says.                                                        |
| `progress`                          | `{ receivedBytes, totalBytes }` while it downloads, where its Server reports it.                                                    |
| `memory`                            | What loading it or a job of it takes now, where a Hearthscale Server plans it; `ready` is the check the load or job meets.          |
| `fits`                              | For an adapter, the card ids of the models it is compatible with, where its Server states them.                                     |
| `triggers`                          | For an adapter, the words to put in a prompt for the adapter to take effect, where its Server states them.                          |

### Speech facts {#speech-facts}

| Field              | Value                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `languages`        | The languages it supports, as short codes.                                                                                                 |
| `errors`           | The percent of words wrong on a public test set, by language, where the publisher measured them.                                           |
| `seconds`          | How long 30 seconds of speech took on a graphics card, measured by the publisher on the reference device closest to the Server, or `null`. |
| `processorSeconds` | The same on the processor, or `null`.                                                                                                      |
| `translates`       | Whether it translates into English, or `null` where neither the card nor the file states it.                                               |
| `detects`          | Whether it detects the language, or `null`.                                                                                                |

## Offer the recommended models {#recommended}

```javascript
const [first] = await ctx.models.recommended('image');
if (first?.state === 'absent') await ctx.models.install(first.id);
```

`ctx.models.recommended(kind)` returns the models recommended of a kind for the
device of each Server, the first recommendation first and in every state, with the
Server on this device ahead of the others. The list is empty where a Server has
no recommendations. A Server older than this call returns at most one model of the
kind.

A model's `limitingLicense` names a licence that limits commercial use. Show it where
you offer the model.

## Choose a Server {#servers}

```javascript
const servers = await ctx.models.servers();
const server = servers.find((s) => s.here && s.status === 'ready');
```

`ctx.models.servers()` lists the Hearthscale Servers the user's device
uses: its own first, then the Servers on the user's other devices with
the same account, then the Servers the user added. Each is `{ id, name, here, status, message? }`:

| Field     | Value                                                                                          |
| --------- | ---------------------------------------------------------------------------------------------- |
| `id`      | The Server's id. The card ids of its models start with it, such as `hearthd/`.                 |
| `name`    | The name the user sees it under.                                                               |
| `here`    | `true` for this device's own Server.                                                           |
| `status`  | `ready` when the Server answers; `unreachable`, `unauthenticated` or `error` when it does not. |
| `message` | Why the Server does not answer, in plain words for the user.                                   |

Discover and install name the Server they use. Hearthscale picks none for
you.

## Find models on Hugging Face {#discover}

```javascript
const found = await ctx.models.discover(server.id, { task: 'image', search: 'flux' });
const listing = await ctx.models.repository(server.id, found[0].repo);
const file = listing.candidates.find((c) => c.verifiable && !c.reason);
```

Your app can offer any model a Server runs, not only the ones the
catalogue lists. `discover(server, { task, search?, sort?, language? })`
searches Hugging Face through that Server, as the Explore page of the Server
window does. It answers at most 30 repositories of the task, 60 for
`transcription`, each with its publisher, tasks, formats, downloads, likes, and
whether it is gated, and [`speech`](#speech-facts) for a speech model. `search` is
the text to look for; leave it out for the whole list. `sort` is `trending`,
`downloads`, `likes` or `updated`; without it, trending repositories come first.
`language` lists the short codes a model must support, with commas between them,
such as `de,en`. `task` is one of these; any other word is refused:

| `task`          | What it lists                                |
| --------------- | -------------------------------------------- |
| `text`          | Chat models in GGUF.                         |
| `image`         | Image models.                                |
| `video`         | Video models.                                |
| `transcription` | Speech models in GGUF, GGML and ONNX.        |
| `diarization`   | Speaker diarization models in GGUF.          |
| `separation`    | Models that split music into stems, in GGUF. |
| `speech`        | Text-to-speech models.                       |
| `music`         | Music models.                                |
| `embedding`     | Embedding models in GGUF.                    |
| `rerank`        | Reranking models in GGUF.                    |
| `adapter`       | LoRA adapters for image and language models. |
| `all`           | Every format a runtime of the Server reads.  |

An upscale model has no word: upscalers come only from the Server's own
list. Read them with `list({ kind: 'upscale', state: 'absent' })`, and
install one by its card id.

`repository(server, repo)` lists one repository, `<owner>/<name>`, as the
Server reads it: `{ repo, model, files, fileToTake, candidates, capabilities }`.
`model` describes the repository as `discover` does, and `files` counts
every file it publishes. `fileToTake` is the path of the file to offer first, or
`null`. Each candidate is a file the Server can install
that your app can send requests to or name in a job's input. The list leaves
out draft weights and the picture describer the Server keeps for itself:

| Field                                      | Value                                                                                                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `path`                                     | The file to name in [`install`](#install).                                                                                                              |
| `id`                                       | The model id the install makes. The model's card id is `<server>/<id>`.                                                                                 |
| `role`, `engine`, `format`, `quantization` | The kind word the model serves, such as `image`, which `install` takes as `kind`; the runtime that runs it, its format and its quantization.            |
| `sizeBytes`                                | Every byte the install writes: the file, its shards and its projector.                                                                                  |
| `verifiable`                               | Whether every file publishes a checksum. The Server writes only checked bytes, so it refuses a file without one.                                        |
| `reason`                                   | Why the Server cannot install the file, where it cannot.                                                                                                |
| `projectorOptions`                         | The vision projectors to choose from, where there is more than one, each `{ path, id, sizeBytes, verifiable }`. The `id` is the model id with that one. |
| `requires`                                 | The companion files the repository does not hold, such as a VAE or a text encoder, each `{ role, label, options }`. `options` lists files that fill it. |
| `offers`                                   | The companion files the model loads where the install names one, in the same form, such as an encoder's vision projector.                               |
| `components`                               | The companion files the repository holds beside the weights.                                                                                            |
| `fits`                                     | For an adapter, the card ids of the installed models it is compatible with.                                                                             |

An image file's `requires` follows its model family, which the Server reads
from the file's header: `vae` and `llm` for FLUX.2, Qwen-Image, Z-Image, MiniMax-H3-Image and P-H3-Image;
`vae`, `clip_l` and `t5xxl` for FLUX.1, with `clip_g` for Stable Diffusion 3. Lens and MOSS-Image also take a `tokenizer`, a `tokenizer.json` file. A
complete Stable Diffusion 1.x, 2.x or XL checkpoint requires none. A `.ckpt`
file has a `reason`: choose the model's safetensors or GGUF file.

Qwen-Image, Qwen-Image 2.1, Mage-Flow, Boogu-Image, Krea 2, LongCat-Image
and FIBO 2 read reference pictures through their encoder, so `offers`
names `llm_vision`: the encoder's vision projector, an `mmproj` GGUF beside
a GGUF encoder in its repository. Name one in `companions` for a model you
edit pictures with, such as Qwen-Image-Edit.

Both read Hugging Face, so they run only inside a call that a user's click
started, and in a view only on a click. They read it with no token, so
your app finds public repositories only, never the user's private ones. A
repository with `gated: true` installs only once the user accepted its
terms on Hugging Face and stored their token in the Server's window.

## Recommend models {#recommend}

Name a tool on a kind to say which models you recommend:

```json title="app.json"
"models": {
  "transcription": { "required": true, "recommend": "recommend_models" }
}
```

The tool receives `{ languages, models }`: the languages the user chose, or else the
device's first language, and the models of the search, each with `repo` and
[`speech`](#speech-facts). It returns
`{ recommended: [{ repo, word }] }`, with your first choice first. `word` appears
beside the model.

```javascript
tools: {
  recommend_models({ languages, models }) {
    const errors = ({ speech }) => speech?.errors[languages[0]];
    const measured = models.filter((model) => errors(model) !== undefined);
    measured.sort((a, b) => errors(a) - errors(b));
    return { recommended: measured.slice(0, 3).map(({ repo }) => ({ repo, word: 'Accurate' })) };
  },
},
```

The speech model menu lists these models first, and **Get more models** opens Explore
with them on top. A [`{ "best": kind }`](/docs/developers/apps/manifest#onboarding)
card offers the first.

These calls run without a click. Declare the tool with `mutating: false` and
`outbound: false`, and let views call it: `visibility: ["app"]` is usual. A manifest
that names any other tool is refused.

## Ask the user to install a model {#install}

```javascript
const { cards } = await ctx.models.list({ kind: 'image', state: 'absent' });
const card = await ctx.models.install(cards[0].id);
```

`ctx.models.install(target)` asks the user to install a model on a
Hearthscale Server, from the tool a click in your view calls. The target
is the card id of a model a Server lists and does not hold yet, or a file
of a Hugging Face repository:

```javascript
const card = await ctx.models.install({
  server: server.id,
  kind: 'image',
  repo: listing.repo,
  file: file.path,
  companions: file.requires.map((need) => ({
    role: need.role,
    repo: need.options[0].repo,
    file: need.options[0].path,
  })),
});
```

| Field        | Value                                                                                                                                                |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server`     | The `id` of the Server that installs it.                                                                                                             |
| `kind`       | The kind your app runs the model as, such as `image` or `chat`. The Server's window shows it with your app's id. A model of another kind is refused. |
| `repo`       | The repository, `<owner>/<name>`.                                                                                                                    |
| `file`       | A candidate's `path`.                                                                                                                                |
| `projector`  | The `path` of the projector you chose, where the candidate's `projectorOptions` offers more than one.                                                |
| `companions` | One file for each role the candidate `requires`, and for a role it `offers` you want: `{ role, repo, file }`, where `file` is an option's `path`.    |

The Server plans the install first. It reads the files and their
checksums, picks the runtime and checks the disk, and writes nothing.
Hearthscale then shows a card at every permission level that names the
model and what it takes on disk, and the Server where it is on another
device, because only the user decides what goes on their device. It
asks only inside a call that a user's click started; at other times the
call is refused. While one install of a target waits for the user, another
of the same target from your app is refused.

`install` answers the card id of the model, `<server>/<model id>`, when
the user allowed it, and `null` when they declined. On this device's
Server the download starts at once. A Server on another device installs
the model once the person there approves it too: its window shows the
request with your app's id and the kind. Until then the model is not on
its way: a card the Server lists stays `absent`, and a Hugging Face file
has no card yet. A model of another provider, one that is there or on its
way, a file the Server does not run, a model that serves no app's
requests, or a Server that does not answer or refuses the install, rejects
with the reason. A model your app already asked for and the Server already
took answers its card id at once, and the user sees nothing. Once the model
is ready, it becomes your app's model of that kind, as [every model installed
for your app](#effective) does.

## Follow a download {#follow}

```javascript
ctx.models.on('download', ({ card, state, progress, reason }) => {
  if (card !== installing) return;
  if (state === 'downloading') showShare(progress && progress.receivedBytes / progress.totalBytes);
  else if (state === 'ready') useModel(card);
  else showFailure(reason ?? 'The download stopped.');
});
```

`ctx.models.on('download', fn)` hears every download of every Server's
models, as `{ card, state, progress?, reason? }`. While a download runs,
`state` is `downloading` and `progress` is `{ receivedBytes, totalBytes }`.
When it ends, `state` is the state it left the card in: `ready` when the
model can run, `absent` when the download failed or was cancelled, with
the reason in `reason` where it failed, or `unavailable` when the model
needs more to run, with the reason. A view hears the same as
`hearthscale/models/download`. Only a running backend hears it, so read
`list({ state: 'downloading' })` when your backend or view starts: each
card on its way has its `progress`. When the link to a Server drops while
a download runs, the end of that download arrives once the link is back.

### Follow the user's choice {#chosen}

```javascript
ctx.models.on('chosen', ({ kind, chosen }) => {
  if (kind === 'image' && chosen.card !== null) showControlsOf(chosen.card);
});
```

`ctx.models.on('chosen', fn)` hears `{ kind, chosen }` each time your
app's model of a kind changes: the user chooses it in a
[model slot](/docs/developers/views/slots#model), on your app's page in
**Settings → Apps** or in a composer's picker of a kind other than your
agent's, gives the kind back to the default, a model installed for your
app becomes it, or a Server comes up or goes away and the answer changes.
The agent's picker in a composer sets that conversation's model, not your
app's, so it sends nothing. `chosen` is what
[`list`](#list) now answers in `chosen` for the kind: `{ card, source }`, or
`{ card: null, reason }`. Read the card's `jobs` again to update controls
that depend on its input. A view hears the same as
`hearthscale/models/chosen`. Only a running backend whose app names
`models` hears it.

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
them to a folder are in [Model jobs](/docs/developers/apps/jobs). An asset
a job reads can be any size your app holds: Hearthscale streams it to the
Server before the job, also to a Server on another device.

Jobs submitted in another app's conversation belong to that conversation.
The submitting app also holds their assets until `ctx.assets.release`.

Agents can use the core `generate` tool without a `models` block or `uses`
entry. Its definition names the kinds the agent's app can run now, each
with its models and the fields of its input in short, and a call may name
the model. An input the model does not take is refused with the model's
whole input, its limits and defaults included. Its result gives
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
order, with its start and end in seconds from the first sample written to the
stream, and `done` follows the last segment after `end()`. To place segments
on the clock of a capture, see
[Line up two captures](/docs/developers/apps/sensors#timing). A live model, such as
Nemotron 3.5 ASR Streaming, also sends `partial` with the open segment's words while
they are spoken, and `tentative` with the words after them that may still change.
Other models send each segment once it ends. A segment that fails
sends `error` with its `index` and the reason. A stream that fails sends
`error` with the reason, then `done`. `close()` drops the stream at
once. The streams of an app close when the app's backend stops.

With `pauses: false`, the stream keeps one segment until `end()`, however long the
speaker pauses. Use this for a dictated message. A live model still sends `partial`.
Any other model sends the text at the end, or after about 14 minutes of sound.

Open one stream for each source, such as the microphone and the sound of a
call: streams run side by side, each with its own segments.

`words` lists names and terms to expect, such as people, companies and jargon, so
the text uses your spelling. A model that takes hints favours them, and the Server
corrects the text of any other model. `aliases` lists what a model may write for a
term: `{ Parakeet: ['para keet', 'para-keet'] }`. See
[names and terms to expect](/docs/server/api/media#transcription-words).

`translate: true` writes English on a model that translates, and `false` writes the
spoken language. Without `translate`, the setting the user saved on the model applies.
To see whether a model translates, look for `translate` in the input of the card's
`transcription` job.

`filterSilence: true` removes sound with no voice, on any model. Segment times then
count only the sound that remains. The filter needs a transcribe.cpp build on the
Server and starts in the background, so a stream that opens before the filter is ready
keeps all the sound.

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
