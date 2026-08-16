# Inference client build plan

Approved 2026-08-16. Architecture: `docs/mvp/10-inference-plane.md`.

## Verified state (end of 2026-08-16)

Everything below ran on real hardware, not in tests:

- **Loopback**: streamed chat completions and OpenAI-shape image generation
  (`/v1/images/generations`, stable-diffusion.cpp per request) on the dev
  machine's RTX 3080; multi-model residency with LRU eviction against the
  10 GB budget; all control and `/local` routes.
- **iroh, two physical machines**: a laptop with only the static-CRT
  `hearthd.exe` dialed by endpoint id, was approved through the shell's
  consent dialog, and streamed chat through the desktop's GPU — on the same
  Wi-Fi and across networks (phone hotspot). Grant revocation closes the
  connection path. **Offline LAN (mDNS-only, no internet) is wired but not
  yet verified** — needs a router-uplink pull.
- **Shell**: window (onboarding with live download progress, dashboard,
  help dialog, account card), tray with live states, consent dialogs,
  clean shutdown, transparent five-stripe icon in taskbar and tray.
- **Device linking + directory** (`docs/mvp/11-device-linking.md`): full
  flow — start, browser approval on a real session, proof-checked
  completion, token issue, directory listing, unlink — verified against a
  local api + Postgres. The production api gains the routes at the next
  `main` deploy; until then the shell treats the api as unreachable, which
  is the normal unlinked state.

Still open, by decision not by gap: central bundle hosting (Lightsail
manifest URL), real tier bundles (models here are placeholders), macOS
build, the family installer (`docs/mvp/12-installer.md` — one custom
design-system installer for desktop app + inference client, user picks
what to install), onboarding window design pass.

## Ground rules

- **Simple wins.** Every piece gets the simplest implementation that serves
  the goal; re-check before building, not after.
- **No backwards compatibility, no graceful fallbacks.** Anything that no
  longer matches the main idea is deleted and replaced, not kept alongside.
- **No programmatic tests at this stage.** Verification is the real product,
  end to end, on the development machine.
- Comments describe the code they sit on, concisely, or do not exist.
- Everything commits to `feat/greenfield`; no merge to `main`, no PRs.
- Cargo builds must run with `CARGO_TARGET_DIR` outside Dropbox
  (`%LOCALAPPDATA%\hearthscale-target`) — Dropbox file locks corrupt
  in-repo target directories.
- After changing `shell/ui`, run the Vite build and **restart the shell**:
  debug builds serve the webview assets from `ui/dist` on disk at launch
  (release builds embed them). Icons compile into the binary either way —
  icon changes always need a cargo rebuild.

## Shape

A Cargo workspace: `hearthd/` is the supervisor as a library plus the CLI
binary; `shell/` is the Tauri app that embeds the same supervisor with a
tray (live model states, copy endpoint id, quit) and native consent
dialogs — an ungranted iroh peer holds its connection while the person at
the machine answers. Engines are pinned, checksummed llama.cpp release
binaries run as child processes — one per resident model — never linked in.

- `contract.rs` mirrors `packages/contract` (source of truth for shared
  constants: contract version, loopback port, iroh ALPN).
- Loopback HTTP and iroh streams serve the identical router; a browser or a
  paired device speaks HTTP/1.1 inside an iroh bi-stream.
- Dev bundle manifest is embedded in the binary: two placeholder Qwen3
  models (4B chat, 0.6B utility). Placeholders, not tier decisions.
- Residency: auto-load on request, LRU-evict when the VRAM budget
  (probed VRAM minus reserve) would overflow.

## Slices

1. **Loopback** — built and verified 2026-08-16: probe → download engine +
   models → spawn `llama-server` → `/v1/chat/completions` streams; `/hello`
   answers with the contract version.
2. **Control plane** — built and verified 2026-08-16: multi-model,
   process-per-model, load/evict/status/downloads/health routes, residency
   arithmetic.
3. **iroh** — built and verified 2026-08-16: same router over iroh
   bi-streams; grants enforced per connection (approve, revoke, reject all
   exercised); `hearthd hello|chat --node <id>` drives it from outside.
4. **Tauri shell** — built 2026-08-16: tray with live states, consent
   dialogs for ungranted peers, clean shutdown. Onboarding UI still open.
5. **Bundle versioning** — blocked on the hosting decision (where manifests
   and models are served from). The versioned manifest and the outdated
   handshake already exist.

Also blocked on open decisions, in scope for this app but not buildable
without guessing: image generation (per-tier image model choice is open),
embeddings placement (deferred to harness memory work), directory-service
registration (`apps/api` design), installer/autostart/signing (release
work).

## Pinned externals

- llama.cpp release `b10453`, `llama-b10453-bin-win-cuda-12.4-x64.zip` +
  `cudart-llama-bin-win-cuda-12.4-x64.zip`, sha256-verified.
- iroh `1` (n0 preset: public relays + discovery).
- Placeholder models: `Qwen/Qwen3-4B-GGUF` Q4_K_M, `Qwen/Qwen3-0.6B-GGUF`
  Q8_0, sha256-verified from Hugging Face.
