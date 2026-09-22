---
title: Run models
description: Give an app models of its own for embeddings, images, speech and more.
---

An agent's `model` block is a preference: Hearthscale matches it against the models the person has. When the app itself needs a specific model, such as an embedding model for search or an image model, declare an **inference slot**. A slot is a dependency: Hearthscale Server installs its model, and the backend runs it with `ctx.inference.run`.

## Declare a slot

```json title="app.json"
"inference": {
  "embed": {
    "task": "embedding",
    "required": true,
    "models": [
      {
        "repo": "nomic-ai/nomic-embed-text-v1.5-GGUF",
        "file": "nomic-embed-text-v1.5.Q4_K_M.gguf"
      }
    ]
  }
}
```

| Field      | Value                                                                                                 |
| ---------- | ----------------------------------------------------------------------------------------------------- |
| `task`     | `chat`, `image`, `music`, `speech`, `transcription`, `embedding` or `rerank`.                         |
| `required` | `true` if the app cannot work without it: enabling the app fails when no model can be installed.      |
| `models`   | The models that can serve the task, first preference first. The Server installs the first it can run. |

Each model is a Hugging Face `repo` and one `file` in it. A vision model can name its `projector`, and `companions` add files the repository does not hold, each with a `role`, `repo` and `file`. `runtime` names a build the file needs, by GitHub `repo` and release `build` tag: a fork of the runtime or a newer upstream release. The Server installs that build with the model and makes it the runtime's active build.

## Install the models

Enabling the app shows every model its slots would install. The person's yes installs them; a model the Server already has is not downloaded again.

A linked app in development is enabled without that step. Open its page under **Settings → Apps** and choose **Install the models**.

:::figure{caption="An app's slot on its settings page: the model and the runtime build the Server installed for it."}
![The Similar notes settings page: Models this app installs, on This device, with Embeddings served by nomic-embed-text-v1.5-GGUF Q4_K_M on llama.cpp, Ready.](/docs/images/dev-model-slot.jpg)
:::

Removing the app removes its slots' records from the Server, and keeps the models in the Server's library.

## Run a slot

`ctx.inference.run(slot, request)` sends the request to the Server route for the slot's task, with the slot's model, and answers that route's JSON:

```javascript
const answer = await ctx.inference.run('embed', { input: 'Hello, Hearthscale' });
const vector = answer.data[0].embedding;
```

| Task                 | Route                      | Request, without `model`                                    | Answer                                      |
| -------------------- | -------------------------- | ----------------------------------------------------------- | ------------------------------------------- |
| `chat`               | `/v1/chat/completions`     | `{ messages, … }`; it never streams.                        | The completion.                             |
| `embedding`          | `/v1/embeddings`           | `{ input }`                                                 | `{ data: [{ embedding }] }`                 |
| `rerank`             | `/v1/rerank`               | `{ query, documents }`                                      | `{ results: [{ index, relevance_score }] }` |
| `image`              | `/v1/images/generations`   | `{ prompt, … }`; the call waits for the picture.            | `{ data: [{ b64Json }] }`                   |
| `speech` and `music` | `/v1/audio/speech`         | `{ input, voice?, … }`                                      | `{ wavBase64 }`                             |
| `transcription`      | `/v1/audio/transcriptions` | `{ wavBase64, … }`, with other fields as strings or numbers | `{ text }`                                  |

The fields each route takes are in the [Server's API reference](/docs/server/api/endpoints). A slot that is not ready refuses with where it stands, for example `inference.slot: "embed" is installing`. Each run is recorded in the platform's authority log, `authority.jsonl`.

## Models for the agent

To let the agent make pictures in a conversation, use `ctx.tools.image()`, which needs `tools.image` in `uses`: it gives the agent the core `create_image` tool on the person's image model. `ctx.models.for(appId)` lists the chat models an app can run on, and the one it runs on by default.
