# @hearthscale/desktop — the desktop client

The primary product surface: an Electron app. Its main process attaches to a
running platform through the discovery file (`hearthp.json` plus an
`instanceId` check on `GET /hello`), otherwise starts `@hearthscale/platform`
in-process; the renderer is a client of the session API, reached with the
keychain token handed over IPC. Every app's UI runs in its own realm: a
`WebContentsView` per app (`src/main/realms.ts`), whose preload exposes the
app bridge and whose requests the main process stamps with the app — the
token never enters an app's document.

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
  main/                 Electron main process: platform supervisor; windows, IPC
    platform/           everything OS-specific, behind one interface
      platform.ts         the interface every OS module implements
      windows/ macos/ linux/
  preload/              what the renderer may reach
  renderer/             the product UI (React, @hearthscale/ui components)
  shared/               appearance and theme loading, used by main and preload
```

## The resources tree

Everything the client reads from disk that is not its own bundle lives in one
tree: the two host entries, the design system's build, the bundled apps, the
colourways, the fonts, the icons, the CLI bundle and the inference programs.
`RESOURCES` in `src/main/index.ts` is `process.resourcesPath` in an installed
tree and `apps/desktop/resources` otherwise, and no path branches on its own.

```
pnpm --filter @hearthscale/desktop dev      a development run, from a fresh clone
node tools/release/stage-resources.mjs      add the inference programs to it
pnpm --filter @hearthscale/desktop package  the Windows installer, the whole list
```

`dev` fetches the Electron binary when it is missing (Electron 43 fetches it
on first use, which electron-vite never triggers), builds the design system
and the Schedules page, and runs `tools/release/link-resources.mjs`, which
links `ui`, `bundled` and `host` to what the workspace builds. Without the
inference programs a development run attaches to a Server already answering
on port 7283. The staging script makes the same links, then copies `hearthd`,
`Hearthscale Server.exe` and the engine catalogue out of the Cargo target
directory; `pnpm --filter hearthp build` writes `hearthp`. Only the icons, the
colourways, the fonts and the notices are committed. `package` runs the
release job's own step list and writes the installer to
`%LOCALAPPDATA%\hearthscale-package`.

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
- An unpacked module resolves its own imports from the unpacked tree, so
  `asarUnpack` carries each native package **and its dependencies**; a
  dependency left inside the archive is missing at the first import.
- `app-host.cjs` is forked with Node's permission model over real paths, so it
  and the iroh worker ship outside the archive, in `resources\host\`, with
  `@number0/iroh` beside them in `resources\node_modules\`.
- The owned Server's stdin must stay piped to the desktop. Closing that pipe
  on Quit, or losing it when the desktop crashes, stops the hidden Server.
  Ignoring stdin lets a hidden Server outlive its owner without a tray.

## Themes

The bundled themes are the folders under `resources/themes`, read-only, and
the runtime reads them and the user's themes folder without network access.
Cupertino is a community theme developed and released in
[T-R3x3r/hearthscale-cupertino](https://github.com/T-R3x3r/hearthscale-cupertino);
it is not bundled. A theme installs from the Marketplace
(`src/main/theme-install.ts`) or by extracting a release folder into
Appearance's Themes folder.

`shared/worn-appearance.ts` resolves the independent appearance axes for the
shell and app realms. `shared/realm-appearance.ts` carries the rendered theme,
colourway, font faces, glass factor, text size and zoom. Realm changes arrive
through the preload and preserve the app's DOM and local state.
