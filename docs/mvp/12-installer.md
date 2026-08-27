# The installer

Status: **direction decided 2026-08-16; not yet built.** Recorded so the
desktop-app work builds toward it rather than growing its own packaging.

## Decision

One **custom installer app for the whole product family**, not a generic
wizard and not one installer per product. It is a small program we write —
the window is entirely ours — rendered from `packages/ui` like every other
surface. T-R3x3r designs the flow when the work starts; until then this
document only fixes the shape:

- **One download, a choice inside.** The installer offers the desktop app,
  the inference client, or both. The common case (one machine that thinks
  and acts) installs both; the split cases (a GPU box serving a laptop, a
  laptop that only acts) install one.
- **Per-user install, no admin prompt**: apps into
  `%LOCALAPPDATA%\Programs\Hearthscale\{Desktop,Inference}`, data under
  `%LOCALAPPDATA%\Hearthscale\{desktop,inference}` (the shared-root layout
  the inference client already follows). One HKCU uninstall registry entry,
  Start-menu shortcuts, optional autostart. The same binary with
  `--uninstall` is the uninstaller — and it must never touch the data root
  (the old client's NSIS uninstaller lived inside the data folder; that
  mistake is not repeated).
- **Small download, streamed payload**: the installer fetches the selected
  apps with our own progress UI, then launches straight into first-run
  onboarding. Models keep downloading inside the inference client as today.

## The unified client (decided 2026-08-17)

The both-apps install is not just the common case — it is the **default
download, presented as one app**. 99% of people should never learn that a
desktop app and an inference client exist as separate things.

- **The desktop app supervises `hearthd`.** At startup it probes the
  well-known loopback port: a daemon already answering (a standalone
  inference install on the same machine) is used as-is; otherwise the app
  spawns the installed `hearthd` binary and owns its lifetime. One
  machine, one daemon, no configuration.
- **The inference dashboard becomes a workspace view** in the desktop app
  (models, grants, peers, endpoint id — today's shell surface). The Tauri
  shell remains only for inference-only installs. Both hosts render **one
  dashboard codebase** — the shell UI is extracted so nothing is written
  twice; it is already a pure client of the daemon's local API, so both
  hosts embed the same components unchanged.
- **`hearthd` is one artifact everywhere.** The unified install ships the
  identical binary the inference-only install gets. There is no unified
  fork of any code: the three offerings are **compositions assembled at
  release** — unified = desktop app + `hearthd` + embedded dashboard
  view; inference-only = `hearthd` + tray shell; desktop-only = the
  desktop app alone.
- **Interoperability is untouched**, because every piece is already a
  client of the same contract over loopback and iroh: a unified install
  serves paired devices exactly like a standalone inference client, and a
  desktop-only install pairs to a remote `hearthd` as today.
- **Closing the window does not stop serving** (decided 2026-08-17): the
  unified app keeps the daemon alive from the tray, so paired devices
  never lose their models because a window closed. Quitting from the tray
  is the deliberate full stop. Autostart defaults stay open for build
  time.

## The three levels (decided 2026-08-27)

The offerings, restated as **three levels of increasing technical
ability** — this extends the composition list above with the headless
tier. Everything stays interoperable (every piece is a client of the same
contract), and **every artifact is assembled automatically from this one
repo at release**; there are no per-SKU forks.

1. **Level 1 — the unified app, the 99% default.** Desktop app +
   `hearthd` in one installer, presented as one app. The inference
   dashboard opens from **an icon in the title bar's top row, beside
   settings**; the daemon always runs in the background regardless
   (tray keep-alive above). From here the machine can also become a
   server — pairing other devices works exactly as a standalone
   inference install would. Nothing about the unified shape changes;
   it is simply the default.
2. **Level 2 — the split pair.** A desktop-app-only download (the
   frontend **with the harness backend bundled**) for the machine you
   work at, and a standalone inference app for a machine that only
   serves models — possibly renamed **the server app** at release;
   naming open.
3. **Level 3 — headless pieces and the light frontend.** For running
   the product across machines: a headless inference install, a
   headless **harness backend** install (the standalone harness daemon
   from the three-machine split in
   [`10-inference-plane.md`](10-inference-plane.md) — this is its SKU),
   and a **frontend-only** desktop client so a light device carries
   nothing but the UI while harness and inference live on a server.
   These artifacts land with the inference-plane work, on its
   timeline — the SKU exists here so packaging builds toward it.

Levels 1 and 2 serve most people; level 3 is the enthusiast/server
tier the architecture already supports by construction.

## Blocked on

- **Code signing** (the only external dependency): unsigned installers hit
  the SmartScreen wall. Certificate or Azure Trusted Signing — an account
  and money decision, needed only when strangers download it.
- The design pass (T-R3x3r), when the work is scheduled.
- Payload hosting rides the bundle-hosting decision
  (`docs/mvp/10-inference-plane.md`): same Lightsail origin.
