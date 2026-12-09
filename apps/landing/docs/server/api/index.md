---
title: Use the OpenAI-compatible API with local models
description: Use your local models in other applications through the Server's API, with OpenAI's Chat Completions and Responses APIs and Anthropic's Messages API.
---

Server provides an OpenAI-compatible API, with Chat Completions and Responses, and Anthropic's Messages API. You can use your local models in applications that support one of these APIs and let you set a custom base URL. Open **API & access** to copy the address and the token.

:::figure{caption="API & access: the local address and token, the devices connected, and this device's endpoint id."}
![The API & access page with the address http://127.0.0.1:7283/v1, Copy address, Copy token, the connected Hearthscale app and the endpoint id.](/docs/images/server-access.jpg)
:::

## Set up the application

| Setting      | Value                                    |
| ------------ | ---------------------------------------- |
| API base URL | `http://127.0.0.1:7283/v1`               |
| API key      | The token from **Copy token**            |
| Model        | A model id, as `GET /v1/models` lists it |

In an application made for Anthropic's Messages API, set the base URL to `http://127.0.0.1:7283` and send the token as a bearer token. See [Messages and Responses](/docs/server/api/endpoints#messages-responses).

The address works only on this device. To use the models from another device, see [Other devices](/docs/server/sharing).

A model's id is not the name the Server window shows. `GET /v1/models` lists the ids of downloaded models, excluding draft weights and incomplete downloads.

[OpenCode with a local model](/blog/opencode-local-model#hearthscale) and [How to install Open WebUI on Windows without Docker](/blog/open-webui-windows#connect) show the setup of two such applications.

## Send a request

Load a chat model first, or keep **Just-in-time model loading** on under **API behavior**. It is on by default. In the examples, replace `YOUR_MODEL_ID` with your model's id. The curl example reads the token from the environment variable `HEARTHSCALE_TOKEN`, so set it first.

```sh tab="curl"
curl http://127.0.0.1:7283/v1/chat/completions \
  -H "Authorization: Bearer $HEARTHSCALE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"model": "YOUR_MODEL_ID", "messages": [{"role": "user", "content": "Hello!"}]}'
```

```python tab="Python"
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:7283/v1", api_key="YOUR_TOKEN")
reply = client.chat.completions.create(
    model="YOUR_MODEL_ID",
    messages=[{"role": "user", "content": "Hello!"}],
)
print(reply.choices[0].message.content)
```

:::callout{type="warn" title="Keep the token private"}
The token also protects the Server's settings. Do not put it in a web page, a shared repository or a screenshot.
:::

## If a request fails

A refused request returns an `error` object with a `code` and a `message`. Show the message unchanged so the user can read the reason. On `/v1/messages` and `/v1/responses`, the error takes the form of those APIs: see [Messages and Responses](/docs/server/api/endpoints#messages-responses).

| Status and `code`       | What it means, and what to do                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No answer               | The Server is not running. Start it.                                                                                                                                                                                                                                                                                                                                               |
| 401 `not_approved`      | The key is not the token from **Copy token**. Another app's key does not work here.                                                                                                                                                                                                                                                                                                |
| 404 `model_unknown`     | No model has this id. Check it against `GET /v1/models`.                                                                                                                                                                                                                                                                                                                           |
| 409 `model_unavailable` | The model cannot run now. The message says why: it is not downloaded, it is not loaded and just-in-time loading is off, it needs another runtime build, or memory is short.                                                                                                                                                                                                        |
| 400 `context_overflow`  | The request is longer than the model's context. Where the runtime counts them, `requestTokens` states the tokens the request takes and `contextTokens` the context the model loaded with, the longest the model reads where the request is longer than that, or the longest memory holds where memory cannot hold the request. Send less text, or give the model a longer context. |
| 400 `invalid_request`   | The request asks for something this model or route does not do, such as chat from an embedding model.                                                                                                                                                                                                                                                                              |
| 413 `invalid_request`   | The JSON body is larger than the route reads: 50 MiB for `/v1/chat/completions`, `/v1/messages`, `/v1/messages/count_tokens` and `/v1/responses`, their base64 pictures included, and 2 MiB for every other route. Send the files of a [media job](/docs/server/api/media#uploads) as uploads first, and smaller pictures in a chat.                                               |

Next: [endpoints](/docs/server/api/endpoints), [images, audio and music](/docs/server/api/media), or [logs](/docs/server/api/logs).
