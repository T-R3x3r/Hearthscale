# Plan: macOS Client (`client/core` + `client/macos`)

## Context

The client — named **"Hearth"** per [`NAMING.md`](../../docs/NAMING.md) — is a tray daemon, **not** a chat app: it turns the user's Mac into a device in their Hearthscale account. First run: sign in via device code, detect hardware, download a recommended model, connect outbound to the broker, done. Zero-knowledge by design: it bundles and manages its own engine and does **not** detect or depend on existing runtimes (Ollama/LM Studio adapters are roadmap, as is the `hearth` CLI). Implements the device side of [the protocol](01-protocol.md). Independent of the web app; needs a running broker (or its integration tests) to verify against.

## Stack

- Tauri 2 with a Rust core crate (`client/core`) holding all logic; the Tauri app (`client/macos`) is a thin shell (tray + onboarding webview)
- Inference: llama.cpp's **`llama-server` bundled as a sidecar binary** (Metal build), spoken to over localhost HTTP (OpenAI-compatible). Sidecar over FFI bindings: crash isolation, trivial llama.cpp upgrades, no binding maintenance.
- Device token stored in the macOS Keychain

## Milestones

### 1. Core crate — hardware & models
- Apple Silicon detection via `sysctl` (chip family, unified memory size)
- Curated model catalog: static JSON fetched from the web app; GGUF models keyed to RAM tiers (e.g. 8 GB → 4B-class, 16 GB → 8B-class, 32 GB+ → 14–30B-class), with quant recommendations
- Resumable downloader from Hugging Face with checksum verification and progress reporting

### 2. Core crate — inference
- `llama-server` lifecycle: spawn with model + Metal flags, health check, restart on crash
- Model load/swap; streaming completion passthrough

### 3. Core crate — broker link
- Device-code pairing: request code, open browser to `hearthscale.com/pair`, poll for token, store in Keychain
- Persistent WSS to broker with exponential-backoff reconnect
- Translate `inference.request` → local `llama-server` call → stream `inference.chunk` upstream; handle `inference.cancel`
- `device.hello` + heartbeats with hardware info and installed models

### 4. Tauri shell
- Onboarding window: sign-in/pair → hardware summary → "we recommend model X" → download with progress → done. Styled per [`BRAND.md`](../../docs/BRAND.md) (flat/industrial, Space Grotesk + JetBrains Mono).
- Tray menu: status dot (online/offline/serving), active model, pause serving, open dashboard, quit
- Launch-at-login
- Sleep prevention via IOKit power assertion, exposed as a "keep this Mac available" toggle — critical for the Mac-mini-as-home-server story

### 5. Packaging
- App icon: build the `.icns` from the existing brand icon set (`web/brand/icon-1024.png` down through 16, per [`BRAND.md`](../../docs/BRAND.md) §4 — `iconutil`)
- Developer ID codesigning + notarization, DMG build, CI script
- Auto-update via Tauri updater: stretch goal, not MVP-blocking

## Verification

- Unit: RAM-tier → model-recommendation logic (table-driven); protocol serde round-trips against examples from `docs/protocol.md`
- Integration: core crate against a local broker instance — pair, hello, scripted inference request, cancel, reconnect after broker restart
- Manual: sleep/wake behavior with the power-assertion toggle on and off; download resume on flaky network

## Exit criterion

Fresh Mac → install DMG → onboard in under 5 minutes → device shows online on the website → chat works from a phone on cellular (true NAT test) → survives client kill mid-stream with a clean error in the web UI.
