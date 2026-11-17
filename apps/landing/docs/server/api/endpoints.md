---
title: Endpoints
description: The routes of the local API, and the options for chat, Anthropic's Messages API, OpenAI's Responses API, embeddings and reranking.
---

| Method and path                                | Purpose                                                                 |
| ---------------------------------------------- | ----------------------------------------------------------------------- |
| `GET /v1/models`                               | List downloaded model ids, excluding draft weights and LoRA adapters.   |
| `GET /v1/publishers/{owner}/picture`           | The picture of a Hugging Face publisher, kept for 7 days; 404 for none. |
| `POST /v1/chat/completions`                    | Chat, streamed or in one answer.                                        |
| `POST /v1/messages`                            | Chat in the shape of Anthropic's Messages API.                          |
| `POST /v1/messages/count_tokens`               | Count the input tokens of a Messages request.                           |
| `POST /v1/responses`                           | Chat in the shape of OpenAI's Responses API.                            |
| `POST /v1/embeddings`                          | Vectors from an embedding model.                                        |
| `POST /v1/rerank`                              | Score documents against a query.                                        |
| `POST /v1/tokenize`                            | Count the tokens a text takes on a language model.                      |
| `POST /v1/images/generations`                  | Start an image job.                                                     |
| `POST /v1/videos/generations`                  | Start a video job.                                                      |
| `POST /control/uploads`                        | Send a file a media job reads.                                          |
| `DELETE /control/uploads/{id}`                 | Delete a file no media job has taken.                                   |
| `POST /control/renders`                        | Start a media job of any kind.                                          |
| `GET /control/renders`                         | Your media jobs that have not ended.                                    |
| `GET /control/renders/{jobId}`                 | A media job's state.                                                    |
| `GET /control/renders/{jobId}/outputs/{index}` | One output of a completed media job.                                    |
| `GET /control/renders/{jobId}/preview`         | A running media job's latest preview picture.                           |
| `POST /control/renders/{jobId}/cancel`         | Cancel a media job.                                                     |
| `POST /v1/audio/transcriptions`                | Transcribe a WAV file.                                                  |
| `POST /v1/audio/transcriptions/streams`        | Open a stream that transcribes sound as it comes.                       |
| `POST /v1/audio/speech`                        | Speech or music as WAV audio.                                           |

Server does not support every route offered by other providers.

## Chat {#chat}

Set `stream` to `true` to receive the answer as server-sent events. Tool calls need a model that supports tools. Your application runs the tools. The model's saved settings apply when the request omits a supported generation or prompt option.

A run of system or developer messages after the first message reaches the model, in its order, at the start of the user turn it belongs to: the user message right after it, else the user message right before it, else a user message of its own. Many chat templates take a system message only first, and a system prompt that stays the same from turn to turn spares the runtime from reading the whole conversation again.

Pictures for a model that reads them go in the request in base64, as `image_url` parts in chat. A request to `/v1/chat/completions`, `/v1/messages`, `/v1/messages/count_tokens` or `/v1/responses`, its pictures included, holds at most 50 MiB. Every other route reads a JSON body of at most 2 MiB.

| Option                 | What it does                                                                                                                                             |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `response_format`      | A JSON schema the answer must follow, or a JSON object.                                                                                                  |
| `grammar`              | A runtime grammar the answer must follow.                                                                                                                |
| `logprobs`             | Token probabilities; `top_logprobs` adds alternatives.                                                                                                   |
| `logit_bias`           | Makes chosen token ids more or less likely.                                                                                                              |
| `chat_template_kwargs` | Chat template values, such as `enable_thinking`.                                                                                                         |
| `reasoning_effort`     | How much a model that reasons thinks: `"none"`, `"low"`, `"medium"`, `"high"` or `"max"`, or OpenAI's `"minimal"` and `"xhigh"`. See below.              |
| `context_tokens`       | The minimum context length, in tokens, to load for the request.                                                                                          |
| `priority`             | `"batch"` for a request no person waits on. See below.                                                                                                   |
| `lora`                 | The weight of each of the model's LoRA adapters, in load order, as `[{ "id": 0, "scale": 0.5 }]`. Leave it out to use the weights the model loaded with. |

With `reasoning_effort`, the Server reads the model's chat template. `"none"` turns thinking off where the template has a switch for it. OpenAI's `"minimal"` is `"low"`, and `"xhigh"` is `"max"`. A template trained at levels of effort gets the level by its name, with `"low"` as `minimal` where the template has no `low`, and `"max"` as `xhigh` where it has no `max`. Any other model thinks without a budget at `"max"`, and, where its runtime takes a budget of thinking tokens, within a budget of 256, 1,024 or 4,096 thinking tokens at `"low"`, `"medium"` and `"high"`. A model that lacks the level thinks at the nearest one it has, the higher of two as near. A `null` value or `"auto"` is the same as leaving the option out.

A `"batch"` request waits until no request without it runs on the model, and batch requests run one at a time on each model. A request without it starts at once, also while a batch request runs. Use it for work your application does on its own, so a person's request never waits for it.

With `context_tokens`, the Server loads the model with at least that much context, with part of it in system memory if graphics memory is short. If the device cannot hold that context, the Server refuses the request with a message that says why. A model already loaded with less context is loaded again once it is idle.

A prompt longer than the context the model is loaded with has the Server load the model again with room for the prompt and its answer, up to the longest context the model reads, and the request runs once more. Where memory holds less room for the answer now, the Server loads a context that holds the prompt, and the answer can end at the context with the finish reason `length`. A prompt longer than the longest context the model reads ends with `context_overflow` at once. Where memory cannot hold the prompt, the request ends with `context_overflow`, and `contextTokens` states the longest context memory holds. Where the requests that run at once on a model fill the context they share, a request ends with `context_overflow`, in words that name the model and its context.

To get a JSON object, send `"response_format": {"type": "json_object"}`. For a fixed shape, send `{"type": "json_schema", "json_schema": {"name": "answer", "schema": {...}}}`.

## Messages and Responses {#messages-responses}

Applications made for Anthropic's Messages API or OpenAI's Responses API use your models through `/v1/messages` and `/v1/responses`. Each route answers in the shape of its API, and with `stream` set to `true`, as that API's own server-sent events. Send the token as a bearer token, as on every route. In Anthropic's SDKs, pass it as `auth_token`, not `api_key`, with `http://127.0.0.1:7283` as the base URL.

`/v1/messages/count_tokens` takes a Messages request and answers the tokens its input takes, as `input_tokens`. Like a chat request, it loads the model.

The model's saved settings apply as they do in chat. So do `context_tokens` and `priority` at the top level of the request, the reload for a prompt longer than the context, and the place of a system message after the first turn. A Messages request's `system` and a Responses request's `instructions` come first. Every system message among a Messages request's turns comes after them, and so does a system or developer item that opens a Responses request's `input` when the request has `instructions`.

| Option                 | What it does                                                                                                                                                                                                                                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reasoning.effort`     | In a Responses request, how much a model that reasons thinks, with the values of `reasoning_effort`.                                                                                                                                                                                                            |
| `output_config.effort` | In a Messages request, how much a model that reasons thinks, with the values of `reasoning_effort`, unless `thinking` turns thinking off.                                                                                                                                                                       |
| `thinking`             | In a Messages request, `{"type": "disabled"}` turns thinking off. Without `output_config.effort`, `{"type": "enabled", "budget_tokens": 4096}` thinks at `"max"` within that budget, and `{"type": "adaptive"}` at the level the model's settings name. As in Anthropic's API, `enabled` needs `budget_tokens`. |
| `extra_params`         | Runtime options the shape does not name, by their names in chat, such as `{"min_p": 0.05}` or `{"lora": [{"id": 0, "scale": 0.5}]}`.                                                                                                                                                                            |

A Responses request carries the whole conversation in `input`. Server keeps no responses, so a request with `previous_response_id` gets 400. Of the Responses tools, only functions reach the model.

Errors take the form of each API. On `/v1/messages` and `/v1/messages/count_tokens`, an error is Anthropic's, `{"type": "error", "error": {"type": "...", "code": "...", "message": "..."}}`, with the Server's `code` beside Anthropic's `type`. On `/v1/responses`, it is OpenAI's, `{"error": {"type": "...", "code": "...", "message": "...", "param": null}}`. A request that the runtime refuses keeps the runtime's status, such as 400.

A prompt longer than the context the model can read ends as each API states it, so a tool that shortens its conversation on one does so here. On Messages, the status is 400 and the message is `prompt is too long: <tokens> tokens > <context> maximum`. On Responses, the code is `context_length_exceeded`: in a `response.failed` event when the request streams, and with 400 when it does not. A stream that ends early ends with the error event of its API: `event: error` on Messages, and `event: response.failed` on Responses.

## Embeddings {#embeddings}

Send `model` and `input`: a string, a list of strings, or token ids. The Server embeds a long list 64 texts at a time. `encoding_format` can be `float` or `base64`. `dimensions` keeps only the first values of each vector, up to the model's full length, and scales the vector back to length one. Use this with a model trained to produce shorter vectors. Shortening other models' vectors can reduce matching quality.

Send each text in the form its model was trained on. For a model from the recommended list, the catalogue of `GET /control/models` states the form in the model's `embedding`: the `query` template for a search, and the `document` template for a passage, with `untitled` for a passage of a document with no title. Put the text where the template says `{text}`, and the document's title where it says `{title}`.

## Reranking {#rerank}

Send `model`, `query` and a list of at most 64 `documents`. `top_n` limits the results, and `return_documents` includes each document's text. Every result has the document's `index` and its `relevance_score`.

## Index work {#index-work}

Embeddings and reranking take the priority in a header, not in the body. Send `X-Hearthscale-Priority: batch` with a request no person waits on. It waits until no request without it runs on the Server, on any model, and batch requests run one at a time on each model. Use it to index files, so indexing never slows a person's chat.

An embedding or reranking model loads beside the models already loaded and never waits for one. Where the graphics card is full, part or all of it runs on the processor, and its process runs at a lower priority than the other models. The Server unloads another model for it only where **Models loaded at once** or system memory leaves no other room, and only an idle model that is not kept loaded and has answered no request for 2 minutes.

## Token counts {#tokenize}

Send `model` and `text`. The answer's `tokens` is the number of tokens the text takes on that model, counted by its runtime's own tokenizer, so you can size what you send to the model's context window. The model must be loaded: the Server does not load a model to count on it, and answers 409 `model_unavailable` for a model that is not loaded. A model that is not a chat, utility or vision model is refused with 400 `invalid_request`.
