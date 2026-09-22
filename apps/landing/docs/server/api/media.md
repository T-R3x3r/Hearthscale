---
title: Images, audio and music
description: Generate images, transcribe audio, and make speech or music through the local API.
---

## Images {#images}

Send `model` and `prompt` to `POST /v1/images/generations`. You can add `size` (such as `1024x1024`), `negative_prompt`, `steps`, `seed`, `cfg_scale`, `sampler` and `scheduler`.

The answer is a `jobId`, not the image. Ask `GET /control/renders/{jobId}` until its `state` is `done`, `failed` or `cancelled`. A done job holds the PNG in `data[0].b64Json`. The control routes are at `http://127.0.0.1:7283`, without `/v1`, and take the same token.

## Transcription {#transcription}

Send a form with `model` and `file` to `POST /v1/audio/transcriptions`. The file must be mono, 16-bit PCM WAV, up to 25 MiB. You can add `language`. The answer has the transcript in `text`.

## Speech {#speech}

Send `model` and `input` to `POST /v1/audio/speech`. You can add `voice`, a speaker number as text such as `"0"`, and `speed`, from 0.25 to 4. The answer is WAV audio.

Speech and transcription run on the CPU, two requests at a time. Closing a request cancels its work.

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

`duration` is 1 to 300 seconds, an upper limit. Keep the request open until it completes. The answer is stereo WAV audio. Put each lyrics section tag, such as `[verse]`, on its own line.

:::callout{type="info" title="What music generation needs"}
An NVIDIA graphics card with bfloat16 support. Server runs the model through its own worker: no code from the model's repository runs on your computer.
:::
