# @hearthscale/desktop — the desktop client

The primary product surface: an Electron app. Today it hosts the agent harness
(`@hearthscale/harness`) in its main process and renders the product UI from
`@hearthscale/ui`. `docs/PLATFORM.md` makes it a pure client of the `hearthp`
platform daemon: the harness leaves the main process (Slices 1–3), every app's
UI runs in its own realm (Slice 3), and the client reaches a platform on
another machine over iroh with no renderer change beyond the URL (Slice 6).

It talks to an inference client — same machine or a paired device — only
through `@hearthscale/contract`. It never runs models itself.

## Layout

```
src/
  main/                 Electron main process: today the harness host; windows, IPC
    platform/           everything OS-specific, behind one interface
      platform.ts         the interface every OS module implements
      windows/ macos/ linux/
  preload/              what the renderer may reach
  renderer/             the product UI (React, @hearthscale/ui components)
  shared/               appearance and theme loading, used by main and preload
```

## Rules

- **The renderer is identical on all three OSes.** Anything that differs per
  OS lives only under `src/main/platform/` behind `platform.ts`. Nothing
  outside that directory may branch on `process.platform`.
- **Every UI element starts from `@hearthscale/ui`** — no one-off elements
  outside the design system.
- The renderer renders turn state and consent cards and never executes tools
  itself; today it also holds the harness token and auto-answers consent for
  its "access level", both of which Slice 1 removes.

## Traps

- The main and preload bundles include every dependency; only Electron itself
  stays external (`electron.vite.config.ts`).
- `HEARTHSCALE_SHOT` and `HEARTHSCALE_DRIVE` are verification hooks read by the
  main process; never set them in a build a user runs.
