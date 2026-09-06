# @hearthscale/desktop — the desktop client

The primary product surface: an Electron app. Its main process attaches to a
running platform through the discovery file (`hearthp.json` plus an
`instanceId` check on `GET /hello`), otherwise starts `@hearthscale/platform`
in-process; the renderer is a client of the session API, reached with the
keychain token handed over IPC. Every app's UI runs in its own realm: a
`WebContentsView` per app (`src/main/realms.ts`), whose preload exposes the
§7.4 bridge and whose requests the main process stamps with the app — the
token never enters an app's document. `docs/archive/PLATFORM.md` finishes the move:
the client reaches a platform on another machine over iroh with no renderer
change beyond the URL (Slice 6).

It talks to an inference client — same machine or a paired device — only
through `@hearthscale/contract`. It never runs models itself.

## Layout

```
src/
  main/                 Electron main process: platform supervisor; windows, IPC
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
- The renderer renders turn state and ask cards and never executes tools or
  answers consent on its own: every silence comes from a grant or the skip,
  decided on the platform.

## Traps

- The main and preload bundles include every workspace dependency; Electron
  and the packages in `dependencies` (`@napi-rs/keyring`, a native module)
  stay external (`electron.vite.config.ts`).
- `HEARTHSCALE_SHOT` and `HEARTHSCALE_DRIVE` are verification hooks read by the
  main process; never set them in a build a user runs.
