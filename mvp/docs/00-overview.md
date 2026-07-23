# Hearthscale MVP — Overview

## What we're building

Hearthscale ("Plex for AI") lets users run AI models on their own hardware with cloud UX: the web app at hearthscale.com looks and works like chatgpt.com, but inference runs on the user's Mac mini / gaming PC via a lightweight installed daemon. Devices connect *outbound* to a broker, so there is no port forwarding or network setup — install the client, sign in, and your hardware appears in your account, usable from any browser including your phone.

The MVP exists to support a YC application. The demo is:

> Sign up → download the client on a Mac → open hearthscale.com on a phone (cellular) → chat with a model running at home.

The same architecture later scales to the corporate on-prem per-seat product (a company GPU server is just another device on an org account) and eventually to cost-based routing across local and frontier models.

## Locked decisions

| Decision | Choice |
|---|---|
| MVP components | macOS client, web app, broker backend |
| Broker stack | Node + TypeScript (shares types with web app) |
| Auth | Better Auth, self-hosted (data-sovereignty consistent) |
| Chat history | Server-side Postgres, encrypted at rest; E2EE is roadmap |
| Client stack | Tauri 2 + Rust; llama.cpp `llama-server` sidecar (Metal) |
| Transport | Relay-only through broker (no P2P/WebRTC in MVP) |

## Component plans

Each of these is independently executable once the protocol (the shared contract) exists:

1. [Wire protocol](01-protocol.md) — build first; contract between all components — **✅ done (2026-07-23)**
2. [Broker backend](02-broker.md) — WebSocket relay + device registry + pairing — **next up**
3. [Web app](03-web-app.md) — ChatGPT-style UI, auth, device dashboard
4. [macOS client](04-macos-client.md) — Tauri tray daemon serving local models

## Repo layout (monorepo: pnpm workspaces + Cargo workspace)

```
hearthscale/
  apps/
    web/            # Next.js — UI + REST API + Better Auth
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
2. Broker (milestones 1–3) + `fake-device` harness
3. Web app, developed entirely against `fake-device`
4. macOS client
5. Integration hardening

Monorepo scaffold is also in place: pnpm workspace (`apps/*`, `packages/*`), shared strict `tsconfig.base.json`, root `test`/`build`/`typecheck` scripts.

The **fake-device harness is the key derisking move**: the web app and broker reach demo quality without waiting on the Rust client, and it becomes the permanent integration-test fixture.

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

Windows/Linux clients, Docker/headless packaging, P2P/WebRTC transport, E2EE chat history, multi-user orgs/per-seat billing, model routing, auto-update. Each is roadmap; none blocks the demo.
