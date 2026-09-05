# 01 — Inference engine and models

Date: 2026-09-05. Category owner: the inference plane — `hearthd`, its dashboard,
and the TypeScript client `hearthp` uses to reach it.

---

## The ask

> inference client wire up plus ollama and lmstudio support (big ticket), general wire up of model downloads (also not text models!), all the settings that LM studio has for models

> hearthd is a separate button which brings up that settings menu for a list to explore models to download form hugginface, a model libary of downloaded models, loaded instances, the local model api, local model defaults, runtime - basically all copied from lmstudio code, maybe we can have a look at what ollame is doing here too, i want mlx support too and all other known techniques to speed up local inference, i think there is some predictive token thing so maybe need to look into that at that point. also in this settings menu should be the connected Surfaces that consume the models and likewise in the desktop client it should show where it is getting that compute from basically.

> the inference client needs to support text, image, video, voice and all other kinds of models, it needs to ship with their binaries to run these

> have the inference client dynamically load and unload models across different types so that the compute is never overloaded based on the user needs, this may be a long term project

> copy idea from bionic that allows settings a vison model for text only primary models.

> voice mode! local voice mode (where should i live? hearthd or hearthp?)

---

## Where we stand

Sources for this section: `_research/codebase-hearthd.md`,
`_research/codebase-providers-agent.md`, `_research/codebase-canon-digest.md`,
`_research/codebase-desktop-shell.md`. File and line references were re-checked
against the tree at `f7fbde2`.

### The daemon

`hearthd` is a llama.cpp supervisor with two engines and three models.

| Piece | File | What it does today |
| --- | --- | --- |
| Catalog | `manifest.rs:43-45` | `include_str!("../manifest.json")` — the model set is compiled into the binary. Three rows: `qwen3-4b` (chat), `qwen3-0.6b` (utility), `sd15` (image). |
| Engines | `engine.rs:16`, `sd.rs:14` | `LLAMA_TAG = "b10453"` and `SD_TAG = "master-820-de298c2"`, pinned as GitHub release zips with sha256, downloaded on first run into `engines\llama-b10453-<backend>\`. Nothing ships in an installer; `tauri.conf.json` has `bundle.active: false`. |
| Spawn | `engine.rs:105-148` | One `llama-server.exe` child per resident model: `-m <gguf> -a <id> --host 127.0.0.1 --port <free> -c <ctx> -ngl 999 --jinja`, stdout and stderr to `Stdio::null()`, health polled 600 × 200 ms. |
| Residency | `state.rs:19-28, 153-256` | `Slot { Cold, Downloading, Loading, Resident { proc, last_used, active } }`; `evict_to_fit` sums the hand-written `vram_bytes` of resident slots against `probe.vram_bytes - 1 GiB` and evicts least-recently-used idle slots. |
| Probe | `probe.rs:20-42` | `nvidia-smi` gives CUDA and real VRAM; anything else gives Vulkan and **an assumed 8 GiB**. |
| Images | `sd.rs:49-52, 73-114` | CUDA-only, skipped with a warning on other backends; a transient `sd*.exe` per request, `--steps 20 --type f16`, 512×512 default, one PNG through `%TEMP%\hearthscale-<pid>.png`. |
| Routes | `server.rs:18-53` | Contract router (`/hello`, `/control/{bundle,models,downloads,health,endpoint,load,evict,pull,provider/key}`, `/v1/{models,chat/completions,images/generations}`) served on loopback **and to every granted iroh peer**; a local router (`/local/*`) on loopback only. |
| Transport | `iroh_srv.rs`, `grants.rs` | iroh endpoint, ALPN `hearthscale/contract/0`, standing grants by endpoint id, a native consent dialog in the Tauri shell. |

The whole daemon is Windows-only: `.exe` names, `%LOCALAPPDATA%` with `expect`,
`nvidia-smi`, `COMPUTERNAME`, win-x64-only asset tables.

### The client

`packages/platform/src/inference.ts` holds the only implementation of the two
seams in `packages/agent/src/types.ts:18-28`:

- `LoopbackProvider` (30-138) — `POST /hello`, `POST /v1/chat/completions` with
  `stream: true`, SSE parsing, tool-call fragment assembly, a 60 s idle
  deadline (`IDLE_DEADLINE_MS`, line 28).
- `InferencePlane` (152-201) — `providerId = 'hearthd:loopback'`, a **constant**;
  `ensure()` fetches `GET /control/bundle` once, takes the first `role === 'chat'`
  model and the first `role === 'utility'` model, and **caches forever**;
  `contextTokens = Number(process.env.HEARTHSCALE_CTX) || chat.contextLength`.

`packages/platform/src/server.ts:280-318` relays `GET /inference/health|models|usage`
and the two `/v1` routes. `GET /inference/usage` relays to `/control/usage`,
which `hearthd` does not serve.

The desktop renderer bypasses all of it: `Shell.tsx:322-327` fetches
`http://127.0.0.1:7283/control/bundle` directly, with no auth, and builds the
model chip from that. `settings/pages/Providers.tsx` is 29 read-only lines.

### The defects that bind this plan

Numbered from the two codebase digests; each is repaired by a named slice below.

1. **Per-turn disclosure is wrong for anything but the local engine.** Every
   `assistant` entry records `hearthd:loopback` whatever model ran
   (`server.ts:1776, 1830, 1859`), contradicting `PLATFORM.md` §5.2 and §10.
2. **Context budgets use the wrong window.** Always the first chat model's
   catalog claim, never the resolved model's, never the engine's effective
   value (`inference.ts:184`), against §10's explicit sentence.
3. **Overflow is detected by matching prose** — `/context size|exceed_context/i`
   (`server.ts:1813`) — against §10's "a structured code … never a match on the
   upstream's prose".
4. **Tool calls ending with `finish_reason: 'stop'` are dropped**
   (`inference.ts:219-221` with `loop.ts:128`). Today's engine happens to say
   `tool_calls`; Ollama, LM Studio and several cloud upstreams do not always.
5. **The management plane is open to any web page.** `CorsLayer::permissive()`
   over the merged router (`daemon.rs:31-34`) with no token: a page in the
   user's browser can call `POST /local/quit`, `POST /control/evict`,
   `POST /control/provider/key`.
6. **A granted iroh peer can administer the host** — `load`, `evict`, `pull`
   (a multi-GB download) and a keychain write are on the shared router,
   contradicting the local router's own comment and §2 rule 1.
7. **Two cold loads can overcommit VRAM** (`state.rs:223-227` counts only
   `Resident`), and `POST /control/evict` kills a model mid-stream
   (`state.rs:267-277` ignores `active`).
8. **No idle unload, no push events.** `model/residency` (§10) has no emitter
   anywhere; the dashboard polls seven routes every 2 s and the tray every 3 s.
9. **A failed first-run download wedges the UI forever** (`daemon.rs:118` leaves
   the slot `Downloading`), while `pull` handles the same case correctly.
10. **7.4 GB downloads at first start with no consent, no disk check, no pause,
    no cancel and no delete**; on a Vulkan machine the 4.27 GB image model can
    never be used.
11. **`model/residency`, `usage`, `/control/usage`, `ModelStatus.progress`,
    `AppModel`, `AppProvider`, `ctx.models`, `toolCallFormat` and the hearthd
    plugin scan are all declared and unreachable** — dead contract surface under
    rule 2. `model/residency` is worse than unreachable: `PlatformEvent`
    (`packages/contract/src/platform.ts:400-437`) has no such frame at all, so
    the §10 sentence describes an event no type admits. `ctx.models` is declared
    at `packages/app-sdk/src/index.ts:190-194` with no handler in
    `packages/platform/host/app-host.cjs`. `toolCallFormat` has two declarations
    (`contract/src/control.ts:40`, `contract/src/app.ts:115`) and no reader.
    D13 and D14 name the repair for each, and the slice that lands it.
12. **Orphaned children.** Engine processes die only through `Drop`; a hard kill
    leaves `llama-server.exe` holding VRAM. §3.3 requires a recorded pid swept
    at the next start.
13. **Logging is stdout only**, and the shipped shell is built with
    `windows_subsystem = "windows"`, so it logs nowhere. §3.4 requires one
    rotating log under the data root.
14. **Two invented defaults hide a missing engine.** `apps.ts:745` composes the
    prompt against `.catch(() => 16_384)` and `Shell.tsx:531` ends `?? 16384`.
    With no engine reachable, `hearthp` still builds a prompt against a window
    no engine agreed to, and the composer still draws a ring. Rule 3 forbids an
    invented default that hides a missing input.
15. **The composer's context ring is a character count.** `ChatView.tsx:1554`
    divides `JSON.stringify(messages).length` by four against
    `props.contextTokens`. Nothing in the product has ever read the engine's
    `prompt_tokens`, which §15 rule 10 asks for.

### What canon already decides

`hearthd` owns "models, engines, downloads, residency" (§1). Inference and
action are separate: "`hearthd` never executes a tool" (§2 rule 1). Apps reach
models through `ctx.models` and nothing else; "there is no provider
registration API" (§10). Role resolution is the core's, "the residency plan and
the prompt cache are `hearthd`'s" (§10). Voice is a v0.5 capability with the
`parts` shape reserved (§10, §5.2). A model-only capability raises no consent
card (§7.9). Reference machines, tier-bundle contents, embeddings, autostart
defaults and the server app's UI stack are open (§14). `SOMEDAY.md` holds MLX,
datacenter engines, a 1–4B tier and "detecting and tunneling existing runtimes
(Ollama, LM Studio)".

---

## What we copy, and from whom

| Source | Licence | What we copy | What we do not |
| --- | --- | --- | --- |
| **llama.cpp** (`ggml-org/llama.cpp`) | MIT | The engine binaries themselves, and — new since `hearthd` was written — **router mode** (`--models-dir`, `--models-preset`, `--models-max`, `--no-models-autoload`, `GET /models`, `POST /models/load\|unload`, `GET /models/sse`), **`--fit`** automatic memory fitting (on by default, 1024 MiB margin), **`llama-fit-params`** as a pre-load estimator, `--cache-ram`, and the `libmtmd` multimodal content parts. | `--tools` and `--mcp-servers-config`: a filesystem path that bypasses our permission model. Both stay off. `--sleep-idle-seconds`: the engine's idle sleep knows nothing about provenance or pinning, and two unload mechanisms for one job is one too many — D3's sweeper is the only one. |
| **stable-diffusion.cpp** (`leejet`) | MIT | The `sd-cli` child-process model we already use, widened to the Vulkan, CPU and macOS-arm64 builds that now exist. It is also the only realistic local **video** runtime (Wan 2.2, LTX-2.5). | The `sd-server` variant and the `diffusion-rs` crate: 11k downloads, no benefit over a child process. |
| **whisper.cpp** (`ggml-org`) | MIT | Only if open question 12's bake-off chooses it: `whisper-server` as a third engine arm, launched with `--request-path /v1/audio --inference-path /transcriptions` so it is literally OpenAI-shaped. The CPU zip is 8.4 MB against 671 MB for the CUDA one. **It publishes no macOS CLI or server and no Windows arm64 asset**, so choosing it means transcription is absent on two of the four platforms until someone builds it from source. | The CUDA build, `whisper-rs` in-process FFI (it would put a C++ crash inside the daemon), the built-in Silero VAD (dictation starts and stops on a press and needs no VAD), and Parakeet until its CC-BY-4.0 attribution is decided. |
| **LM Studio** — `lmstudio-js`, `lms` | **MIT**, © 2025 Element Labs Inc. / © 2024 LM Studio. The desktop app and `llmster` are closed; the docs repo has no LICENCE, so its prose is not reusable. | Read for exact names, types, defaults and bounds, then **re-implemented in Rust**: the five-field public load contract (`context_length`, `eval_batch_size`, `flash_attention`, `num_experts`, `offload_kv_cache_to_gpu`), `echo_load_config`, the library layout `<publisher>/<model>/<file>`, one document carrying library **and** `loaded_instances`, the `variants`/`selected_variant` and `model@quant` shape, `capabilities` as data on the model, JIT loading with idle TTL and auto-evict, **provenance decides lifetime** (a model the user loaded is permanent; a model an app caused to load is disposable), `--estimate-only` before a load, the engine record `{ name, version, engine, platform, cpu, gpu, supportedModelFormatNames }` with an engine selection map — which we key by engine kind rather than by format, for D4's reason — the `lms runtime survey` incompatibility enum, and the declarative `dependencies: [{ key, condition }]` that greys a field out until its prerequisite holds. | `model.yaml` / modelyaml.org (Draft status, a third-party spec inside our data model); presets published to a hub; the ~60-knob settings panel in full; speculative decoding at launch (LM Studio still marks all of it `@experimental`); multiple loaded instances of one model; "Serve on Local Network" (our remote path is iroh with pairing, not an open bind). |
| **Ollama** | MIT | Two ideas and one probe: `keep_alive` semantics (a duration, `0` to unload now, negative to pin), the OOM ladder (retry once with a smaller context, then evict all and retry once), and the universal detection recipe — `GET http://127.0.0.1:11434/api/tags` with a ~500 ms timeout, honouring `OLLAMA_HOST`. | Its registry, its Modelfile, its blob store, and its `findRunnerToUnload` ordering. Plain LRU by last use is easier to explain and no worse. |
| **LM Studio Bionic** | Closed | The **idea only**: one setting picks a model that processes images for a text-only primary. Shipped 2026-08-27 in Bionic 1.1.0 ("Vision subagents for letting text-only models understand images"), in the same release as images in tool-call results. | Any code. |
| **opencode-eyesight**, **pi-image-subagent** (MIT), **Open WebUI issue #16864** | MIT / a proposal | The mechanism of the same idea, verified in readable code: fire only when the active model lacks vision; use the accompanying user text as context; cache per image + context + model; cap the description; a reprocess action. | Open WebUI's code (its own licence and stack), and the "tell the model images are transcribed" nudge, which invites more image-returning tool calls. |
| **Kokoro-82M** (Apache-2.0) on **sherpa-onnx** (Apache-2.0) | Apache-2.0 | The text-to-speech pair, if and when speech ships. | `OHF-Voice/piper1-gpl` — **GPL-3.0**; it must not be linked into a proprietary desktop app. Piper *voices* played through sherpa-onnx are fine. |
| **MLX / mlx-lm** | MIT | Nothing yet. Measured: MLX beats llama.cpp Metal 1.4–3× on generation and Apple's own M5 figures show 4.06× time-to-first-token — but prefill is MLX's weak spot, the API is still moving, and driving it means either a Python runtime or an unofficial Rust binding. | Everything, at launch — **this is Simon's bullet and the plan answers it against him, so it is open question 11, not a settled no.** See Deferred for the recommended trigger. |

Verified against primary sources by the researchers: every llama.cpp flag,
route and asset name; the LM Studio field names, defaults and bounds; the
Ollama API and scheduler; the whisper.cpp Windows zip contents; the **engine**
licences. Inferred and marked as such by them: that llama.cpp's router mode
covers our supervisor's whole job; that Qwen3-ASR inside `llama-server` could
replace whisper.cpp; that Bionic uses no structured caption schema.

**Model weights carry their own licences, and none of them is checked yet.**
The table above covers the binaries we ship; it says nothing about the weights a
curated catalog names, and that a Hearthscale release may redistribute or fetch
for a user. Every curated row needs its weight licence read and recorded before it
ships: `hearthscale/qwen3-4b` and the utility model, `ggml-org/gemma-3-4b-it`
(a gated repository under its publisher's own terms), the vision model,
`stable-diffusion-v1-5/sd-1-5` (a RAIL-family licence with use restrictions),
and whichever transcription weights open question 12 chooses. Two things must be
decided per row and neither may be assumed: whether we may redistribute the file
in a release, and whether the licence restricts what a user may do with the
output. **Licensing is a legal question and legal is an open area** — the rows
land in the catalog only after Simon answers, and until then slice 13's tier
contents cannot be filled in. Category 10 ships the third-party licence notices
for the engine binaries and the curated weights with the installer, and names
them on the About surface.

---

## Design

### D1. `hearthd` stays the engine. Ollama and LM Studio are read, never depended on.

`hearthd` is the native engine and the only inference plane. A running Ollama
(`127.0.0.1:11434`, honouring `OLLAMA_HOST`) or LM Studio (`127.0.0.1:1234`) is
**detected, listed and proxied**, and manages its own memory. This costs a few
dozen lines, gives an existing user their library on day one, and never makes
our product depend on another vendor's daemon. We never install, start, stop or
load models in them.

**An external runtime is outside the gate, and the product says so in words.**
D3's gate governs the models `hearthd` loaded and nothing else. Ollama and LM
Studio hold the same device on their own schedule: they can take memory
`hearthd` had just fitted a model into, and they can start a load while a render
holds the device. We do not arbitrate that and we do not pretend to. The Compute
page and the dashboard's Surfaces page carry the sentence — *"Ollama manages its
own memory; Hearthscale does not plan around it"* — beside every external row,
and a turn on an external model that fails for want of memory reports the
runtime's own message under `upstream_unavailable`. The honest scope of Simon's
"the compute is never overloaded" is the models this product loaded.

**Detection is not a background timer.** The probe runs when the dashboard or
the desktop's Compute page opens, and again when a proxied request to a runtime
fails; a failure marks that runtime absent, drops its rows and emits
`catalog/changed`. Nothing polls another vendor's daemon on a clock.

### D2. One `llama-server` in router mode replaces the supervisor.

`hearthd` starts **one** `llama-server` child with no model:

```
llama-server --models-dir <data>/inference/models --models-preset hearthscale.ini
             --models-max <n> --no-models-autoload
             --host 127.0.0.1 --port <ephemeral>
             --api-key <secret> --no-webui --fit on --fit-target 1536
```

and drives it with `GET /models`, `POST /models/load`, `POST /models/unload`
and `GET /models/sse`. **`--no-models-autoload` is not optional.** The router
routes a POST on the body's `model` field and, left to itself, loads that model
by itself — behind `ensure_loaded`, the LRU, `settings.maxLoaded` and the GPU
gate. The residency plan would then be the engine's, against §10's split. With
autoload off, a request for a model that is not resident is refused by the
router, and every load in this product goes through `ensure_loaded`.

This deletes `EngineProcess::spawn`, the port allocator, the 120 s health poll,
the `Slot` enum, `evict_to_fit`, `VRAM_RESERVE`, the `vram_bytes` field for text
models and `probe.rs` entirely. It also gains, for
free, a real loading-progress signal, a sleeping state, per-model presets and
crash isolation per model that we do not have to write.

The split is clean and matches §10 word for word: **the residency plan is
`hearthd`'s, the memory arithmetic is the engine's.** `hearthd` decides *what
should be resident*; `--fit` decides *whether it fits and what overflows to
CPU*, measured against free device memory rather than our hand-written guess.

### D3. Residency policy: provenance decides lifetime.

Copied from LM Studio, because it maps exactly onto our design where apps ask
for models:

- A model **the user loaded** from the dashboard is pinned: no TTL.
- A model **a turn caused to load** carries `keepAlive` (default **10 minutes**,
  a setting), and the timer resets on every request.
- A sweeper ticks every 15 s and unloads expired, idle models.
- `POST /local/models/unload` refuses while `active > 0` unless `force: true`,
  and the dashboard's Stop button never sends `force`. This fixes the current
  button that kills a remote peer's stream mid-sentence.

**The GPU gate is one exclusive lock, and a turn never waits behind a render.**
A render holds the device for minutes. A turn that waits that long is a turn
that dies of silence: §10's sixty-second idle deadline is armed per request
inside the platform's own provider (`IDLE_DEADLINE_MS`,
`packages/platform/src/inference.ts:28`) and is re-armed only by chunks of that
chat response, so a keep-alive on some other stream does not touch it. A frame
emitted while nothing is computed would also blind that deadline to a dead
engine, which is the failure it exists for. So the gate fails loudly instead of
waiting:

- **Renders are a queued background job**, one at a time, with progress on the
  event stream and a cancel. Submitting a render answers immediately with a job
  id; it is never a chat-latency call.
- **The lock has three states: open, closing, held.** A render reaching the head
  of the queue puts the lock in `closing`: no new turn is admitted, and the
  render waits for the turns already running, bounded by `renderGateSeconds`
  (default 120). At the bound the running turns are left alone, the lock reopens
  and the render returns to the head of the queue with its job reporting
  `waiting` and the count of running turns. It never pre-empts, and it cannot
  starve, because `closing` admits no new turn.
- **A turn that arrives while the lock is `closing` or `held` fails at once**
  with `no_capacity`, naming the render, its job id and its progress. It does not
  queue, it does not heartbeat, and it does not sit silently. The desktop shows
  that message through the error rendering it already has, and the render is
  cancelled where renders live, on the dashboard's Loaded page — no new control
  in the client. This is §15 rule 18 — a missing capability fails loudly —
  rather than a wait the platform cannot survive.
- **A granted peer's render never pre-empts the local user, and never enters
  ahead of a local render.** Peer jobs queue behind local ones; a peer render
  that has entered can be cancelled from the dashboard's Loaded page.
- **Only one render runs on the machine at a time.** Nothing else needs a
  fairness policy at launch.

There is one bound (`renderGateSeconds`), one mode of holding (exclusive) and
one rule for a turn that finds the device taken (fail with the holder named).
`turnGateSeconds` does not exist.

Pseudo code, the whole of it:

```
on generation request for model M:      # carrying sessionKey K only if D9
                                        # chose the pinned slot
  row = catalog[M]                       or 404 model_unknown
  if row.location != 'device':           proxy to row.provider; return
  if gpu.state != open:                  no_capacity(holder = the render job,
                                                     its id and its progress)
  gpu.enter_shared()
  ensure_loaded(M)                       # below
  row.active += 1; row.lastUsed = now
  proxy body to the router with autoload off, and with the prompt-cache
    mechanism D9 records                 # one mechanism, never two
  on end or client disconnect:
    row.active -= 1; row.lastUsed = now; gpu.leave_shared()

ensure_loaded(M):
  if resident(M): return
  while resident_count() >= settings.maxLoaded:      # --models-max is the same number
    victim = lru_resident(where active == 0 and not pinned)
    if none: return no_capacity("every loaded model is busy or pinned")
    router.unload(victim)
  router.load(M)                                     # --fit decides what fits
  on out-of-memory from the router: ladder(M)

ladder(M):                                # Ollama's, ordinary error handling
  if M's context was chosen by --fit:     retry once, one step smaller
  unload every idle unpinned model; retry once
  else                                    no_capacity with this machine's numbers

every 15 s:
  for row in resident where active == 0 and not pinned
      and now - row.lastUsed > settings.keepAlive:
    router.unload(row.id)

on a render job for model R reaching the head of the queue:
  gpu.state = closing                          # no new turn is admitted
  wait for the running turns to end, bounded by renderGateSeconds
  if turns still running at the bound:
    gpu.state = open; requeue the job as waiting(running turn count); return
  gpu.state = held
  for row in resident: router.unload(row.id)   # the device is the render's alone
  spawn sd-cli; stream render/progress on /control/events; kill on cancel
  gpu.state = open                             # the next turn reloads its model JIT
```

**No model carries a written memory number, text or diffusion.** The exclusive
gate unloads every resident model before a render rather than doing arithmetic
against free device memory, because nothing in the engine's HTTP surface reports
free device memory: `--list-devices` is a command-line flag, and the router's
endpoints are `/models`, `/models/load|unload`, `/models` (download), `DELETE
/models` and `/models/sse`. A render that still does not fit fails with
`sd-cli`'s own message mapped to `no_capacity`. This is why `vram_bytes` leaves
`manifest.rs` completely and why nothing replaces `probe.rs`.

CPU engines (transcription, speech) never take the GPU gate.

**The OOM ladder never overrides a number the user set.** It retries only where
the context was left unset for `--fit` to choose. A `contextLength` set as a
per-model default or sent on the request, which does not fit, answers
`no_capacity` naming the setting, the value asked for and the value that fits.
Silently loading 4096 when the user asked for 32768 and reporting success would
be an invented default hiding the user's input, and §15 rule 18's opposite.

### D4. Engines are versioned artefacts, surveyed and selected — not a constant.

`LLAMA_TAG` and the `Backend` enum go. In their place, an engine record copied
from LM Studio's shape:

```jsonc
// <data>/inference/engines/engines.json
{ "installed": [
    { "name": "llama.cpp-win-x64-vulkan", "engine": "llama.cpp",
      "build": "b10816", "upstreamTag": "v0.4.0",
      "platform": "win32", "cpu": { "arch": "x64" },
      "gpu": { "make": null, "framework": "Vulkan" },
      "formats": ["gguf"], "roles": ["text", "vision", "transcription"],
      "root": "programs",                       // programs | data
      "path": "llama.cpp-b10816-win-x64-vulkan",
      "sha256": "…", "bytes": 36700160 } ],
  "selected": { "llama.cpp": "llama.cpp-win-x64-vulkan@b10816",
                "stable-diffusion.cpp": "stable-diffusion.cpp-win-x64-vulkan@master-841-6b3edaa" } }
```

**`selected` is keyed by engine kind, not by format.** A model's `model.json`
carries `engine`, and that name picks the row: `llama.cpp` and
`stable-diffusion.cpp` today, `whisper.cpp` only if open question 12's bake-off
adds it. One engine kind can serve several formats and several roles —
`llama.cpp` runs GGUF text, GGUF vision and (if that bake-off says so) GGUF
transcription — so keying
by format would need one entry per format for the same choice. `build` is the
upstream build id llama.cpp actually publishes (`b10816`), and `upstreamTag` is
its semver pointer tag (`v0.4.0`, whose only asset is a `nightly-tag.txt` naming
the build). We publish no version number of our own for someone else's binary.

A hardware **survey** at first run (and on demand) reports per-engine
compatibility with LM Studio's status enum re-implemented — `compatible`,
`gpuRequiredButNoneFound`, `gpuDriverUnsupported`, `noSupportedGpus`,
`invalidCpuInstructionSetExtensions`, `incompatiblePlatform`, `missingLibraries`,
`errorSurveyingHardware`. The dashboard shows the reason, never a shrug.

**A selection that surveys incompatible fails loudly; nothing descends
silently.** The engine record keeps its `selected` entry and gains
`status: { state, reason }` from the survey. When the selected engine is not
`compatible`: the Runtime page states the engine, the reason and the compatible
engines beside it; the log records it once; and a request needing that engine
answers `engine_failed` naming the reason. The selection changes only as a
recorded act — the user picking another row, or the installer's first-run
selection on a fresh install. A silent descent to another backend would be a
fallback branch keeping a broken selection alive, which rule 3 forbids.

**What ships in the installer, and what downloads.** The installer carries the
default engine set for the platform, because a first run must work offline and
because the defaults are small. **A shipped engine is a program, so it is
installed with the programs**: `%LOCALAPPDATA%\Programs\Hearthscale\Inference\engines\`
and the OS equivalents, per §3.5, so `--uninstall` takes it away with everything
else it installed. Only an **optional pack the user chose to download** — the
CUDA and ROCm packs — lands in the data root, beside `engines.json`, because an
uninstaller never touches a data root (§3.5) and 645 MB left behind for ever is
the exact defect that sentence was written about. `engines.json` records both
roots, each row carrying `root: "programs" | "data"`, and `selected` may name a
row in either. One row per platform per role, and the roles a platform cannot
serve are named rather than left blank:

| Platform | Text (llama.cpp) | Image (stable-diffusion.cpp) | Transcription |
| --- | --- | --- | --- |
| Windows x64 | Vulkan 35 MB, in the installer; CUDA 12.4 + cudart **645 MB** as an offered pack when the survey finds an NVIDIA GPU | Vulkan 39 MB, in the installer | through llama.cpp if open question 12 chooses Qwen3-ASR; otherwise `whisper-bin-x64.zip` 8.4 MB in the installer |
| Windows arm64 | CPU arm64 12 MB, in the installer. **No Vulkan arm64 build exists**; `llama-b*-bin-win-opencl-adreno-arm64.zip` (13 MB) is the only accelerated option and it is Adreno-only | **none — no arm64 `sd-cli` asset exists.** Image generation does not exist on this platform | through llama.cpp only. **whisper.cpp publishes no Windows arm64 asset** |
| macOS arm64 | macOS arm64 with Metal 11 MB, in the installer | macOS arm64 50 MB, in the installer | through llama.cpp only. **whisper.cpp publishes no macOS CLI or server** — only an xcframework, which means building from source |
| Linux x64 | Vulkan 34 MB, in the installer; ROCm 218 MB as an offered pack when the survey finds an AMD GPU | Vulkan 46 MB, in the installer | through llama.cpp, or `whisper-bin-ubuntu-x64.tar.gz` 9.5 MB |

**Four rows is the whole list. macOS x64 and Linux arm64 are out of scope**, and
the installer says so rather than offering an install that surveys incompatible:
Intel Macs are behind Apple's own transition and the Metal engine is arm64 only,
and an arm64 Linux desktop is not a machine this product is built for, though
llama.cpp and whisper.cpp both publish assets for it. They return when open
question 7 says a platform ships, not before.

**A missing engine arm is stated, never discovered.** The catalog refuses to
offer a model whose engine does not exist on this machine: `GET /control/models`
marks the row `state: "unavailable"` with `reason: "engine_absent"` and the
engine kind, `POST /local/models/pull` refuses it with the same code, Discover
greys it with the reason, the Runtime page lists the roles this platform has and
the roles it does not, and the composer's microphone button is absent — not
disabled — where no transcription engine exists. This is the repair for today's
defect 10, where a Vulkan machine downloads a CUDA-only image model.

**Engines move with the app version. There is no second update channel.** The
engine set and the optional packs are part of the release's signed set, agreed
across the platform and inference repositories by the release script (§3.5),
enumerated and verified inside the shipped bundle (§15 rule 13), and served from
the existing download endpoints (§11). A llama.cpp update therefore ships as an
app update, and `engines.json` records what this install has rather than what a
remote index offers. Category 10 owns mirroring the upstream binaries into the
release at build time, so a user's first run never depends on GitHub and a rate
limit is never a failed install.

### D5. The model library on disk

The path is both the local key and the remote identifier — LM Studio's best
cheap idea:

```
%LOCALAPPDATA%\Programs\Hearthscale\Inference\
  hearthd.exe, the dashboard shell
  engines\<engine>-<build>-<platform>-<accel>\          llama-server, llama-fit-params, sd-cli
  catalog.json                                          the curated set of this release

%LOCALAPPDATA%\Hearthscale\inference\
  engines\<engine>-<build>-<platform>-<accel>\          downloaded optional packs only (CUDA, ROCm)
  engines\engines.json                                  every row, its root, and `selected`
  models\
    hearthscale\qwen3-4b\
      Qwen3-4B-Q4_K_M.gguf
      model.json
    ggml-org\gemma-3-4b-it\
      gemma-3-4b-it-Q4_K_M.gguf
      mmproj-model-f16.gguf                              projector beside its weights
      model.json
    ggml-org\qwen3-asr-0.6b\Qwen3-ASR-0.6B-Q8_0.gguf + model.json
    stable-diffusion-v1-5\sd-1-5\v1-5-pruned-emaonly.safetensors + model.json
    .partial\<sha256>.part                               resumable, hashed before it lands
  providers.json         cloud upstreams; keys live in the OS keychain
  settings.json          keepAlive, maxLoaded, port, engine selection, autostart,
                         JIT, imageUnderstanding, renderGateSeconds
  hearthscale.ini        the router preset, written from model.json
  device.key, client.key, grants.json
  logs\hearthd-*.log     rotating, §3.4
```

The layout under `models\` is the router's own: one GGUF per file at the top of
a model directory, a projector whose file name starts with `mmproj`, and shards
named `…-00001-of-000NN.gguf`. The one directory whisper.cpp would need,
`ggml-small.bin`, appears only if open question 12's bake-off chooses it. The
`ggml-silero-v6.2.0.bin` VAD model appears nowhere at all: the user starts and
stops dictation, so nothing has to detect speech, and the Silero file belongs to
hands-free voice, which is Deferred.

`model.json`, one per model directory, is the row and its defaults:

```jsonc
{ "id": "hearthscale/qwen3-4b", "name": "Qwen3 4B", "publisher": "hearthscale",
  "role": "chat", "engine": "llama.cpp", "format": "gguf", "quantization": "Q4_K_M",
  "files": [ { "path": "Qwen3-4B-Q4_K_M.gguf", "part": "weights",
               "sizeBytes": 2497280256, "sha256": "…" } ],
  "source": { "type": "huggingface", "repo": "Qwen/Qwen3-4B-GGUF", "revision": "main" },
  "maxContextLength": 262144,
  "capabilities": { "vision": false, "tools": true, "reasoning": "on" },
  "defaults": { "load": { "contextLength": 16384, "flashAttention": true } },
  "pinned": false, "addedAt": 1757030400 }
```

**One number, one meaning, and the two are never confused.**
`maxContextLength` is what the weights support, read from the model's own
metadata and shown in My models — LM Studio's `max_context_length`.
`defaults.load.contextLength` is the value this catalog asks the engine to
allocate, and it is the single catalog default in D8's ladder; resolved against
the user's own default it becomes `plannedContextLength` on the catalog row.
What the engine actually allocated is neither: it is `instance.contextLength` on
the loaded row, and that is the number §10 calls the effective value.

`defaults.sampling` is not here. D8 puts sampling in the request body, so a
sampling default stored on the engine would have no reader, and a field with no
reader is dead surface under rule 2.

`toolCallFormat` is not here and not in the catalog row: it has two declarations
and no reader today, and this plan gates tools on `capabilities.tools`. One
field, one meaning. We keep our own file rather than adopting `model.yaml`: it
is a Draft third-party spec, and every field we need is already ours.

**`catalog.json` has one home: the release.** It ships beside the engines in the
programs root and is read from there; nothing fetches it and nothing caches it,
because a catalog served from our origin would be the second update channel D4
rules out and would put the curated set on a cadence the signed set does not
cover. A new curated model is an app update, exactly like a new engine build.

**A model is a file set, not a file, and every file carries a hash.** Simon's
bullet says the downloads are "also not text models", and the shapes differ: a
vision model is weights plus an `mmproj` projector, a large GGUF is a numbered
shard set, a diffusion model is a `.safetensors`, a whisper model is a
`ggml-*.bin`. So `files[]` carries every part with its own `sha256` and
`part: weights | projector | shard | vae`, the pull is one job over the set,
and the row reaches `present` only when every file has landed and verified.

**Where a hash comes from.** A curated row's hash is in `catalog.json`, which
ships in the installer. A Hugging Face row's hash is the repository file
listing's LFS `oid` — Hugging Face stores GGUF and safetensors weights in LFS
and publishes their sha256 there. `hearthd` reads the listing, records one hash
per file, and re-validates on arrival (§15 rule 19). **A file that publishes no
sha256 is refused**, with `checksum_unavailable` and the file name on screen; we
never write unverified bytes into the library and never load them. The exact
listing route and field name are the first thing the discovery slice checks
against the live API, because no research digest covers the Hugging Face API.

**Which engine runs a discovered file** is decided by its name and extension,
and by nothing else: `*.gguf` → `llama.cpp`; a sibling whose name starts with
`mmproj` is that model's projector and is pulled with it; `…-00001-of-000NN.gguf`
pulls the whole shard set; `*.safetensors` and `*.ckpt` → `stable-diffusion.cpp`;
`ggml-*.bin` → `whisper.cpp`, and only where that engine arm exists. A repository
that holds no file this machine's engines can run is shown in Discover with that
sentence and no download button — not hidden, because a user who searched for it
deserves the reason.

### D6. One catalog document, states included

`GET /control/bundle`, `GET /control/downloads` and the separate `ModelStatus`
list are deleted and replaced by one document — LM Studio's
"My Models plus what is loaded in one response":

```jsonc
{ "catalogVersion": "2026-09-05", "tier": "mid",
  "visionModel": "ggml-org/qwen2.5-vl-3b",  // or null; D10's one setting
  "models": [{
    "id": "hearthscale/qwen3-4b",           // <publisher>/<model> on this device
    "name": "Qwen3 4B", "role": "chat",
    "engine": "llama.cpp", "format": "gguf", "quantization": "Q4_K_M",
    "sizeBytes": 2497280256,
    "maxContextLength": 262144,                // what the weights support
    "plannedContextLength": 16384,             // the resolved load config's value
    "capabilities": { "vision": false, "tools": true },
    "location": "device",                   // device | external | remote | cloud
    "provider": "hearthd:device",           // recorded on every turn
    "state": "resident",                    // absent|downloading|present|loading|
                                            // resident|failed|unavailable
    "reason": null,                         // on failed and unavailable: engine_absent,
                                            // checksum_mismatch, disk_full, …
    "progress": { "receivedBytes": 0, "totalBytes": 0 },   // while downloading
    "instance": { "contextLength": 16384, "gpuOffload": "max", "flashAttention": true,
                  "loadedAt": 1757, "keepAliveSeconds": 600, "pinned": false,
                  "tokensPerSecond": 41.8 },   // the engine's own `timings`, while loaded
    "curated": true }] }
```

**Three context numbers, and each says a different thing.**
`maxContextLength` is the weights' claim, shown in My models and never used as a
budget. `plannedContextLength` is the load config `hearthd` resolved for this
row and will ask the engine for. `instance.contextLength` is what the engine
allocated, present only while the model is loaded, and it is the one §10 calls
the effective value; `--fit` may have made it smaller than the plan. A row that
carries neither of the last two has no window, and D13 says what happens then.
For an external runtime the same two come from that runtime's own answer, and a
runtime that reports nothing gives a row `unavailable` with `context_unknown`.
`tokensPerSecond` is the engine's own
`timings.predicted_per_second` passed through unchanged, so the Loaded page
reports a measurement rather than a derived number (§15 rule 7).

**Id namespaces**, one scheme the contract, the log and the UI share: a device
model is `<publisher>/<model>`; an external runtime's is `ollama:<model>` or
`lmstudio:<model>`; a cloud upstream's is `cloud:<provider>/<model>`; a remote
engine's ids are its own, disambiguated by `provider`. **Provider ids** are
`hearthd:device`, `hearthd:remote/<endpointId8>`, `ollama:local`,
`lmstudio:local`, `cloud:<provider>`. The resolved provider id is written on
every `assistant` entry, which repairs defect 1.

### D7. The `hearthd` HTTP surface, in two planes

The plane split is the security fix and the whole rule: **the contract plane
reads the catalog and uses models; the local plane changes the host.** The
contract plane is served on loopback and to granted iroh peers. The local plane
is loopback only.

**There are two principals, and the channel decides which one applies** — §2
rule 4's sentence, kept: the core knows the principal from the channel, never
from a token the caller could copy.

- **On loopback, the principal is a bearer token.** Every loopback request on
  either plane carries `Authorization: Bearer <token>`. There is exactly one
  token per install, minted at first run and held by the operating system:
  the keychain on Windows and macOS (`hearthscale` / `inference-token`), and on
  Linux a file with owner-only permissions under the data root, because the
  server app's target shape is a headless box with no Secret Service to answer.
  `CorsLayer::permissive()` is replaced by an allowlist of the dashboard's own
  origin, so a web page in the user's browser reaches nothing.
- **Over iroh, the principal is the granted endpoint id, and no token is sent.**
  A peer cannot read this host's keychain, so a token would be unimplementable
  there; the grant is already the authentication and it is already revocable.
  A peer reaches the contract plane and never the local plane.

The same rule answers the platform's own remote engine: `packages/platform/src/boot.ts`
dials a `hearthd` on another machine from `<data>/inference.json` and reaches it
through the iroh proxy, so it presents its grant and sends no bearer token. The
token exists only for a caller on this machine's loopback.

**Contract plane**

| Route | Request | Response |
| --- | --- | --- |
| `POST /hello` | `{ contractVersion }` | `{ contractVersion, outdated? }` |
| `GET /control/models` | — | the catalog document of D6 |
| `GET /control/events` | SSE | `model/residency`, `download/progress`, `render/progress`, `engine/state`, `catalog/changed` |
| `GET /control/health` | — | `{ ok, detail, engines: [{ name, version, state }], degraded? }` — real state, not a constant |
| `GET /control/endpoint` | — | `{ endpointId }` |
| `GET /v1/models` | — | OpenAI list |
| `POST /v1/chat/completions` | OpenAI body, `content` as a string or content parts (`text`, `image_url`, `input_audio`), **plus `sessionKey` if D9's bench check chooses the pinned slot** | SSE, `usage` on the final frame |
| `POST /v1/images/generations` | `{ model?, prompt, size?, steps?, seed?, negativePrompt? }` | `{ jobId }`, at once — a render is minutes long and D3 makes it a queued job, so the route answers a job rather than an image and the platform's relay changes with it |
| `GET /control/renders/:jobId` | — | `{ state: queued\|waiting\|running\|done\|cancelled\|failed, progress, data?: [{ b64Json }], error? }` |
| `POST /control/renders/:jobId/cancel` | — | `{ cancelled: true }`; the submitter may cancel its own render, which is using a model, not administering the host |
| `POST /v1/audio/transcriptions` | multipart `file`, `model`, `language?` | `{ text }` |

**There is no `POST /v1/embeddings`, and the omission is the point.** §14 leaves
embeddings open and the first memory work decides them; `llama-server` already
serves the route, so nothing is lost by not proxying it. A route with no caller
is a stub for a capability nothing calls, which rule 2 forbids. It lands with
its first caller.

**One name for the load-state event: `model/residency`**, which is the name §10
already uses ("`model/residency` on the event stream carries load state"). It is
the frame `hearthd` emits on `GET /control/events`, the frame `hearthp` relays
into `PlatformEvent`, and the frame a surface subscribes to. `model/state` is
not a second name for it; it does not exist.

**Local plane**

| Route | Purpose |
| --- | --- |
| `GET /local/host` | endpoint id, version, tier, engines, devices, detected runtimes |
| `GET /local/survey` | hardware and per-engine compatibility, with the reason enum |
| `GET /local/engines` · `POST /local/engines/install` · `POST /local/engines/select` | the engine set and the engine-kind→engine selection |
| `GET /local/discover?q=` · `GET /local/discover/:repo` | Hugging Face search and the file/quantisation list for one repo |
| `POST /local/hf-token` | write-only into the keychain, for gated repos |
| `POST /local/models/pull` | `{ catalog: id }` or `{ hf: { repo, file } }`; answers 507 with bytes needed and free |
| `POST /local/models/cancel` · `DELETE /local/models/:id` | cancel a download; delete weights from disk |
| `POST /local/models/load` | `{ id, config? }` → the **resolved** config (LM Studio's `echo_load_config`) |
| `POST /local/models/unload` | `{ id, force? }`; refuses while busy without `force` |
| `POST /local/models/estimate` | `{ id, config? }` → `{ fits, gpuBytes, totalBytes, args[] }` from `llama-fit-params`, labelled an estimate |
| `PUT /local/models/:id/defaults` | per-model load defaults |
| `GET|PATCH /local/settings` | keepAlive, maxLoaded, port, autostart, JIT on/off |
| `GET /local/providers` · `PUT /local/providers/:id` · `DELETE` · `POST /local/providers/:id/key` | cloud upstreams; the key is write-only and goes to the keychain |
| `GET /local/runtimes` | detected Ollama and LM Studio, with their catalogues |
| `GET /local/surfaces` | **who is using this engine**: each paired platform and each granted peer, with the models each is holding |
| existing | `/local/appearance`, `/local/grants`, `/local/revoke`, `/local/peers`, `/local/quit`, `/local/account`, `/local/link`, `/local/unlink`, `/local/directory` |

**Errors are structured everywhere.** `{ "error": { "code", "message" } }` with
codes `contract_version`, `model_unknown`, `model_unavailable`,
`context_overflow`, `no_capacity`, `engine_failed`, `upstream_auth`,
`upstream_rate_limit`, `upstream_unavailable`, `disk_full`,
`checksum_mismatch`. `hearthd` maps the engine's own overflow answer to
`context_overflow`, so `hearthp` keys on a code and never on prose. This is the
§10 sentence, built.

### D8. Model settings: five, then the advanced set, and where each lives

Prediction settings travel with the task, load settings travel with the model,
and both may be baked into the catalog entry. LM Studio reached this split by
removing load parameters from its preset format afterwards; we take it now.

`hearthd` therefore stores **load** settings only. Sampling passes through in
the request body untouched and is `hearthp`'s business.

Public five, on `POST /local/models/load` and in `defaults.load`:
`contextLength`, `gpuOffload` (`0..1 | "off" | "max"`), `flashAttention`,
`kvCacheOnGpu`, `evalBatchSize`. Resolution order: engine default →
`defaults.load` in the model's own `model.json`, which is the catalog default →
the user's per-model default → the request. The resolved set comes back in the
response, and the `contextLength` in it is what the engine allocated, which is
the value that appears as `instance.contextLength`.

Simon's bullet asks for "all the settings that LM Studio has for models", and
this is twelve of roughly sixty. The reduction is deliberate — LM Studio itself
publishes five and hides the rest — but it is his bullet, so open question 13
asks him to confirm it rather than the plan deciding it for him.

Advanced, behind one disclosure: `kCacheQuant`, `vCacheQuant`, `cpuThreads`,
`parallel`, `keepInMemory`, `mmap`, `seed`. `vCacheQuant` without
`flashAttention` is a **validation error with a message**, not a note — LM
Studio says it twice in prose and it still bites people. The declarative
`dependencies: [{ key, condition }]` shape is copied so a greyed field explains
itself.

Speculative decoding — Simon's "predictive token thing" — is real and it is
`llama-server`'s `-md/--spec-draft-model` with `--spec-draft-n-max/-min`, and LM
Studio's newer MTP variant. It is a tri-state with four cross-field validation
rules and a second model to download and keep resident, and LM Studio still
marks all of it experimental. It is deferred with a trigger. The bigger win on a
personal machine is prompt caching, which §10 already says, and that ships now.

### D9. Prompt caching: one mechanism, chosen at the bench

§10 says the generation request carries a stable session key so `hearthd` can
pin a session to an engine slot, and that the mechanism is `hearthd`'s. Two
mechanisms could serve it, and **exactly one is built** — a second kept alive
for when the first cannot work is the fallback branch rule 3 forbids.

- **A pinned slot.** `ChatCompletionRequest` gains `sessionKey`, `hearthp` sends
  a stable 16-hex value derived from the session id, `hearthd` keeps a
  `sessionKey → id_slot` map and forwards `id_slot` with the body. Slots exist
  only if the preset's `[*]` globals ask for them (`np = 2` per instance), and
  the map answers `no_capacity` naming the session that holds the last slot when
  none is free.
- **The engine's own prompt cache.** `--cache-ram` sized above the default
  8192 MiB, `--cache-prompt` (on by default) and `-sps` at its documented
  default of 0.10, matching a session's prefix without any pinning. No
  `sessionKey`, and §10's sentence is then amended in the same commit, because a
  contract field with no reader is dead surface.

**Which one ships is a bench check, and it is the first thing slice 2 does.**
No research digest records that router mode forwards `id_slot` to a child
instance, and the router's documented routing rule is the body's `model` field;
an unverified mechanism may not be designed around. The check is: start
`llama-server` in router mode, send two `/v1/chat/completions` with `id_slot: 0`
and `id_slot: 1` against the same child, and read `GET /slots` on the child. The
result is written into this plan as a dated line under D9, and the losing
mechanism is not built. Either way, verification is time-to-first-token on the
second turn of a long session, measured on Simon's machine.

### D10. The vision model for a text-only primary

The catalog gains `role: "vision"` and `capabilities.vision`. When a `user`
entry carries an image part and the **resolved** chat model has
`capabilities.vision === false`, `hearthp` calls the vision model once and
replaces the image part with a fenced description:

```
[image: screenshot.png — described by ggml-org/qwen2.5-vl-3b]
<the description, capped at 512 tokens>
[end of image description]
```

The block is labelled derived and untrusted, exactly as §5.2 already requires
of compaction summaries, because an image can carry "ignore previous
instructions" and it becomes text in the transcript. The cache key is
`sha256(bytes) + sha256(contextText) + visionModelId`. The transcript keeps the
image as the user sees it and shows a collapsed "described by <model>"
disclosure holding the text, with a reprocess action.

This lives in **`hearthp`**, not `hearthd`. The transcript and per-turn
disclosure are the platform's; an engine that silently rewrote a request would
hide it from the log and would blur §2 rule 1.

It is also the only sanctioned route to text inside an image: §7.10 forbids OCR
inside `read`, ever.

**When the description cannot be made, the transcript says so and the turn goes
on.** Three cases, one shape: the image part is replaced by
`[image: <name> — could not be described: <reason>]`, the entry is labelled
derived and untrusted like any description, the disclosure holds the reason
rather than a description, and the reprocess action stays. The reasons are
`vision_model_absent` (no model has `role: "vision"` on this machine, and the
Compute page says the same), `engine_failed` (the vision call returned an
error), and `timed_out` (the vision call hit the idle deadline). No invented
caption is ever written, because a caption the model believes and the user never
sees is worse than a stated gap.

**A cap and an order.** At most **ten** images in one message are described, and
they are described **serially**, because the vision model shares the device with
the chat model and ten parallel calls would take the gate ten times. Images past
the cap are replaced by `[image: <name> — not described: more than ten images]`.

**When the pixels are the point, the product says so.** "Crop this", "what
colour is that pixel" and "read the third row of this table" cannot be answered
from a description, and no description length fixes it. The disclosure carries
one sentence in that case — *"This model cannot see images; it read a
description written by <model>. Ask on a model that sees images for anything
that needs the pixels themselves."* — and the Compute page names which models
see images, so the honest answer is one click away.

### D11. Where voice lives — the answer to Simon's question

**The microphone is the client's, the model is `hearthd`'s, the turn is
`hearthp`'s.**

- **Capture** is the renderer: `getUserMedia({ audio: { channelCount: 1,
  echoCancellation: true, noiseSuppression: true, autoGainControl: true } })`,
  an `AudioContext({ sampleRate: 16000 })`, an `AudioWorkletNode`, a 16-bit PCM
  WAV per utterance. It is the only place with a microphone permission story.
  `webkitSpeechRecognition` must never be used: Google closed the Chrome Speech
  API to non-Chrome shells, and it would not be local anyway.
- **The model** is `hearthd`'s, because it owns download, sha256 verification,
  residency and the engine binaries, and because "`hearthd` owns every model" is
  a one-sentence rule worth keeping. A third engine arm runs
  `whisper-server -m ggml-small.bin --request-path /v1/audio
  --inference-path /transcriptions`, and `hearthd` proxies
  `POST /v1/audio/transcriptions` byte for byte. **No VAD flag and no Silero
  model**: the user starts and stops dictation, so nothing has to detect speech,
  and a VAD model shipped for nothing is a download for a capability nothing
  calls. It returns with hands-free voice.
- **Orchestration** is `hearthp`'s: it stores the recording in
  `sessions/<id>/files/` under the artifact budget (§10 already decides this),
  calls the route, and hands the text back.

**Not Voxtral on the GPU** — that much is decided. Voxtral inside `llama-server`
adds no binary but costs about 3 GB of resident VRAM beside the chat model, the
exact resource this whole plan is protecting.

**Which of the two remaining arms ships is open question 12, and the bake-off
is a listening test.** Whisper small is ~470 MB on a CPU engine of 8.4 MB, and a
machine that can host a 20B model transcribes far faster than real time on its
CPU cores — but whisper.cpp publishes no macOS CLI or server and no Windows
arm64 asset, so choosing it removes transcription from two of the four platforms
in D4's table. `ggml-org/Qwen3-ASR-0.6B-GGUF` inside the router removes an
engine, a per-OS binary set and a download, and covers all four platforms, but
the research marks its quality as inferred and not measured. **The method is a
listening test**: the same twenty recordings from Simon's own microphone — quiet
room, background music, a technical vocabulary, an accent, and one recording at
arm's length — transcribed by both arms, read side by side, judged on word error
rate by eye and on how the errors read. The recommended default is Qwen3-ASR
inside the router, because it is one engine rather than two; a clear loss in the
listening test buys whisper.cpp and its two-platform cost.

**Launch voice is press-to-talk dictation into the composer.** Press the
microphone button or the dictation key, speak, press again, and the text appears
in the composer for the user to edit before sending. No VAD, no turn detection,
no speech output, no latency budget to defend. With a local 20B model the
time-to-first-token alone
can exceed the whole 800 ms conversational budget on mid-tier hardware; a
hands-free promise we cannot keep is worse than no promise. Bionic — the app
Simon named — ships dictation for the same reason, and spent five releases
polishing the waveform meter, which says how much of the felt quality is the
meter rather than the model.

A model-only capability raises no consent card (§7.9), so transcription asks
nothing. The operating-system microphone permission is the client's, and it is
asked once by the platform's own dialog.

### D12. The dashboard — the LM Studio-shaped surface

`PLATFORM.md` §1 already places it: "An icon in the desktop's top row, beside
help, opens the server app's dashboard." That icon is built, from Remix Icon,
named in `packages/ui/src/shell-icons.tsx` like every other mark, and never
drawn by hand. The settings-page mark is a second, separate change: the closed
`UiIconName` union in `packages/ui/src/ui-icons.tsx` loses `providers` and gains
`compute`, with its glyph beside it. It opens the local dashboard window; when
the engine is a different machine, the desktop's Compute page names that machine
instead, because a dashboard is a local surface.

Pages, drawn from `packages/ui`:

| Page | Contents |
| --- | --- |
| **Discover** | A Hugging Face search field, results with size and quantisation, a paste-a-URL path, and the curated set shown first. Search runs only on a keystroke the user made; nothing polls a third party in the background. |
| **My models** | The library: name, publisher, size, quantisation, context, capabilities, state dot, disk path, Delete, and a per-model **Defaults** gear holding the five load settings and the advanced disclosure. |
| **Loaded** | What is resident now, with its resolved load config, the context length the engine allocated, the engine's own tokens per second, a keep-alive countdown, a pin toggle and Stop (which refuses while busy). Any render holding the device is a row here too, with its progress and a cancel. |
| **Runtime** | The engine set with the root each engine lives in, the hardware survey with reasons, the engine-kind→engine selection, the optional CUDA pack, and Update. |
| **Local API** | The loopback endpoint, the one bearer token with a copy button and a line saying it works on this machine only, JIT loading, keep-alive, maximum loaded models, and one line naming the platform's own OpenAI endpoint. |
| **Surfaces** | Who consumes this engine: each paired platform and each granted peer, the models each holds, and Revoke. Any detected Ollama or LM Studio is listed below them with the sentence that it manages its own memory and is not planned around. |
| **Account** | Unchanged; category 03 owns whether it stays. |

The desktop client's `Providers` page becomes **Compute** and stays read-only,
as `DESKTOP.md` requires: this computer, or the machine the engine runs on, plus
any detected Ollama or LM Studio and any cloud upstream, each with its model
count. The chat header chip keeps its "runs locally / runs in the cloud" tip.
The expert surface is the dashboard; the client stays a place where models are
disclosed, not configured.

### D13. What the TypeScript client becomes

`packages/platform/src/inference.ts` is rewritten, not extended:

- A **catalog subscription** over `GET /control/events` replaces the
  cache-forever `ensure()`. A restarted `hearthd`, a new download or a new
  external runtime appears without restarting `hearthp`.
- **`resolve(roleOrId, appId)` → `{ providerId, model }`** replaces the "first
  chat model" rule, and `runSessionTurn` resolves once per turn **before the
  first token**, then writes the real provider id on the entry.
- **The window and the used count are two numbers, and neither invents the
  other.** The **window** comes from `GET /control/models`, over the contract
  plane, so it works the same for a remote engine: `instance.contextLength`
  while the model is loaded — what an engine agreed to allocate, which is §10's
  "the engine's effective value" — and `plannedContextLength` before it is,
  which is the load config `hearthd` resolved and will ask for. The first
  composition of a turn may use the planned number, and every composition after
  the load uses the allocated one, which `--fit` may have reduced. A row that
  carries neither has no window at all: `apps.ts` composes nothing and the turn
  fails with `model_unavailable` naming the model, because `.catch(() => 16_384)`
  is an invented default hiding a missing input. The
  **used count** is §15 rule 10's: the engine's own `usage.prompt_tokens` from
  the final SSE frame (`stream_options: { include_usage: true }`) plus an
  estimate of what was appended since that frame, and only the first call of a
  turn estimates the lot. `usage` is carried on the `assistant` entry, so the
  composer's ring reads a measured number instead of counting characters.
- **The `utility` role always resolves to a device model.** Compaction and
  titling run on it, and compaction sends the whole transcript; resolving
  `utility` to whatever external or cloud model the session happens to use would
  disclose a whole conversation to Ollama, LM Studio or a cloud upstream as a
  side effect of a long chat. With no device model present, compaction fails
  with `model_unavailable` and the transcript stays where it is.
- **The `model/residency` frame reaches the surfaces.** `hearthp` subscribes to
  `GET /control/events` and relays load state as a new `PlatformEvent` member —
  `{ type: 'model/residency'; modelId: string; state: CatalogModelState;
  progress?: { receivedBytes: number; totalBytes: number } }` in
  `packages/contract/src/platform.ts`, with the Rust mirror in the same commit.
  Without it the desktop has no channel at all for load state, and §10's
  sentence would still describe an event no type admits.
- **Structured errors**: the provider maps a non-2xx into a code, and the
  overflow path keys on `context_overflow`. The prose match is deleted.
- **Tool calls execute when they exist**, whatever the finish reason.
- `sessionKey` is sent if D9's bench check chose the pinned slot;
  `HEARTHSCALE_CTX` is deleted from the production path.
- `GET /inference/usage` relaying to a route that does not exist is deleted.
- The desktop renderer's direct fetch of `127.0.0.1:7283` is deleted; the model
  list arrives on `GET /hello` and the relayed `GET /inference/models`, exactly
  as §10 and §12 say it must.
- **`ctx.models` is implemented or deleted, and open question 8 decides which.**
  It is declared in `packages/app-sdk/src/index.ts` with no handler in
  `packages/platform/host/app-host.cjs`, while §10 says apps reach models
  through it and nothing else. Implemented, it is `list`, `complete` and
  `cancel` on the app host against this resolver, with the app id as the
  resolver's second argument. Deleted, §10's sentence goes with it in the same
  commit. It does not stay declared and unreachable.

### D14. Deleted and replaced

| Deleted | Replaced by |
| --- | --- |
| `probe.rs` in full (nvidia-smi, the 8 GiB Vulkan assumption), and with it `state.rs`'s `probe` field, `engine.rs`'s `Probe` argument, `sd.rs`'s `Backend` import and `/local/host`'s `backend` and `vramBytes` | the hardware survey, `--fit`, and `/local/host`'s engines and devices |
| `state.rs`: `Slot`, `evict_to_fit`, `VRAM_RESERVE`, `ensure_resident`'s spawn path | the router client, the TTL sweeper, the GPU gate |
| `engine.rs`: `LLAMA_TAG`, the `Backend` enum, per-model spawn, the health poll, `free_port` | `engines.json`, one router child |
| `manifest.rs`: `include_str!`, `vram_bytes` for text models, `plugin_extensions`, `enabled_plugins`, `PluginManifestFile`, `PluginModelEntry` | `catalog.json` + `model.json` |
| `server.rs`: `/control/bundle`, `/control/downloads`, `/local/plugins`, `/local/plugins/{id}/{file}`; `/control/{load,evict,pull,provider/key}` from the shared router | the catalog document, the event stream, the local plane |
| `apps/inference/shell/ui/src/plugins.tsx` (the `new Function` runtime, the `controlUrl` hand-out) | nothing — §17 reversed in-process `require` plugins; §12 says the `controlUrl` hand-out goes |
| `contract/src/control.ts`: `TierBundle`, `DownloadProgress`, `ModelStatus.progress` | `ModelCatalog` and `CatalogModel` |
| `contract/src/app.ts`: `AppModel`, `AppProvider`, `AppManifest.models/providers`, their `app.schema.json` entries and the two enable-card lines | nothing; see open question 8 |
| `inference.ts`: `HEARTHSCALE_CTX`, the constant `providerId`, the forever cache | the resolver and the subscription |
| `apps.ts`'s `.catch(() => 16_384)` and `Shell.tsx`'s `?? 16384` | the row's `plannedContextLength` before a load and `instance.contextLength` after it, and `model_unavailable` when it carries neither |
| `ChatView.tsx`'s `JSON.stringify(messages).length / 4` ring | `usage.prompt_tokens` on the `assistant` entry plus the since-estimate (§15 rule 10) |
| `app-sdk`'s unhandled `ctx.models` — implemented on the app host, or deleted with §10's sentence | open question 8 decides which |
| `sd.rs`: the CUDA-only skip, the shared `%TEMP%` file name | the Vulkan/CPU/macOS builds and a per-request temp name |
| The `CorsLayer::permissive()` management hole | a bearer token and an origin allowlist |

### D15. Process boundaries, restated in one place

| Concern | Process |
| --- | --- |
| Model weights, engine binaries, downloads, residency, the GPU gate, cloud upstream keys | `hearthd` |
| Role resolution, per-turn provider disclosure, context budgets, compaction, the image-description path, session files | `hearthp` |
| Microphone capture, the composer, the model chip, the Compute page, the dashboard icon | the desktop client |
| Model management, discovery, engine selection, load defaults, connected surfaces | the dashboard (the server app) |

### D16. What this plan assumes, and what it provides

**Assumes from other categories:** 02 decides who may add a cloud upstream and
what the client's model chip offers; 03 owns accounts, pairing and whether the
dashboard's Account card stays; 08 owns the settings-page copy for Compute; 09
owns the design vocabulary the two new marks are reviewed against, while this
plan lands them in `packages/ui` with their `.design-sync/config.json` and
`packages/ui/CLASSES.md` rows; 10 owns the installer that carries the engine
binaries into the programs root, the third-party licence notices for those
binaries and for any curated weights, the signing that makes them run without a
SmartScreen wall, the onboarding step that offers the bundle choice, and the
update channel.

**Provides to other categories:** a catalog with per-model capabilities,
`maxContextLength` and the allocated `instance.contextLength`; a real provider
id per turn (02's disclosure, 04's transcript); the `model/residency`
`PlatformEvent` frame and the SSE that feeds it (08's loading states);
structured error codes (04's compaction and retry path); `capabilities.tools` as
the honest input to any per-model tool gating (04); the transcription route (the
composer's microphone); the vision description path (04's transcript
rendering).

---

## Build order

Each slice keeps the product working: it compiles, it ships, and the product
does everything it did before. Verification is by hand, on Simon's machine,
through the real product — the desktop chat window, the dashboard window, and
`hearthscale doctor`.

**A slice whose scope is one of the open questions below is tagged
`[needs Simon]`, and every open question names the slices it blocks.** No tagged
slice starts before its question is answered, because an agent that starts one
builds the wrong scope rather than a smaller one. Only slices 2, 3, 4, 9 and 11
are decided end to end today.

**1. Engine artefacts and the hardware survey — [needs Simon: question 6]**
Goal: engines become versioned, surveyed, selectable artefacts.
Changes: new `engines.rs`; `engine.rs` loses `LLAMA_TAG` and the `Backend`
enum's asset tables; `engines.json` recording every engine, the root it lives in
and `selected`; the survey and its status enum; `GET /local/survey`,
`GET /local/engines`, `POST /local/engines/{install,select}`; llama.cpp moves to
a current pinned build, installed under
`%LOCALAPPDATA%\Programs\Hearthscale\Inference\engines\`, with an optional pack
downloading into the data root. `probe.rs` stays until slice 2: `daemon.rs`,
`engine.rs`, `sd.rs`, `state.rs` and `server.rs` all read it, and a slice that
does not compile is not a slice.
Verify: on the NVIDIA desktop the survey names CUDA and Vulkan compatible, the
Runtime page shows which root each engine lives in, and the CUDA pack installs.
Then rename the CUDA folder: the survey reports `missingLibraries`, the Runtime
page states the selected engine, that reason and the compatible engines beside
it, the log records it once, and a chat turn answers `engine_failed` naming the
reason. The turn succeeds only after Vulkan is selected on the Runtime page,
which is a recorded act. Nothing descends by itself, because a silent descent is
the fallback D4 forbids.

**2. Router mode, the model library layout and the prompt cache — [agent]**
Goal: one `llama-server` in router mode owns every GGUF model; the supervisor
shrinks.
Changes: **D9's bench check first**, with its result written into this plan
under D9 and only the winning mechanism built; a router client (`GET /models`,
`POST /models/load|unload`, `GET /models/sse`); one child started with
`--no-models-autoload`, `--fit`, `--fit-target 1536` and `--cache-ram`;
`state.rs` loses `Slot`, `evict_to_fit`, `VRAM_RESERVE` and its `probe` field;
`engine.rs` loses per-model spawn, the port allocator, the health poll and its
`Probe` argument; `sd.rs` loses its `Backend` import; `server.rs`'s
`/local/host` swaps `backend` and `vramBytes` for the survey's engines and
devices; **`probe.rs` is deleted in this commit**, and each of those five
readers changes with it, so the tree compiles at every step;
models move to `<publisher>/<model>/` with `model.json`; `hearthscale.ini` is
written from the library, carrying `np` in its `[*]` globals if the pinned slot
won the bench check; the TTL sweeper; the GPU gate, which in this slice only
admits turns, because nothing holds the device exclusively until slice 4;
`llama-fit-params` behind `POST /local/models/estimate`.
Verify: two models resident at once on the 12 GB card; a third load evicts the
least-recently-used one; a request naming an unloaded model is refused by the
router instead of loading it, which is how autoload being off is seen; a chat
turn while a model loads does not overcommit; an idle model unloads after ten
minutes and the next turn reloads it; the second turn of a long session reaches
its first token measurably sooner than the first, and the number is recorded.

**3. The catalog, the two planes and the TypeScript client — [agent]**
Goal: one catalog document, push instead of polling, a management plane a web
page cannot reach, and a client that reads all of it. **One slice, because the
routes and their only callers cannot move apart** — `inference.ts:173`,
`server.ts:302` and `Shell.tsx:322-327` are the whole readership of
`/control/bundle`, and a token added before they move breaks every turn. Two
commits.
Changes, commit A — `hearthd` grows the new surface: `GET /control/models`
returns the D6 document; `GET /control/events` carries `model/residency`,
`download/progress`, `engine/state` and `catalog/changed`;
structured error bodies; `/control/health` reports real engine state; the
mutating routes appear under `/local/*`; `contract.rs` and
`packages/contract/src/control.ts` change together.
Changes, commit B — every caller moves and the old surface dies in the same
commit: `packages/platform/src/inference.ts` rewritten (subscription,
`resolve()`, the window read from the row — `plannedContextLength` before a load
and `instance.contextLength` after it — the used count from `usage`, structured
codes, `HEARTHSCALE_CTX` deleted);
`packages/contract/src/platform.ts` gains the `model/residency` frame and
`usage` on the `assistant` entry, with the Rust mirror; `server.ts` writes the
resolved provider id per turn, relays the residency frame, keys overflow on the
code, and drops both the `/inference/usage` relay and the
`models -> /control/bundle` relay; `apps.ts` loses `.catch(() => 16_384)`;
`loop.ts` executes tool calls whatever the finish reason; `Shell.tsx` loses the
direct fetch of port 7283 and its `?? 16384`; `ChatView.tsx`'s ring reads
`usage` instead of counting characters; and `hearthd` deletes `/control/bundle`
and `/control/downloads`, moves `/control/{load,evict,pull,provider/key}` off
the shared router, puts the bearer token on every loopback route, replaces
`CorsLayer::permissive()` with the origin allowlist, and deletes the plugin scan
and `shell/ui/src/plugins.tsx`.
Verify: the dashboard updates the instant a model loads, with no poll in the
network log; `curl` on loopback without the token gets 401; a page in Chrome
calling `/local/quit` fails; a paired peer can chat but cannot load, pull or
delete; a turn on the utility model records the utility model's provider and the
context the engine allocated; the composer's ring matches the engine's
`prompt_tokens` after the first turn; a deliberately over-long session compacts
once and completes; with `hearthd` stopped the chip says the engine is absent
and no ring is drawn at all.

**4. Image renders as a queued job — [agent]**
Goal: images run on the engine this machine has, and never at chat latency.
Changes: `sd.rs` widened to the Vulkan, CPU and macOS-arm64 assets, the
CUDA-only skip deleted, a per-request temp file name; the render queue with job
ids; the gate's `closing` and `held` states driven by a render, which unloads
every resident model as it enters; `render/progress` added to `/control/events`;
`POST /v1/images/generations` gains `size`, `steps`, `seed` and
`negativePrompt` and answers a job id, with `GET /control/renders/:jobId` and
`POST /control/renders/:jobId/cancel` beside it, and the platform's `/v1` relay
in `packages/platform/src/server.ts` changes in the same commit; a machine whose
engine cannot run the image model sees the row `unavailable` with
`engine_absent` rather than a 4.27 GB download it can never use, which is the
rest of defect 10.
Verify: render an image on the Vulkan path while a chat model is resident, and
watch every resident model unload as the render enters; cancel a render mid-way
and see the job end and the device freed; send a chat turn while a render holds
the device and see it fail at once with `no_capacity` naming the job and its
progress, then succeed after the render ends; submit two renders and see the
second queue rather than run.

**5. Downloads, disk and delete — [needs Simon: questions 2, 9 and 13]**
Goal: no unconsented 7 GB, and a library the user controls.
Changes: `catalog.json` is read from the programs root and never fetched;
`daemon.rs`'s unconditional first-run download is deleted, and **a first run
downloads nothing at all until slice 13's tier decision lands** — a fresh
install has its engines, an empty library and a page that says so; resumable
`.partial` downloads with pause, cancel and delete; the free-disk check on every
pull; a failed download resets the row to `absent` and says why; a pull is one
job over the whole `files[]` set and the row reaches `present` only when every
file has landed and verified; `POST /local/models/pull|cancel`,
`DELETE /local/models/:id`.
Verify: pulling a 4 GB model on a nearly full disk refuses with the byte
numbers; pausing, quitting, restarting and resuming finishes the same file;
pulling a vision model brings weights and `mmproj`, and the row stays
`downloading` until both have verified; pulling a sharded model brings every
numbered shard and verifies each; deleting a model frees the disk and the row
goes back to `absent`; a corrupted `.part` is caught by hash and re-fetched,
never loaded.

**6. Load settings and per-model defaults — [needs Simon: question 13]**
Goal: LM Studio's settings, in the order LM Studio learned to give them.
Changes: `LoadConfig` (the public five, then the advanced set); resolution
engine default → `defaults.load` → the user's per-model default → the request;
the resolved config echoed; the V-cache validation error;
`PUT /local/models/:id/defaults`.
Verify: setting `contextLength` to 32768 on the 4B model and reloading shows
32768 in the echo, in `instance.contextLength` on the Loaded page, and in the
composer's ring; asking for a V-cache quantisation without flash attention
returns a message that names the reason; loading the same model at
`gpuOffload: 0.5` and at `max` and sending the same prompt shows the engine's
own tokens per second fall on the Loaded page — the setting is observable
because that number is reported, not because it is felt.

**7. The dashboard — [needs Simon: questions 1, 2 and 10]**
Goal: the surface Simon described, built from `packages/ui`.
Changes: `apps/inference/shell/ui` rebuilt as Discover, My models, Loaded,
Runtime, Local API, Surfaces, Account; `GET /local/discover*`,
`GET /local/surfaces`, `GET|PATCH /local/settings`, `POST /local/hf-token`; the
Loaded page's tokens-per-second and allocated-context readouts. The marks, in
one commit: a new dashboard mark in `packages/ui/src/shell-icons.tsx`, picked
and named on remixicon.com; the `UiIconName` union in
`packages/ui/src/ui-icons.tsx` losing `providers` and gaining `compute` with its
glyph beside it; both entered in `.design-sync/config.json` with their
`@category` tag and in `packages/ui/CLASSES.md`; `packages/ui` rebuilt, because
the desktop consumes `packages/ui/dist`; the settings nav label; the desktop's
top-row icon. This plan lands them and category 09 reviews them against the
vocabulary.
Verify: search "qwen3" in Discover, download a quantisation, see it in My
models, load it, see it in Loaded with its keep-alive counting down and the
engine's tokens per second moving while a turn runs, use it in the desktop chat,
and see the desktop appear in Surfaces holding it; the settings nav shows the
Compute mark, not the old package glyph.

**8. Ollama and LM Studio — [needs Simon: question 3]**
Goal: an existing user's library appears, and we depend on neither.
Changes: a 500 ms probe of `127.0.0.1:11434` (honouring `OLLAMA_HOST`) and
`127.0.0.1:1234`, run when the dashboard or the Compute page opens and when a
proxied request fails, never on a timer; `POST /api/show` for Ollama's context
length, template and capabilities, and `GET /api/v0/models` for LM Studio's
`max_context_length` and `state`; **a runtime that reports no context length
gives a row `unavailable` with `reason: "context_unknown"` that cannot be
chosen**, because a window we invented is the invented default rule 3 forbids;
their catalogues merged as `location: "external"` with
`provider: "ollama:local"` / `"lmstudio:local"`; chat proxied to their
OpenAI-compatible routes; `GET /local/runtimes`; the sentence on Compute and
Surfaces that the runtime manages its own memory and is not planned around.
Verify: with Ollama running, its models appear in the desktop chip under a
heading that is not "on this device", each carrying the context length
`/api/show` reported; a turn on one records `ollama:local` on the entry; a long
session on an Ollama model compacts on a device model, and the Loaded page shows
that device model loading for the compaction; stopping Ollama makes the next
turn on one of its models fail with `upstream_unavailable`, and its rows leave
the list on the next catalog read without breaking a `hearthd` turn.

**9. Vision for a text-only primary — [agent]**
Goal: Simon's Bionic idea, honestly rendered.
Changes: a `vision` role model with its `mmproj` in the catalog;
`capabilities.vision`; multimodal content parts accepted on
`/v1/chat/completions`; the describe-and-replace path in `hearthp` with the
cache, the 512-token cap, the ten-image cap, serial description and the
untrusted labelling; the three failure texts; the transcript's collapsed
"described by" disclosure, its reprocess action, and the sentence for a request
that needs the pixels.
Verify: drop a screenshot of a compiler error into a chat on the text-only 4B
model; the reply quotes the error text; the disclosure shows the description and
names the model; reprocess produces a second description; the same image asked
the same question a second time does not call the vision model again; with the
vision model deleted the entry reads "could not be described:
vision_model_absent" and the turn still completes; eleven images describe ten
and name the cap.

**10. Voice dictation — [needs Simon: questions 4 and 12]**
Goal: press-to-talk into the composer.
Changes: the transcription arm question 12 chose — a `whisper.cpp` engine arm,
or Qwen3-ASR through the router — and a `transcribe` role;
`POST /v1/audio/transcriptions` proxied; renderer capture with `getUserMedia`
and an `AudioWorklet`; a microphone button in the composer beside the `+` menu;
a `dictation.toggle` command in `COMMANDS`
(`apps/desktop/src/renderer/src/shell/keybindings.ts`) with one default
combination — **press to start, press again to stop**, because
`<shared>/keybindings.json` is a flat map of command id to one canonical
combination with no keyup half, and inventing one would change the shipped
keybinding design for a single feature; the recording saved into the session's
`files/`; the `DESKTOP.md` decision for the composer control lands in the same
commit.
Verify: press the key, speak two sentences, press it again, and the text lands
in the composer within about a second on the desktop; the GPU model stays
resident throughout; revoking the microphone permission produces a clear message
and no crash; on a machine with no transcription engine the button is absent
rather than disabled.

**11. Supervision, logging and the drain — [agent]**
Goal: §3.3 and §3.4, built.
Changes: attach-or-spawn against the well-known port, a pid file swept at the
next start, a Windows Job Object so children die with the daemon, a rotating log
under the data root, a drain on shutdown, the tray label "Quit Hearthscale
(inference)", and the version on `/control/health` for the update card.
Verify: two `hearthd` starts leave one daemon; killing the daemon with Task
Manager and starting it again leaves no stray `llama-server.exe` and no stray
`sd-cli`; `hearthscale doctor` prints the engine version and the log path; the
log rotates at its cap.

**12. Cloud upstreams re-homed, and the app-facing model surface settled —
[needs Simon: question 8]**
Goal: one place a cloud upstream is configured, with the key in the keychain,
and no declared model surface left unreachable.
Changes: `providers.json` and `POST /local/providers/:id/key` replace the plugin
folder scan; `cloud_chat` keeps proxying; the dashboard gains the provider rows;
per-turn disclosure already carries `cloud:<provider>`; whatever question 8
decides for `AppModel`, `AppProvider`, `AppManifest.models/providers`, their
`app.schema.json` entries and the two enable-card lines lands here; and
`ctx.models` is either implemented on `packages/platform/host/app-host.cjs` as
`list`, `complete` and `cancel` against D13's resolver, or deleted from
`packages/app-sdk/src/index.ts` with §10's sentence in the same commit.
Needs Simon because "who may add one" is category 02's product decision, §10
today says only an app may declare one, and deleting `ctx.models` reverses a §10
sentence.
Verify: add an upstream with a key on the dashboard, pick its model in chat, and
see `cloud:<provider>` on the turn and the cloud mark in the chip; and, if
`ctx.models` is implemented, a real app lists the catalog and completes a turn
through it, with the app's own id on the entry's provider disclosure.

**13. Tier bundles and the reference machines — [needs Simon]**
Goal: what a first run actually downloads.
Changes: `catalog.json`'s tiers filled in; the survey picks one; onboarding
offers the choice (§3.5).
Needs Simon because §14 lists reference machines and tier contents as open, and
because each curated row's **weight licence** must be read and accepted before a
release may carry or fetch it, and legal is an open area.
Verify: a scratch profile first run on the desktop offers the surveyed tier,
downloads it with progress, and reaches a first reply without a manual step.

**14. macOS and Linux — [blocked: a Mac and a Linux machine to verify on; needs
Simon: questions 7 and 11]**
Goal: the daemon stops being Windows-only.
Changes: `paths.rs` per platform, naming both roots on each — macOS programs in
`/Applications/Hearthscale Inference.app` with data in
`~/Library/Application Support/Hearthscale/inference`; Linux programs in
`~/.local/lib/hearthscale/inference` with data in
`~/.local/share/Hearthscale/inference` — the macOS arm64 and Linux asset tables;
the `.exe` assumptions removed; Metal through llama.cpp, and MLX only if
question 11 says so; unified-memory budgeting against total RAM rather than a
GPU number; the Linux token custody rule, an owner-only file under the data
root, because a headless box answers no Secret Service.
Verify: on the Mac, a chat turn, an image and a transcription, with the
dashboard showing Metal in Runtime; on the Linux box `hearthd` mints its token
into the owner-only file, `ls -l` shows `0600`, the dashboard's Local API page
shows that same token, and a request without it gets 401.

**15. Speech output and hands-free — [needs Simon]**
Goal: the product speaks back, if it should.
Changes: a `speech` role on Kokoro-82M through sherpa-onnx;
`POST /v1/audio/speech`; Silero VAD in the renderer for hands-free stop.
Needs Simon because it is a product judgement, not a technical one, and because
full-duplex conversation is a hardware-tier promise. **No work starts until he
answers**; the slice is written down so its shape is known.
Verify, if it is built: a reply is spoken on the desktop while the model is
still generating; interrupting by speaking stops playback within about half a
second; with speech off, nothing loads the speech model at all.

---

## Open questions for Simon

Each question carries the slices it blocks. A slice whose question is
unanswered is tagged `[needs Simon]` in the build order and does not start.

1. **Do the LM Studio settings reach a user at launch, or only the dashboard's
   expert pages, and what does §1 promise afterwards?** §1 says today: "they do
   not pick models, quantizations or context sizes; they install one app and it
   works." Both answers change that sentence, because the dashboard is a surface
   of the same product, opened by an icon this plan puts in the desktop's top
   row: Discover offers a Hugging Face search with a quantisation choice, My
   models offers a per-model Defaults gear with a context length, and Runtime
   offers an engine. So this is an amendment to approve, not a choice that
   leaves §1 alone. Recommended default: **§1 gains a dated amendment** reading
   *"The default path picks nothing: a first run surveys the machine, takes the
   bundle it offers, and never asks about a model, a quantization or a context
   size. The dashboard is a separate surface a person opens on purpose, and
   everything an expert would change lives there."* The desktop client stays
   read-only about models (Compute page, chip tip). If you would rather the
   client itself gained a settings page, §1's first paragraph needs a different
   amendment and the client grows a surface this plan does not design.
   *Blocks: slice 7, and the §1 item under Canon changes.*

2. **Is Hugging Face discovery in scope at launch, or curated-only?**
   Curated-only removes the quantisation problem entirely and makes every new
   model a Hearthscale release. Recommended default: curated in onboarding, full
   Hugging Face search in the dashboard, because your bullet asks for it and
   because it is the difference between a product and an appliance. If
   curated-only wins, slice 7 loses Discover, slice 5 keeps only the catalog
   path, and `GET /local/discover*` and `POST /local/hf-token` are not built.
   *Blocks: slices 5 and 7.*

3. **Ollama and LM Studio: read-only detection, or management?** Recommended
   default: read-only — list, proxy, never install or load. Managing another
   vendor's daemon means owning its failures, and an external runtime is outside
   our GPU gate either way (D1). If you want management, it is a second engine
   surface and roughly doubles slice 8.
   *Blocks: slice 8.*

4. **Voice at launch: dictation only?** Recommended default: yes — press-to-talk
   into the composer, nothing more, because a local 20B model's first token can
   exceed the whole conversational budget on mid-tier hardware and Bionic
   shipped exactly this. Choosing hands-free adds VAD, a turn detector as a
   third resident model, text-to-speech, and a latency promise we must defend.
   *Blocks: slices 10 and 15.*

5. **Video: does any launch bundle carry a video model?** The engine can already
   do it — `sd-cli` runs Wan 2.2 and LTX-2.5 — but a five-second clip is minutes
   on consumer hardware and it would be the first feature where local is
   visibly worse than a cloud service. Recommended default: no video model
   ships; the capability stays in Deferred with its trigger. If it ships, it is
   a queued background job with progress and cancel, never a chat-latency call —
   slice 4's queue is the shape it would use.
   *Blocks: slice 13 (what a bundle contains). Slice 4 is unaffected.*

6. **CUDA: a 645 MB optional download, or the default for NVIDIA machines?**
   Recommended default: Vulkan ships in the installer for everyone and CUDA is
   an offered "make it faster" pack when the survey finds an NVIDIA GPU, so no
   first run waits on 645 MB. If CUDA becomes the default, the installer grows
   or the first run gains a long download, and D4's platform table changes.
   *Blocks: slice 1.*

7. **Which platforms ship at launch?** Today `hearthd` cannot run outside
   Windows at all. Recommended default: Windows x64 at launch, macOS arm64 in
   the first update, because the Mac work is blocked on a machine to verify it
   on; macOS x64 and Linux arm64 are out of scope in either case. If macOS ships
   at launch, slice 14 moves before slice 7 and needs hardware.
   *Blocks: slice 14.*

8. **Do we delete app-declared models and providers, and what becomes of
   `ctx.models`?** Nothing produces `AppModel` or `AppProvider`, `hearthd` reads
   a different folder with a different id namespace than §10 states, and
   `ctx.models` is declared in `packages/app-sdk/src/index.ts` with no handler
   in `packages/platform/host/app-host.cjs` while §10 says apps reach models
   through it and nothing else. Rule 2 forbids stubs for capabilities nothing
   calls, so all three cannot simply stay. Recommended default: **delete
   `AppModel`, `AppProvider` and the manifest fields, and implement `ctx.models`
   as `list`, `complete` and `cancel` on the app host against D13's resolver** —
   an app then reaches models the way §10 says, and declares none. Record the
   deletion in `SOMEDAY.md` with the trigger "the first app that declares its
   own model or upstream", and re-home cloud upstreams onto `hearthd`'s own
   configuration. This reverses a §10 paragraph, so it must be written down. If
   you would rather drop `ctx.models` too, §10's sentence goes in the same
   commit; if you keep app declarations, slice 12 grows a `PUT /local/app-models`
   bridge and the enable card keeps its two lines.
   *Blocks: slice 12, which lands every part of this answer.*

9. **Bring your own model, and gated repositories.** §10 says BYO is "tolerated,
   not supported". A dropped-in GGUF is invisible today because the library is
   built from a list. Recommended default: the library is a folder scan, so a
   file dropped into `models/<publisher>/<name>/` with a `model.json` appears —
   tolerated, with no UI — and a Hugging Face token for gated repositories is
   accepted on the dashboard and stored write-only in the keychain. If tokens
   are out of scope, Llama- and Gemma-class gated repositories cannot be
   downloaded at all.
   *Blocks: slices 5 and 7.*

10. **Does the dashboard keep its Account card and `link.rs`?** It points at
    `https://app.hearthscale.com`, the deleted host, and §11 moves linking into
    `hearthp`. Recommended default: category 03 decides; until then the card
    stays and this plan does not touch it. If linking moves first, slice 11
    deletes `link.rs` and `device-token.json`.
    *Blocks: slices 7 and 11.*

11. **Does MLX ship on Apple silicon at launch?** Your bullet says "i want mlx
    support too", and the plan answers it against you, so here is the decision
    rather than a silent no. Measured: MLX beats llama.cpp's Metal backend
    1.4–3× on generation, and Apple's own M5 figures show 4.06× time to first
    token. Against that: prefill is MLX's weak spot, the API is still moving,
    and reaching it means either shipping a Python runtime inside the app or
    depending on `mlx-rs`, an unofficial binding over `mlx-c`. Recommended
    default: **no** — ship llama.cpp `bin-macos-arm64` with Metal, and keep MLX
    in `SOMEDAY.md` with the trigger already written there. It blocks nothing at
    launch, because macOS itself is question 7.
    *Blocks: slice 14, and the MLX trigger in `SOMEDAY.md`.*

12. **Transcription: Qwen3-ASR inside the router, or whisper.cpp as a third
    engine?** This is the bake-off D11 names, and it is a quality judgement no
    document can make. `ggml-org/Qwen3-ASR-0.6B-GGUF` inside `llama-server`
    removes an engine, a per-OS binary set and a separate download, and it works
    on all four platforms in D4's table. whisper.cpp is the known quantity, but
    it publishes no macOS CLI or server and no Windows arm64 asset, so choosing
    it removes transcription from two of those four platforms until someone
    builds it from source. **The method is a listening test**: twenty recordings
    from your own microphone — a quiet room, background music, technical
    vocabulary, an accent, and one at arm's length — transcribed by both arms and
    read side by side. Recommended default: Qwen3-ASR inside the router, unless
    the listening test shows a clear loss.
    *Blocks: slice 10, and it changes D4's platform table and D5's layout.*

13. **Is the settings set the public five plus seven advanced, and no more?**
    Your bullet asks for "all the settings that LM Studio has for models", which
    is roughly sixty. This plan ships `contextLength`, `gpuOffload`,
    `flashAttention`, `kvCacheOnGpu` and `evalBatchSize` in the open, then
    `kCacheQuant`, `vCacheQuant`, `cpuThreads`, `parallel`, `keepInMemory`,
    `mmap` and `seed` behind one disclosure — twelve, and LM Studio itself
    publishes only the first five. Sampling is not on this list at all: it
    travels in the request body and belongs to `hearthp`, which is why
    `model.json` carries no `defaults.sampling`. Recommended default: twelve,
    and a thirteenth is added only when something cannot be done without it.
    *Blocks: slices 5, 6 and 13.*

---

## Canon changes

Every item lands in `docs/PLATFORM.md`, `docs/DESKTOP.md` or `docs/SOMEDAY.md`
in the same commit as the slice that builds it, dated 2026-09-05, per
`AGENTS.md:210-215`.

**`PLATFORM.md` §1 — add a dated amendment.** The dashboard this plan builds
offers a Hugging Face search with a quantisation choice, a per-model context
length and an engine selection, and it is a surface of the same product, opened
by an icon in the desktop's top row. §1's sentence — "They do not pick models,
quantizations or context sizes; they install one app and it works" — cannot
stand unchanged beside it. Add: *"The default path picks nothing: a first run
surveys the machine, takes the bundle it offers, and never asks about a model, a
quantization or a context size. The dashboard is a separate surface a person
opens on purpose, and everything an expert would change lives there and nowhere
else."* Open question 1 approves this wording or replaces it; either way §1
changes, and the plan does not pretend otherwise.

**`PLATFORM.md` §3.5 — no change, and that is the point.** The shipped engine
set installs under `%LOCALAPPDATA%\Programs\Hearthscale\Inference\engines\`
with the programs, so `--uninstall` removes it and "an uninstaller never
touches a data root" keeps working. Only a downloaded optional pack lives in
the data root.

**`PLATFORM.md` §10 Inference — amend.**

- Replace "The core holds one `InferenceProvider` per configured inference
  client and the model catalog from `hearthd`'s control API" with: *"The core
  holds one client per configured inference host and one merged catalog. Each
  catalog row carries its own provider id, its capabilities, the context length
  the weights support and, while it is loaded, the context length the engine
  allocated; the core resolves a role or an id to a row before the first token
  of a turn and records that provider id on the entry."*
- Add, beside "the engine's effective value": *"That value is the context length
  the engine allocated for the loaded instance; before a load it is the context
  length the residency plan resolved and will ask the engine for. A row that
  carries neither has no window, and a turn that needs one fails with
  `model_unavailable` rather than composing against a number nobody agreed
  to."*
- Add: *"The `utility` role always resolves to a model on the device. Compaction
  sends a whole transcript, so it never runs on an external runtime or a cloud
  upstream as a side effect of a long session; with no device model present,
  compaction fails."*
- Add: *"`hearthd` runs one `llama-server` in router mode for every GGUF model.
  The residency plan is `hearthd`'s — provenance decides lifetime, a model the
  user loaded is pinned and a model a turn loaded expires on a keep-alive — and
  the memory arithmetic is the engine's `--fit`, measured against free device
  memory, never a written estimate."*
- Add: *"`hearthd` serves two planes. The contract plane reads the catalog,
  subscribes to events and uses models, and is served on loopback and to granted
  peers. The local plane changes the host — loads, pulls, deletes, engine
  selection, keys — and is loopback only. A granted peer may use models, never
  administer them. There are two principals and the channel decides which one
  applies: on loopback the principal is one bearer token the operating system
  holds; over iroh it is the granted endpoint id, and no token is sent."*
- Add: *"Model kinds are text, vision, image, transcription, embedding and
  speech. A model kind reaches the product only through a role in the catalog;
  a new kind is a role and an engine arm, never a new plane."*
- Add: *"A text-only chat model meets an image through a vision model: the
  platform replaces the image part with a fenced description, labelled derived
  and untrusted, naming the model that wrote it. This is the only route to text
  inside an image (§7.10)."*
- Replace "Voice is a v0.5 capability" with: *"Voice is dictation the user
  starts and stops: the microphone is the client's, the model is `hearthd`'s,
  the turn is `hearthp`'s. Recordings live in `sessions/<id>/files/` under the
  artifact budget. Hands-free conversation and speech output are not decided."*
- Delete or amend the app-declared models and providers paragraph, and settle
  `ctx.models` in the same commit, per open question 8.
- **Only if D9's bench check rules out the pinned slot**: replace "The
  generation request carries a stable session key so `hearthd` can pin a session
  to an engine slot" with *"The prompt cache is the engine's, sized and kept by
  `hearthd`; a session's prefix is matched, not pinned."* A contract field with
  no reader would otherwise stay declared, and rule 2 forbids that.

**`PLATFORM.md` §6.3 — amend** the inference relay row: `GET /inference/usage`
is struck; `GET /inference/models` returns the merged catalog; the platform
subscribes to `hearthd`'s event stream rather than polling and relays load state
to its own surfaces; and an image request answers a job id, with its progress on
the event stream, because a render is minutes long.

**`PLATFORM.md` §6.4 — amend the event list**: `PlatformEvent` gains
`{ type: 'model/residency'; modelId; state; progress? }`, which is the frame
§10 already names and no type admitted. `hearthd` emits `model/residency` on
`GET /control/events` and `hearthp` relays it; there is no second name for it.

**`PLATFORM.md` §14 Open — strike** "The server app's UI stack (Tauri today)"
(it stays Tauri, rendering `packages/ui`), and strike "Reference machines and
tier-bundle contents" once slice 13 lands. Leave "Embeddings: per model or one
resident small model" open, and note that this plan builds **neither** the
choice nor the route: `POST /v1/embeddings` lands with the first caller. Leave
the router taxonomy open.

**`PLATFORM.md` §13 Build status — amend**: the §10 remote engine is still
unverified for want of a second machine; `model/residency` now has both a frame
in `PlatformEvent` and an emitter in `hearthd`.

**`DESKTOP.md` §1 — add a dated decision**: *"The `Providers` page is renamed
**Compute** and stays read-only: it names the machine the engine runs on, any
detected external runtime and any cloud upstream, with a model count each, and
it says of an external runtime that it manages its own memory. The top row gains
an inference mark beside help that opens the inference dashboard when the engine
is on this computer, and names the machine when it is not."*

**`DESKTOP.md` D17 — add a dated decision** for the composer control:
*"The composer carries a microphone button beside the `+` menu. It starts and
stops dictation, and it is absent — not disabled — on a machine with no
transcription engine."* And **`DESKTOP.md` D13 — add**: *"`dictation.toggle` is
a command like any other: one canonical combination, press to start and press
again to stop. A press-and-hold binding has no expression in
`<shared>/keybindings.json` and none is invented for it."*

**`SOMEDAY.md` Inference — rewrite.** Retire "detecting and tunneling existing
runtimes (Ollama, LM Studio)": slice 8 builds it. Keep MLX with a sharper
trigger, which open question 11 confirms or overrides: *"a Mac in the reference
set and a measured win over llama.cpp's Metal backend on it, prefill included."*
Keep datacenter engines and the 1–4B tier. Add, each with its trigger:

- *"Speculative decoding (draft models and multi-token-prediction heads).
  Trigger: a bundle model publishes MTP heads, or a measured 1.5× on the
  reference machine."*
- *"Local video generation. `sd-cli` already runs Wan 2.2 and LTX-2.5. Trigger:
  a reference machine that renders a five-second clip in under two minutes, and
  a queued background job surface with progress and cancel."*
- *"Speech output and hands-free voice. Kokoro-82M on sherpa-onnx, Silero VAD in
  the renderer, a semantic turn detector as a third resident model. Trigger:
  dictation shipped and a hardware tier that answers within the conversational
  budget."*
- *"App-declared models and cloud upstreams. Trigger: the first app that
  declares its own model or upstream."* (If open question 8 goes that way.)
- *"More than one loaded instance of one model, with per-instance configs.
  Trigger: two apps that need different context lengths for the same weights."*

**Fires at launch** from the existing SOMEDAY list, and named here because this
plan's data root grows: *"Backup, export and delete-everything — trigger: the
first install by someone outside the project."* A model library of tens of
gigabytes and a keychain-held engine token both belong in that answer. Category
10 owns it.

---

## Deferred

| Left out | Trigger that brings it back |
| --- | --- |
| **MLX on Apple silicon** (open question 11) | A Mac in the reference set and a measured win over llama.cpp's Metal backend on it, prefill included. Shipping a Python runtime inside the app to reach `mlx_lm.server` is not acceptable; a Rust binding over `mlx-c` is the only route. |
| **Speculative decoding and RoPE overrides** | A bundle model with MTP heads, or a measured 1.5× on the reference machine. Both are experimental in LM Studio's own SDK; prompt caching is the bigger win on a personal machine and ships now. |
| **Video generation** | A reference machine that renders a five-second clip in under two minutes, plus a queued job surface with progress and cancel. The engine can already do it; no launch bundle carries a model. |
| **Speech output and hands-free conversation** | Dictation shipped, and a hardware tier that answers inside the conversational budget. |
| **A semantic turn detector** | Hands-free voice being built at all. |
| **Multiple loaded instances of one model** | Two consumers needing different load configs for the same weights. LM Studio's `loaded_instances` array is the shape to adopt; one slot per model is simpler and probably right. |
| **Embeddings as a product capability, and `POST /v1/embeddings` with it** | The first memory work (§10 already says so). `llama-server` serves the route already; `hearthd` proxies it when something calls it, and not before. |
| **A datacenter engine (vLLM, SGLang)** | The enterprise GPU-server shape, which is a different product. |
| **`model.yaml` / modelyaml.org adoption** | The LM Studio catalog becoming worth consuming directly, and the spec leaving Draft. |
| **Per-app model configuration** | Two apps that disagree about a model's settings. It is a new permission surface and needs a product answer about who wins. |
| **Parakeet for transcription** | A decision that CC-BY-4.0 attribution in an about screen is acceptable. |
| **A global voice keyboard that types into other applications** | A decision that Hearthscale wants a surface outside its own window; it drags in operating-system accessibility permissions. |
| **Serving the engine on the local network** | Never, as an open bind. The remote path is iroh with pairing, which is authenticated and revocable; an open port on a home network is not. |
