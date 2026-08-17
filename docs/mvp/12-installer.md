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

## Blocked on

- **Code signing** (the only external dependency): unsigned installers hit
  the SmartScreen wall. Certificate or Azure Trusted Signing — an account
  and money decision, needed only when strangers download it.
- The design pass (T-R3x3r), when the work is scheduled.
- Payload hosting rides the bundle-hosting decision
  (`docs/mvp/10-inference-plane.md`): same Lightsail origin.
