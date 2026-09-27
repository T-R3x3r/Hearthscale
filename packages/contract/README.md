# @hearthscale/contract — the shared contracts

The shapes every program implements against and nothing else: the inference
contract between `hearthd` (Rust) and its requesters, and the session API's
wire vocabulary between the platform and every surface.

- **Generation** (`src/generation.ts`) — OpenAI-compatible routes: chat
  completions with streaming and tool-call output, plus the embeddings, image
  and audio shapes.
- **Control** (`src/control.ts`) — the first-party API for what the OpenAI
  shape cannot say: installed tier bundle and versions, model download and
  progress, load state and residency, per-model capability metadata, health,
  usage, cancellation.
  Contract major 4 carries resolved publisher identity alongside independent
  vision, tool-calling and reasoning flags, the declared Hub tasks and music role.
  The platform forwards catalogue identity into model cards without guessing
  publisher artwork from architecture or a display name.
- **Model settings** (`src/model-settings.ts`) — saved load, generation, prompt,
  image, audio and music defaults, their resolved values, and runtime option support.
  The Server editor and daemon use the same field names and validation bounds.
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
  an old client is told it is old, never left to fail as if it had never
  connected. Never add a required field to an existing message — add a new
  message or an optional field. On 2026-08-05 required fields added to a hello
  message made every device on the previous build report as never connected,
  recoverable only by reinstall; this rule exists because of that day.
- The Rust types in `apps/inference/hearthd/src/contract.rs` are hand-mirrored
  from this package. Change both sides in the same commit.
