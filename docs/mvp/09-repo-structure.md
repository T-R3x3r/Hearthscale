# The greenfield restructure

Status: **executed 2026-08-15 on `feat/greenfield`.** This document records
the repository layout for the rebuild decided in
[`08-product-vision.md`](08-product-vision.md), the technology decisions that
came with it, and what was deleted. **This branch must not merge to `main`
until the webapp is rewired** — the deletions below take the deployed chat
product's backend with them, and a `main` push auto-deploys.

## Decisions made 2026-08-15

1. **The harness is written in TypeScript.** Survey result: pi, opencode,
   openwork, DeepSeek Harness, Claude Code and Gemini CLI are all TypeScript;
   Codex CLI (Rust), Crush (Go) and Aider/OpenHands (Python) are the
   minority. Starting skeleton: the shape of pi's `pi-agent-core` (MIT,
   minimal, extension-first). Architecture to study: DeepSeek Harness's
   everything-is-a-plugin design — the closest existing shape to
   Hearthscale's hot-swappable harness platform.
2. **The desktop app is Electron.** This resolves 07's Electron-versus-Tauri
   question, and the TypeScript harness is what resolved it: the harness is
   the desktop app's backend and needs a Node runtime. In Electron it runs
   natively in the main process; in Tauri it would need a Node sidecar behind
   a Rust shell — more moving parts for a smaller binary. Electron also
   renders one known Chromium on all three OSes, which a
   one-design-system-everywhere product wants.
3. **The inference client stays Rust and keeps Tauri** for its small UI
   (tray, onboarding, model status). Its backend genuinely is Rust, which is
   the case Tauri is right for. Two products, two installers.
4. **Per-OS code is structurally separated from day one.** The desktop app's
   renderer is identical on Windows, macOS and Linux; everything OS-specific
   lives under `src/main/platform/{windows,macos,linux}/` behind one
   interface, and nothing outside it may branch on `process.platform`.
5. **Every UI element starts from the design system.** `packages/ui` is the
   only source of UI components; the previous app drifted into one-off
   elements and the drift is not repeated. `.design-sync/` scaffolding stays
   for exactly this reason.
6. **Mobile is deferred**: `apps/mobile` is a README. Native Swift on iOS is
   the preferred direction, React Native the fallback; decided when the
   desktop harness has something worth controlling.
7. **All CI workflows are removed**, to be remade for this structure when
   there is something to build and release.

## Layout

```
apps/
  landing/      hearthscale.com — the marketing site (kept, now standalone)
  webapp/       app.hearthscale.com + admin console — frozen demo (kept;
                does not build until rewired to packages/contract)
  api/          accounts/auth today; shrinks toward the directory service
  desktop/      the Electron product app: harness host + UI (T-R3x3r)
  inference/    the Rust/Tauri inference client, fresh start (Andi)
  mobile/       README only; stack deferred
packages/
  ui/           the design system — sole source of UI components
  contract/     the inference contract: OpenAI-compatible generation types +
                first-party control types, versioned, changes loudly
  harness/      the TypeScript agent runtime consumed by apps/desktop
  db/           the Postgres layer behind apps/api
docs/           canon, plans, and docs/design/ (the relocated UI handoffs)
web/            brand assets and the original mockup (unchanged)
```

## Deleted on this branch

All recoverable from git history; none of it returns in place:

- **`client/`** — the entire Cargo workspace: the daemon, its agent layer
  (07's decided removal), and the old Tauri shell. The inference client
  restarts fresh in `apps/inference`.
- **`apps/broker`** — the WebSocket relay data path. Iroh replaces it; what
  survives of its role (account → device-key mapping) becomes the directory
  service inside `apps/api`.
- **`packages/protocol`** and **`packages/fake-device`** — the old wire
  protocol and its test double. `packages/contract` is the successor, with
  the §6.19 rule (never add required fields; break loudly) carried over.
- **`.github/workflows/`** — all four workflows (decision 7).
- **`apps/web`** — split into `apps/landing` (marketing, roadmap, its own
  Vite app) and `apps/webapp` (product + admin, frozen). The e2e suite went
  with the old stack.

## Known-broken, accepted on this branch

- `apps/webapp`'s chat pages import the deleted `@hearthscale/protocol` and
  speak the removed relay — frozen as reference until rewired.
- `apps/api` still contains relay-era code paths (device presence, chat
  persistence) that reference the old protocol; they are dead weight to prune
  when the directory service is designed.
- There is no CI. Nothing gates a push to this branch; the gate is the
  no-merge rule at the top of this document.
