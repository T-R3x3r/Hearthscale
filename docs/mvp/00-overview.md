# Hearthscale MVP — Overview

Product canon lives in the parent repo: scope in [`docs/PRODUCT.md`](../PRODUCT.md), visual identity in [`docs/BRAND.md`](../BRAND.md), naming in [`docs/NAMING.md`](../NAMING.md). These plans implement that canon.

Every deliberate compromise made to reach the demo is tracked in [`SHORTCUTS.md`](SHORTCUTS.md) — read it before treating any of this as production-ready.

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
| Auth           | Better Auth, self-hosted (data-sovereignty consistent)                                                                                             |
| Chat history   | Server-side Postgres, encrypted at rest; E2EE is roadmap                                                                                           |
| Client         | GUI tray app named "Hearth"; Tauri 2 + Rust; llama.cpp `llama-server` sidecar (Metal); `hearth` CLI is roadmap                                     |
| Transport      | Relay-only through broker (no P2P/WebRTC in MVP)                                                                                                   |
| Styling        | All user-facing UI follows parent [`BRAND.md`](../BRAND.md) — Space Grotesk + JetBrains Mono, flat/industrial, square corners, Molten Gold accents |

## Component plans

Each of these is independently executable once the protocol (the shared contract) exists:

1. [Wire protocol](01-protocol.md) — build first; contract between all components — **✅ done (2026-07-23)**
2. [Broker backend](02-broker.md) — WebSocket relay + device registry + pairing — **✅ done (2026-07-25)**, except the Postgres adapter (see below)
3. [Web app](03-web-app.md) — ChatGPT-style UI, auth, device dashboard — **next up**
4. [macOS client](04-macos-client.md) — Tauri tray daemon serving local models

## Repo layout (monorepo: pnpm workspaces + Cargo workspace)

> Superseded 2026-07-25 — `mvp/` was merged into the root workspace, and the
> product UI folds into the existing `apps/web` SPA rather than being a Next.js
> app. The layout below is kept for context; the live one is in
> [`ARCHITECTURE.md`](../ARCHITECTURE.md) §2.

```
hearthscale/
  apps/
    web/            # Vite + React SPA — marketing site + product UI
    api/            # Express — /api, Better Auth, chat CRUD
    broker/         # Node/TS WebSocket relay service
  packages/
    protocol/       # Wire protocol: TS types + Zod schemas (single source of truth)
    fake-device/    # CLI that emulates a client device (dev/test harness)
  client/
    core/           # Rust crate: daemon logic (hardware, models, inference, broker link)
    macos/          # Tauri 2 app wrapping core (tray + onboarding UI)
  docs/             # These plans + protocol spec
```

One Postgres database, migrations owned by `apps/web` (Drizzle); the broker reads/writes the device and presence tables.

## Build order

1. ~~Protocol package + spec~~ ✅ done — `packages/protocol` (18 tests passing) + normative spec at [protocol.md](protocol.md)
2. ~~Broker (milestones 1–5) + `fake-device` harness~~ ✅ done — `apps/broker` + `packages/fake-device` (59 tests passing, including 13 end-to-end over real sockets). Milestone 6 (deploy) and device revocation are outstanding. See [`apps/broker/README.md`](../../apps/broker/README.md).
3. Web app — **in progress.** Shell, device dashboard and pairing are built and wired to Postgres; sign-in (Better Auth) and the chat UI are not. See [`SHORTCUTS.md`](SHORTCUTS.md) §6.9–6.10.
4. macOS client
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
2. **Cross-subdomain session cookies.** The relay socket to
   `broker.hearthscale.com` carries the cookie set by `app.hearthscale.com`; a
   host-only cookie is silently not sent, and chat fails at the upgrade with a
   `401` while everything else works.
3. **`chat.cancel` in the protocol**, without which the stop-generation button
   can only be built by dropping the whole socket.

**Hosting is decided (2026-07-25): AWS Lightsail, one container service shared
with the marketing site**, broker at `broker.hearthscale.com` behind the
existing Caddy + Cloudflare Tunnel; Postgres stays PlanetScale. That replaces
the Hetzner/Fly.io and Vercel guesses these plans previously carried. It also
pulls two problems forward — a deploy of _anything_ restarts the broker and
disconnects every device, and Cloudflare will drop idle browser sockets, which
nothing currently pings ([`SHORTCUTS.md`](SHORTCUTS.md) §2.1, §2.6).

**The remaining open questions were settled 2026-07-25**, so nothing now blocks
starting the web app:

- **Product UI folds into the existing Vite + React SPA**, not a Next.js app —
  auth and CRUD in `apps/api` (Express), `app.hearthscale.com` routed to the same
  container ([`ARCHITECTURE.md`](../ARCHITECTURE.md) §7).
- ~~**`mvp/` merges into the root workspace first.**~~ **Done 2026-07-25** — one
  workspace, one lockfile, one CI job (typecheck + lint + test + build).
- **Auth is Google only** for the MVP; email/password is dropped.
- **Device revocation** = `revokedAt` column (authoritative, checked at
  `device.hello`) **plus** an internal disconnect endpoint for immediacy, set in
  that order ([`02-broker.md`](02-broker.md#7-device-revocation--designed-2026-07-25-not-built)).

> **Note on this directory.** These plans moved here from `mvp/docs/` when the
> workspace merged. Code now lives at `apps/broker`, `packages/protocol` and
> `packages/fake-device`; where a plan describes an `mvp/`-relative layout, treat
> it as historical. The decisions and the exit criteria still stand.

Everything knowingly deferred is catalogued with severity in [`SHORTCUTS.md`](SHORTCUTS.md).

## Integration hardening checklist

- Device disconnect mid-generation
- Broker restart while devices are connected (reconnect storm)
- Mac sleep/wake behavior
- Slow-network model download resume
- Two devices on one account

## Verification (end-to-end)

- **Integration**: docker-compose (Postgres + broker) + fake-device; Playwright e2e: signup → pair fake device → send chat → assert streamed tokens render and persist after reload.
- **Manual (the real test)**: physical Mac on home Wi-Fi behind NAT, phone on cellular — full demo loop; then the failure states (kill client mid-stream, all devices offline).
- **Demo dry-run**: record the YC application demo flow end-to-end as the final acceptance test.

## Explicitly out of scope for MVP

Windows/Linux clients, Docker/headless packaging, P2P/WebRTC transport, E2EE chat history, multi-user orgs/per-seat billing, model routing, auto-update, the `hearth` CLI, detection of existing runtimes (Ollama/LM Studio/vLLM adapters), and the OpenAI-compatible API. Each is roadmap; none blocks the demo.

**First post-MVP commitment** (shape decided, see [`PRODUCT.md`](../PRODUCT.md)): the OpenAI-compatible endpoint at `api.hearthscale.com/v1` — per-device API keys, requests routed through the existing broker relay to the device. The broker's relay plane should stay transport-agnostic so this bolts on without a rewrite.
