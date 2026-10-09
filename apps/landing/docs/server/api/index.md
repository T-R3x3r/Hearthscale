---
title: Connect an app
description: Use Server's models from another application through its OpenAI-compatible API.
---

Server has a local API in the shape of OpenAI's Chat Completions. Any application that can talk to OpenAI can use your local models. Open **API & access** to copy the address and the token.

:::figure{caption="API & access: the local address and token, the computers connected, and this device's endpoint id."}
![The API & access page with the address http://127.0.0.1:7283/v1, Copy address, Copy token, the connected Hearthscale app and the endpoint id.](/docs/images/server-access.jpg)
:::

## Set up the application

| Setting      | Value                                    |
| ------------ | ---------------------------------------- |
| API base URL | `http://127.0.0.1:7283/v1`               |
| API key      | The token from **Copy token**            |
| Model        | A model id, as `GET /v1/models` lists it |

The address works only on this computer. To use the models from another computer, see [Other computers](/docs/server/sharing).

A model's id is not the name the Server window shows. `GET /v1/models` lists the id of every model the Server knows, including ones you have not downloaded, so pick the id of a model in your **My models**.

## Send a request

Load a chat model first, or keep **Just-in-time model loading** on under **API behavior**, which it is unless you turn it off. In the examples, replace `YOUR_MODEL_ID` with your model's id. The curl example reads the token from the environment variable `HEARTHSCALE_TOKEN`, which you set first.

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

A refused request answers with an `error` object that holds a `code` and a `message`. The message is written for a person: show it as it is.

| Status and `code`       | What it means, and what to do                                                                                                                                                             |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No answer               | The Server is not running. Start it.                                                                                                                                                      |
| 401 `not_approved`      | The key is not the token from **Copy token**. Another app's key does not work here.                                                                                                       |
| 404 `model_unknown`     | No model has this id. Check it against `GET /v1/models`.                                                                                                                                  |
| 409 `model_unavailable` | The model cannot run at the moment, and the message says why: it is not downloaded, it is not loaded and just-in-time loading is off, it needs another runtime build, or memory is short. |
| 400 `context_overflow`  | The request is longer than the model's context. Send less text, or give the model a longer context.                                                                                       |
| 400 `invalid_request`   | The request asks for something this model or route does not do, such as chat from an embedding model.                                                                                     |

Next: [endpoints](/docs/server/api/endpoints), [images, audio and music](/docs/server/api/media), or [logs](/docs/server/api/logs).
