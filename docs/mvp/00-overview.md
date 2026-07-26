# Hearthscale MVP — Overview

Product canon lives in the parent repo: scope in [`docs/PRODUCT.md`](../PRODUCT.md), visual identity in [`docs/BRAND.md`](../BRAND.md), naming in [`docs/NAMING.md`](../NAMING.md). These plans implement that canon.

Every deliberate compromise made to reach the demo is tracked in [`SHORTCUTS.md`](SHORTCUTS.md) — read it before treating any of this as production-ready.

**What is still to do, in order, is [`REMAINING.md`](REMAINING.md)** — start
there after a break; it says what is blocked on a human and what is not.

## What we're building

**One click to bring your local AI online.** Hearthscale lets users run AI models on their own hardware with cloud UX: the web app at app.hearthscale.com looks and works like chatgpt.com, but inference runs on the user's Mac mini / gaming PC via a lightweight installed daemon ("Hearth"). The client is zero-knowledge: it installs and manages its own inference engine — no existing Ollama/LM Studio setup required or assumed. Devices connect _outbound_ to a broker, so there is no port forwarding or network setup — install the client, sign in, and your hardware appears in your account, usable from any browser including your phone.

The MVP exists to support a YC application. The demo is:

> Sign up → download the client on a Mac → open app.hearthscale.com on a phone (cellular) → chat with a model running at home.

The same architecture later scales to the corporate on-prem per-seat product (a company GPU server is just another device on an org account) and eventually to cost-based routing across local and frontier models.

## Locked decisions

| Decision       | Choice                                                                                                                                             |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| MVP components | macOS client, web app, broker backend                                                                                                              |
| Product thesis | One-click zero-knowledge; client bundles its own engine (no detection of existing Ollama/LM Studio/vLLM — that's roadmap)                          |
| Chat surface   | Web UI only at `app.hearthscale.com`; marketing site separate at the root domain (made from `web/` mockup)                                         |
| API surface    | None in MVP; post-MVP: OpenAI-compatible `api.hearthscale.com/v1` with per-device keys routed through the broker                                   |
| Broker stack   | Node + TypeScript (shares types with web app)                                                                                                      |
| Auth           | Better Auth, self-hosted, **Google only** for the MVP (data-sovereignty consistent)                                                                |
| Chat history   | Server-side Postgres, encrypted at rest; E2EE is roadmap                                                                                           |
| Client         | GUI tray app named "Hearth"; Tauri 2 + Rust; llama.cpp `llama-server` sidecar (Metal); `hearth` CLI is roadmap                                     |
| Transport      | Relay-only through broker (no P2P/WebRTC in MVP)                                                                                                   |
| Styling        | All user-facing UI follows parent [`BRAND.md`](../BRAND.md) — Space Grotesk + JetBrains Mono, flat/industrial, square corners, Molten Gold accents |

## Component plans

Each of these is independently executable once the protocol (the shared contract) exists:

1. [Wire protocol](01-protocol.md) — build first; contract between all components — **✅ done (2026-07-23)**
2. [Broker backend](02-broker.md) — WebSocket relay + device registry + pairing — **✅ done and deployed (2026-07-25)**
3. [Web app](03-web-app.md) — auth, core device dashboard, chat persistence,
   streaming UI, device rename, and full-stack browser loop **implemented**;
   Google auth is live, mobile pass **pending**
4. [macOS client](04-macos-client.md) — Tauri tray daemon serving local models —
   **in progress.** The three open decisions were settled 2026-07-26 and
   `client/core` is built: protocol, hardware, catalog, downloader, engine,
   pairing, broker link and the `hearthd` daemon (79 Rust tests). The Tauri
   shell and packaging are the remaining branches.

## Repo layout (monorepo: pnpm workspaces + Cargo workspace)

> Superseded 2026-07-25 — `mvp/` was merged into the root workspace, and the
> product UI folds into the existing `apps/web` SPA rather than being a Next.js
> app. The layout below is kept for context; the live one is in
> [`ARCHITECTURE.md`](../ARCHITECTURE.md) §2.

```
hearthscale/
  apps/
    web/            # Vite + React SPA — marketing site + product UI
    api/            # Express — /api, Better Auth, devices + chat persistence
    broker/         # Node/TS WebSocket relay service
  packages/
    db/             # Shared Drizzle schema, migrations, and pool factory
    protocol/       # Wire protocol: TS types + Zod schemas (single source of truth)
    fake-device/    # CLI that emulates a client device (dev/test harness)
  client/
    core/           # Rust crate: daemon logic (hardware, models, inference, broker link)
    macos/          # Tauri 2 app wrapping core (tray + onboarding UI)
  docs/             # These plans + protocol spec
```

One Postgres database, with schema, migrations, and pool factory owned by
`packages/db`; both the API and broker consume it without importing one app
from another.

## Build order

1. ~~Protocol package + spec~~ ✅ done — `packages/protocol` (19 tests) +
   normative spec at [protocol.md](protocol.md), including `chat.cancel`.
2. ~~Broker implementation + `fake-device` harness~~ ✅ done —
   `apps/broker` + `packages/fake-device` (117 tests). The Postgres adapter,
   device revocation, signed-session verification, session rechecks, quotas,
   keepalive, and production config hardening are built. Milestone 6 is done
   too: the broker runs at `broker.hearthscale.com` as of 2026-07-25.
3. Web app — **built; mobile pass pending.** The shared database, Google-only Better Auth,
   signed-in shell, core device dashboard, pairing, unpair, and
   conversation/message persistence API are built. The chat route now streams
   through the real broker, persists/resumes history, stops one request, and
   reconnects without automatic replay. Device rename is exposed inline, and
   the authenticated app now serves the signed DMG baked into each Lightsail
   web deploy. The 45 API tests and 11 Chromium tests run against Postgres; the
   browser suite also starts `fake-device`. Google OAuth is provisioned and a
   real login and sign-out were verified live on 2026-07-25. See
   [`SHORTCUTS.md`](SHORTCUTS.md) §6.9.
4. macOS client — **signed off for MVP distribution 2026-07-26.** `client/core`
   - `hearthd`, the Tauri onboarding/tray shell, bundled engine, codesigning,
     notarization and stapled DMG are built and verified on real hardware. Known
     follow-ups remain in [`SHORTCUTS.md`](SHORTCUTS.md) §8; they were explicitly
     accepted as non-blocking for this distribution decision.
5. Integration hardening

Monorepo scaffold is also in place: pnpm workspace (`apps/*`, `packages/*`), shared strict `tsconfig.base.json`, root `test`/`build`/`typecheck` scripts.

The **fake-device harness is the key derisking move**: the web app and broker reach demo quality without waiting on the Rust client, and it becomes the permanent integration-test fixture.

### Threads the web app picks up

Building the broker surfaced work that lands in `apps/web` rather than in the
broker, and none of it was written down in the original plans. Detail is in
[`03-web-app.md`](03-web-app.md#what-the-broker-already-provides); in short:

1. ~~**The Drizzle adapter for the broker's `Store` port.**~~ **Done 2026-07-25.**
   The schema lives in `packages/db` (not `apps/web` — the broker needs the same
   tables and one app must not import another), and `DrizzleStore` is held to the
   same contract test as `MemoryStore` against a real Postgres.
2. ~~**Cross-subdomain session cookies.**~~ **Implemented 2026-07-25.** Better
   Auth scopes the production cookie to `hearthscale.com`; the broker accepts
   its `__Secure-` name and verifies the signature. The real
   `app.hearthscale.com` → `broker.hearthscale.com` browser handshake still
   needs the production check in [`DEPLOY.md`](../DEPLOY.md).
3. ~~**`chat.cancel` in the protocol.**~~ **Implemented 2026-07-25**, including
   broker routing and an integration test that cancels one request without
   dropping the socket.

**Hosting is decided (2026-07-25): AWS Lightsail, one container service shared
with the marketing site**, broker at `broker.hearthscale.com` behind the
existing Caddy + Cloudflare Tunnel; Postgres stays PlanetScale. That replaces
the Hetzner/Fly.io and Vercel guesses these plans previously carried. The
service-wide restart remains an accepted MVP compromise. Cloudflare socket
keepalive is implemented; its behavior through the real proxy chain still
needs live verification ([`SHORTCUTS.md`](SHORTCUTS.md) §2.1, §2.6).

**The remaining architecture questions were settled 2026-07-25.** The remaining
blockers are implementation/operator work, not undecided architecture:

- **Product UI folds into the existing Vite + React SPA**, not a Next.js app —
  auth and CRUD in `apps/api` (Express), `app.hearthscale.com` routed to the same
  container ([`ARCHITECTURE.md`](../ARCHITECTURE.md) §7).
- ~~**`mvp/` merges into the root workspace first.**~~ **Done 2026-07-25** — one
  workspace, one lockfile, one CI job (typecheck + lint + test + build).
- **Auth is Google only** for the MVP; email/password is dropped. The code is
  built; the OAuth client, secrets, and live callback test remain.
- ~~**Device revocation** = `revokedAt` column plus an internal disconnect
  endpoint.~~ **Built 2026-07-25**, in that order
  ([`02-broker.md`](02-broker.md#7-device-revocation--built-2026-07-25)).

> **Note on this directory.** These plans moved here from `mvp/docs/` when the
> workspace merged. Code now lives at `apps/broker`, `packages/protocol` and
> `packages/fake-device`; where a plan describes an `mvp/`-relative layout, treat
> it as historical. The decisions and the exit criteria still stand.

Everything knowingly deferred is catalogued with severity in [`SHORTCUTS.md`](SHORTCUTS.md).

## Integration hardening checklist

- [x] Device disconnect mid-generation — automated broker integration test, and
      confirmed live 2026-07-26 by `SIGKILL`ing a real client mid-stream: the
      broker marked it offline within a second and the web UI showed a clean
      error. It also exposed [`SHORTCUTS.md`](SHORTCUTS.md) §8.19 — 13.5 GB of
      `llama-server` outlived the client.
- [x] Durable broker restart with an existing device token — manually verified
      locally; the device reconnected without pairing again.
- [x] Keepalive against a real client — a device stays online across a sweep,
      verified in production ([`SHORTCUTS.md`](SHORTCUTS.md) §2.7; it did not,
      before 2026-07-26).
- [x] Revocation is terminal for the real client — close 4401 stops it dead
      instead of reconnect-looping (`client/core/tests/broker.rs`).
- [x] **Broker redeploy with a real device attached** — survived unstaged during
      the live test on 2026-07-26: drained socket, two reconnects, jittered
      backoff, no re-pairing.
- [ ] Reconnect storm with **multiple** devices after a broker deployment. One
      device is now proven; the jittered backoff exists for exactly this, but
      fleet scale is unverified.
- [ ] Mac sleep/wake behavior.
- [x] Slow-network model download resume — proven in the wild 2026-07-26: the
      9 GB fetch died at 90%, resumed from 8.6 GB, and the SHA-256 still
      matched. It needed a manual re-run ([`SHORTCUTS.md`](SHORTCUTS.md) §8.6b).
- [ ] Two devices on one account.

## Verification status

**Automated and complete locally:**

- 222 Vitest tests: 118 broker, 59 protocol, and 45 API, plus 11 Playwright
  browser tests for the auth gate, a correctly signed seeded session, and the
  Postgres + broker + `fake-device` chat loop and authenticated DMG download.
  The protocol package also carries 40 fixture tests holding
  `packages/protocol/fixtures/` to the Zod schemas.
- 79 Rust tests in `client/core` (`cargo test` — a separate workspace, not part
  of `pnpm test`), including serde round-trips of those same fixtures, the
  RAM-tier recommendation table, resumable download against a live loopback
  origin, SSE streaming and cancellation, and the reconnect backoff schedule.
- Opt-in beyond that: `tests/llama_server.rs` runs against a real `llama-server`
  and a small GGUF, and `tests/broker.rs` pairs against a running broker and
  proves revocation stops the client.
- Store-contract and API-route suites use real Postgres; they fail rather than
  skip when Docker/Postgres is unavailable.
- Auth coverage includes a real Better Auth session endpoint, a generated
  Google authorization URL, signed and tampered cookies, the production
  `__Secure-` cookie name on the broker, expiry, ownership rejection, and the
  real browser/API session boundary.
- Typecheck, lint, build, formatting, peer-dependency checks, and the production
  app Docker build are clean.

**Proven live on 2026-07-25** (see [`../DEPLOY.md`](../DEPLOY.md)):

- The real Google consent → callback → token exchange, plus sign-out.
- The cross-subdomain production cookie over `app.hearthscale.com` →
  `broker.hearthscale.com`, via a browser reporting "Relay connected".

**Proven live on 2026-07-26 — the demo loop, end to end.** A real Mac
(`client/core` + `hearthd`, not `fake-device`) paired with
`broker.hearthscale.com` through the device-code flow, came online in the web
app, and answered chats streamed back from `llama-server` — including from a
**phone on cellular with Wi-Fi off**, which is the NAT claim the whole product
rests on. Also observed, unstaged:

- **A broker redeploy mid-session was survived without intervention.** The
  container drained (close 1001), the client reconnected 250 ms later, hit a
  second drop, backed off 858 ms with jitter, and resumed. No re-pairing, no
  lost device.
- **The keepalive fix holds in production.** The socket stayed up across four
  30 s sweeps. Before [`SHORTCUTS.md`](SHORTCUTS.md) §2.7 it would have been
  terminated at the first, and heartbeats could not have saved it — untracked
  sockets were never in the alive set at all.
- **The error path is real.** An over-long prompt came back as
  `inference.error` carrying `llama-server`'s own message rather than hanging.

Two bugs were found by pointing a real client at the system, neither visible to
any existing test: §2.7 above, and the Docker build context silently growing by
~1.7 GB once `client/` existed.

**Not yet proven or still pending:**

- The pairing-code submission and destructive unpair controls inside the
  full-stack browser suite. Device rename and chat → stop → relay
  re-authentication → reload are covered.
- Nothing in the exit criterion's **behaviour** — all of it is now verified,
  including client kill mid-stream (a clean "client disconnected" in the web UI),
  stop mid-generation, revocation, and Qwen3-14B answering for real.
- The authenticated Lightsail download is built and browser-tested locally; the
  production check happens after the next ordinary web deploy stages the latest
  stable private Release asset.
- **Demo dry-run:** record the YC application demo flow end to end as the final
  acceptance test.

## Explicitly out of scope for MVP

Windows/Linux clients, Docker/headless packaging, P2P/WebRTC transport, E2EE chat history, multi-user orgs/per-seat billing, model routing, auto-update, the `hearth` CLI, detection of existing runtimes (Ollama/LM Studio/vLLM adapters), and the OpenAI-compatible API. Each is roadmap; none blocks the demo.

**First post-MVP commitment** (shape decided, see [`PRODUCT.md`](../PRODUCT.md)): the OpenAI-compatible endpoint at `api.hearthscale.com/v1` — per-device API keys, requests routed through the existing broker relay to the device. The broker's relay plane should stay transport-agnostic so this bolts on without a rewrite.
