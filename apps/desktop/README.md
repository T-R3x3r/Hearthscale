# @hearthscale/desktop — the desktop client

The primary product surface: an Electron app. Its main process attaches to a
running platform daemon through the discovery file (`hearthp.json` plus an
`instanceId` check on `GET /hello`), otherwise spawns
`resources/hearthp/hearthp.mjs serve` on the Electron binary as Node and
supervises it (`src/main/daemon.ts`): a crash shows a bar in every window,
and only a person's Restart starts the child again. Each window holds one
attachment, registered by main with the bootstrap token from the keychain;
the renderer is a client of the session API over an IPC transport, so the
attachment token and the window's one event stream never reach a renderer.

It talks to an inference client — same machine or a paired device — only
through `@hearthscale/contract`. It never runs models itself.

General's **Start Server automatically** defaults on and persists in
`shared/server-startup.json`. `ServerApp` passes it to its owned shell at launch
and over the ownership pipe when it changes. Off leaves inference stopped after
shutdown or desktop relaunch; the title bar still opens the dashboard with its
Start Server action. Independent Server processes retain their own lifetime.

## Layout

```
src/
  main/                 Electron main process: the daemon supervisor, the
                        Server supervisor, the updater; windows, IPC
    platform/           everything OS-specific, behind one interface
      platform.ts         the interface every OS module implements
      windows/ macos/ linux/
  preload/              what the renderer may reach
  renderer/             the product UI (React, @hearthscale/ui components)
  shared/               appearance and theme loading, used by main and preload
```

## The resources tree

Everything the client reads from disk that is not its own bundle lives in one
tree: the design system's build, the daemon's bundle, the colourways, the
fonts, the icons and the inference programs.
`RESOURCES` in `src/main/index.ts` is `process.resourcesPath` in an installed
tree and `apps/desktop/resources` otherwise, and no path branches on its own.

```
pnpm --filter @hearthscale/desktop dev      a development run, from a fresh clone
node tools/release/stage-resources.mjs      add the inference programs to it
pnpm --filter @hearthscale/desktop package  the Windows installer, the whole list
```

`dev` fetches the Electron binary when it is missing (Electron 43 fetches it
on first use, which electron-vite never triggers), builds the design system
and the daemon's bundle, and runs `tools/release/link-resources.mjs`, which
links `hearthp` to the daemon's build: the bundle, its host scripts, its
data and the design system's build, which the view host's pages are read
from. Without the inference programs a development run attaches to a
Server already answering on port 7283. The staging script copies `hearthd`,
`Hearthscale Server.exe` and the engine catalogue out of the Cargo target
directory. Only the icons, the colourways, the fonts and the notices are
committed. `package` runs the release job's own step list and writes the
installer to `%LOCALAPPDATA%\hearthscale-package`.

## Realms

An app whose `contributes.main.kind` is `own`, and an app's own panel, draw
in a realm: a shell-owned `WebContentsView` on the app's storage partition
(`src/main/realms.ts`), under the Chromium sandbox, loading the daemon's
`/realm/<id>` document with `src/preload/realm.ts` as its only bridge. The
shell renderer draws an empty `RealmSlot` where the realm belongs and tells
main its bounds and whether a card covers it; main places the view, clips
it to the slot, and hides it under a card, which is also what takes its
input away. A guest's calls go through the same IPC channels as the
window's, attributed by its `webContents`; main holds a realm token minted
for it on the window's attachment (`POST /tokens`) and the guest never sees
it. The realm's appearance is the shell's, resolved in main and sent as
sheets and values.

## Rules

- **The renderer is identical on all three OSes.** Anything that differs per
  OS lives only under `src/main/platform/` behind `platform.ts`. Nothing
  outside that directory may branch on `process.platform`.
- **Every UI element starts from `@hearthscale/ui`** — no one-off elements
  outside the design system.
- The renderer renders what the daemon says and decides nothing on its
  own: every answer, every silence, comes from the daemon.

## Traps

- The main and preload bundles include every workspace dependency; Electron
  and the keychain, a native module, stay external
  (`electron.vite.config.ts`).
- `dependencies` names what the daemon's bundle resolves at run time and
  nothing the client itself imports beyond the keychain: electron-builder
  packs those packages with their own dependencies, and `asarUnpack` keeps
  every module outside the archive, where the daemon, plain Node, walks up
  from `app.asar.unpacked/hearthp` to find them.
- `HEARTHSCALE_SHOT` and `HEARTHSCALE_DRIVE` are verification hooks read by the
  main process; never set them in a build a user runs.
- electron-vite's `dev` rebuilds nothing in main on an edit: a change under
  `src/main/` or `src/preload/` needs the dev run started again.
- The main process's tool shell may carry `ELECTRON_RUN_AS_NODE`; a dev run
  started with it set is Node, not Electron, and shows no window.
- The preloads are CommonJS (`out/preload/*.cjs`): the realm's runs under
  the Chromium sandbox, which loads no ES module preload, and both are built
  by one config.
- A realm slot that unmounts and mounts again inside one frame drops and
  places its view again; a token minted for the dropped guest is left to
  the attachment it was minted on, which ends it.
- The owned Server's stdin must stay piped to the desktop. Closing that pipe
  on Quit, or losing it when the desktop crashes, stops the hidden Server.
  Ignoring stdin lets a hidden Server outlive its owner without a tray.

## Themes

The bundled themes are the folders under `resources/themes`, read-only, and
the runtime reads them and the user's themes folder without network access.
Cupertino is a community theme developed and released in
[T-R3x3r/hearthscale-cupertino](https://github.com/T-R3x3r/hearthscale-cupertino);
it is not bundled. A theme installs by extracting a release folder into
Appearance's Themes folder.

`shared/worn-appearance.ts` resolves the independent appearance axes;
`shared/font-faces.ts` renders a font set's faces.
