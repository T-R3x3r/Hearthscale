# @hearthscale/contract — the shared contracts

The shapes every program implements against and nothing else: the inference
contract between `hearthd` (Rust) and its requesters, the session API's wire
vocabulary between the platform and every surface, the app manifest, the app
channel, the realm bridge and the Marketplace's entries.

- **Generation** (`src/generation.ts`) — the OpenAI-compatible half of the
  inference contract: the `/v1/audio/speech` body, whose fields go beyond the
  OpenAI shape.
- **Control** (`src/control.ts`) — the first-party API for what the OpenAI
  shape cannot say: the handshake, health and engine state, the catalogue
  with each model's publisher identity, capability flags, Hub tasks, window
  and residency, download progress, the error codes, the render jobs, the
  runtime spec and the installation plans. The platform forwards catalogue
  identity into model cards without guessing publisher artwork from
  architecture or a display name.
- **Model settings** (`src/model-settings.ts`) — saved load, generation, prompt,
  image, audio and music defaults, their resolved values, and runtime option support.
  The Server editor and daemon use the same field names and validation bounds.
- **Model tasks** (`src/model-tasks.ts`) — the Hugging Face Hub task
  vocabulary, a label and a modality per task.
- **Session** (`src/session.ts`) — the session API's vocabulary:
  `PLATFORM_API`, the discovery file, principals and origins, the error
  codes, attachments and the `GET /hello` payload, the authority log's acts,
  the app record, the model cards and roles, the completion shapes, the
  session and its entries, the session events a surface posts. Node-free, so
  browser renderers import it directly.
- **Events** (`src/events.ts`) — the frames of the platform's one event
  stream.
- **Manifest** (`src/manifest.ts`) — the app contract: the manifest schema
  (`parseManifest`), the package problems a build reports, the consent facts
  a listing publishes, the core-tool names.
- **Channel** (`src/channel.ts`) — the app channel: the methods an app's host
  calls on the core, the methods the core calls on a host, and the events the
  core sends it.
- **Bridge** (`src/bridge.ts`) — the realm bridge: what an app's `ui.js`
  receives from the shell's preload.
- **Schemas** (`src/schemas.ts`) — the JSON Schema checks of tool inputs and
  outputs, on Ajv: whether a schema compiles, which the package problems
  use, and what a value breaks in words, which the platform answers a call
  with.
- **Market** (`src/market.ts`) — the Marketplace's entries, the archive caps
  and the theme lint.

One protocol, two transports: loopback HTTP on one machine, the identical
protocol over an iroh stream between paired devices. Requesters must not know
the difference.

Rules:

- The contract is **versioned** (`CONTRACT_VERSION`) and changes **loudly**:
  a peer on another major is told so, never left to fail as if it had never
  connected. Never add a required field to an existing message — add a new
  message or an optional field. A required field added to a hello message
  makes every device on the previous build report as never connected,
  recoverable only by reinstall.
- The Rust types in `apps/inference/hearthd/src/contract.rs` mirror the
  inference half of this package by hand: `control.ts`, `generation.ts` and
  the constants of `index.ts`. The model settings, the plans, the runtime
  spec and the render jobs are mirrored where the Server uses them, in
  `load.rs`, `model_settings.rs`, `music.rs`, `plans.rs`, `state.rs` and
  `render.rs`. Change both sides in the same commit.
