# The inference plane, specified

Status: **decided 2026-08-16; solo build on `feat/greenfield`.** After talking
to Andi, T-R3x3r builds the whole greenfield restructure alone as a trial —
including the inference plane that
[`08-product-vision.md`](08-product-vision.md) had assigned to Andi. The
branch stays separate: **no merge to `main` for the duration of this trial**,
which supersedes (by being stricter than) 09's "not until the webapp is
rewired" rule. Everything 08 settled still stands; this document only fills in
the inference plane and the webapp rewiring that 08 and
[`09-repo-structure.md`](09-repo-structure.md) left as headings.

## Decisions made 2026-08-16

1. **The webapp goes dark to the server.** The frozen demo chat is rewired
   from the deleted broker relay to iroh, browser-to-device, end-to-end
   encrypted. Conversations never touch our database again: `apps/api` keeps
   accounts and the device-key directory and stores no message content; the
   relay-era chat-persistence paths in `apps/api` (already marked dead in 09)
   are pruned in this work. Conversation history lives **on the device, in
   the harness plane's session store** — never in our database and never in
   the browser, which holds only its device keypair and render state.
2. **The webapp is a second remote surface of the desktop harness**
   (amended 2026-08-16, same day — an earlier draft had it dial the
   inference client directly, which left history homeless). It is a client
   of the same session API the phone uses, over iroh: it lists the device's
   sessions, opens them, sends turns, renders the event stream. History
   therefore lives where the desktop UI's and the phone's history lives, and
   a browser is just another window onto it. Two things keep the web freeze
   (08 decision 3) real under this shape:
   - **The web grant is chat-scoped.** Like every surface, a browser key is
     approved on the desktop into a standing, revocable grant — but unlike
     the phone's grant, the web grant cannot answer consent cards, and web
     sessions run with tools disabled (chat and image only). A hijacked
     browser session can talk to a model; it cannot approve a mutation.
   - **No new web surface work** beyond this rewiring, per 08.
   The consequence: the demo requires the desktop app, not just the
   inference client. That is the funnel working as intended — the web demo
   demonstrates the product, and the product is the desktop app.
3. **One serving engine for v0: llama.cpp, supervised, process-per-model.**
   The Rust core is a supervisor, not an inference engine. It owns the
   catalog, downloads, hardware/backend selection, residency and eviction,
   and serves `packages/contract`; actual token generation happens in
   `llama-server` child processes it spawns and kills, one per resident
   model. Image generation (v0's second specialist) uses
   `stable-diffusion.cpp`, and voice (v0.5) `whisper.cpp` — the same
   ggml family, same GGUF quantization ecosystem, same supervision shape.
4. **Engines are an adapter boundary, not a commitment.** The tier-bundle
   manifest maps every model to an engine, a quantization and launch
   parameters, so adding an engine is a new adapter plus a manifest entry —
   invisible above the contract. Datacenter engines (vLLM, SGLang) are
   explicitly *not* consumer targets; they become interesting only for 08's
   enterprise deployment shape (one GPU server, many employees), and only
   when that shape becomes real. MLX on Apple Silicon is the likeliest
   second consumer adapter if it measurably beats llama.cpp's Metal backend
   on the mid tier's reference machine.

## The engine survey

The question was: llama.cpp is the assumed engine — what do SGLang and its
relatives offer, and should we run several engines for several models?

| Engine | What it is | For us |
| --- | --- | --- |
| **llama.cpp** | C/C++, no Python. Backends: CUDA, Metal, Vulkan, ROCm, CPU. GGUF quantization. `llama-server` speaks OpenAI-compatible routes and, since its router mode, loads/unloads multiple models behind one endpoint. | **The v0 engine.** The only one that installs as a small native binary on Windows + macOS + Linux across NVIDIA, AMD and Apple Silicon — which is the consumer product. Weakness: throughput under many concurrent users, which a personal device never has. |
| **SGLang** | Python/PyTorch serving stack. RadixAttention prefix caching, best-in-class batch throughput, fast structured output. | Wrong species for a consumer installer: gigabytes of Python + CUDA, Linux/NVIDIA-first, no Metal, no GGUF. Its prefix caching is genuinely attractive for agent loops with long shared prompts — the future *enterprise GPU-server* adapter, nothing sooner. |
| **vLLM** | Python serving stack, PagedAttention, widest model coverage, de-facto server standard. | Same verdict as SGLang: enterprise-shape candidate, unshippable to consumers. |
| **MLX (`mlx-lm`)** | Apple's array framework; excellent on M-series unified memory. | Single-platform. A candidate mid-tier adapter *if* benchmarks on the reference machine beat llama.cpp Metal by enough to pay for a second engine. |
| **mistral.rs, ExLlama, TensorRT-LLM** | Rust engine (small community); NVIDIA-only quant specialist; NVIDIA-only with per-model engine builds. | None earns a slot: each covers a subset of llama.cpp's platforms without covering anything we lack. |
| **Ollama, LM Studio** | llama.cpp wrappers with model management and OpenAI routes. | Competitors and precedent, not engines. Notably, both validate our exact shape: curated models + supervision + OpenAI-compatible surface over llama.cpp. |

The multi-model vision needs **multi-model serving**, which is not the same
as multi-engine serving. The tier bundle's models are all GGUF; one engine
family covers chat, vision-language, image generation and speech. Where a
second engine would add real value (SGLang's throughput, MLX's Metal edge),
the adapter boundary in decision 4 is the door, and it stays shut until a
measurement opens it.

## Supervisor architecture

```text
                 packages/contract (generation + control)
                        │ loopback HTTP  │ iroh streams
                        ▼                ▼
   supervisor (Rust core, apps/inference)
     catalog · download · hardware probe · residency/eviction ·
     pairing grants · usage/cancellation · health
        │ spawns, monitors, kills
        ▼
   engine processes, one per resident model
     llama-server (chat, router specialists, embeddings)
     stable-diffusion.cpp worker (image)
     whisper.cpp worker (voice, v0.5)
```

- **The supervisor is the only thing requesters ever talk to.** Engine
  processes bind loopback-only on ephemeral ports; the supervisor proxies
  generation traffic to the right engine and answers the control API from
  its own state. Engines are an implementation detail the contract never
  leaks.
- **Process-per-model buys the properties the control API promises**: load
  state is process state, eviction is SIGKILL with certainty, a crashed
  model takes down nothing else, and VRAM accounting sums over child
  processes. `llama-server`'s own router mode swaps models *within* one
  process; we prefer one process per model so that chat can stay resident
  while the image model loads beside it — the pre-warm/evict policy from 08
  needs models resident *simultaneously* when memory allows, not swapped.
- **The bundle manifest is the source of truth**: per model — engine, file,
  quantization, launch parameters, weights size and per-token KV cost. From
  the last two plus the hardware probe, the supervisor computes a residency
  plan (which models fit hot together per tier) instead of discovering OOM
  at load time.
- **Prompt caching matters more than throughput** on a personal device: the
  harness re-sends long shared prefixes every turn. `llama-server`'s slot
  prompt cache covers this per model; the supervisor pins harness sessions
  to slots.

## The webapp over iroh

iroh compiles to wasm and runs in browsers (iroh 1.x,
`default-features = false`); browser connections are **always relayed** over
WebSockets — the sandbox cannot hole-punch — but remain end-to-end
encrypted, so the relay sees ciphertext only. There is no official npm
package; we build a small wasm-bindgen wrapper crate for the webapp. (The
desktop harness, when it comes, uses iroh's NAPI bindings in Node and gets
direct paths — the browser limitation is the webapp's alone.)

The flow:

1. The webapp generates a device keypair per browser (persisted in the
   tab's storage, never server-side). The keypair is the browser's identity
   only — no conversation data accompanies it.
2. Sign-in to the account shows the account's devices from the directory
   service — public keys only.
3. First connection from a browser key raises a consent card **on the
   desktop app**; approval there creates the standing, revocable,
   chat-scoped web grant from decision 2. Authority is created locally, per
   the invariant — the server cannot mint access to a device.
4. The browser then speaks the harness's session API inside an iroh stream,
   browser ⇄ relay ⇄ desktop: list sessions, open one, send a turn, render
   the event stream. History is read from and written to the harness's
   on-device session store; close the tab and nothing is lost, clear the
   browser and nothing is lost — the same continuity the phone gets.

Latency through the relay is fine for a demo chat and is also honest
marketing: the demo is the worst path, every installed surface is faster.

Ordering consequence: the webapp rewiring now depends on the harness's
session API existing, not just the inference client. If a transport proof is
wanted earlier, a throwaway stateless mode (browser → inference client,
generation routes, no history) can validate the iroh path first — but it
ships to no one; the demo that ships is the session-API client above.

## The three-machine split (decided 2026-08-27)

The three planes may eventually run on three machines: the desktop UI on
one, the harness on a second, hearthd on a third. **Decision: build this
with the webapp-over-iroh work above, not before.** The seams already are
the only interfaces — the renderer speaks nothing but the session API
(HTTP + SSE, bearer token), and the harness speaks nothing but
`packages/contract` to the supervisor, whose architecture diagram already
reserves iroh streams beside loopback HTTP. So the split is transport,
pairing and packaging, not redesign:

- **UI ⇄ remote harness** is the same session-API-over-iroh client the
  webapp rewiring builds — the desktop reuses it with the native iroh
  bindings and gets direct paths instead of the browser's relay.
- **Harness ⇄ remote hearthd** rides the same pairing-grant machinery from
  the other side, through the supervisor's iroh door.
- **The harness machine is the product's home.** Sessions, history, memory,
  plugins and the working file system live where the harness runs — the
  reason surfaces never dial the inference client directly (decision 2).
  In a split deployment the harness box is the one that must stay on, so
  the tray keep-alive from [`12-installer.md`](12-installer.md) belongs to
  it.
- **A standalone headless harness process is wanted** (today the desktop
  app starts the harness in-process) but deferred to the same point: it is
  a packaging task that belongs with 12's unified-client assembly, not an
  architecture task. Until then, nothing on the build list digs against
  the split as long as the two seam rules keep holding: the renderer
  speaks only the session API; the harness speaks only the contract.

Sequencing rationale: the runtime capabilities
([`13-extension-platform.md`](13-extension-platform.md)) expand the
session API; growing the surface first and carrying it over one transport
once beats stabilizing a remote protocol and then churning it.

## Open, still

- The wasm wrapper crate's shape (thin `fetch`-like API over iroh streams
  versus a ported contract client) — decide in the webapp rewiring work.
- Exact browser-pairing UX (code shown where, QR or not); the invariant
  (approval on the device) is decided above.
- Whether embeddings ride `llama-server` per model or a dedicated small
  resident model — decide with the first harness memory work.
- Everything 08 lists as open, unchanged — including tier-bundle contents,
  which this document deliberately does not guess.
