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

## Send a request

Load a chat model first, or turn on **Just-in-time model loading** under **API behavior**.

```sh tab="curl"
curl http://127.0.0.1:7283/v1/chat/completions \
  -H "Authorization: Bearer $HEARTHSCALE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"model": "hearthscale/qwen3-0.6b", "messages": [{"role": "user", "content": "Hello!"}]}'
```

```python tab="Python"
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:7283/v1", api_key="YOUR_TOKEN")
reply = client.chat.completions.create(
    model="hearthscale/qwen3-0.6b",
    messages=[{"role": "user", "content": "Hello!"}],
)
print(reply.choices[0].message.content)
```

:::callout{type="warn" title="Keep the token private"}
The token also protects the Server's settings. Do not put it in a web page, a shared repository or a screenshot.
:::

## If a request fails

| Answer            | Check                                                            |
| ----------------- | ---------------------------------------------------------------- |
| Cannot connect    | The Server is running.                                           |
| Unauthorized      | The key is the token from **Copy token**, not another app's key. |
| Model unavailable | The id matches `GET /v1/models`, and the download is complete.   |
| Model not loaded  | Load it, or turn on **Just-in-time model loading**.              |
| Context overflow  | Send less text, or give the model a longer context.              |

Next: [endpoints](/docs/server/api/endpoints), [images, audio and music](/docs/server/api/media), or [logs](/docs/server/api/logs).
