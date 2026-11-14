---
title: Images, video, audio and music
description: Generate and upscale images, make video, transcribe audio, find its speakers, separate its stems, and make speech or music through the local API.
---

## Images {#images}

Send `model` and `prompt` to `POST /v1/images/generations`. With no `model`, the Server uses one of your downloaded image models, so name the model when you have more than one. You can add `size` (such as `1024x1024`, each side a multiple of 64), `negative_prompt`, `steps`, `seed` (`-1` draws one), `cfg_scale`, `sampler` and `scheduler`.

The response is a `jobId`, not the image. Poll `GET /control/renders/{jobId}` until its `state` is `completed`, `failed` or `cancelled`, then read the picture once, as a [job's output](#jobs). The control routes are at `http://127.0.0.1:7283`, without `/v1`, and take the same token.

## Video {#video}

Send `model` and `prompt` to `POST /v1/videos/generations`. With no `model`, the Server uses one of your downloaded video models, so name the model when you have more than one. You can add `size` (such as `832x480`), `frames`, `frame_rate`, `negative_prompt`, `steps`, `seed` (`-1` draws one), `cfg_scale`, `sampler` and `scheduler`.

The response is a `jobId`, not the clip. Follow it as a [job](#jobs), and read the clip once from its output. To start from a picture, send a `video` job to `POST /control/renders`.

## Transcription {#transcription}

Send a multipart form with `model` and `file` to `POST /v1/audio/transcriptions`. The file must be mono, 16-bit PCM WAV, up to 25 MiB. You can add `language`. The response contains the transcript in `text`.

A NeMo-Speech.cpp or transcribe.cpp model runs in its own engine process, which the Server starts when a request first needs the model and stops after the keep-alive time without use. The first request waits for the start, which takes under a second. The first time a device runs the model on its graphics card, the first answer takes about 15 seconds longer while the engine prepares the card.

### Names and terms to expect {#transcription-words}

Names of people and companies, and jargon, are hard to hear. Send them as `words`, a list of strings, and the text uses your spelling. A [transcription job](#jobs) takes `words` in its `input`, and a [stream](#transcription-streams) takes it when it opens.

- A whisper.cpp model reads the words as its prompt, before each 30 seconds of audio. With a comma and a space between them, the words take at most 223 bytes, because Whisper reads at most 223 tokens of a prompt.
- A NeMo-Speech.cpp model favours the words if its GGUF has an RNNT head (`asr.head_type`) and holds its SentencePiece tokenizer (`asr.tokenizer.spm_model`). A word of a dollar sign and capital letters only, such as `$NAME`, is refused, because the engine reads it as a class of words.
- A transcribe.cpp model favours the words if the model takes a vocabulary.
- On any other model, the Server corrects the text: a run of up to four words that reads or sounds close to a word becomes that word.

The words take at most 1024 bytes where the model has no smaller limit. A word must not be blank or hold a control character. The `words` field of a model's transcription schema states its limits.

`aliases` lists what a model may write for a term: `{ "Parakeet": ["para keet"] }`. On every model, the text then shows the term. A term or an alias must not be blank or hold a control character.

### Transcribe sound as it comes {#transcription-streams}

1. Send `model`, `pauses`, and an optional `language`, [`words` and `aliases`](#transcription-words), `translate` and `filterSilence` to `POST /v1/audio/transcriptions/streams`. The response contains the stream's `id`, and `live`, which says whether the words come while they are spoken.
2. Read `GET /v1/audio/transcriptions/streams/{id}/events` as server-sent events.
3. Send the sound to `POST /v1/audio/transcriptions/streams/{id}/audio` as `{ "pcm": "…" }`: 16 kHz mono 16-bit little-endian PCM in base64, at most 10 seconds in one request.
4. Send `POST /v1/audio/transcriptions/streams/{id}/end` when the sound ends. `DELETE /v1/audio/transcriptions/streams/{id}` drops the stream at once.

The options of a stream:

- `pauses`: with `true`, a pause ends a segment. With `false`, one segment runs until the stream ends.
- `translate`: with `true`, a model that translates writes English. Without it, the model's saved setting applies.
- `filterSilence`: with `true`, the Server removes sound with no voice and keeps a short stretch around each word. `start` and `end` count only the sound that remains. The filter needs a transcribe.cpp build on the Server and starts in the background, so a stream that opens before the filter is ready keeps all the sound.

A NeMo-Speech.cpp model whose GGUF sets `asr.encoder.cache_supported`, such as Nemotron 3.5 ASR Streaming, or a transcribe.cpp model whose GGUF sets `stt.capability.streaming`, is live: its engine transcribes the sound as it arrives and, with `pauses`, ends a segment after 600 ms of quiet. For any other model, the Server cuts the sound into segments. A segment starts with 200 ms before the first 20 ms that is louder than -45 dBFS. With `pauses`, it ends after 600 ms of quiet or at 20 seconds. Without `pauses`, it ends when the stream ends, or once it holds the most sound one transcription takes, about 14 minutes. Each segment runs as one interactive transcription. The events are:

| `type`    | Fields                          | When                                                                                                                                                               |
| --------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `partial` | `index`, `text`, `tentative`    | On a live stream, as words come, with the open segment's words so far and those after them that may still change. A reader that falls behind gets only the latest. |
| `segment` | `index`, `start`, `end`, `text` | When a segment ends, in order. `start` and `end` are seconds.                                                                                                      |
| `error`   | `index`, `message`              | When a segment's transcription fails.                                                                                                                              |
| `done`    |                                 | After the last segment of an ended stream, or after the `error` of a live stream whose engine failed.                                                              |

A stream is dropped after 60 seconds with no audio request and no open events request. Audio keeps a stream open, also when it is silent.

## Speech {#speech}

Send `model` and `input` to `POST /v1/audio/speech`. You can add `voice`, a speaker number as text such as `"0"`, and `speed`, from 0.25 to 4. The response is WAV audio.

Speech, and transcription with whisper.cpp or sherpa-onnx, run on the processor. Speech and transcription jobs run one at a time in the Server's media queue. A NeMo-Speech.cpp or transcribe.cpp model has a queue of its own, so it does not wait behind them. Closing a request cancels its work.

## Music {#music}

Download a Diffusers music model in Explore and install the Diffusers runtime in **Runtime**. Then send the style in `instructions` and the lyrics in `input` to `POST /v1/audio/speech`:

```json
{
  "model": "YOUR_MUSIC_MODEL_ID",
  "instructions": "A gentle piano melody with warm strings, no vocals",
  "input": "[instrumental]",
  "duration": 10
}
```

`duration` is an upper limit, from 1 to 300 seconds. Keep the request open until it completes. The response is stereo WAV audio. Put each lyrics section tag, such as `[verse]`, on its own line, with its lyrics on the lines after it.

:::callout{type="info" title="What Diffusers music needs"}
An NVIDIA graphics card with bfloat16 support. Server runs the model in a separate worker. It doesn't run code from the model's repository on your device.
:::

`/v1/audio/speech` makes music with a Diffusers model. An audio.cpp music model, such as Stable Audio 3 or ACE-Step, runs only as a [`music` job](#jobs).

## Follow a job's progress {#jobs}

Every kind of request on this page can also run as a job that reports its progress. Send `kind`, `model`, `input` and `priority` to `POST /control/renders`. Each model in `GET /control/models` lists the jobs it runs in `jobs`, with the JSON Schema of each job's `input` for that model: what it takes, its limits, and the samplers and schedulers its engine offers. The Server checks `input` against it and refuses a misfit in words.

| `kind`          | `input`                                                                                                                                                                                                                                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `image`         | `prompt`, `negativePrompt`, `width`, `height`, `steps`, `seed`, `guidance`, `sampler`, `scheduler`, `count`, a starting `image` with `strength`, a [`mask`](#masks), [`references`](#references) with `imageGuidance`, and [`loras`](#loras), as the model's engine allows.                                                                       |
| `video`         | `prompt`, `negativePrompt`, `width`, `height`, `frames`, `frameRate`, `steps`, `seed`, `guidance`, `sampler`, `scheduler`, and a starting `image` and an `endImage` where the model takes them. See [Make video](#video-jobs).                                                                                                                    |
| `music`         | `prompt` (the style), `seconds` (an upper limit from 1 to 300), `lyrics` and `seed`. An audio.cpp model also takes `steps`, `guidance`, a source `audio` where it edits audio, and the other options its GGUF names, such as `negativePrompt`. A model whose GGUF has a `tags` option, such as HeartMuLa, reads `prompt` as comma-separated tags. |
| `speech`        | `text`, `voice` (a speaker number) and `speed`.                                                                                                                                                                                                                                                                                                   |
| `transcription` | `audio` (a mono, 16-bit PCM WAV recording of any length), `language`, [`words` and `aliases`](#transcription-words), and `translate` where the model translates.                                                                                                                                                                                  |
| `separation`    | `audio` (a 44.1 kHz PCM WAV recording, mono or stereo, of any length) and `stems`, the names of the stems to keep, such as `["vocals"]`. Without `stems`, every stem the model writes is kept.                                                                                                                                                    |
| `upscale`       | `image` (a PNG or JPEG picture).                                                                                                                                                                                                                                                                                                                  |
| `diarization`   | `audio` (a mono, 16-bit PCM WAV recording of any length).                                                                                                                                                                                                                                                                                         |

A field the schema marks `"format": "asset"`, such as `image`, `mask` or `audio`, takes an upload: `{ "upload": "<id>" }`. An array of them, such as `references`, takes a list of uploads. Its `description` states the limits the model sets, such as the longest source a music model changes or how many speakers a diarization model tells apart.

### LoRA adapters {#loras}

When the selected stable-diffusion.cpp build has `--lora-model-dir`, an image job takes `loras`, a list of `{ "adapter": "<id>", "weight": 1 }`.

- `adapter` is the id of a downloaded LoRA adapter compatible with the model. It is a field of `"format": "model"`. Name each adapter once.
- `weight` is from -2 to 2, and 1 if you leave it out. At 1 the adapter applies at full strength, at 0 not at all, and below 0 in reverse.

The job's memory plan counts each adapter's file.

In `GET /control/models`, a downloaded adapter's `fits` lists the downloaded models it is compatible with. Its `triggers` holds the words that the card of its repository says a prompt needs for the adapter to take effect. The Server refuses a prompt or negative prompt that contains `<lora:`. Name adapters in `loras` instead. `POST /v1/images/generations` takes no adapters.

### Send a file {#uploads}

Send each file a job reads to `POST /control/uploads` before the job. Put the file's bytes in the body, its media type in `Content-Type` and its size in `Content-Length`. The response is `{ "upload": "<id>", "bytes": <size> }`. A file can be any size. The Server checks its free disk against `Content-Length` before it keeps any of the file, and refuses a file it has no room for with 507 `disk_full`. An upload that sends nothing for 60 seconds is refused.

An upload is yours alone: a job that another device sends cannot name it. The job that names an upload takes it, and the Server deletes the file when the job ends, so send the file again for another job. A job request the Server refuses deletes the uploads it named, once its input fits the model. To delete an upload no job has taken, send `DELETE /control/uploads/{id}`. The Server also deletes such an upload an hour after it arrives, and deletes every upload when it starts.

A picture in a job's input is a PNG or a JPEG of at most 8192 pixels on each side. The job's outputs stay on the Server's disk until you read them.

### Long recordings {#long}

A recording can be any length. The engine hears it whole where it can, and otherwise the Server cuts it into parts:

- whisper.cpp hears the whole recording.
- A sherpa-onnx Whisper model hears at most 29.5 seconds at a time. The Server cuts the recording into parts of at most 29 seconds, each at the quietest moment of its last 10 seconds. Where that moment is louder than -45 dBFS and more than 6 dB louder than the quietest 20 ms of those 10 seconds, the next part repeats the last second, and words heard twice are kept once. One run of the model hears up to an hour of parts.
- NeMo-Speech.cpp hears a recording of up to 512 MiB whole, about 4.6 hours at 16 kHz, and cuts it itself where its model holds less. The Server cuts a longer recording into parts of that size, at pauses.
- Sortformer diarization hears the whole recording and keeps each speaker's number across it.
- audio.cpp separation cuts the recording itself into overlapping stretches its model holds.
- An audio.cpp music model that changes a source reads at most the length its configuration states, such as 120 seconds for Stable Audio 3 Small. A longer source is refused. A model that states no length reads a source of any length.

A transcription the Server cuts into parts has one segment for each part. An engine's memory grows with the length it hears at once. A recording too long for the memory free fails before it starts, as every [job that does not fit](#memory) does.

### Reference pictures {#references}

Where the selected stable-diffusion.cpp build has `--ref-image`, an image model that loads as a separate diffusion model beside its encoders takes `references`: 1 to 10 PNG or JPEG pictures that the prompt refers to, such as a picture to change or the people and things to draw. The engine reads them the way the model's family takes them. Where the build has `--img-cfg-scale`, `imageGuidance` sets how closely the picture keeps to its references. Each reference costs about as much memory and time as the picture the job draws, and the job's memory plan counts it.

Only a model made for editing follows its references: FLUX.1 Kontext, FLUX.2 and Qwen-Image-Edit models do. FLUX.1 dev, Qwen-Image, Z-Image Turbo and the other text-to-image models of those families read the pictures but were not trained on them, and Stable Diffusion 3 ignores them. An edit model and the text-to-image model of its family have the same tensors, so the Server offers `references` on both. A complete Stable Diffusion 1.x, 2.x or XL checkpoint reads no references, and its schema has no `references` field.

A Qwen-Image-Edit model also reads its references through the vision part of its Qwen2.5-VL encoder, where the encoder file holds one, as the combined safetensors file does. A GGUF encoder has no vision part: install the model with the encoder's vision projector, its `mmproj` GGUF, as the `llm_vision` companion, and the Server gives it to the runtime for each job with references. Qwen-Image 2.1, Mage-Flow, Boogu-Image, Krea 2, LongCat-Image and FIBO 2 read their references the same way.

A model whose family samples on a schedule of its own, such as MiniMax-H3-Image or P-H3-Image, has no `steps` in its schema. The schedule sets the steps, and the Server ignores a `steps` you send.

### Change part of a picture {#masks}

An image job can carry a starting `image`, a `mask` and `references` together. Send a mask of the same size as `image`, white where the picture changes and black where it stays. The job draws only the white part anew and keeps the rest of the picture.

What a model made for editing draws in the white part depends on the references:

- With no `references`, the model fills the white part with little content, such as a plain surface. Send no references to remove what the mask covers.
- With `references`, the model follows them inside the white part. It draws there what the first reference shows at that place, so send a copy of `image` with the part to change painted over first, and the pictures to draw from after it.

### Make video {#video-jobs}

A model's schema states what its family makes, so read it before you offer a size or a length:

- `width` and `height` have a `multipleOf`: 16 for Wan 2.1 and HunyuanVideo, and 32 for Wan 2.2 TI2V, LTX-2 and MiniMax-H3.
- `frames` lists every length the model makes in its `enum`: 5, 9, 13 and on for Wan and HunyuanVideo, 9, 17, 25 and on for LTX-2, and 5, 22, 39 and on for MiniMax-H3. The Server refuses any other length. It does not change the length you ask for.
- `frameRate` is how many frames the clip shows each second. MiniMax-H3 makes 24 frames a second only, so its schema has no `frameRate`.
- `image` is the picture the clip starts from, and `endImage` the picture it ends on. A text-to-video network, such as Wan 2.1 T2V, has neither. The runtime scales a picture to the clip's size.

A model of two networks, such as Wan 2.2 A14B, installs as its low-noise file with its high-noise file as the `high_noise_diffusion_model` companion. One job samples with both, and `steps` counts both.

Each frame costs memory and time, and a clip of 33 frames costs far more than a picture of its size. The plan names what the job takes, as for every [job that does not fit](#memory), and draws the frames in tiles if the whole clip does not get the graphics memory it needs.

Set `priority` to `"interactive"` for a job a person waits on and to `"batch"` for any other job. On each worker, interactive jobs run before batch jobs, each class in the order it came. The OpenAI-shaped routes run their jobs as interactive.

An image job draws each picture with the seed after the one before, so `seed` plus `count`, less one, must be at most 4294967295. Its `data.seeds` lists the seed of each picture: send one as `seed` with no `count` to draw that picture again. A video job's `data.seed` draws the same clip again. The Server places a model by the memory free, and another placement rounds the frames a little otherwise.

The response is a `jobId`. `GET /control/renders/{jobId}` returns the job's `state`:

- `queued`
- `waiting`, with a `reason` explaining the wait
- `running`, with `progress` from 0 to 1, the `phase` it is in where the engine names one, such as a video job's `Sampling` and `Decoding`, and `preview`, the number of preview pictures made so far
- `completed`, with `outputs` (each with its `name`, `mediaType` and `bytes`) and `data` where the job gives more, such as an image job's `seeds`, a transcription's timed `segments`, or a diarization's `turns`
- `failed`, with `error`
- `cancelled`

A sherpa-onnx transcription of more than an hour moves its `progress` after each hour. A music, separation or diarization job reports no progress before it ends, so its `progress` stays at 0 until it is done. `GET /control/renders/{jobId}/preview` returns the latest preview picture of a running job: an animated WebP for a video job, and otherwise a PNG. A video job's `progress` covers its sampling, and it decodes its frames after that. Read each output of a completed job once from `GET /control/renders/{jobId}/outputs/{index}`: a PNG, a WebM, a WAV, or the transcript as text. `POST /control/renders/{jobId}/cancel` cancels the job.

| `kind`          | Outputs                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------- |
| `image`         | `image-1.png` and on, with `data.seeds`                                                       |
| `video`         | `video.webm`, with `data`: `seed`, `frames`, `frameRate`, `seconds` and `sound`               |
| `music`         | `music.wav`, or `music-1.wav` and on where the model writes more than one                     |
| `speech`        | `speech.wav`                                                                                  |
| `transcription` | `transcript.txt`, with `data.segments`: the model's own timed stretches, or one for each part |
| `separation`    | One WAV for each stem, named after it, such as `vocals.wav`                                   |
| `upscale`       | `image.png`, four times the width and height for an x4 model                                  |
| `diarization`   | No file. `data.turns` lists each `{ start, end, speaker }`: seconds, and speakers from 1      |

A separation job that names a stem its model doesn't write fails, and its `error` names the stems the model writes. HTDemucs writes `bass`, `drums`, `other` and `vocals`.

These routes show and cancel only the jobs of the device that started them: another device that uses this Server sees only its own. When you remove a device's access, its jobs are cancelled.

## Memory for media jobs {#memory}

The Server plans each job's memory before it starts, using the model, the request size and measurements from earlier jobs. If a picture does not get the graphics memory it needs, the Server draws it in tiles. A job that does not fit ends as `failed` before it starts. Its `error` says what the job needs and what to do, in the same words as a [refused load](/docs/server/models/memory#plan). If a running job exceeds its memory allowance, the Server stops it. The job ends as `failed`, with an `error` explaining why. On `/v1/audio/transcriptions` and `/v1/audio/speech`, both cases return 409 `model_unavailable`. `GET /control/renders` lists your jobs that have not ended. Once a job reaches the front of its queue, its plan appears in `memory`.
