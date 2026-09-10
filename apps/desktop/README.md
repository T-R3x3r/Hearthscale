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

## The resources tree

Everything the client reads from disk that is not its own bundle lives in one
tree: the two host entries, the design system's build, the bundled apps, the
colourways, the fonts, the icons, the CLI bundle and the inference programs.
`RESOURCES` in `src/main/index.ts` is `process.resourcesPath` in an installed
tree and `apps/desktop/resources` otherwise, and no path branches on its own.

```
node tools/release/stage-resources.mjs     fill it for a development run
pnpm --filter @hearthscale/desktop package the Windows installer, the whole list
```

The staging script links `ui`, `bundled`, `host` and `hearthp` to what the
workspace builds, and copies `hearthd`, `Hearthscale Server.exe` and the engine
set — which it fetches and verifies against `engine-set.json` — out of the Cargo
target directory. Only the icons, the colourways, the fonts and the notices are
committed. `package` runs the release job's own step list and writes the
installer to `%LOCALAPPDATA%\hearthscale-package`.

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

## Themes

`dev`, `start`, `build`, and release staging run `tools/release/stage-themes.mjs`.
Its `themes.json` pins an HTTPS archive and SHA-256 for each external bundled
theme. The verified archive is cached in the OS temporary directory; a warm
build needs no download. A cold build needs access to its release URL. Runtime
reads installed resource folders and user themes without network access.

Cupertino is developed and released in
[T-R3x3r/hearthscale-cupertino](https://github.com/T-R3x3r/hearthscale-cupertino).
Do not edit its generated `resources/themes/cupertino` directory: publish a
release and update the pin. Authors can also install the same folder through
Appearance's Themes folder. Marketplace installation for themes is mapped in
launch plan 07, but is not implemented.

`shared/worn-appearance.ts` resolves the independent appearance axes for the
shell and app realms. `shared/realm-appearance.ts` carries the rendered theme,
colourway, font faces, glass factor, text size and zoom. Realm changes arrive
through the preload and preserve the app's DOM and local state.
