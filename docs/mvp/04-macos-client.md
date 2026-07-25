# Plan: macOS Client (`client/core` + `client/macos`)

## Context

The client — named **"Hearth"** per [`NAMING.md`](../NAMING.md) — is a tray daemon, **not** a chat app: it turns the user's Mac into a device in their Hearthscale account. First run: sign in via device code, detect hardware, download a recommended model, connect outbound to the broker, done. Zero-knowledge by design: it bundles and manages its own engine and does **not** detect or depend on existing runtimes (Ollama/LM Studio adapters are roadmap, as is the `hearth` CLI). Implements the device side of [the protocol](01-protocol.md).

> **Corrected 2026-07-26 against the deployed system.** This plan was written
> before the broker existed. The broker is now live at `broker.hearthscale.com`
> and the protocol is pinned by Zod schemas in `packages/protocol`, so the
> milestones below name the real endpoints, message shapes, and timeouts rather
> than sketches. Three decisions are still open — see
> [Open decisions](#open-decisions); they change what gets built, so settle them
> before starting milestone 1 or 3.

It is the last missing MVP component: everything it connects to is deployed and
verified. It can be developed against a local broker (`docker compose`) or the
live one.

## Stack

- Tauri 2 with a Rust core crate (`client/core`) holding all logic; the Tauri app (`client/macos`) is a thin shell (tray + onboarding webview)
- Inference: llama.cpp's **`llama-server` bundled as a sidecar binary** (Metal build), spoken to over localhost HTTP (OpenAI-compatible). Sidecar over FFI bindings: crash isolation, trivial llama.cpp upgrades, no binding maintenance.
- Device token stored in the macOS Keychain

## Milestones

### 1. Core crate — hardware & models

- Apple Silicon detection via `sysctl` (chip family, unified memory size). The
  result must serialise to `hardwareInfoSchema`, which the broker validates on
  `device.hello`.
- Curated model catalog: GGUF models keyed to RAM tiers (e.g. 8 GB → 4B-class,
  16 GB → 8B-class, 32 GB+ → 14–30B-class), with quant recommendations.
  **Where this catalog comes from is an open decision — no endpoint serves one
  today** (open decision 1).
- Resumable downloader from Hugging Face with checksum verification and progress reporting

### 2. Core crate — inference

- `llama-server` lifecycle: spawn with model + Metal flags, health check, restart on crash
- Model load/swap; streaming completion passthrough

### 3. Core crate — broker link

All of this is already pinned by `packages/protocol`; match those schemas
exactly rather than inventing shapes.

- **Device-code pairing over HTTPS, not the socket.** `POST
https://broker.hearthscale.com/pair/init` returns `{ code, expiresAt,
pollIntervalSeconds }`; send the user to
  **`https://app.hearthscale.com/app/pair`** to type it, then `POST /pair/poll`
  with `{ code }` until it answers `{ status: "complete", deviceId, deviceToken }`.
  `pending` and `expired` are the other two states, and an unknown code is
  deliberately reported as `expired`. Store the token in the Keychain.
  Codes live 10 minutes; `/pair/init` is rate-limited to 10/min per IP and
  `/pair/poll` to 120/min, so honour `pollIntervalSeconds` and `retry-after`.
- **Persistent WSS to `wss://broker.hearthscale.com/ws/device`** with
  exponential-backoff reconnect. Note the socket opens _before_ authentication:
  the broker closes it if `device.hello` does not arrive within 10 s
  (`HELLO_TIMEOUT`, code 4003).
- `device.hello` carries `{ deviceToken, deviceName?, hardware, models }`;
  heartbeats carry `{ activeRequests, memoryUsedBytes? }` and must arrive inside
  the 30 s timeout or the device is marked offline. The broker also pings idle
  sockets every 30 s and drops one that fails to pong within 90 s.
- Translate `inference.request` → local `llama-server` call → stream
  `inference.chunk` upstream, terminating with `inference.done` or
  `inference.error`; handle `inference.cancel`. A request with no terminal
  message inside 120 s is failed as `TIMEOUT` by the broker.
- **Revocation is not a transient failure.** When a user unpairs a device the
  broker closes its socket with code **4401** and refuses the token forever.
  What the client does then is an open decision (open decision 3) — but it must
  not reconnect-loop, which is exactly the bug the web relay client has today.

### 4. Tauri shell

- Onboarding window: sign-in/pair → hardware summary → "we recommend model X" → download with progress → done. Styled per [`BRAND.md`](../BRAND.md) (flat/industrial, Space Grotesk + JetBrains Mono).
- Tray menu: status dot (online/offline/serving), active model, pause serving, open dashboard, quit
- Launch-at-login
- Sleep prevention via IOKit power assertion, exposed as a "keep this Mac available" toggle — critical for the Mac-mini-as-home-server story

### 5. Packaging

- App icon: build the `.icns` from the existing brand icon set (`web/brand/icon-1024.png` down through 16, per [`BRAND.md`](../BRAND.md) §4 — `iconutil`)
- Developer ID codesigning + notarization, DMG build, CI script. An Apple
  Developer account is in place. Two specifics that are cheaper to settle now
  than at packaging time:
  - The certificate must be **Developer ID Application** — not Apple
    Distribution / Mac App Store, which cannot sign self-distributed DMGs — and
    `notarytool` needs separate credentials (an App Store Connect API key or an
    app-specific password).
  - On an **Individual** account the signature carries the developer's legal
    name, and that is what Gatekeeper shows on first launch. Showing
    "Hearthscale" instead needs an Organization account, which is not an instant
    conversion.
- Auto-update via Tauri updater: stretch goal, not MVP-blocking

## Open decisions

These change what gets built. Settle them before milestone 1 or 3 starts.

1. **Who owns the model catalog.** The plan assumed "static JSON fetched from
   the web app", but no such endpoint exists in `apps/api` or `apps/web`, and
   [`03-web-app.md`](03-web-app.md) does not claim it either. Either the client
   ships a compiled-in catalog (simplest, but a new model needs a client
   release) or the API serves one (a new endpoint, versioning, and a fail-soft
   path for when it is unreachable).
2. **How the Rust protocol implementation stays in sync.** `packages/protocol`
   is TypeScript + Zod and is the single source of truth; the Rust structs will
   be a hand-written second implementation. The current mitigation is only
   "serde round-trips against examples in [`protocol.md`](protocol.md)". Decide
   whether to emit JSON Schema from Zod and assert the Rust types against it in
   CI, or to accept manual sync and treat `protocol.md` as the contract.
3. **What the client does when it is revoked.** The broker closes with `4401`
   and will never accept that token again. Options: exit and require re-pairing,
   or sit in a tray "signed out" state offering to re-pair. The requirement
   either way is that it stops trying — see the same failure mode in
   [`DEPLOY.md`](../DEPLOY.md)'s gotchas.

## Verification

- Unit: RAM-tier → model-recommendation logic (table-driven); protocol serde round-trips against examples from [`protocol.md`](protocol.md)
- Integration: core crate against a local broker instance — pair, hello, scripted inference request, cancel, reconnect after broker restart
- Manual: sleep/wake behavior with the power-assertion toggle on and off; download resume on flaky network
- **Redeploy behaviour:** the broker shares a container set with the website, so
  any site deploy restarts it and drops every device socket. Reconnect must be
  automatic and the tray must not show a scary state for the few seconds it
  takes ([`SHORTCUTS.md`](SHORTCUTS.md) §2.1).

## Exit criterion

Fresh Mac → install DMG → onboard in under 5 minutes → device shows online on the website → chat works from a phone on cellular (true NAT test) → survives client kill mid-stream with a clean error in the web UI → survives a broker redeploy by reconnecting on its own.
