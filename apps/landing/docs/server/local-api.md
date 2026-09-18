---
title: Use the local API
description: Connect another application to models running in Hearthscale Server.
---

Hearthscale Server exposes an OpenAI-compatible HTTP API on this computer. Open **Local API** in its dashboard to copy the endpoint and bearer token.

## Configure an application

| Application setting     | Value                                               |
| ----------------------- | --------------------------------------------------- |
| API base URL            | `http://127.0.0.1:7283/v1`                          |
| API key or bearer token | The value copied from Server's **Bearer token** row |
| Model                   | An exact model ID returned by **GET /v1/models**    |

The token belongs to this Server installation. A Hearthscale platform token or an external provider key will not work in its place.

The address is loopback-only. An application on another computer cannot reach it by using its own **127.0.0.1**. Use [Server sharing](/docs/server/sharing) for another Hearthscale computer.

:::figure{caption="Copy the endpoint and token from Local API. Loading policy is configured on the same page."}
![Local API settings showing the loopback endpoint, a bearer-token Copy button and model lifetime settings without exposing the token.](/docs/images/server-local-api.jpg)
:::

## Send your first request

Download a chat model first. Start it from **My models**, or enable **Load a model when a request names it** in Local API.

Save this example as **chat.py** and run it with Python 3. It prompts for your token without displaying it, lists model IDs, then sends a short request to the model you select. It uses Python's standard library.

```python title="chat.py"
import getpass
import json
import urllib.error
import urllib.request

base_url = "http://127.0.0.1:7283/v1"
token = getpass.getpass("Server bearer token: ")

def request(route, body=None):
    data = None if body is None else json.dumps(body).encode("utf-8")
    headers = {"Authorization": f"Bearer {token}"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(base_url + route, data=data, headers=headers)
    with urllib.request.urlopen(req, timeout=180) as response:
        return json.load(response)

try:
    models = request("/models")
    for model in models["data"]:
        print(model["id"])

    model_id = input("Chat model ID: ").strip()
    response = request("/chat/completions", {
        "model": model_id,
        "messages": [{"role": "user", "content": "Explain what a local AI model is in one sentence."}],
        "max_tokens": 512,
        "stream": False,
    })
    print(response["choices"][0]["message"]["content"])
except urllib.error.HTTPError as error:
    print(f"HTTP {error.code}: {error.read().decode('utf-8')}")
except urllib.error.URLError as error:
    print(f"Could not reach Server: {error.reason}")
```

The model list can include entries that are not downloaded or not suitable for chat. Select the ID of the chat model you prepared in My models.

## Supported endpoints

| Method and path             | Purpose                                          |
| --------------------------- | ------------------------------------------------ |
| GET /v1/models              | List the Server's model IDs.                     |
| POST /v1/chat/completions   | Generate a chat response, optionally streamed.   |
| POST /v1/images/generations | Generate an image with a compatible image model. |

Compatibility applies to these endpoints and the selected engine's supported parameters. Server does not implement every endpoint in another provider's API. Applications requiring a different API, such as **/v1/responses**, need a Chat Completions mode to use this Server.

For streaming chat, set **stream** to **true** and read the response as server-sent events instead of one JSON document. Tool-call output requires support in the model; your application is responsible for executing tools.

## Keep the token private

Use the token only in a trusted local application. Do not put it in a web page, commit it to a repository or include it in a screenshot. The install's token also protects local administration routes.

## Common errors

| Symptom                       | Check                                                                  |
| ----------------------------- | ---------------------------------------------------------------------- |
| Cannot connect                | Server is running and port 7283 is available.                          |
| Authentication refused        | The Authorization header contains the Server's bearer token.           |
| Model unavailable             | The exact model ID is correct, its download completed and it can load. |
| On-demand loading is disabled | Start the model manually or enable the loading option.                 |
| Context overflow              | Shorten input or choose a supported context length that fits memory.   |
| Endpoint not found            | The application is using one of the supported paths above.             |

The desktop app also has a separate platform API with a different port and token. This guide uses the Server endpoint only.
