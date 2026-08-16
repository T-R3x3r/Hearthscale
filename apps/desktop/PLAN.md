# Desktop app + harness build plan

Approved 2026-08-16. Architecture: `docs/mvp/08-product-vision.md`,
`docs/mvp/09-repo-structure.md`. Covers `apps/desktop` and
`packages/harness` together — the harness is the desktop app's backend.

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
- **@modelcontextprotocol/sdk** — slice 7 only.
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
