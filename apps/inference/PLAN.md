# Inference client build plan

Approved 2026-08-16. Architecture: `docs/mvp/10-inference-plane.md`.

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

## Shape

Single Rust package `hearthd`, the supervisor daemon. Engines are pinned,
checksummed llama.cpp release binaries run as child processes — one per
resident model — never linked in. The Tauri shell comes after the endpoint
works; grants are managed by CLI until then.

- `contract.rs` mirrors `packages/contract` (source of truth for shared
  constants: contract version, loopback port, iroh ALPN).
- Loopback HTTP and iroh streams serve the identical router; a browser or a
  paired device speaks HTTP/1.1 inside an iroh bi-stream.
- Dev bundle manifest is embedded in the binary: two placeholder Qwen3
  models (4B chat, 0.6B utility). Placeholders, not tier decisions.
- Residency: auto-load on request, LRU-evict when the VRAM budget
  (probed VRAM minus reserve) would overflow.

## Slices

1. **Loopback**: probe → download engine + models → spawn `llama-server` →
   `/v1/chat/completions` streams; `/hello` answers with the contract
   version. Exit: curl streams a completion offline.
2. **Control plane**: multi-model, process-per-model, load/evict/status/
   downloads/health routes, residency arithmetic.
3. **iroh**: same router over iroh bi-streams; grants checked per
   connection; `hearthd hello|chat --node <id>` proves it from outside.
4. **Tauri shell** (later): tray, onboarding, status, grant approve/revoke.
5. **Bundle versioning** (later): centrally updated manifests, outdated
   answer per the contract.

## Pinned externals

- llama.cpp release `b10453`, `llama-b10453-bin-win-cuda-12.4-x64.zip` +
  `cudart-llama-bin-win-cuda-12.4-x64.zip`, sha256-verified.
- iroh `1` (n0 preset: public relays + discovery).
- Placeholder models: `Qwen/Qwen3-4B-GGUF` Q4_K_M, `Qwen/Qwen3-0.6B-GGUF`
  Q8_0, sha256-verified from Hugging Face.
