---
title: Endpoints
description: The routes of the local API, and the options for chat, embeddings and reranking.
---

| Method and path                        | Purpose                             |
| -------------------------------------- | ----------------------------------- |
| `GET /v1/models`                       | List the model ids.                 |
| `POST /v1/chat/completions`            | Chat, streamed or in one answer.    |
| `POST /v1/embeddings`                  | Vectors from an embedding model.    |
| `POST /v1/rerank`                      | Score documents against a query.    |
| `POST /v1/images/generations`          | Start an image job.                 |
| `POST /control/renders`                | Start a media job of any kind.      |
| `GET /control/renders`                 | The media jobs that have not ended. |
| `GET /control/renders/{jobId}`         | A media job's state.                |
| `GET /control/renders/{jobId}/output`  | A done media job's output.          |
| `POST /control/renders/{jobId}/cancel` | Cancel a media job.                 |
| `POST /v1/audio/transcriptions`        | Transcribe a WAV file.              |
| `POST /v1/audio/speech`                | Speech or music as WAV audio.       |

Server does not offer every route of other providers. An application that needs `/v1/responses` must use its Chat Completions mode.

## Chat {#chat}

Set `stream` to `true` to receive the answer as server-sent events. Tool calls need a model that supports tools; your application runs the tools. The model's saved settings fill every value the request leaves out.

| Option                 | What it does                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------ |
| `response_format`      | A JSON schema the answer must follow, or a JSON object. For a JSON object, also send a `schema`. |
| `grammar`              | A runtime grammar the answer must follow.                                                        |
| `logprobs`             | Token probabilities; `top_logprobs` adds alternatives.                                           |
| `logit_bias`           | Makes chosen token ids more or less likely.                                                      |
| `chat_template_kwargs` | Chat template values, such as `enable_thinking`.                                                 |
| `reasoning_effort`     | `"none"` turns thinking off for a model that reasons.                                            |

To get a JSON object, send `"response_format": {"type": "json_object", "schema": {"type": "object"}}`. A `json_object` with no `schema` does not hold the answer to JSON. For a fixed shape, send `{"type": "json_schema", "json_schema": {"name": "answer", "schema": {...}}}`.

## Embeddings {#embeddings}

Send `model` and `input`: a text, a list of texts, or token ids. `encoding_format` can be `float` or `base64`. The runtime may ignore `dimensions` and answer with the model's full vectors, so check the length you get.

## Reranking {#rerank}

Send `model`, `query` and a list of `documents`. `top_n` limits the results, and `return_documents` includes each document's text. Every result has the document's `index` and its `relevance_score`.
