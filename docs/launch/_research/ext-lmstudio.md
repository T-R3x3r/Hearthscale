# LM Studio as the reference for local model management

Research digest for the Hearthscale launch plan. Compiled 2026-09-05.

Sources read directly:

- `github.com/lmstudio-ai/docs` — the site content for `lmstudio.ai/docs`, cloned at HEAD.
- `github.com/lmstudio-ai/lmstudio-js` — the TypeScript SDK. **MIT, Copyright (c) 2025 Element Labs Inc.**
- `github.com/lmstudio-ai/lms` — the CLI. **MIT, Copyright (c) 2024 LM Studio.**
- `lmstudio.ai/docs/...`, `lmstudio.ai/blog/0.4.0`.
- Hearthscale's own `apps/inference/hearthd/src/{engine,state,manifest,contract}.rs`, for the
  comparison in the recommendation.

**[verified]** marks a fact read from one of those sources. **[inferred]** marks my reading.

---

## 1. What LM Studio is, and its three shipping units

**[verified]** `lmstudio.ai/docs/app/basics/lmstudio-vs-llmster-vs-lms` splits the product into three:

| Unit | What it is | Licence |
|---|---|---|
| **LM Studio** | The Electron desktop app. Model discovery on Hugging Face, chat, RAG document upload, per-model settings, local server, MCP client. | Closed |
| **llmster** | "LM Studio's headless daemon — a standalone background service that can run without a GUI." For servers, headless GPU rigs, CI, boot-time autostart. | Closed |
| **lms** | The CLI. Ships with either the app or llmster and drives whichever backend runs. | **MIT** |

The 0.4.0 release post explains the split: the team "rearchitected our software to separate the GUI
from the core functionality". **[inferred]** LM Studio started as a GUI with a server bolted on and
has spent 0.4.x turning itself into a daemon with a GUI attached. Hearthscale already starts on the
correct side of that line, so the interesting content is the *settings surface* and the *lifecycle*,
not the architecture.

**Licence position.** The app and the engine host are proprietary. What we may copy is `lmstudio-js`
and `lms`, both MIT — copy freely, keep the copyright notice. The docs repo has no LICENSE file, so
treat the prose as not reusable; the schemas it documents are facts, and the same schemas exist in
MIT code anyway. Practical move: **read `lmstudio-js` for the exact names, types, defaults and
bounds, then re-implement in Rust.**

---

## 2. Model discovery and the download manager

**[verified]** `docs/app/basics/download-model`:

- The Discover tab is a Hugging Face search front end. Search by keyword (`llama`, `gemma`), by
  `user/model`, or by **pasting a full Hugging Face URL into the search bar**.
- `Cmd+2` / `Ctrl+2` jumps to Discover from anywhere.
- Each model offers several quantisations (`Q3_K_S`, `Q8`, …). The docs give users exactly one
  sentence of guidance: *"Choose a 4-bit option or higher if your machine is capable enough for
  running it."*
- Staff picks: `lms get` with **no argument "shows staff-picked recommendations"**, and there is a
  curated catalog at `https://lmstudio.ai/models` whose identifiers (`openai/gpt-oss-20b`,
  `ibm/granite-4-micro`) the download API accepts. So the curated set is a *namespace layered over*
  the raw Hugging Face index, not a separate store.

**[verified]** `docs/app/advanced/import-model` — the on-disk layout mirrors the Hugging Face path:

```
~/.lmstudio/models/
└── publisher/
    └── model/
        └── model-file.gguf
```

for example `~/.lmstudio/models/infra-ai/ocelot-v1/ocelot-v1-instruct-q4_0.gguf`.
`lms import <path/to/model.gguf>` adopts a GGUF downloaded elsewhere through an interactive prompt.
**[inferred]** Keeping the repo path as the directory path is what lets one string be both the local
key and the remote identifier. Cheap and worth copying.

### `lms get` — the CLI face of discovery **[verified]**

```
lms get [modelName]                      # omit the name for staff picks
lms get llama-3.1-8b@q4_k_m              # '@' selects a quantisation
lms get --mlx | --gguf                   # "If either '--mlx' or '--gguf' is set, only matching
                                         #  formats are shown; otherwise results match installed runtimes."
lms get -n, --limit <n>
lms get --always-show-all-results        # prompt even on an exact match
lms get -a, --always-show-download-options  # prompt for a quantisation even when auto-selected
```

The default behaviour is the interesting part: **search results are filtered by what runtimes you
actually have installed**, and an exact match auto-selects a quantisation without asking. The two
`--always-show-*` flags exist purely to turn that helpfulness off.

### Download API **[verified]**

`POST /api/v1/models/download`:

```jsonc
// request — catalog id
{ "model": "ibm/granite-4-micro" }
// request — raw Hugging Face repo, with an explicit quant
{ "model": "https://huggingface.co/lmstudio-community/gpt-oss-20b-GGUF",
  "quantization": "Q4_K_M" }        // quantization is only supported for HF links
```

```jsonc
// response
{ "job_id": "job_493c7c9ded",
  "status": "downloading",
  "total_size_bytes": 2279145003,
  "started_at": "2025-10-03T15:33:23.496Z" }
```

`status` ∈ `"downloading" | "paused" | "completed" | "failed" | "already_downloaded"`.
When `already_downloaded`, **`job_id`, `total_size_bytes` and `started_at` are all absent**. That
absence is the idempotency signal — no separate "is it there" call.

`GET /api/v1/models/download/status/:job_id`:

```jsonc
{ "job_id": "job_493c7c9ded",
  "status": "completed",
  "total_size_bytes": 2279145003,
  "downloaded_bytes": 2279145003,
  "started_at": "2025-10-03T15:33:23.496Z",
  "completed_at": "2025-10-03T15:43:12.102Z" }
```

While `downloading` it also carries `bytes_per_second` (number) and `estimated_completion`
(ISO 8601). **State machine:** `downloading → {paused, completed, failed}`, `paused` re-enterable.
Progress is pulled by the client; there is no push channel for downloads.

---

## 3. The model library and "loaded instances"

**[verified]** `GET /api/v1/models` returns downloaded models *and* their live instances in one
document. This single response is the whole "My Models plus what is loaded" view:

```jsonc
{
  "models": [
    {
      "type": "llm",                        // "llm" | "embedding"
      "publisher": "google",
      "key": "google/gemma-4-26b-a4b",      // the API handle
      "display_name": "Gemma 4 26B A4B",
      "architecture": "gemma4",             // absent for embedding models
      "quantization": { "name": "Q4_K_M", "bits_per_weight": 4 },
      "size_bytes": 17990911801,
      "params_string": "26B-A4B",
      "loaded_instances": [
        { "id": "google/gemma-4-26b-a4b",
          "config": { "context_length": 4096, "eval_batch_size": 512, "parallel": 4,
                      "flash_attention": true, "num_experts": 8,
                      "offload_kv_cache_to_gpu": true } }
      ],
      "max_context_length": 262144,
      "format": "gguf",                     // "gguf" | "mlx" | null
      "capabilities": {
        "vision": true,
        "trained_for_tool_use": true,
        "reasoning": { "allowed_options": ["off","on"], "default": "on" }
      },
      "description": null,
      "variants": ["google/gemma-4-26b-a4b@q4_k_m"],
      "selected_variant": "google/gemma-4-26b-a4b@q4_k_m"
    }
  ]
}
```

Four shapes worth copying:

1. **`loaded_instances` is an array.** One model can be loaded more than once with different configs.
   Each instance has its own `id`, and that id — not the model key — is what `unload` takes. Hearthscale
   currently has one slot per model id; if two apps ever want different context lengths for the same
   weights, this is the shape that admits it.
2. **`variants` / `selected_variant`** put "several quantisations of the same weights" on one library
   row, keyed `model@quant` (`google/gemma-4-26b-a4b@q4_k_m`). That is the right shape for a
   quantisation picker, and the same `@` syntax works in `lms get`.
3. **`capabilities.reasoning`** is a per-model enum with a default:
   `("off"|"on"|"low"|"medium"|"high")[]`. Capabilities are data on the model, not a hard-coded table.
4. `max_context_length` (what the model supports) is separate from the instance `context_length`
   (what was actually allocated).

**[verified]** The older `GET /api/v0/models` is flatter and adds `state`, `compatibility_type`, `arch`:

```jsonc
{ "id": "meta-llama-3.1-8b-instruct", "object": "model", "type": "llm",
  "publisher": "lmstudio-community", "arch": "llama", "compatibility_type": "gguf",
  "quantization": "Q4_K_M", "state": "not-loaded", "max_context_length": 131072 }
```

`type` there is `"llm" | "vlm" | "embeddings"`; `state` is `"loaded" | "not-loaded"`.

**[verified]** `lms ls` prints the library grouped by kind with PARAMS / ARCHITECTURE / SIZE columns
and a header line "You have 47 models, taking up 160.78 GB of disk space." Flags: `--llm`,
`--embedding`, `--detailed`, `--json`, `--host`. `lms ps` prints loaded models with Identifier, Type,
Path, Size, Architecture, plus `--json`.

---

## 4. Load settings — the complete list

**[verified]** Field names and types from
`lmstudio-js/packages/lms-shared-types/src/llm/LLMLoadModelConfig.ts`. Defaults and UI bounds from
`lmstudio-js/packages/lms-kv-config/src/schema.ts`, scope `llm.load`.

### Placement and memory

| Field | Type | Default | Notes |
|---|---|---|---|
| `autoFit` | boolean | `true` (per engine: `llm.load.llama.autoFit`, `llm.load.mlx.autoFit`) | Auto-choose context length and placement. **Mutually exclusive** with `contextLength`, `gpu.ratio`, `gpu.numCpuExpertLayersRatio`, `gpu.mainGpu`, `gpu.splitStrategy`, `gpuStrictVramCap` — the zod `superRefine` rejects the combination with "autoFit cannot be enabled with manual context, placement, or memory settings". |
| `autoFitMinContextLength` | int ≥ 0 | `0` | Floor that autofit may not go below. |
| `gpu.ratio` | `number 0..1 \| "max" \| "off"` | `"max"` | GPU offload. Note: a **ratio, not a layer count**, at the API boundary. The UI still calls it "GPU offload layers". |
| `gpu.numCpuExpertLayersRatio` | same | `"off"` | Force MoE expert blocks into CPU RAM whatever the offload ratio. |
| `gpu.mainGpu` | int | — | Index of the main GPU. |
| `gpu.splitStrategy` | `"evenly" \| "favorMainGpu"` | — | `@deprecated`: "We are currently working on an improved way to control split." |
| `gpu.disabledGpus` | int[] | — | Exclude GPUs by index. |
| `gpuStrictVramCap` | boolean | — | "detected system limits for VRAM will be strictly enforced… model offload will be capped to not exceed the available VRAM". |
| `keepModelInMemory` | boolean | `true` | Stop the model being swapped out of system RAM. |
| `tryMmap` | boolean | `true` | Memory-map the weights. "may reduce performance if the model is larger than available system RAM". |
| `tryDirectIO` | boolean | `false` | `O_DIRECT`, bypass the OS page cache. May be silently unavailable. |

### Context and batching

| Field | Type | Default |
|---|---|---|
| `contextLength` | int ≥ 1, flagged `machineDependent` | `2048` |
| `evalBatchSize` | int ≥ 1 | `2048` |
| `physicalBatchSize` | int ≥ 1, "clamped by the evaluation batch size" | `512` |
| `contextCheckpoints` | int ≥ 0, llama-server checkpoints per slot, 0 disables | `32` |
| `ropeFrequencyBase` | `number \| false` (checkbox + number in UI) | unchecked, `0` |
| `ropeFrequencyScale` | `number \| false` | unchecked, `0` |

### Attention and KV cache

| Field | Type | Default | Notes |
|---|---|---|---|
| `flashAttention` | boolean | `false` | |
| `offloadKVCacheToGpu` | boolean | `true` | Else the KV cache lives in RAM. |
| `useFp16ForKVCache` | boolean | `true` | |
| `useUnifiedKvCache` | boolean | `true`, experimental | Concurrent predictions share one KV cache to save memory. "Disabling this ensures each prediction can utilize the full context length, at the cost of using more memory." |
| `llamaKCacheQuantizationType` | `"f32"\|"f16"\|"q8_0"\|"q4_0"\|"q4_1"\|"iq4_nl"\|"q5_0"\|"q5_1" \| false` | unchecked, `f16`, experimental | |
| `llamaVCacheQuantizationType` | same | unchecked, `f16`, experimental, UI warning `config:llamaKvCacheQuantizationWarning` | **"Requires Flash Attention to be enabled to function properly."** The SDK states this twice. |
| `mlxKvCacheQuantization` | `{ enabled: bool, bits: 8\|6\|4\|3\|2, groupSize: 32\|64\|128, quantizedStart: int } \| false` | `{enabled:false, bits:8, groupSize:64, quantizedStart:5000}` | MLX has its own shape: a bit width, a group size, and a **token offset after which quantisation starts**. |
| `mlxDiskCache` | boolean | `true` | Persist reusable prompt states to disk. |

### CPU and concurrency

| Field | Type | Default | Notes |
|---|---|---|---|
| `llm.load.llama.cpuThreadPoolSize` | int ≥ 1 | `4` | Load-time thread pool. |
| `llm.prediction.llama.cpuThreads` | int ≥ 1 | `4` | Per-prediction thread count. LM Studio exposes CPU threads on **both** sides. |
| `maxParallelPredictions` (`llm.load.numParallelSessions`) | int 1..1023 | `4`, experimental | "The speed of each individual prediction may decrease with concurrency, but each prediction will start faster and higher total throughput can be achieved." Requires llama.cpp runtime ≥ v2.0.0 for continuous batching. |

### MoE, seed, template, escape hatch

| Field | Type | Default | Notes |
|---|---|---|---|
| `numExperts` | int | `0` | Active experts for MoE models. |
| `seed` | `number \| false` | unchecked, `-1` | A **load-time** seed; there is a second, prediction-time seed with the same shape. |
| `promptTemplate` | `LLMLoadPromptTemplate` (jinja) | a built-in `Instruct:/Human:/AI:` template | Overrides the chat template for llama-server runtimes. "applied per loaded model instance and require a reload to change". |
| `reasoningBudgetMessage` | string | `""` | Text inserted before the end-of-reasoning sequence when a reasoning budget runs out. |
| `llamaCppArgumentsOverride` | `{ enabled, disabledParameters: string[], overrideParameters: {key,value}[], excludeAllConfig: boolean }` | all off | The escape hatch: suppress LM Studio's generated llama.cpp arguments by exact key and append raw ones. "Custom parameters are appended in order without validation, deduplication, or shell parsing." |

### Load-time speculative decoding — the "predictive token" feature

**[verified]** LM Studio has **two generations** of this and both are live in the SDK.

New, load-time, flat fields on `LLMLoadModelConfig`, all `@experimental`:

| Field | Type | Default | Meaning |
|---|---|---|---|
| `speculativeDraftMtp` | boolean | `false` | Use multi-token-prediction heads bundled in the main model. No second model needed. |
| `speculativeDraftSimple` | boolean | `false` | llama.cpp "Draft Simple" with a separate draft model. |
| `speculativeDraftModel` | string | `""` | Model key of the draft model. |
| `speculativeDraftMaxTokens` | int ≥ 0 | `3` | |
| `speculativeDraftMinTokens` | int ≥ 0 | `0` | Minimum draft length to verify with the main model. |
| `speculativeDraftMinContinueProbability` | 0..1 | `0` | Keep drafting while the token probability stays at or above this. |

The KV schema also carries `draftDflashSidecar`, `draftDsparkSidecar` and `draftMtpSidecar` booleans
for sidecar drafter models, all `false`.

**Validation rules, quoted from `LLMLoadModelConfig.ts`:**

```
"speculativeDraftMtp and speculativeDraftSimple cannot both be enabled"
"speculativeDraftSimple requires a non-empty speculativeDraftModel"
"speculativeDraftModel requires an explicit supported draft type; use speculativeDraftSimple for Draft Simple"
"speculativeDraftMinTokens must be less than or equal to speculativeDraftMaxTokens"
```

**Resolution state machine** (`resolveLLMLoadSpeculativeDecodingConfig`):

```
mtp === true                      ->  { type: "draftMtp" }
simple === true                   ->  { type: "draftSimple", speculativeDraftModel }
mtp === false && simple === false  ->  { type: "off" }
both undefined                     ->  { type: "none" }   // unspecified, NOT the same as off
```

The `none` / `off` split matters: `none` means "use the model or runtime default", `off` means "the
user turned it off". A tri-state, not a boolean. `resolveEffective…` is a second, laxer resolver used
after config collapse, which tolerates a stale draft-model string when no draft type is active.

Prediction-time generation, still present under `llm.prediction.speculativeDecoding`: `draftModel`
(`""`), `minDraftLengthToConsider` (`0`, slider 0..10), `numReuseTokens` (`256`),
`minContinueDraftingProbability` (`0.75`), `maxTokensToDraft` (`16`, slider 10..30),
`numDraftTokensExact` (`2`, slider 1..10). Each of the five tuning fields carries

```ts
dependencies: [{ key: "llm.prediction.speculativeDecoding.draftModel",
                 condition: { type: "notEquals", value: "" } }]
```

so the **UI greys them out until a draft model is chosen**. That declarative dependency mechanism —
a field states which other field must hold which value before it is live — is itself worth copying,
and it is what makes a 60-setting panel navigable.

`docs/app/advanced/speculative-decoding` sells it as "up to 3x for larger models" and promises
*"You do not need to load the draft model yourself. Simply specifying its model key here is enough."*

---

## 5. Inference (prediction) settings — the complete list

**[verified]** `lms-kv-config/src/schema.ts`, scope `llm.prediction`. `checkboxNumeric` fields render
as a checkbox plus a number: "unchecked" means the parameter is not sent at all, which is different
from sending its default.

| Field | Bounds | Default |
|---|---|---|
| `temperature` | min 0, slider 0..1 step 0.01, shorthand `temp` | `0.8` |
| `topKSampling` | int −1..500 | `40` |
| `topPSampling` | checkboxNumeric 0..1 | checked, `0.95` |
| `minPSampling` | checkboxNumeric 0..1 | checked, `0.05` |
| `repeatPenalty` | checkboxNumeric, min −1, step 0.01 | checked, `1.1` |
| `maxPredictedTokens` | checkboxNumeric int ≥ 1 | unchecked, `1000` |
| `stopStrings` / `toolCallStopStrings` | string[] | `[]` |
| `contextOverflowPolicy` | `"stopAtLimit" \| "truncateMiddle" \| "rollingWindow"` | `"truncateMiddle"` |
| `structured` | structured-output setting | `{ type: "none" }` |
| `seed` | checkboxNumeric int ≥ −1 | unchecked, `-1` |
| `systemPrompt` | paragraph string | `""` |
| `logProbs` | checkboxNumeric int 0..100 | unchecked, `0` |
| `tools` / `toolChoice` / `toolNaming` | | `{type:"none"}` / `{type:"generic",mode:"auto"}` / `"removeSpecial"` |
| `promptTemplate` | manual or jinja | manual `Instruct:/Human:/AI:` |
| `contextPrefill` | context array | `[]` |
| `reasoning.enableThinking` | boolean, "Controls thinking for chat templates that support enable_thinking" | `true` |
| `reasoning.budgetTokens` | checkboxNumeric int ≥ 0 | unchecked, `1024` |
| `reasoning.parsing` | `{enabled, startString, endString}` | `{true, "<think>", "</think>"}` |
| `vision.userMaxImageDimensionPixels` | checkboxNumeric int | checked, `1024` |
| `vision.ignoreModelPreferredMaxImageDimension` | boolean | `false` |
| `llama.cpuThreads` | int ≥ 1 | `4` |
| `llama.frequencyPenalty` / `llama.presencePenalty` | checkboxNumeric | unchecked, `0.0` |
| `llama.xtcProbability` | checkboxNumeric 0..1 | unchecked, `0.5` |
| `llama.xtcThreshold` | checkboxNumeric, slider 0..0.5 | unchecked, `0.1` |
| `llama.mirostatSampling` | `{version, learningRate, targetEntropy}`, version 0 is off | `{0, 0.1, 5}` |
| `llama.tailFreeSampling` | checkboxNumeric 0..1 | unchecked, `0.95` |
| `llama.locallyTypicalSampling` | checkboxNumeric 0..1 | unchecked, `0.9` |
| `llama.logitBias` | array | `[]` |

**Context overflow policy** — quoted from `LLMPredictionConfigInput`:

- `stopAtLimit` — stop; `stopReason` becomes `contextLengthReached`.
- `truncateMiddle` — "Keep the system prompt and the first user message, truncate middle."
- `rollingWindow` — "Maintain a rolling window and truncate past messages."

**Stop reasons** seen across the API: `eosFound`, `maxPredictedTokensReached`, `stopStringFound`,
`toolCalls`, `contextLengthReached`.

**Structured output** **[verified]** is plain OpenAI `response_format`:

```jsonc
"response_format": { "type": "json_schema",
  "json_schema": { "name": "joke_response", "strict": "true",
    "schema": { "type": "object", "properties": { "joke": {"type":"string"} },
                "required": ["joke"] } } }
```

"The JSON object will be provided in `string` form in the typical response field,
`choices[0].message.content`, and will need to be parsed." In the SDK it is nicer — you pass a Zod
schema to `structured` and get a typed object back.

---

## 6. The local server

### OpenAI- and Anthropic-compatible layers **[verified]**

`http://localhost:1234/v1` — `GET /v1/models`, `POST /v1/chat/completions`, `POST /v1/completions`,
`POST /v1/embeddings`, `POST /v1/responses`. `/v1/responses` exists so OpenAI Codex works. There is
also an Anthropic-compatible Messages endpoint (`/docs/developer/anthropic-compat`).

### Native v1 REST API **[verified]** (LM Studio 0.4.0)

```
POST /api/v1/chat                                # stateful chats, MCP via API, streaming events
GET  /api/v1/models
POST /api/v1/models/load
POST /api/v1/models/unload
POST /api/v1/models/download
GET  /api/v1/models/download/status/:job_id
```

`POST /api/v1/models/load`:

```bash
curl http://localhost:1234/api/v1/models/load \
  -H "Authorization: Bearer $LM_API_TOKEN" -H "Content-Type: application/json" \
  -d '{"model":"openai/gpt-oss-20b","context_length":16384,"flash_attention":true,"echo_load_config":true}'
```

```jsonc
{ "type": "llm", "instance_id": "openai/gpt-oss-20b", "load_time_seconds": 9.099,
  "status": "loaded",
  "load_config": { "context_length": 16384, "eval_batch_size": 512, "flash_attention": true,
                   "offload_kv_cache_to_gpu": true, "num_experts": 4 } }
```

Two design points worth taking:

1. **The public REST surface is deliberately far smaller than the SDK surface.** Over HTTP only
   `context_length`, `eval_batch_size`, `flash_attention`, `num_experts` and
   `offload_kv_cache_to_gpu` are settable. RoPE, mmap, KV quantisation, speculative decoding and the
   llama.cpp argument override are app- and SDK-only. LM Studio chose a five-field public contract.
2. **`echo_load_config: true`** returns the *resolved* config, so a caller sees what autofit and the
   defaults actually produced. Cheap, and it removes a whole class of "why is it slow" questions.

`POST /api/v1/models/unload` takes `{ "instance_id": "…" }` and echoes it back. Stateful chat uses
`response_id` / `previous_response_id` so a client need not resend the transcript.

### v0 REST API **[verified]**

`GET /api/v0/models`, `GET /api/v0/models/{model}`, plus v0 chat/completions/embeddings. Its value
over the OpenAI layer is three extra blocks on every response:

```jsonc
"stats":      { "tokens_per_second": 51.43, "time_to_first_token": 0.111,
                "generation_time": 0.954, "stop_reason": "eosFound" },
"model_info": { "arch": "granite", "quant": "Q4_K_M", "format": "gguf", "context_length": 4096 },
"runtime":    { "name": "llama.cpp-mac-arm64-apple-metal-advsimd", "version": "1.3.0",
                "supported_formats": ["gguf"] }
```

That `runtime.name` shows the naming scheme in full:
`<engine>-<os>-<arch>-<vendor>-<accelerator>-<isa>`.

### Server settings **[verified]** (`docs/developer/core/server/settings`)

| Setting | Type | Meaning |
|---|---|---|
| Server Port | integer | default 1234 |
| Require Authentication | switch | Bearer token in `Authorization` |
| Serve on Local Network | switch | bind beyond loopback |
| Allow per-request MCPs | switch | ephemeral remote MCP servers supplied in the request; remote only |
| Allow calling servers from mcp.json | switch | **"requires 'Require Authentication' to be enabled"** |
| Enable CORS | switch | |
| Just in Time Model Loading | switch | |
| Auto Unload Unused JIT Models | switch | |
| Only Keep Last JIT Loaded Model | switch | |

---

## 7. JIT loading, idle TTL and auto-evict

**[verified]** `docs/developer/core/ttl-and-auto-evict` and `docs/developer/core/headless`:

- **JIT loading** `[Default: enabled]`. With JIT **on**, `/v1/models` returns *all downloaded* models
  and an inference call loads the named model. With JIT **off**, `/v1/models` returns *only loaded*
  models and you must load first. That is a neat, self-consistent rule: the model list advertises
  what you can reach in one call.
- **Idle TTL** `[Default: 60 minutes]`. "defines how long a model can stay loaded in memory without
  receiving any requests"; the timer **resets on every request**, and "a model is considered idle if
  it's not doing any work".
- **Auto-Evict** `[Default: enabled]`. "unloads previously JIT loaded models before loading new ones."

Quoted behaviour:

> **When Auto-Evict is ON** (default): at most `1` model is kept loaded in memory at a time (when
> loaded via JIT). Non-JIT loaded models are not affected.
> **When Auto-Evict is OFF**: switching models from an external app will keep previous models loaded
> in memory. Models will remain loaded until either their TTL expires or you manually unload them.

TTL is set three ways:

1. App default, Developer → Server Settings.
2. Per request, a top-level `ttl` in **seconds** on the chat payload:
   ```diff
   curl http://localhost:1234/api/v0/chat/completions -H "Content-Type: application/json" -d '{
       "model": "deepseek-r1-distill-qwen-7b",
   +   "ttl": 300,
       "messages": [ ... ] }'
   ```
3. `lms load <model> --ttl 3600`. **Important asymmetry:** "By default, models loaded with `lms load`
   do not have a TTL, and will remain loaded in memory until you manually unload them."

**[inferred]** The rule underneath is *provenance decides lifetime*: a model the user loaded on
purpose is permanent; a model an app caused to load is disposable. That is the single best idea in
this whole area, and it maps directly onto Hearthscale's "apps ask for models" design.

### Memory estimation before loading **[verified]**

```
$ lms load --estimate-only gpt-oss-120b
Model: openai/gpt-oss-120b
Estimated GPU Memory:   65.68 GB
Estimated Total Memory: 65.68 GB

Estimate: This model may be loaded based on your resource guardrails settings.
```

"Optional flags such as `--context-length` and `--gpu` are honored and reflected in the estimate. The
estimator accounts for factors like context length, flash attention, and whether the model is
vision-enabled." So the estimator is a **pure function of (model, load config, hardware)** exposed as
its own command, and there is a named concept of **resource guardrails** that turns the estimate into
a verdict. Hearthscale's `ManifestModel.vram_bytes` is a static, per-model version of the same idea.

---

## 8. Runtimes: packaged and updated apart from the app

**[verified]** `lms runtime` is a first-class CLI noun with six subcommands
(`ls`, `get`, `select`, `remove`, `update`, `survey`).

The data model, from `lms-shared-types/src/RuntimeEngine.ts` and `RuntimeCommon.ts`:

```ts
type ModelFormatName = "GGUF" | "MLX" | "GGML" | "PT" | "PTE";

interface RuntimeEngineInfo {
  name: string;                 // e.g. "llama.cpp-mac-arm64-apple-metal-advsimd"
  version: string;              // e.g. "1.3.0"  — independent of the app version
  engine: string;               // e.g. "llama.cpp"
  platform: string;
  cpu: { architecture: string; instructionSetExtensions?: string[] };
  gpu?: { make?: string; framework?: string };   // e.g. { make: "NVIDIA", framework: "CUDA" }
  supportedModelFormatNames: ModelFormatName[];
}

type SelectedRuntimeEngineMap = Map<ModelFormatName, { name: string; version: string }>;
```

So: **many engines may be installed at once; the user's choice is a map from model format to one
`name:version` engine.** Model format and runtime are matched by advertised capability, never
hard-wired. Engines cover llama.cpp on CPU, CUDA, Vulkan, ROCm and Metal, plus MLX on Apple silicon.
The whole surface is marked `@deprecated [DEP-LEGACY-RUNTIME-ENGINE]` and is moving to
`client.runtime.extensions` — **[inferred]** an "extension" model where a runtime is an installable
package rather than a built-in enum.

`lms runtime survey` inspects hardware and reports per-engine compatibility. Its status enum is a
usefully complete taxonomy of why an engine cannot run **[verified]**:

```
compatible | incompatibleAppVersion | incompatibleBackendVersion | invalidCpuArchitecture
| invalidCpuInstructionSetExtensions | cpuSurveyUnsuccessful | gpuSurveyUnsuccessful
| gpuRequiredButNoneFound | gpuTargetsRequiredButNoneSpecified | gpuDriverUnsupported
| noSupportedGpus | incompatiblePlatform | libraryOutdated | invalidLibraryVersionFormat
| missingLibraries | errorSurveyingHardware | errorCheckingCompatibility | unknown
```

GPU memory reads `dedicatedMemoryCapacityBytes`, falling back to `totalMemoryCapacityBytes` when the
dedicated figure is 0 — the integrated-GPU case.

---

## 9. Config packaging: model.yaml, presets, per-model defaults

**[verified]** LM Studio has three layers of saved configuration, and they are cleanly separated.

**`model.yaml`** (`modelyaml.org`, spec at `github.com/modelyaml/modelyaml`, marked `Draft`) is an
open standard describing "a model and all of its variants in a single portable file". Every model in
the LM Studio catalog is a model.yaml. Core fields:

```yaml
model: qwen/qwen3-8b                     # canonical publisher/model identifier
base:                                    # concrete weights this virtual model can resolve to
  - key: lmstudio-community/qwen3-8b-gguf
    sources: [{ type: huggingface, user: lmstudio-community, repo: Qwen3-8B-GGUF }]
  - key: lmstudio-community/qwen3-8b-mlx-4bit
    sources: [{ type: huggingface, user: lmstudio-community, repo: Qwen3-8B-MLX-4bit }]
metadataOverrides:                       # presentation only, no functional effect
  domain: llm
  architectures: [qwen3]
  compatibilityTypes: [gguf, safetensors]
  paramsStrings: ["8B"]
  minMemoryUsageBytes: 4600000000
  contextLengths: [40960]
  vision: false
  reasoning: true
  trainedForToolUse: true
config:                                  # baked-in defaults, addressed by KV key
  operation:
    fields:
      - { key: llm.prediction.topKSampling, value: 20 }
      - { key: llm.prediction.minPSampling, value: { checked: true, value: 0 } }
  load:
    fields:
      - { key: llm.load.contextLength, value: 42690 }
customFields:                            # model-specific switches wired into the jinja template
  - key: enableThinking
    displayName: Enable Thinking
    type: boolean
    defaultValue: true
    effects: [{ type: setJinjaVariable, variable: enable_thinking }]
```

Three things stand out. **One,** `base` makes the model an abstraction over several concrete
downloads, so GGUF and MLX are variants of one catalog entry. **Two,** `config` addresses settings by
their fully-qualified KV key (`llm.prediction.topKSampling`), which is exactly the schema in
§4 and §5 — one namespace serves the UI, the SDK, the presets and the manifests.
**Three,** `customFields` lets a model publish its *own* switch, declared with a `displayName` and an
effect (`setJinjaVariable`), so per-model quirks do not need app code.

**Presets** are JSON files in `~/.lmstudio/config-presets` (`%USERPROFILE%\.lmstudio\config-presets`
on Windows). They bundle a system prompt with "every parameter under the Advanced Configuration
sidebar". Importable from file or URL, publishable to the LM Studio Hub, with `pull` / `push`
revision commands. **Load parameters are deliberately excluded from the preset format** — the docs
say so and redirect to per-model defaults.

**Per-model defaults** live behind a gear icon in My Models and are pure *load* settings. "When the
model is loaded anywhere in the app (including through `lms load`) these settings will be used." The
suggested reasons are exactly three: a particular GPU offload, a particular context size, and whether
to use flash attention. When you change load settings in the loader you get an explicit "save as this
model's defaults" action.

**[inferred]** The separation is: **prediction settings travel with the task (presets); load settings
travel with the model (per-model defaults); both travel with the catalog entry (model.yaml).**
Copying that three-way split would save Hearthscale a lot of argument later.

---

## 10. Headless daemon and the CLI

**[verified]** Install: `curl -fsSL https://lmstudio.ai/install.sh | bash` (Linux/macOS) or
`irm https://lmstudio.ai/install.ps1 | iex` (Windows). Binaries land in `~/.lmstudio/bin/`.

```
lms daemon up      # starts llmster, prints the PID; reports status if already running
lms daemon down
lms daemon status
lms daemon update [--beta]
```

`--json` gives `{ "status": "running", "pid": 26754, "isDaemon": true, "version": "0.4.4+1" }` or
`{ "status": "not-running" }`. Note `daemon update` is documented as **stop → update → start**, not
hot-swap.

The recommended Linux service is a `Type=oneshot RemainAfterExit=yes` unit **[verified]**:

```ini
ExecStartPre=/home/USER/.lmstudio/bin/lms daemon up
ExecStartPre=/home/USER/.lmstudio/bin/lms load openai/gpt-oss-20b --yes
ExecStart=/home/USER/.lmstudio/bin/lms server start
ExecStop=/home/USER/.lmstudio/bin/lms daemon down
```

with the note that you can drop the `lms load` line and rely on JIT instead. On a GUI machine the
alternative is "run the LLM server on login": closing the window minimises to the tray and the server
keeps running, restoring the last server state.

`lms load` flags **[verified]**: `[path]`, `--ttl <seconds>`, `--gpu <0-1|off|max>`,
`--context-length <n>`, `--identifier <name>` ("refer to this model by the identifier in subsequent
commands and API calls"), `--estimate-only`, `--host <host>`, plus the speculative-decoding flags
(`--speculative-draft-mtp`, `--speculative-draft-simple`, `--speculative-draft-model`,
`--speculative-draft-{max,min}-tokens`, `--speculative-draft-min-continue-probability`) whose
cross-validation mirrors the SDK rules exactly. `lms unload [model] [--all] [--host]`.

**`--host` is on almost every command** (`ls`, `ps`, `load`, `unload`), so the CLI is a client of a
possibly-remote daemon by default, not a local tool.

---

## 11. LM Link — the "connected surfaces" concept

**[verified]** LM Studio's answer to multi-device is **LM Link**, with its own docs section, an
in-app icon above the Settings gear, and a CLI namespace:

```
lms link enable | disable | status | set-device-name | set-preferred-device
```

The mechanics, quoted: "you can use a model loaded on a remote device as if it were loaded locally —
from any machine on the same link… Requests to `localhost` still work as normal. LM Studio internally
uses the model on the remote device as if it were loaded locally. For models present on multiple
devices, the REST API will use the model on the **preferred device**." The preferred-device setting is
per-machine: each device chooses which remote machine it prefers. A link is auto-provisioned on first
use, but **log-in is required** "in order to associate devices to users to facilitate discovery".

There is no formal "connected surfaces" registry for *client apps*. Instead LM Studio ships:

- `/docs/integrations` pages for **Claude Code, Codex, Hermes, OpenClaw** and remote MCP servers —
  per-client setup guides, not a protocol.
- An **"Add to LM Studio" deeplink button** (`/docs/app/mcp/deeplink`) that third-party sites embed to
  install an MCP server in one click.
- Server-side switches that gate what a connected client may reach: per-request MCPs, mcp.json access
  (auth required), CORS, local-network binding.

**[inferred]** Client trust in LM Studio is coarse: one bearer token, three global switches. There is
no per-client identity or per-client grant. Hearthscale already has finer-grained grants
(`hearthd/src/grants.rs`), so this is an area where we are ahead and should not copy down.

---

## 12. Where Hearthscale stands today (read from the repo)

**[verified]** from `apps/inference/hearthd/src`:

- `engine.rs` pins one llama.cpp release (`LLAMA_TAG = "b10453"`), downloads the CUDA or Vulkan zip
  with a SHA-256 check, unzips flat, and spawns **one `llama-server` child per resident model** on a
  loopback ephemeral port, waiting on `/health`. Fixed args:
  `-m <gguf> -a <id> --host 127.0.0.1 --port <p> -c <context_length> -ngl 999 --jinja`.
- `manifest.rs` — a compile-time embedded curated bundle. `ManifestModel` has
  `id, name, role, engine, tool_call_format, context_length, file, url, sha256, size_bytes, vram_bytes`.
  Plugins may declare extra models and cloud providers.
- `state.rs` — `Slot` is `Cold | Downloading | Loading | Resident { proc, last_used, active }`;
  `ensure_resident` is JIT loading; `evict_to_fit` evicts idle residents **least-recently-used first**
  until the new model fits under a VRAM budget with a 1 GiB `VRAM_RESERVE`.
- `contract.rs` — `ModelInfo { id, name, role, toolCallFormat, contextLength, location? }`,
  `ModelLoadState { Cold, Loading, Resident }`, `DownloadProgress { modelId, receivedBytes, totalBytes }`.
- `server.rs` — `/control/{bundle,models,downloads,health,load,evict,pull}` plus
  `/v1/models`, `/v1/chat/completions`, `/v1/images/generations`. Chat is proxied straight to
  llama-server, so sampling parameters already pass through untouched.

The gaps against LM Studio, in order of how much they cost: **no per-model or per-request load
config** (context length is manifest-fixed, offload is always `-ngl 999`); **no idle TTL sweeper**
(eviction happens only under memory pressure, so a model loaded once holds VRAM until something else
needs it); **no resolved-config echo**; **no memory estimate before loading**; **no flash attention or
KV-cache quantisation**, which is what buys long context on a 8–12 GB card.

---

## Recommendation for Hearthscale

- **Add an idle TTL sweeper before anything else, and make lifetime follow provenance.** Copy the LM
  Studio rule verbatim: a model an app caused to load gets a default TTL (LM Studio uses 60 minutes;
  a desktop client should be far shorter, 5–15 minutes) with the timer reset on every request; a model
  the user pinned in the UI has no TTL. `state.rs` already stores `last_used` and `active` on
  `Slot::Resident`, so this is a periodic task plus one `ttl: Option<Duration>` field — a day's work
  that stops hearthd sitting on VRAM forever.

- **Expose exactly five load settings first, and no more: `context_length`, `gpu_offload`
  (`0..1 | "off" | "max"`), `flash_attention`, `offload_kv_cache_to_gpu`, `eval_batch_size`.** This is
  precisely LM Studio's public REST contract, chosen after years of support load. Put them on
  `/control/load` and on `ManifestModel` as per-model defaults, resolved default → per-model → request.
  Return the resolved config in the load response, LM Studio's `echo_load_config` — it is three lines
  and it answers "why is this slow" without a log dive.

- **Second wave, gated behind an "advanced" disclosure: `k_cache_quant` / `v_cache_quant`
  (`f16|q8_0|q5_1|q5_0|q4_1|q4_0|iq4_nl` or off), `cpu_threads`, `keep_model_in_memory`, `try_mmap`,
  `seed`, `max_parallel_predictions`.** Ship the V-cache-requires-flash-attention constraint as a real
  validation error, not a note — LM Studio states it twice in prose and it still bites people. Copy
  the declarative `dependencies: [{ key, condition }]` idea so a disabled field explains itself.

- **Defer speculative decoding and RoPE.** Speculative decoding is a tri-state
  (`none | off | draftMtp | draftSimple`) with five tuning knobs, four cross-field validation rules
  and a second model to download and keep resident. LM Studio still marks the whole thing
  `@experimental`. RoPE base and scale are, in LM Studio's own UI, unchecked by default and hidden.
  Neither belongs in a first launch.

- **Split saved config three ways, now, while it is cheap: prediction settings travel with the task,
  load settings travel with the model, and both may be baked into the catalog entry.** LM Studio
  reached this by removing load parameters from its preset format after the fact. Hearthscale's
  `manifest.json` is already the catalog entry; give it an optional `defaults: { load: {...} }` block
  and keep sampling out of it.

- **Make the engine a versioned, capability-declaring artefact rather than a pinned constant.**
  `engine.rs` hard-codes `LLAMA_TAG = "b10453"` and a `Backend` enum. Move to LM Studio's shape:
  an installed engine record `{ name, version, engine, platform, cpu{arch, isa[]}, gpu{make, framework},
  supported_formats[] }` plus a selection map from model format to `name:version`. That is what lets a
  llama.cpp update ship without an app update, and it is the seam that image models (`Engine::Sd`) and
  any future MLX or ONNX runtime will need anyway.

## Open questions

- **Does Hearthscale offer Hugging Face search at all, or only the curated bundle?** LM Studio's
  answer is "both, with the curated catalog as a namespace over Hugging Face". Choosing curated-only
  is defensible for a local-first consumer product and removes the quantisation-choice problem
  entirely — but it makes every new model a Hearthscale release.
- **How much of the settings surface should a user ever see?** LM Studio exposes roughly sixty knobs
  and mitigates it with an advanced-disclosure toggle, per-field dependencies and experimental flags.
  The alternative is to expose none and derive everything from a hardware survey. This is a product
  positioning call, not an engineering one.
- **What is the default idle TTL, and is a pinned model a user-visible concept?** LM Studio's 60
  minutes suits a developer server. A desktop client that shares a GPU with games and video calls
  probably wants minutes — and if so, does the UI need an explicit pin, or does "the model the current
  chat uses" pin itself?
- **Do we want more than one loaded instance per model?** LM Studio's `loaded_instances` array plus
  `--identifier` allows it. Hearthscale's one-slot-per-id design is simpler and probably right, but
  the decision should be made deliberately, because it is expensive to add later.
- **Is per-app model config in scope?** Hearthscale has grants per app; LM Studio has one global
  bearer token. If an app can ask for a specific context length or sampling profile, that is a new
  permission surface and needs a product answer about who wins when two apps disagree.
- **Do we follow LM Studio into a model manifest standard (`model.yaml` / `modelyaml.org`), or keep
  our own `manifest.json`?** Adopting it would let Hearthscale consume the LM Studio catalog for free;
  it also imports a Draft-status third-party spec into our data model.
