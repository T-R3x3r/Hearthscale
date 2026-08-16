# Desktop app + harness build plan

Approved 2026-08-16. Architecture: `docs/mvp/08-product-vision.md`,
`docs/mvp/09-repo-structure.md`. Covers `apps/desktop` and
`packages/harness` together — the harness is the desktop app's backend.

## Verified state (end of 2026-08-17)

Slices 1–6 are built and verified on the real stack (live inference client,
real models, the real Electron window; screenshots via the
`HEARTHSCALE_SHOT` hook):

- **Loop + provider**: streamed turns with native tool round trips through
  `qwen3-4b` on loopback; hello handshake with the outdated check.
- **Session server**: session verbs, SSE events, bearer token, restart
  persistence, mid-stream abort — all exercised over `curl`.
- **Tools + consent**: a write parks the loop until a surface answers; a
  folder grant makes the next write silent; revoke makes it ask again; a
  denial reaches the model as a refusal and no file appears.
- **Window + renderer**: real chat in the real window, history faithful
  after restart, turns driven by another client stream into the open
  session, sidebar updates on turns from other surfaces.
- **Image specialist**: `create_image` → `/v1/images/generations` →
  stable-diffusion PNG under `images/`, rendered in the timeline through
  the authenticated `/image/:id` route.

- **MCP**: local servers from `mcp.json` in the data root (stdio, tools
  prefixed `<server>_`); a server-declared read-only tool runs silently,
  everything else passes the consent gate. Verified with the official
  filesystem server: the read ran silently, the write parked until
  answered — in the window, on a card answered by a human.
- **Durability**: the user message persists before the turn runs and each
  tool call persists as it completes; a corrupt session file is skipped,
  never deleted, and never hides the rest; sessions leave the machine only
  through the row menu's Delete.

Post-milestone additions, verified 2026-08-17: the edit tool matches
fuzzily (pi's engine: whitespace, smart quotes, Unicode dashes) with
untouched lines byte-preserved; bash streams throttled output snapshots as
`toolUpdated` events and spills clipped captures to a temp file; a message
sent mid-turn steers into the running loop or runs as the next turn — no
more 409; and conversations that outgrow the context compact — the utility
model folds old history into a summary held beside the session while the
stored transcript stays complete. Skills and generic tool-call hooks are
deliberately absent until a consumer exists (decided 2026-08-17).

Lessons already folded in: an assistant reply with no text and no tool
calls is never persisted (an empty assistant turn teaches the model to
answer with nothing); tool calls are recorded only when they execute (a
length-cut runaway must not persist unanswered calls); the SSE stream
carries comment pings so minutes-long tool runs cannot starve it;
running-state derives from events so a turn started on any surface shows
on all of them.

The verification rig: `HEARTHSCALE_SHOT` captures the window to PNG on an
interval and prints the API token; `HEARTHSCALE_DRIVE` executes a watched
script file in the renderer, so the real UI is driven by real typing and
clicks. All seven slices are done; the milestone's remainder is polish and
the next milestone is the phone surface over iroh.

## Ground rules

Same as `apps/inference/PLAN.md`:

- **Simple wins.** Every piece gets the simplest implementation that serves
  the goal; re-check before building, not after.
- **No backwards compatibility, no graceful fallbacks.** Anything that no
  longer matches the main idea is deleted and replaced, not kept alongside.
- **No programmatic tests at this stage.** Verification is the real product,
  end to end, on the development machine.
- Comments describe the code they sit on, concisely, or do not exist.
- Everything commits to `feat/greenfield`; no merge to `main`, no PRs.

## Shape

- **The harness is a headless local HTTP server** (the opencode shape),
  running in the Electron main process. It owns sessions, the agent loop,
  tools, permissions, and the event stream. Every surface is a client of it;
  the renderer speaks `fetch` + `EventSource` over localhost, never Electron
  IPC, so the phone and webapp paths stay identical later.
- The server binds an **ephemeral loopback port** with a **per-run bearer
  token**, handed to the renderer through the preload script. Only the
  inference client owns a well-known port.
- The loop follows **pi's `pi-agent-core` shape**: messages in, streamed
  chunks out, tool calls executed through the permission policy, results fed
  back, repeat until the model stops.
- **A consent card is an event.** The loop parks on a mutating tool call and
  emits a consent request on the stream; any connected surface answers it
  through one endpoint.
- **The harness interface is real from day one**: the runtime exports a
  `Harness` interface (identity, system prompt, tool set); the v0 chat
  harness is its first consumer and lives in `apps/desktop/src/main`. If the
  chat harness needs a bypass, the interface is wrong.
- Inference is reached only through the `InferenceProvider` seam. This
  milestone implements the loopback provider (`127.0.0.1:7283`, `/hello`
  handshake, `outdated` surfaced). The iroh provider is a later milestone
  behind the same interface.
- **Wire note**: `/v1/chat/completions` is proxied byte-for-byte to
  `llama-server`, so the wire is the OpenAI snake_case shape; the provider
  translates from the camelCase `packages/contract` types. Control routes
  (`/hello`, `/control/*`) speak camelCase directly.
- **Data on disk**: `%LOCALAPPDATA%\Hearthscale\desktop\` — one JSON file
  per session, plus the grant store. No database.
- **Every renderer element comes from `packages/ui`.** Gaps go into the
  package, not into the app.

## Pinned externals

- **hono** — routing + SSE for the harness server (opencode precedent).
- **electron + electron-vite** — the shell and its dev/build pipeline.
- **@modelcontextprotocol/sdk** — the MCP client (no servers configured by
  default; `mcp.json` in the data root turns them on).
- **No agent-framework dependency.** The four execution tools (read,
  bash, edit, write; decided 2026-08-17) follow pi-agent-core's tool
  shapes (MIT) and are implemented natively in `src/tools/` — pi is the
  studied skeleton, never an embedded runtime. Posture: read silent, the
  other three consented, folder grants covering write and edit only. The
  full tool set is those four plus `create_image`.
- No validation library, no ORM, no state library.

## Slices

1. **Loop + provider** (`packages/harness`) — the contract client (hello,
   streamed chat completions, SSE parsing, tool-call accumulation) and the
   agent loop behind the `Harness` interface. Until slice 3, the loop
   refuses any call that would need consent. Verified: a `tsx` dev script
   streams a real answer, with a tool round trip, from the live inference
   client.
2. **Session server** (`packages/harness`) — the hono server: create, list,
   get session, send turn, abort; the SSE event stream; session files on
   disk; the bearer token. Verified with `curl`: create a session, send a
   turn, watch events, restart the process, history survives.
3. **Tools + consent** (`packages/harness`) — `list_dir` and `read_file`
   (silent), `write_file` (mutating); consent requests as events; the answer
   endpoint; folder grants ("don't ask again" for writes inside user-chosen
   folders, persisted). Verified with `curl`: a write parks the loop, an
   answer resumes it, a folder grant makes the next write silent.
4. **Electron window + chat renderer** (`apps/desktop`) — electron-vite
   scaffold; main boots the harness server and opens the window; the
   renderer renders session list, timeline, streamed turns and composer from
   `packages/ui`. Verified: a real chat in the real window.
5. **Consent UI + grants** (renderer) — `PermissionCard` wired to consent
   events; the folder-grant flow; a minimal grants view with revoke.
   Verified: ask the model to write a file, approve on the card, see the
   file.
6. **Image specialist, router shape** — the harness routes an image task to
   `/v1/images/generations`; the timeline renders the result. Builds the
   dispatch shape with a placeholder rule; the router taxonomy is an open
   decision and is not guessed. No model menu anywhere.
7. **MCP support** — local MCP servers from a config file; their tools join
   the tool set; every MCP write passes the consent path. Connector UI
   polish is v0.5 work.

## Out of scope for this milestone

- Phone and webapp surfaces; the session API over iroh (next milestone —
  the session API is designed for it now).
- Mail reading (per-OS work behind the platform seam; connector work).
- Tray, autostart, installer, signing (release work;
  `docs/mvp/12-installer.md`).
- Tier bundles, router taxonomy, entitlements beyond the always-pass check —
  open decisions.
