# Ollama and the local inference runtime landscape (2026-09-05)

Research digest for the Hearthscale launch plan.

(V) = read from the primary source (GitHub raw, GitHub API, official docs).
(I) = my inference from the evidence.

**Headline**: `llama-server` grew a *router mode* and an automatic *memory fitter* during
2026. Between them they now do most of what `hearthd/src/state.rs` and `engine.rs` do by
hand, plus downloads, unload, SSE progress and per-model presets. The largest single
simplification available to Hearthscale is to delete supervisor code, not to add a runtime.

---

## 0. Where Hearthscale stands today (local source, verified)

`apps/inference/hearthd` is already a llama.cpp supervisor:

- `src/engine.rs` — pins `LLAMA_TAG = "b10453"`, downloads the release zips
  (`llama-b10453-bin-win-cuda-12.4-x64.zip` + `cudart-llama-bin-win-cuda-12.4-x64.zip`, or
  `llama-b10453-bin-win-vulkan-x64.zip`), checks sha256, unzips flat into
  `engines/llama-<tag>-<backend>/`, then spawns one `llama-server.exe` per resident model:
  `-m <gguf> -a <id> --host 127.0.0.1 --port <ephemeral> -c <ctx> -ngl 999 --jinja`,
  polling `GET /health` for up to 120 s.
- `src/sd.rs` — pins `SD_TAG = "master-820-de298c2"` of `leejet/stable-diffusion.cpp`, CUDA
  only, runs the CLI once per image (`-m -p -o -W -H --steps 20 --type f16`) and reads the
  PNG back. No resident process; `AppState::image_lock` serialises renders.
- `src/probe.rs` — `nvidia-smi --query-gpu=memory.total` gives CUDA plus real VRAM;
  anything else gives Vulkan with a hard-coded 8 GiB assumption.
- `src/state.rs` — `Slot { Cold | Downloading | Loading | Resident { proc, last_used, active } }`,
  `VRAM_RESERVE = 1 GiB`, `ensure_resident()` and `evict_to_fit()` doing LRU eviction over
  *declared* `vram_bytes`, refusing when every resident model has `active > 0`.
- `src/manifest.rs` — `Engine::{Llama, Sd}`; each model carries `contextLength`, `file`,
  `url`, `sha256`, `sizeBytes`, `vramBytes`, `toolCallFormat`.

Windows-only today. No macOS or Linux engine assets, no audio, no speech, no video.

---

## 1. Ollama

Licence MIT (V, GitHub API). Relevant to Hearthscale in two ways: as a *design reference*
for keep-alive and eviction, and as an *interop target* — a great many users already run it,
and reading its API costs nothing.

### 1.1 HTTP API (V — `ollama/docs/api.md`)

Base `http://127.0.0.1:11434`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/generate` | `model, prompt, suffix, images[], format, options, system, template, stream, raw, keep_alive, think` |
| POST | `/api/chat` | `model, messages[], tools[], think, format, options, stream, keep_alive` |
| POST | `/api/create` | build from `from` + `system`/`template`/`parameters`/`adapters` |
| GET | `/api/tags` | models on disk |
| POST | `/api/show` | modelfile, parameters, template, `details`, `model_info`, `capabilities` |
| POST | `/api/copy`, DELETE `/api/delete` | tag management |
| POST | `/api/pull`, `/api/push` | registry transfer, streams NDJSON progress |
| POST | `/api/embed` | `input` string or array gives `embeddings[][]` |
| GET | `/api/ps` | **running** models with `expires_at` and `size_vram` |
| HEAD/POST | `/api/blobs/:digest` | upload a blob before `create` |
| GET | `/api/version` | `{"version":"0.5.1"}` |

OpenAI-compatible surface at `/v1/chat/completions`, `/v1/completions`, `/v1/models`,
`/v1/embeddings`.

`/api/tags` item (V):

```json
{ "name":"llama3.2:latest","model":"llama3.2:latest",
  "modified_at":"2025-05-04T17:37:44.706015396-07:00",
  "size":2019393189,"digest":"a80c4f17...",
  "details":{"parent_model":"","format":"gguf","family":"llama",
             "families":["llama"],"parameter_size":"3.2B",
             "quantization_level":"Q4_K_M"} }
```

`/api/ps` item (V) — the residency view a third-party app polls:

```json
{ "name":"mistral:latest","model":"mistral:latest","size":5137025024,
  "digest":"2ae6f6dd...","details":{ },
  "expires_at":"2024-06-04T14:38:31.83753-07:00","size_vram":5137025024 }
```

`size` is the whole footprint, `size_vram` the GPU part; `size_vram < size` means partial
offload. `/api/pull` streams `{"status":"pulling manifest"}`, then
`{"status":"pulling <digest>","digest":"...","total":2142590208,"completed":241970}`, then
`{"status":"success"}`.

### 1.2 keep_alive and unload (V — docs.ollama.com/faq)

`keep_alive` accepts a duration string (`"10m"`, `"24h"`), seconds as a number (`3600`),
`0` to unload immediately after the response, or a negative value (`-1`) to pin for ever.
Global default `OLLAMA_KEEP_ALIVE=5m`; the request field wins. `ollama stop <model>` is the
CLI form. The idiom third-party apps use to free VRAM is a prompt-less body of
`{"model":"x","keep_alive":0}`; the same call with a long `keep_alive` preloads.

### 1.3 Scheduling and eviction (V — `ollama/server/sched.go`)

- `getRunner()` looks up `s.loaded[schedulerModelKey()]`; if a runner exists and
  `!runner.needsReload()` it is reused, otherwise the request queues on `pendingReqCh`.
- `processPending()` chooses load or evict and calls `load()`; `processCompleted()`
  decrements `runner.refCount` and at zero arms
  `expireTimer = time.AfterFunc(runner.sessionDuration, ...)` feeding `expiredCh`.
- `maxRunners` defaults to `defaultModelsPerGPU (=3) * max(len(gpus),1)`.
- `findRunnerToUnload()` sorts by `ByDurationAndName` — shortest `sessionDuration` first,
  then model path — preferring `refCount == 0` and falling back to a busy runner. It is
  *not* LRU. (I) hearthd's plain LRU over `last_used` is easier to explain and no worse.
- OOM path: one `reduceAutoNumCtxForLoadOOM()` retry guarded by `oomRetryAttempted`, then
  `evictAllAndWait()` and one final retry. `unloadAllRunners()` closes everything on exit.

### 1.4 Environment variables (V — `ollama/envconfig/config.go`, read 2026-09)

| Var | Default | Meaning |
|---|---|---|
| `OLLAMA_HOST` | `http://127.0.0.1:11434` | bind address |
| `OLLAMA_MODELS` | `$HOME/.ollama/models` | blob store |
| `OLLAMA_KEEP_ALIVE` | `5m` | residency after the last request |
| `OLLAMA_LOAD_TIMEOUT` | `5m` | give up on a stalled load |
| `OLLAMA_NUM_PARALLEL` | `1` | concurrent requests per model |
| `OLLAMA_MAX_LOADED_MODELS` | `0` (means 3/GPU) | concurrent models |
| `OLLAMA_MAX_QUEUE` | `512` | queued requests before 503 |
| `OLLAMA_FLASH_ATTENTION` | `false` | force flash attention |
| `OLLAMA_KV_CACHE_TYPE` | `f16` | `f16`, `q8_0` (half), `q4_0` (quarter) |
| `OLLAMA_CONTEXT_LENGTH` | `0` | auto 4k/32k/256k by VRAM |
| `OLLAMA_GPU_OVERHEAD` | `0` | bytes reserved per GPU |
| `OLLAMA_SCHED_SPREAD` | `false` | always split across all GPUs |
| `OLLAMA_ORIGINS` | localhost,127.0.0.1,0.0.0.0 | CORS |
| `OLLAMA_VULKAN`, `OLLAMA_IGPU_ENABLE` | `true` | backend gates |
| `OLLAMA_NO_CLOUD`, `OLLAMA_REMOTES`, `OLLAMA_AUTH` | false, `ollama.com`, false | cloud and auth |

Also passes through `CUDA_VISIBLE_DEVICES`, `HIP_VISIBLE_DEVICES`,
`ROCR_VISIBLE_DEVICES`, `GGML_VK_VISIBLE_DEVICES`, `HSA_OVERRIDE_GFX_VERSION`,
`HTTP(S)_PROXY`. Model store: macOS `~/.ollama/models`, Linux
`/usr/share/ollama/.ollama/models`, Windows `C:\Users\%username%\.ollama\models`.

### 1.5 VRAM fit and multi-GPU (V — FAQ)

A model loads whole onto one GPU when it fits; only when it exceeds every single GPU does
Ollama split it (`OLLAMA_SCHED_SPREAD=1` forces the split). `ollama ps` reports
`100% GPU`, `100% CPU` or a split such as `48%/52% CPU/GPU`. KV RAM scales as
`OLLAMA_NUM_PARALLEL * OLLAMA_CONTEXT_LENGTH`.

### 1.6 Registry and Modelfile (V — docs; structure corroborated by several write-ups)

`registry.ollama.ai` speaks the Docker/OCI distribution protocol:
`GET /v2/<namespace>/<model>/manifests/<tag>` returns a JSON manifest listing layers by
media type, sha256 digest and size (weights, tokenizer, template, system prompt,
parameters, licence). Blobs are content-addressed under `~/.ollama/models/blobs/sha256-…`,
manifests under `~/.ollama/models/manifests/registry.ollama.ai/library/<model>/<tag>`.
A Modelfile is the Docker-like build recipe: `FROM`, `PARAMETER k v`, `TEMPLATE`,
`SYSTEM`, `ADAPTER`, `LICENSE`, `MESSAGE`.

(I) Hearthscale does not need this. It already has a signed manifest with direct URLs and
sha256, which is simpler and does not tie the product to Ollama's namespace.

### 1.7 How third-party apps discover a running Ollama (V — several integrations)

The universal probe is `GET http://127.0.0.1:11434/api/tags` with a ~500 ms timeout. 200
means Ollama is up. Then `GET /api/version` to confirm the build, `GET /api/tags` for the
catalogue, `GET /api/ps` for what is hot, and traffic goes to `/v1/chat/completions` so the
app can reuse its OpenAI client. `GET /` returns the plain string `Ollama is running`.
Honour `OLLAMA_HOST` if set before falling back to the default port.

---

## 2. llama.cpp as the shipping target

Licence MIT (V). This is where the 2026 changes matter.

### 2.1 Prebuilt binaries, exact asset names (V — GitHub API, tag `b10816`, 2026-09-04)

Every `bXXXXX` tag publishes 27 assets:

```
llama-b10816-bin-win-cpu-x64.zip                18 MB
llama-b10816-bin-win-cpu-arm64.zip              12 MB
llama-b10816-bin-win-cuda-12.4-x64.zip         254 MB   + cudart-llama-bin-win-cuda-12.4-x64.zip 391 MB
llama-b10816-bin-win-cuda-13.3-x64.zip         150 MB   + cudart-llama-bin-win-cuda-13.3-x64.zip 391 MB
llama-b10816-bin-win-cuda-13.4-arm64.zip       143 MB   + cudart-…-13.4-arm64.zip 153 MB
llama-b10816-bin-win-vulkan-x64.zip             35 MB
llama-b10816-bin-win-rocm-10.0-x64.zip         244 MB
llama-b10816-bin-win-sycl-x64.zip              120 MB
llama-b10816-bin-win-openvino-2026.3.1-x64.zip  80 MB
llama-b10816-bin-win-opencl-adreno-arm64.zip    13 MB
llama-b10816-bin-macos-arm64.tar.gz             11 MB   (Metal built in)
llama-b10816-bin-macos-x64.tar.gz               11 MB
llama-b10816-bin-ubuntu-x64.tar.gz              17 MB
llama-b10816-bin-ubuntu-arm64.tar.gz            13 MB
llama-b10816-bin-ubuntu-vulkan-x64.tar.gz       34 MB
llama-b10816-bin-ubuntu-vulkan-arm64.tar.gz     28 MB
llama-b10816-bin-ubuntu-rocm-10.0-x64.tar.gz   218 MB
llama-b10816-bin-ubuntu-sycl-fp16-x64.tar.gz    54 MB   (and -fp32-)
llama-b10816-bin-ubuntu-openvino-…-x64.tar.gz  101 MB
llama-b10816-bin-ubuntu-s390x.tar.gz            15 MB
llama-b10816-bin-android-arm64.tar.gz           74 MB
llama-b10816-ui.tar.gz                           3 MB
llama-b10816-xcframework.zip                    87 MB
```

There is also a semver channel: tag `v0.4.0` (2026-09-04) whose only asset is
`nightly-tag.txt` containing `b10809` — a stable pointer at a vetted nightly (V). Pin the
semver tag, resolve it to a build number, then fetch assets from that build.

Gaps to plan for: **Windows arm64 has no Vulkan build**; macOS ships a single arm64 tarball
with Metal; ROCm is x64 only. CUDA is by far the biggest download (254 + 391 MB).

### 2.2 llama-server flags that matter (V — `tools/server/README.md`, master)

```
-c,  --ctx-size N              0 = from model metadata
-np, --parallel N              server slots, default -1 (auto)
-ngl, --gpu-layers N|auto|all  default: auto     (hearthd's "-ngl 999" is now redundant)
-fa, --flash-attn on|off|auto  default: auto
-ctk/-ctv, --cache-type-k/v    f32,f16,bf16,q8_0,q4_0,q4_1,iq4_nl,q5_0,q5_1  default f16
-fit,  --fit on|off            adjust unset args to fit device memory   DEFAULT ON
-fitt, --fit-target MiB,...    per-device margin for --fit, default 1024
-fitc, --fit-ctx N             minimum ctx --fit may choose, default 4096
-dev,  --device <d1,d2>        / --list-devices
-cram, --cache-ram N           prompt-cache size MiB, default 8192, -1 unlimited, 0 off
--cache-prompt (default on), --cache-reuse N, --slot-save-path PATH
-sps, --slot-prompt-similarity   default 0.10
-md, --spec-draft-model FNAME  + --spec-draft-n-max 3 / --spec-draft-n-min 0 / -hfd
-mm, --mmproj FILE, --mmproj-url, --mmproj-auto (on), -mmdev, --no-mmproj-offload
--embedding[s], --pooling {none,mean,cls,last,rank}, --rerank
--jinja (on), --chat-template, --reasoning-format, -rea/--reasoning, --reasoning-effort,
  --reasoning-budget
-hf <user>/<model>[:quant], -a/--alias, --host, --port, --api-key
--no-webui, --metrics, --props, --tools all|a,b, --mcp-servers-config FILE
--sleep-idle-seconds N         sleep on idle, default -1 (disabled)
--models-dir PATH, --models-preset PATH, --models-max 4, --no-models-autoload
-ncmoe/--n-cpu-moe N, --swa-full, -nkvo, --load-mode (replaces --no-mmap)
-b/--batch-size 2048, -ub/--ubatch-size 512, -t/--threads
```

Every flag has an `LLAMA_ARG_*` environment equivalent, which is convenient for a
supervisor that would rather not build long argv arrays.

### 2.3 llama-server endpoints (V)

Native: `GET /health`, `POST /completion`, `/tokenize`, `/detokenize`, `/apply-template`,
`/embedding`, `/embeddings`, `/reranking` (`/rerank`, `/v1/rerank`), `/infill`,
`GET|POST /props`, `GET /slots`, `POST /slots/{id}?action=save|restore|erase`,
`GET /metrics`, `GET|POST /lora-adapters`, `GET /tools`.

OpenAI: `/v1/models`, `/v1/completions`, `/v1/chat/completions`, `/v1/responses`,
`/v1/embeddings`, `/v1/chat/completions/control`, `/v1/{responses,chat/completions}/input_tokens`.
Anthropic: `/v1/messages`, `/v1/messages/count_tokens`.

`GET /props` shape (V): `{ "default_generation_settings": {"n_ctx":1024,"params":{…}},
"total_slots":1, "model_path":"…", "chat_template":"…", "modalities":{"vision":false},
"is_sleeping":false }`.

`POST /completion` returns `content`, `tokens`, `stop_type` (`none|eos|limit|word`),
`tokens_cached`, `tokens_evaluated`, `truncated`, and
`timings:{prompt_per_second, predicted_per_second}`.

### 2.4 Router mode — the important 2026 change (V)

Start `llama-server` with **no model** and it becomes a router that spawns and forwards to
per-model child instances. Model sources: the `LLAMA_CACHE` directory, `--models-dir`, or
an INI preset via `--models-preset`. `--models-max` (default 4) caps simultaneous models.

Router endpoints:

- `GET /models` — every known model with a status union:
  `{"value":"unloaded"}`, `{"value":"loading","args":[…]}`,
  `{"value":"loaded","args":[…]}`, `{"value":"sleeping","args":[…]}`,
  `{"value":"unloaded","args":[…],"failed":true,"exit_code":1}`,
  `{"value":"downloading","progress":{"https://…model.gguf":{"done":195963406,"total":219307424}}}`.
  Each entry also carries `path` and
  `architecture:{input_modalities:["text","image"],output_modalities:["text"]}`.
  `?reload=1` rescans the sources.
- `POST /models/load` `{"model":"…"}` → `{"success":true}`
- `POST /models/unload` `{"model":"…"}` (also cancels a download)
- `POST /models` `{"model":"…"}` — start a background download
- `DELETE /models?model=…` — delete a cached model
- `GET /models/sse` — events `model_status`, `download_progress`, `download_finished`,
  `download_failed`, `model_remove`, and `{"model":"*","event":"models_reload"}`.
  Loading progress reports `{"stages":["text_model","spec_model","mmproj_model"],
  "current":"text_model","value":0.5}`.

Routing: POST endpoints use the `"model"` field in the body; GET endpoints use the
`?model=` query parameter (URL-encoded). Autoload is on unless `--no-models-autoload`, and
can be overridden per request with `?autoload=true|false`.

Preset INI (V):

```ini
version = 1
[*]                       ; globals for every model
c = 8192
n-gpu-layers = 8
[ggml-org/MY-MODEL-GGUF:Q8_0]
chat-template = chatml
jinja = true
c = 4096
model-draft = /abs/path/draft.gguf
LLAMA_ARG_CACHE_RAM = 0
load-on-startup = true    ; preset-only
stop-timeout = 10         ; preset-only, seconds before SIGKILL after unload
[custom_model]
model = /abs/path/my-model-Q4_K_M.gguf
```

Precedence: command line > model section > `[*]`. Host, port, API key, HF repo and alias
are owned by the router and overwritten.

Multi-file model layout under `--models-dir`: one GGUF per file at the top level; a
subdirectory for multimodal (the projector file name must start with `mmproj`) or for
multi-shard (`…-00001-of-00006.gguf`).

### 2.5 Sleep on idle (V)

`--sleep-idle-seconds N` unloads the model and its KV cache from memory after N idle
seconds and reloads on the next task. It works in single-model and router mode.
`GET /health`, `/props`, `/models`, `/metrics` do not count as activity and do not wake the
model. `GET /props` reports `is_sleeping`. This is llama.cpp's `keep_alive`.

### 2.6 Automatic memory fitting (V — `tools/fit-params/README.md`)

`--fit` is **on by default**. `llama_params_fit` projects the memory a model will need,
compares it with free device memory, and adjusts any *unset* argument: it lowers `-c` (not
below `--fit-ctx`, default 4096), sets `-ngl`, and emits `-ot` regexes to overflow MoE
expert tensors to CPU. Sample output:

```
llama_params_fit_impl: projected to use 61807 MiB of device memory vs. 24077 MiB of free device memory
llama_params_fit_impl: context size reduced from 40960 to 4096 -> need 3456 MiB less memory in total
llama_params_fit_impl:   - CUDA0 (RTX 4090): 48 layers (34 overflowing), 19187 MiB used, 1199 MiB free
```

`llama-fit-params --model X.gguf` prints the fitted CLI arguments to stdout without
loading, so a supervisor can ask "what would this cost?" before committing. On exit the
server prints a `llama_memory_breakdown_print` table splitting `model / context / compute /
unaccounted` per device.

(I) This removes the need for hearthd's hand-written `vramBytes` in the manifest and for
`probe.rs`'s 8 GiB Vulkan guess. `--fit-target` is the same idea as `VRAM_RESERVE` and
defaults to the same 1024 MiB.

### 2.7 Multimodal — one runtime covers image, audio and video *input* (V — `docs/multimodal.md`)

`libmtmd` handles image, audio and video input in `llama-server` via
`/v1/chat/completions` content parts:

```json
{"type":"image_url","image_url":{"url":"data:image/png;base64,…"}}   // or http(s):// or file://
{"type":"input_audio","input_audio":{"data":"…"}}                     // mp3, wav, flac
{"type":"input_video","input_video":{"url":"file://…"}}               // needs ffmpeg on PATH
```

Local files need `--media-path` and the `file://` prefix. Ready GGUFs published by
`ggml-org`: vision — Gemma 3 / Gemma 4, SmolVLM(2), Pixtral 12B, Qwen2-VL, Qwen2.5-VL,
Mistral Small 3.1, InternVL 2.5/3, Llama 4 Scout, moondream2. Audio — Ultravox 0.5,
Voxtral-Mini-3B, **Qwen3-ASR-0.6B / 1.7B**. Mixed — Qwen2.5-Omni 3B/7B,
Qwen3-Omni-30B-A3B, Gemma 4 E2B/E4B.

(I) `Qwen3-ASR-*-GGUF` inside llama-server is a credible speech-to-text path that avoids a
second engine entirely. Worth a bake-off against whisper.cpp before committing to two
runtimes.

### 2.8 Built-in tools and MCP (V)

`--tools all` exposes local filesystem tools to the model; `--mcp-servers-config mcp.json`
loads Cursor-format `{"mcpServers":{"name":{"command":…,"args":[],"env":{},"cwd":…,
"timeout_ms":30000}}}` over stdio, exposing them as `<server>_<tool>`. CORS default
narrows to `localhost` once `--tools` or `--agent` is set. (I) Hearthscale has its own
connector and permission model, so this should stay **off** — it is a confinement bypass.

---

## 3. Apple silicon: MLX

MLX and mlx-lm are MIT (V, GitHub API; mlx 28.3k stars, mlx-lm 6.9k, both pushed
2026-09-04).

- Why it is faster: unified memory with zero-copy CPU/GPU tensor hand-off, and M5 GPU cores
  contain Neural Accelerators that MLX targets directly. Apple's own figures on
  Qwen3-14B-4bit: **4.06x faster time-to-first-token** and **1.19x faster generation** on M5
  against M4. llama.cpp's Metal backend cannot reach that hardware. (V — cited benchmark
  write-up)
- Measured: M4 Max, Qwen3.5-35B-A3B — MLX ~130 tok/s, raw llama.cpp Metal 89.4 tok/s,
  Ollama 43.5 tok/s. MoE models gain up to 3x, dense models 1.4–1.6x. **Prefill is MLX's
  weak spot**: 650-token prompts gave 13 tok/s against GGUF's 20 tok/s. (V — same source)
- **Ollama announced a switch to MLX on Apple silicon on 2026-03-30 (preview).** (V)
- Driving it from a non-Python process: either spawn `mlx_lm.server` (OpenAI-compatible,
  needs a Python environment) or bind the C API. Rust bindings over `mlx-c` exist —
  `mlx-rs` 0.25.3 (MIT/Apache-2.0), plus `mlxrs` and `apple-mlx`, all unofficial and
  aarch64-apple-darwin only.
- The same source's own recommendation: "llama.cpp remains a safer foundation for the short
  term"; the MLX API is still moving and Metal 4 issues affect newest hardware. (V)

(I) For Hearthscale: ship llama.cpp `bin-macos-arm64` at launch. MLX is a post-launch
performance slice, and shipping a Python runtime inside an Electron app to get
`mlx_lm.server` is a large step backwards in packaging.

---

## 4. Images: stable-diffusion.cpp

Licence **MIT** (V — `LICENSE`). Latest release `master-841-6b3edaa`, 2026-08-30 (V).

Prebuilt assets (V, exact names):

```
sd-master-6b3edaa-bin-win-cpu-x64.zip                          24 MB
sd-master-6b3edaa-bin-win-cuda12-x64.zip                      336 MB  + cudart-sd-bin-win-cu12-x64.zip 563 MB
sd-master-6b3edaa-bin-win-vulkan-x64.zip                       39 MB
sd-master-6b3edaa-bin-win-rocm-7.14.0-x64.zip                 198 MB
sd-master-6b3edaa-bin-Darwin-macOS-26.5.2-arm64.zip            50 MB
sd-master-6b3edaa-bin-Linux-Ubuntu-24.04-x86_64.zip            33 MB
sd-master-6b3edaa-bin-Linux-Ubuntu-24.04-x86_64-vulkan.zip     46 MB
sd-master-6b3edaa-bin-Linux-Ubuntu-24.04-x86_64-rocm-7.14.0.zip 264 MB
```

Note there is now a **macOS arm64 build and a Vulkan build**, so `sd.rs`'s "CUDA only" can
go away. The executable is `sd-cli` (hearthd's `sd*.exe` glob still matches), and
`examples/server/` builds an `sd-server` with an embedded web UI — a resident image server
is available if the one-shot CLI ever becomes the bottleneck.

Model families (V — README): SD1.x, SD2.x, SD-Turbo, SDXL, SDXL-Turbo, SD3/3.5,
FLUX.1-dev/schnell, Qwen-Image, Chroma, and **video**: Wan2.1/Wan2.2 (incl. Vace),
MiniMax-H3, LTX-2.3 and LTX-2.5 (added 2026-08-20). Weights load from `.ckpt`,
`.safetensors` or `.gguf`. Backends: CPU (AVX/AVX2/AVX512), CUDA, Vulkan, Metal, OpenCL,
SYCL. Features: img2img, inpainting, LoRA, ControlNet (SD1.5), PhotoMaker, ESRGAN
upscaling, VAE tiling, flash attention, LCM, samplers `Euler A / Euler / Heun / DPM2 /
DPM++ 2M / DPM++ 2M v2 / DPM++ 2S a / ER-SDE / LCM`, `--rng cuda|cpu`, and it embeds
generation parameters into the PNG as a webui-compatible text chunk.

Rust binding: `diffusion-rs` 0.1.20 (2026-06-16, ~11k downloads) — a high-level API over
stable-diffusion.cpp. (I) Low adoption; the child-process approach hearthd already uses is
lower risk.

---

## 5. Video in 2026

**There is one practical local video runtime and it is stable-diffusion.cpp** (V). It
gained Wan2.1/2.2 in 2025-09, MiniMax-H3 day-1 support 2026-08-04, LTX-2.3 2026-05-17 and
LTX-2.5 2026-08-20. Everything else in the space is ComfyUI plus Python.

Cost, from community benchmarks (V, but figures vary widely by setup):

- LTX-2 is a 19B diffusion transformer producing video **and audio** together; GGUF quants
  run on 8 GB VRAM. On strong consumer cards a 5-second clip can render in under 5 seconds;
  on a 3060/4060 Ti 12 GB an older LTX-Video at 768x512 took 7–9 minutes per 5-second clip.
- Wan 2.2: 1.3B needs 4–6 GB (GGUF), 5B TI2V 8–12 GB, 14B 6–24 GB (FP8). RTX 3090,
  Wan 2.2-Animate at 640x480, ~7 s/frame → 9–10 minutes for an 81-frame clip; 720p ~18
  s/frame → ~24 minutes. RTX 4080 Super 16 GB with FP8 + T5 offload at 720p: 2–4 minutes.
- Quant guidance: Q4_K_M at ≤12 GB, Q5_K_M at 16 GB.

(I) Video is minutes-long, needs the whole GPU, and has an enormous quality variance. If it
ships at all it must be a queued background job with a visible progress bar and a cancel,
never a chat-latency call. It reuses the `sd-cli` process model exactly.

---

## 6. Speech

### 6.1 Speech to text

**whisper.cpp** — MIT (V). Latest `v1.9.3` / build `b4938`, 2026-08-20. Prebuilt assets
(V): `whisper-bin-x64.zip` 8 MB, `whisper-bin-Win32.zip`, `whisper-blas-bin-x64.zip` 21 MB,
`whisper-cublas-11.8.0-bin-x64.zip` 270 MB, `whisper-cublas-12.4.0-bin-x64.zip` 671 MB,
`whisper-bin-ubuntu-x64.tar.gz` 9.5 MB, `whisper-bin-ubuntu-arm64.tar.gz` 4.6 MB,
`whisper-b4938-xcframework.zip` 54 MB. **No prebuilt macOS CLI or server** — macOS means
the xcframework or building from source. No Vulkan asset either.

`examples/server` gives a small HTTP server: `POST /inference` (multipart `file`,
`temperature`, `prompt`, `response_format`) and `POST /load`. It is **not**
OpenAI-compatible — no `/v1/audio/transcriptions` (V). Flags: `--port` (8080), `--host`
(127.0.0.1), `--model`, `--threads`, `--language`, `--diarize`, `--convert` (ffmpeg),
`--vad`, `--vad-model`. Silero VAD is built in. `examples/stream` does live microphone
streaming; `examples/vad-speech-segments` exposes segmentation alone. There is now a
`parakeet-cli` and `parakeet-quantize` — NVIDIA Parakeet CTC support, reported roughly 4x
faster than Whisper on CPU (V for the binaries' existence; the speed figure is a community
claim).

Rust: `whisper-rs` 0.16.0 (2026-03-12, 1.1M downloads) — in-process FFI, so no child
process and no missing macOS binary problem. `sherpa-rs` 0.6.8 wraps sherpa-onnx.

**Alternative**: `llama-server -hf ggml-org/Qwen3-ASR-0.6B-GGUF` gives transcription through
the same binary and the same router already in use (see §2.7). (I) If quality is adequate,
this removes a whole engine, its per-OS binaries and its download.

### 6.2 Text to speech

| Option | Licence | Notes |
|---|---|---|
| **Kokoro-82M** | Apache-2.0 (model weights) | ~82M params, ~327 MB, 54 voices, 8 languages; runs fast on CPU; widely called the 2026 quality/size sweet spot |
| **sherpa-onnx** | **Apache-2.0** (V, GitHub API) | the runtime: TTS, STT, VAD, diarization, speech enhancement; C API, prebuilt libraries for Windows/macOS/Linux/Android/iOS; runs Kokoro, Piper VITS and other VITS voices |
| **Piper** | **trap**: `rhasspy/piper` is MIT but archived (last push 2025-08-26); the maintained `OHF-Voice/piper1-gpl` is **GPL-3.0** (V) | smallest and fastest, most robotic |
| **llama.cpp `tools/tts`** | MIT | OuteTTS through the same binary; quality well behind Kokoro (I) |

(I) The clean answer is **Kokoro voices executed by sherpa-onnx**, both permissive, driven
from Rust through `sherpa-rs` 0.6.8 or the C API. Avoid linking `piper1-gpl` into a
proprietary desktop app; Piper *voice models* used through sherpa-onnx are fine, the GPL
attaches to the Piper code.

---

## 7. Rust crates and bindings (V — crates.io API, 2026-09-05)

| Crate | Version | Updated | Downloads | Use |
|---|---|---|---|---|
| `llama-cpp-2` | 0.1.156 | 2026-09-02 | 1.21M | in-process llama.cpp FFI |
| `whisper-rs` | 0.16.0 | 2026-03-12 | 1.10M | in-process whisper.cpp |
| `ort` | 2.0.0-rc.13 | 2026-07-28 | 17.5M | ONNX Runtime 1.28 wrapper |
| `candle-core` | 0.11.0 | 2026-06-26 | 7.68M | pure-Rust ML framework |
| `mistralrs` | 0.8.1 | 2026-04-02 | 185k | text/vision/speech/image engine, OpenAI server |
| `sherpa-rs` | 0.6.8 | 2025-10-05 | 85k | sherpa-onnx bindings (TTS/STT/VAD) |
| `diffusion-rs` | 0.1.20 | 2026-06-16 | 10.7k | stable-diffusion.cpp high-level API |
| `mlx-rs` | 0.25.3 | — | — | MLX via `mlx-c`, MIT/Apache-2.0, Apple silicon only |
| `hf-hub` | 1.0.0 | 2026-07-10 | 16.8M | Hugging Face downloads with resume |

(I) The in-process crates (`llama-cpp-2`, `whisper-rs`) buy a smaller install and lose the
crash isolation and per-model process boundary hearthd depends on today. A GPU OOM or a
driver fault kills the whole daemon instead of one model. Keep child processes.

---

## 8. Memory arithmetic — rules of thumb

**Weights.** The GGUF file size *is* the weight bytes. Use it directly; no estimation
needed. Bits per weight: Q4_K_M ≈ 4.8, Q5_K_M ≈ 5.7, Q6_K ≈ 6.6, Q8_0 ≈ 8.5, F16 = 16.
So GiB ≈ params(B) × bpw / 8. A 7B Q4_K_M is ~4.1 GiB, an 8B Q4_K_M ~4.6 GiB.

**KV cache** (the part that surprises people):

```
kv_bytes = 2 * n_layer * n_kv_head * head_dim * n_ctx * bytes_per_elem * n_parallel
```

The `2` is K and V. `bytes_per_elem` = 2 for f16, 1 for q8_0, ~0.5 for q4_0. GQA is what
makes this affordable — Llama 3 uses 8 KV heads for 64 query heads, an 8x cut.

Worked, Llama-3-8B (n_layer 32, n_kv_head 8, head_dim 128, f16):
`2 × 32 × 8 × 128 = 65 536` elements/token → **128 KiB/token**. At 8k ctx = **1 GiB**; at
32k = 4 GiB; at 128k = 16 GiB. With `-ctk q8_0 -ctv q8_0` halve it; that needs flash
attention on, or the cache is dequantised at every attention step and the win evaporates.
Llama-3-70B (n_layer 80, n_kv_head 8, head_dim 128) at bf16, 128k ctx ≈ 42.9 GiB.

**Compute buffers**: 200–600 MiB at `-b 2048 -ub 512`, roughly linear in `-ub` and `n_embd`.
**mmproj**: 200 MB – 1 GB extra when a vision or audio projector is loaded.
**Driver / context overhead**: 5–10 % on CUDA, plus whatever the compositor holds.

**Practical budget**:

```
need(model) ≈ file_bytes + kv_bytes(ctx, parallel, cache_type) + compute_buf + mmproj
fits        ⇔ Σ need(resident) + need(new) ≤ total_vram − reserve
reserve      = 1 GiB headless, 1.5–2 GiB when a browser or compositor shares the GPU
```

Two things beat this arithmetic in 2026, and both should replace it:
`llama-fit-params --model X.gguf` prints the real projection without loading, and
`llama_memory_breakdown_print` prints the real usage on exit.

**Unified memory (Apple)**: there is no separate VRAM. Metal's working-set limit is about
75 % of physical RAM by default (`iogpu.wired_limit_mb` moves it). Budget against total RAM
minus what the OS and Electron need, not against a GPU number.

**LRU state machine** (hearthd already implements the shape; the refinement is the
budget source):

```
Cold ──download──▶ Downloading ──ok──▶ Cold(present)
Cold(present) ──ensure_resident──▶ Loading ──healthy──▶ Resident{last_used, active}
Resident ──request──▶ active += 1 ; last_used = now
Resident ──response──▶ active -= 1
Resident ──idle > keep_alive OR evict_to_fit picks it (active == 0, min last_used)──▶ Cold
Resident ──all victims busy──▶ error "no VRAM: all resident models are busy"
```

Edge cases the planners must cover: a model larger than the whole budget (must be allowed
alone, with a partial CPU offload, not refused); a transient GPU consumer (image or video
render) that must evict *everything* for its duration; a load that OOMs anyway (retry once
with a smaller `-c`, then evict all and retry once — Ollama's exact ladder); a child that
dies mid-stream (mark Cold, fail the request, do not retry silently); and eviction while a
download is in flight.

---

## Recommendation for Hearthscale

- **Move to one `llama-server` in router mode and delete most of the supervisor.** Start a
  single child with `--models-dir <models> --models-preset hearthscale.ini --models-max N
  --sleep-idle-seconds <keep_alive> --host 127.0.0.1 --port <ephemeral> --api-key <secret>
  --no-webui`, and drive it with `GET /models`, `POST /models/load|unload`, `GET /models/sse`.
  That deletes `EngineProcess::spawn` per model, the port allocator, the health poll, the
  `Slot` state machine, the LRU arithmetic and the `vramBytes` manifest field, and it gets
  download progress, a sleeping state and per-model presets for free. hearthd keeps what
  only it can do: the signed manifest, sha256 verification, grants, iroh and the contract.
- **Trust `--fit`, delete `probe.rs`'s VRAM guess.** `-fit on` is the default and already
  reserves 1024 MiB, the same as `VRAM_RESERVE`. Use `-fitt` to raise the margin and
  `llama-fit-params` when the UI needs to say "this will not fit" before loading.
- **Ship one backend per platform, chosen at install**: Windows x64 → Vulkan (35 MB) by
  default, CUDA (254 + 391 MB) only when an NVIDIA GPU is detected and only as an opt-in
  download; macOS arm64 → `bin-macos-arm64` (11 MB, Metal); Linux x64 → Vulkan (34 MB) with
  CPU as the fallback. Pin the `vX.Y.Z` semver tag, resolve `nightly-tag.txt` to the build
  number, then fetch by exact asset name and sha256. Windows arm64 has no Vulkan build —
  fall back to `win-cpu-arm64`.
- **Keep `sd-cli` for images, and widen it beyond CUDA now that Vulkan and macOS arm64
  builds exist.** MIT, same download-and-verify code path, same one-shot process model, and
  the same binary is the only realistic local *video* runtime (Wan 2.2, LTX-2.5) if video
  is ever wanted — as a queued background job, never a chat call.
- **Try `ggml-org/Qwen3-ASR-*-GGUF` inside llama-server before adding whisper.cpp.** It
  removes an engine, its per-OS binaries and a download; whisper.cpp has no prebuilt macOS
  or Vulkan binary anyway. For text to speech use **Kokoro-82M (Apache-2.0) on sherpa-onnx
  (Apache-2.0)** through `sherpa-rs`, and do **not** link `OHF-Voice/piper1-gpl` (GPL-3.0).
- **Read a running Ollama, never depend on it.** A 500 ms `GET /api/tags` probe on
  `127.0.0.1:11434` (honouring `OLLAMA_HOST`), then `/api/tags` for the catalogue and
  `/v1/chat/completions` for traffic, lets existing users' models appear in Hearthscale for
  a few dozen lines. Keep `--tools` and `--mcp-servers-config` **off** in llama-server:
  Hearthscale's own permission model must be the only path to the filesystem.

## Open questions

- Does Hearthscale accept llama.cpp's *nightly* build cadence (a `vX.Y.Z` tag that merely
  points at a build number), or does it need its own vetted-build promotion process with a
  soak period before a pinned tag moves?
- Is the 391 MB CUDA runtime download acceptable at first launch for NVIDIA users, or does
  Vulkan-for-everyone (slower, one 35 MB download) become the shipped default, with CUDA an
  explicit "make it faster" choice?
- Should video generation exist in the product at all at launch? It is minutes per clip,
  needs the entire GPU, and would be the first feature where "local" is visibly worse than
  a cloud service.
- Are macOS users served adequately by llama.cpp Metal at launch, given MLX is 1.4–3x
  faster and Ollama moved to it in March 2026 — and is a later MLX engine worth the second
  runtime, or should Apple silicon simply wait for llama.cpp's Metal backend to catch up?
- Speech to text through an audio-input LLM (`Qwen3-ASR` in llama-server) or through a
  dedicated whisper.cpp engine: this is a quality judgement that needs a listening test on
  real recordings before the engine count is fixed.
- Does reading a user's existing Ollama library count as "local-first and private" in the
  product's own terms, or does surfacing another vendor's models blur the promise?

## Sources

- https://github.com/ollama/ollama/blob/main/docs/api.md
- https://docs.ollama.com/faq
- https://github.com/ollama/ollama/blob/main/envconfig/config.go
- https://github.com/ollama/ollama/blob/main/server/sched.go
- https://github.com/ggml-org/llama.cpp/releases (GitHub API, tag b10816, 2026-09-04)
- https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md
- https://github.com/ggml-org/llama.cpp/blob/master/tools/fit-params/README.md
- https://github.com/ggml-org/llama.cpp/blob/master/docs/multimodal.md
- https://manpages.debian.org/unstable/llama.cpp-tools/llama-server.1.en.html
- https://github.com/leejet/stable-diffusion.cpp (README, LICENSE, releases API)
- https://github.com/ggml-org/whisper.cpp (releases API, examples/server/README.md)
- https://github.com/k2-fsa/sherpa-onnx (Apache-2.0, GitHub API)
- https://github.com/OHF-Voice/piper1-gpl and https://github.com/rhasspy/piper (licence check)
- https://yage.ai/share/mlx-apple-silicon-en-20260331.html (MLX vs llama.cpp benchmarks)
- https://crates.io (llama-cpp-2, whisper-rs, ort, candle-core, mistralrs, sherpa-rs, diffusion-rs, hf-hub)
- https://willitrunai.com/blog/wan-2-2-vram-requirements and https://wan27.org/blog/wan-2-2-gguf-guide (video VRAM figures)
- https://localaimaster.com/blog/kokoro-tts-local-setup (Kokoro-82M)
