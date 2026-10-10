---
title: Images, audio and music
description: Generate images, transcribe audio, and make speech or music through the local API.
---

## Images {#images}

Send `model` and `prompt` to `POST /v1/images/generations`. With no `model`, the Server uses one of your downloaded image models, so name the model when you have more than one. You can add `size` (such as `1024x1024`), `negative_prompt`, `steps`, `seed`, `cfg_scale`, `sampler` and `scheduler`.

The answer is a `jobId`, not the image. Ask `GET /control/renders/{jobId}` until its `state` is `done`, `failed` or `cancelled`, then read the PNG from `GET /control/renders/{jobId}/output`. The control routes are at `http://127.0.0.1:7283`, without `/v1`, and take the same token.

## Transcription {#transcription}

Send a form with `model` and `file` to `POST /v1/audio/transcriptions`. The file must be mono, 16-bit PCM WAV, up to 25 MiB. You can add `language`. The answer has the transcript in `text`.

## Speech {#speech}

Send `model` and `input` to `POST /v1/audio/speech`. You can add `voice`, a speaker number as text such as `"0"`, and `speed`, from 0.25 to 4. The answer is WAV audio.

Speech and transcription run on the processor, one job at a time in the Server's media queue. Closing a request cancels its work.

## Music {#music}

Download a music model in Explore and install the music runtime in **Runtime**. Then send the style in `instructions` and the lyrics in `input` to `POST /v1/audio/speech`:

```json
{
  "model": "YOUR_MUSIC_MODEL_ID",
  "instructions": "A gentle piano melody with warm strings, no vocals",
  "input": "[instrumental]",
  "duration": 10
}
```

`duration` is 1 to 300 seconds, an upper limit. Keep the request open until it completes. The answer is stereo WAV audio. Put each lyrics section tag, such as `[verse]`, on its own line, with its lyrics on the lines after it.

:::callout{type="info" title="What music generation needs"}
An NVIDIA graphics card with bfloat16 support. Server runs the model through its own worker: no code from the model's repository runs on your computer.
:::

## Jobs with progress {#jobs}

Every kind also runs as a job that tells you how far it has come. A transcription with a sherpa-onnx model reports nothing before it ends, so its progress stays at 0 until it is done. Send `kind`, `model` and `input` to `POST /control/renders`:

| `kind`          | `input`                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------- |
| `image`         | `prompt`, and `size` such as `1024x1024`.                                                                     |
| `music`         | `prompt`, the style, `seconds`, an upper limit from 1 to 300, and `lyrics`, each section tag on its own line. |
| `speech`        | `text`, and `voice`, a speaker number as text.                                                                |
| `transcription` | `audio`, a mono, 16-bit PCM WAV file in base64, and `language`.                                               |

The answer is a `jobId`. `GET /control/renders/{jobId}` answers its `state`: `queued`, `waiting` with the `reason` it waits, `running` with `progress` from 0 to 1, `done`, `failed` with `error`, or `cancelled`. Read a done job's output once from `GET /control/renders/{jobId}/output`: a PNG, a WAV, or the transcript as text. `POST /control/renders/{jobId}/cancel` cancels the job.

## Memory for a job {#memory}

The Server plans each job's memory before it starts, from the model, the size of the request and the jobs that model ran before. A picture that does not get the graphics memory it needs is drawn in tiles. A job that does not fit ends as `failed` before it starts, and its `error` says what it needs and what to do, in the same words as a [refused load](/docs/server/models/memory#plan). A job that needs more memory than the computer can give it while it runs is stopped, and ends as `failed` with words that say so. On `/v1/audio/transcriptions` and `/v1/audio/speech`, both answer 409 `model_unavailable`. `GET /control/renders` lists each job that has not ended with the plan in `memory`.
