# Hearthscale inference client

**Owner: T-R3x3r for the greenfield trial** (solo build decided 2026-08-16,
`docs/mvp/10-inference-plane.md`, which also specifies the engine strategy
and the supervisor architecture). The inference plane as its own installable
app, fresh start (decided 2026-08-15, `docs/mvp/09-repo-structure.md`).

- **Rust core** — model catalog, download and lifecycle, hardware/backend
  selection, inference and streaming, residency/eviction for the tier
  bundles. The previous implementation (`client/core`, removed on this
  branch) is recoverable from git history as reference; its agent layer is
  not carried over (`docs/mvp/07-local-agent-rework.md`).
- **Tauri shell** — the small UI this app owns: tray/task-menu presence,
  onboarding, model/tier status. Tauri fits here because the backend really
  is Rust; the desktop app (`apps/desktop`) is Electron for the opposite
  reason.
- **Its own installer**, separate from the desktop app's.

It serves requesters exclusively through `packages/contract`: OpenAI-
compatible generation routes plus the first-party control API, over loopback
HTTP on the same machine or an iroh stream from a paired device. Same-machine
discovery uses a well-known local port/socket — never the directory service —
and no online sign-in gates local use (the offline guarantee,
`docs/mvp/08-product-vision.md`).

It never executes tools. A model emitting tool-call syntax is output format,
not authority.
