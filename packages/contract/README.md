# @hearthscale/contract — the inference contract

The one boundary the inference client (`apps/inference`, Rust/Tauri) and every
requester (`apps/desktop`, later `apps/webapp` and `apps/mobile`) share. Both
sides implement against this package and nothing else; see
`docs/mvp/08-product-vision.md` § "The inference client and the desktop app
are separate installable apps".

Two halves:

- **Generation** (`src/generation.ts`) — OpenAI-compatible routes: chat
  completions with streaming and tool-call output, plus the embeddings, image
  and audio shapes. Deliberately the same surface as the committed public
  OpenAI-compatible endpoint.
- **Control** (`src/control.ts`) — the first-party API for what the OpenAI
  shape cannot say: installed tier bundle and versions, model download and
  progress, load state and residency, per-model capability metadata, health,
  usage, cancellation.

One protocol, two transports: loopback HTTP on one machine, the identical
protocol over an iroh stream between paired devices. Requesters must not know
the difference.

Rules:

- The contract is **versioned** (`CONTRACT_VERSION`) and changes **loudly**:
  an old client is told it is old, never left to fail as if it had never
  connected. Never add a required field to an existing message — add a new
  message or an optional field (the 2026-08-05 fleet incident,
  `docs/mvp/SHORTCUTS.md` §6.19, is the reason this rule exists).
- Rust types on the inference side are generated or fixture-checked against
  this package; a shared fixture corpus lives here once both sides exist.
