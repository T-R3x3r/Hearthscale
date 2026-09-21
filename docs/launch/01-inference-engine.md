# 01 — Inference engine and models

## State against the code — 2026-09-21

Built: slices 1 to 7, 9, 12, 14 and 15, and the six runtime-extension slices
of the section below. Not built or built differently, in full in [`NOT-BUILT.md`](NOT-BUILT.md), "The register against the tree — 2026-09-21":
slice 11's Windows Job Object (supervision is a recorded-pid sweep and process
groups, and a router that dies is respawned on the next load while the 15 s
sweeper still warns); slice 13's daemon tier pull (reversed 2026-09-15, the
installer and the onboarding offer the tier); vLLM and MLX; the whisper.cpp
row for `darwin-arm64`, which the engine set lacks. The per-model settings
route is `/local/models/{publisher}/{model}/settings`, not `/defaults`;
the pin is residency state, not a `model.json` flag; `supervise.rs` has no
Job Object where D-sections and slice 11 say it has. `sessionKey` never
landed (D9's bench). A read-only `ctx.models.for(app)` exists where D13 says
`ctx.models` is deleted. The sentence below that runtime extensions "remain
unbuilt" is the section's own 2026-09-20 wording; its six slices were built and
verified on 2026-09-21. Embeddings, `/v1/rerank`, speech and transcription
are served and are not deferred.

Date: 2026-09-05, revised 2026-09-06. Category owner: the inference plane —
`hearthd`, its dashboard, and the TypeScript client `hearthp` uses to reach it.

## Runtime extensions and app inference dependencies — planned 2026-09-20

**Scope and authority — decided 2026-09-20.** An app may declare exact models,
components and runtimes needed for a specialized function. hearthp installs the
app and coordinates its dependencies; hearthd resolves, installs and executes
inference on the selected device. An app install on the same device includes
the disclosed inference installation in that install action. Installation on a
different inference device requires an additional, explicit approval in that
device's Server UI. An inference grant, platform pairing, account membership,
or an app's tool-approval setting cannot substitute for this approval.

The implementation scope is approved; runtime extensions, dependency receipts
and remote provisioning remain unbuilt. **Codebase alignment — reviewed
2026-09-21:** the implementation baseline is `61c81d18` and the working-tree
Runtime page refinements. The package work extends the reviewed Server; each
working built-in family moves to its declared execution shape only when that
move is verified end to end on this machine. Plans 13 and 05 own the
corresponding install and approval behavior. Where an older section of this
plan says otherwise, **What earlier sections of this plan say that these
decisions supersede**, at the end of this section, names the sentence and what
replaces it; a statement not listed there still stands.

**Architecture review — decided 2026-09-21.** The section was reviewed against
the daemon as built and cut to the shape the code already has. Four things
changed. Runtime packages declare one of two execution shapes that the five
built-in families already take, and no framed adapter protocol is written.
Package trust is per publisher: the catalogue admits Hearthscale-published
packages only, and an OS sandbox for other publishers is the trigger that
admits them, not a slice of this work. Provisioning state is one plan record
per plan, in the state it is in, and the receipt is that record once ready;
there is no separate ledger, reference count or artifact-lock order. Build
order starts with the standalone Explore install, which is the first path a
user sees, and ends with the new runtimes; the refactor of the spawn sites sits
between them, where the flows it must keep working already exist.

### Existing seams to preserve

**Runtime page identity and package integration — decided 2026-09-21.** The
Server Runtime page is the management surface for manually installed runtimes
and runtimes provisioned by Explore or app dependencies. Each runtime package
has its own card headed by its runtime name, with labeled task and model-format
chips. A task or file format is not the runtime's identity: several runtimes
can serve chat, and one runtime can support several tasks and formats. vLLM,
llama.cpp and MLX packages retain separate cards; task/format filters can narrow
the catalogue without merging their installations or changing pinned bindings.
Their declared package capabilities and supported host determine discovery and
installation, including the inference-device approval boundary.

Build choices identify the acceleration variant, runtime, operating system,
architecture and exact release/build identifier. Acceleration versions come
from package metadata or verified artifact names; they are not the computer's
driver version. The extension catalogue carries an upstream release title and
publication date when supplied, retaining the exact artifact identity even when
a friendlier title is shown. Dates are never inferred from build numbers or
download timestamps. Existing native/managed runtime selections retain their
current installation behavior while this extension system is unbuilt.

The current page uses runtime names, task/format chips and complete build labels
from its existing engine rows and source assets. Its engine rows have no release
publication date; date display belongs to the catalogue metadata above. One
build remains selected per existing runtime family, not per task or file format.

- `engines.rs` installs verified archives into staging, publishes completed
  installs and tracks selections; `runtime_catalog.rs` discovers native builds.
  `managed_python.rs` installs a private, pinned Python environment. Host OS/CPU
  checks already exist in `ensure_host`; the extension manifests expand them.
  These are installation primitives, not a third-party extension interface yet.
- One `engines::Survey` supplies compatibility, devices, supported options and
  values. `ModelSettingsDocument` supplies effective/loaded settings and reasons
  that fields or values are unavailable. `load.rs` and `model_settings.rs` own
  the predicates used for validation and runtime options. Adapter schemas must
  feed this same authoritative path; the dashboard must not regain a second
  table of runtime support or silently discard a saved unsupported value.
- `huggingface.rs` describes supplied components and missing companion roles,
  looks for choices in the declared model family and accepts explicit repository
  choices. `library.rs` pins each companion's source/revision/checksum.
  `HubDownloads` and `useHubRelations` already provide inline source selection,
  paginated relationships and cancelled stale reads. Extend these paths rather
  than restoring per-model repository lists or rebuilding the model tree.
- The Diffusers worker loads the modular pipeline named by the repository's
  index only from the installed library, matches its declared inputs and keeps
  repository Python disabled. The installed runtime's probe publishes exported
  pipeline classes. Preserve this generic behavior; Music3 and Qwen Image are
  acceptance examples, not model-specific dispatch branches or Server recipes.
- `download.rs`, `download_intents.rs` and `local_import.rs` provide checksum
  verification, interrupted-versus-paused recovery, local imports and final
  model publication. Hash-based reuse currently copies verified assets into
  model directories. A plan record names the pulls and installs it waits for;
  it is not a second downloader. Extend the existing primitives, and count
  actual storage copies as well as reused network bytes in a plan's cost.
- `state::Lease`, the residency lock and `render.rs`'s admission gate balance
  requests, coordinate parallel/exclusive work and release on disconnect.
  Resident text models keep their loaded configuration until unloaded. Adapter
  processes must preserve these rules, shutdown cancellation and child cleanup.
  `diagnostics::relay` and `diagnostics::reason` centralize runtime output and
  failure details; keep their redaction policy and bounded output. Generation
  queues are not durable provisioning jobs, and unknown progress stays unknown.
- The inference contract runs over authenticated loopback and granted iroh
  connections. `/local/*` administration is loopback-only. New provisioning
  messages must not expose that router over iroh. Contract 4.0.0, mirrored in
  TypeScript/Rust, is the current baseline, not a container for incompatible
  additions. The dashboard's `daemon.ts` owns handshake and response parsing.
- `packages/platform/src/market.ts` verifies an app archive and its consented
  facts before adoption. `apps.ts` owns enablement. `inference.ts` owns provider
  selection. The existing `AgentModelRequirement` is a capability-based agent
  preference; specialized inference dependencies must not replace it or force
  every chat app to pin a model. Its current download helper accepts only the
  local engine; remote provisioning needs the restricted target-bound protocol,
  not removal of that helper's guard or forwarding of local administration.

### Module boundaries and shared functions — decided 2026-09-21

Use small functions over explicit typed data, composed by the existing owners of
state and resources. Separate metadata reads, deterministic decisions and effects.
No inheritance hierarchy of runtime managers, dependency-injection framework,
generic workflow language or new event bus is required. A module exists because
a working caller needs its responsibility, not because every runtime might need
an extension point someday. Keep these boundaries inside the current programs:

| Responsibility       | Owns                                                                                                   | Must not own                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Contracts            | Versioned wire types, manifest validation and their Rust mirror                                        | I/O, approval or runtime selection policy                                                  |
| Metadata readers     | Bounded Hub/catalogue reads and normalized provenance-bearing facts                                    | Installation, repository code execution or hidden model recipes                            |
| Resolver             | Graph validation, host matching, explicit choices, costs and prepared-plan construction from snapshots | Network, filesystem writes, prompts or child processes                                     |
| Plan records         | The one record per plan, its state transitions and the owner it names                                  | Runtime-specific model code or renderer state                                              |
| Artifact functions   | Existing fetch/reuse, checksum, staging and publication primitives                                     | Approval, app enablement or selecting a different artifact                                 |
| Runtime supervisor   | Host admission, leases, and the two execution shapes a package can declare                             | Installing dependencies, choosing permissions or enabling apps                             |
| Platform integration | Verified app staging, Server requests, binding slots and final adoption                                | Reimplementing the Server resolver or inferring remote compatibility locally               |
| Shared UI            | Rendering typed status, choices and local approval actions through `packages/ui`                       | Authoritative compatibility rules, workflow state or arbitrary UI supplied by runtime code |

In hearthd, the resolver and the plan records are two focused modules.
`server.rs` authenticates, decodes, calls the owning function and maps the
response; `AppState` composes owners rather than absorbing their algorithms.
Existing download, settings, diagnostics and supervision functions remain the
shared path. Extract reusable functions when a second real caller needs the
same invariant; do not copy a workflow for app install, Explore, imports, local
transport or iroh.

The resolver receives immutable snapshots of metadata, catalogue, host facts and
inventory plus explicit choices. Equivalent normalized inputs produce the same
decision. It returns a prepared plan, structured required choices or a refusal
with the failing dependency and requirement; it never chooses an undeclared
variant because metadata was missing. A captured time/expiry is an input rather
than a hidden clock read. The target constructs and stores the authoritative
canonical plan bytes and digest, so neither UI nor hearthp reserializes JSON to
decide what was approved. Credentials and local paths are not plan identity.

Only the plan-record module writes a plan record. Network I/O, downloads,
process waits and artifact disk work run outside its lock, the residency lock
and the render gate. A transition reads the record's current state first, so a
worker that finishes after a cancellation or a denial writes nothing. Use the
repository's existing libraries and persistence primitives before adding
dependencies, and keep one owner of each invariant. No catch-all success,
compatibility alias, old-format reader or dormant replacement implementation
remains after a working slice replaces its predecessor.

### Target Server compatibility — decided 2026-09-21

Runtime compatibility is determined by the selected inference Server, never by
the desktop surface or requesting hearthp's operating system. A Windows desktop
and Windows hearthp can request a Linux vLLM package on a Linux hearthd through
iroh. The Linux Server installs and runs it; the Windows client needs no local
copy of that runtime. A macOS/Apple-silicon package is evaluated against the Mac
Server that will execute it. A runtime need not support every Hearthscale OS.

Each immutable runtime artifact declares its supported OS and minimum version,
CPU architecture/instruction requirements, accelerator, GPU/driver requirements
and required system libraries/ABI. The target hearthd detects its own execution
environment and compares it with these declarations during preparation, before
approval or payload downloads. Remote callers cannot supply authoritative host
facts. Support belongs to a particular package/build, not a permanent rule such
as “all MLX packages are macOS-only”; new upstream backends require their own
explicitly supported package artifacts.

Preparation must work when no text runtime is installed or selected. The current
llama.cpp device survey is not a universal hardware requirement for installing
MLX, vLLM, image or audio packages. Host-owned detection supplies pre-install
facts; an approved package's probe verifies its own usable devices afterward.
An absent runtime can be proposed using its checked manifest's declared support;
an installed runtime's survey verifies that claim. Neither missing probe data nor
a broad task/format tag is treated as proof that a particular model will run.

Runtime discovery and installation reviews use this same target-host result.
Compatible artifacts are offered automatically within the app's declared runtime
and variant constraints. Unsupported choices explain the actual requirement,
such as “Requires Linux on the selected Server” or “Requires Apple silicon”.
An unsupported requirement or an unknown required host/manifest fact blocks
installation. A missing installed probe is explicitly pending verification, not
an unknown manifest requirement. Selection never silently
substitutes a fork, CPU backend, model, different device or WSL installation.
Runtime compatibility is separate from model architecture/component support and
the advisory memory-fit estimate; all three appear in the prepared result.

The plan and approval identify the target Server and exact artifacts. Changing
the target requires preparation again. The target rechecks host requirements
before committing installation and probes the installed runtime before issuing
a fulfilled receipt. New runtime code is not executed during preparation.
Remote installations retain the additional approval in that Server's local UI,
regardless of the OS of the desktop displaying the app-install request.

### Responsibilities and proposed package contracts

| Owner                                   | Responsibility                                                                                                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/contract` and the Rust mirror | The package manifest, the dependency declarations, the plan record and its states; no hidden compatibility paths                                                               |
| hearthp                                 | Validate the installed app's declaration, select a provider, prepare an installation, present local consent, track remote approval, bind fulfilled dependency slots to the app |
| hearthd                                 | Resolve against its hardware and library, verify artifacts, approve host changes, install, supervise runtime processes, enforce resource limits and serve inference            |
| Server UI                               | Runtime and model library, dependency usage, remote installation inbox, progress, errors and local approval                                                                    |
| Desktop / shared UI                     | App installation preview and dependency status; device identity and progress are shown even when the inference host is elsewhere                                               |
| Marketplace / publisher tools           | Validate and disclose dependency facts; distribute immutable manifests and runtime artifacts using the existing release/provenance machinery                                   |

A **runtime family** is one of the runtimes Hearthscale curates, one per
major model type: llama.cpp for GGUF, stable-diffusion.cpp for image and
video checkpoints, whisper.cpp and sherpa-onnx for speech, Diffusers for the
pipelines it exports, vLLM and MLX for the hosts that carry them. The daemon
knows how to start and speak to each family; that knowledge is code, and a
runtime of a new kind arrives in a Hearthscale release. A **build** is one
release of a family for one host and acceleration, an `EngineSpec` row:
name, family, shape, build tag, the GitHub repository whose release carries
it, platform, architecture, accelerator, formats, roles and checksummed
assets. The shipped engine set names the upstream repository of each family
and one pinned build per host; **Check for updates** reads each repository's
releases into more rows. A **fork** of a family is not a family: its
releases have the family's layout and its binary speaks the family's
protocol, so it is one more source of builds for that family. The user adds
a fork on the family's Runtime card by naming its GitHub repository; the
daemon reads the repository's releases with the family's layout rules,
refuses a repository in which no release has that layout, and lists the
builds it found in the family's build dropdown, each labelled with the
repository it came from. A fork's build is selected, installed, removed and
updated exactly as an upstream build is, and a plan record pins it as it
pins any build. A model record's `engine` names the family, never a build.
There is no runtime manifest, no package catalogue beyond the engine set,
and no install of a runtime the daemon does not know (decided 2026-09-21,
replacing the fork-as-package decision of the same day).

That independence applies within the supported manifest major, the two
execution shapes and the contract's task vocabulary. A new task or permission
primitive needs a coordinated Server/contract change; packaging cannot add an
operation the contract does not name or bypass the host's validation.

The package inventory includes the complete interpreter, locked wheels, worker
and auxiliary libraries with their immutable identities and sizes. The current
managed runtime's engine asset lists the uv archive, not the entire environment;
its existing fetch-byte count is not a complete provisioning cost. Preparation
accounts for the full selected environment and distinguishes download bytes,
installed storage and temporary space, including any checked reuse.

**Two execution shapes, and no adapter protocol — decided 2026-09-21.** Every
runtime this plan names already speaks one of two things, and the package
manifest declares which. A **server** package is started by hearthd on a
loopback port with a per-start secret and serves OpenAI-compatible HTTP;
hearthd proxies requests to it, reads its `/models` and `/slots` where the
runtime has them, and loads and unloads through the runtime's own model routes
where it has those and by starting one process per model where it does not.
llama.cpp in router mode is this shape today; a llama.cpp fork, vLLM and
`mlx_lm.server` are this shape as published upstream. A **job** package is one
process per request: a request file in, an output file out, progress and phase
as JSON lines on stdout, stderr relayed to the log, killed on cancel through the
existing process group. `sd-cli`, `whisper-cli`, sherpa-onnx and the Diffusers
worker are this shape today; the Diffusers worker's request and stdout lines
are the rule, with `--probe` as the probe. Load, cancel, disconnect, crash and
shutdown keep the rules `state::Lease`, the residency lock, the render gate and
the audio slots already enforce; those modules gain the shape as a parameter
and lose the family branch. A request that a server package cannot serve, or a
job process that exits without its output, fails with the structured cause
`diagnostics::reason` reads today and releases its lease. Never replay a
generation automatically after a crash. A runtime process cannot fetch a
missing package or model during load: the manifest names what it needs, the
resolver checks it before the process starts, and a process that asks the
network for weights is a package defect.

The five spawn sites collapse to the two shapes in one slice, family by family,
and each family's superseded branch is deleted in the change that moves it.
Runtime options keep their typed schemas and the validation `load.rs` and
`model_settings.rs` own; a server package publishes its options through the
same `--help` survey, a job package through its manifest. There is no
command-line field an app request controls. The host owns job IDs, temporary
folders and artifact paths; a package never chooses a path outside them.

Package execution is executable-code installation, not a model download.
Manifests disclose publisher, origin, download/storage cost and network
requirements, and the install review says that runtime code is installed.
Installation supports archive extraction and locked environment provisioning;
arbitrary shell lifecycle hooks are not part of the format. Repository Python
requiring execution must be packaged as an explicit runtime package, never
enabled implicitly by a model's metadata.

**Package trust is per publisher — decided 2026-09-21.** The runtime catalogue
is Hearthscale's, as `engine-set.json` and the upstream release records are
today, and every package it lists is published by Hearthscale from a reviewed
upstream release or lock. Those packages run under the process supervision
`supervise.rs` already provides — job objects, process groups, orphan sweep,
null stdin, a hidden window — which is the same trust the five families have
now. That is not a sandbox and the plan does not call it one. A package from
another publisher is not admitted to the catalogue, and the resolver refuses a
manifest whose publisher is not Hearthscale with that reason; there is no
per-package policy field, no consent checkbox and no dormant enforcement
branch. The trigger that admits another publisher is an enforceable, host-owned
execution policy for a runtime process on each supported OS — GPU access,
immutable runtime and model reads, job-local writes and nothing else — verified
on that OS. Until then the catalogue rule is the whole of the boundary, and it
is stated on the Marketplace's runtime pages in those words.

A **model dependency manifest** describes a graph of immutable artifacts and
typed edges: full weights, quantized variants, adapters, tokenizer/processor,
encoder, VAE, projector, draft weights and other runtime-declared components.
Each artifact pins a repository revision, file identity, checksum and size.
Each executable selection pins its runtime package and accepted runtime
protocol. Adapter edges include exact base compatibility, ordering and strength;
unsupported combinations fail before download. A published merged checkpoint
is a model, not an instruction to download all ancestors and merge them.
Hub lineage is discovery evidence and never an executable dependency recipe.

These graphs are publisher/app declarations or resolved repository metadata,
not a daemon-shipped registry of named models. Generic layout and compatibility
rules may describe formats, architectures and component roles. Source/model names,
display identity and per-model defaults remain metadata; the resolver introduces
no special Music3, Qwen or Prism repository dispatch to make a sample work.

App manifests gain named inference dependency slots, separate from `agent.model`.
A slot declares its task, whether it is required, and the exact models that can
serve it in the app's order of preference, each a repository, a file, its
companions and, where the file needs one, the runtime build by repository and
release tag; the app's Server prepares the first model it can install on its
host, and a named build is installed with the model and becomes the family's
active build. Optional features can install on first use through the same
workflow.
The app addresses a fulfilled slot, not a runtime process, install path or
arbitrary provider credential. A slot's task is one of the contract's tasks —
chat, image, music, speech, transcription, embedding, reranking — and the app
reaches the model through that task's existing route, relayed by the platform
under plan 02's direct model operations. An app declares no operation schema of
its own: a task the contract does not name is a contract change, never an
app-supplied RPC. The platform SDK must cover music, speech and the other
tasks as well as chat; `ModelKind`'s picker union is not the task vocabulary.

### Resolve once, consent to exact work, record the result

**Standalone model installation from Explore — decided 2026-09-20.** Runtime
provisioning is also available without an app. Explore and local model imports
use the same resolver, immutable installation plan, approval and receipt path.
A direct installation has a user-library owner instead of an app dependency
slot; it remains available to later apps and is not removed by an app uninstall.
The receipt records its origin and explicit library reference. App dependencies
are optional; ordinary capability-based selection, such as Ash choosing a
compatible chat/tool model, does not require pinned dependency slots.

Discovery can propose a runtime from structured Hub metadata (`library_name`,
`pipeline_tag`, declared relationships), configuration files (`model_type`,
`architectures`, quantization configuration, Diffusers `model_index.json` or
`modular_model_index.json`),
file headers/layouts and adapter manifests. The runtime catalogue must declare
support for the actual pipeline/architecture, format, quantization and components
on this host. A library tag, file extension or generic task is insufficient:
one Diffusers build may support Music3 but not `QwenImage21Pipeline`; two GGUF
models may require different forks. Generic layout rules, resolved companion
choices or a verified external dependency manifest must establish the complete
artifact graph. Preparing a plan never executes code fetched from the model or
a missing runtime package.

Model-card prose and install snippets are explanatory evidence, never executable
installation instructions. Do not infer a shell command, arbitrary `pip`
dependency, `trust_remote_code` consent or a fork's compatibility from them.
Custom code requires a named runtime package with checked publisher evidence
and pinned artifacts. When metadata is incomplete or several runtimes fit,
show the uncertainty and allow an explicit supported runtime/component selection;
when none exists, explain the missing integration instead of promising that
installing a similarly named library will make the model work.

Selecting a recognized model with a missing compatible runtime prepares a
single review: **Install runtime and download model**, showing the runtime
publisher, origin/version, selected model variant, required components,
download/storage costs and host compatibility. Already installed artifacts are
reused. Download completion does not load the model or begin inference. On the
same device the user approves this review in Server; proposals made through a
remote platform still require approval in the inference device's Server UI.
Plan changes, cancellation, resumability and explicit runtime-code consent obey
the same rules as app-triggered provisioning. A compatible runtime available
upstream but absent from the catalogue remains unsupported until packaged.

**Inline converted download sources — decided 2026-09-20.** Explore's Download
options show the original repository and its declared quantizations in a source
selector, with variants and Download on the same model page. Show each actual
repository/publisher; the page's title, card and breadcrumbs remain the model
being explored. Inspect the selected source's complete layout before enabling
Download. Installed status, byte count, companions and pull requests refer to
that source's real model identity. Paginate large source lists and retain
actionable metadata/network errors. Finetunes, adapters and merges remain
explicit model-tree choices rather than silently substituting a different model.
This UI change uses existing download adapters; runtime provisioning above
remains planned work.

```mermaid
sequenceDiagram
    participant U as App install UI
    participant P as hearthp on platform PC
    participant D as hearthd on inference PC
    participant S as Server UI on inference PC
    U->>P: Review app and select inference device
    P->>D: Prepare verified dependency declaration
    D-->>P: Immutable plan, costs and compatibility
    P-->>U: Show resolved installation
    U->>P: Install
    alt Authenticated same-host administration
        P->>D: Commit disclosed plan
    else Granted iroh peer on another host
        P->>D: Submit proposal
        D-->>S: Request approval for exact plan
        S->>D: Approve or deny locally
    end
    D-->>P: Durable progress or refusal
    D-->>P: Receipt after verified installation
    P-->>U: Enable fulfilled app functions
```

1. hearthp reads the verified app manifest before enabling its backend. It asks
   the selected hearthd to **prepare** named dependency slots. Preparation is
   bounded metadata resolution and reads; it cannot install or run an extension.
2. hearthd validates the graph, detects cycles, checks supported architecture,
   quantization and component compatibility, and compares available variants
   with its actual OS, GPU, RAM and storage. It computes new bytes after shared
   artifact reuse, temporary disk demand and a memory estimate with assumptions.
   Runtime execution/probes requiring new code happen only after approval.
3. The prepared plan pins all model and runtime digests, target endpoint,
   authenticated requester, selected variants, permissions and resource costs.
   Its owner is explicit: an app owner pins the app ID, verified app-artifact
   digest and dependency slots; a standalone owner names the user-library
   installation. Standalone requests do not invent an app ID or app digest.
   It has a content hash and expiry. No `main`, `latest` or mutable URL is
   executed after consent without
   resolving and presenting another plan. A hash proves integrity, not trust in
   a publisher; provenance and execution authority remain separate checks.
4. Same-device hearthp includes this exact plan in the app Install review. The
   authenticated local administrator commits it as part of that action. A
   remote hearthp submits the plan for host approval, receives a pending request
   ID, and waits. The Server UI on the target device displays and approves that
   same hash. Its local decision endpoint is never on the iroh router.
5. hearthd rechecks target-host requirements, then downloads, verifies, installs
   and probes the selected artifacts. Jobs are durable, resumable and idempotent
   by requester/plan hash. Reconnection observes the existing job rather than
   creating another approval or download.
   No multi-minute HTTP request holds installation open.
6. Success creates an **installation receipt**: exact artifacts and runtime,
   actual target endpoint, fulfilled app slots, approval reference, verified
   capabilities and installed status. The receipt is an inventory/binding record,
   not a licence or a reusable authorization token. hearthp enables required
   functions only after checking the receipt against the app's declaration.

For example, a music app installed on PC A can use Music3 on that same PC after
the local install review. If the chosen inference provider is PC B, PC A shows
“Waiting for approval on PC B”; PC B shows the app/publisher, requesting PC A,
runtime code to install, model components, disk/network cost and execution
permissions. Approval starts installation on B. A's app never receives B's
filesystem, credentials or a generic process-control API. A third laptop used
as the desktop surface does not change whether hearthp and hearthd are local
to each other; the authenticated backend-to-backend transport establishes it.

### One plan record, in the state it is in — decided 2026-09-21

A plan is one JSON file, `<data>/inference/plans/<digest>.json`, written by
atomic replacement as `engines.json` and `download-intents.json` are written
today, and read whole at start. It holds what was prepared — the owner, the
requester as the channel named it, the target, the pinned packages and model
artifacts, the costs, the compatibility result, the expiry — and one `state`:
`prepared`, `awaiting_approval`, `installing`, `ready`, `failed`,
`cancelled`, `denied` or `expired`, with the structured reason where there is
one and the probe result once there is one. **The receipt is the record in
`ready`.** There is no second document, no ledger, no separate approval store
and no job table: the digest names the plan, the file is the state, and every
surface reads it through `GET /local/plans` or the owner-scoped contract read.
A corrupt file is a `failed` record with that reason, never an empty
installation.

| Transition                            | Rule                                                                                                                                                                                                              |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| prepared → installing                 | The authenticated local commit, or the local Server decision on a remote submit: recheck the host requirements and free space, then start the existing engine install and model pull the plan names, in one write |
| prepared → awaiting_approval          | A remote submit; expiry runs from here, and a plan past it is `expired`                                                                                                                                           |
| installing → ready                    | Every named package installed and probed, every model `present`; the record takes the probe result in the same write                                                                                              |
| installing → failed                   | The structured reason from the install or pull that failed; what landed stays for reuse, as a cancelled pull's part file stays today                                                                              |
| failed → installing                   | An explicit retry of the same digest; a changed set is a new plan                                                                                                                                                 |
| any → cancelled                       | The owner's cancel or the host's; the running pull is cancelled through its existing flag, and a late completion writes nothing                                                                                   |
| awaiting_approval → denied or expired | No effect on disk; a later attempt is a new plan                                                                                                                                                                  |

Downloads and installs are not a new machinery. A plan in `installing` asks
the existing durable paths for their work — the engine install with its
staging, checksum and publication, the model pull with its intent, part file
and resume — and reads their state back. Restart resumes those paths as it
does now; the plan record is re-read and follows them. A plan is idempotent by
digest: a second submit, commit or retry of the same digest finds the same
record, and the record says what it is doing. Expiry gates acceptance into
`approved`; it never stops an accepted download halfway. Revocation of the
requester's grant cancels its plans that are not `ready`. Record the transition
before acknowledging it or emitting an event; an SSE frame is a notification,
and the file is the state.

Nothing is counted. A model or a package on the Server belongs to the library
and is deleted only by a local act on the Server, which lists the plans that
name it before it asks. An owner that no longer needs a plan — an app
uninstalled, an Explore install the user discards — deletes its own record and
nothing else; the artifacts stay in the library, as user-installed models do
today. Reuse of an artifact already present reduces the plan's cost and never
widens its set. A `ready` record is evidence of what was installed and probed,
not a promise of free memory: load admission stays live, and a missing or
corrupt file, a lost device or a failed later probe reports the specific reason
on the row as it does now. The platform checks the record's state before it
runs a dependent operation and never treats a stale copy as authority. Repair
is a new plan through the same path; a record is never edited into `ready`.

### Lifetimes, updates and concurrency

- Required dependencies leave the app visible with a specific setup state while
  pending, denied, offline or failed; the backend cannot run the dependent
  operation. Optional dependency failures disable only their declared features.
  Declining an install does not silently select a different device or cloud API.
- Shared artifacts and environments are keyed by immutable identity. Multiple
  apps can name them; an app's plan records go with the consent it leaves
  behind, when that leftover is cleared, and their removal takes no model,
  package or file with it.
  Storage cleanup is a visible local-host action, never a remote delete grant.
- **A package nothing names is shown unused, never removed by itself —
  decided 2026-09-21.** An app update whose new plan no longer names a package
  — a fork merged upstream, say — replaces the app's plan records and leaves
  the package installed. The Server reads its plan records and the `engine`
  of every model record; a package none of them names and no default row
  recommends shows **Unused** on its Runtime card, with its size and Remove.
  The same badge marks a model no plan and no user act installed. No dialog
  asks at update time, because updates apply themselves unattended (plan 13
  D8) and a question nobody is there to answer is not consent; the client's
  update notice names the package the Runtime page now marks unused. Remove
  is the existing removal, refused while the package has active work.
- Runtime families coexist because they are different families. A model
  record's `engine` names its family, `Engines.selected` keeps one installed
  build per family, and a server family has its own router child, so a GGUF
  and a vLLM model are resident together on two processes. One family runs
  one build at a time: selecting a fork's build runs every model of the
  family on it, which holds because a fork's binary is a superset of the
  upstream's, and a model that only the fork reads runs while the fork's
  build is selected. A plan pins the build it resolved; a later build is a
  new plan. Resource admission stays in hearthd and counts every runtime
  process and active job, whichever family runs it.
- Host memory estimates are advisory until measured. Reserve GPU/RAM budgets,
  honor explicit parallel/exclusive policy and show queue reasons. If the chosen
  variant fails, report it and prepare another allowed variant for review; never
  substitute a different model or quantization behind the app's pinned binding.
- Updating app/runtime/model digests creates a new plan. No new bytes, executable
  code or widened permissions on a remote device are installed under an old
  approval. An existing fulfilled receipt can be reused without another install.
  App updates preserve the working app and binding until required new
  dependencies are fulfilled, then swap atomically.
- Cancellation withdraws this plan. A pull another approved plan also names
  continues for that plan. Revocation invalidates
  pending/uncommitted requests and the peer's access; partially fetched bytes
  remain inert. Running inference follows the existing revocation/cancellation
  policy. Disk-full, checksum, network, driver and probe failures remain distinct.
- Access tokens for gated repositories belong to the inference host's keychain.
  The remote requester sees an actionable “sign in on the Server” state, not the
  token. Transport disconnection is not denial, cancellation or consent.

### Transport and authorization boundary

Proposed contract operations are prepare, submit, read own plan, subscribe to
its progress, cancel own plan and delete own plan record. Deleting a record
never deletes host files or stops another owner's plan. Only a granted peer may
propose; the server derives requester identity from the authenticated
transport and checks ownership on every read, cancel and delete.
A remote app label is an attributed claim
from that platform, not an independent authenticated principal. The server
checks the app manifest/artifact digest and publisher evidence included in the
plan rather than trusting caller-supplied consent facts.
An unsigned development manifest proves only the identity of those bytes;
the approval names it as unverified content supplied by the requesting device.
Only independently checked publisher evidence earns a verified publisher label.

Origin is determined from the bound loopback administrative channel or iroh
peer identity, never a JSON `local` flag, URL host, machine label, private IP or
shared account. A localhost iroh proxy remains remote. An ordinary model-use
grant authorizes proposing work, never committing it. Host approve/deny and
package trust decisions remain local. Queue limits, rate limits, plan expiry
and deduplication prevent unattended peer request floods. The platform tool
approval skip cannot approve this queue.

The inference contract and the session/app API each take an explicit major
change when their wire messages change, mirrored in Rust and TypeScript and
rejected at handshake by older peers. No optional-field compatibility gates or
parallel legacy provisioners are introduced. Approval and progress events use
the existing authenticated SSE/iroh machinery and diagnostics IDs. Host approval
inbox events stay on the local administration stream. Remote status and progress
are scoped to the authenticated request owner, not broadcast with all hosts'
installation details on the shared model-control stream.

### Build order and manual acceptance

Every slice delivers one runnable path with its real callers, in the order a
user meets them. No slice lands empty package interfaces, parallel replacement
downloaders, compatibility readers or a default that disguises an unsupported
configuration. Delete each superseded implementation in the slice that
replaces it. Publishing a long runtime list is not proof of support.

1. **Explore installs a runtime and a model [agent].** The resolver, the plan
   record and the local review, with Explore as the first caller. `EngineSpec`
   grows into the package manifest — publisher, digest, host requirements,
   tasks, shape — and the contract gains the plan types, mirrored in Rust and
   TypeScript. Selecting a model whose runtime is absent prepares **Install
   runtime and download model**: the package, its origin and build, the model
   variant and companions, the bytes to fetch and to store, the compatibility
   result and the fit estimate. Approve starts the existing engine install and
   model pull; the record reaches `ready` after the probe. Prepare on a clean
   data root with no text runtime selected, on a model whose runtime is
   installed, on a Diffusers repository whose pipeline the probe does not list,
   and on a manifest that names a publisher other than Hearthscale: each
   answers the exact plan or the exact refusal, and none writes a byte before
   Approve. Interrupt a running plan at the pull, at the engine staging and at
   the daemon; restart resumes it as pulls resume today and the record follows.
   Cancel one and see its part file stay and its record say `cancelled`. No
   per-model list, pipeline class or repository name enters hearthd.
2. **An app declares what it needs [agent].** The manifest's inference slots,
   their consented facts, the SDK schema and the packer check. hearthp reads the
   verified manifest, asks the selected Server to prepare each slot, shows the
   plan inside the app's Install review, commits it on Install through the
   local plane, and enables the dependent task only when the record is
   `ready`. The app stays visible with its setup state while a plan is
   `installing`, `failed` or `cancelled`; an optional slot disables its own
   feature and nothing else. Uninstall deletes the app's records and no file.
   Install a small music app into a clean data root and see one review install
   Diffusers and the model; install a second app that names the same model and
   see the plan cost nothing new; uninstall one and see the model stay; verify
   Ash, which declares only `agent.model`, installs with no plan at all, and
   that a model installed from Explore in slice 1 fulfils a later app's slot
   without a download.
3. **Remote approval [agent].** The proposal over iroh and the Server's inbox.
   A remote hearthp submits a prepared plan and shows “Waiting for approval on
   <device>”; the inbox on the target shows the app or the library owner, the
   requesting device, the runtime code, the model components, the costs and
   the compatibility result, and approves or denies that digest through the
   local plane. Verify with two distinct endpoint identities: a granted peer
   cannot install before approval; a wrong digest, a replay, another owner's
   record, an expired plan, a disconnect and a revoked grant each commit
   nothing and expose nothing. Verify on two physical machines before calling
   it done. Include a Windows desktop requesting a Linux-only package on a
   Linux Server: approval installs it there and no Windows copy exists; the
   same package asked of a Windows Server explains the requirement before
   approval. Change the target and see the plan prepared again.
4. **Two shapes, five families [agent].** Declare the shape on every package
   and move each family to it in its own commit, deleting that family's spawn
   branch in the same commit: llama.cpp as the server shape it already is;
   `sd-cli`, `whisper-cli`, sherpa-onnx and the Diffusers worker as the job
   shape, with the Diffusers request file and stdout lines as the one job
   protocol. After each move, run the family's real path — a chat turn with
   Stop pressed mid-stream, a render cancelled mid-way, a transcription, a
   speech synthesis, a music piece — and confirm the lease, the gate, the
   log relay, the failure reason and shutdown behave as the reviewed daemon
   did. End with two families running together on this Windows machine and
   `Task Manager` showing no orphan after a hard kill.
5. **Forks and new families [agent].** Every row names the repository its
   release comes from, the catalogue refresh reads each family's repositories,
   and the Runtime card takes a fork's repository and lists its builds in the
   family's dropdown, labelled with their source; verified by adding Prism's
   llama.cpp repository as a fork, installing its Vulkan build, and running a
   PQ2_0 file on it beside the stock builds in the same dropdown. vLLM for
   supported Linux hosts as a managed-Python server family, prepared from
   Windows and installed on a Linux Server under slice 3; MLX for Apple
   silicon as a managed-Python server family, which Simon verifies on his
   Mac. WSL, if supported, is an explicit managed Linux target, not native
   Windows vLLM. Verify every claimed OS and backend on actual hardware;
   record the machines this cannot reach in `NOT-BUILT.md` without claiming
   them.
6. **Hardware variants and updates [agent].** Exercise declared equivalent
   variants on a small and a large host and Music3's low-memory configuration.
   Confirm a `ready` record keeps its exact choices, the estimate states its
   uncertainty, an app update keeps the working app and record until the new
   plan is `ready`, and concurrent work cannot pass the host's admission.

Every slice keeps the existing install/inference path working and updates
`NOT-BUILT.md` with actual manual evidence. No programmatic test suites are added.
Universal discovery does not promise every model runs on every OS or GPU.

### What earlier sections of this plan say that these decisions supersede

The sections below this one are the record of what was decided and built from
2026-09-05 on, and they are not rewritten. Where one of them contradicts the
2026-09-20 and 2026-09-21 decisions above, this list names the sentence and
what stands in its place; a sentence not listed here still binds.

- **What we copy, MLX row** — _"Everything, at launch. Decided 2026-09-05: no
  MLX at launch"_, and the Deferred row that allowed only a Rust binding over
  `mlx-c`. Diffusers already ships as a managed Python environment
  (2026-09-20), so a managed-Python server package for `mlx_lm.server` is the
  route, in slice 5 above, verified on Simon's Mac. Deferred's datacenter row
  (vLLM, SGLang) goes the same way: vLLM is a Linux server package in slice 5.
- **D1** — _"`hearthd` has no runtime probe"_ stands for Ollama and LM Studio,
  which remain plan 02's. It does not stand for packages: hearthd surveys and
  probes every package it installs.
- **D4** — _"Runtime families are trusted adapters in `hearthd`; downloadable
  release records are data"_ and _"Adding a family requires a trusted
  adapter"_. A runtime is a package with a declared shape; adding one is a
  catalogue manifest and, where the shape needs it, a locked environment. The
  family branches in the daemon are deleted by slice 4.
- **D5** — _"Which engine runs a discovered file is decided by its name and
  extension, and by nothing else"_. Superseded on 2026-09-20 by task, tags,
  architecture metadata and asset roles, and by the package's declared
  tasks, formats and probed pipelines above.
- **D6** — _"`role` is a closed set of four"_. Contract majors 3 and 4 carry
  the roles the Server serves — text, vision, utility, image, music, speech,
  transcription, embedding, reranking and draft — and the task vocabulary is
  the contract's.
- **D7's local plane table** names the routes of 2026-09-06. The plane has
  since gained settings, packs, import, companions, relations, logs and the
  previews; `server.rs` is the record of what it serves, and this section adds
  `GET /local/plans`, the approve and deny routes and the inbox frame.
- **D8's first paragraph** — the twelve-field ceiling, already superseded on
  2026-09-20 by **Server model controls and downloadable runtimes**.
- **Slice 14's** _"Metal through llama.cpp and no MLX"_ — both are installed
  on Apple silicon by default (D4, 2026-09-21); GGUF runs on llama.cpp Metal
  and MLX repositories run on MLX, so neither is chosen over the other.

Primary references: [Hub relationships](https://huggingface.co/docs/hub/model-cards#specifying-a-base-model),
[PEFT composition](https://huggingface.co/docs/peft/main/en/developer_guides/lora),
[Prism's required fork](https://huggingface.co/prism-ml/Ternary-Bonsai-2-27B-gguf#these-files-need-our-llamacpp-build),
[MLX-LM](https://github.com/ml-explore/mlx-lm), and
[vLLM host requirements](https://docs.vllm.ai/en/latest/getting_started/installation/gpu/).
Standalone runtime discovery also uses the documented
[Hub metadata fields](https://huggingface.co/docs/hub/model-cards),
[Diffusers pipeline index](https://huggingface.co/docs/diffusers/using-diffusers/loading),
and [Transformers custom-model configuration](https://huggingface.co/docs/transformers/custom_models).

## Publisher identity and structured model details — decided 2026-09-20

Standalone models, named derivatives and merges use their own publisher's
artwork. Repackaged quantizations and adapters inherit the immediate main
model's artwork through declared Hub lineage. A different model identity such
as Prism's Bonsai keeps Prism's artwork even when its Hub relation says
`quantized`. A base architecture does not choose a logo. Missing lineage keeps
the actual publisher; it does not guess ancestry from a familiar family name.
All surfaces consume one resolved model identity, including Explore, installed
and loaded models, settings, previews, the installer and the platform model picker. Publisher
avatars are fetched from Hugging Face for Hub identities. The Server caches
resolved identities on disk; each renderer uses normal image caching. The Hub
does not declare a universal distinct-model branding field: quantization
inheritance requires declared lineage and preservation of the parent model's
name, ignoring format suffixes. Distinct names retain the publisher; ambiguous
or multiple-parent identities do not select an arbitrary ancestor. The inference
catalogue carries this resolved identity in contract major 4, mirrored in Rust
and TypeScript with `hearthscale/contract/4`.

Explore details show labeled Parameters, Architecture and Formats values as
compact chips, followed by a divided Capabilities row with icon-and-label chips.
Context and ancestry remain separately labeled facts. Values come from live
Hub GGUF/config/Safetensors metadata and declared format tags or repository
files; unknown values stay absent. A listed format describes the repository,
not a promise that Hearthscale has its runtime. The shared design system owns
the details and avatar components.

## Server model controls and downloadable runtimes — decided 2026-09-20

**Repository families, fit guidance and observable inference — decided 2026-09-20.**
Explore exposes the Hub's declared base-model relationships: quantizations,
finetunes, adapters and merges, independently of direct download candidates.
Related repositories open their own verified download options; listing a
relationship is not a claim that an adapter can execute it. Downloads pin and
verify every required component and shard. Fit badges distinguish full GPU, partial GPU and likely
insufficient memory, explain their model-size estimate and hardware budget, and
remain estimates rather than admission guarantees.

**No model recipes in the Server — decided 2026-09-20.** The daemon carries
no knowledge of a particular model: no repository names, component lists,
pipeline class names, display names or default settings for one model. What
it knows is what a runtime accepts. Diffusion weights whose tensor layout
loads beside separate companions (a VAE, CLIP, T5 or language-model text
encoder, in stable-diffusion.cpp's vocabulary) take those companions from
the same repository where a file's name says which role it fills, otherwise
from the model's family — the base model the card names and the most
downloaded quantisations of that base, whose files that fit each role are
offered with one chosen (the weights' own quantisation, else the largest) —
and otherwise from wherever the user chooses in Explore: a repository and one
of its weights files per missing role. Every companion is pinned to its
repository's commit and checksum in the model's manifest. The Hub's declared
base-model relation, not a list in code, defines the family. A Diffusers
repository is loaded by the
pipeline class its own `modular_model_index.json` names, when the installed
runtime's probe lists that class; every component must come from the same
repository, and repository Python is never run. The runtime, not the
Server, states the pipeline's inputs and outputs; the music request offers
what it has and passes only what the pipeline accepts. A model's name is
its repository's, or the file's own stem where one repository publishes
several models. Per-model defaults come from the user's settings page,
never from code.

**Fit guidance in download menus — decided 2026-09-20.** Every download variant
and vision-projector option shows the same green full-GPU, blue partial-GPU or
red likely-insufficient estimate as the selected download. Unknown hardware or
size remains explicit. Required companions count toward the estimate; until a
vision projector is chosen, reserve the largest verifiable offered projector
and disclose this assumption in the selected estimate's tooltip. Descriptive
tooltips wrap within their surface. Menu estimates use a small colored icon at
the right of each two-line row, with accessible text and the full fit label in
a hover title. They create no extra row, focus target or clipped tooltip surface
inside the scrolling picker.
Download metadata uses the shared compact details layout: labeled task/runtime
chips and component filename chips, with status messages on separate lines.
There are no dot separators between values.

The API and Surfaces pages become one API & access page: loopback credentials,
iroh identity and grants, just-in-time loading, and server diagnostics. Requests
record lifecycle events with request IDs across both transports. Request content
is redacted by default; verbose diagnostics are opt-in, and authentication
headers and credentials are never logged. A bounded live log viewer supports
filtering, clearing and opening the log folder. Model previews show elapsed time,
loading state, streaming text and measurable media progress, with technical
diagnostics beneath the output. Unknown progress remains indeterminate.

The Server opens at the desktop's 1360 × 860 size. Its fixed-width sidebar action
uses the same shared component as Marketplace for every lifecycle label. Preview
actions use the desktop settings buttons.

**Hub tasks and managed Python inference — decided 2026-09-20.** Capability
marks include the Hub's task vocabulary, independently of tools and reasoning.
The catalogue carries all declared tasks in contract major 3, mirrored in Rust
and TypeScript with `hearthscale/contract/3`. Recognizing a task does not claim
that its weights can run on an installed adapter. Explore breadcrumbs name the
selected model; their ancestor buttons use the desktop's hover plate. Model
statistics share a row with the Hugging Face action, with download/like icons,
the publisher mark on the left and the external-link arrow on the right.
Settings controls use the existing flat glass style; onboarding's raised film
does not apply to dropdowns, settings actions or selected tabs. Notes outside a
card align with its text inset. Numeric inputs have theme-aware steppers. Explore
sorts the combined live Hub results by the requested Hub score; curated speech
packs occupy their own filter and never precede the sorted live results.

Diffusers is a managed runtime family, downloaded on demand into an isolated
Python environment. Its reviewed, hashed dependency locks and trusted worker
ship as integration code; Python, PyTorch and model libraries download during
installation. No global Python or package installation is required. Installed
environments have independent versions and lifetimes alongside native engines.
The music adapter loads a repository's complete Diffusers modular component
layout, pinned to one commit, without executing repository Python. CUDA
CPU-offload settings include a low-memory mode that group-offloads the
heaviest component with synchronous transfers, which avoids additional
pinned host-memory copies. Lyrics reach the pipeline as typed; how a model
asks for an instrumental piece is the model card's to say. Worker
diagnostics go to the Server log; the UI receives the error message.
Lyrics, musical instructions, duration, diffusion steps, guidance and seed reach
the pipeline. Music generation is available through the authenticated audio
API and the Server preview, returns WAV, and cancels its worker on disconnect.
Runtime and model removal remain blocked while their work is active. Shared
GPU execution follows the same parallel/exclusive policy as image generation.

The Server follows the structure and capabilities of Bionic's local-model
settings, inspected on the Windows host: Explore, Library, Loaded Instances,
Local Model API, Local Model Defaults and Runtime. The implementation remains
Hearthscale's own, with every reusable control in `packages/ui`. This decision
supersedes the twelve-field ceiling in **Model settings**, the app-release-only
engine policy in **Engines are versioned artefacts**, the exclusive-only image
gate in **Residency policy**, and the earlier voice exclusion below.

Library rows show the model name, task, size, format and quantization, with a
gear for model defaults and contextual actions. Paths, catalogue
tiers and daemon versions do not occupy the main page or repeat on each model.
Model information belongs in details. Explore uses a compact repository list,
one selected repository's model card and a variant picker, and distinguishes
text, image and speech tasks before offering a download.

**Model settings occupy the inner window — decided 2026-09-20.** The library
gear opens `Server / My models / model name` inside the Server's inner window.
The My models breadcrumb returns to the library. Loaded-model gear actions open
the same page. Horizontal category tabs use a selected glass button, never an
underline. Settings dropdowns, numeric inputs and file-picker buttons share a
30 px control height and the body text size. Dropdown menus are at least as
wide as their trigger, constrained only by the available window space. File
pickers use the same shared settings-button tokens as the desktop settings.

**Complete capability marks and runnable discovery — decided 2026-09-20.**
Library and Explore rows show vision, tool calling and reasoning independently.
Capability evidence comes from catalogue declarations, GGUF chat templates and
Hugging Face tokenizer configuration and tags. The inference contract's major
version 3 includes the reasoning flag alongside vision and tools. The default
search queries runtime-relevant formats. Opening an original repository without
supported files offers its declared GGUF quantizations, with the publisher
explicitly selected before viewing that repository's download options. It does
not download Transformers weights for llama.cpp. Explore devotes 38% of the
inner window to its results, with aligned search, filters and row contents.
Mixed repositories initially select main-model weights, preferring Q4_K_M
when present. Draft weights keep their own explicitly named download options.

Per-model settings separate loading, generation, prompting and modality-specific
options. Text controls include hardware fitting, context and GPU placement,
CPU threads, logical and physical batches, concurrent predictions, flash
attention, KV placement and precision, unified caches, checkpoints, memory
mapping and locking, RoPE, and supported draft-model decoding. Generation
defaults cover sampling, repetition penalties, response limits, stop strings,
reasoning and seeds. Prompt defaults include the system prompt and a template.
Every setting reaches the engine, is validated before saving, and states its
dependency or incompatibility. A blank override means inheritance; reset
removes the override. Reads expose catalogue, saved and effective values.
Saved defaults fill absent request values; an explicit caller value wins.
Runtime-owned network, authentication and tool-execution flags are not editable.
The supported controls also cover structured output and grammar, logit bias and
probabilities, thinking/template parameters, vision token limits and sliding-window
cache settings. They remain typed and validated against the selected runtime;
an arbitrary command-line override is not exposed. Vision previews accept an
image with the prompt and use the same image-content request path as callers.
The image-describer helper chooser includes installed chat, utility and vision
models with image-input capability; a catalogue role alone does not establish
or exclude that capability.

Context planning describes the capacity of one request. An explicit context
length sets the runtime's total token pool; separate KV caches divide that
pool among parallel slots, while unified caches share it. Before automatic
fitting, planning uses the configured minimum context, bounded by the model's
training context. The fitting minimum is per request. Once loaded, the
runtime's measured per-slot context replaces the planning value. The Server
must not advertise an unmeasured full model context as fitted capacity.
Disabling unified KV requires an explicit parallel-request count: the supported
llama server's automatic slot mode enables unified KV regardless of an explicit
off flag. Validation rejects that contradictory combination instead of saving
a setting the engine will ignore.

Embedding and reranking are separate model tasks. Repository task and tags,
architecture metadata and explicit asset roles establish the task; a GGUF
suffix does not establish chat capability. The selected llama runtime loads
these models with its supported embedding or reranking mode. Authenticated
`/v1/embeddings` and `/v1/rerank` routes and task-specific Server previews are
their callers. They do not enter the chat picker. This replaces the embeddings
deferral below. Image defaults also expose supported CPU offloading and VAE
tiling, so memory use can be adjusted without changing runtime arguments by hand.

The inference contract is major version 3, with `hearthscale/contract/3` as
its iroh ALPN. Its expanded model-role union is a breaking change; older peers
must fail visibly instead of interpreting non-chat models as chat. Rust and
TypeScript use the same version, roles and transport identifier.
The desktop checks discovery again before a delayed Server launch, so a Server
started during the retry interval is attached instead of duplicated. Quitting
the desktop prevents a pending launch from starting afterward.

Runtime families are trusted adapters in `hearthd`; downloadable release records
are data. The Runtime page fetches release metadata from each family's
repositories, the upstream one the engine set names and the forks the user
added on the card, offers compatible platform/backend/build choices in
dropdowns, downloads optional builds on request, verifies the published
SHA-256 and records installed builds and the selection independently of the
application version. The embedded engine set
provides initial recommendations, installed automatically on first boot when
the selected default runtimes are missing. Refresh errors remain visible and leave the
last successfully read catalogue identifiable. An installed build is retained
until explicitly removed. Switching or removal cannot interrupt an active
request, and a selected build's actual supported options are checked before it
is used. An unsupported setting fails visibly; it is never silently dropped.

Text, diffusion and speech adapters have separate child-process lifetimes.
Parallel modality execution is supported; the host offers parallel or exclusive
GPU scheduling and reports engine memory failures honestly. CPU speech does not
evict GPU text. A running job keeps its runtime until completion or cancellation.
Speech transcription and synthesis belong in `hearthd`, served on authenticated
audio routes with managed whisper.cpp and sherpa-onnx executables and explicit
model assets. No voice UI outside the Server or OS-wide dictation is implied.

Model import uses the repository's task, tags and supported asset layouts;
a `.gguf` suffix alone does not make a model text, and `.safetensors`
alone does not make it an image model. Each downloadable variant has its own
identity. Models requiring multiple assets name those assets and their roles;
an incomplete or unsupported model is refused with the reason. Adding another
runtime means a real adapter, lifecycle and request mapping, not an inert row.
Repositories with several vision projectors expose a companion picker. The
chosen projector is part of the pinned, verified manifest and model identity;
the Server does not guess which alternative the user intended. Auxiliary
speculative-decoding weights have an explicit draft task and supported method.
They download through Explore and appear in the library and compatible draft
pickers, but cannot be loaded or requested as standalone chat models. Inline
methods that use the target model's own weights do not require a draft import.
Pending downloads retain their model manifest and intent across a Server restart,
including models discovered online. Automatic resume applies to interrupted
downloads; a cancelled download stays cancelled until explicitly retried.
Large assets transfer in bounded HTTP byte ranges. Each range must match its
announced offset and length; only a complete, SHA-256-verified file is promoted.
An idle network transfer fails visibly and preserves its resumable partial.

Verification is on the real host and through the real UI, with the repo's
typecheck, lint, build and Cargo checks. There are no programmatic tests.
Platform-specific capabilities and anything not yet exercised are recorded in
`NOT-BUILT.md`; a broad runtime design is not a claim that every model format
or every upstream experimental feature already works.

Research sources for this decision: Bionic's running Windows UI; LM Studio's
[configuration schema](https://github.com/lmstudio-ai/lmstudio-js/blob/main/packages/lms-kv-config/src/schema.ts)
and [runtime download command](https://github.com/lmstudio-ai/lms/blob/main/src/subcommands/runtime/get.ts);
llama.cpp's [server](https://github.com/ggml-org/llama.cpp/tree/master/tools/server)
and [preset implementation](https://github.com/ggml-org/llama.cpp/blob/master/common/preset.cpp);
its [speculative method and GGUF detection](https://github.com/ggml-org/llama.cpp/blob/b10825/common/speculative.cpp)
and [architecture names](https://github.com/ggml-org/llama.cpp/blob/b10825/src/llama-arch.cpp);
the [whisper.cpp command line](https://github.com/ggml-org/whisper.cpp/tree/master/examples/cli);
and sherpa-onnx's [pretrained speech models](https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/index.html).
Music integration follows the [Diffusers 0.40.0 modular pipeline documentation](https://huggingface.co/docs/diffusers/v0.40.0/modular_diffusers/overview)
and [group-offload memory guidance](https://huggingface.co/docs/diffusers/v0.40.0/optimization/memory).
Task labels follow the official [Hub task registry](https://github.com/huggingface/huggingface.js/blob/main/packages/tasks/src/pipelines.ts).
These describe upstream behavior, not a promise of support for every option.

## Import GGUF files from this computer — decided 2026-09-20

My models accepts GGUF weights already present on the Server computer through
a native file picker. An optional vision projector is selected explicitly;
the Server does not search neighboring folders or guess a companion. The
authenticated, loopback-only `/local` administration plane owns inspection
and import. A remote inference peer cannot name host files or invoke this
operation. This completes the local-library workflow alongside Explore's
verified downloads, as described by LM Studio's
[local model import](https://lmstudio.ai/docs/app/advanced/import-model).

The Server reads the actual GGUF metadata and tensor layout to determine the
supported task, including auxiliary draft methods. A file extension or a name
does not establish capability. Unsupported, incomplete or conflicting layouts
fail with a useful reason. Draft weights remain library-only companions;
projectors cannot become standalone models. A selected projector participates
in the imported model's identity.
For split GGUF weights, selecting the first shard identifies the complete
declared sibling set in the same folder. Inspection combines metadata and
tensor evidence from that set; a missing or conflicting shard refuses import.

Import copies the selected files into managed model storage and leaves the
source files untouched. It hashes and validates the copied content, checks
available space and commits the model manifest only after every required file
has completed successfully. The UI exposes progress, failure and cancellation
for the copy operation. Cancellation or failure must not leave a partially
imported model available for loading. The runtime is selected separately, and
importing files does not load the model. Removing an imported model deletes
the managed copy, never its original source.
The local source paths belong only to the durable administrative import intent.
An import interrupted by shutdown resumes at startup; an explicitly cancelled
import waits for Resume. Retrying copies all selected files again and
checks their source sizes and modification times before and after copying. Sources
are not inference-contract data and cannot become remote download URLs.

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

| Piece     | File                       | What it does today                                                                                                                                                                                                                                                     |
| --------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Catalogue | `manifest.rs:43-45`        | `include_str!("../manifest.json")` — the model set is compiled into the binary. Three rows: `qwen3-4b` (chat), `qwen3-0.6b` (utility), `sd15` (image).                                                                                                                 |
| Engines   | `engine.rs:16`, `sd.rs:14` | `LLAMA_TAG = "b10453"` and `SD_TAG = "master-820-de298c2"`, pinned as GitHub release zips with sha256, downloaded on first run into `engines\llama-b10453-<backend>\`. Nothing ships in an installer; `tauri.conf.json` has `bundle.active: false`.                    |
| Spawn     | `engine.rs:105-148`        | One `llama-server.exe` child per resident model: `-m <gguf> -a <id> --host 127.0.0.1 --port <free> -c <ctx> -ngl 999 --jinja`, stdout and stderr to `Stdio::null()`, health polled 600 × 200 ms.                                                                       |
| Residency | `state.rs:19-28, 153-256`  | `Slot { Cold, Downloading, Loading, Resident { proc, last_used, active } }`; `evict_to_fit` sums the hand-written `vram_bytes` of resident slots against `probe.vram_bytes - 1 GiB` and evicts least-recently-used idle slots.                                         |
| Probe     | `probe.rs:20-42`           | `nvidia-smi` gives CUDA and real VRAM; anything else gives Vulkan and **an assumed 8 GiB**.                                                                                                                                                                            |
| Images    | `sd.rs:49-52, 73-114`      | CUDA-only, skipped with a warning on other backends; a transient `sd*.exe` per request, `--steps 20 --type f16`, 512×512 default, one PNG through `%TEMP%\hearthscale-<pid>.png`.                                                                                      |
| Routes    | `server.rs:18-53`          | Contract router (`/hello`, `/control/{bundle,models,downloads,health,endpoint,load,evict,pull,provider/key}`, `/v1/{models,chat/completions,images/generations}`) served on loopback **and to every granted iroh peer**; a local router (`/local/*`) on loopback only. |
| Transport | `iroh_srv.rs`, `grants.rs` | iroh endpoint, ALPN `hearthscale/contract/0`, standing grants by endpoint id, a native consent dialog in the Tauri shell.                                                                                                                                              |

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
   catalogue claim, never the resolved model's, never the engine's effective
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

### What the archived platform document already recorded

`§n` throughout this plan means `docs/archive/PLATFORM.md` §n. That document was
archived on 2026-09-06 and binds nothing; it is cited as the record of what the
code in the tree was written against, and where this plan contradicts it, this
plan is what is built.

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

| Source                                                                          | Licence                                                                                                                                                     | What we copy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | What we do not                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **llama.cpp** (`ggml-org/llama.cpp`)                                            | MIT                                                                                                                                                         | The engine binaries themselves, and — new since `hearthd` was written — **router mode** (`--models-dir`, `--models-preset`, `--models-max`, `--no-models-autoload`, `GET /models`, `POST /models/load\|unload`, `GET /models/sse`), **`--fit`** automatic memory fitting (on by default, 1024 MiB margin), **`llama-fit-params`** as a pre-load estimator, `--cache-ram`, and the `libmtmd` multimodal content parts.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `--tools` and `--mcp-servers-config`: a filesystem path that bypasses our permission model. Both stay off. `--sleep-idle-seconds`: the engine's idle sleep knows nothing about provenance or pinning, and two unload mechanisms for one job is one too many — D3's sweeper is the only one.                                 |
| **stable-diffusion.cpp** (`leejet`)                                             | MIT                                                                                                                                                         | The `sd-cli` child-process model we already use, widened to the Vulkan, CPU and macOS-arm64 builds that now exist. It is also the only realistic local **video** runtime (Wan 2.2, LTX-2.5).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | The `sd-server` variant and the `diffusion-rs` crate: 11k downloads, no benefit over a child process.                                                                                                                                                                                                                       |
| **whisper.cpp** (`ggml-org`)                                                    | MIT                                                                                                                                                         | **Revised 2026-09-20:** managed `whisper-cli` CPU processes behind the authenticated transcription route; release discovery offers packages for the host architecture. sherpa-onnx supplies a separate ONNX adapter.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | In-process C++ FFI, built-in Silero VAD, Parakeet and live microphone capture are not implemented.                                                                                                                                                                                                                          |
| **LM Studio** — `lmstudio-js`, `lms`                                            | **MIT**, © 2025 Element Labs Inc. / © 2024 LM Studio. The desktop app and `llmster` are closed; the docs repo has no LICENCE, so its prose is not reusable. | Read for exact names, types, defaults and bounds, then **re-implemented in Rust**: the five-field public load contract (`context_length`, `eval_batch_size`, `flash_attention`, `num_experts`, `offload_kv_cache_to_gpu`), `echo_load_config`, the library layout `<publisher>/<model>/<file>`, one document carrying library **and** `loaded_instances`, the `variants`/`selected_variant` and `model@quant` shape, `capabilities` as data on the model, JIT loading with idle TTL and auto-evict, **provenance decides lifetime** (a model the user loaded is permanent; a model an app caused to load is disposable), `--estimate-only` before a load, the engine record `{ name, version, engine, platform, cpu, gpu, supportedModelFormatNames }` with an engine selection map — which we key by engine kind rather than by format, for D4's reason — the `lms runtime survey` incompatibility enum, and the declarative `dependencies: [{ key, condition }]` that greys a field out until its prerequisite holds. | `model.yaml` / modelyaml.org (Draft status, a third-party spec inside our data model); presets published to a hub; multiple loaded instances of one model; "Serve on Local Network" (our remote path is iroh with pairing, not an open bind).                                                                               |
| **Ollama**                                                                      | MIT                                                                                                                                                         | Two ideas: `keep_alive` semantics (a duration, `0` to unload now, negative to pin), and the OOM ladder (retry once with a smaller context, then evict all and retry once). The detection probe itself is category 02's, not this plan's — D1.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Its registry, its Modelfile, its blob store, and its `findRunnerToUnload` ordering. Plain LRU by last use is easier to explain and no worse.                                                                                                                                                                                |
| **LM Studio Bionic**                                                            | Closed                                                                                                                                                      | The **idea only**: one setting picks a model that processes images for a text-only primary. Shipped 2026-08-27 in Bionic 1.1.0 ("Vision subagents for letting text-only models understand images"), in the same release as images in tool-call results.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Any code.                                                                                                                                                                                                                                                                                                                   |
| **opencode-eyesight**, **pi-image-subagent** (MIT), **Open WebUI issue #16864** | MIT / a proposal                                                                                                                                            | The mechanism of the same idea, verified in readable code: fire only when the active model lacks vision; use the accompanying user text as context; cache per image + context + model; cap the description; a reprocess action.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Open WebUI's code (its own licence and stack), and the "tell the model images are transcribed" nudge, which invites more image-returning tool calls.                                                                                                                                                                        |
| **Kokoro-82M** (Apache-2.0) on **sherpa-onnx** (Apache-2.0)                     | Apache-2.0                                                                                                                                                  | **Revised 2026-09-20:** downloaded complete voice packs and managed sherpa-onnx speech synthesis; VITS voices use the same runtime family.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `OHF-Voice/piper1-gpl` — **GPL-3.0**; it must not be linked into a proprietary desktop app. Piper _voices_ played through sherpa-onnx are fine.                                                                                                                                                                             |
| **MLX / mlx-lm**                                                                | MIT                                                                                                                                                         | Nothing yet. Measured: MLX beats llama.cpp Metal 1.4–3× on generation and Apple's own M5 figures show 4.06× time-to-first-token — but prefill is MLX's weak spot, the API is still moving, and driving it means either a Python runtime or an unofficial Rust binding.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Everything, at launch. **Decided 2026-09-05: no MLX at launch.** llama.cpp `bin-macos-arm64` with Metal is the Apple silicon engine, and MLX stays in Deferred behind the sharper trigger written there. This is Simon's own bullet and the answer is against it, so it is written plainly rather than left as a silent no. |

Verified against primary sources by the researchers: every llama.cpp flag,
route and asset name; the LM Studio field names, defaults and bounds; the
Ollama API and scheduler; the **engine** licences. Inferred and marked as such
by them: that llama.cpp's router mode covers our supervisor's whole job; that
Bionic uses no structured caption schema.

**No licence gate stands in front of a slice.** Every engine binary above is
MIT, the curated weights ship as the catalogue names them, and category 10 ships
the third-party licence notices for both with the installer and names them on
the About surface. No row waits for a review.

---

## Design

### D1. `hearthd` stays the engine. Ollama and LM Studio are read by `hearthp`, never by `hearthd`.

`hearthd` is the native engine and the only inference plane this plan builds. A
running Ollama (`127.0.0.1:11434`, honouring `OLLAMA_HOST`) or LM Studio
(`127.0.0.1:1234`) is **detected, listed and proxied — in `hearthp`, by
category 02**, and it is usable the moment it is found, with no enabling click:
it is loopback, the user's own software and the user's own weights. `hearthd`
has no runtime probe, no merged external catalogue and no `GET /local/runtimes`.
One router, one id namespace, one answer to "where did this turn run". We never
install, start, stop or load models in another vendor's daemon.

**An external runtime is outside the gate, and the product says so in words.**
D3's gate governs the models `hearthd` loaded and nothing else. Ollama and LM
Studio hold the same device on their own schedule: they can take memory
`hearthd` had just fitted a model into, and they can start a load while a render
holds the device. We do not arbitrate that and we do not pretend to. The
client's Providers page states this beside every external row — category 02 owns
the page and its words, and its registry design already commits the row to say
that an external runtime is outside our GPU gate — and a turn on an external
model that fails for want of memory reports the runtime's own message under
`upstream_unavailable`. The honest scope of Simon's "the compute
is never overloaded" is the models this product loaded.

### D2. One `llama-server` in router mode replaces the supervisor.

`hearthd` starts **one** `llama-server` child with no model:

```
llama-server --models-preset <data>/inference/hearthscale.ini
             --models-max <n> --no-models-autoload
             --host 127.0.0.1 --port <ephemeral>
             --api-key <secret> --no-webui --fit on --fit-target 1536
             --cache-ram <settings.cacheRamMib>
```

and drives it with `GET /models`, `POST /models/load`, `POST /models/unload`
and `GET /models/sse`. **No `--models-dir` (2026-09-06):** the router's
directory scan names a model by its top-level folder and does not descend, so
the `<publisher>/<model>/` layout of D5 is invisible to it; the preset alone
names every model, with its file paths, and that is one source rather than
two. **`--no-models-autoload` is not optional.** The router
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
`hearthd`'s, the memory arithmetic is the engine's.** `hearthd` decides _what
should be resident_; `--fit` decides _whether it fits and what overflows to
CPU_, measured against free device memory rather than our hand-written guess.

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
  row = catalogue[M]                       or 404 model_unknown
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

**The OOM ladder never overrides a number the user set.** It retries only where
the context was left unset for `--fit` to choose. A `contextLength` set as a
per-model default or sent on the request, which does not fit, answers
`no_capacity` naming the setting, the value asked for and the value that fits.
Silently loading 4096 when the user asked for 32768 and reporting success would
be an invented default hiding the user's input, and §15 rule 18's opposite.

### D4. Engines are versioned artefacts, surveyed and selected

**Revised 2026-09-20.** Runtime builds are downloaded independently of the
application release. An engine record identifies its family, upstream build
and tag, platform, CPU architecture, acceleration backend, supported formats
and roles, managed directory and checksummed release assets. Installation
records also expose compatibility, supported options and values, progress and
failures. No record points to a bundled engine directory.

`<data>/inference/engines/engines.json` records installed builds, the selected
build for each family and requested installs. `runtime-catalog.json` keeps the
last successfully read release records. The selected value is
`<name>@<build>`, keyed by engine family: `llama.cpp`, `stable-diffusion.cpp`,
`whisper.cpp` or `sherpa-onnx`. A family can serve several formats and tasks.
Adding a family requires a trusted adapter, model-layout validation and request
mapping as well as its catalogue records.

The runtime survey reports compatibility with an explicit reason:
`compatible`, `gpuRequiredButNoneFound`, `gpuDriverUnsupported`,
`noSupportedGpus`, `invalidCpuInstructionSetExtensions`, `incompatiblePlatform`,
`missingLibraries` or `errorSurveyingHardware`. A selected build that becomes
incompatible remains identifiable and fails visibly; there is no silent switch
to another backend. An active request prevents switching or removing its runtime.

**No engine binary ships in either installer.** The embedded `engine-set.json`
contains initial recommendations. First boot selects and downloads the
recommended builds for the host; optional builds download when requested. All
builds live below the inference data root. The combined client install and the
Server-only install use this same policy; category 10 owns their packaging.

The initial recommendations are:

| Platform      | Language and vision | Image generation            |
| ------------- | ------------------- | --------------------------- |
| Windows x64   | llama.cpp Vulkan    | stable-diffusion.cpp Vulkan |
| Windows arm64 | llama.cpp CPU       | No recommended image build  |
| macOS arm64   | llama.cpp Metal     | stable-diffusion.cpp Metal  |
| Linux x64     | llama.cpp Vulkan    | stable-diffusion.cpp Vulkan |

**MLX and vLLM are installed by default where they run — decided 2026-09-21.**
Once slice 5 of the runtime-extension section publishes them, MLX is a default
package on macOS arm64, and vLLM is a default package on Linux x64 when the
host survey finds an NVIDIA GPU with a driver vLLM's manifest accepts; a Linux
host without one is offered vLLM in Runtime and downloads nothing for it. A
default row's condition is the package's own host requirement, so
`engine-set.json` gains no second rule. Installed by default does not mean
selected over llama.cpp: a model's format names its package — GGUF runs on
llama.cpp, an MLX repository on MLX, a Transformers safetensors repository on
vLLM — so the two never compete for one model, and Explore offers the
quantisation that matches the runtime the host has. The vLLM environment is
several gigabytes; the first-boot install shows it as its own row with its
bytes, and the Server installs it after the smaller defaults.

Runtime refresh discovers additional compatible upstream builds, including
whisper.cpp transcription and sherpa-onnx transcription and speech synthesis.
Backend choices depend on the release assets and host architecture. This table
is an initial recommendation set, not a permanent runtime inventory or a claim
that every listed platform has been exercised. `NOT-BUILT.md` records the
Windows verification and the remaining platform checks. macOS x64 and Linux
arm64 product support remain in Deferred.

**Model storage and runtime installation are separate.** Supported weights may
be downloaded or imported before their runtime is installed. Explore does not
block a valid file set merely because its engine is absent. Loading, generation
and previews require a selected compatible runtime and report the missing
requirement. Unsupported model layouts still fail before import or download.

The Runtime page refreshes upstream metadata, verifies published archive
SHA-256 digests and installs selected builds. Installed manifests persist
independently of the remote catalogue, so refreshing cannot remove a working
build. Removing the selected build clears that family's selection and does not
cause reinstallation at restart. Progress, compatibility and upstream failures
remain visible. The dated **Server model controls and downloadable runtimes**
decision above owns this policy.

### D5. The model library on disk

The path is both the local key and the remote identifier — LM Studio's best
cheap idea:

```
<install>\resources\inference\
  hearthd.exe, the Server app
  catalog.json                                         the curated set of this release

%LOCALAPPDATA%\Hearthscale\inference\
  engines\<runtime-directory>\                         every downloaded runtime build
  engines\engines.json                                 installed builds, selections, requested installs
  engines\runtime-catalog.json                         cached upstream release records
  models\
    hearthscale\qwen3-4b\
      Qwen3-4B-Q4_K_M.gguf
      model.json
    ggml-org\gemma-3-4b-it\
      gemma-3-4b-it-Q4_K_M.gguf
      mmproj-model-f16.gguf                              projector beside its weights
      model.json
    stable-diffusion-v1-5\sd-1-5\v1-5-pruned-emaonly.safetensors + model.json
    local\<import-id>\                                  imported GGUF files and model.json
    .partial\<sha256>.part                               resumable, hashed before it lands
  settings.json          loading, memory and scheduling policy, visionModel
  model-settings.json    per-model overrides
  download-intents.json  durable downloads and local import requests
  hearthscale.ini        the router preset, written from model.json
  device.key, client.key, grants.json, knocks.json
  logs\hearthd.log       rotating, §3.4
```

There is one program folder for the family and it is category 10's; the
inference tree is a directory inside it, never an install of its own.

Each model directory contains its manifest and complete named assets: weights,
an explicitly selected projector, numbered GGUF shards, or the component files
required by its image or speech adapter. Asset roles establish which file the
adapter uses; a projector does not require a filename prefix. Downloaded and
locally imported models share this managed library. Their files can be stored
before a runtime is selected.

`model.json`, one per model directory, is the row and its defaults:

```jsonc
{
  "id": "hearthscale/qwen3-4b",
  "name": "Qwen3 4B",
  "publisher": "hearthscale",
  "role": "chat",
  "engine": "llama.cpp",
  "format": "gguf",
  "quantization": "Q4_K_M",
  "files": [
    { "path": "Qwen3-4B-Q4_K_M.gguf", "part": "weights", "sizeBytes": 2497280256, "sha256": "…" },
  ],
  "source": {
    "type": "huggingface",
    "repo": "Qwen/Qwen3-4B-GGUF",
    "revision": "<resolved commit SHA>",
  },
  "maxContextLength": 262144,
  "params": 4022458880,
  "capabilities": { "vision": false, "tools": true, "reasoning": "on" },
  "defaults": { "load": { "contextLength": 16384, "flashAttention": true } },
  "pinned": false,
  "addedAt": 1757030400,
}
```

**One number, one meaning, and the two are never confused.**
`maxContextLength` is what the weights support, read from the model's own
metadata and shown in My models — LM Studio's `max_context_length`.
`defaults.load.contextLength` is the value this catalogue asks the engine to
allocate, and it is the single catalogue default in D8's ladder. Resolving the
user's defaults and parallel/cache policy gives the conservative per-request
`plannedContextLength`; automatic fitting uses the configured per-request
minimum, bounded by the model's training context.
What the engine actually allocated is neither: it is `instance.contextLength` on
the loaded row, and that is the number §10 calls the effective value.

Generation, prompt, image and audio defaults sit alongside `defaults.load`.
They fill absent request values through the matching adapter; explicit request
values take precedence.

`toolCallFormat` is not here and not in the catalogue row: it has two declarations
and no reader today, and this plan gates tools on `capabilities.tools`. One
field, one meaning. We keep our own file rather than adopting `model.yaml`: it
is a Draft third-party spec, and every field we need is already ours.

**`catalog.json` has one home: the release.** It ships beside the executable
inside the app bundle and names the initial curated models. Changing that
curated set requires an app update. Explore model discovery and downloadable
runtime releases have their own online sources and do not wait for that update.

**A model is a file set, not a file, and every file carries a hash.** Simon's
bullet says the downloads are "also not text models", and the shapes differ: a
vision model is weights plus an `mmproj` projector, a large GGUF is a numbered
shard set, and a diffusion model is a `.safetensors`. So `files[]` carries every
part with its own `sha256` and
`part: weights | projector | shard`, the pull is one job over the set, and the
row reaches `present` only when every file has landed and verified. A new part
kind arrives with the first model that has one, in the same change as that
model's row.

**Where a hash comes from.** A curated row's hash is in `catalog.json`, which
ships in the installer. A Hugging Face row's hash is the repository file
listing's LFS `oid` — Hugging Face stores GGUF and safetensors weights in LFS
and publishes their sha256 there. `hearthd` reads the listing, records one hash
per file, and re-validates on arrival (§15 rule 19). **A file that publishes no
sha256 is refused**, with `checksum_unavailable` and the file name on screen; we
never write unverified bytes into the library and never load them. The exact
listing route and field name are the first thing the discovery slice checks
against the live API, because no research digest covers the Hugging Face API.

_Found while building phase 11, 2026-09-08:_ the listing is
`GET https://huggingface.co/api/models/<repo>/tree/<revision>?recursive=1`,
which answers one entry per path with `{ type, path, size, oid, lfs? }`. The
sha256 is `lfs.oid`; the top-level `oid` is the git blob sha1 and is never a
checksum. A file the repository does not store in LFS carries no `lfs` at all —
`happy.gguf` in `ngxson/test_gguf_models` is one — and is what
`checksum_unavailable` refuses. A repository that has moved answers a redirect
to its new name, which the client follows. A discovered file keeps its
repository-relative path as its `files[].path`, which is both the URL suffix and
the path under the model directory, so a repository that keeps its weights in a
folder lands them in the same folder here.

**Which engine runs a discovered file** is decided by its name and extension,
and by nothing else: `*.gguf` → `llama.cpp`; a sibling whose name starts with
`mmproj` is that model's projector and is pulled with it; `…-00001-of-000NN.gguf`
pulls the whole shard set; `*.safetensors` and `*.ckpt` →
`stable-diffusion.cpp`. Every other extension names no engine this machine has.
A repository that holds no file this machine's engines can run is shown in
Explore with that sentence and no download button — not hidden, because a user
who searched for it deserves the reason. A new engine kind adds one line to this
rule and nothing else.

### D6. One catalogue document, states included

`GET /control/bundle`, `GET /control/downloads` and the separate `ModelStatus`
list are deleted and replaced by one document — LM Studio's
"My Models plus what is loaded in one response":

```jsonc
{
  "catalogVersion": "2026-09-05",
  "tier": "mid",
  "visionModel": "ggml-org/qwen2.5-vl-3b", // or null; D10's one setting
  "models": [
    {
      "id": "hearthscale/qwen3-4b", // <publisher>/<model> on this device
      "name": "Qwen3 4B",
      "role": "chat",
      "engine": "llama.cpp",
      "format": "gguf",
      "quantization": "Q4_K_M",
      "sizeBytes": 2497280256,
      "params": 4022458880, // parameter count, or null
      "maxContextLength": 262144, // what the weights support
      "plannedContextLength": 16384, // the resolved load config's value
      "capabilities": { "vision": false, "tools": true },
      "location": "device", // every row this engine serves
      "provider": "hearthd", // recorded on every turn
      "state": "resident", // absent|downloading|present|loading|
      // resident|failed|unavailable
      "reason": null, // on failed and unavailable: engine_absent,
      // checksum_mismatch, disk_full, …
      "progress": { "receivedBytes": 0, "totalBytes": 0 }, // while downloading
      "instance": {
        "contextLength": 16384,
        "gpuOffload": "max",
        "flashAttention": true,
        "loadedAt": 1757,
        "keepAliveSeconds": 600,
        "pinned": false,
        "tokensPerSecond": 41.8,
      }, // the engine's own `timings`, while loaded
      "curated": true,
    },
  ],
}
```

**`role` is a closed set of four**: `chat`, `utility`, `vision` (D10's
described-image helper) and `image` (the model
`POST /v1/images/generations` renders with). Category 02 maps them onto its card
kinds and admits no fifth value; a row carrying one is a contract violation that
breaks loudly.

**Three context numbers, and each says a different thing.**
`maxContextLength` is the weights' claim, shown in My models and never used as a
budget. `plannedContextLength` is the load config `hearthd` resolved for this
row and will ask the engine for. `instance.contextLength` is what the engine
allocated, present only while the model is loaded, and it is the one §10 calls
the effective value; `--fit` may have made it smaller than the plan. A row that
carries neither of the last two has no window, and D13 says what happens then.
`hearthd` serves device rows and nothing else, so the field states one value and
exists so the merged document reads the same shape. **`instance` carries no
`gpuOffload` until slice 6 (2026-09-06):** with `--fit` deciding the offload
and no load setting resolved by `hearthd` yet, the daemon has no value of its
own to state, and a constant would be a derived claim; the field arrives with
the resolved load config of D8. The merged catalogue's
location is category 02's `ModelCard.location` — `local`, `lan` or `cloud`,
derived from the resolved host — and this plan defines no second vocabulary for
it. A row `hearthp` merges on top of this document carries its own two context
numbers from that runtime's own answer, and a runtime that reports nothing gives
a row `unavailable` with `context_unknown` rather than a window we invented. `tokensPerSecond` is the engine's own
`timings.predicted_per_second` passed through unchanged, so the Loaded page
reports a measurement rather than a derived number (§15 rule 7).

**`params` is the model's own parameter count**, read from the GGUF metadata
beside `maxContextLength`, and `null` for a file that publishes none. **The unit
is the raw count the file states** — a 4-billion-parameter model reports
`4022458880`, never `4` — and every plan that reads the field reads that number,
because a rounded billions figure would be a derived value presented as a
measurement (§15 rule 7). It is
data, not policy: this plan reports the count the file states and reports `null`
where none is published, and category 04 owns the `delegate` gate that reads it —
including what a `null` means there, which is not this plan's to decide. A local
GGUF always states its own count, so no device row is ever `null`.

**Id namespaces**, one scheme the contract, the log and the UI share:
`<providerId>/<modelId>`, and the provider id is one path segment: this machine's
engine is `hearthd`, a paired remote engine is `hearthd-<endpointId8>`, and an
external runtime or a cloud upstream is its own segment — `ollama`, `lmstudio`,
one per configured provider. There is no `cloud:` prefix; category 02 deletes the
synthesis that made one, so nothing parses an id for presentation. The resolved
provider id is written on every `assistant` entry, which repairs defect 1.

### D7. The `hearthd` HTTP surface, in two planes

The plane split is the security fix and the whole rule: **the contract plane
reads the catalogue and uses models; the local plane changes the host.** The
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

| Route                                 | Request                                                                                                                                                     | Response                                                                                                                                                                                                                                                                               |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /hello`                         | `{ contractVersion }`                                                                                                                                       | `{ contractVersion, outdated? }`                                                                                                                                                                                                                                                       |
| `GET /control/models`                 | —                                                                                                                                                           | the catalogue document of D6                                                                                                                                                                                                                                                           |
| `GET /control/events`                 | SSE                                                                                                                                                         | `model/residency`, `render/progress`, `engine/state`, `catalog/changed`                                                                                                                                                                                                                |
| `GET /control/health`                 | —                                                                                                                                                           | `{ ok, detail, engines: [{ name, version, state }], degraded? }` — real state, not a constant                                                                                                                                                                                          |
| `GET /control/endpoint`               | —                                                                                                                                                           | `{ endpointId }`                                                                                                                                                                                                                                                                       |
| `GET /v1/models`                      | —                                                                                                                                                           | OpenAI list                                                                                                                                                                                                                                                                            |
| `POST /v1/chat/completions`           | OpenAI body, `content` as a string or content parts (`text`, `image_url`, `input_audio`), **plus `sessionKey` if D9's bench check chooses the pinned slot** | SSE, `usage` on the final frame                                                                                                                                                                                                                                                        |
| `POST /v1/images/generations`         | `{ model?, prompt, size?, steps?, seed?, negativePrompt? }`                                                                                                 | `{ jobId }`, at once — a render is minutes long and D3 makes it a queued job, so the route answers a job rather than an image and the platform's relay changes with it                                                                                                                 |
| `GET /control/renders`                | —                                                                                                                                                           | `[{ jobId, model, prompt, state, progress?, running? }]`, every render that has not ended, in submission order — what the dashboard's Loaded page lists and cancels from (added 2026-09-06, slice 4: the dashboard needs the live jobs on open, not only the frames that arrive after) |
| `GET /control/renders/:jobId`         | —                                                                                                                                                           | `{ state: queued\|waiting\|running\|done\|cancelled\|failed, progress?, running?, data?: [{ b64Json }], error? }`                                                                                                                                                                      |
| `POST /control/renders/:jobId/cancel` | —                                                                                                                                                           | `{ cancelled: true }`, or `{ cancelled: false }` for a job that had already ended; the submitter may cancel its own render, which is using a model, not administering the host                                                                                                         |

There is no separate download frame. A download is a state of a catalogue row,
so `model/residency` carries it with `receivedBytes` and `totalBytes`, and a pull
started from the client and one started from the dashboard report through the
same frame.

**2026-09-20 — audio, embeddings and reranking.** The Server's task-specific
previews call authenticated audio, embedding and reranking routes. Each route
requires the matching model role and runtime mode. These are model operations;
they confer no filesystem or process authority on a remote caller.

**One name for the load-state event: `model/residency`**, which is the name §10
already uses ("`model/residency` on the event stream carries load state"). It is
the frame `hearthd` emits on `GET /control/events`, the frame `hearthp` relays
into `PlatformEvent`, and the frame a surface subscribes to. `model/state` is
not a second name for it; it does not exist.

**Local plane**

| Route                                                                               | Purpose                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /local/host`                                                                   | endpoint id, version, tier, engines, devices                                                                                                                                                                                                                                                                      |
| `GET /local/survey`                                                                 | hardware and per-engine compatibility, with the reason enum                                                                                                                                                                                                                                                       |
| `GET /local/engines` · `POST /local/engines/install` · `POST /local/engines/select` | the engine set and the engine-kind→engine selection                                                                                                                                                                                                                                                               |
| `GET /local/discover?q=` · `GET /local/discover/:repo`                              | Hugging Face search and the file/quantisation list for one repo                                                                                                                                                                                                                                                   |
| `POST /local/hf-token`                                                              | write-only into the keychain, for gated repos                                                                                                                                                                                                                                                                     |
| `POST /local/models/pull`                                                           | `{ catalogue: id }` or `{ hf: { repo, file } }`; answers 507 with bytes needed and free. The platform's `POST /inference/models/pull` relays the `{ catalogue: id }` form for the client (D13); the Hugging Face form stays here, where Explore is                                                                |
| `POST /local/models/cancel` · `DELETE /local/models/:id`                            | cancel a download; delete weights from disk                                                                                                                                                                                                                                                                       |
| `POST /local/models/load`                                                           | `{ id, config? }` → the **resolved** config (LM Studio's `echo_load_config`)                                                                                                                                                                                                                                      |
| `POST /local/models/unload`                                                         | `{ id, force? }`; refuses while busy without `force`                                                                                                                                                                                                                                                              |
| `POST /local/models/estimate`                                                       | `{ id, config? }` → `{ fits, gpuBytes, freeBytes, args[] }` from `llama-fit-params`, labelled an estimate. `gpuBytes` is the device memory the tool projects and `freeBytes` what it saw free; `fits` is true when it changed nothing to fit (2026-09-06: the tool reports no total, so there is no `totalBytes`) |
| `PUT /local/models/:id/defaults`                                                    | per-model load defaults                                                                                                                                                                                                                                                                                           |
| `GET                                                                                | PATCH /local/settings`                                                                                                                                                                                                                                                                                            | keepAlive, maxLoaded, port, engine selection, autostart, JIT, renderGateSeconds, visionModel |
| `GET /local/surfaces`                                                               | **who is using this engine**: each paired platform and each granted peer, with the models each is holding                                                                                                                                                                                                         |
| `GET /local/knocks`                                                                 | the pending knocks: endpoint id, first seen, last seen, and how many times it has dialled                                                                                                                                                                                                                         |
| `POST /local/knocks/:endpointId`                                                    | the one answer to one knock — `{ approve: true }` writes the standing grant, `{ approve: false }` records the refusal                                                                                                                                                                                             |
| `GET /local/events`                                                                 | SSE, loopback only: `peer/knock` when a knock arrives or is answered                                                                                                                                                                                                                                              |
| existing                                                                            | `/local/appearance`, `/local/grants`, `/local/revoke`, `/local/peers`, `/local/quit`, `/local/account`, `/local/link`, `/local/unlink`, `/local/directory`                                                                                                                                                        |

**A pending knock is a question on this plane, and every surface answers the
same one** (decided 2026-09-06). An ungranted peer that dials is refused at once
with `not_approved`, and `hearthd` records the knock in `knocks.json` beside
`grants.json`. **The record outlives the dial and never expires**: an unanswered
knock stays pending for ever, nothing is ever granted automatically, and the peer
re-dials after the grant is written — plan 03 owns the words the dialling side
shows while it stays unapproved. No surface holds a connection open while it
asks. The dial is refused the moment it arrives, the record is what waits, and
the peer connects on its next dial after the grant is written — so no answer is
bounded by a socket's lifetime and none is lost when the daemon restarts.

This deletes the hold at `apps/inference/hearthd/src/iroh_srv.rs:112-129`, where
the connection waits 120 seconds on an in-process channel to the Tauri shell and
a machine with no shell answers no: a question that may be answered an hour later
cannot live inside one TCP connection. `ConsentTx` and `ConsentRequest`
(`iroh_srv.rs:51-56`) go with it.

**Two surfaces, one question.** The Server app raises its native popup
(`apps/inference/shell/src/main.rs:107-123`) when the `peer/knock` frame arrives
and answers with `POST /local/knocks/:endpointId`, and every install that carries
an engine carries that app (D12), so the popup is the answer wherever a screen
exists. On a headless box the pending knock prints in `hearthd`'s terminal
output and is answered there: an interactive prompt where a TTY is attached, and
`hearthd grant <endpointId>` (`apps/inference/hearthd/src/main.rs:22-27`) where
none is, both listing the record with `hearthd knocks` and calling the same route
over loopback. Slice 3 builds `hearthd knocks` beside the existing `grant`
command; the interactive prompt arrives with the headless install category 10
defers, because that install is the only shape with no window. Category 10 states
which surface each download carries.

The frame is on the **local** stream and not on `/control/events` because a knock
is host administration: a granted peer reads the contract plane's stream and must
not learn who else is asking for this machine.

**Errors are structured everywhere.** `{ "error": { "code", "message" } }` with
codes `contract_version`, `model_unknown`, `model_unavailable`,
`context_overflow`, `no_capacity`, `engine_failed`, `upstream_auth`,
`upstream_rate_limit`, `upstream_unavailable`, `disk_full`,
`checksum_mismatch`, `checksum_unavailable`, `engine_absent`, `not_approved`.
`hearthd` maps the engine's own overflow
answer to `context_overflow`, so `hearthp` keys on a code and never on prose.
This is the §10 sentence, built.

### D8. Model settings and where each lives — revised 2026-09-20

Prediction settings travel with the task, load settings travel with the model,
and both may be baked into the catalogue entry. LM Studio reached this split by
removing load parameters from its preset format afterwards; we take it now.

`hearthd` stores per-model load, generation, prompt, image and audio defaults.
Resolution is engine default → catalogue default → saved model override →
explicit request value. The allocated context remains `instance.contextLength`;
the settings document separates catalogue, override, effective and loaded values.

The field set is `packages/contract/src/model-settings.ts`, mirrored in Rust.
The editor groups the controls by task and places hardware placement, RoPE and
other specialized settings behind Advanced. Runtime inspection determines which
flags and image sampler/scheduler values can be selected. Dependencies have
explicit reasons: quantized V cache requires flash attention, projector context
shifting is unavailable, and embedding models do not accept chat generation
defaults. There is no fixed twelve-setting ceiling.

Draft-model decoding, MTP, DFlash, DSpark and n-gram methods are available only
where the selected runtime exposes their flags. Model compatibility still
belongs to that runtime; merely choosing a method does not train compatible
draft weights. A separate draft must be installed, text-compatible and distinct
from the target. Structured-output shape, conflicts and numeric bounds are
validated before saving; grammar syntax and model-specific template semantics
are validated by the runtime during prediction.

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

**Bench result, 2026-09-06 (llama.cpp b10825, router mode, `np = 2`,
`--cache-ram 8192`).** The router forwards `id_slot` to the child, so the
pinned slot would have worked — but it is not needed. With the engine's own
cache alone, a 726-token session prompt sent again after another session's
turn answered with 725 tokens cached and a prefill of 14 ms against 19.8 s
cold, on any slot and with no pinning; on `hearthd`'s own proxy the second
turn of an 843-token prompt prefilled in 6.6 ms against 16.4 s. **The engine's
own prompt cache ships; the pinned slot is not built**, `ChatCompletionRequest`
gains no `sessionKey`, and `np` stays at the engine's default. The archived
§10 sentence about a session key is listed as superseded at the end of this
plan.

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

The catalogue gains `role: "vision"` and `capabilities.vision`. When a `user`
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
client's Providers page says the same), `engine_failed` (the vision call returned an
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
one sentence in that case — _"This model cannot see images; it read a
description written by <model>. Ask on a model that sees images for anything
that needs the pixels themselves."_ — and the client's Providers page names
which models see images, so the honest answer is one click away.

### D11. Speech inference and client voice capture

**Revised 2026-09-20:** the Server runs transcription through whisper.cpp or
sherpa-onnx and synthesis through sherpa-onnx, with downloadable runtimes and
explicit model assets. The authenticated `/v1/audio/transcriptions` and
`/v1/audio/speech` routes are real operations, and the model's Try tab consumes
them. CPU audio workers are bounded, cancellable and supervised through daemon
shutdown. Input transcription accepts mono 16-bit PCM WAV; synthesis produces
WAV. Arbitrary codecs, microphone capture, composer dictation and hands-free
conversation are separate client capabilities and remain unbuilt.

The ownership boundary is: **the microphone is the client's, the model is
`hearthd`'s, the turn is `hearthp`'s.**

- **Capture** is the renderer: `getUserMedia({ audio: { channelCount: 1,
echoCancellation: true, noiseSuppression: true, autoGainControl: true } })`,
  an `AudioContext({ sampleRate: 16000 })`, an `AudioWorkletNode`, a 16-bit PCM
  WAV per utterance. It is the only place with a microphone permission story.
  `webkitSpeechRecognition` must never be used: Google closed the Chrome Speech
  API to non-Chrome shells, and it would not be local anyway.
- **The model** is `hearthd`'s, because it owns download, sha256 verification,
  residency and the engine binaries. The managed CPU adapters are whisper.cpp
  and sherpa-onnx; exposing a model does not claim its accuracy on a person's
  recordings. A listening evaluation belongs to a client dictation release.
- **Orchestration** is `hearthp`'s: it stores the recording in
  `sessions/<id>/files/` under the artifact budget (§10 already decides this),
  calls the route, and hands the text back.

The shape is press-to-talk into the composer, not hands-free: with a local 20B
model the time-to-first-token alone can exceed the whole 800 ms conversational
budget on mid-tier hardware, and a promise we cannot keep is worse than no
promise. A model-only capability raises no consent card (§7.9), so transcription
would ask nothing; the operating-system microphone permission is the client's.

### D12. The dashboard — the LM Studio-shaped surface

`docs/archive/PLATFORM.md` §1 already places it: "An icon in the desktop's top
row, beside help, opens the server app's dashboard." That mark is the role
`server`, drawn from Remix `cpu-line` and named in
`packages/ui/src/shell-icons.tsx` like every other mark, never drawn by hand. It
opens the Server program's window; when the engine is a different machine, the
client's Providers page names that machine instead, because a dashboard is a
local surface.

**One Server program, in every install** (decided 2026-09-06). The Tauri Server
app — the dashboard window, the tray, the knock popup and `hearthd` under it —
ships inside the combined install exactly as it ships alone. The desktop client
never spawns `hearthd`: at launch it starts the Server executable hidden, with
`--no-tray`, so one program supervises the engine on every machine, and the
combined install's updater carries both. Pressing the title bar's CPU button
launches that executable with `--show`; Tauri's single-instance plugin forwards
the argument to the running copy, which shows and focuses its window, so nothing
starts a second one. The Server app draws its own tray only when it runs alone.

**The dashboard shell is the Tauri 2 application at `apps/inference/shell`**
(decided 2026-09-06), rendering `packages/ui` like every other surface in the
product. It keeps what it already holds — the window, the tray
(`apps/inference/shell/src/main.rs:65`), the native knock dialog D7 drives and
whose words category 03 owns, and `hearthd` started and stopped beside it — and
it gains the three things that make its window the client's twin:

- **A custom title bar**: `decorations: false` in `tauri.conf.json`, a drag
  region, the lockup on the left, and caption buttons drawn from the glyphs
  `packages/ui` already publishes (`WinMinGlyph`, `WinMaxGlyph`,
  `WinRestoreGlyph`, `WinCloseGlyph`,
  `packages/ui/src/shell-icons.tsx:296-346`). WebView2 offers no caption
  overlay, so these buttons take their own clicks and call the window commands
  themselves; the Snap Layouts flyout the client's system overlay keeps is the
  one behaviour this window does not have.
- **The client's glass CSS**, which is `packages/ui`'s `--glass` over an opaque
  window background (`packages/ui/src/theme.css:173-177`) and asks nothing of
  the window manager, so a WebView renders it exactly as Chromium does.
- **The machine-shared appearance it already loads** from the daemon's
  `/local/appearance` into `ThemeRoot`
  (`apps/inference/shell/ui/src/main.tsx:19-38`).

WebView2 on Windows is Chromium-family, so the two windows match there; on
macOS and Linux the WebKit view differs slightly in text smoothing and
scrollbars, and that is the whole of the difference. One Tauri toolchain serves
this shell and the Q122 bootstrapper, so the release adds no second desktop
runtime beside the client's. §14's open item, "the server app's UI stack (Tauri
today)", closes as **Tauri, decided**.

**Every expert control lives here and nowhere else.** A first run picks nothing:
it surveys the machine, takes the tier it offers, and never asks about a model,
a quantisation or a context size. The dashboard is a separate surface a person
opens on purpose. That is the whole of the promise change, and the older §1
sentence it replaces is listed at the end of this plan.

Pages, drawn from `packages/ui`:

| Page          | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Explore**   | Two columns. The left lists Hugging Face's GGUF repositories — a search's matches, or with no query the whole set in a chosen order (trending, downloads, likes, recently updated) — each with its maker's mark or the publisher's picture, a line of its card and its facts; a pasted repository URL opens that repository. The right is the one repository picked: its files with size and quantisation and a download each, what its header states, and its model card. Every read answers a keystroke or a click; nothing polls a third party in the background. |
| **My models** | Searchable task-filtered rows with name, task, size, quantisation and capabilities; contextual settings, delete and load actions. The settings gear separates Load, Generation, Prompt, Info and Try, with modality-specific fields and an estimate where the runtime supports one. Paths belong in Info. The vision-description model selector remains below the library.                                                                                                                                                                                           |
| **Loaded**    | What is resident now, with its resolved load config, the context length the engine allocated, the engine's own tokens per second, a keep-alive countdown, a pin toggle and Stop (which refuses while busy). Any render holding the device is a row here too, with its progress and a cancel.                                                                                                                                                                                                                                                                         |
| **Runtime**   | Runtime families with acceleration and build selectors, Check for updates, install progress, explicit selection and removal. Global model defaults cover JIT, idle timeout, loaded-model limits, fit context and reserved memory, prompt cache and parallel/exclusive image execution. Hardware information remains below these controls.                                                                                                                                                                                                                            |
| **Local API** | The loopback endpoint, the one bearer token with a copy button and a line saying it works on this machine only, JIT loading, keep-alive, maximum loaded models, and one line naming the platform's own OpenAI endpoint.                                                                                                                                                                                                                                                                                                                                              |
| **Surfaces**  | Who consumes this engine: each paired platform and each granted peer, the models each holds, and Revoke. External runtimes are not listed here — they are `hearthp`'s, and they appear on the client's Providers page (D1).                                                                                                                                                                                                                                                                                                                                          |
| **Account**   | Kept, with `hearthd`'s own linking client behind it — "Each program links its own identity", below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

The desktop client's settings page **keeps the name `Providers`**. Category 02
owns it and it is read-write for cloud and subscription upstreams only; every
`hearthd` row on it is **read-only** — it names this computer, or the machine
the engine runs on, plus any detected external runtime and any cloud upstream,
each with its model count, and nothing on it changes a model, an engine or a
load setting. The chat header chip keeps its "runs locally / runs in the cloud"
tip. The expert surface is the dashboard; the client stays a place where models
are disclosed, not configured.

**Each program links its own identity, and one machine needs no account at
all.** `hearthd` keeps `link.rs` and its own `device-token.json`
(`apps/inference/hearthd/src/link.rs:18`), because a device token is bound to
the key that signed for it and a GPU box has no `hearthp` to link on its behalf.
Both programs store the same record `{ token, api }` and present the token only
to that origin; `kind` is `'platform' | 'inference'` and the program that links
chooses it, never the user. On one machine `hearthp` and `hearthd` find each
other over loopback with **no account and no sign-in** — that path must never
grow one. An account buys exactly one thing: a **remote** engine, found through
the directory instead of a hand-copied ticket. Both may be present at once, and
they are two rows — `hearthd` and `hearthd-<endpointId8>` — in one
merged catalogue, so a user can hold local and remote compute together and a
role default may name either. The dashboard's Account card points at the origin
category 03 decides, never at the deleted `app.hearthscale.com`.

### D13. What the TypeScript client becomes

`packages/platform/src/inference.ts` is rewritten, not extended:

- A **catalogue subscription** over `GET /control/events` replaces the
  cache-forever `ensure()`. A restarted `hearthd`, a new download or a model
  that has just loaded appears without restarting `hearthp`.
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
- **One client-facing download route, and it is the platform's** (decided
  2026-09-06). `POST /inference/models/pull` joins the §6.3 relay table, which
  today holds three GET relays and nothing else
  (`packages/platform/src/server.ts:301-310`). Its body is `{ model }`, naming a
  row of the merged catalogue; it relays to `hearthd`'s
  `POST /local/models/pull` on the loopback local plane with the install's
  bearer token, and answers the row as `GET /control/models` carries it —
  `{ id, state, progress }` — so a caller knows at once that the job started,
  that the disk check passed, or which code refused it. The route is
  `hearthp`'s, so D7's plane split holds: a granted iroh peer of `hearthd` never
  reaches it, and a paired surface — the one kind this product has, and it holds
  full authority (§1) — starts a download as the user's own act. **Progress has
  one channel**: the `model/residency` frame above, already carrying
  `receivedBytes` and `totalBytes`. A pull started from the client and a pull
  started from the dashboard are therefore one job, reported one way, and no
  surface invents a second progress shape. A row whose `location` is not
  `device` is refused with `model_unavailable` naming the machine that holds
  that engine, because the local plane is loopback only and the platform reaches
  a remote `hearthd` on the contract plane alone (D7). The refusal is keyed on
  the provider id and not on a location value: a row served by any provider other
  than this machine's `hearthd` is refused with `model_unavailable` naming the
  machine that holds that engine. Its callers are the
  enable card's **Download** button (categories 07 and 08) and onboarding's
  model step (category 12); category 02's registry passes it through for the
  device engine and writes no download path of its own. The dashboard does not
  use it — it sits on the same machine and calls the local plane directly.
- **Structured errors**: the provider maps a non-2xx into a code, and the
  overflow path keys on `context_overflow`. The prose match is deleted.
- **Tool calls execute when they exist**, whatever the finish reason.
- `sessionKey` is sent if D9's bench check chose the pinned slot;
  `HEARTHSCALE_CTX` is deleted from the production path.
- `GET /inference/usage` relaying to a route that does not exist is deleted.
- The desktop renderer's direct fetch of `127.0.0.1:7283` is deleted; the model
  list arrives on `GET /hello` and the relayed `GET /inference/models`, exactly
  as §10 and §12 say it must.
- **An app declares what it needs, never a model it brings** (decided
  2026-09-06). `AppModel` (`packages/contract/src/app.ts:106`), `AppProvider`
  (`:121`) and `AppManifest.models`/`providers` (`:168-169`) are deleted, and
  `ctx.models` is deleted with §10's sentence in the same commit: it is declared
  at `packages/app-sdk/src/index.ts:190-194` with no handler in
  `packages/platform/host/app-host.cjs`. **Amended 2026-09-15:** plan 02's
  **Direct model operations for apps** requires platform-mediated calls outside
  a session, with their own operation records; the deleted interface is not
  that capability's contract. For an agent, an app states a **requirement** — the
  `agent` block at `packages/contract/src/app.ts:143` gains the `model` block
  category 02 makes required: the kind, the capabilities the app needs (tools,
  vision) and an optional list of models it is known to run well on. This plan
  supplies the data that requirement is matched against — `capabilities`,
  `params`, `maxContextLength` and the row's location on every catalogue row —
  and `resolve()` is the function category 02's matching sits on. The built
  app-inference path uses session turns; direct operations remain unbuilt.
- **A requirement nothing meets answers with the gap and the rows that would
  fill it** (decided 2026-09-06). `resolve()` answers `no_match` carrying the
  missing capability in words and the catalogue rows that meet it — the smallest
  curated row per missing capability first, then any other row in the merged
  catalogue. The candidates are **rows, never a download path**: whatever the
  catalogue holds is what can be offered, so a row this machine does not run
  locally can appear among them without a redesign. Categories 07 and 08 draw
  those rows on the enable card, which names the missing capability and offers
  the download the user accepts or declines; enabling without it is allowed, and
  the first turn that needs the capability is refused by category 02's step 4
  with the requirement in words. An install never pulls gigabytes by itself, and
  a stated gap beats a silent one.

### D14. Deleted and replaced

| Deleted                                                                                                                                                                                                        | Replaced by                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `probe.rs` in full (nvidia-smi, the 8 GiB Vulkan assumption), and with it `state.rs`'s `probe` field, `engine.rs`'s `Probe` argument, `sd.rs`'s `Backend` import and `/local/host`'s `backend` and `vramBytes` | the hardware survey, `--fit`, and `/local/host`'s engines and devices                                                                                            |
| `state.rs`: `Slot`, `evict_to_fit`, `VRAM_RESERVE`, `ensure_resident`'s spawn path                                                                                                                             | the router client, the TTL sweeper, the GPU gate                                                                                                                 |
| `engine.rs`: `LLAMA_TAG`, the `Backend` enum, per-model spawn, the health poll, `free_port`                                                                                                                    | `engines.json`, one router child                                                                                                                                 |
| `manifest.rs`: `include_str!`, `vram_bytes` for text models, `plugin_extensions`, `enabled_plugins`, `PluginManifestFile`, `PluginModelEntry`                                                                  | `catalog.json` + `model.json`                                                                                                                                    |
| `server.rs`: `/control/bundle`, `/control/downloads`, `/local/plugins`, `/local/plugins/{id}/{file}`; `/control/{load,evict,pull,provider/key}` from the shared router                                         | the catalogue document, the event stream, the local plane                                                                                                        |
| `apps/inference/shell/ui/src/plugins.tsx` (the `new Function` runtime, the `controlUrl` hand-out)                                                                                                              | nothing — §17 reversed in-process `require` plugins; §12 says the `controlUrl` hand-out goes                                                                     |
| `contract/src/control.ts`: `TierBundle`, `ModelInfo` with its `role: string`, `location?: 'cloud'` and `toolCallFormat`, `ModelStatus`, `ModelLoadState` and `DownloadProgress`, with the `contract.rs` mirror | `ModelCatalog` and `CatalogModel`                                                                                                                                |
| `app-sdk/src/index.ts`: `ModelInfo` (`:57-61`) with `ctx.models` (`:190-194`)                                                                                                                                  | agent requirements and session turns; direct operations are required but unbuilt under plan 02, **Direct model operations for apps** (2026-09-15)                |
| `contract/src/app.ts`: `AppModel` with its `toolCallFormat` (`:115`), `AppProvider`, `AppManifest.models/providers`, their `app.schema.json` entries and the two enable-card lines                             | the `agent.model` requirement block category 02 owns; an app declares what it needs and brings no model                                                          |
| `inference.ts`: `HEARTHSCALE_CTX`, the constant `providerId`, the forever cache                                                                                                                                | the resolver and the subscription                                                                                                                                |
| `apps.ts`'s `.catch(() => 16_384)` and `Shell.tsx`'s `?? 16384`                                                                                                                                                | the row's `plannedContextLength` before a load and `instance.contextLength` after it, and `model_unavailable` when it carries neither                            |
| `ChatView.tsx`'s `JSON.stringify(messages).length / 4` ring                                                                                                                                                    | `usage.prompt_tokens` on the `assistant` entry plus the since-estimate (§15 rule 10)                                                                             |
| `app-sdk`'s unhandled `ctx.models`                                                                                                                                                                             | nothing; §10's sentence goes in the same commit                                                                                                                  |
| `sd.rs`: the CUDA-only skip, the shared `%TEMP%` file name                                                                                                                                                     | the Vulkan/CPU/macOS builds and a per-request temp name                                                                                                          |
| `iroh_srv.rs`: `ConsentTx`, `ConsentRequest` and the 120-second consent hold                                                                                                                                   | `knocks.json`, `GET /local/knocks`, `POST /local/knocks/:endpointId` and the `peer/knock` frame — one pending question, answered by whichever surface is present |
| The `CorsLayer::permissive()` management hole                                                                                                                                                                  | a bearer token and an origin allowlist                                                                                                                           |

### D15. Process boundaries, restated in one place

| Concern                                                                                                                                                | Process                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| Model weights, engine binaries, downloads, residency, the GPU gate                                                                                     | `hearthd`                        |
| Role resolution, per-turn provider disclosure, context budgets, compaction, the image-description path, session files, cloud upstream records and keys | `hearthp`                        |
| The composer, the model chip, the Providers page, the title bar's Server button                                                                        | the desktop client               |
| Model management, discovery, engine selection, load defaults, connected surfaces, the knock popup                                                      | the Server app, in every install |

### D16. What this plan assumes, and what it provides

**Assumes from other categories:** 02 owns the `Providers` page, the external
runtime probe and its merged rows, who may add a cloud upstream, what the
client's model chip offers, the `agent.model` requirement block and the matching
that turns it into a chosen row; 03 owns the account, the directory, the origin
the dashboard's Account card points at and the words a peer shows while it stays
unapproved; 08 owns the
settings-page copy; 09 owns the design vocabulary the dashboard mark is reviewed
against, while this plan lands it in `packages/ui` with its
`.design-sync/config.json` and
`packages/ui/CLASSES.md` rows; 10 owns the installer that carries the engine
binaries inside the app bundle, the third-party licence notices for those
binaries and the curated weights, the signing that makes them run without a
SmartScreen wall, and the update channel; 12 owns the onboarding step that
offers the surveyed tier this plan computes.

**Provides to other categories:** a catalogue with per-model capabilities,
`params`, `maxContextLength` and the allocated `instance.contextLength`, which
is everything a requirement is matched against (02's resolver, 04's `delegate`
gate); the `no_match` answer and the candidate rows behind it (07 and 08's
enable card); a real provider id per turn (02's disclosure, 04's transcript); the
`model/residency` `PlatformEvent` frame and the SSE that feeds it (08's loading
states, and the progress of every download whoever started it); the
client-facing `POST /inference/models/pull` (07 and 08's **Download** button,
12's model step); the pending-knock record, its route and its `peer/knock` frame
(03's pairing words, 10's statement of which surface each download carries); structured error codes (04's compaction and retry path);
`capabilities.tools` as the honest input to any per-model tool gating (04); the
vision description path (04's transcript rendering); the surveyed tier and the
pull job behind it (12's onboarding).

---

## Build order

Each slice keeps the product working: it compiles, it ships, and the product
does everything it did before. Verification is by hand, on Simon's machine,
through the real product — the desktop chat window, the dashboard window, and
`hearthscale doctor`.

**Every slice below is decided and every one is `[agent]`.** A slice tagged
`[needs Simon]` does not start, because an agent that starts one builds the
wrong scope rather than a smaller one, and a slice tagged `[blocked]` waits on
something outside the project — this plan carries neither. Slice 14 is written
and verified as far as Windows reaches, and the by-hand checks Simon owns on a
Mac and on a Linux desktop are named in its Verified paragraph rather than
holding the slice.

**There is no slice 8, no slice 10 and no slice 15.** External-runtime discovery
is category 02's (D1), dictation does not ship (D11), and speech output is in
Deferred with it; the remaining numbers are left where they were so that the
other plans' references to them still land. The order ends at 14.

**1. Engine artefacts and the hardware survey — [agent]**
Goal: engines become versioned, surveyed, selectable artefacts.
Changes: new `engines.rs`; `engine.rs` loses `LLAMA_TAG` and the `Backend`
enum's asset tables; `engines.json` recording every engine, the root it lives in
and `selected`; the survey and its status enum; `GET /local/survey`,
`GET /local/engines`, `POST /local/engines/{install,select}`; llama.cpp moves to
a current pinned build, staged into the packaged bundle at
`resources/inference/engines/` (Q99), with an optional CUDA or ROCm pack
downloading into the data root; `paths.rs` resolves the `bundle` root from the
running executable's own directory — `<exe dir>/resources/inference/engines` —
which is where a `cargo build` leaves it and where category 10 places it inside
the app bundle unchanged, so one rule finds the engines in a source checkout and
in an installed tree, this slice verifies now and 10-4 changes no path.
`probe.rs` stays until slice 2: `daemon.rs`,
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
`llama-fit-params` behind `POST /local/models/estimate`;
`/local/models/unload` takes `{ id, force? }` and refuses with `no_capacity`
while `active > 0` without it, and the row's `active` count is incremented and
decremented by the generation path, including on client disconnect.
Verify: two models resident at once on the 12 GB card; a third load evicts the
least-recently-used one; a request naming an unloaded model is refused by the
router instead of loading it, which is how autoload being off is seen; a chat
turn while a model loads does not overcommit; an idle model unloads after ten
minutes and the next turn reloads it; the second turn of a long session reaches
its first token measurably sooner than the first, and the number is recorded;
press Stop on a model while a turn is streaming through it: the unload is
refused, the stream finishes its sentence, and the model unloads when the turn
ends.

**3. The catalogue, the two planes and the TypeScript client — [agent]**
Goal: one catalogue document, push instead of polling, a management plane a web
page cannot reach, and a client that reads all of it. **One slice, because the
routes and their only callers cannot move apart** — `inference.ts:173`,
`server.ts:302` and `Shell.tsx:322-327` are the whole readership of
`/control/bundle`, and a token added before they move breaks every turn. Two
commits.
Changes, commit A — `hearthd` grows the new surface: `GET /control/models`
returns the D6 document; `GET /control/events` carries `model/residency`,
`engine/state` and `catalog/changed`;
structured error bodies; `/control/health` reports real engine state; the
mutating routes appear under `/local/*`; the pending knock becomes a record in
`knocks.json` with `GET /local/knocks`, `POST /local/knocks/:endpointId`, the
loopback-only `GET /local/events` carrying `peer/knock`, and `hearthd knocks`
beside the existing `grant` command, while `iroh_srv.rs` loses `ConsentTx`,
`ConsentRequest` and the 120-second hold and `shell/src/main.rs`'s dialog is
raised by the frame and answered by the route in the same commit; `contract.rs`
and `packages/contract/src/control.ts` change together.
Changes, commit B — every caller moves and the old surface dies in the same
commit: `packages/platform/src/inference.ts` rewritten (subscription,
`resolve()`, the window read from the row — `plannedContextLength` before a load
and `instance.contextLength` after it — the used count from `usage`, structured
codes, `HEARTHSCALE_CTX` deleted);
`packages/contract/src/platform.ts` gains the `model/residency` frame and
`usage` on the `assistant` entry, with the Rust mirror;
`packages/contract/src/control.ts` loses `TierBundle`, `ModelInfo` with its
`role`, `location?: 'cloud'` and `toolCallFormat`, `ModelStatus`,
`ModelLoadState` and `DownloadProgress`, with the `contract.rs` mirror, because
this is the commit that moves every one of their readers — the SDK's own
`ModelInfo` goes with `ctx.models` in slice 12, which is the commit that deletes
its only referent; `server.ts` writes the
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
and no ring is drawn at all. An ungranted peer dialling while the dialog is
dismissed is refused at once, and its knock is still listed by `hearthd knocks`
after the daemon restarts; approving that knock writes the grant and the peer's
next dial connects; refusing it grants nothing and the peer keeps saying it is
not approved.

**4. Image renders as a queued job — [agent]**
Goal: images run on the engine this machine has, and never at chat latency.
Changes: `sd.rs` widened to the Vulkan, CPU and macOS-arm64 assets, the
CUDA-only skip deleted, a per-request temp file name; the render queue with job
ids; the gate's `closing` and `held` states driven by a render, which unloads
every resident model as it enters; `render/progress` added to `/control/events`; `renderGateSeconds` joins
`/local/settings` with the render gate that reads it;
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

**5. Downloads, disk and delete — [agent]**
Goal: no unconsented 7 GB, and a library the user controls.
Changes: `catalog.json` is read from the app bundle and never fetched;
`daemon.rs`'s unconditional first-run download is deleted, and **a first run
downloads nothing at all until slice 13's tiers exist** — a fresh install has
its engines, an empty library and a page that says so; resumable
`.partial` downloads with pause, cancel and delete; the free-disk check on every
pull; a failed download resets the row to `absent` and says why; a pull is one
job over the whole `files[]` set and the row reaches `present` only when every
file has landed and verified; a Hugging Face file whose repository listing
publishes no LFS `oid` is refused before a byte is written, with
`checksum_unavailable` and the file name on screen; `POST /local/models/pull|cancel`,
`DELETE /local/models/:id`; and the platform's `POST /inference/models/pull`
relaying the catalogue form of the pull with the install's bearer token, its
answer the catalogue row and its progress the `model/residency` frame slice 3
built.
Verify: pulling a 4 GB model on a nearly full disk refuses with the byte
numbers; pausing, quitting, restarting and resuming finishes the same file;
pulling a vision model brings weights and `mmproj`, and the row stays
`downloading` until both have verified; pulling a sharded model brings every
numbered shard and verifies each; deleting a model frees the disk and the row
goes back to `absent`; a corrupted `.part` is caught by hash and re-fetched,
never loaded; a repository file that publishes no hash refuses the pull by name
rather than downloading it unverified; a pull started through `POST /inference/models/pull` shows the
same row, the same progress and the same finish on the dashboard as one started
there, and the same route asked for a cloud or a remote row answers
`model_unavailable` naming the machine that holds that engine.

_Found while building phase 11, 2026-09-08:_ pause is `POST
/local/models/cancel` and resume is another `POST /local/models/pull`: a
cancelled pull keeps its `.part`, and `DELETE /local/models/:id` is what
discards those bytes with the model's own. The id is two path segments, so the
delete route is `/local/models/{publisher}/{model}`; a catch-all conflicts with
slice 6's `/local/models/{publisher}/{model}/defaults`. Both the pull's answer
and the relayed `model/residency` frame carry the engine's own row id
(`hearthscale/qwen3-0.6b`), not the merged `<providerId>/<modelId>`, so a
surface matches them against a card id with its provider segment removed. A
discovered row states `capabilities.tools: false` and no `defaults.load`,
because the listing publishes neither, so such a row has no window until slice
6's ladder resolves one. A finished pull tells the router nothing: the engine
takes a new section on the next load, where slice 6's guard already weighs the
re-read against what is streaming.

**6. Load settings and per-model defaults — [agent]**
Goal: LM Studio's settings, in the order LM Studio learned to give them.
Changes: `LoadConfig` (the public five, then the advanced set); resolution
engine default → `defaults.load` → the user's per-model default → the request;
the resolved config echoed; the V-cache validation error;
`PUT /local/models/:id/defaults`; and the Defaults gear calls
`POST /local/models/estimate` as the five fields change and prints one line —
`fits`, the device bytes and the total, labelled an estimate and never a
promise — so a context length that cannot fit is seen before the load rather
than after it.
Verify: setting `contextLength` to 32768 on the 4B model and reloading shows
32768 in the echo, in `instance.contextLength` on the Loaded page, and in the
composer's ring; asking for a V-cache quantisation without flash attention
returns a message that names the reason; loading the same model at
`gpuOffload: 0.5` and at `max` and sending the same prompt shows the engine's
own tokens per second fall on the Loaded page — the setting is observable
because that number is reported, not because it is felt; raise `contextLength`
past what the card holds and watch the estimate line turn to a stated shortfall
before the load is pressed.

_Found while building phase 11, 2026-09-08:_ four things this slice needed and
D7 and D8 do not name. **One,** a refused setting has no code in D7's list, so
the V-cache rule and an out-of-range `gpuOffload` answer `invalid_config` with
400, beside the `invalid_request` the routes already used. **Two,** the gear
cannot start from what is set without reading it, so `GET` joins `PUT` on
`/local/models/:id/defaults`; a `PUT` replaces the whole per-model set and an
empty body clears it. **Three,** the id is two path segments, so the route is
spelled `/local/models/{publisher}/{model}/defaults`. **Four,** `instance`
gains D6's `gpuOffload` and `flashAttention` becomes optional beside it: a
setting no layer of the resolution order states is absent from the row, because
the value is the engine's own and `hearthd` does not know it — the constant
`false` it used to print was an invented default. The router preset carries the
resolved set as one llama.cpp long option per line, `gpuOffload` as
`gpu-layers = all | 0 | round(ratio × block_count)` with the block count read
from the GGUF, and the preset is re-read only when its text changed.

The re-read is the only way the engine takes new load settings, and
`GET /models?reload=1` unloads the models whose section changed and leaves the
rest running (probed on b10825). So a resident model keeps in the preset the
settings it was loaded with, which makes the model a load is asking for the only
one that re-read drops, and a load whose settings differ from the running ones
is refused with `no_capacity` while that model is answering — a request
streaming through it would die with it. The settings a `PUT` writes therefore
reach the engine at that model's next load, not at the `PUT`, and
`plannedContextLength` states them from the moment they are written while
`instance` keeps stating what the engine allocated.

**7. The dashboard, in the Tauri shell — [agent]**
Goal: the surface Simon described, built from `packages/ui`, in a window that
reads as the client's twin.
Changes: `apps/inference/shell` keeps its Tauri main process, its tray and the
knock dialog of D7, and gains the window D12 describes — `decorations: false`, a
drag region, the lockup, caption buttons from `packages/ui`'s window glyphs
wired to minimize, maximize/restore and close, and the client's glass;
`apps/inference/shell/ui` rebuilt as Explore, My models, Loaded,
Runtime, Local API, Surfaces, Account; `GET /local/discover*`,
`GET /local/surfaces`, `GET|PATCH /local/settings`, `POST /local/hf-token` for
gated repositories, written into the keychain and never read back; the library
built by scanning `models/<publisher>/<name>/` so a hand-dropped GGUF with a
`model.json` appears with no UI at all; the Loaded page's tokens-per-second and
allocated-context readouts; the shell accepts `--show`, which shows and focuses
the window, and `--no-tray`, which draws no tray, with Tauri's single-instance
plugin forwarding either argument to the copy already running. One mark, in the
same commit: the role `server`, drawn from Remix `cpu-line` — the same glyph
`LaptopGlyph` already uses at `packages/ui/src/shell-icons.tsx:133`, taken at the
title bar's optical size beside Help. Category 09's slice 2 lands that role with
its `.design-sync/config.json` entry, its `packages/ui/CLASSES.md` row and the
regenerated `remix-paths.ts`, in phase 1; this slice draws it and adds no role,
and category 08 draws the title-bar button that opens this window.
Verify: search "qwen3" in Explore, download a quantisation, see it in My
models, load it, see it in Loaded with its keep-alive counting down and the
engine's tokens per second moving while a turn runs, use it in the desktop chat,
and see the desktop appear in Surfaces holding it; drop a GGUF and a `model.json`
into the library folder by hand and see the row appear; paste a Hugging Face
token and pull a gated repository, and confirm no surface can read the token
back. On the shell itself: the dashboard window opens from the desktop's
top-row icon and from its own tray, quitting the tray leaves no `hearthd` and no
`llama-server.exe`, a knock from an ungranted peer still raises the native
popup, and the three caption buttons minimize, maximize, restore and close the
window. Start the shell a second time with `--show` while it is already
running: the single-instance plugin forwards the argument, the running window is
shown and focused, and no second process exists. Start it with `--no-tray` and
confirm it draws no tray. The dashboard's Stop button never sends `force`: press
it on a model a turn is streaming through and read the refusal rather than a
killed stream.
Put the two windows side by side on the same appearance: the title bars, the
glass and the controls must read as one product.

_Found while building phase 11, 2026-09-08:_ **the dashboard renders inside
`.hs-shell`, and that one class is the whole of slice 6's finding.** Every
token `hs-glassbtn`, `hs-menu` and the settings rows read is defined on
`.hs-shell` and on nothing else, and `MenuSurface` measures its anchor against
`closest('.hs-shell')`, so a `SettingsSelect` under a bare `.hs-app` painted
unstyled and anchored nowhere. `packages/ui` has no defect: the shell's root
carries `hs-shell` inside `ThemeRoot` exactly as the client's `Shell.tsx` does,
and the four glass layers, the 42px bar, the nav column and the inner window
pane are the client's own recipe. A select at the very foot of a scrolled page
still opens under the fold, which the client's settings pages do too.
**Five things this window needed that no table names.** _One,_ the Loaded
page's pin has to write somewhere:
`POST /local/models/{publisher}/{model}/pin` takes `{ pinned }` and writes the
flag into the model's own `model.json`. _Two,_ `GET /local/host` states
`modelsDir`, because My models shows each row's disk path and deriving it in a
surface would be inventing what `library::dir` already decides. _Three,_
`instance` gains `idleSeconds`, null while a request is streaming through the
model: the keep-alive counts from the moment the last request ended, the row
carried no such number, and a countdown drawn from `loadedAt` would be a
measurement we do not have. _Four,_ `/local/settings` gains `jit` and nothing
else, though D7's table also names a port, autostart and the engine selection:
the engine selection is the Runtime page's own control, and a port or an
autostart setting no page in D12 reaches would be the stub rule 2 forbids —
each lands with the surface that needs it. _Five,_ Tauri's window commands are
ACL-gated, so the shell gains its first capability file,
`apps/inference/shell/capabilities/dashboard.json`
(`core:window:allow-start-dragging|minimize|toggle-maximize|is-maximized|hide`);
`inference_token` never needed one because an application's own commands are
not gated.
**The tray menu was inert, and nothing said so.** `refresh_tray` replaced the
menu every three seconds, and replacing a menu a user has open closes it and
leaves the item under the pointer dead — so the tray's Open and Quit did
nothing whenever the pointer arrived more than three seconds after the last
rebuild, which is nearly always. The rebuild now runs only where the text
changed and stands back for fifteen seconds after any tray icon event, because
Windows raises an event for a menu that opens and none for one that closes.
`show_window` unminimizes before it shows, which is 08-9's finding.
**The library re-reads itself on the sweeper's tick**, so a model dropped into
`models/<publisher>/<name>/` by hand appears with no restart, and the scan
tolerates a leading byte order mark, which is what a Windows editor writes in
front of a hand-written `model.json`. A record whose files are deleted by hand
stays as an `absent` row until the next start: the same re-read carries a
cancelled pull's row, which must survive so its download can be resumed.
**The Hugging Face token rides every request to Hugging Face**, not only a
gated one — a public search and a public listing answer the same either way,
including with a token that is not valid. **`packages/ui` has one switch**,
`Toggle`: drawn on its own for a row whose shape is not a settings row, and by
`ToggleRow` for one that is. The dashboard's own line to the
daemon refetches when an event stream opens as well as on every frame, which is
what stops a window that painted before the daemon's listener from sitting on
"Waiting for the local daemon…", and it re-reads `/local/appearance` every five
seconds, so a scheme or colourway chosen in the client reaches this window too.

**9. Vision for a text-only primary — [agent]**
Goal: Simon's Bionic idea, honestly rendered.
Changes: a `vision` role model with its `mmproj` in the catalogue;
`capabilities.vision`; multimodal content parts accepted on
`/v1/chat/completions`; the describe-and-replace path in `hearthp` with the
cache, the 512-token cap, the ten-image cap, serial description and the
untrusted labelling; the three failure texts; the transcript's collapsed
"described by" disclosure, its reprocess action, and the sentence for a request
that needs the pixels; `visionModel` joins `/local/settings` and the dashboard's
My models page carries the one control that sets it — a select over the rows
whose role is `vision`, and None — because a setting nothing can reach is a
setting nobody has.
Verify: drop a screenshot of a compiler error into a chat on the text-only 4B
model; the reply quotes the error text; the disclosure shows the description and
names the model; reprocess produces a second description; the same image asked
the same question a second time does not call the vision model again; with the
vision model deleted the entry reads "could not be described:
vision_model_absent" and the turn still completes; eleven images describe ten
and name the cap.

**Notes from the build (2026-09-07).**

- **The description is a log entry of its own, `description`**, out of tree and
  latest wins per `handle` — the shape the `part` entry already uses. It carries
  the image's handle, the `model` that read it, the `text`, and where there is
  none a `reason` of `vision_model_absent`, `engine_failed`, `timed_out` or
  `over_cap`. A field on the user entry could not hold it: the log is
  append-only and the reprocess action has to replace a description, which a
  newer entry does and a field cannot. The transcript and the model's view read
  the same record, and `over_cap` is the fourth reason because D10's cap sentence
  — "not described: more than ten images" — is not one of its three failures and
  needed a name of its own.
- **An attached picture is a new `EntryPart` kind, `image`**, carrying its
  absolute path and its media type. It mints no `fs.read` grant, unlike a file
  attachment: a picture reaches the model as pixels or as words and never through
  the read tool, which §7.10 forbids OCR inside, so a grant for it would be one
  nothing uses. The formats that become one are `png`, `jpg`, `jpeg`, `gif` and
  `bmp` — the set the engine's own decoder reads — so a picture that becomes an
  image part can always actually be looked at; every other attachment stays a
  file. Plan 02's refusal for a `vision: false` app reads the same set.
- **`visionModel` set to `null` and no `role: "vision"` row are the same case**,
  and both answer `vision_model_absent`. With no row named there is nothing to
  call, and choosing one on the user's behalf would be the invented default rule 3
  forbids.
- **The cache is D10's key in a file named by that key's own digest.** The key is
  `sha256(bytes) + sha256(contextText) + visionModelId`; the file holding one
  description is `<data>/vision-cache/<sha256 of the key>.txt`, because the key
  itself is longer than a name a file system takes.
- **The control that sets `visionModel` sits in the dashboard's "Models on this
  device" section**, which is the My models page until slice 7 rebuilds the
  dashboard into pages; that slice moves it and adds nothing.
- **`mmproj` needed no engine change.** `write_preset` already emits `mmproj =`
  beside `model =` (slice 2), and `llama-server` b10825 loads the projector from
  the preset section: the row loads and answers image parts with the key as
  written. `POST /v1/chat/completions` needed none either — `hearthd` proxies the
  body through as bytes, so OpenAI content parts already reached the engine.
- **Two contract shapes changed to carry the parts.** `ChatMessage.content` is
  `string | ContentPart[]`, and `ChatCompletionChunk.delta` becomes
  `{ content?, toolCalls? }` rather than `Partial<ChatMessage>`: a reply is never
  multimodal, and leaving the delta a partial message would make every reader
  narrow a type that cannot occur. `ChatCompletionRequest` gains `maxTokens`,
  which is how the 512-token cap is stated to the engine.
- **The curated row is `ggml-org/qwen2.5-vl-3b`**: `Qwen2.5-VL-3B-Instruct-Q4_K_M.gguf`
  (1,929,901,056 bytes) with `mmproj-Qwen2.5-VL-3B-Instruct-f16.gguf`
  (1,338,428,128 bytes) from `ggml-org/Qwen2.5-VL-3B-Instruct-GGUF`, both hashes
  the repository's own LFS `oid`. `catalogVersion` moves to `2026-09-07`.

**11. Supervision, logging and the drain — [agent]**
Goal: §3.3 and §3.4, built.
Changes: attach-or-spawn against the well-known port, a pid file swept at the
next start, a Windows Job Object so children die with the daemon, a rotating log
under the data root, and the version on `/control/health` for the update card.
The drain on shutdown is the Server app's, because that program supervises the
engine in every install: its Quit — from its own tray when it runs alone, or from
the client's tray through the client that started it — stops `llama-server` and
`sd-cli`, then `hearthd`, then itself, in that order. The tray it draws when it
runs alone is labelled "Quit Hearthscale (inference)".
`link.rs` and `device-token.json` stay where they are — each program links its
own identity (D12) — and the Account card's origin follows category 03.
Verify: two `hearthd` starts leave one daemon; killing the daemon with Task
Manager and starting it again leaves no stray `llama-server.exe` and no stray
`sd-cli`; `hearthscale doctor` prints the engine version and the log path; the
log rotates at its cap.

_Found while building phase 10, 2026-09-08:_ the runner's death is not
observed. `llama-server` exited at about 10:00 while `hearthd` kept both
models recorded as loaded on its port; the sweeper then failed to unload the
idle one every 15 s for over two hours, `/v1/models` still listed every card,
and every turn failed with "error sending request for url" until the Server app
was restarted by hand. This slice's supervision must watch the runner child as
well as the daemon: a runner that exits, or refuses a connection, drops every
model recorded on it and is spawned again on the next load, and the log says
so once rather than at every sweep.

**12. Cloud upstreams re-homed, and the app-facing model surface settled —
[agent]**
Goal: an app that declares what it needs instead of what it brings.
Changes: `AppModel`, `AppProvider`, `AppManifest.models/providers`, their
`app.schema.json` entries and the two enable-card lines are deleted; the SDK's
`ModelInfo` (`packages/app-sdk/src/index.ts:57-61`) goes with them; and
`ctx.models` is deleted from `packages/app-sdk/src/index.ts` with §10's sentence
in the same commit. The requirement block that replaces them is category 02's,
and it may land before or after this slice: the two changes touch different
fields of the same manifest and neither waits on the other.
Cloud upstreams are not `hearthd`'s. `ProviderDecl`, `cloud_chat` and
`POST /control/provider/key` are deleted by category 02's registry slice, and the
upstream record and its key live in `hearthp`'s `<data>/providers.json` and the
OS keychain. `hearthd` holds no cloud row, proxies no cloud turn and serves no
`/local/providers*` route.
Verify: an app that declares a model fails validation with a message naming the
deleted field and pointing at the requirement block; an app that declares a
requirement runs a turn on the model the resolver picked, the transcript names
that model, and a turn on a cloud upstream shows the upstream's own provider id
on the turn and the cloud mark in the chip.

_Found while building phase 11, 2026-09-08:_ `hearthd` already carried no
`ProviderDecl`, no `cloud_chat`, no `POST /control/provider/key` and no
`/local/providers*` route, and `contract.rs` no mirror of either deleted shape,
so this slice changed no Rust and needed no engine build. No bundled app, no
example and Ash declared `models` or `providers` either, so the deletion reached
only `packages/contract`, `packages/app-sdk` and the enable card. Two strays went
with them: `disclosures.models` in `app.schema.json`, an entry `AppDisclosures`
has no field for, and the enable card's byte formatter, which only the deleted
model line used. The archive's §10 sentence stays as it stands — nothing is
written back into `docs/archive/` — and its supersession is what D13, D14 and
category 02 record. The cloud half of the verification waits on 02-6: no upstream
record can be added until the registry serves one.

**13. Tier bundles — [agent]**
Goal: what a first run actually downloads.
Changes: `catalog.json` gains three tiers keyed on what the survey measures —
**small** under 8 GB of usable device memory, **mid** 8 to 16 GB, **large**
above it — each naming curated rows this plan already carries: the utility model
on every tier; the 4B chat model on small and mid; the 4B chat model plus the
vision model on mid; the image model added on large, and never on a platform
whose engine table has no image row. No video model is in any tier. The survey
picks the tier, `GET /control/models` reports it, and the pull is slice 5's job
over the whole file set. The reference machines are Simon's Windows desktop and
an Ubuntu 24.04 guest under the Hyper-V that Windows 11 Pro already provides;
the Mac is Simon's own and he runs its rows after the build (slice 14).
Verify: a scratch profile first run on the desktop reports the surveyed tier and
its byte total, pulls it with progress, and reaches a first reply without a
manual step; a machine with 6 GB of device memory is offered the small tier and
no image model; the Linux guest, whose usable memory is what the hypervisor was
given, reports the tier that memory earns.

_Found while building phase 11, 2026-09-08:_ six things this slice settled.
**One,** `catalog.json`'s `tier` field is replaced by `tiers`, a map from tier
name to the curated ids that tier offers; the release file states the three
lists and states no tier of its own, because the tier is a fact about the
machine, surveyed at every start, and a constant in the release would be a
second answer to the same question. **Two,** the memory the tier is keyed on is
the largest single device the selected text engine's `--list-devices` reports —
this desktop's Vulkan row says 10267 MiB — and the thresholds are read as
binary units: under 8 GiB small, 8 to 16 GiB mid, above 16 GiB large. A machine
whose engine lists no device measures nothing and takes the small tier, which
is what a CPU-only box earns rather than an invented number. **Three,**
`GET /control/models` gains `tierBytes` beside `tier`: D6's document carries the
tier's name and this slice asks the route to report its byte total, which is the
sum of the tier's rows on this machine. **Four,** the pull is one of slice 5's
per-model jobs for each row of the tier, run one row after another, and not a
tier form on `POST /local/models/pull`: a tier is a set of separate models, each
its own file set, and the route's `{ catalogue: id }` form already pulls one.
`pull` splits into the spawn a caller gets and the `pull_row` the tier awaits.
**Five,** the first run this slice fills is an empty library: with no `model.json`
anywhere under `models/`, the daemon downloads its tier before anything asks for
a model, so a fresh install needs no manual step and an install that already
holds models is never re-fetched. A user who deletes every model has an empty
library and is offered the tier again at the next start. **Six,** the tier drops
a row whose engine kind this install has no engine for, reading the same
installed-engine list the `engine_absent` row state reads, so the image model is
absent from the tier on a platform whose engine table has no image row rather
than being offered and refused.

**14. macOS and Linux — [agent]**
Goal: the daemon stops being Windows-only. Both platforms are **built blind from
Windows** (decided 2026-09-06): the code is written as well as it can be without
the hardware in the room, the Linux half is verified in a guest on this machine,
and Simon runs both platforms on his own machines afterwards.
Changes: `paths.rs` per platform, naming both roots on each — the bundle root is
the packaged `resources/inference` tree, `Hearthscale.app/Contents/Resources` on
macOS and the AppImage's mount on Linux, with data in
`~/Library/Application Support/Hearthscale/inference` and
`~/.local/share/Hearthscale/inference` — the macOS arm64 and Linux asset tables;
the `.exe` assumptions removed; **Metal through llama.cpp and no MLX**;
unified-memory budgeting against total RAM rather than a GPU number; the Linux
token custody rule, an owner-only file under the data root, because a headless
box answers no Secret Service.
Verify, now, from this machine: in an Ubuntu 24.04 guest under Hyper-V —
`hearthd` starts, the Vulkan engine loads the 4B model and answers a chat turn,
an image render completes, the survey names the engine compatible, `hearthd`
mints its token into the owner-only file, `ls -l` shows `0600`, the dashboard's
Local API page shows that same token and a request without it gets 401; the
XDG data root is the one `paths.rs` names and no `.exe` name appears in a log.
Under WSL2 the same daemon, engine and token checks run without a desktop
session, which is enough for everything that is not the AppImage itself. For
macOS, a GitHub Actions macOS runner proves what a runner can prove:
`cargo build --release -p hearthd --target aarch64-apple-darwin` compiles, the
macOS asset tables resolve to assets that exist, and the packaged tree holds the
Metal engine where `paths.rs` looks for it.
Verify, later, by Simon on the real machines: on his Mac, a chat turn and an
image render, the dashboard showing Metal in Runtime with the survey naming it
compatible, the data root under `~/Library/Application Support`, and the token
in the keychain rather than in a file; on a Linux machine of his own, the same
chat turn and render on hardware a hypervisor did not shape. Nothing on a runner
substitutes for those, and category 10 owns the signing that must be in place
before that Mac sees a build.

_2026-09-09:_ There is no Hyper-V guest on this machine. Hyper-V is not
installed, and installing it needs an administrator and a reboot, so the Linux
half of this slice was verified under the WSL2 Ubuntu 24.04 distro with WSLg
instead, which is the fallback this slice's own text already names. The
dashboard ran there as a window, not headless: the Local API and Runtime pages
render under WSLg and the shell's Copy answered the same token the file holds.
Only the AppImage is left for a desktop guest, and category 10 slice 12 owns it.

_2026-09-09:_ WSL2 offers no Vulkan device, so the chat turn and the survey's
`compatible` verdict cannot be shown here. The only Vulkan driver the distro
has is Mesa's lavapipe, whose device reports itself as a CPU and which ggml
therefore skips, so `llama-server --list-devices` answers
`Available devices: (none)`, the survey answers
`noSupportedGpus — no Vulkan device answers`, and D4's rule that an incompatible
selection fails loudly stops the router: `POST /v1/chat/completions` answers
`engine_failed` naming the reason, and the Runtime page states it beside the
ROCm row. The Linux asset is sound — run by hand, that same `llama-server`
loads Qwen3 4B and answers a turn on its CPU backends — so what is unproven is
`hearthd` driving it, not the table. The image half did run whole:
`POST /v1/images/generations` queued a job, `sd-cli` rendered 256×256 on the
CPU, and the job answered `done` with its PNG. The Linux chat turn belongs to
the by-hand pass this slice already asks for, on a machine whose GPU answers
Vulkan; and because the Linux table carries no CPU row, a Linux machine without
a Vulkan device has no text engine at all.

_2026-09-09:_ The Linux data root is `~/.local/share/hearthscale`, lowercase,
not the `Hearthscale` this slice's text writes. `packages/platform/src/paths.ts`
and `apps/desktop/src/main/platform/linux/index.ts` both already write the
lowercase name, and one root per platform for the whole family is worth more
than the capital, so `paths.rs` follows them. macOS and Windows keep
`Hearthscale`.

_2026-09-09:_ Staging the release bundle on Linux needed a second extractor.
`tools/release/engines.mjs` unpacked every asset with the system `tar`, which
is bsdtar on Windows and macOS and reads zip as well as tar.gz; Linux ships GNU
tar, which reads no zip, and the Linux `sd-cli` asset is a zip. The script takes
`bsdtar` on Linux, which a release machine installs with `libarchive-tools`.

_2026-09-09:_ `cargo check --target aarch64-apple-darwin` needs a C
cross-compiler, not only the target's standard library: `ring` and `zstd-sys`
compile C, and `rustup target add` alone leaves cc-rs hunting a `cc` that
Windows does not have. The check passes with Zig standing in as that compiler —
`CC_aarch64_apple_darwin` pointing at a `zig cc` wrapper, `AR_…` at `zig ar`,
`CRATE_CC_NO_DEFAULTS=1` and `CFLAGS_aarch64_apple_darwin='-target aarch64-macos'`,
since cc-rs otherwise writes a triple Zig rejects. That is the best macOS proof
this machine can give and it is green for `hearthd`.

_2026-09-09:_ `bundle_root()` is the daemon's own directory on every platform
but one. A program packaged as a macOS application bundle runs from
`Contents/MacOS`, while the engines and `catalog.json` that bundle carries sit
in `Contents/Resources`, so `paths.rs` resolves that pair and leaves every other
tree alone. The bare `hearthd` inside
`Hearthscale.app/Contents/Resources/inference` never needed it — its own
directory is the staged tree — and neither do Windows and Linux, which stage the
Server as a bare executable beside `hearthd`. It is the Server, which category 10
packages as an application bundle of its own inside that directory, that reads
nothing without this branch.

---

## Open questions for Simon

**None.** Every question this plan carried is decided: the dashboard shell stays
the Tauri 2 application at `apps/inference/shell`, with the title bar, caption
buttons and glass that make its window the client's twin (2026-09-06, Q127,
D12 and slice 7); the client-facing download route is
`POST /inference/models/pull` on the platform, relaying to the engine's local
plane, with progress on the `model/residency` frame (2026-09-06, Q129, D13); a
peer's knock is a durable question on that same local plane, answered by
whichever surface the machine has and never granted automatically (2026-09-06,
Q130, D7 and slice 3); app-declared models and `ctx.models` go and an app
declares a requirement instead (2026-09-06, D13); a requirement nothing meets
answers `no_match` with the candidate rows, and the enable card offers them
(2026-09-06, D13); macOS and Linux are built blind from Windows and Simon runs
the machine checks afterwards (2026-09-06, slice 14). Server audio adapters are
included by the 2026-09-20 decision; OS dictation and client voice sessions remain
outside it.

Every slice is tagged `[agent]`, no slice waits on a decision, and no slice waits
on anything outside the repository.

---

## What the older documents say that this plan supersedes

These statements in the three older documents become false when this plan is
built. They are listed, not amended: what replaces each is the Design section
above.

**`docs/archive/PLATFORM.md` §1, "What Hearthscale is"** — _"They do not pick models,
quantizations or context sizes; they install one app and it works."_ The
dashboard is a surface of the same product, opened by an icon this plan puts in
the desktop's top row, and it offers a Hugging Face search with a quantisation
choice, a per-model context length and an engine selection. What stays true is
narrower: the default path picks nothing, and the dashboard is a place a person
opens on purpose.

**`docs/archive/PLATFORM.md` §10, first bullet** — _"The core holds one
`InferenceProvider` per configured inference client and the model catalogue from
`hearthd`'s control API."_ There is one merged catalogue, each row carrying its
own provider id, and the core resolves a role or an id to a row before the first
token of a turn.

**`docs/archive/PLATFORM.md` §10** — _"The context length used by budgets is the
engine's effective value, never the catalogue's claim"_ (docs/archive/PLATFORM.md:1742) names
one number where there are three. A row carries what the weights support, what
the residency plan resolved and will ask for, and — only while it is loaded —
what the engine allocated. A row that carries neither of the last two has no
window at all, and the turn fails rather than composing against a number nobody
agreed to.

**`docs/archive/PLATFORM.md` §10, opening** — _"Apps reach models through `ctx.models`
and nothing else"_, and the whole **"App-declared models are second-class on
purpose"** bullet with its app-declared cloud providers. `ctx.models`,
`AppModel`, `AppProvider` and the manifest fields are deleted; an app declares
a requirement — a kind and the capabilities it needs — reaches a model only
through a session turn, and brings none of its own.

**`docs/archive/PLATFORM.md` §10** — _"The generation request carries a stable session
key so `hearthd` can pin a session to an engine slot"_ (docs/archive/PLATFORM.md:1765).
The bench check of 2026-09-06 (D9) chose the engine's own prompt cache: no
such field exists, and a session's prefix is restored by the engine from its
cache whichever slot answers.

**`docs/archive/PLATFORM.md` §10** — _"Voice is a v0.5 capability; the `parts` shape
(§5.2) reserves its place"_ (docs/archive/PLATFORM.md:1775). The 2026-09-20 Server
decision supplies separate transcription and speech HTTP routes. Conversation
`parts` still describe text and images; client voice sessions are not implied.

**`docs/archive/PLATFORM.md` §10** — nothing in it says where the residency plan's
memory arithmetic comes from, and this plan makes it the engine's `--fit`,
measured against free device memory, with no written estimate anywhere; and
nothing in it splits `hearthd`'s HTTP surface, which this plan divides into a
contract plane a granted peer may reach and a local plane it may not.

**`docs/archive/PLATFORM.md` §6.3, the relay table** (docs/archive/PLATFORM.md:768) — _"`GET
/inference/health`, `GET /inference/models`, `GET /inference/usage` (relayed
from `hearthd`, §10)"_. `/control/usage` does not exist and never did, so the
`usage` relay is deleted; `/inference/models` returns the merged catalogue;
`POST /inference/models/pull` joins the table as the one client-facing download
route; the platform subscribes to an event stream instead of polling; and an
image request answers a job id, because a render is minutes long.

**`docs/archive/PLATFORM.md` §6.4, the event table** (docs/archive/PLATFORM.md:816) lists
`model/residency` as a server-scope event. No `PlatformEvent` member admits it,
so the row describes a frame no type has. This plan adds the frame and the
emitter behind it.

**`docs/archive/PLATFORM.md` §11** — _"The linking client moves from `hearthd/link.rs`
into `hearthp`"_ (docs/archive/PLATFORM.md:1812). Each program links its own identity: a
device token is bound to the key that signed for it, and a machine that runs
only the engine has no `hearthp` to link on its behalf.

**`docs/archive/PLATFORM.md` §14, Open** — _"Reference machines and tier-bundle
contents"_ (docs/archive/PLATFORM.md:2174) and _"The server app's UI stack (Tauri today)"_
(docs/archive/PLATFORM.md:2183) are no longer open: slice 13 fixes the tiers and the
reference machines, and the UI stack closes as **Tauri, decided** — the shell at
`apps/inference/shell`, rendering `packages/ui` in a window whose title bar,
caption buttons and glass match the client's.
_"Embeddings: per model or one resident small model"_ (docs/archive/PLATFORM.md:2176) stays
open, and this plan builds neither the choice nor the route.

**`docs/archive/PLATFORM.md` §13, Build status** — its record of the inference plane is
overtaken: `probe.rs`, the per-model spawn supervisor, `/control/bundle` and the
permissive CORS layer are gone, and `model/residency` gains both a type and an
emitter. The §10 remote engine stays unverified for want of a second machine.

**`docs/SOMEDAY.md`, "Inference"** — _"Owned by the inference project when it
resumes"_ is false: this plan owns it now. _"MLX on Apple Silicon if it
measurably beats llama.cpp's Metal backend on the mid tier's reference
machine"_ keeps its shape but gains a sharper test — prefill included, on a Mac
in the reference set — and the reference set is no longer an open question.

**`docs/archive/DESKTOP.md`** — nothing in it is made false by this plan. The
`Providers` page keeps its name and stays read-only about every `hearthd` row;
what changes on that page is category 02's, not this plan's.

---

## Deferred

| Left out                                                                                                              | Trigger that brings it back                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Client voice dictation**                                                                                            | A composer microphone/capture flow and a listening evaluation on representative recordings. The Server transcription engines and route are implemented under the 2026-09-20 decision.                                                                                                                                                                        |
| **macOS x64 and Linux arm64**                                                                                         | A user who asks on hardware we can verify on. The Metal engine is arm64-only, so an Intel Mac would run on CPU alone; an arm64 Linux desktop is not a machine this product is built for, though llama.cpp publishes assets for it.                                                                                                                           |
| **Video generation**                                                                                                  | A reference machine that renders a five-second clip in under two minutes, plus a queued job surface with progress and cancel. The engine can already do it; no launch bundle carries a model.                                                                                                                                                                |
| **Hands-free conversation**                                                                                           | Client dictation shipped and a hardware tier that answers inside the conversational budget. Server speech synthesis through sherpa-onnx and `/v1/audio/speech` are implemented; semantic turn detection and client orchestration are separate.                                                                                                               |
| **Multiple loaded instances of one model**                                                                            | Two consumers needing different load configs for the same weights. LM Studio's `loaded_instances` array is the shape to adopt; one slot per model is simpler and probably right.                                                                                                                                                                             |
| **A Hearthscale cloud row among the enable card's candidates**, for the machine that cannot run the capability itself | Pricing decided and plan 03's account able to mint a key; the endpoint itself is plan 02's Deferred. The candidates are catalogue rows already (D13), so a hosted row costs one more row in the merged catalogue and no new surface.                                                                                                                         |
| **`model.yaml` / modelyaml.org adoption**                                                                             | The LM Studio catalogue becoming worth consuming directly, and the spec leaving Draft.                                                                                                                                                                                                                                                                       |
| **Per-app _load settings_ for a model**                                                                               | Two apps that disagree about how one model is loaded — a context length, an offload. Which model an app uses is not deferred and not this: the app declares a requirement, the resolver picks a row, and its settings page holds the choice (D13). Load settings are one resident instance's, so two apps disagreeing needs a product answer about who wins. |
| **Parakeet for transcription**                                                                                        | A decision that CC-BY-4.0 attribution in an about screen is acceptable.                                                                                                                                                                                                                                                                                      |
| **A global voice keyboard that types into other applications**                                                        | A decision that Hearthscale wants a surface outside its own window; it drags in operating-system accessibility permissions.                                                                                                                                                                                                                                  |
| **Serving the engine on the local network**                                                                           | Never, as an open bind. The remote path is iroh with pairing, which is authenticated and revocable; an open port on a home network is not.                                                                                                                                                                                                                   |

## Explore request states - decided 2026-09-10

Explore ignores superseded searches and reports failed reads and downloads.
A pasted repository address identifies that repository without inventing likes,
download counts or model capabilities. A failed model-card read is shown as a
read failure, not as an absent card. Cards render sanitised HTML; remote links
and images accept HTTPS only. Relative links resolve against the repository.

Verification note, 2026-09-10: the revised native Explore list and sort menu
were inspected with Windows Computer Use. A completed download and gated-token
round trip remain unverified; `NOT-BUILT.md` records the remaining checks.

## Explore list and controls — 2026-09-10

Explore lists Hugging Face repositories without a separate curated recommendation
section. Its compact search and sort picker share one line, with sort on the
right. My models continues to show the models on the device.
