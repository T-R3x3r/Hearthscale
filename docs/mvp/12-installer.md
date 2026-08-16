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

## Blocked on

- **Code signing** (the only external dependency): unsigned installers hit
  the SmartScreen wall. Certificate or Azure Trusted Signing — an account
  and money decision, needed only when strangers download it.
- The design pass (T-R3x3r), when the work is scheduled.
- Payload hosting rides the bundle-hosting decision
  (`docs/mvp/10-inference-plane.md`): same Lightsail origin.
