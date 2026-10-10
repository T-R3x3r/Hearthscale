---
title: Endpoints
description: The routes of the local API, and the options for chat, embeddings and reranking.
---

| Method and path                        | Purpose                             |
| -------------------------------------- | ----------------------------------- |
| `GET /v1/models`                       | List the downloaded models' ids.    |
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

| Option                 | What it does                                            |
| ---------------------- | ------------------------------------------------------- |
| `response_format`      | A JSON schema the answer must follow, or a JSON object. |
| `grammar`              | A runtime grammar the answer must follow.               |
| `logprobs`             | Token probabilities; `top_logprobs` adds alternatives.  |
| `logit_bias`           | Makes chosen token ids more or less likely.             |
| `chat_template_kwargs` | Chat template values, such as `enable_thinking`.        |
| `reasoning_effort`     | `"none"` turns thinking off for a model that reasons.   |
| `context_tokens`       | The least context the model loads with for the request. |

With `context_tokens`, the Server loads the model with at least that much context, part of it in system memory where graphics memory is short, or refuses the request in words when the computer cannot hold it. A model already loaded with less is loaded again once it is idle.

To get a JSON object, send `"response_format": {"type": "json_object"}`. For a fixed shape, send `{"type": "json_schema", "json_schema": {"name": "answer", "schema": {...}}}`.

## Embeddings {#embeddings}

Send `model` and `input`: a text, a list of texts, or token ids. `encoding_format` can be `float` or `base64`. `dimensions` keeps the first values of each vector, up to the model's own length, and scales the vector back to length one. This suits a model trained for shorter vectors; for another model, the shorter vectors match less well.

## Reranking {#rerank}

Send `model`, `query` and a list of `documents`. `top_n` limits the results, and `return_documents` includes each document's text. Every result has the document's `index` and its `relevance_score`.
