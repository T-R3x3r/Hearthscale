---
title: Use the local API
description: Connect another application to models running in Hearthscale Server.
---

Hearthscale Server exposes local chat, embedding, reranking, image and audio HTTP endpoints. Chat uses the OpenAI Chat Completions shape; image generation uses Server's asynchronous job flow. Open **API & access** in its dashboard to copy the endpoint and bearer token.

## Configure an application

| Application setting     | Value                                                 |
| ----------------------- | ----------------------------------------------------- |
| API base URL            | `http://127.0.0.1:7283/v1`                            |
| API key or bearer token | The value copied from Server's **Copy token** control |
| Model                   | An exact model ID returned by **GET /v1/models**      |

The token belongs to this Server installation. A Hearthscale platform token or an external provider key will not work in its place.

The address is loopback-only. An application on another computer cannot reach it by using its own **127.0.0.1**. Use [Server sharing](/docs/server/sharing) for another Hearthscale computer.

## Send your first request

Download a chat model first. Choose **Load** in **My models**, or enable **Load models on demand** in **Runtime**.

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

| Method and path                      | Purpose                                        |
| ------------------------------------ | ---------------------------------------------- |
| GET /v1/models                       | List the Server's model IDs.                   |
| POST /v1/chat/completions            | Generate a chat response, optionally streamed. |
| POST /v1/embeddings                  | Create vectors with an embedding model.        |
| POST /v1/rerank                      | Score documents against a query.               |
| POST /v1/images/generations          | Queue an image-generation job.                 |
| GET /control/renders/{jobId}         | Read an image job's state and completed image. |
| POST /control/renders/{jobId}/cancel | Cancel an image job.                           |
| POST /v1/audio/transcriptions        | Transcribe a mono PCM WAV upload.              |
| POST /v1/audio/speech                | Generate speech or music as WAV audio.         |

Server does not implement every endpoint or parameter in another provider's API. Applications requiring **/v1/responses** need a Chat Completions mode. Image clients must support the job flow below.

For streaming chat, set **stream** to **true** and read server-sent events instead of one JSON document. Tool-call output requires model support; your application executes the tools. Saved model defaults fill values the request does not supply.

## Control chat output

Save sampling, prompt and output constraints in the model's [settings](/docs/server/models/loading), or supply them in a chat request. **response_format** can request a JSON object or JSON schema; **grammar** constrains text with a runtime grammar. Supplying a request-level output constraint replaces the saved constraint for that request.

**logit_bias** maps token IDs to bias values. **logprobs** requests token probabilities, with **top_logprobs** selecting alternative tokens. **chat_template_kwargs** supplies template variables, including **enable_thinking** where the model supports it. These controls depend on the selected runtime and model; they do not add capabilities to incompatible weights.

## Embeddings and reranking

Send **model** and **input** to **POST /v1/embeddings**. Input accepts text, an array of texts, token IDs or arrays of token IDs. Optional **encoding_format** is **float** or **base64**; **dimensions** depends on the model's support. The model must be identified as an embedding model.

Send **model**, **query** and an array of text **documents** to **POST /v1/rerank**. Optional **top_n** limits the results; **return_documents** includes each result's document text. The model must be a reranking model. Each result includes its original document **index** and **relevance_score**.

These models share language-runtime loading and idle-unloading controls, but cannot be used for chat generation.

## Generate an image

Send a JSON body containing **model** and **prompt** to **POST /v1/images/generations**. Optional fields include **size** as `WIDTHxHEIGHT`, **negative_prompt**, **steps**, **seed**, **cfg_scale**, **sampler** and **scheduler**.

The response contains **jobId**, not a completed image. Poll **GET /control/renders/{jobId}** with the same bearer token until its **state** is **done**, **failed** or **cancelled**. A completed job includes the PNG as base64 in **data[0].b64Json**. Send **POST /control/renders/{jobId}/cancel** to cancel it. Control paths are relative to `http://127.0.0.1:7283`, outside the **/v1** prefix.

## Transcribe audio

Send a multipart form to **POST /v1/audio/transcriptions** with **model** and **file**. The file must be mono, 16-bit PCM WAV and at most 25 MiB. You may set **language**; **response_format**, when supplied, must be **json**. The response has a **text** field.

The selected model must use Server's Whisper GGML or Whisper ONNX adapter. Other audio formats and arbitrary speech-recognition architectures are not accepted.

## Generate speech

Send JSON to **POST /v1/audio/speech** with **model** and **input**. The model must be a downloaded, supported Kokoro or VITS voice. Optional **voice** is a numeric speaker ID encoded as a string, such as `"0"`; valid IDs depend on the model. **speed** accepts values from **0.25** to **4**. **response_format**, when supplied, must be **wav**.

The response is WAV audio with content type **audio/wav**. Audio work runs on the CPU in separate processes, with up to two concurrent requests. Disconnecting a request cancels its work. These routes do not provide a streaming voice session or OS-wide dictation.

## Generate music

Download a Diffusers music model in Explore and install the **Music
generation** runtime in Runtime. The runtime is an isolated Python
environment with PyTorch and Diffusers; CUDA requires an NVIDIA GPU with
bfloat16 support. The runtime loads the pipeline the repository's own index
names, so Explore offers a music repository only when the installed runtime
lists that pipeline. The **Low GPU memory** setting keeps the heaviest
component in RAM and streams it to the GPU; the model download is larger
than the GPU memory it then needs.

Send JSON to **POST /v1/audio/speech** with the exact installed model ID,
**instructions** describing the music, and **input** containing the lyrics.
Lyrics reach the pipeline as written; the model's card says how to ask for
an instrumental piece, and a pipeline that requires lyrics refuses an empty
**input** before any weights load. Put each lyrics section tag on its own
line.

```json
{
  "model": "YOUR_INSTALLED_MUSIC_MODEL_ID",
  "instructions": "A gentle instrumental piano melody with warm strings, no vocals",
  "input": "[instrumental]",
  "duration": 10,
  "steps": 30,
  "guidance_scale": 1.7,
  "seed": 42,
  "response_format": "wav"
}
```

The response is stereo WAV audio. **duration** accepts 1–300 seconds and is an
upper bound; the model can finish earlier. Saved Music settings fill omitted
values. Keep the request open until generation completes; disconnecting cancels
its worker. Loaded shows queued and active media jobs with progress and cancel.
Image and music jobs share the GPU queue, while the Runtime parallel/exclusive
setting determines whether language models can remain active alongside them.
Speech CPU workers remain independent.

Server runs the pipeline through its own reviewed worker and the local
component files; repository Python is never executed. A Hub task icon does
not mean that every architecture with that task can run here.

## Keep the token private

Use the token only in a trusted local application. Do not put it in a web page, commit it to a repository or include it in a screenshot. The install's token also protects local administration routes.

## Common errors

| Symptom                       | Check                                                                  |
| ----------------------------- | ---------------------------------------------------------------------- |
| Cannot connect                | Server is running and port 7283 is available.                          |
| Authentication refused        | The Authorization header contains the Server's bearer token.           |
| Model unavailable             | The exact model ID is correct, its download completed and it can load. |
| On-demand loading is disabled | Load the model manually or enable loading on demand.                   |
| Context overflow              | Shorten input or choose a supported context length that fits memory.   |
| Endpoint not found            | The application is using one of the supported paths above.             |

The desktop app also has a separate platform API with a different port and token. This guide uses the Server endpoint only.

## Diagnostics

Open **API & access → Logs** to see recent request events from this Server
session. Filter by model, event text or request ID; turn off **Follow latest
events** to inspect earlier lines. **Clear view** clears the live buffer, while
**Open logs folder** opens the rotating files on this computer.

**Redact request content in logs** defaults to on. Turn it off only when you
want prompts and request payloads recorded. **Verbose logs** adds debug events;
raw engine output requires redaction to be off because engines can echo content.
Authentication headers are never recorded. Changing either option applies to
future events; it does not erase earlier log files.

The same page includes connected surfaces, the iroh endpoint identity and grant
revocation. Loopback uses a bearer token; remote devices use approved encrypted
iroh connections. Administrative routes remain local to the host.
