# Hearthscale Server

The Rust inference plane, owned by `hearthd`, and its Tauri dashboard in
`shell`. The desktop and platform use its authenticated inference contract;
the server runs independently and never executes model-generated tools.
The plan of record is `docs/launch/01-inference-engine.md`.

The dashboard stays open when inference shuts down. `shell/src/lifecycle.rs`
owns each daemon's async runtime, drops it after engine shutdown, and exposes
start/status/shutdown commands to the UI. A stopped dashboard keeps a native
control channel even though the inference HTTP listener is gone. The desktop's
ownership pipe carries automatic-start preferences; EOF exits the owned shell.
Closing the window hides it; the standalone tray's Quit exits it.
Engine children receive null stdin so probes and workers cannot inherit or
consume the desktop ownership channel.

The library gear opens `ModelSettingsPage` in the inner window, with breadcrumbs
and glass category tabs. Explore reads the Hub's declared quantization, finetune,
adapter and merge relationships with pagination. Related repositories keep their
own verified download options. `HubDownloads` brings the original and quantized
sources into the same page's Download options; the selected source owns variant
IDs, companions and pull requests. `useHubRelations` shares quantization pages
with the model tree and aborts stale metadata requests. Diffusion weights that
load beside companions take them from the same repository where a file's name
fits the role, otherwise from the model's family (the declared base model and
its quantizations), whose fitting files are offered per role with one chosen,
and otherwise from a repository and file the user names per role; each
companion is pinned to its own source and checksum. Fit
badges include companion weights and explain RAM/VRAM estimates.
Variant and projector menu rows share those estimates; before projector
selection they reserve the largest verified option. Download metadata uses
the compact shared details chips, and descriptive fit tooltips wrap.

`model_identity.rs` resolves publisher artwork from declared Hub lineage, keeps
distinct model names with their publisher, and caches identities independently
of weight manifests. The same identity travels through the catalogue to the
platform model picker. Explore details read GGUF, config and Safetensors Hub
metadata and actual repository formats; missing facts are not inferred from a
model's display name.

API & access combines loopback credentials, iroh identity, connected surfaces,
grants and diagnostics. `diagnostics.rs` correlates requests on both transports;
its 1,000-event buffer is local-only, alongside the rotating file log. Content
is redacted by default. Raw engine output requires verbose logging and redaction
to be off. The preview streams text, tracks media jobs by ID, shows elapsed time
and runtime progress, and exposes matching diagnostics. Unknown progress is
indeterminate. The dashboard's music jobs return audio through a local route;
the public speech API retains its WAV response and disconnect cancellation.

## Runtimes and models

Runtime builds download into the inference data root. `engine-set.json`
provides initial recommendations and names the GitHub repository each family's
releases come from; Runtime refreshes the catalogue from those repositories
and from the forks the user added on a family's card. A fork is one more
source of builds for its family, read with the family's release layout and
listed in the family's dropdown with its source; the repository is refused
when no release of it has the layout. Each family has an independent selected
build, and one build runs at a time. Installs verify
published SHA-256 digests, unpack into a staging directory and inspect the
executable before it can be selected. Removing a selected build clears that
selection; restarting does not reinstall it.

An Explore download is an installation plan. `plans.rs` resolves a Hub file
against the engine set — the selected build of its kind, else this host's
default build, with an install when that build is absent — and records one
file per plan under `<data>/plans/<digest>.json`, named by a digest of the
owner, the target, the runtime's archives and the model's files. A plan is
`prepared` until it is approved, `installing` while the engine install and
the model pull it started run, then `ready` with the runtime's survey as its
probe, or `failed` with the reason; `cancelled` and `expired` end it. The
record moves only through that module, under one lock, so a worker whose plan
was cancelled while it ran writes nothing. Downloads and installs stay in
their own durable paths; the plan watches them and follows them across a
restart. A runtime a plan installs becomes its kind's selection where the kind
had none. The dashboard shows an **Install runtime and download model** review
before a plan that installs a runtime, and approves a plan that only
downloads on the Download click itself.

A plan may name the build its model needs, by repository and release tag: a
build the family does not list yet is read from that repository's releases,
a repository other than the upstream is recorded as a fork, and a plan whose
build is not the family's selection makes it so once it is ready. A plan's
owner is the user's library or one inference slot of an app, and its
requester is the principal the channel named: `loopback` for this computer's
platform, the endpoint id for a granted peer. The contract plane serves
`/control/plans` — prepare, read, submit, cancel and delete, each a
requester's own — so a paired platform can ask this Server to install for an
app; `submit` puts the plan in `awaiting_approval`, and only the local plane's
approve and deny routes decide it. My models lists submitted plans under
**Requests from other computers**. The `plan/changed` frame on the contract
stream reaches the requester that made the plan and nobody else; the local
stream carries every plan's frame. An app update keeps the plan a slot
serves from until the plan it prepared for the new manifest is `ready`, then
moves the slot and deletes the old record.

The Runtime page names each engine directly and reads task/format chips from
its engine row. Build labels combine the backend, runtime, OS, architecture and
exact build ID; CUDA/ROCm versions come from the verified asset name or catalogue
variant, not from the host driver. The current rows carry no release date.

Every family runs in one of two shapes, declared by its engine-set row.
llama.cpp is a server: one router child per server family, started on a
loopback port with a per-start key, driven over its own HTTP. The load cap
counts every router, and the least recently used idle model leaves whichever
family holds it. The Runtime page marks a family **Unused** when it
is installed, recommended by no default row and named by no model record and
no plan; My models marks a Hub download no plan names the same way.
stable-diffusion.cpp, whisper.cpp, sherpa-onnx and the Diffusers worker are
jobs: `job.rs` runs one process per request — grouped, recorded for the
sweep, stderr to the log, each stdout line to the family, a cancel or a
passed deadline ending the process tree, a non-zero exit failing with the
line that says why — and each family keeps only what it puts on the command
line and reads from the output.

- llama.cpp runs in router mode, with one managed child per loaded text,
  vision, embedding or reranking model. `hearthd` owns loading, idle expiry, pinning and eviction.
  Typed model settings become supported runtime options and generation
  defaults; unsupported options fail visibly. Defaults include JSON output or
  grammar constraints, logit bias and probabilities, thinking and template
  parameters, vision token limits and sliding-window caches. Request values
  override saved defaults. Grammar syntax and model-specific template behavior
  are evaluated by the selected runtime when a prediction runs.
- stable-diffusion.cpp runs queued image jobs with progress and cancellation.
- Diffusers runs modular text-to-audio pipelines through a managed
  Python/PyTorch CUDA environment. The reviewed dependency locks and worker are
  under `hearthd/runtimes`; Python and packages install on demand. The worker
  loads the pipeline class a repository's index names and passes only the inputs
  that pipeline accepts; the runtime's probe lists the classes it exports, and
  Explore offers a repository only when its class is among them. Music uses the
  shared media queue, returns WAV through `/v1/audio/speech`, and cancels on
  disconnect. Model files remain local and repository Python is never executed.
  Parallel mode preserves language residency. Exclusive mode waits for active
  llama requests and unloads those models before rendering; CPU audio runs independently.
- whisper.cpp and sherpa-onnx transcribe mono 16-bit PCM WAV files. sherpa-onnx
  also synthesizes WAV speech using complete Kokoro or VITS model bundles.
  Two CPU speech workers can run alongside text and image inference. A
  disconnected request or daemon shutdown cancels its worker process.

Explore reads Hugging Face model tasks, variants and model cards. Repository
downloads pin a commit and verify LFS digests or small Git blobs. Projectors and
importance matrices are not standalone variants. Auxiliary draft weights have
explicit method-specific roles and enter only compatible speculative-decoding
pickers. Multi-file models require complete companions; multiple vision
projectors expose an explicit choice that contributes to the variant identity.
Speech packs fetch complete
official sherpa-onnx archives, including phoneme resources, with published
checksums. Unsupported layouts show the missing requirement.

My models imports existing GGUF weights through a native file picker, with an
explicit optional projector. The authenticated loopback administration plane
inspects actual model metadata, copies and hashes the selected files into
managed storage, and publishes the manifest only after successful validation.
Progress and cancellation are visible; the original source files remain
untouched. Split imports require the complete sibling set. Auxiliary weights
retain their method-specific draft roles. Local source paths stay in durable
administrative import intents; they never become remote download URLs. Active
imports resume after restart, while explicitly cancelled imports wait for
Resume. Retrying copies all selected files again and verifies that the sources
have not changed.

Each installed model has a record under
`<data>/models/<publisher>/<model>/model.json`. Download progress, cancellation
and errors share the model residency event stream. Per-model overrides live
in `model-settings.json`; the model record holds its catalogue defaults.
`download-intents.json` retains pinned descriptors and pause/error state across
restarts. Active downloads resume at startup; explicitly paused downloads wait
for Resume. Shared file hashes serialize download/verification, and removing
one paused model preserves partial files another download still needs.

## Interfaces

The contract plane serves `/hello`, `/control/*` and `/v1/*` over authenticated
loopback and to granted iroh peers. Contract version 4.0.0 and ALPN
`hearthscale/contract/4` require matching peers. It includes chat, queued image generation,
audio transcription, speech and music generation, `/v1/embeddings` and `/v1/rerank`.
Embedding and reranking use separate catalogue roles and runtime modes, with
task-specific previews; they cannot be sent to chat completion. The rerank
endpoint accepts a query and string documents, with optional `top_n` and
`return_documents`. Management under `/local/*` is
loopback only: model and runtime installation, settings, grants and account
linking. Every loopback request requires the install token. The dashboard
receives that token through its Tauri command and follows event streams.

Local use requires no account. Same-machine discovery uses the fixed
loopback port; remote access uses paired iroh endpoints. External vendor
servers belong to the platform's provider registry, outside `hearthd`.

## Development

This is a separate Cargo workspace. Always keep build output outside Dropbox:

```powershell
$env:CARGO_TARGET_DIR = Join-Path $env:LOCALAPPDATA 'hearthscale-target'
cargo check --workspace
node scripts/stage.mjs
```

Run these from `apps/inference`. Staging copies the model catalogue beside
the executable and into the Tauri resource directory; it ships no runtime
binaries. `shell/ui` is the pnpm member `@hearthscale/inference-ui` and renders
the shared `packages/ui` components.

The desktop launches Server with `--no-tray` and holds its stdin open. EOF
shuts down the daemon and engines. An independent Server keeps its tray and
lifetime; a manual `--no-tray` launch requires an owner for stdin.

## Verification

Run checks manually; this workspace has no programmatic test suite. Verify
installation, settings, generation and cancellation through the real Server
window. `docs/launch/NOT-BUILT.md` records outstanding machine checks.

The Windows sherpa-onnx v1.13.8 executable and the official Amy int8 pack have
generated a real WAV on the development machine. Cross-platform package
layouts were inspected; macOS and Linux runtime execution still require
their own machine checks.
