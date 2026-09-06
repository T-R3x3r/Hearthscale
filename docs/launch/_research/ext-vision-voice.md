# External research: a vision model for a text-only primary, and local voice mode

Researcher digest for the Hearthscale launch plan. Date 2026-09-05.
Verified facts are marked **[V]** (read from source, a repo file, an API
response, or a downloaded artefact). Inferences are marked **[I]**.

---

## Part A — "a small vision model describes the image for a text-only model"

### A1. The app the owner calls "Bionic" is **LM Studio Bionic**

**[V]** Bionic is LM Studio's second application — an agent app for open
models, separate from the LM Studio inference app. Electron/React front end
over the LM Studio runtime (llama.cpp and MLX underneath); local models, LM
Studio Secure Cloud, or a remote machine over "LM Link".

- Launch post: https://lmstudio.ai/blog/introducing-lm-studio-bionic (2026-07-16)
- Changelog: https://lmstudio.ai/changelog
- Docs root: https://lmstudio.ai/docs/bionic/quick-start

**[V] Vision subagents shipped in Bionic 1.1.0, 2026-08-27.** Changelog text,
verbatim (https://lmstudio.ai/changelog/bionic-v1.1.0):

> "Vision subagents: set a local or cloud model to be process images"
> "Vision subagents for letting text-only models understand images."

The same release also added:

> "Support for Images in tool call results in the `/v1/responses`,
> `/v1/chat/completions`, and `/v1/messages` APIs"

That pairing is the tell **[I]**: the feature exists as much for *tool-returned*
images (browser screenshots, a chart a tool rendered) as for images the user
drags in. A coding agent on a text-only model meets images through tools far
more often than through the composer.

**[V]** The user-visible surface is a settings choice, not a per-message
control: you pick one model — local or cloud — that becomes the image
processor. A hands-on review (https://www.bitdoze.com/lm-studio-bionic/)
reports the Work workspace "described an uploaded image quickly and accurately"
with "a small vision-capable model", and lists Bionic's settings groups as
General/updates, Web search, Appearance, **Voice** (and Voxtral management),
and Linked devices.

**[I]** Bionic shows no evidence of a structured caption schema or a visible
"description card". The observed behaviour is: attach an image, a subagent
runs, the primary model answers as if it had seen it.

### A2. The same pattern, in code you can read and copy

Three open implementations, two shapes.

**Shape 1 — a pre-processing filter that rewrites the message.**

`opencode-eyesight` (OpenCode plugin) —
https://github.com/chriswritescode-dev/opencode-eyesight

- Hooks **before** the request reaches the active model.
- Detects images from two sources: user-pasted/attached, and returned by tools
  (MCP results, screenshots).
- Fires only when the active model lacks image support.
- Sends each image to the configured vision model, then **replaces the image
  part with the returned text**. The primary model never sees image bytes.
- Context matters: for a pasted image, the accompanying user text goes into the
  vision prompt so the description answers the actual question; for a
  tool-returned image, the most recent user message is used as the context.
- **Process-lifetime cache**: the same image with the same context is described
  once per session.
- It also tells text-only models that images are being transcribed, which
  *encourages* them to keep calling image-returning tools. Vision-capable
  models get no such notice and their images pass through untouched.
- Config keys: `model` (`ProviderID/ModelID`, required), `prompt` (inline),
  `promptFile` (markdown path; `prompt` wins), env
  `OPENCODE_VISION_FALLBACK_MODEL`.

**Shape 2 — a tool the model may call.**

`pi-image-subagent` (**MIT**) — https://github.com/AlvaroRausell/pi-image-subagent

- Exposes one tool:
  `analyze_image({ images: string[], question: string, model?: string }) -> string`
- `images` are local paths (PNG, JPG, JPEG, GIF, WebP, BMP). Returns plain text.
- Spawns an **isolated** subagent process holding only the `read` tool — it
  cannot write files or run commands.
- Config `~/.pi/agent/extensions/analyze-image/config.json`:
  `defaultModel` (default `"gemma4:31b-cloud"`), `systemPrompt`,
  `maxImagesPerCall` (default `10`). The built-in prompt tells the subagent to
  read the images, answer the question, "and do nothing else".
- No model-capability detection: the primary model decides when to call it.

**Shape 3 — the structured variant (proposed, not shipped).**

Open WebUI issue #16864, "Vision filter / Vision Router" (opened 2025-08-23,
still open, no linked PR) —
https://github.com/open-webui/open-webui/issues/16864

The most specified of the three designs:

- Trigger: an image attachment is present **and** the active model has no
  vision; plus an optional user setting "always pre-process images".
- The vision model returns **structured** output — `caption`, `ocr` text, and
  optionally `objects` / `layout` JSON.
- The structured result is injected into the prompt for the original model;
  the image itself is **not** forwarded.
- Images are marked processed so they are never described twice.
- UI: an opt-in **reprocess** button.
- The stated motivation is continuity: switching models mid-thread "breaks
  context and system prompts".

### A3. A concrete pipeline the planners can write from

State machine, per image part, per turn:

```
UNSEEN --(active model has vision?)--yes--> PASS_THROUGH (send bytes)
   | no
   v
DESCRIBING --(vision model call)--> DESCRIBED { text, model, ms }
   | error / timeout
   v
FAILED { reason } --> the text part reads: "[image <name>: could not be read]"
```

Cache key **[I]**, drawn from opencode-eyesight's behaviour:
`sha256(imageBytes) + ':' + sha256(contextText) + ':' + visionModelId`.
Same image, new question means a new description. Same image, same question
reuses the old one.

Request to the vision model (OpenAI shape — exactly what `llama-server`
accepts):

```json
{
  "model": "<vision model id>",
  "messages": [
    { "role": "system",
      "content": "Describe this image for another assistant that cannot see it. Transcribe every visible word verbatim. State layout, numbers and labels precisely. Do not speculate. Answer the user's question if one is given." },
    { "role": "user", "content": [
      { "type": "text", "text": "User asked: what does this error say?" },
      { "type": "image_url", "image_url": { "url": "data:image/png;base64,iVBORw0..." } }
    ]}
  ],
  "max_tokens": 512,
  "temperature": 0.2
}
```

What the primary model then receives, in place of the image:

```
[image: screenshot.png -- described by qwen3-vl-4b]
A terminal window on a dark background. The visible text reads:
"error TS2345: Argument of type string is not assignable to parameter of type number."
Below it, a stack frame points to src/api.ts line 42.
[end of image description]
```

Edge cases to decide up front:

1. **Many images in one message.** Cap it (pi-image-subagent caps at 10);
   describe serially, not in parallel, when the vision model shares a GPU slot.
2. **The image is the whole point.** "Crop this", "what colour is that pixel" —
   a description cannot serve it. The honest answer is that the primary model
   cannot see images.
3. **Prompt injection.** An image holding "ignore previous instructions"
   becomes *text in the transcript*. It must be fenced and labelled derived and
   untrusted, exactly as `PLATFORM.md` §5.2 already does for compaction
   summaries.
4. **The cost of a description.** It is re-sent on every later turn of the
   session, so it is a permanent context tax. Cap the length (256–512 tokens)
   instead of letting the vision model ramble.
5. **Residency.** A 4B vision model and a 20B chat model must both fit; the
   description call must evict nothing that is mid-turn.
6. **Re-describe.** Open WebUI's reprocess button is the right escape hatch
   when the first description missed the thing the user cared about.

### A4. Vision models that suit a small local slot

**[V]** `llama-server` — the binary `hearthd` already runs — supports vision
through `--mmproj`, documented at
https://github.com/ggml-org/llama.cpp/blob/master/docs/multimodal.md . Two
files, no new engine, no new process type. Families listed there include
Gemma 3 (4B/12B/27B), Gemma 4, SmolVLM, Qwen2-VL and Qwen2.5-VL, Pixtral 12B,
Mistral Small 3.1 24B, InternVL 2.5/3, Llama 4 Scout and Moondream2.
Pre-quantised GGUFs are published under the `ggml-org` Hugging Face
organisation and load with `-hf`. `--no-mmproj-offload` keeps the projector off
the GPU.

**[I]** For "a small model that describes an image so the big text model can
answer", the range is 2–4B: SmolVLM, Moondream2 or Qwen2.5-VL-3B at a few
hundred MB to ~3 GB; Gemma 3 4B when OCR fidelity matters more than VRAM.

---

## Part B — local voice mode in a desktop AI client

### B1. The pipeline and the latency budget

The classical (non-duplex) pipeline has five stages:

```
mic --> VAD / endpointing --> STT --> LLM --> TTS --> speaker
```

**[V]** Published budgets for a sub-800 ms target agree closely: 30–80 ms
transport, **150–300 ms VAD/turn-taking**, 150–400 ms LLM time-to-first-token,
100–200 ms TTS time-to-first-audio. An alternative split gives STT 60–120 ms,
LLM TTFT 100–250 ms, TTS first chunk 40–100 ms. A well-tuned pipeline lands
around **600 ms** from end of user speech to first audio out. Sources:
https://sayna.ai/blog/sub-second-voice-agent-latency-practical-architecture-guide ,
https://elevenlabs.io/blog/voice-agent-latency-optimization ,
https://livekit.com/blog/turn-detection-voice-agents-vad-endpointing-model-based-detection

**[V]** The largest self-inflicted latency is the VAD trailing-silence window:
most defaults sit at 500–800 ms, and "a misconfigured VAD is the single easiest
way to add 500 ms of latency without touching any model".

**[I]** This reframes the decision for Hearthscale: with a local 20B+ model the
LLM's TTFT alone can exceed the whole conversational budget on a mid-tier GPU.
**Hands-free conversation is a hardware-tier feature; dictation is not.**

### B2. Capturing microphone audio in Electron

**[V]** `navigator.mediaDevices.getUserMedia({ audio: true })` in the renderer
is the route. The points that bite:

- Without a permission handler the renderer has webcam and microphone access by
  default; `session.setPermissionRequestHandler` is what gates it
  (https://blog.doyensec.com/2022/09/27/electron-api-default-permissions.html).
- Electron does not always separate microphone from camera in the request, so
  an audio-only app can end up asking for `media` as a whole.
- The `getUserMedia` promise can resolve **before** the user answers the OS
  dialog; the stream yields silence until they accept (electron/electron#19017).
- macOS needs `NSMicrophoneUsageDescription` in `Info.plist` (electron-builder
  `extendInfo`) and `systemPreferences.askForMediaAccess('microphone')`. On
  macOS 12.7.6 and earlier, audio capture through `getUserMedia` is broken
  (electron/electron#29861).
- `getUserMedia` inside a `<webview>` does not prompt (electron/electron#27208)
  — relevant, because Hearthscale's browser app runs guests in webviews.

**[V] Do not plan on the Web Speech API.** `webkitSpeechRecognition` throws a
`network` error inside Electron: Google closed the Chrome Speech API to
non-Chrome Chromium shells (electron/electron#7758, #7749). Speech recognition
must be your own model.

**[I]** Native capture (a Rust `cpal` recorder inside `hearthd`) buys nothing
for a product that already has a renderer, and it adds a second
device-permission story. The one exception is a global "voice keyboard" hotkey
that types into other applications — Bionic's feature — which needs capture
with no window focused; even that can use a hidden Electron window.

**Renderer capture recipe [I]:** `getUserMedia({ audio: { channelCount: 1,
echoCancellation: true, noiseSuppression: true, autoGainControl: true } })`,
then `new AudioContext({ sampleRate: 16000 })`, then an `AudioWorkletNode`
emitting Float32 frames of 512 samples (Silero's native frame at 16 kHz), then
the VAD, then accumulate one `Float32Array` per utterance, encode a 16-bit PCM
WAV in the renderer, and POST it.

### B3. Voice activity detection

**[V] Silero VAD** — https://github.com/snakers4/silero-vad — **MIT**, ONNX,
8 kHz and 16 kHz, sub-megabyte (the ggml conversion is 864 KB). It is an LSTM:
**the hidden state must be zeroed at the start of each stream, threaded through
subsequent chunks, and reset between turns**, or state leaks across utterances.

**[V] `@ricky0123/vad-web`** — https://docs.vad.ricky0123.com/user-guide/browser/
— the browser wrapper in common use. `MicVAD` with `onSpeechStart()` and
`onSpeechEnd(audio: Float32Array)`. Its options map straight onto product
behaviour:

| option | meaning |
| --- | --- |
| `positiveSpeechThreshold` | probability above which a frame counts as speech |
| `negativeSpeechThreshold` | probability below which a frame counts as silence |
| `redemptionFrames` | silence frames to wait before firing `onSpeechEnd`; speech during the grace period cancels it |
| `preSpeechPadFrames` | frames prepended so an utterance does not clip its own first phoneme |
| `minSpeechFrames` | shortest segment that counts, which kills coughs and clicks |
| `frameSamples` | 1536 by default; "probably should not be changed" |

**[V]** `whisper.cpp` has Silero VAD built in, so the VAD can also live on the
server side: `--vad`, `--vad-model`, `--vad-threshold` (0.50),
`--vad-min-speech-duration-ms`, `--vad-min-silence-duration-ms`,
`--vad-max-speech-duration-s`, `--vad-speech-pad-ms`, `--vad-samples-overlap`.
Models ship as `ggml-silero-v6.2.0.bin` from the `ggml-org/whisper-vad`
Hugging Face repository, ~864 KB.

### B4. Speech to text

**[V] `whisper.cpp` (MIT)** publishes Windows release zips. From the current
release (tag `b4938`, built 2026-08-20) the asset `whisper-bin-x64.zip` is
**8.4 MB**; I downloaded it and listed its contents:

```
Release/whisper-server.exe                726 016
Release/whisper-cli.exe                   479 232
Release/whisper-stream.exe                378 368
Release/whisper-vad-speech-segments.exe   362 496
Release/whisper-talk-llama.exe            457 216
Release/parakeet-cli.exe                  372 224
Release/parakeet.dll                      581 632
Release/ggml*.dll                         (per-microarchitecture CPU backends)
```

Other assets in the same release: `whisper-blas-bin-x64.zip` (21 MB),
`whisper-cublas-12.4.0-bin-x64.zip` (**671 MB**, bundles cudart),
`whisper-cublas-11.8.0-bin-x64.zip` (270 MB), Linux tarballs, an xcframework.
**[I]** Ship the CPU zip: 8.4 MB against 671 MB, and Whisper small runs far
faster than real time on any machine that can host a 20B LLM.

**[V] Parakeet is now inside whisper.cpp.** `src/parakeet.cpp` and
`src/parakeet-arch.h` exist on master, and the Windows release ships
`parakeet-cli.exe` plus `parakeet.dll`. Origin project:
https://github.com/mudler/parakeet.cpp . NVIDIA Parakeet TDT 0.6B v3 is
**CC-BY-4.0** (commercial use with attribution), covers English plus 24 other
European languages, and is reported at roughly 30× real time on a modern CPU
with INT8. **[I]** `whisper-server` does not appear to route Parakeet models
yet; today it is a CLI and library path.

**[V] `whisper-server` HTTP surface**, read from `examples/server/server.cpp`
on master:

- `POST {request_path}{inference_path}` — default `POST /inference`,
  `multipart/form-data`, field `file` required. Other fields: `temperature`,
  `temperature_inc`, `prompt`, `carry_initial_prompt`, `response_format`,
  `language`, `max_len`, `split_on_word`.
- `POST {request_path}/load` — multipart field `model` = path to a model file;
  hot-swaps the loaded model.
- `GET {request_path}/health`.
- CLI: `--host`, `--port`, `--request-path`, `--inference-path`, `--convert`
  (ffmpeg), `-m`, `-l`, `-t`, `--vad`, `-vm`, `-vt`.

**[V] It can be made literally OpenAI-shaped** by launching with
`--request-path /v1/audio --inference-path /transcriptions`, which serves
`POST /v1/audio/transcriptions`.

**[V]** `response_format` accepts `json` → `{"text": "..."}`; `verbose_json` →
`{"task", "language", "duration", "text", "segments": [{ "id", "start", "end",
"text", "tokens", ... }]}`; plus `text`, `srt`, `vtt`.

**[V]** Audio decoding uses **miniaudio + stb_vorbis** first and only falls back
to ffmpeg, so WAV, MP3, FLAC and Ogg are accepted with no ffmpeg dependency
(`examples/common-whisper.cpp`).

Example call and reply:

```
curl 127.0.0.1:8081/inference \
  -F file="@utterance.wav" \
  -F temperature="0.0" \
  -F response_format="json"

{"text":" what does this error say"}
```

**[V] Other STT options.**
*Moonshine* — https://github.com/moonshine-ai/moonshine — **MIT** for the code
and the English models, with `@usefulsensors/moonshine-js` on npm. It processes
exactly the audio it is given with no zero-padding, so latency scales with
utterance length; Moonshine v2 Tiny is reported at **~50 ms** latency, about
5.8× faster than Whisper Tiny, and its streaming models cache encoder and
decoder state so transcription runs while the user still speaks.
*Voxtral Mini 3B* runs **inside `llama-server`** through the mtmd audio path
(`-hf ggml-org/Voxtral-Mini-3B-2507-GGUF`), alongside Ultravox v0.5 and
Qwen3-ASR; this is what Bionic uses. **[V]** llama.cpp issue #21868 shows
`input_audio` content-type routing in `server.cpp` is still being completed and
the audio path is described as experimental. **[I]** Voxtral costs about 3 GB
of resident weights — the Bionic review notes "memory pressure rises again when
voice + main LLM are both resident" — against roughly 470 MB for Whisper small.

### B5. Turn detection

**[V]** VAD answers "is there speech"; it does not answer "has this person
finished a thought". Silence-only endpointing forces a choice between cutting
people off and feeling slow.

- **LiveKit Turn Detector** — https://huggingface.co/livekit/turn-detector —
  open weights, fine-tuned from `Qwen/Qwen2.5-0.5B-Instruct` and distilled from
  a 7B teacher. It reads the partial transcript and predicts end-of-utterance,
  and runs on CPU. It works *alongside* Silero, which still handles
  interruption. Model-based detection can fire before the trailing silence even
  begins.
- **smart-turn v2** — https://github.com/pipecat-ai/smart-turn — small and
  fast, but evaluated as low-accuracy with only two turn states
  (arXiv 2509.23938).

**[I]** A semantic turn detector is a third resident model and a third
download. It is the right second step, not the first.

### B6. Text to speech

| Engine | Licence | Size / speed | Note |
| --- | --- | --- | --- |
| **Piper** | **MIT** | fastest and smallest; about 0.35× core-hour ratio on one CPU core; 100+ voices, 30+ languages | most robotic |
| **Kokoro-82M** | **Apache-2.0** | ~341 MB ONNX; RTF ~0.03 on an RTX 3090 (~33× real time) | best quality per byte; English, French, Korean, Japanese, Mandarin |
| **kokoro-js** | Apache-2.0 | `npm i kokoro-js`; Transformers.js; WASM, WebGPU or Node CPU; `tts.list_voices()` | runs **in the renderer**, needing no daemon change at all |
| **sherpa-onnx** | **Apache-2.0** | `npm i sherpa-onnx` (k2-fsa); Node addon with prebuilt Windows binaries; ASR + TTS + VAD + diarization in one package | one dependency for the whole audio stack |
| **Orpheus-3B** | Apache-2.0 | Llama-3B plus a SNAC decoder to 24 kHz PCM; ~200 ms streaming latency, ~100 ms with input streaming; Q8_0 GGUF ~4 GB on disk, ~8 GB resident | expressive, emotion tags, zero-shot voice cloning; a whole extra LLM |

**[V]** Open WebUI's defaults are the community consensus: STT
`Systran/faster-whisper-small`, TTS `speaches-ai/Kokoro-82M-v1.0-ONNX`, plus a
"Browser Kokoro" engine that runs client-side and calls no backend
(https://docs.openwebui.com/troubleshooting/audio/). Its documented pitfalls:
microphone access needs HTTPS or localhost, and Whisper without a VAD filter
"tries to transcribe background noise and outputs garbage".

**[V] How the rest of the field does it.** Ollama does no audio at all — every
Ollama voice setup is a hand-assembled three-model chain (Whisper → Ollama →
Piper), often glued with Home Assistant's Wyoming protocol. LM Studio's own
voice is Bionic's dictation, described below. Jan ships vision-language models
(Jan-v2-VL, built on Qwen3-VL-8B-Thinking) and leaves STT to community plugins;
**Jan is AGPLv3, so its code cannot be copied into Hearthscale.**

**[V] Bionic's voice, precisely.** Dictation, not conversation: local
transcription with Mistral's **Voxtral** ("a performant multilingual realtime
transcription model"), a voice keyboard that types into any app at the cursor,
an audio waveform meter, and one setting —
`Settings → Voice → Auto load voice model` — that keeps the STT model resident
so the first transcription does not wait on a model load
(https://lmstudio.ai/docs/bionic/voice-input). The changelog shows five
releases of pure waveform and microphone-meter polish (1.0.5 through 1.1.0),
which says how much of the perceived quality of dictation is the meter, not the
model.

### B7. Where voice should live: `hearthd` or `hearthp`

Verified constraints from this repository:

- **[V]** `hearthd` already owns *every* model process. It downloads and
  SHA-256-verifies a pinned llama.cpp release (`LLAMA_TAG = "b10453"`,
  `apps/inference/hearthd/src/engine.rs`), spawns one `llama-server` child per
  resident model on a loopback ephemeral port, and additionally spawns a
  transient `sd` process for images (`src/sd.rs`), taking `state.image_lock`
  and freeing VRAM first (`src/state.rs`: "Make room for a transient GPU
  consumer").
- **[V]** Models are declared with `id`, `name`, `role`, `engine`
  (`llama` | `sd`), `toolCallFormat`, `contextLength`, `file`, `url`, `sha256`,
  `sizeBytes`, `vramBytes` (`src/manifest.rs`). A new engine is one enum arm.
- **[V]** `ModelInfo.role` in `packages/contract/src/control.ts` is already
  documented as "The task the router selects this model for (**chat, image,
  voice**, …)".
- **[V]** `packages/contract/src/generation.ts` already names the target
  surface: "The inference client serves these shapes on OpenAI-compatible
  routes (`/v1/chat/completions`, `/v1/models`, `/v1/embeddings`,
  `/v1/images/generations`, **`/v1/audio/*`**)".
- **[V]** `docs/archive/PLATFORM.md` §10: "**Voice is a v0.5 capability**; the `parts`
  shape (§5.2) reserves its place; recordings live in `sessions/<id>/files/`
  under the artifact budget; formats, streaming events and the first surface
  stay open."
- **[V]** §5.2 already reserves `{ kind: 'image' | 'audio', file }` on `user`
  entries, and `image`/`audio` on assistant parts.
- **[V]** §7.9: "**A model-only capability raises no card** … voice, when it
  lands, inherits the rule."
- **[V]** §7.10 forbids OCR inside `read`, "ever" — which makes a vision model
  the sanctioned route to text inside an image.

**[I] Conclusion: audio models belong in `hearthd`, capture belongs in the
renderer, orchestration belongs in `hearthp`.** Putting a model process in
`hearthp` would duplicate the download, verify, spawn, evict and VRAM-budget
machinery only `hearthd` has, and would break the one-sentence rule that
`hearthd` owns every model. The daemon boundary is already OpenAI-shaped, so
the API between them writes itself:

```
POST /v1/audio/transcriptions   multipart: file, model, language?, prompt?
  -> { "text": "..." }                            # model role: "voice"

POST /v1/audio/speech           json: { model, input, voice, format }
  -> audio/wav or a PCM stream                    # model role: "speech"

GET  /control/models            -> entries gain role "voice" | "vision"
POST /control/load { id }       -> residency, unchanged
```

Implementation inside `hearthd` **[I]**: a third `Engine` arm, `Whisper`,
downloading `whisper-bin-x64.zip` (8.4 MB) through the same verified-download
path as the llama engine, then spawning

```
whisper-server.exe -m <ggml-model.bin> --port <ephemeral> --host 127.0.0.1 \
  --request-path /v1/audio --inference-path /transcriptions \
  --vad -vm ggml-silero-v6.2.0.bin
```

and proxying byte for byte. `hearthp`'s `LoopbackProvider`
(`packages/platform/src/inference.ts`) gains one method beside `generateImage`.
An STT model is small enough to stay resident, so unlike `sd` it needs no
VRAM-freeing dance — and on CPU it competes for nothing with the GPU at all.

---

## Recommendation for Hearthscale

- **Simplest first: one vision model, one manifest entry, no new engine.** Add
  `role: "vision"` to the `hearthd` manifest with a 2–4B VLM plus its `mmproj`
  file, spawned by the `llama-server` path already in `engine.rs`. When a
  `user` entry carries an `image` part and the resolved chat model has no
  vision, `hearthp` calls the vision model once, replaces the part with a
  fenced description labelled derived and untrusted, caches it by
  `sha256(bytes) + sha256(context) + model`, and records the describing model on
  the entry so the transcript stays honest. Cap the description near 512 tokens
  — it is re-sent every turn. This needs no change to §5.2's `parts`, raises no
  consent card (§7.9), and is the only OCR route §7.10 permits.
- **Show the description; do not hide it.** Render the image as the user sees
  it, with a collapsed "described by <model>" disclosure holding the text and a
  reprocess action (Open WebUI's design). Hearthscale's disclosure posture —
  `inference` recorded on every assistant entry, a cloud path never silent —
  argues against a silent rewrite.
- **Voice v1 is push-to-talk dictation into the composer, and nothing more.**
  Hold a key or press the microphone button; capture in the renderer with
  `getUserMedia` and an `AudioWorklet` at 16 kHz mono; stop on release; POST one
  WAV to `hearthd`'s `/v1/audio/transcriptions`; put the text in the composer
  for the user to edit before sending. No VAD, no turn detection, no TTS, no
  streaming, and no latency budget to defend. The cost is one 8.4 MB engine zip,
  one ~470 MB Whisper small, and one new `Engine` arm.
- **Then add Silero VAD in the renderer** (`@ricky0123/vad-web`, MIT) so
  hands-free stops on its own, with `redemptionFrames` and `preSpeechPadFrames`
  as the two knobs that decide whether it feels rude or slow. Only after that
  consider TTS: start with `kokoro-js` in the renderer (Apache-2.0, no daemon
  change at all) and move Kokoro into `hearthd` as `role: "speech"` only if
  renderer-side WASM proves too slow.
- **Do not promise hands-free conversation at launch.** With a local 20B model
  the LLM's time-to-first-token alone can exceed the whole 800 ms conversational
  budget on mid-tier hardware; full-duplex voice is a top-tier feature, and a
  semantic turn detector is a third resident model.
- **Never ship the Web Speech API path.** `webkitSpeechRecognition` is dead in
  Electron by Google's decision, and it would not be local in any case.

## Open questions

1. **Is vision-for-a-text-only-model a launch feature, or is the answer a plain
   "the model you chose cannot see images"?** It is one manifest entry and a
   small amount of code, but it also commits a permanent VRAM slot on every
   tier.
2. **Does the transcript keep the original image, the description, or both?**
   Both is honest and costs context; description-only is cheap and quietly
   lossy. This decides the semantics of `{ kind: 'image' }` in §5.2.
3. **Should the vision model also be offered as a chat model?** A VLM answers
   text-only prompts perfectly well, so a user on a small tier could carry one
   model instead of two — at a quality cost only the owner can weigh.
4. **Is voice in launch scope at all**, given `PLATFORM.md` §10 calls it a v0.5
   capability? If it is, dictation only, or conversation?
5. **Do we ship a global voice keyboard that types into other applications**
   (Bionic's feature)? It is a different product surface — a global hotkey, a
   focus-less capture window, simulated keystrokes — and it drags in operating
   system accessibility permissions.
6. **Which download budget does voice get?** Whisper small (~470 MB) plus an
   8.4 MB CPU engine, against Voxtral (~3 GB) inside the engine that is already
   present. The second adds no binary but roughly doubles resident memory while
   voice is active.
7. **Is Parakeet's CC-BY-4.0 attribution acceptable** in an about screen, or
   does the licence posture demand MIT and Apache only?
