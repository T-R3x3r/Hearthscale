# 10 — Distribution, updates, signing and performance

## State against the code — 2026-09-21

Built: slices 1, 4, 5, 6, 8, 12, 13 and the installer's set-up; slice 9 as a
`workflow_dispatch`-only `deploy.yml` with no `shippable` job (2026-09-14, a
push deploys nothing). Blocked: slice 7 (no signing account) and slice 11; the
macOS leg of slice 10 is out of `release.yml` since before v0.1.0. Partial:
slice 2's realm eviction and favicon cap have nothing left to act on, slice 3's
per-entry character cache is a tail measure. The install page carries none of
the platform lines slices 6, 12 and 13 hand to plan 11. The install layout
below still prints engines under `resources\inference\engines`, which the
2026-09-15 note reverses. In full in [`NOT-BUILT.md`](NOT-BUILT.md), "The register against the tree — 2026-09-21".

Date: 2026-09-06. Branch `feat/greenfield` at `0002c8d`. Owner: Simon.
This is a plan, not code. Nothing here is built.

---

## The ask

> signing up app, update flow automatically

> the app needs an auto updater flow ideally directly from GitHub and maybe even with a "nightly" pre release version with always gets the latest builds, here look at how T3 code does all of this as it seems work excellently, especially its update flow form within the app are great.

> performance improvements, less memory usage

---

## Where we stand

### Nothing packages, signs or updates

From `_research/codebase-desktop-shell.md` §9, verified again in the tree:

- `apps/desktop/package.json` has no `build` key, no `electron-builder`
  dependency, no `files`, `asar`, `nsis`, `mac` or `win` block. Its four
  scripts are `dev`, `build` (`electron-vite build`), `start`, `typecheck`.
- No `electron-builder.*` file exists outside `node_modules`. No
  `electron-updater`, no `autoUpdater` reference anywhere under version
  control.
- There is no `.github/` folder on this branch. `AGENTS.md:12-13`: **"There
  are no CI workflows. Nothing is checked automatically."**
- `apps/desktop/resources/` holds `icon.ico`, `icon.png`,
  `themes/{ember,moss,ocean}/` and `fonts/System/manifest.json`. Nothing else.

The main process resolves its bundled assets by climbing out of `out/main`
into the repository tree, so it only runs from a source checkout:

| Line                    | Path                                                              |
| ----------------------- | ----------------------------------------------------------------- |
| `main/index.ts:67`      | `join(import.meta.dirname,'..','..','..','..','bundled')`         |
| `main/index.ts:68`      | `join(…,'..','..','..','..','packages','ui','dist')`              |
| `main/index.ts:147-149` | `join(import.meta.dirname,'../../resources/themes')`, `.../fonts` |
| `main/index.ts:186`     | `join(import.meta.dirname,'../../resources/icon.png')`            |

`hearthp` is not a runnable program either: `apps/hearthp/bin/hearthscale.mjs`
spawns `tsx` over `src/cli.ts`, and its own comment says so — "the TypeScript
source runs through tsx until Slice 6 packages the daemon and the CLI as one
binary". `apps/hearthp/package.json` has no `build` script.

`hearthd` is never started by anything. `Shell.tsx:323` fetches
`http://127.0.0.1:7283/control/bundle` and assumes a daemon is already
listening; `grep -rn hearthd apps/desktop/src` returns nothing. The engine
itself is not in any payload: `apps/inference/hearthd/src/engine.rs:48,74`
installs `llama-server.exe` into an engine directory at runtime.

The repository is **private** (`T-R3x3r/Hearthscale`, `gh repo view` reports
`PRIVATE`). electron-updater's GitHub provider against a private repository
needs a token on every client, so the release feed cannot be this repository.

### The web pipeline lives on `main`, and this branch deleted it

`feat/greenfield` merges to `main` once the launch plan is built
(`AGENTS.md:8-9`), and `_research/codebase-main-deploy.md` §0 measured what
that merge is: `main` is an ancestor of this branch, so the merge is a
fast-forward of 229 commits and `main`'s tree becomes this tree. The branch
deleted `.github/workflows/`, the `Dockerfile`, `.dockerignore` and
`docker-compose.yml`, so on the day the merge lands **no workflow exists, no
run fails, and `hearthscale.com` keeps serving the pre-greenfield image built
on 2026-08-12** (digest §5). Restoring those files unchanged does not work
either — every line below was read from `main`:

- `Dockerfile:46` copies `apps/web/dist`, an app this branch deleted; the site
  is `apps/landing`.
- `ci.yml:62` installs Playwright for `@hearthscale/web`, and `pnpm test:e2e`
  is not a script on this branch.
- `.dockerignore:7` excludes `*.md`, which would empty the documentation tree
  plan 11 builds from `apps/landing/docs/*.md` and still build green.
- `deploy.yml:86-92`'s deny-list excludes `^client/` and `^apps/web/e2e/`,
  both gone, so after the merge every commit to `apps/desktop` would replace
  the whole Lightsail service.

What is sound and is not re-decided: the Lightsail container service
`hearthscale` in `eu-west-2` (`nano`, scale 1), Caddy as the public endpoint on
`:80`, the Cloudflare Tunnel, PlanetScale Postgres, the `/api/health` check and
the `production` environment with its secret names (digest §6).

### The client's own update surface is a dimmed row

`apps/desktop/src/renderer/src/shell/settings/pages/General.tsx` is fourteen
lines: a `SettingsTitle` and three `ToggleRow`s — "Launch at startup", "Start
minimized", "Automatic updates" — all `on={false} comingSoon`, writing nothing.
`docs/archive/DESKTOP.md` Slice 2 line 312 pins that state: **"The three General rows
(launch at login, start minimized, automatic updates) stay as `comingSoon` rows
with no state and no write."**

`GET /hello` does not carry a build. `packages/contract/src/platform.ts:533`
defines `PlatformHello` with `api`, `instanceId`, `identity`, `node`,
`inference`, `seq`, `catalogSeq`, `index`, `sandbox`, `running` — and no
`build`, although `docs/archive/PLATFORM.md` §3.3 says **"`GET /hello` carries `build` and
`api`; a client on another major gets a card naming the machine to update."**
That gap stays open after this plan and the reason is written out under
"Provides": with one installer, the client and the platform are always the same
build, so nothing at launch reads a `build` field and nothing draws the card.

### Canon, and where the shipped shape has already left it

From `_research/codebase-canon-digest.md` §10 and `docs/archive/PLATFORM.md` §1, §3.3,
§3.5, §14, §15:

- §1: **"Three programs, two downloads, and a headless install."** The desktop
  download is the client plus `hearthp`; the server-app download is `hearthd`
  plus its dashboard; the default download bundles both.
- §3.5: **"Programs install per user, with no admin prompt except the one
  elevated sandbox step (§9), to
  `%LOCALAPPDATA%\Programs\Hearthscale\{Client,Platform,Inference}`… Data roots
  are siblings under one `%LOCALAPPDATA%\Hearthscale\{client,platform,inference}`."**
- §3.5: **"One installer for the family, drawn from `packages/ui`: one HKCU
  uninstall entry and Start-menu shortcuts per program, the same binary with
  `--uninstall` as the uninstaller. An uninstaller never touches a data root…
  It names, on screen, the data it leaves behind and where it is."**
- §3.5: **"The payload is streamed from our own origin with our own progress
  UI; the three offerings are compositions assembled at release, never per-SKU
  forks: one version and one signed set."**
- §3.3: **"The desktop client updates the daemon it supervises. A headless
  install updates with `hearthscale update`. A planned restart drains turns
  first."** And: **"One shutdown path for `SIGINT`, `SIGTERM`, tray Quit,
  service stop and the update restart… stop accepting turns, drain running
  turns with a bound, run app disposers, kill app hosts and connector children,
  close the index, delete `hearthp.json`, exit."** And: **"Closing a window
  never stops serving; quitting from a tray is the deliberate full stop."**
- §14, blocked on a human: **"The Windows code-signing certificate — before the
  elevated installer step ships, because unsigned plus elevation is the worst
  possible first run."** and **"Signing identity: Individual, in the developer's
  own name, on both platforms, decided once for all four binaries and the
  installer."** The Apple identity **"expires 2027-02-01 and its private key
  cannot be reissued."**
- §15 rule 12: **"A development fallback hides a packaging defect: every release
  step runs against the installed artifact."** Rule 13: **"A packager's 'sign
  everything' is scoped to a list you may not be on: enumerate and verify the
  signed set inside the shipped bundle."** Rule 15: **"a signing-identity change
  is a tested migration, verified by installing two signed builds."**
- The chain that matters most: the Windows certificate gates the elevated
  installer step (§14), the elevated step gates sandbox enforcement (§13 Slice
  5), and §9 says **"Without enforcement there is no quiet tier and `bash` asks
  on every call, labelled 'unsandboxed'."** Signing is therefore not paperwork;
  it is the difference between a product that works quietly and one that
  interrupts every shell command.

Four shipped facts already contradict canon, and this plan has to settle each:

1. **The platform runs inside the Electron main process.** `main/index.ts:64`
   calls `startPlatform(...)` in process when the discovery file names no live
   daemon, so the session store, SQLite index, grant stores, connector
   supervisor and app supervisor all live in the client's heap and child tree.
   Canon §3.5 installs three programs.
2. **Closing the window stops serving.** `main/index.ts:135-139` races
   `conn.close()` against a 2000 ms timer on `window-all-closed`, then quits.
   Canon §3.3 says closing a window never stops serving. There is no tray.
3. **The client data root is `desktop`, not `client`.**
   `platform/windows/index.ts` gives `%LOCALAPPDATA%\Hearthscale\desktop`;
   `packages/platform/src/paths.ts:9` gives `…\Hearthscale\platform`. Canon §3.5
   names the first one `client`.
4. **There is no drain, and no "stop accepting turns".** §3.3's one shutdown
   path is written but unbuilt. `packages/platform/src/boot.ts:430-441` is the
   whole of `close()`: iroh close, engine-dialer close, `scheduler.close()`,
   `server.close()`, `apps.closeAll()`, `connectors.closeAll()`,
   `sandbox.close()`, `store.close()`, remove `hearthp.json`, release the lock.
   `server.close()` (`server.ts:1946-1949`) **aborts** every entry of the
   `active` turn map before closing the listener, and `apps.closeAll()`
   (`apps.ts:575-589`) gives each host a 2000 ms `dispose` call and then
   `child.kill()`. A grep for `drain` across `packages/platform/src` and
   `packages/agent/src` finds only an unrelated SSE queue splice. The order is
   also wrong for any UI that watches a drain: the HTTP server, and with it the
   event stream the renderer reads, dies before the app hosts stop.

The running-turn set already exists and already has a name: `active` in
`packages/platform/src/server.ts:187`, which `GET /hello` reports as `running`
(`server.ts:260`).

### The memory picture, from source

`_research/ext-electron-performance.md` §1 and `codebase-desktop-shell.md` §10
name five leaks and one hot loop, all from source, none guessed:

| #   | Defect                                                                                                                                                    | Where                                           |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 1   | Realms are created and never destroyed; `hide()` only calls `removeChildView`                                                                             | `main/realms.ts:117-146`, `173-179`             |
| 2   | Hidden headless browse windows are `show:false` **and** `backgroundThrottling:false`, unbounded, closed only by an explicit `hs:hb:close`                 | `main/index.ts:336-372`                         |
| 3   | Every right-panel tab stays mounted (`display:none`), so N tabs are N live guests                                                                         | `RightPanel.tsx:504-513`, `1069`, `1588`        |
| 4   | `Shell.memory` is never pruned; it keeps drafts, attachment paths and a whole `PanelState` for every session visited since launch, including deleted ones | `Shell.tsx:160`, written at `412-421`, `707`    |
| 5   | `hearthp` pins every session it opens: `loaded = new Map<string, Loaded>()`, deleted only on session delete                                               | `packages/agent/src/session/store.ts:49`        |
| 6   | `JSON.stringify(chatMessages).length` recomputed on every entry change — O(n²) allocation over a session                                                  | `ChatView.tsx:808`                              |
| 7   | `siteIcons.tsx`'s module-level `const cache = new Map<string, string \| null>()` keeps a favicon **data URL** per origin for the window's life, uncapped  | `apps/desktop/src/renderer/src/siteIcons.tsx:8` |

**Two claims in `codebase-desktop-shell.md` are wrong, and this plan does not
carry them forward.** The digest calls `PanelTab.icon` a favicon data URL and
"the largest per-entry cost" of `Shell.memory`; the code sets it from the
guest's `page-favicon-updated` event (`RightPanel.tsx:676-678`) and draws it as
`<img src={tab.icon}>` (`RightPanel.tsx:295-304`), so it is a short URL string.
The data URLs live in `siteIcons.tsx` (row 7), which the digest does not name.
The digest also reads `byId` as "the transcript twice"; it is
`new Map(entries.map((e) => [e.id, e]))` (`store.ts:520`), one Map slot per
entry holding the same object, and `pathTo` (`store.ts:569-579`) walks the
parent chain through it on every `leafPath()` call.

Smaller, also named: `faviconMisses` grows for the process lifetime
(`main/index.ts:275`); `pages/App.tsx:82` runs its own `setInterval(refreshConnectors, 2000)`
although `docs/archive/DESKTOP.md` Slice 4 asked for that poll to be lifted and shared; the
Windows caption hover polls the cursor every 60 ms while the pointer is near the
bar (`main/index.ts:474-495`), self-cancelling after 2 s.

Process count today, with three apps installed, two browser tabs, one file
preview and a model loaded: roughly **17 OS processes**. The digest's
conclusion is the one this plan takes: _"Hearthscale's memory curve is dominated
by the count of live renderers and Node forks, not by the shell's own JS.
Micro-optimising React before capping renderer count optimises the wrong term."_

The only performance canon is `docs/archive/PLATFORM.md` §16 Evidence. It carries no idle
memory row at all — no working set, no per-renderer figure, no floor. There is
nothing to regress against, and no comparison either: no reading of T3 Code,
Claude, Codex or LM Studio Bionic on this machine exists anywhere in the
repository, so "less memory usage" has neither a floor nor a bar.

---

## What we copy, and from whom

**Adopted as dependencies.** `electron-builder` 26.x and `electron-updater`
6.x, both MIT. Both are the default answer in 2026 and support GitHub Releases,
generic HTTP(S), S3, R2, Keygen and Bitbucket, so a later move off GitHub is a
config change, not a rewrite
(<https://www.electron.build/docs/features/auto-update/>). Windows target is
**NSIS**: Squirrel.Windows is deprecated and unsupported by electron-updater's
simplified auto-update, and MSIX is for the Microsoft Store, which does its own
updating (<https://www.electron.build/docs/win/>). macOS is `dmg` plus `zip`
and Linux is AppImage — each already that platform's electron-builder default,
and each with a first-class `electron-updater` path. On Windows the NSIS
package is the **payload**, not the surface: our own installer downloads it and
runs it silently, which the next section explains.

**Copied from `_research/ext-custom-installers.md`**, which surveyed how a
shipped product draws its own setup experience:

| Idea                                                                              | Where it is proven                                                                                                                                      | Why we take it                                                                                                                      |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| A small signed program with its own UI downloads the real payload and installs it | Firefox's stub installer, Steam, Spotify, JetBrains Toolbox                                                                                             | it is the only shape in the field that draws a designed setup; nobody achieves one by bending a toolkit's chrome                    |
| The installer's pages are our own HTML and CSS                                    | Firefox renders its stub GUI through an `IWebBrowser2` NSIS plugin, with the pages beside `stub.nsi`                                                    | `packages/ui` renders as written, with no second design vocabulary                                                                  |
| Run the package with `/S`, and `/D=` last and unquoted                            | `electron-updater`'s `NsisUpdater` spawns exactly `--updated /S --force-run /D=…`; NSIS documents the `/D=` rule                                        | our first install issues the same command every update issues for the life of the product, so there is one install path and not two |
| Resolve and verify the payload from `latest.yml` — file name, size, `sha512`      | the same updater path                                                                                                                                   | one origin, one manifest and one integrity check shared with the updater                                                            |
| Detect the WebView2 runtime and install it silently when absent                   | Microsoft's own distribution guidance: the `pv` value under `…\EdgeUpdate\Clients\{F3017226-…}`, then `MicrosoftEdgeWebview2Setup.exe /silent /install` | Windows 11 carries the runtime and most of Windows 10 does; the machine that lacks it is the one that must see our first screen     |
| A version-independent installer accumulates SmartScreen file-hash reputation      | Microsoft: reputation is per publisher **and** per file hash, and EV no longer bypasses either                                                          | a versioned package restarts its hash reputation every release; one unchanging file does not                                        |

**Rejected there, with the reason.** Velopack and Squirrel.Windows offer a
splash image and nothing else — Velopack says so in its own documentation and
points at MSI chrome for more. A WiX Burn managed bootstrapper draws WPF, which
can imitate our design and never share it. `nsis-web` has the mechanism we want
and stock chrome we do not, and `disableWebInstaller` defaults to `true` from
electron-builder v27. An **Electron** installer renders `packages/ui` perfectly
and costs 80-150 MB before it can say anything, which makes the user wait
through an unstyled browser download in order to see a styled screen about
downloading — the exact ordering the decision exists to fix.

**Copied from T3 Code** — the local clone at
`C:\Users\Bebob\AppData\Local\t3code-src`, the `pingdotgg/t3code` monorepo, MIT,
"Copyright (c) 2026 T3 Tools Inc.". Everything below was read out of that tree
by `_research/ext-t3-updater.md` and `_research/ext-electron-performance.md`.
Copied as **design**, written fresh in our own style — none of their code is
pasted, and none of their Effect plumbing comes with it:

| Idea                                                                                                 | Where in T3                                                           | Why we take it                                                           |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Build with `--publish never`, upload in a separate CI step                                           | `scripts/build-desktop-artifact.ts`; `softprops/action-gh-release@v3` | the build job never holds a release token                                |
| The publish block exists only so electron-builder writes a correct `app-update.yml` and `latest.yml` | same                                                                  | one source of truth for the feed                                         |
| `autoDownload=false` and `autoInstallOnAppQuit=false`; the user presses every button                 | `DesktopUpdates.ts`                                                   | this is what lets a drain run before the restart                         |
| One action mutex over check / download / install                                                     | `tryStartUpdateAction`                                                | the three actions can never interleave                                   |
| Pure reducers for the update state, effects kept outside                                             | `updates/updateMachine.ts`                                            | the whole state is one small file with no Electron in it                 |
| Throttle the download-progress IPC to each 10 % step                                                 | `shouldBroadcastDownloadProgress`                                     | a progress bar must not be a message storm                               |
| Release `before-quit-for-update` from any quit guard                                                 | `DesktopLifecycle.ts`                                                 | without it, macOS never relaunches after an update                       |
| A mock update server plus an env flag that swaps the feed to `{provider:'generic'}`                  | `scripts/mock-update-server.ts`, `T3CODE_DESKTOP_MOCK_UPDATES=1`      | the only way to verify the flow by hand without cutting a public release |
| One publisher concurrency group, `cancel-in-progress: false`                                         | `.github/workflows/release.yml`                                       | a running publisher is never cancelled                                   |
| Scope `backgroundThrottling:false` to a consumer, never as a permanent setting                       | `preview/Manager.ts:654-666`                                          | the exact fix for our headless windows                                   |
| Sample process metrics **only while a consumer is subscribed**                                       | `DesktopTelemetryPublisher.ts:198`                                    | a metrics poll that always runs is itself a battery bug                  |
| `workingSetSize * 1024` for bytes; `getAppMetrics` reports kilobytes                                 | `DesktopTelemetryPublisher.ts:258-262`                                | the unit trap, in writing                                                |

**Explicitly not copied from T3, and why each is theirs and not ours:**

- Effect and its tagged errors; the Rust `resource-monitor` sidecar (their
  `native/resource-monitor`, `sysinfo`, 1160 lines); the release-note laundering
  module (`updates/releaseNotes.ts`); the arm64-on-Intel warning and
  `setDisableDifferentialDownload`; the multi-architecture `latest-mac.yml`
  merge script; the AUR package; npm dist-tags; PR-preview builds; staged
  rollouts (`stagingPercentage`).
- **The whole nightly apparatus** — the `-nightly.<YYYYMMDD>.<run>` version
  resolver, the channel regex, the offer guard that discards an off-channel
  version, the one-check `allowDowngrade` window, the second concurrency group
  and the "skip when nothing changed" job. Hearthscale ships one release
  channel, so every one of them would be machinery with no second channel to
  separate.
- **The `app-update.yml` `provider:` probe** (`DesktopUpdates.parseAppUpdateYml`).
  T3 needs it because its `-pr.N.M` preview builds are packaged with **no**
  publish block at all, so a shipped T3 build really can have no feed. Every
  build this plan ships carries `publish`, so no shipped build can lack a
  `provider:` key, and `!app.isPackaged` already covers a developer's own
  `pnpm package`. A branch for a case no shipped build reaches is the dead code
  rule 2 forbids.
- **Boot the window `backgroundThrottling: false`, then unthrottle on first
  reveal** (`DesktopWindow.ts:364-370`, `731-737`). T3's precondition is that
  its window boots `show: false`, and Chromium throttles a hidden renderer so
  first paint stalls. Hearthscale's shell window is created **visible**
  (`main/index.ts:180-203` has no `show: false`, and the file has no
  `ready-to-show` handler at all — the only `show: false` is the headless
  window at line 343). A visible window is not throttled, and
  `backgroundThrottling` already defaults to `true`, so the override would
  exist only to be undone. It also saves no memory, which is the ask.
- **The sidebar update pill and its toast.** Replaced by the title-bar mark
  decided below, which is permanent chrome only while there is something to
  press.

**Verified vs inferred.** Every T3 file, line and behaviour above was read out
of the clone by the two digests. The 2026 vendor facts — Azure Trusted Signing
at **$9.99/month** Basic (5,000 signatures), individual eligibility with a
government photo ID and a selfie check, the possible Entra ID P2 snag on the
role assignment; the Apple Developer Program at **$99/year** with `notarytool`
(altool retired 2023-11-01); OV certificates at ~$200-300/year plus a hardware
token; EV no longer bypassing SmartScreen since 2024 — come from vendor pages
checked in September 2026 and **must be re-checked at purchase time**, not
taken from this document.

**Copied from `_research/ext-sandbox-mac-linux.md` §7-§9** for the two new
platforms: the `mac` block and its two Electron entitlements, the `afterSign`
pass over every Mach-O in `Contents/Resources`, the App Store Connect API key
as the CI notarisation credential, AppImage as electron-builder's Linux
default, `AppImageUpdater`'s dependence on the `APPIMAGE` environment variable,
the libfuse2 and `chrome-sandbox` first-run traps, and the runner rates that
make the macOS leg about ten times the Linux one. Linux has no code signing and
expects none.

**Signature verification is not a formality.** On Windows electron-updater
compares the downloaded installer's Authenticode subject against the
`publisherName` baked into `app-update.yml` at build time. A missing
`publisherName` historically **skipped verification silently**; it now warns,
and electron-builder v28 will fail closed. The 2020 Doyensec bypass (shell
injection through a crafted filename in that check) is why this path gets a
line in the release checklist rather than a shrug.

---

## Design

### The launch downloads: one version, one signed set

**Decision.** Launch ships **a client download per platform and a Hearthscale
Server download per platform**, every one of them of the same version, from one
workflow run:

| Platform                                      | What a user downloads                                                                                                      | What it installs                                                                                                     |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Windows x64                                   | `Hearthscale-Setup-x64.exe` — our own installer surface, a few megabytes, and the same file at every version               | `Hearthscale-<version>-x64.exe`, the NSIS package, per user                                                          |
| macOS arm64                                   | `Hearthscale-<version>-arm64.dmg`                                                                                          | drag to Applications; `-arm64-mac.zip` is the update payload                                                         |
| Linux x64                                     | `Hearthscale-<version>-x86_64.AppImage`                                                                                    | nothing: the file is the program                                                                                     |
| Hearthscale Server, Windows x64               | `Hearthscale-Server-Setup-x64.exe` — the same bootstrapper, over its own two-step list, and the same file at every version | `Hearthscale-Server-<version>-x64.exe`, the Tauri bundler's NSIS package, per user                                   |
| Hearthscale Server, macOS arm64 and Linux x64 | `Hearthscale-Server-<version>-arm64.dmg`, `-x86_64.AppImage`                                                               | the Tauri shell — the dashboard and `hearthd` in one program — with the engine set and `catalog.json`, and no client |

Each client artefact carries the Electron client, `hearthp` bundled into the
same tree, the Tauri Server program with `hearthd` under it, that platform's
default engine set and `catalog.json`, the bundled apps, `packages/ui/dist` and
the shipped colourways and fonts. Each server artefact is Tauri's own bundle — NSIS on
Windows, DMG on macOS, AppImage on Linux, the same three shapes as the client;
on Windows that bundle is a payload behind our own surface, exactly as the
client's NSIS package is.

Three platforms at launch, decided 2026-09-05. The premise that ruled the other
two out was that their sandbox providers report `none` (`docs/archive/PLATFORM.md` §13 Slice
5), so every shell command would ask; plan 05 builds both providers over
`@anthropic-ai/sandbox-runtime`, so the quiet tier exists on all three
(`_research/ext-sandbox-mac-linux.md` §4). Nothing else about the client is new
work: the data roots for both already exist, at
`packages/platform/src/paths.ts:9-23` and
`apps/desktop/src/main/platform/{macos,linux}/index.ts`.

**macOS and Linux are built now and verified later, decided 2026-09-06.**
GitHub's runners build, sign, notarise and staple both without a Mac or a Linux
desktop in the room (`_research/ext-sandbox-mac-linux.md` §9.2), and every
non-Windows slice below is therefore `[agent]`. What a runner cannot do is
watch Gatekeeper's first launch, watch a Metal engine load a model, watch an
AppImage start on a stock desktop or watch an update relaunch by itself — so
each of those slices names two things: what is checked **here**, under WSL2, in
the Hyper-V Ubuntu 24.04 guest Windows 11 Pro already provides, or on the
runner; and what Simon checks on the real machine afterwards. The one half that
cannot be built blind is macOS signing and notarisation, which needs the Apple
Developer ID before the first release run — `docs/archive/PLATFORM.md` §14 records an
identity expiring 2027-02-01 whose private key cannot be reissued, so the
signing directory is backed up and the membership is checked before anything
else. A platform whose slice is built but not yet seen on hardware is named on
the download page as what it is when it ships, and Simon's pass is what makes
it a shipped platform.

**Which surface answers a knock, decided 2026-09-06.** Every download that
carries an engine carries the Server window, so one surface answers on every
machine with a screen: the Server app's own popup
(`apps/inference/shell/src/main.rs:107-124`), whether it was installed alone or
started hidden by the client. The deferred headless install has no window, and
there the pending knock prints in `hearthd`'s terminal output — an interactive
prompt where a TTY is attached, `hearthd grant <endpointId>` otherwise
(`apps/inference/hearthd/src/main.rs:72-76`). Nothing is granted without an
answer — a knock nobody answers leaves that device reading "has not approved"
for ever, and no timeout, no default and no first-run choice turns it into a
grant. Plan 01 owns the route and the record and plan 03 the words; what this
plan owns is that no download ships without one of those two surfaces. The launch build binds no iroh accept
listener (below), so the first knock any of them draws arrives with the plan
that builds one.

**Deleted and replaced.** `docs/archive/PLATFORM.md` §3.5's three program folders under
`%LOCALAPPDATA%\Programs\Hearthscale\{Client,Platform,Inference}` and the same
binary with `--uninstall` as the uninstaller. What survives from §3.5 and stays
binding: per-user install with no admin prompt except the one elevated sandbox
step; one HKCU uninstall entry; **the uninstaller never touches a data root and
names on screen the data it leaves behind and where it is**; one version and
one signed set for the whole family; and — restored on 2026-09-06, against this
plan's own first reading — "one installer for the family, drawn from
`packages/ui`" and "the payload is streamed from our own origin with our own
progress UI". The next section is that installer.

Install layout, on Windows:

```
%LOCALAPPDATA%\Programs\Hearthscale\
  Hearthscale.exe                 the client (and the Node that runs everything else)
  hearthscale.cmd                 the CLI shim, on the user PATH
  resources\app.asar              main, preload, renderer
  resources\app.asar.unpacked\    @napi-rs/keyring*, @anthropic-ai/sandbox-runtime, @number0/iroh*
  resources\host\app-host.cjs     forked per app; outside the archive (see below)
  resources\host\iroh-endpoint.cjs  the dialer's worker, named by irohWorkerPath
  resources\ui\                   packages/ui/dist
  resources\bundled\              the browser, and the schedules plugin
  resources\themes\  resources\fonts\
  resources\THIRD-PARTY-NOTICES.md    the notices plan 06 slice 1 writes
  resources\icon.ico  resources\icon.png    the window, the tray and the shortcuts
  resources\inference\Hearthscale Server.exe   the Server program: its window, its knock popup and `hearthd` under it
  resources\inference\hearthd.exe
  resources\inference\catalog.json          the curated set of this release
  resources\inference\engines\<engine>-<build>-win-x64-vulkan\
%LOCALAPPDATA%\Hearthscale\{desktop,platform,inference}\   data roots, never touched by uninstall
```

macOS and Linux carry the same `resources` tree — inside
`Hearthscale.app/Contents/Resources` and inside the AppImage's mount — and
`process.resourcesPath` resolves all three. `main/index.ts:67-68`, `147-149`
and `186` change from four-directory climbs into the repository to
`process.resourcesPath` joins.

**`bundled/` carries the browser and the schedules plugin, and not Ash.** Ash
is installed from the marketplace during onboarding, so `bundled/chat` is
deleted by the plan that owns it (04) and the installer never carried it. The
payload therefore shrinks by one app, and a first run has one enabled app fewer
than the shell shows today.

**`app-host.cjs` must live outside `app.asar`, and the reason is the permission
model, not the bundler.** `apps.ts:605-623` forks each app host with
`execArgv = ['--permission', '--allow-fs-read=<hostPath>',
'--allow-fs-read=<record.dir>', …]`. Node's permission model checks real files
on disk; a path inside `app.asar` is served by Electron's fs patch over the
archive, and a read of `…\app.asar\host\app-host.cjs` needs read permission on
`…\app.asar` itself, which no allow-flag in that list grants. The `?asset`
import at `main/index.ts:33` therefore is not enough by itself: the packed
`app-host.cjs` goes to `resources\host\` through `extraResources`, and
`appHostPath` resolves there, so every path in `execArgv` is a real path. The
same rule holds for `record.dir` and `dataDir`, which are already in the data
root and therefore already real. **"Enable an app in the installed build and
confirm its host forks" is the first line of Slice 4's verification**, because
this failure looks like "every enabled app is silently broken" and nothing else
in the release script reaches it first.

`@napi-rs/keyring` (with the platform package `@napi-rs/keyring-win32-x64-msvc`
pnpm places beside it), `@anthropic-ai/sandbox-runtime` and `@number0/iroh` go
in `asarUnpack` as globs, `**/node_modules/@napi-rs/keyring*/**`,
`**/node_modules/@anthropic-ai/sandbox-runtime/**` and
`**/node_modules/@number0/iroh*/**` — all three carry binaries, and the sandbox
helper resolves its vendored `srt-win.exe` relative to its own `node_modules`
location. They are the three externals of the main bundle
(`electron.vite.config.ts`); `iroh-endpoint.cjs` goes to `resources\host\`
beside `app-host.cjs` through `extraResources`, and `main/index.ts` passes its
resolved path as `irohWorkerPath`. Everything else in `@hearthscale/platform`
and `@hearthscale/agent` is bundled by electron-vite, and the session index is
`node:sqlite` (`index-db.ts:9`), which is part of the runtime and needs no
native module.

**Note (2026-09-07): `node-pty` is the fourth.** Plan 06's terminal added
`**/node_modules/node-pty/**` to `asarUnpack` in the same change as the
dependency, made `node-pty` an external of the main bundle, and declared it in
`apps/desktop`'s own dependencies so electron-builder collects it beside the
other three. The glob covers the whole package because the module loads its
binary from `prebuilds/<platform>-<arch>/` and, on Windows, `conpty.dll` and
`OpenConsole.exe` from `build/Release/conpty/`. There is no published Linux
prebuild, so the machine that builds the AppImage compiles `pty.node` at
install time and needs a compiler and Python.

**The workspace gains a root `.npmrc` with `node-linker=hoisted`.** There is no
`.npmrc` today, so pnpm uses the isolated linker and
`apps/desktop/node_modules/@napi-rs/keyring` is a symlink into the store;
electron-builder collects `node_modules` by walking real directories, and a
symlinked layout is the classic cause of a packaged app that starts and then
fails at the first keychain or sandbox call. Hoisting is one line and removes
the class. What else changes: one flat `node_modules` at the repository root,
one `pnpm install` after the change, and the loss of pnpm's phantom-dependency
guard — a package can then import something it does not declare, which nothing
in this repository checks automatically.

The installer adds the install directory to `HKCU\Environment\Path`, removes it
on uninstall, and **broadcasts `WM_SETTINGCHANGE` with `"Environment"`** from
the NSIS script, so `hearthscale doctor` and `hearthscale logs` — the one
diagnostics path canon allows (§3.4) — resolve in a shell opened after the
install. A shell that was already open keeps its inherited environment; that is
Windows, not a defect, and the signing slice verifies both cases so the
difference is known rather than discovered. **Neither a macOS app bundle nor an
AppImage writes a PATH entry**, and neither may without asking for a directory
it does not own, so on those two platforms `hearthscale` is the shim inside the
installed tree and `/docs/install/` prints the one `ln -s` line that puts it on
PATH for a user who wants it. Plan 11 owns that page.

**The engine set and the dashboard ship in the installer, reconciling plan 01.**
Plan 01 decides that the installer carries the platform's default engine set
"because a first run must work offline", and assigns that installer to this
plan. From plan 01's engine table: Windows x64 takes llama.cpp Vulkan (35 MB)
and `sd-cli` Vulkan (39 MB); macOS arm64 takes llama.cpp Metal (11 MB) and
`sd-cli` macOS arm64 (50 MB); Linux x64 takes llama.cpp Vulkan (34 MB) and
`sd-cli` Vulkan (46 MB) — each on top of an Electron payload of roughly 120 MB.
**No transcription engine is in any of them**, because dictation is not a
launch feature and plan 01 ships no transcription runtime. They land in
`resources\inference\`, not in a program folder of their own, because the
three-folder layout is deleted above; `engines.json` records `root: "bundle"` for
them — plan 01's field — and the bundle root resolves to
`<resourcesPath>/inference/engines`, while only the optional CUDA and ROCm packs
carry `root: "data"`. Only the optional CUDA and ROCm packs a
user chooses land in the data root, exactly as plan 01 decides. Because the set
is versioned with the release and replaced whole, an update never re-downloads
it; the blockmap delta on a patch release is the changed engine files only, and
the engines change rarely, so the usual patch delta stays a few tens of
megabytes.

**One dashboard renderer, one host, in both downloads** (decided 2026-09-06).
The dashboard is the only surface with Discover (plan 01 slice 7), so without it
an installed product has no way to obtain a model at all. Its renderer is
`apps/inference/shell/ui`, and its host is the Tauri Server program in every
install: the client download carries that program in `resources/inference/`, the
client draws no dashboard window of its own, and its title bar's CPU button shows
the Server window instead. **Hearthscale Server is
the Tauri 2 shell at `apps/inference/shell`, decided 2026-09-06**: it links
`hearthd` as a library and runs the daemon in its own process
(`shell/Cargo.toml`, `shell/src/main.rs:35`), it already owns a tray
(`main.rs:65`), and closing its window already leaves the daemon serving
(`main.rs:87`) — §3.3's rule, built. So the server download is **one binary** of
a few megabytes over the platform's own webview, plus `catalog.json` and the
engine set, and the client download is the only place an Electron runtime is
installed. One renderer, one host, one version across every leg, as §3.5
requires; plan 01 owns the renderer and the shell.

**What the shell gains, so the two windows are one design.** An undecorated
window — `decorations: false`, where `tauri.conf.json` declares a decorated
window today and names no `decorations` key — with a drag region over the header
the dashboard already draws (`ui/src/App.tsx:295-307`), the lockup at its left,
and our own caption buttons from the glyphs `packages/ui` already exports
(`shell-icons.tsx:296-346`); the tree wrapped in `.hs-shell`
(`packages/ui/src/theme.css:128`), the token set that _is_ the client's glass
frame; and the machine-shared appearance load it already performs
(`ui/src/main.tsx:21`), unchanged. On Windows both windows are Chromium —
Electron one side, WebView2 the other — so they match closely; on macOS and
Linux the shell's webview is WebKit, whose text smoothing and scrollbars differ
slightly, and slices 10 and 12 read that difference on the real machine rather
than assume it away.

### The Windows installer is our own surface, and the NSIS package is its payload

**Decision, 2026-09-06.** On Windows the file a user downloads is a small
signed program of ours. It opens in our design about a second after the double
click, starts the payload download at once, walks the user through the first
onboarding steps while the bytes arrive, verifies what arrived, runs it
silently, starts the installed client and exits. It is not NSIS chrome with a
different bitmap: it draws `packages/ui`, which restores `docs/archive/PLATFORM.md` §2 rule
13's installer and §3.5's "the payload is streamed from our own origin with our
own progress UI". The steps it shows are designed together with the client's
onboarding as one flow, which is plan 12's.

Its mechanics are the updater's own
(`_research/ext-custom-installers.md` §3.5):

```
1. resolve   read latest.yml from the releases repository: file name, size, sha512
2. download  with a progress line that is never the subject of the screen
3. verify    sha512 against the manifest, the same check electron-updater makes
4. install   run the package with /S, and /D=<path> last and unquoted if a
             path was chosen
5. hand over start the installed client, hold the window until the client's
             first window is up so the desktop is never bare, then exit
```

_2026-09-15:_ the run grew a set-up between the install and the hand over,
and a folder card before it. The window opens on the install folder, with the
system folder dialog behind a press; the forward press starts the run. After
step 4 the installer starts the Server the package holds, `--no-tray` and under
the same stdin lease the client uses, watches it fetch this machine's default
engines (plan 01, 2026-09-15), reads `GET /local/host`, `GET /local/engines`
and `GET /control/models` into one receipt card — the graphics device, the
tier, the tier's models and the pack the device's make earns — and downloads
what the card agreed to through `POST /local/engines/install`,
`POST /local/engines/select` and `POST /local/models/pull`, watching the rows.
It then closes the lease, waits for the Server to exit, and hands over as step
5 says. The steps are drawn as three run cards, "Installing", "This computer"
and "Setting up", each a title over a gold bar and the list of what it does.
`OPEN-QUESTIONS.md`, "The installer surveys the machine and offers the tier".

**This is not a second install path.** `electron-updater` spawns the same
package with the same flags on every update for the life of the product, and
checks its Authenticode signature against `app-update.yml`'s `publisherName`
first. The install layout above, the HKCU uninstall entry, the Start-menu
shortcuts, the PATH entry and the `WM_SETTINGCHANGE` broadcast are NSIS
sections, and `/S` runs every one of them. Under `/S` the package does not
launch the app, which is why step 5 is ours: the installer chooses the moment
its own window gives way.

**WebView2 is a prerequisite, not a fallback.** The installer's window is a
WebView2 window. Windows 11 carries the runtime and most Windows 10
machines do; where the registry probe finds none, the installer runs
Microsoft's 2 MB `MicrosoftEdgeWebview2Setup.exe /silent /install` first. That
is one short unstyled moment on a small minority of machines, with one outcome
and no branch in the flow.

**Nothing is handed over.** Plan 12's rule is that every step asks the product
what is true rather than remembering that the user pressed something, and the
only fact written is that a first run has been seen. Across this boundary that
means the installer writes nothing at all: the client's flow opens at the first
step whose live state is not yet true, and the sandbox step reads as done
because `sandboxSetup()` is idempotent and its status is in `GET /hello`. The
installer passes the client one argument on the launch it performs, and that
argument is a hint for the window it opens, never a fact about the user. A
machine that loses power mid-install resumes correctly because nothing was
remembered.

**A Tauri window draws it, decided 2026-09-06.** Four to eight megabytes, and
its renderer is built exactly as `apps/inference/shell/ui` is — Vite,
`@hearthscale/ui`, one HTML entry — so `packages/ui` renders as written and
there is no second design vocabulary to keep in step. Slice 6 opens with the
`+crt-static` single-file experiment on a Windows machine carrying no Visual
C++ redistributable, because a bootstrapper that needs a redistributable is not
a bootstrapper; Firefox's NSIS-plus-embedded-browser shape is the named second
choice if that one file does not open, and only one shape is ever built. The
Windows release leg already runs `cargo` for `hearthd` and `cargo tauri build`
for Hearthscale Server, so **the bootstrapper and the server shell share one
toolchain and one bundler**: the installer adds a crate to a build that has
both, not a toolchain to the build, and a Tauri release trap found on one leg is
found for both.

`apps/installer` is a **third workspace root** and the tree's second Tauri
program after the server shell: its own Cargo workspace, built
with `CARGO_TARGET_DIR` outside the repository by the same house rule as
`apps/inference`, with `apps/installer/ui` added to `pnpm-workspace.yaml:14`
beside `apps/inference/shell/ui` as its only pnpm member. `AGENTS.md:147-149`
says two workspaces today, and slice 6 is where that sentence names three.

**macOS keeps the DMG and Linux keeps the AppImage, decided 2026-09-06.** A
macOS downloader `.app` is a distributed application in its own right — its own
Developer ID signature, its own notarisation, its own stapling — which doubles
the macOS signing surface on the platform with the least verification; an
AppImage has no install step to decorate at all. On both, the first pixel
Hearthscale draws is the client's first window and the whole flow runs there.
So the flow is **one step list with two entry points**: on Windows the
bootstrapper draws its first steps while the payload arrives and the client
continues at the first step whose live state is not yet true; on macOS and
Linux the client draws the same steps from the first one. Plan 12 owns the
client's list, and no step's copy branches per platform.

**The Hearthscale Server download runs the same bootstrapper, decided
2026-09-06.** On Windows the server's file is `Hearthscale-Server-Setup-x64.exe`
— the program slice 6 builds, built a second time from the same crate against a
second manifest and a second step list, so one product installed twice on one
machine has one look rather than ours and the bundler's. Nothing in the
mechanics forks: the same resolve, download, `sha512` check, silent run and hand
over, reading `server.yml` instead of `latest.yml` and running the Tauri
bundler's NSIS package instead of electron-builder's. **Its list is two steps** —
where it installs, and one line naming what the machine lends and what can reach
it: its models and its compute, reachable only by a device approved in the
window this download installs, which is the surface decided above. There is no
account step, no model step and no app step, because a server has no client to
run them in. Plan 12 owns the words of both lists. On macOS and Linux the server
keeps the DMG and the AppImage, for the same two reasons the client does.

**One button, and the package is documented rather than offered.** The download
page offers the client's installer and nothing else; Hearthscale Server is its
own row and offers its own. `/docs/install/` names the versioned NSIS package
behind each for the rare machine that cannot run a bootstrapper — proxy-blocked,
or offline with the file carried in by hand — which is a documentation line, not
a second product surface, and it keeps two files accumulating the SmartScreen
hash reputation a versioned package restarts every release.

### The platform stays in the client process, and a tray keeps it serving

**Decision.** `hearthp` continues to run inside the Electron main process
(`main/index.ts:64`), and the client gains a **tray icon** whose menu is "Open
Hearthscale" and "Quit Hearthscale". `window-all-closed` no longer quits; the
2000 ms race at `main/index.ts:135-139` is deleted.

**One tray per installed download, decided 2026-09-06.** The combined install
contains the Server program, so the rule is carried by an argument rather than by
absence: the Server app started by the client runs with `--no-tray` and shows
none, and the client's single tray — "Open Hearthscale", "Quit Hearthscale" —
stops the client, the platform, the Server app and the engine in the drain order
below. A **Hearthscale Server** download installed alone runs with no argument,
owns its own tray and labels it "Quit Hearthscale Server". That tray is the Tauri
shell's own, which exists (`apps/inference/shell/src/main.rs:65`) and whose menu
reads "Open Hearthscale" and "Quit" today (`main.rs:59-61`), so the work is that
label, the product name and the `--no-tray` argument, and nothing else.

Reasoning: the split into a separate daemon process costs one Node process
floor (~35-45 MB) against an explicit "less memory usage" goal, and buys
nothing the launch needs — the update path is identical either way, and the
seam already exists in code, because `connectPlatform()` attaches to a live
daemon whenever the discovery file names one. What canon actually requires and
the code does not do is that **closing a window never stops serving**; a tray
delivers that without a second process. A headless install, which is the one
deployment that genuinely needs the split, is deferred.

So the shipped product is two programs in **one installed tree**: the client,
which hosts the platform; and the Server app, which draws the dashboard and holds
`hearthd`. The client still
attaches to a live daemon that `hearthp.json` names — that is how a daemon
started by hand on a development machine is used — but the installed product
carries no separate `hearthp` program to spawn. The split deployment survives
for the headless install, which is deferred.

**The launch build accepts nothing and dials, and this is stated rather than
implied.** `main/index.ts:73` starts the platform with `iroh: false`, and plan
03 keeps it that way: the shipped build **binds a dialer that advertises no
ALPN and accepts nothing**. So §6.5 pairing and paired remote surfaces are not
in the product these installers carry — but plan 03's E7 dials a paired remote
engine and publishes to `dns.iroh.link`, which is the whole of "a second
computer serves models".

**`@number0/iroh` is therefore in the payload.** A dialer needs the same N-API
binary an acceptor does, so `@number0/iroh` and its prebuilt binary ship
unpacked from the asar, `packages/platform/host/iroh-endpoint.cjs` ships in the
resources tree, and `IrohDialer` is given an **explicit `workerPath`** from
that tree — the worker path otherwise defaults to a file resolved relative to
the platform **source** (`packages/platform/src/iroh.ts:63-78`), which a bundler
moves. Plan 03 slice 6 adds the three entries that make this work in the source
tree (`apps/desktop/package.json`, the rollup external, and the `?asset`
import); this plan's slice 4 proves the packaged installer carries them.

### Local Server automatic startup and an independent dashboard lifetime

**Decided 2026-09-20.** General settings has **Start Server automatically**,
enabled by default. It starts the local Server with the desktop and restarts
it after shutdown while the desktop owns it. Turning it off leaves a running
Server alone, but disables automatic starts and restarts. The preference is
stored with the client's machine-wide settings and takes effect immediately.
Turning it on starts a stopped local Server. An independent Server remains
independent of the desktop's lifetime.

The Server window's **Shutdown server** stops inference and its listeners,
without closing the dashboard. Its bottom-left action then becomes **Start
Server**; both use Remix `shut-down-line`. The desktop's Server button opens
this dashboard even when inference is stopped. Closing the window hides it;
the standalone tray's Quit still exits the Server application. Starting again
reloads the saved library and settings. Each embedded daemon owns a separate
async runtime, which is dropped after engine shutdown so listeners, streams
and background tasks cannot survive into the next start.

The desktop ownership pipe carries the automatic-start preference as JSON
lines. Its EOF still stops the owned Server application. Process crash
restarts retain the bounded backoff below only when automatic startup is on.
This decision replaces full application exit for dashboard `/local/quit` and
unconditional startup/restart in the following lifecycle decisions.

### `hearthd` is supervised by the Server app, which the client starts

**Decided 2026-09-06.** Every install carries the Tauri Server app of slice 13.
At boot the client probes `GET http://127.0.0.1:7283/control/health`
(`server.rs:24`); if nothing answers it launches
`resources/inference/Hearthscale Server.exe --no-tray` with no window and owns
that child, and the engine is supervised by the same program on every machine.
The client never spawns `hearthd` itself. Without it an installed product has no
models.

**`hearthd`'s `/hello` is not this probe.** `server.rs:20` registers `/hello`
as `post(hello)` taking a `HelloRequest { contractVersion }` — the inference
contract handshake a dialling peer sends (`client.rs:105`), unrelated to
`hearthp`'s `GET /hello` and to `PlatformHello`. A GET on it answers 405, so
probing it would spawn a second `hearthd` over a live one at every boot.

**The written restart policy** §3.3 demands of every supervised process:

| Event                                                                                                    | What the client does                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/control/health` answers 200 at boot                                                                    | attach; own nothing; never spawn                                                                                                                            |
| the port answers, but not as `hearthd` (no `/control/health`, or a body that is not the health document) | a named error in the log and on the Providers page's **This device** row — "port 7283 is held by another program" — and no launch, ever                     |
| the port is silent                                                                                       | launch the Server executable with `--no-tray` and no window, own the child                                                                                  |
| an owned child exits on its own                                                                          | restart with backoff 1 s, 2 s, 4 s, 8 s, 16 s, capped at five restarts in ten minutes                                                                       |
| the cap is reached                                                                                       | stop restarting; the Providers page's **This device** row shows the last exit code and the last line `hearthd` wrote, and a Retry button clears the counter |
| shutdown, when this process owns it                                                                      | close the child's ownership pipe, wait up to 5 s for the process to exit, then kill                                                                         |

The row is plan 02's (`02-cloud-subscriptions-model-picker.md`, the Providers
page's **This device** section: model count and status); this plan adds the
supervision state to it — the named port-conflict error, the last exit code, the
last line `hearthd` wrote and a Retry that clears the restart counter — and 02-5
keeps them when it reshapes the page in phase 10.

Graceful shutdown rather than a kill because `hearthd` owns its own engine
children — `Engine::kill` at `engine.rs:150` and its `Drop` at `158` stop
`llama-server` — and a hard kill of the parent orphans a `llama-server` holding
the GPU. Both the restart policy and the stop sequence are in Slice 4's
verification.

### A hidden Server belongs to the desktop process that launched it

**Decided 2026-09-10.** A `--no-tray` Server receives an explicit stdin pipe
from its desktop owner. The desktop keeps the write end open for that child's
lifetime and closes it after draining on Quit. EOF or an error at the read end
also detects an owner that crashed or was killed. The Server finishes startup,
then uses its ordinary engine-and-daemon shutdown path and exits. It allows
five seconds for that shutdown before exiting with an error. A standalone
Server has no ownership pipe and retains its own tray and lifetime.

This replaces the desktop's authenticated HTTP quit request with the ownership
pipe for its own child; `/local/quit` remains the dashboard and CLI command.
An already running independent Server is still attached to without ownership.
The desktop registers its exit listener before closing the pipe and bounds
the whole wait to five seconds. A hidden Server cannot survive its owner and
be mistaken for an independent Server on the next desktop launch.

**Verified 2026-09-10, Windows installed build.** Simon chose Quit from the
desktop tray. The desktop logged a completed drain and engine stop, the
inference log recorded shutdown, and process inspection found no remaining
desktop, Server or engine. Forced desktop termination, independent-Server
attachment and the other platforms remain in `NOT-BUILT.md`.

Model files are **not** in the installer: the model bundle is downloaded from
the dashboard's Discover, so a patch release stays a small delta and the
blockmap keeps helping. The engine binaries **are** in the installer, which is
what plan 01's "a first run must work offline" requires.

_2026-09-15:_ the engine binaries left the installer too. The daemon fetches
them on first boot, and the installer's set-up watches that fetch and then
offers the tier's models (plan 01, 2026-09-15).

_2026-09-20:_ plan 01's **Server model controls and downloadable runtimes**
adds runtime release discovery independent of the application release. The
bundled engine set remains the first-run recommendation. Optional builds are
fetched from their upstream releases, checked against published SHA-256 digests,
and kept in versioned installed manifests. App updates do not delete installed
builds or silently change the user's selected runtime. Speech adapters are
downloaded through the same mechanism; no speech binary is bundled.

### The feed is a public releases repository on GitHub

**Decision.** Source stays private. A second, **public** repository —
`T-R3x3r/hearthscale-releases`, holding no source, only releases — carries every
artefact and manifest. `publish` in the electron-builder config is
`{ provider: 'github', owner: 'T-R3x3r', repo: 'hearthscale-releases',
releaseType: 'release' }`, and the build always runs `--publish never`; a
separate workflow step uploads with `softprops/action-gh-release@v3` using a
fine-grained PAT scoped to `contents:write` on the releases repository only.

Reasoning: the GitHub provider against a private repository would require
shipping a token to every client. A generic provider behind R2 is the
alternative and stays available as a one-line config change if hosting ever
moves.

The payload is therefore a GitHub release asset, streamed from one origin by
both readers of `latest.yml`: our installer on the first install, and
electron-updater on every update afterwards. The progress UI is ours in the
first case and `download-progress` rendered in the client in the second.

**And the download endpoints go with it.** Moving the payload to a release
asset makes `apps/api`'s download routes pointless, so rule 2 deletes them in
the same change rather than leaving them to rot: `apps/api/src/routes/downloads.ts`,
its `app.use('/api', downloadsRouter)` at `app.ts:52`, `config.clientDmgPath`
and `config.clientWindowsExePath`, and the sign-in branch of
`apps/landing/src/download.ts` — `useDownloadHref` returns `appHomeHref()` to
signed-out visitors, which is exactly the session gate a public release asset
removes, and the download is public. `download.ts` becomes the public release
URLs, with `landingOs()` choosing between the three. It lands with the first
real release, so the button never points at a page that has no asset.

_2026-09-14:_ The rewrite landed before the first release, with the merge to
`main`: the button links the feed's `latest` asset for the visitor's platform,
Linux included, and answers GitHub's 404 until the first release run publishes
it. Decided in `OPEN-QUESTIONS.md`, **The waitlist is deleted**.

**The asset-name contract the download page consumes**, so a page and a
workflow cannot drift:

```
releases/latest/download/Hearthscale-Setup-x64.exe          the Windows installer
releases/latest/download/Hearthscale-arm64.dmg              macOS
releases/latest/download/Hearthscale-x86_64.AppImage        Linux
releases/latest/download/Hearthscale-Server-Setup-x64.exe   the same installer, the server's list
releases/latest/download/Hearthscale-Server-arm64.dmg       the server, macOS
releases/latest/download/Hearthscale-Server-x86_64.AppImage the server, Linux
releases/latest/download/latest.yml                         read by the installer and by the updater
releases/latest/download/server.yml                         read by the server's installer, by nothing else
releases/download/v<version>/Hearthscale-<version>-x64.exe  the NSIS package the installer runs
releases/download/v<version>/Hearthscale-Server-<version>-x64.exe  the package the server's installer runs
```

— electron-builder's `artifactName` carries the version for every versioned
client asset, and the release step renames each server bundle from what Tauri's
bundler wrote to the name above. The macOS and Linux assets are uploaded a
second time under the unversioned name, so the page needs no API call and no
version string. **The two Windows installers are the exception that matters**:
each is unversioned all the way down, rebuilt only when the installer itself
changes, so every download in the product's life accumulates on two file hashes
instead of restarting on a new one each release, and their packages keep only
the versioned name. `latest.yml` is electron-builder's; `server.yml` is written
by the release job in the same four keys — `version`, `path`, `sha512`, `size` —
because Tauri's bundler writes no manifest.

### One release channel, and one version scheme

**Decision.** One channel. Versions are `x.y.z`, tagged `v<version>` in the
private repository, and the feed is `latest.yml` with `latest-mac.yml` and
`latest-linux.yml` beside it — the three files electron-builder writes for one
default channel, one per platform. **There is no Nightly at launch**: no
channel setting, no channel chips, no channel key in stored preferences, no
version regex and no offer guard.

Nightly waits because the retrofit is cheap and nothing needs it yet:
electron-builder writes `latest.yml` for the default channel and
`<channel>.yml` for any other, so adding one later adds one manifest file and
renames nothing already published. The research digest recommends the same
(`_research/ext-t3-updater.md:682` — "Start with one channel. Add `nightly`
only when someone other than Simon is running builds"). It returns with a
trigger (Deferred).

### The update state, and where it lives

**Decision.** One module in the main process, `apps/desktop/src/main/updates.ts`,
holding a pure reducer over one state object and a thin effect layer over
`electron-updater`'s `autoUpdater`. The renderer never imports
`electron-updater`.

```ts
type UpdateStatus =
  | 'disabled'
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'installing'
  | 'error';

interface UpdateState {
  status: UpdateStatus;
  currentVersion: string; // app.getVersion()
  availableVersion: string | null;
  downloadedVersion: string | null;
  percent: number | null;
  checkedAt: string | null; // ISO
  message: string | null; // the human error text
  /** Turns still running while the install drains, or null when no drain
   *  is in progress. Pushed as the drain proceeds. */
  draining: number | null;
}
```

`'installing'` and `draining` exist because the install sequence below has a
visible phase between the press and the relaunch, and a state that cannot say
"a drain is running, three turns to go" cannot draw the line the General page
is told to draw.

Reducers, all `(state, …) => state`, all in one file with no Electron import:

- `onCheckStart` → `checking`, keeping `downloadedVersion` and pinning
  `percent: 100` when something is already on disk, so a routine poll never
  wipes an offer the user has seen.
- `onCheckFailure` → back to `downloaded` with `message: null` when a download
  is on disk (a network blip must not hide a ready install); otherwise `error`
  with the human error text.
- `onUpdateAvailable` → `available`, unless the version equals
  `downloadedVersion`, in which case `downloaded` at 100.
- `onNoUpdate` → `downloaded` if something is on disk, else `up-to-date`.
- `onDownloadStart` / `onDownloadProgress` / `onDownloadComplete` /
  `onDownloadFailure` (→ `available` when a version is still known, else
  `error`).
- `onInstallStart` → `installing`, `draining: <the running count>`;
  `onDrainProgress(n)` → `draining: n`; `onInstallFailure` → back to
  `downloaded` with `draining: null`, which is the state `hs:update:install`
  resolves with.

One mutex, `let busy: 'check' | 'download' | 'install' | null`;
an action that arrives while `busy` is set is ignored. The renderer never sends
an invalid action because it derives the single available action from the
status, so no `accepted`/`completed` wrapper is needed.

**One disabled reason, not a ladder:**

```
!app.isPackaged  ->  'Updates run in an installed build.'
```

T3's other two rungs are not copied, and the reasons are in "What we copy"
above: every build this plan ships carries a `publish` block, so no shipped
build can lack a `provider:` key, and a `HEARTHSCALE_NO_UPDATES` variable would
be set by nothing — the "Check for updates automatically" toggle already stops
every automatic call, and every manual call is a press.

Policy: `setAutoDownload(false)`, `setAutoInstallOnAppQuit(false)`. One check
**15 seconds after start**, then every **6 hours**, and only while "Check for
updates automatically" is on. With the toggle off the product makes no update
network call at all. Progress is pushed to the renderer only when
`floor(percent/10)` changes, at 100, or on a status change.

**The toggle ships on.** A product that ships with updates off is a product
whose first security fix never arrives, and the installed build is the only
thing the user can see the version of. What the check carries is one HTTPS GET
of `latest.yml` from the releases repository: no identifier, no account, no
body, and nothing about the machine beyond what any HTTPS request carries. §1's
"Nothing leaves the machine unless the user made it so" is about the user's
data and §3.4's "No telemetry, ever" is about measurement; neither is a promise
of zero network. The General page shows the toggle on the first visit and the
row above it says when the last check ran, so the behaviour is visible rather
than hidden.

IPC (`hs:update:*`), all `invoke` except the push:

| Channel              | Kind   | Answer                                                                                                     |
| -------------------- | ------ | ---------------------------------------------------------------------------------------------------------- |
| `hs:update:state`    | invoke | `UpdateState`                                                                                              |
| `hs:update:check`    | invoke | `UpdateState`                                                                                              |
| `hs:update:download` | invoke | `UpdateState`                                                                                              |
| `hs:update:install`  | invoke | resolves with `UpdateState` when the install could not start; otherwise the app quits and nothing resolves |
| `hs:update:auto`     | invoke | `UpdateState` (starts or stops the poll)                                                                   |
| `hs:update:changed`  | send   | `UpdateState`, on every transition                                                                         |

Storage: `<shared>/updates.json`, beside `appearance.json` and
`keybindings.json`, which is where machine-wide client preferences live. It
holds one key, `{ auto?: boolean }`, written by the toggle and by nothing else;
with the key absent the poll runs, which is the shipped default.

**Hearthscale Server carries no in-app updater, decided 2026-09-06.**
`electron-updater` is the client's and does not reach a Tauri program, and
Tauri's own updater is a second mechanism with a second signing key and a second
manifest — two update paths for one version, against a plan whose whole shape is
one signed set. So the server is replaced by running the current installer over
it; its dashboard already prints the version it is running
(`apps/inference/shell/ui/src/App.tsx:304-306`), and `/docs/install/` says how
to replace it in one line. An in-app updater for it returns with a trigger
(Deferred).

### The install sequence drains first

**Decision.** Installing is a shutdown, not a kill. The sequence, in the main
process:

**The drain does not exist and this plan builds it.** §3.3's one shutdown path
is written in canon and absent from the code (see "Where we stand", fact 4).
`packages/platform/src/boot.ts` gains a two-phase close, and it is the platform
that owns the bound, not the client — one timer, in the process that knows what
is running, rather than two nested timeouts racing across an IPC boundary:

```
close({ drainMs = 30_000, onDraining }) :
  1. stopAccepting()
       every route that starts work refuses with a named error, 'shutting-down':
       POST /session/:id/turn, /session/:id/steer, the scheduler's runScheduled,
       and every app-initiated tool call. Reads keep answering.
       scheduler.close() moves here, so no schedule fires mid-drain.
  2. drain
       await the `active` map (server.ts:187 — the same set GET /hello reports
       as `running`) to empty, or drainMs, whichever comes first.
       onDraining(active.size) on every change, so the client can draw it.
       The HTTP server and its SSE stream stay up through this phase.
  3. teardown, in the existing order minus what moved:
       iroh close, engineDialer close, server.close()  <- aborts whatever the
       bound left running, which is now the only abort, apps.closeAll(),
       connectors.closeAll(), sandbox.close(), store.close(),
       rm hearthp.json, lock.release()
  returns { drained: boolean, stillRunning: number }
```

`server.close()` keeps its `for (const turn of active.values())
turn.controller.abort()` (`server.ts:1948`), which after phase 2 fires only for
turns that outlived the bound; today it is the first thing that happens and it
is why nothing drains. `scheduler.close()` moves out of phase 3 into phase 1
because a schedule that fires during the drain would add a turn to the set the
drain is waiting on.

`stillRunning` is what the client logs in one named line, so "the bound cut two
turns" is a fact in the log rather than an inference.

The install sequence, in the main process:

```
1. status must be 'downloaded'; the press is the title bar's restart mark or
   the General page's Restart button, which are the same action
2. the renderer shows a ShellConfirm:
     "Hearthscale restarts to install <v>."
     "Running turns finish first, up to 30 seconds. Scheduled turns do not run
      while Hearthscale restarts."
3. onInstallStart -> status 'installing'; mark quitting; the tray's quit guard
   stands down
4. platform.close({ drainMs: 30_000, onDraining: n => push draining: n })
   -> the General page shows "Finishing N turns…" from `draining`, which the
      SSE stream and the HTTP server are still alive to deliver
   -> one log line on return: drained, or the count the bound cut
5. POST http://127.0.0.1:7283/local/quit if this process owns hearthd; wait up
   to 5 s for the child to exit, then kill
6. realms.closeAll(); every headless window destroyed; the tray destroyed;
   win.destroy()
7. autoUpdater.quitAndInstall({ isSilent: true, isForceRunAfter: true })
```

There is no second timer in the client: `UPDATE_DRAIN_MS` is one constant, and
it lives where the drain does.

`app.on('before-quit-for-update')` releases the tray's quit guard. Without it
the guard cancels `before-quit` and the updater's remaining quit/install/relaunch
sequence never runs — the failure is silent, and worst on macOS.

The same `close()` serves the tray's Quit, so §3.3's "one shutdown path for
`SIGINT`, `SIGTERM`, tray Quit, service stop and the update restart" is one
path in code and not only in prose. This is the one place this plan is
deliberately better than T3, which shows a confirm and warns that running tasks
will be interrupted.

### The surface: the title bar acts, the General page settles

**Decision.** The update surface is **one mark in the title bar**, left of
Help, plus a section on the General settings page.

**The title bar.** `TitleBar.tsx:168-176` draws Help, Profile and Settings as
`UtilityButton`s. A fourth `UtilityButton` sits **left of Help** and exists
only while there is something to press:

| Status             | Mark                                                              | The press does                  |
| ------------------ | ----------------------------------------------------------------- | ------------------------------- |
| `available`        | `download-2-fill`, in `--accent`                                  | starts the download             |
| `downloading`      | `progress-<n>-fill`, in `--accent`, the frame chosen by `percent` | nothing; it is a readout        |
| `downloaded`       | `refresh-fill`, in `--accent`                                     | raises the restart confirmation |
| every other status | no button at all                                                  | —                               |

`ShellConfirm` draws the confirmation, and confirming runs the install sequence
above. The mark is the whole announcement: no pill, no toast, no banner, and no
permanent chrome, because the button is absent whenever nothing is offered.

**The accent colour is deliberate here.** The rule that a mark is never drawn
in the accent colour governs the session status glyph, whose accent would
compete with live state; an update mark that is not accented is a mark nobody
sees, and this one appears only when it has something to say.

That is **three icon roles** in `packages/ui/src/shell-icons.tsx` — the offer,
the ring and the restart — written as `remix('role', 'name')` calls that
`packages/ui/scripts/remix-icons.mjs` turns into `remix-paths.ts` entries, plus
three rows in `.design-sync/config.json`. The ring's role draws one of
`progress-1-fill` … `progress-8-fill` by `percent`, so the generated table
gains ten names, all of them present in remixicon 4.9.1. Eight frames means the
ring moves in eighths — coarser than the 10 % progress IPC, which costs nothing
and is why no ring is drawn by hand.

**The General page** keeps what a mark cannot say — the current version, a
manual check, when the last one ran, and the toggle — built from `packages/ui`
components that already exist: `SettingsSection`, `InfoRow`, `SettingsButton`,
`ToggleRow`.

```
Updates                                                   (SettingsSection)
  Hearthscale 0.1.0                    [ Check now ]      InfoRow, value = SettingsButton
      Checked 4 minutes ago                               the sub line, and it is data
  Update available · 0.1.1             [ Download ]       shown only in 'available'
  Downloading                          47%                shown only in 'downloading'
  Ready to install · 0.1.1             [ Restart ]        shown only in 'downloaded'
  Finishing 2 turns…                                      shown only in 'installing',
                                                          from `draining`; the count falls
  Check for updates automatically      [ toggle ]         ToggleRow, real state
```

The settings copy rule binds it: a row shows a second line only when that line
is data, never an explanation. "Checked 4 minutes ago" and "0.1.1" are data,
and no row here needs an explanation.

**No in-app release notes at launch.** The `available` row's version text is a
link that opens
`https://github.com/T-R3x3r/hearthscale-releases/releases/tag/v<version>`
through the preload's existing `openExternal` member. That page is the release
the workflow created in the releases repository, and its notes are the body the
workflow writes — not GitHub's generated notes, which would be empty because
the releases repository holds no source. This deletes T3's whole laundering
module. Notes return with a trigger (Deferred).

The General page's third `comingSoon` row is replaced by this section, and it
is renamed: "Automatic updates" becomes **"Check for updates automatically"**,
because the product never downloads or installs on its own and the old label
would be a lie. "Launch at startup" and "Start minimized" stay `comingSoon` —
autostart defaults are open in §14 and belong to the onboarding plan.

**The Server mark, decided 2026-09-06.** A fourth `UtilityButton` sits left of
Help in the client's title bar and is always present: the `server` role, Remix
`cpu-line`, at the title bar's optical size beside Help 20, Profile 18.5 and
Settings 18. Pressing it launches the installed Server executable with `--show`;
Tauri's single-instance plugin forwards the argument to the hidden copy the
client already started, which shows and focuses its window, so nothing starts a
second copy. The update mark of the table above sits left of the Server mark
whenever it is visible. Plan 08 owns the button's place and its size and plan 09
the role; this plan owns the launch-and-forward mechanism.

### Signing

**Decision.** Both identities are **Individual, in Simon's own name**, matching
§14's "Signing identity: Individual, in the developer's own name, on both
platforms". Both accounts are bought.

**Windows: Azure Trusted Signing.** `win.azureSignOptions` with the publisher
name, endpoint, certificate profile, code-signing account and the
`AZURE_TENANT_ID` / `AZURE_CLIENT_ID` / `AZURE_CLIENT_SECRET` service-principal
triple in repository secrets; SHA256 file and timestamp digests;
`http://timestamp.acs.microsoft.com`. No hardware token, no certificate file in
CI, ~$9.99/month. Enrolment needs a government photo ID and a selfie check, and
the role assignment has a reported Entra ID P2 licence snag worth expecting.

`win.publisherName` is set **explicitly** to the certificate subject and the
release checklist verifies it landed in the packaged `resources/app-update.yml`,
so update signature verification is on and stays on when electron-builder v28
makes it fail closed.

**macOS: Apple Developer Program, $99/year.** §14 already records an Apple
signing identity in this project, expiring **2027-02-01**, whose private key
cannot be reissued — so the first macOS step is establishing whether that
membership is current and that key still exists, not buying one blind, and the
signing directory is backed up before anything else. What the build needs is a
Developer ID Application certificate (not Apple Distribution, which is App
Store only), exported as a `.p12` in repository secrets, and an App Store
Connect API key
(`APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`, `APPLE_TEAM_ID`) as
the notarisation credential, which is the shape meant for CI. `mac.target` is
**`dmg` and `zip`** — Squirrel.Mac cannot read a DMG, so the ZIP is the update
payload even though users install from the DMG. `hardenedRuntime: true`,
`notarize: true`, and two entitlements as the Electron minimum:
`com.apple.security.cs.allow-jit` and
`com.apple.security.cs.allow-unsigned-executable-memory`. App Sandbox is not
enabled: it is a Mac App Store fence and it would break `hearthd` and the
engines. `disable-library-validation` is tried both ways in the slice and kept
only if the re-signed third-party `.node` files still refuse to load.

**On macOS, signing is a prerequisite of the updater, not a polish item.**
Squirrel.Mac verifies the downloaded bundle's signature against the running
app's before it swaps them, so an unsigned macOS build cannot update itself at
all. There is also no reputation curve: a notarised Developer ID build is
trusted from the first download, and stapling makes the check work offline.

**Linux: nothing is signed, and nothing expects it.** AppImage carries no code
signature; electron-builder's `allowUnverifiedLinuxPackages` is a `deb`/`rpm`
concern and is one more reason not to be tempted by those targets.

**No graceful fallback.** The release workflow **fails** when signing secrets
are absent. T3's "sign if the secrets happen to be there" is exactly the
fallback branch rule 3 forbids for a shipped path. A local
`pnpm --filter @hearthscale/desktop package` builds unsigned by design: that is
a developer build, not a release, and it never reaches the feed because
uploading is a separate step.

**The non-Electron binaries are signed by an explicit pass, not by hope.**
electron-builder signs the Electron executable and what it packs; `hearthd` and
the engine binaries arrive through `extraResources` and are outside that
guarantee — which is precisely §15 rule 13's "a packager's 'sign everything' is
scoped to a list you may not be on". So on Windows an `afterPack` hook runs
before the NSIS target is built and signs every `.exe` and `.dll` under
`resources\bin\` and `resources\inference\engines\` with the same Trusted
Signing credentials the app is signed with. **The Tauri outputs — both
installer binaries and the Hearthscale Server bundle — are signed by those same
credentials in their own runs**, because none of them passes through
electron-builder at all:
Tauri's bundler invokes a signing command over each binary before it packages
them, and on macOS it signs with the same Developer ID identity and notarises
with the same App Store Connect API key. The two installers are the files a
Windows user double-clicks and the ones SmartScreen reads, so they are the first
lines of the signed-set enumeration and the server package is the next.
**On macOS the same pass is an `afterSign` hook over every Mach-O under
`Contents/Resources`**, run
before notarisation, because notarisation fails on any unsigned Mach-O in the
bundle — that includes `node-pty`'s `spawn-helper`, which must also keep its
executable bit through packing, and every `.node`, so `asarUnpack` covers
`**/*.node`. The engine binaries are third-party builds; plan 01 already puts
them in "the release's signed set, enumerated and verified inside the shipped
bundle", so signing them here is that decision, carried out.

§15 rule 13 also becomes a checklist line: after every release build, enumerate
every binary inside the shipped bundle and confirm each is signed — with
`Get-AuthenticodeSignature` on Windows, and on macOS with
`codesign --verify --deep --strict --verbose=2` on the `.app` plus
`spctl -a -t exec -vvv`.

**What a signature buys, stated so the by-hand check does not fail on a wrong
expectation.** Trusted Signing removes the "Unknown publisher" line and puts
Simon's name on the elevation prompt, which is what §14's chain needs. It does
**not** buy SmartScreen reputation: since 2024 even an EV certificate no longer
bypasses the reputation check, so "Windows protected your PC" can still appear
for a new publisher until installs accumulate. The Windows signing slice's
criterion is therefore "the publisher name is shown and correct", not "no
warning appears".

### Linux is one AppImage, and its first run has two traps

**Decision.** The Linux target is **AppImage** and nothing else: one file, no
package manager, no repository to host, and the Linux target with the most
mature `electron-updater` support. `deb`, `rpm`, `flatpak` and `snap` each add
a distribution relationship the launch does not want.

Two documented defects hit the first launch, and both are the same restriction
underneath:

1. **libfuse2 is not installed on a modern Ubuntu desktop.** Without it an
   AppImage fails with "dlopen(): error loading libfuse.so.2" — `libfuse2` up
   to Ubuntu 22.04, `libfuse2t64` from 24.04.
2. **`chrome-sandbox` cannot be SUID inside a FUSE mount**, so Electron falls
   back to the unprivileged user-namespace sandbox, which Ubuntu 23.10 and
   later block by default with
   `apparmor_restrict_unprivileged_userns=1` — the same restriction that stops
   `bwrap`, and therefore the command sandbox.

**One AppArmor profile in `/etc/apparmor.d/` clears both**, and it is Linux's
counterpart to the Windows elevated step: it needs root and it is run by the
user, not by an installer, because an AppImage installs nothing.
electron-builder's `appArmorProfile` option applies to `deb`/`rpm` only, so on
AppImage the profile is a file we ship beside the artefact and a documented
command, not a packaging switch. `/docs/install/` carries that command, the
`apt` line for `bubblewrap`, `socat` and `ripgrep` that plan 05's provider
needs, and the libfuse2 line; naming which of them is missing on the machine is
plan 05's sandbox status, not a surface this plan adds.
**They are asked for, not vendored**: shipping our own `bwrap` and `socat`
would still leave the root step, and it adds binaries we cannot rebuild.

**Auto-update is on, and the download page says how.** `AppImageUpdater` finds
the running file through the `APPIMAGE` environment variable and fails with
`ERR_UPDATER_OLD_FILE_NOT_FOUND` when it is absent, so a user who extracts the
AppImage instead of running it has no updater. The download page says "run the
AppImage; do not extract it", which is one sentence rather than a second code
path. Desktop-menu integration is likewise the user's `appimaged` or
AppImageLauncher, and the install page says so.

### The release pipeline

**Decision.** One workflow, `.github/workflows/release.yml`, in the private
repository, publishing to the public releases repository. It builds and signs
only — no tests, honouring rule 4 and `SOMEDAY.md`'s "CI for build, packaging
and signing only (not tests)".

```yaml
on:
  push: { tags: ['v*.*.*'] } # a release is a pushed tag
  workflow_dispatch:
    inputs: { version: string }
concurrency:
  group: release
  cancel-in-progress: false
```

Jobs:

```
   preflight (resolve version, tag, release name, commit range)
      |
    build  (matrix: windows-latest x64 · macos-15 arm64 · ubuntu-22.04 x64)
             pnpm install
             pnpm --filter @hearthscale/ui build
             pnpm --filter @hearthscale/hearthp build      esbuild bundle + hearthscale.cmd
             pnpm --filter @hearthscale/desktop build      electron-vite -> out/
             cargo build --release -p hearthd
             node tools/release/stage-inference.mjs        -> apps/desktop/resources/bin, /inference
             electron-builder --<platform> --publish never          the client
             pnpm --filter @hearthscale/inference-ui build  Vite -> shell/ui/dist
             cargo tauri build                             Hearthscale Server, signed
             the two installer surfaces, Windows only, built and signed
      |
   release (softprops/action-gh-release@v3, repository: T-R3x3r/hearthscale-releases,
            fail_on_unmatched_files, body written by the workflow)
```

`ubuntu-22.04` and not `ubuntu-24.04`, so the Linux binaries carry the older
glibc floor and run on both. The macOS leg is billed at roughly ten times the
Linux rate — about a dollar a run — which is a fact to know, not a reason to
choose either way.

**`pnpm --filter @hearthscale/desktop build` is not optional and is the line
most easily missed.** `apps/desktop`'s only build is `electron-vite build`,
which writes `out/main`, `out/preload` and `out/renderer`; electron-builder
packages `out/`, so without it the release carries no bundle or a stale one.
The `hearthp` esbuild bundle and `hearthscale.cmd` that the packaging slice
adds are on the same list for the same reason. **The same list is what a local
`pnpm --filter @hearthscale/desktop package` runs** — the `package` script the
packaging slice adds calls the same steps in the same order, so the by-hand
build and the release build cannot diverge.

Collected assets, per leg: the client and server artefacts, a copy of the macOS
and Linux ones under the unversioned name for the download page's stable URL,
the client's `*.blockmap` and its manifest — `latest.yml`, `latest-mac.yml`,
`latest-linux.yml` — and, on the Windows leg, the two installers under their
unchanging names and the `server.yml` the release job writes. The server has no
`latest-*.yml` because it carries no updater; `server.yml` is read at install
time and never again. The version is stamped from `apps/desktop/package.json`
and written into
`apps/inference/hearthd/Cargo.toml`, `apps/inference/shell/Cargo.toml` and
`shell/tauri.conf.json`'s `version` before the cargo builds, so "one version and
one signed set" (§3.5) holds across the toolchains without a second source of
truth. Neither installer carries a version of its own: each resolves one at run
time from its manifest.
`CARGO_TARGET_DIR` is set outside the checkout, matching the house rule, which
is also why `stage-inference.mjs` reads `$CARGO_TARGET_DIR/release/` rather
than a path inside the repository.

**The two-repository mechanics, written out because T3's workflow assumes one
repository and this design has two:**

- The upload step passes `repository: T-R3x3r/hearthscale-releases` with the
  fine-grained PAT; without it `softprops/action-gh-release` publishes to the
  repository the workflow runs in, which is the private one.
- **Build tags live in the private repository.** `v<version>` is pushed there
  and is what triggers a release.
- The public release is created **against the releases repository's default
  branch head**, with `tag_name: v<version>`. The action creates that tag
  there; it names a commit in the releases repository, not the source commit,
  and nothing in the product resolves it to source.
- **`generate_release_notes` is not used.** It computes notes from the target
  repository's own history, and the releases repository holds no source, so
  every generated note would be empty. The workflow writes the body instead:
  the version, the date and the commit range in the private repository as
  text. That body is what the version link in the client opens.
- The three legs upload into **one** release, so a version is never half
  published: the `release` job runs once, after the whole matrix.

**The release checklist, in full.** Slice 8 runs it for the first time and every
release runs it after:

1. `tools/release/stamp-version.mjs` first; one version across
   `apps/desktop/package.json`, both `Cargo.toml` files and `tauri.conf.json`.
2. Every build runs `--publish never`; uploading is a separate step.
3. `resources/app-update.yml` carries `publisherName` and it matches the
   certificate subject.
4. Enumerate every binary inside the shipped bundle and confirm each is signed —
   `Get-AuthenticodeSignature` over every `.exe`, `.dll` and `.node` on Windows,
   `codesign --verify --deep --strict --verbose=2` plus `spctl -a -t exec -vvv`
   on macOS — including both installers, `hearthd`, the Server bundle and every
   engine binary.
5. Every check runs against the installed artefact, never a development build
   (§15 rule 12).
6. The three legs upload into one release, so a version is never half published.

### The web deploy is `main`'s pipeline, restored to the merged tree

**Decision.** `hearthscale.com` and `apps/api` keep deploying the way they
already do — a `main` push runs GitHub Actions, which builds the app image and
replaces the AWS Lightsail container service (`hearthscale`, `eu-west-2`,
`nano`, scale 1) behind Caddy on `:80` and a Cloudflare Tunnel, against
PlanetScale Postgres. None of that is re-decided. What this plan owns is
restoring that pipeline to the tree the merge produces, because the branch
deleted every file it is made of.

`.github/workflows/deploy.yml` is therefore the **second** workflow in the
repository, beside the release workflow, and like it it runs no tests: `ci.yml`
is not restored at all, since this rebuild has none. The rest, from
`_research/codebase-main-deploy.md` §6:

- **The image builds four packages in order** — `packages/ui`, `packages/db`,
  `apps/landing` (which includes the documentation build), `apps/api` — never
  `pnpm -r run build`, which would build the Electron client and the Rust
  workspace inside an Alpine image.
- **What the image contains**: `apps/api`'s `dist` and production
  `node_modules`, which now carry `@hearthscale/ui/dist`, `react` and
  `react-dom` for the approval page plan 03 builds; and `apps/landing/dist` at
  `FRONTEND_DIST=/app/public`. No installer, no broker, no `apps/web`.
- **`.dockerignore` loses its `*.md` line** — the documentation sources are
  markdown and the build context is where they come from — and gains the
  branch's large trees: `apps/inference`, `apps/desktop`, `bundled`,
  `examples`, `tools`, `.design-sync`, `web/brand`.
- **The `shippable` filter becomes an allow-list** — `apps/api`,
  `apps/landing`, `packages/db`, `packages/ui`, `infra/caddy`, the Dockerfile,
  the lockfile — because a Lightsail deployment replaces the entire service and
  desktop work cannot change the api image. SOMEDAY's rule survives here in the
  form it was written for: "should this run" and "did it pass" stay two jobs,
  never one trigger filter.
- **Deleted with the payload move**: the installer staging step, the two image
  assertions, the `.release/` block, `CLIENT_DMG_PATH` and
  `CLIENT_WINDOWS_EXE_PATH`, the broker image, container and `BROKER_UPSTREAM`,
  and the `INTERNAL_API_SECRET` and `ALLOWED_ORIGINS` names, which existed only
  for the deleted app-broker pair.

**These files are authored on this branch, before the merge**, and verified
with `docker compose up --build` — after a fast-forward there is no other
branch to author them on, and a merged tree with no workflow deploys nothing
and says nothing. The origin the api answers on and the Google redirect URI are
plan 03's; the database step is decided here.

**The first deploy replaces Hearthscale's own tables and touches nothing else.**
Decided 2026-09-06. The PlanetScale database is shared with Simon's personal
website, and the merged tree cannot reach that site's tables — which is a
property of the code rather than of care. Every table is declared inside a
dedicated Postgres schema (`packages/db/src/schema.ts:13`,
`pgSchema('hearthscale')`, whose comment at `:4-12` says the database is shared
with another project); drizzle-kit is fenced by `schemaFilter: ['hearthscale']`
(`packages/db/drizzle.config.ts:9`); and the migration journal lands in the same
schema (`packages/db/src/migrate.ts:39`). So the cutover drops and recreates the
`hearthscale` schema alone — `user`, `session`, `account`, `verification`,
`linked_device`, `waitlist` and the journal
(`packages/db/src/schema.ts:20,41,61,79,97,127`) — and the api's next start
applies every committed migration into an empty schema, ending at plan 03's
`kind` migration (`03-account-and-pairing.md:430-434`). **Never a fresh database and never a new
`DATABASE_URL`**: the instance, the secret and the co-tenant's tables are
untouched. Two operational steps come first, because a drop cannot be undone:
the waitlist rows are exported to a file, and the whole thing is rehearsed
against a copy of the database. Every relay-era account signs in again, which
is the price of a deleted product's accounts.

### Verification without cutting a release

**Decision.** `tools/release/mock-update-server.mjs` — a ~150-line static file
server over a `release-mock/` directory, refusing any path that resolves outside
the root, rejecting `%00`, serving regular files only. `HEARTHSCALE_MOCK_UPDATES=1`
makes the running app call
`setFeedURL({ provider: 'generic', url: 'http://127.0.0.1:7284' })`.

This is a tool a person runs, which canon distinguishes from a test in writing:
`AGENTS.md:66-73` — **"Tools a person runs (`hearthscale fsck`, the release
script in `PLATFORM.md` §13) are not tests."** Without it the first proof of the
update flow would be a public release, and §15 rule 12 already says every
release step runs against the installed artifact.

### Performance: measure against the neighbours, then close the unbounded caches

**Decision.** No optimisation lands before a number exists, and **the number is
relative**. The target is the Electron apps already on Simon's PC: T3 Code,
Claude, Codex and LM Studio Bionic, read **idle** — running, no model loaded,
nothing open — and read again with several sessions each holding an in-app
browser. Hearthscale is read in the same states, on the same machine, in one
sitting, and **T3 Code is the bar**: it is the most heavily optimised Electron
app in the set and the one the ask names.

The comparison is one table, and it is filled in here with the sitting's date —
`docs/archive/PLATFORM.md` §16 Evidence takes no new measurement, because an
archived document records nothing this build decides (decided 2026-09-06):

| App                                                             | State                                                                                                                     | OS processes | Total working set                                                                  |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------- |
| Hearthscale (dev build, Ash dev-linked, browser plugin host up) | idle, one minute after boot                                                                                               | 5            | 484 MB (4 Electron processes 427 MB + the browser app host 57 MB)                  |
| T3 Code (Nightly)                                               | running, **not idle**: it hosted the build session that took these readings                                               | 6            | 985 MB                                                                             |
| Claude desktop (Store build 1.46388)                            | running with its window open; state not controlled                                                                        | 9            | 1,166 MB                                                                           |
| LM Studio Bionic                                                | **not measured**: the installed copy exits at launch behind a pending updater (`lm-studio-updater/pending/installer.exe`) | —            | —                                                                                  |
| Codex desktop                                                   | **not installed** on this machine                                                                                         | —            | —                                                                                  |
| Hearthscale                                                     | four sessions, each holding one loaded browser tab, plus the residue of scenarios 2 and 5                                 | 7            | 1,011 MB — only the selected session's tab has a renderer (see below)              |
| the neighbours                                                  | four sessions with a browser each                                                                                         | —            | not comparable: none of the three installed neighbours holds a per-session browser |

Process count is `tasklist` filtered to each app's own process tree, because
process count is the term the digest names as dominant and the one a user feels
as memory. **The release ceiling is written after the sitting, not before it**:
it takes the form "idle process count and total working set no worse than T3
Code's, measured in the same sitting", with the measured figures beside it, and
a build over it does not ship. A number invented before the measurement would
be a guess with the authority of a rule.

**Measured on 2026-09-06**, from `<data>/metrics.jsonl` under `HEARTHSCALE_METRICS=1`,
on Simon's Windows PC, in one sitting:

| What                                                         | Cost                                                                                                                                                                                                      | Scenario |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| The idle floor                                               | 5 processes, 484 MB: browser 129 MB, GPU 118 MB, utility 54 MB, shell renderer 126 MB, browser app host 57 MB                                                                                             | 1        |
| A hidden app realm                                           | 113 MB, resident after the user leaves the app — defect 1 confirmed                                                                                                                                       | 2        |
| A loaded browser tab (guest)                                 | 124–154 MB each; a "New tab" with no page has no renderer; closing a loaded tab frees its guest at once — six tabs then four closed left exactly the two loaded guests, so defect 3 did **not** reproduce | 3        |
| The headless browse window                                   | 157 MB, resident after the turn, idle CPU 0.0 — defect 2 confirmed for residency                                                                                                                          | 5        |
| An app host                                                  | browser plugin 57 MB; Ash 94 MB after one turn                                                                                                                                                            | 6        |
| A second, third and fourth session each holding a loaded tab | 0 MB beyond the selected session: only the shown session's `<webview>` guests exist, the others' pages are re-created on return                                                                           | 7        |
| The GPU process                                              | grows with guests: 118 MB idle → 288 MB with three guests                                                                                                                                                 | 3, 7     |

Scenario 4 (a 200-turn session) was not run: no such session exists on the
machine, so slice 3's `webFrame.clearCache()` stays out.

**The release ceiling**, in the form decided above: idle process count and total
working set no worse than T3 Code's, measured in the same sitting — 6 processes,
985 MB on 2026-09-06, a reading taken while T3 Code hosted the build session and
therefore an upper bound on its idle figure, to be re-read in a sitting it does
not host. Hearthscale's idle reading, 5 processes and 484 MB, sits under it.

`HEARTHSCALE_METRICS=1` makes the main process append one JSON line every two
seconds to `<data>/metrics.jsonl`:

```ts
{ t: <ISO>, procs: [{ pid, type, label, wsBytes, peakBytes, cpu }],
            forks: [{ pid, label, wsBytes }] }
```

`procs` is `app.getAppMetrics()` joined to
`webContents.getAllWebContents().map(wc => [wc.getOSProcessId(), label(wc)])`.
`RealmManager.byWebContents` (`realms.ts:19`) already maps a webContents id to
an app id, so realm labelling is nearly free. **`getAppMetrics` reports
kilobytes** — multiply by 1024 once, at the write.

**`forks` exists because `getAppMetrics` cannot see the term this plan calls
dominant.** The digest's conclusion is that memory is dominated by "the count
of live renderers **and Node forks**", and the same digest says plainly that
`getAppMetrics` "only sees Electron's own children. It cannot see `hearthp`,
`hearthd`, the Node app-host forks or a model process". Canon §16 already
prices an app host at about 40-60 MB resident, so three enabled apps are
120-180 MB that an Electron-only sampler never sees. So: `startPlatform`
returns `childPids()` — the pids the app supervisor and the connector
supervisor already hold (`apps.ts` `child.pid`) — the client adds the `hearthd`
child it owns, and each sample runs one `tasklist /NH /FO CSV` and keeps the
rows whose pid is in that set. One shell call per sample, Windows only —
because the measurement sitting and the four apps it compares against are on
Simon's Windows PC, and no macOS or Linux slice reads it — and no dependency.

No renderer surface, no polling while the flag is off, no dependency. It
follows the `HEARTHSCALE_SHOT` and `HEARTHSCALE_DRIVE` precedent already in
`main/index.ts:557-589`.

Seven scenarios, run by hand, each recording the table at every checkpoint:

1. Idle, one minute after boot. **This is the floor**, and it becomes the first
   memory row §16 has ever had. The four neighbour apps are read idle in the
   same sitting, which is the comparison table above.
2. Open three apps in turn, then leave all three. Expect three resident realm
   renderers — tests defect 1.
3. Open six browser tabs in one session, close four. Expect two guests — tests
   defect 3.
4. Run a 200-turn session, then reload the shell; compare the shell's working
   set and read `webFrame.getResourceUsage()` on both sides. Tests defect 6 and
   the Blink image cache.
5. Drive a headless browse session and never call `hs:hb:close`. Expect a
   resident hidden renderer with non-zero CPU — tests defect 2.
6. Enable three apps and run one turn in each, then leave them alone for five
   minutes. Read `forks`. This prices an app host, and it is the scenario that
   decides whether idle app-host lifetime is a defect worth a fix. **Nothing in
   this plan evicts an idle app host**; the Deferred table holds the eviction
   with this scenario's figure as its trigger, so a number brings it back and a
   guess does not.
7. Four sessions, each holding one open browser tab, left for five minutes.
   This is the multi-session question the ask puts, and it is the second row of
   the comparison table: the neighbours are read in their nearest equivalent
   state in the same sitting.

Then the fixes, in the order the numbers justify:

**1. Realms are evicted on idle.** `RealmManager.hide(appId)` starts a
`REALM_IDLE_MS = 60_000` timer; on expiry it calls
`realm.view.webContents.close()` and deletes both map entries. `show()` cancels
the timer. A realm is closed at once on app disable, revoke or delete. Only
`webContents.close()` reclaims the process — `removeChildView` and
`View.setVisible(false)` both leave the renderer alive.

**An app you opened does not stay warm, and that is decided rather than
assumed.** §7.8's clause — "An app never rigs a runtime capability up out of
its Node access — no private timer instead of a schedule, no direct OS
notification, no own transcript store" — governs the app **backend's** Node
access; it says nothing about a realm persisting its UI state, and §7.4 gives
an app a `storage` capability it _may_ use, not a duty to use it. So the
contract never promised warmth, and this plan does not add the promise: a realm
is evicted at sixty seconds and an app that keeps state only in its page loses
it. An app that wants to survive the eviction writes to `storage`, which is
what the capability is for.

**2. Headless browse windows are reaped, throttled, and a reaped session fails
loudly.** `backgroundThrottling: false` is removed from the window's
preferences and applied through `webContents.setBackgroundThrottling(false)`
only for the duration of an `hs:hb:navigate` or `hs:hb:exec`. A
`HEADLESS_IDLE_MS = 300_000` timer since the last command destroys the window;
so do session deletion and shell shutdown.

A reap must not make the next call silently wrong. Today `headlessWindow(sessionId)`
creates a window whenever the map holds none (`main/index.ts:337-350`), so
after a reap the next `hs:hb:exec` would evaluate against a fresh `about:blank`
and hand the agent a plausible empty answer, and the next `hs:hb:navigate`
would lose the page state the agent built. So: **only `hs:hb:navigate` may
create a window.** A reap deletes the entry and records the session as reaped;
`hs:hb:exec` on a session with no live window rejects with a named error —
"this browse session was closed; navigate again" — which the agent can act on.
§15 rule 18: a missing capability fails loudly.

**3. `Shell.memory` is bounded, and the favicon cache that is actually
unbounded is capped.** `SessionMemory` entries are deleted on `session/deleted`
and on `app/disabled`. **`PanelTab.icon` is left alone**: it holds the URL the
guest reports through `page-favicon-updated` (`RightPanel.tsx:676-678`), drawn
as `<img src={tab.icon}>` (`RightPanel.tsx:295-304`) — a short string, not a
data URL, and not the largest per-entry cost of anything. Turning it into a
host would also regress behaviour, because `hs:favicon` fetches only
`<origin>/favicon.ico` (`main/index.ts:288-296`) and every site that declares
its icon elsewhere would lose the mark it shows today.

The unbounded data-URL store is `siteIcons.tsx:8` — `const cache = new
Map<string, string | null>()`, one favicon data URL per origin, kept "for the
window's life" by its own comment. That map is capped at 64 origins, oldest
dropped, over the disk cache `main/index.ts` already keeps under
`<userData>/favicons/<host>.txt`, so a drop costs one IPC round trip and never
a refetch from the site. `faviconMisses` (`main/index.ts:275`) is capped at 256
hosts, oldest dropped.

**4. `hearthp`'s session cache is evicted by lifecycle, not by count.**
`packages/agent/src/session/store.ts:49` keeps its `Loaded` map, and a session's
entry is dropped when **no turn is running in it and nothing has read it for
`SESSION_IDLE_MS = 120_000`**. A session with a running turn is never evicted.

Not an LRU of N, because a fixed count breaks the store's own invariants and
reintroduces the O(n²) this slice removes. `open()` returns the cached object
and `append()` mutates it in place — `state.entries`, `state.bytes`,
`state.leaf`, `state.frozen`, `state.repaired` (`store.ts:210-267`). Evicting
discards `frozen`, so "appends are refused after one failed; the file was
truncated back to its last known-good offset" (`store.ts:32-34`) restarts on
the next append; and `repaired` resets, so the restart repair can run twice on
one session. With more sessions holding turns than the cap — schedules plus the
desktop — every append re-reads the whole transcript, because `openLog` reads
the file in one shot. So the two flags move out of the evictable object into a
small per-session record the store keeps for the process's life:
`{ frozen: boolean; repaired: boolean }`, one line each, kept whether or not
the transcript is resident.

**`byId` stays.** It is `new Map(entries.map((e) => [e.id, e]))`
(`store.ts:520`) — references to the same `SessionEntry` objects, one Map slot
per entry, not a second copy of the transcript. `pathTo` (`store.ts:569-579`)
walks the parent chain through `state.byId.get(cursor)` on every hop, and
`leafPath()` calls it on every turn; `entryExists` (`store.ts:286`) uses it
too. Dropping it turns each hop into a linear scan and makes the leaf path
O(n²) over a long session — the opposite of this slice.

**5. The O(n²) counter goes, and the replacement is correct on a tree.**
`ChatView.tsx:808`'s `JSON.stringify(chatMessages).length` is replaced by a
**per-entry character count cached by entry id, summed over the current path**.
Not a running total folded in as entries arrive: `entries` is the current leaf
path and is replaced wholesale on fork, rewind, branch switch, resync and
session switch, and `chatMessages` is derived from it
(`ChatView.tsx:803-808`), so a total that only accumulates arrivals drifts the
moment the branch changes and the context ring then reports a wrong percentage
with nothing to notice it by. Summing a cached count over the current path is
recomputed correctly whenever the path changes, and no entry is serialised
twice.

**6. `webFrame.clearCache()` on session switch** — only if scenario 4 shows a
large `images.liveSize`. The shell never navigates (`will-navigate` is refused
at `main/index.ts:209-214`), so Blink's image cache is never flushed; the
canonical case study dropped 885 MB to 533 MB with this one call. It is gated
because clearing a cache the page still needs makes the app slower.

**7. The 2 s connector poll is lifted.** `pages/App.tsx:82` stops running its
own `setInterval(refreshConnectors, 2000)` and reads the list `Shell` already
refreshes — which is what `docs/archive/DESKTOP.md` Slice 4 asked for and did not get.

**Decided against at launch.** No boot-throttling override: the shell window is
created visible, a visible renderer is not throttled, `backgroundThrottling`
already defaults to `true`, and the setting would exist only to be undone —
and it saves no memory, which is the ask. No V8 `js-flags` and no Chromium switches:
raising the heap ceiling does not reduce memory, it converts a crash into more
RSS, and T3 — a larger Electron app with more embedded views — ships with none.
No `--disable-features=CalculateNativeWinOcclusion`: it trades a visual artefact
for memory, and the capture-bounce workaround for that artefact is already known
here.

### Process boundaries, after this plan

| Concern                                                                      | Owner                                                                                  |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Packaging, signing, artefact naming                                          | the release workflow, over `apps/desktop`, `apps/inference/shell` and `apps/installer` |
| Resolving, downloading, verifying and running the payload on a first install | the Windows installer program, built once per download                                 |
| Every step the installer or the client's first run draws                     | plan 12                                                                                |
| The api image, the site image and the Lightsail deploy                       | the deploy workflow, over `apps/api` and `apps/landing`                                |
| The update state machine, the feed, the install sequence                     | Electron **main** (`main/updates.ts`)                                                  |
| The update surface, the confirm, the title-bar mark                          | the **renderer** (General page, TitleBar)                                              |
| `stopAccepting()`, the drain, the one shutdown path                          | `hearthp`, in the main process (`boot.ts`, `server.ts`)                                |
| Supervising `hearthd`: the health probe, the restart policy, the stop        | Electron **main**                                                                      |
| Model files, their downloads, the engine set at runtime                      | `hearthd` and the dashboard                                                            |
| Realm, guest and headless-window lifetime                                    | Electron main (`realms.ts`, `index.ts`)                                                |
| The session-log cache                                                        | `packages/agent`                                                                       |
| The download page's URLs and the `apps/api` download-route deletion          | this plan, with the first release                                                      |

### What this plan assumes from other plans, and gives them

**Assumes.**

- **Plan 01 (inference).** It builds `hearthd`, the dashboard, the engine
  survey and the per-platform engine tables; this plan carries all of them into
  the downloads, signs them where a platform has signing, and stamps one
  version across the toolchains. The engine-set split is settled above and not
  left to be discovered: each platform's default set and `catalog.json` are in
  its installer, under `resources/inference/` rather than in a program folder
  of its own, and only the optional CUDA and ROCm packs land in the data root.
  Plan 01 assigns "the installer that carries the engine binaries into the
  programs root" here; this plan is that sentence made concrete, with the root
  changed because the programs root it names is deleted. What this plan needs
  back from plan 01 is the dashboard with **two hosts** — a window of the client
  in the all-in-one download, and the Tauri shell in Hearthscale Server — so
  nothing in the renderer may assume the process it runs in, which is true of it
  today and must stay true; and the shell's window matching the client's, which
  is the frame work named above.
- **Plan 05 (permissions).** The macOS and Linux sandbox providers. Without
  them the two new platforms ship a product where every shell command asks, and
  the reason those platforms were once out of scope returns. Plan 05 draws no
  approval card for an engine knock: the Server app's popup is the surface every
  download with an engine carries (decided 2026-09-06).
- **Plan 03 (account).** `apps/api`'s dependency on `@hearthscale/ui`, `react`
  and `react-dom`, which is what makes the api image's approval page render;
  and the live origin the deployed api answers on.
- **Plan 11 (documentation).** `/docs/install/` carries the versioned package
  behind each download, the Linux `apt` line for `bubblewrap`, `socat` and
  `ripgrep`, the AppArmor profile command, the libfuse2 line, the "run the
  AppImage, do not extract it" sentence, the `ln -s` line that puts
  `hearthscale` on PATH on macOS and Linux, and the line that says a new version
  is installed by running the current installer over the old one. `/docs/server/`
  carries the second download and its window. Its markdown sources are why `.dockerignore` loses `*.md`.
- **The settings plan (08)** owns the General page's other two rows and any nav
  regrouping; the design plan (09) owns the icon vocabulary the three update
  marks join.

**The download page's mechanics are this plan's, and there is no copy pass to
wait for.** The public release URLs, the stable unversioned asset names, the
deletion of `apps/api`'s download routes and the rewrite of
`apps/landing/src/download.ts` land here. The marketing page is out of scope at
launch, decided 2026-09-06: Simon redesigns the site whole once the build is
done, so plan 11 writes no hero, no FAQ and no steps. What launch needs on the
origin is what this plan and plan 11 already build — the documentation tree,
and a download URL that resolves to a real asset.

**Onboarding is plan 12**, and after 2026-09-06 it is one designed surface with
the installer above rather than a flow that starts when the installer ends. The
division is: this plan owns the installer as a **program** — what it downloads,
how it verifies, how it runs the package, which download it is built for and how
it starts what it installed — and plan 12 owns the words of every step any of
them draws, the client's list and the server's two, including which steps sit
before the boundary. Ash is installed from the marketplace inside that flow, so this plan
packages no onboarding and no bundled Ash.

**Provides.** A client download and a Hearthscale Server download per platform,
all of one version, signed and notarised where a platform has signing at all.
The Windows client is the signed installer that unblocks the elevated sandbox
step and therefore the quiet tier (§9, §13 Slice 5, §14), and the first surface
a user sees. A public feed, stable download URLs and the asset-name
contract. A
restored deploy pipeline, without which the merge to `main` silently stops
`hearthscale.com` from ever changing again, and every documentation URL the
client ships is dead. `stopAccepting()` and the bounded drain on
`platform.close()`, which every future planned restart and every tray Quit
uses. A measured memory floor and a comparison against the neighbours in §16,
which every plan that adds a pane, a realm or a guest is measured against.
Realm eviction and headless reaping, without which a terminal pane, a PR pane
or a diff pane compounds an existing leak.

**Deliberately not provided: `build` on `GET /hello`.** Nothing at launch reads
it: no slice in this plan draws the version-mismatch card, no other plan is
named as owning that card, and with one installer per platform the client and
the platform are always the same build, so the card
has no case to fire on. Adding the field would be a stub for a capability
nothing calls (rule 2) and would collide with three written constraints —
`AGENTS.md:62-63` ("Required fields are never added to existing messages"; the
boundary "breaks loudly", and clients compare `hello.api === PLATFORM_API`
exactly at `main/index.ts:55-56` against `PLATFORM_API = 1`), §15 rule 1's
2026-08-05 incident where required hello fields made every device report as
never connected, and `PlatformHello`'s own comment
(`packages/contract/src/platform.ts:530-532`), which says the pre-authentication
answer carries only `api` and `instanceId`, "naming nothing else about the
install". The case that needs it is a client on a **different machine** from
the platform — a paired remote surface — and this plan's launch build binds no
iroh **accept** listener, so nothing dials in. So §3.3's `build` clause stays in
canon, unbuilt, and the plan
that builds the remote surface builds it: as an optional field in the
authenticated answer only, with `PLATFORM_API` bumped and every reader updated
in the same commit if it is ever made required.

---

## Build order

Three slices wait on something held outside this tree rather than on a decision,
and each names its holder in its tag: an Azure Trusted Signing account
(slice 7); the public releases repository and its fine-grained PAT (slice 8);
and the Apple Developer ID, whose membership and whose un-reissuable private key
must both be confirmed before the first macOS release run (slice 11). Every
other slice is `[agent]`.

**Slice 1 — the numbers, and the bar. [agent]**
_Goal:_ know the floor, and know where T3 Code stands, before changing
anything.
_Changes:_ `main/index.ts` gains the `HEARTHSCALE_METRICS` sampler beside the
existing `HEARTHSCALE_SHOT` block; `startPlatform` returns `childPids()`, which
the sampler is the only caller of, so the `forks` column can see the app-host
and connector forks `getAppMetrics` cannot; nothing else.
_Verified:_ run the seven scenarios by hand on Simon's machine, read
`<data>/metrics.jsonl`, and in the same sitting read T3 Code, Claude, Codex and
LM Studio Bionic idle and with four sessions each holding a browser, by process
tree. Fill the comparison table in this plan and write beside it: the idle
floor, the per-realm, per-guest, per-headless-window and per-app-host costs, and
the release ceiling stated against T3 Code's measured figures.

**Slice 2 — close the unbounded caches. [agent]**
_Goal:_ memory stops growing with use.
_Changes:_ `main/realms.ts` — the idle close timer, `webContents.close()`, map
deletion, close on disable/revoke/delete. `main/index.ts` — headless idle reap,
the reaped-session record, `hs:hb:exec` rejecting with a named error on a
session with no live window, `hs:hb:navigate` as the only creator, scoped
`setBackgroundThrottling`, the `backgroundThrottling: false` preference
**deleted**, the `faviconMisses` cap. `Shell.tsx` — prune `memory` on
`session/deleted` and `app/disabled`. `siteIcons.tsx` — the module cache capped
at 64 origins, oldest dropped.
_Verified:_ re-run scenarios 1, 2, 3 and 5; three opened-and-left apps leave no
resident realm after a minute; six-then-four tabs leave two guests; drive a
browse session, wait past the five-minute idle window, then run one
`hs:hb:exec` and confirm the **named error** rather than an empty result, then
`hs:hb:navigate` and confirm a fresh window; open more than 64 origins in the
grants list and confirm the marks still draw with no refetch from the sites.

**Slice 3 — the remaining named hot spots. [agent]**
_Goal:_ remove the O(n²) allocation and stop pinning every opened session.
_Changes:_ `ChatView.tsx:808` replaced by a per-entry character count cached by
entry id and summed over the current path; `packages/agent/src/session/store.ts`
— idle eviction (no running turn, nothing read for `SESSION_IDLE_MS`), with
`frozen` and `repaired` moved into a per-session record that outlives the
transcript, and **`byId` kept**; `pages/App.tsx:82`'s own interval **deleted**;
`webFrame.clearCache()` on session switch **only if** scenario 4 justified it.
_Verified:_ scenario 4 re-run — a 200-turn session, shell reload, working set
and `getResourceUsage()` compared; the context ring's percentage read before
and after a fork, a rewind and a branch switch, and confirmed to match a fresh
count each time; twenty sessions opened from the sidebar with `hearthp`'s heap
read before, after, and three minutes later; fill a disk to freeze one session,
leave it past `SESSION_IDLE_MS`, then append again and confirm it is still
refused.

**Slice 4 — Windows packaging, the tray, and the one shutdown path. [agent]**
_Goal:_ an installed Hearthscale that runs entirely from its own tree, and a
shutdown that drains. The one piece of user-visible installer copy it writes is
the uninstall page, and it is written out below.
_Changes:_

- A root `.npmrc` with `node-linker=hoisted`, and one `pnpm install`.
- `electron-builder` added to `apps/desktop`; a `package` script that runs the
  same step list as the release job's `build`.
- `build` block in `apps/desktop/package.json`: appId, productName,
  `artifactName`, `files`, `extraResources` for `host/app-host.cjs`,
  `host/iroh-endpoint.cjs`, `bundled/`, `ui/`, `themes/`, `fonts/`, `icon.ico`,
  `icon.png`, `THIRD-PARTY-NOTICES.md`, the Tauri Server bundle in
  `inference/`, `inference/hearthd.exe`,
  `inference/catalog.json` and `inference/engines/`; `asarUnpack` globs
  `**/node_modules/@napi-rs/keyring*/**`,
  `**/node_modules/@anthropic-ai/sandbox-runtime/**` and
  `**/node_modules/@number0/iroh*/**`; NSIS per-user with
  `oneClick: false`, `differentialPackage: true`, an `installer.nsh` uninstall
  page, the PATH entry and the `WM_SETTINGCHANGE` broadcast.
- `tools/release/stage-inference.mjs`, run by hand for this slice:
  `node tools/release/stage-inference.mjs` copies
  `$CARGO_TARGET_DIR/release/hearthd.exe`, the Tauri Server bundle, the
  Windows x64 engine directories and `catalog.json` into
  `apps/desktop/resources/inference`. It exists because
  `CARGO_TARGET_DIR` is outside the repository by house rule, so no
  `extraResources` entry can name a fixed repo-relative source. It is also where
  the upstream binaries are mirrored into the release: for each engine row of
  plan 01's table it fetches the pinned llama.cpp and `sd-cli` release asset for
  the leg's platform and accelerator, checks the asset's `sha256` against the
  pin, unpacks it into
  `apps/desktop/resources/inference/engines/<engine>-<build>-<platform>-<accel>/`,
  and skips the fetch when the directory already carries that build, so a repeat
  run and the CI cache cost nothing. A hash that does not match fails the build;
  nothing is downloaded on a user's first run.
- `node-pty` arrives with plan 06 slice 6, and that slice adds
  `**/node_modules/node-pty/**` to `asarUnpack` in the same commit that adds the
  dependency, because a glob written before the package exists would match
  nothing; this plan's macOS slice keeps its `spawn-helper` executable and signs
  it before notarisation.
- `main/index.ts:67-68,147-149,186` rewritten onto `process.resourcesPath` —
  the repository climbs **deleted**; `appHostPath` resolved to
  `resources/host/app-host.cjs`, and `irohWorkerPath` to
  `resources/host/iroh-endpoint.cjs`, because the dialer's default resolves the
  worker relative to the platform source and the bundler moves it.
- A `hearthp` bundle step (esbuild, already a dependency of `apps/hearthp`) and
  `hearthscale.cmd`.
- Server-app supervision: the `/control/health` probe, the hidden launch with
  `--no-tray`, the restart policy above, and ownership-pipe closure on shutdown,
  followed by the owned Server child stopping before `win.destroy()`.
- The title bar's Server button reaches the same executable with `--show`,
  through one preload member; Tauri's single-instance plugin forwards the
  argument to the copy already running.
- The tray ("Open Hearthscale", "Quit Hearthscale"), and the
  `window-all-closed` 2000 ms race **deleted**.
- `packages/platform/src/boot.ts` — the two-phase
  `close({ drainMs, onDraining })`; `stopAccepting()` on the routes that start
  work; `scheduler.close()` moved into phase 1.

_The uninstall page's copy, as it ships:_

> **Your data stays on this computer.**
> Uninstalling removes Hearthscale's program files. It does not touch your
> sessions, apps, grants, models or settings, which stay in:
> `%LOCALAPPDATA%\Hearthscale`
> Delete that folder by hand if you want them gone.

_Verified, first line first:_

1. Install the artifact on Simon's machine with the repository checkout renamed
   away. **Enable an app and confirm its host forks** — this is the check for
   the `app-host.cjs`/permission-model trap, and nothing else reaches it.
2. Open a session (proves the keychain resolved through the packaged tree) and
   run one `bash` tool call (proves the sandbox helper found its vendored
   `srt-win.exe`).
   2b. Launch the installed client and confirm one hidden Server process, one
   `hearthd`, and no second engine; press the title bar's Server mark and
   confirm the Server window appears and takes focus, press it again and confirm
   the process count does not rise; confirm `resources/THIRD-PARTY-NOTICES.md`
   is in the installed tree; delete one staged engine directory, re-run the
   staging script and confirm it re-fetches and re-verifies rather than
   packaging an empty root.
   2a. Add this machine's own `hearthd` as a remote provider through the shipped
   route and run a turn on it (proves `@number0/iroh`'s N-API binary unpacked
   and that `irohWorkerPath` reached `resources/host/iroh-endpoint.cjs`; the
   dialer is what plan 03 slice 6 built, and it fails in a packaged tree in
   exactly one way, silently, if either is missing).
3. Kill `hearthd` from Task Manager and confirm it comes back with backoff;
   kill it five times inside ten minutes and confirm it stops coming back and
   the Providers page's **This device** row names the last exit code with a
   Retry.
4. Hold port 7283 with another program before launch and confirm the named
   error, and that no second `hearthd` is spawned.
5. Run the whole standing release script of §13 against the installed
   program — grant a root, bind a connector, run a patch, send mail, rewind,
   fork, kill the daemon and `fsck`.
6. Start a long turn, quit from the tray, and confirm the turn finishes before
   the process exits; then start a turn longer than the bound and confirm it is
   cut with one named log line naming the count.
7. Close the window and confirm a schedule still fires.
8. Uninstall while the tray is live: the uninstaller names the running program,
   closes it, removes the install tree, and leaves `%LOCALAPPDATA%\Hearthscale`
   untouched and named on screen.

_2026-09-07:_ There is no `POST /session/:id/turn` and no `/session/:id/steer`.
One route, `POST /session/:id/message`, both starts a turn and steers a running
one, so the accept gate closes both at its head.

_2026-09-07:_ `stopAccepting()` is one flag in `boot.ts`, read as `accepting()`
by every path that starts work — the message route, `runScheduled` and
`postTurn` in `server.ts`, and the app host's `sandbox.exec` in `apps.ts`,
which is the one app-initiated call that starts work of its own. A tool call
inside a running turn is not gated: the drain is waiting for exactly those
turns to finish.

_2026-09-07:_ `server.close()` awaits the turns it aborts before it closes the
listener, the way `stopTurn` already awaits a turn before a delete. Without it
the teardown's `store.close()` lands under a cut turn's last append and the
turn logs `database is not open`.

_2026-09-07:_ `close()` is idempotent: a second call answers the first call's
`{ drained, stillRunning }` rather than tearing down twice.

_2026-09-07:_ Phase 3's `server.close()` ends the open connections as well.
Node's listener closes only once every connection has ended, and a surface's
`GET /event` stream ends only when its socket does, so an attached surface held
the whole shutdown open — the client reached the drain, logged it, and never
quit. `closeAllConnections()` is what the deleted 2000 ms race in the client was
hiding.

_2026-09-07:_ The hoisted linker is `nodeLinker: hoisted` in `pnpm-workspace.yaml`,
not a root `.npmrc`. pnpm 11 reads the setting from the workspace file and ignores a
root `.npmrc`, so the file this slice names would have changed nothing.

_2026-09-07:_ The staging script is `tools/release/stage-resources.mjs`, and it fills
the whole `resources` tree rather than its inference half alone, because the client
reads one layout in both worlds: `RESOURCES` in `main/index.ts` is
`process.resourcesPath` when `app.isPackaged` and `apps/desktop/resources` otherwise,
and no path branches on its own. The script links `ui`, `bundled`, `host` and
`hearthp` to what the workspace builds, so a development run reads the last build
rather than a copy, and copies the inference programs out of the Cargo target
directory, which the house rule keeps outside the checkout. electron-builder packs
those four from their own directories, so no link enters the package. The engine
downloader is one file, `tools/release/engines.mjs`, which
`apps/inference/scripts/stage.mjs` calls too.

_2026-09-07:_ `hearthd`'s bundle root is the daemon's own directory
(`hearthd/src/paths.rs`), not `<exe dir>/resources/inference`. The install layout puts
the daemon inside `resources\inference`, where the older expression resolved to
`resources\inference\resources\inference`. `scripts/stage.mjs` stages into
`<target>/<profile>/` to match, and the installed tree carries
`resources\inference\engines\` exactly as the layout above prints it.

_2026-09-07:_ The `package` script is `node tools/release/package.mjs`, and its order
is not the release job's written order: the shell's webview build and the Tauri Server
build come **before** the staging script, because the client's package carries the
Server executable and staging is what copies it. One `cargo build --release -p hearthd
-p hearthscale-server` builds both Rust programs; `cargo tauri build` is not used while
`bundle.active` is `false`, because the release executable is then the bundle. One Node
script rather than a shell chain, so `CARGO_TARGET_DIR` is set once for both
toolchains.

_2026-09-07:_ The Tauri product is renamed in this slice rather than in slice 13,
because this slice stages the executable under the name the install layout prints:
`productName` and the window title in `tauri.conf.json` are "Hearthscale Server", the
crate is `hearthscale-server`, and the staging copies `hearthscale-server.exe` to
`resources\inference\Hearthscale Server.exe`. The identifier, the consent dialog's
title and the bundle targets stay with slice 13.

_2026-09-07:_ `@number0/iroh` is not in the archive and has no `asarUnpack` glob. The
dialer's worker resolves the binding from the folder above its own file
(`iroh.ts:71`), and nothing there reaches inside `app.asar.unpacked`, so the module
ships as `resources\node_modules\@number0\` through `extraResources` and the worker at
`resources\host\iroh-endpoint.cjs` finds it in one step. The keychain and the sandbox
runtime keep their globs, because the main bundle requires them from inside the
archive, where the unpack redirection applies.

_2026-09-07:_ The CLI ships as `resources\app.asar.unpacked\hearthp\cli.mjs`, an ESM
bundle — `cli.ts` uses top-level `await`, which esbuild cannot write as CommonJS — and
`bin\hearthscale.cmd` runs it through `Hearthscale.exe` with `ELECTRON_RUN_AS_NODE=1`.
Two placements are forced. **The bundle sits beside the unpacked modules** because an
ES module resolves a bare name by walking the directories above itself and ignores
`NODE_PATH`, so nowhere else in the tree reaches the keychain and the sandbox runtime.
**The shim is in `bin\`, and `bin\` is what goes on Path**, not the install folder:
PATHEXT resolves `.exe` before `.cmd`, so `hearthscale` beside `Hearthscale.exe` would
start the client with the subcommand as an argument. `esbuild` stays external, so
`doctor`, `logs` and `fsck` carry nothing more; `dev` and `pack` build an app's own
sources and run from a checkout, as does the scratch daemon `dev` starts when no
daemon is running.

_2026-09-07:_ `asarUnpack` also names `@pondwader/socks5-server`, `commander`,
`node-forge` and `zod`, which are the dependency closure of
`@anthropic-ai/sandbox-runtime`. An unpacked package resolves its own imports from the
unpacked tree, and a dependency left in the archive is not there, so the sandbox
runtime fails on its first import with the closure incomplete.

_2026-09-07:_ `resources\THIRD-PARTY-NOTICES.md` is written by hand here, naming the
shipped programs and libraries with their licences; plan 06 slice 1 replaces it with
the generated file.

_2026-09-07:_ Plan 06 slice 1 moved that source file to `THIRD-PARTY-NOTICES.md` at
the repository root, where it carries the same table plus the verbatim notices of the
work this repository copies, and pointed `extraResources.from` at
`../../THIRD-PARTY-NOTICES.md`. The packaged path is unchanged:
`resources\THIRD-PARTY-NOTICES.md`.

_2026-09-07:_ `directories.buildResources` is `nsis`, because `.gitignore` excludes
`build/` at every depth; electron-builder finds `nsis/installer.nsh` there with no
`include` key. The uninstall page is MUI's un-welcome page through electron-builder's
`customUnWelcomePage` macro, with the copy above as its title and its text.

_2026-09-07:_ Verification item 1 renames no checkout: this build ran from it, and it
is in Dropbox. What stands in its place, all read on the installed program: the packed
`out/main` carries no path into the checkout, and one resolver;
the archive holds no `.pnpm` path; the installed client serves its own platform, and
the browser app's host is forked as `…\Programs\Hearthscale\Hearthscale.exe
--permission --allow-fs-read=…\Programs\Hearthscale\resources\host\app-host.cjs …`
with its connector reporting `connected`; and `hearthscale doctor` through the shim
reads the token from the keychain and reaches that platform.

_2026-09-07:_ **An installed build has no chat app**, so the bash tool call of item 2,
the turn of item 2a and the turn half of item 5 could not be run. Ash is a development
link, which a daemon started without `dev` does not load, and the marketplace install
that plan 12 owns is not built; `<data>/apps.json` in the installed run holds only
`browser`. What was read instead: `hearthscale sandbox status` through the packaged
CLI answers "read enforced · write enforced · net enforced · process tree", which is
the sandbox runtime and its vendored `srt-win.exe` resolving from
`resources\app.asar.unpacked`; and a `hearthd` remote record for this machine's own
endpoint comes up `status: ready`, `location: lan`, with its three cards listed, which
is `@number0/iroh` loading from `resources\node_modules` and the dialer's worker
running from `resources\host\iroh-endpoint.cjs`. Both wait on the first installed
chat app to finish.

_2026-09-07:_ "Open Hearthscale" shows the window and never recreates it. The
window's `close` is prevented and answered with `hide()`, and only the quit path
destroys it, so the window outlives everything that is not a shutdown and a
recreate branch would be unreachable.

_2026-09-07:_ The cap is five restarts, so the sixth exit inside the window is
the one that stops. Six kills were needed to reach it, and the restarts came
back at 1.0, 2.0, 4.0, 8.0 and 16.0 s.

_2026-09-07:_ The `/control/health` probe carries the install's bearer token.
`hearthd` guards both planes on loopback with it (`daemon.rs`'s `require_token`),
so an unauthenticated GET answers 401 and would read as a port conflict. A
machine that has minted no token has never run the daemon, so anything answering
there is another program.

_2026-09-07:_ "The port is silent" is a refused connection and nothing else. A
port that accepts and then says nothing is held by another program: the plan's
own example of a holder, a bare `net.createServer().listen(7283)`, is that case,
and reading it as silence would launch a Server app that cannot bind.

_2026-09-07:_ A holder that accepts without speaking HTTP also hangs the
platform's own boot, before the probe is ever reached, because the engine client's
first request has no deadline. The named error and the launch refusal were
verified against a holder that answers, which is the case the table names. The
deadline belongs to plan 02's engine client.

_2026-09-07:_ The Tauri window is configured `"visible": false` and shown at
start unless `--no-tray`, so the copy the client owns never flashes a window.

**Slice 5 — the updater, against the mock feed. [agent]**
_Goal:_ the whole in-app update flow, provable without a public release.
_Changes:_ `electron-updater` added; `main/updates.ts` (reducer + effects +
mutex + poller); the `hs:update:*` IPC and the preload members;
`<shared>/updates.json`; the General page's Updates section replacing the
`comingSoon` row; the fourth `UtilityButton` left of Help in `TitleBar.tsx`,
drawing the `update`, `progress-1` … `progress-8` and `restart` roles 09-2
landed in `packages/ui/src/shell-icons.tsx`; the `ShellConfirm`; the `publish`
block in `apps/desktop/package.json` — `{ provider: 'github', owner: 'T-R3x3r',
repo: 'hearthscale-releases', releaseType: 'release' }` — with every build still
run `--publish never`, because the block exists so electron-builder writes
`app-update.yml` into the packaged tree and `latest.yml` beside the artefact,
and for nothing else; the install sequence over the
`close({ drainMs, onDraining })` Slice 4 built, and `before-quit-for-update`;
`tools/release/mock-update-server.mjs` and `HEARTHSCALE_MOCK_UPDATES`.
_Verified:_ with the mock server serving a higher version — the accent
`download-2-fill` mark appears left of Help, pressing it starts the download
and the mark becomes a progress frame that moves, the finished download turns
it into the restart mark, pressing that raises the confirmation, confirming
drains a running turn ("Finishing 1 turn…" counting down), the app relaunches
on the new version and the mark is gone. Then: start a turn that will outlast
30 s, press Restart, and confirm the bound cuts it and one named log line says
how many turns were still running. Then: kill the network mid-download and
confirm the row returns to `available` with a message, and that the title bar's
mark returns with it; press the mark twice quickly and confirm the second press
is ignored; turn the automatic check off and confirm no further request leaves
the machine. Open `resources/app-update.yml` in the packaged tree and confirm
the provider, owner and repository are the ones above.

_2026-09-07:_ `electron-updater` publishes `autoUpdater` as a lazy
`Object.defineProperty` getter on `module.exports`, which Node's CommonJS export
detection cannot see, and electron-vite leaves the package outside the main
bundle, which is ESM. `import { autoUpdater } from 'electron-updater'` therefore
fails to link on the first start of the installed build — no window, and a "A
JavaScript error occurred in the main process" box. `main/updates.ts` reaches it
through `createRequire(import.meta.url)` instead.

_2026-09-07:_ The three policy calls are properties and positional flags, not
setters and an options object: `autoUpdater.autoDownload = false`,
`autoUpdater.autoInstallOnAppQuit = false`, and
`autoUpdater.quitAndInstall(true, true)` for `isSilent` and `isForceRunAfter`.

_2026-09-07:_ There is no `before-quit-for-update` handler, and one would be a
handler nothing runs. Step 3's `quitting` mark is what stands the tray's quit
guard down, and it is set before the drain, so the guard is already released by
the time the installer is handed the machine. On Windows the event never fires
either: `BaseUpdater.quitAndInstall` emits it on Electron's own `autoUpdater`
module and then calls `app.quit()`, so `app.on('before-quit-for-update')` sees
nothing.

_2026-09-07:_ `UpdateState` carries one field the listing above does not,
`auto`. The General page's toggle draws its real state, and both IPC rows that
could carry it answer `UpdateState`; reading `<shared>/updates.json` a second
time in the preload would be a second source of truth for one key.

_2026-09-07:_ `autoUpdater.logger` is a small prefixing logger rather than the
console. electron-updater's default logger is already `console`, so assigning it
would change nothing; every line is prefixed `update:` so it reads beside the
`shutdown:` and `server app:` lines in the client's log.

_2026-09-07:_ `autoUpdater` needs an `error` listener, because an `EventEmitter`
with none ends the process. It does nothing: `checkForUpdates()` and
`downloadUpdate()` reject as well, and the failure is reduced where the action
started, which is the only place that knows whether `available` or `error`
follows.

_2026-09-07:_ `onCheckStart` stamps `checkedAt`, so "Checked N minutes ago" is
when the check ran, and one reducer owns the field rather than all three of the
check's outcomes.

_2026-09-07:_ The install sequence is Slice 4's shutdown path with one
parameter: `shutdown({ onDraining, after })` in `main/index.ts`. The tray's Quit
passes `app.exit(0)` as `after`; the install passes `quitAndInstall`. Everything
before it — the drain, the log line, the Server app's stop, the realms, the
headless windows, the tray and the window — is the same code for both.

_2026-09-07:_ The confirmation's two sentences are `ShellConfirm`'s `title` and
`body`, which is the component's shape, and `InfoRow`'s `title` widens from a
string to a node so the `available` and `downloaded` rows can carry the version
as the link that opens its release.

_2026-09-07:_ The mark reads as a disc draining rather than a ring filling.
Remix's `progress-1-fill` … `progress-8-fill` cut a growing wedge out of a full
disc, so `progress-8-fill` is an empty ring; the frame is chosen by `percent` as
this plan says, which leaves the mark emptiest at 100 %.

_2026-09-07:_ The 10 % progress throttle is invisible against a loopback feed: a
173 MB payload arrives in about a second and `electron-updater` emits two
progress events, so the pushes are `0%` then `100%`. Verified against a
rate-capped copy of the feed, where the pushes stepped 0, 3, 12, 22, 32, 42, 52,
61, 71, 81, 91, 100 and the ring changed frame with them.

_2026-09-07:_ Every rebuilt `Hearthscale.exe` raises the Windows Firewall
consent dialog, which is Chromium's own listening socket and not the platform's
— the session API binds `127.0.0.1`. The dialog runs elevated, so an unelevated
session cannot answer it, and it blocks nothing: the client boots, serves and
updates behind it.

**Slice 6 — the Windows installer surface. [agent]**
_Goal:_ the first thing a user sees is ours, and the payload arrives behind it.
_Changes:_

- The `+crt-static` single-file experiment first, because it is the one thing
  that can send the build to the second choice: build a Tauri WebView2 window
  with the CRT statically linked, copy the one file to a Windows machine with
  no Visual C++ redistributable, and confirm it opens. Only if it does not is
  the NSIS-plus-embedded-browser shape built instead.
- `apps/installer` — its own Cargo workspace, `apps/installer/ui` added to
  `pnpm-workspace.yaml:14` and `AGENTS.md:147-149` amended to name three
  workspaces; the Tauri window; a renderer built exactly as
  `apps/inference/shell/ui` is (Vite, `@hearthscale/ui`, one HTML entry); the
  `latest.yml` read; the download with progress; the `sha512` check; the
  WebView2 registry probe and Microsoft's silent runtime install where it finds
  none; `ShellExecute` of the package with `/S`, and `/D=<path>` last and
  unquoted when a path was chosen; the launch of the installed client and the
  window held until the client's first window is up. The manifest name, the
  step list and the program it hands over to are build configuration of the one
  crate, so slice 13 adds the server's download without a second program.
- `/docs/install/` naming the versioned package for the machine that cannot run
  the bootstrapper. The download page's URLs land in slice 8, with the release
  that first has an asset behind them.
- The steps the window draws come from plan 12. Until they exist it draws the
  payload's progress and nothing else, which is all the mechanics need to
  prove.
  _Verified:_ against the mock feed slice 5 built, on a Windows account with no
  Hearthscale installed and the repository checkout renamed away — the window
  opens in our design about a second after the double click and the download has
  already started; the payload lands, its `sha512` matches, the package runs
  silently and the install tree matches slice 4's; the client starts and the
  installer's window disappears only after the client's first window is up. Then:
  corrupt one byte of the served payload and confirm it is refused by name and
  nothing is installed; kill the network mid-download and confirm one named error
  and a retry that starts it again; run the installer on a Windows 10 image with
  no WebView2 runtime and confirm the runtime installs silently and the window
  then opens; run the same installer again over the installed product and confirm
  the package's own reinstall path is what happens.

_2026-09-09:_ **The `+crt-static` experiment passes, so the second choice is not
built.** `apps/installer/.cargo/config.toml` carries
`rustflags = ["-C", "target-feature=+crt-static"]` for
`x86_64-pc-windows-msvc`, and the whole Tauri dependency set links with it.
There is no second Windows machine here and no Windows 10 image without the
Visual C++ redistributable, so the import table stands in for that machine: the
bootstrapper's PE imports are advapi32, bcrypt, bcryptprimitives, comctl32,
dwmapi, gdi32, kernel32, ntdll, ole32, oleaut32, shell32, shlwapi, user32,
ws2_32 and one synch API set — **no `vcruntime140.dll`, no `msvcp140.dll` and no
`api-ms-win-crt-*`** — while `hearthscale-server.exe`, built from the same
toolchain without the flag, imports `VCRUNTIME140.dll`, `VCRUNTIME140_1.dll` and
seven `api-ms-win-crt-*` sets. The file opens and runs every verification below.

_2026-09-09:_ The bootstrapper is 8.0 MB with the release profile linked for
size (`lto`, one codegen unit, `opt-level = "s"`); the renderer's Inter and
JetBrains Mono faces and the design system's bundle are 1.3 MB of it.

_2026-09-09:_ **No `/D=<path>` is passed.** The step list that would let a user
choose a directory is plan 12's, so there is no chosen path, and a `/D` carrying
an invented default would be exactly the fact about the user this boundary
forbids. The package runs with `/S` alone and installs to its own per-user
default.

_2026-09-09:_ **The run belongs to the crate, not to the page.** WebView2
reclaims the renderer of a window nobody is looking at and reloads the page when
that window is raised again; a page that starts the run when it mounts therefore
starts a second download and a second silent install, which is what a first
build did. The crate starts the run in `setup`, keeps the step it has reached,
and the window reads that step when it opens and follows the events after it.

_2026-09-09:_ The manifest is read as electron-builder writes it: the name, the
size and the base64 `sha512` come from the first entry of the `files` list, and
the flat `path` and `sha512` below it name the same payload. The `server.yml`
slice 13's release job writes carries that list too, or the parse changes with
it.

_2026-09-09:_ **The runtime-absent path is written and read, not run.** WebView2
is installed on this machine: the probe finds
`HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}`
with `pv` `152.0.4191.66`, and the `HKCU` counterpart absent, which is the probe
answering yes on the first key. Microsoft's `/silent /install` of
`MicrosoftEdgeWebview2Setup.exe` is therefore built and unexercised, and the
Windows 10 image the verification names does not exist here.

_2026-09-09:_ Verification item 1 renames no checkout, for slice 4's reason: the
build ran from it, and it is in Dropbox. Nothing of Hearthscale was installed
when the run started, and the installer reached the mock feed with
`HEARTHSCALE_MOCK_UPDATES=1`, the same switch the client's updater reads. What
the runs showed: the window opened in our design 1.0 s after the launch with the
download already under way and 168.5 of 173.7 MB in; the payload's `sha512`
matched and the package ran silently in 35 s; the installed tree is slice 4's,
`bin\hearthscale.cmd`, `resources\app.asar`, `app.asar.unpacked`,
`host\{app-host.cjs,iroh-endpoint.cjs}`, `ui`, `bundled`, `themes`, `fonts`,
`THIRD-PARTY-NOTICES.md` and
`inference\{Hearthscale Server.exe,hearthd.exe,catalog.json,engines}`; the
client started 35 s in and its first visible window came up 6 s after that, with
the installer's window still on screen until the sample that saw it. The
corrupted copy was refused by name — "Hearthscale-0.1.1-x64.exe is damaged: it
does not match the checksum the release publishes. Nothing was installed." —
with no Retry, the damaged file deleted and no install tree. The feed killed
700 ms into the download named itself, "The download stopped. An existing
connection was forcibly closed by the remote host. (os error 10054)", and
offered Retry; with the feed restarted, Retry read the manifest again,
downloaded again and finished the install. The second run over the installed
product ran the package's own reinstall path — the whole tree replaced, one HKCU
uninstall entry before and after — and the silent uninstall afterwards left
`%LOCALAPPDATA%\Hearthscale` at exactly the entry count it had before it.

_2026-09-09:_ The first window the installed 0.1.1 client draws on this machine
is an error box: "The Hearthscale platform could not start. this.created is not
iterable". It is the packaged build of 2026-09-07 against a data root this
branch's platform has written since, and the cause was not traced here. The hand
over is what this slice verifies and it holds either way: what the installer
waits for is the first visible top-level window of the process it started.

**Slice 7 — Windows signing. [blocked: an Azure Trusted Signing account]**
_Goal:_ a signed installer, and a verified signature check on update.
_Changes:_ `win.azureSignOptions`, `win.publisherName`, the `afterPack` signing
pass over `resources\bin\` and `resources\inference\engines\`, the same
credentials signing both installer binaries and the server bundle of slice 13
through Tauri's own signing command, the TrustedSigning PowerShell module step
in the workflow, and the enumerate-the-signed-set line in the release checklist.
_Verified:_

1. Run the signed installer and confirm **the publisher name is shown and is
   correct** on it and on the elevation prompt. A SmartScreen reputation
   warning on a new certificate is expected and is **not** a failure; what is a
   failure is "Unknown publisher", a publisher name that is not Simon's, or a
   broken/expired signature.
2. Open `resources/app-update.yml` in the installed tree and confirm
   `publisherName` is present and matches the certificate subject.
3. Enumerate every `.exe`, `.dll` and `.node` in the bundle with
   `Get-AuthenticodeSignature` and confirm each is Valid — including the
   installer, `hearthd.exe` and every engine binary, which the `afterPack` pass
   and the installer's own step, not electron-builder's list, are responsible
   for.
4. `hearthscale doctor` in a shell opened **after** the install resolves; the
   same command in a shell opened **before** it does not, which is the expected
   Windows behaviour for an inherited environment.
5. Run one real update from a signed build to a signed build.

_2026-09-14:_ The Windows leg builds and publishes unsigned. The step that
stopped the leg on empty Azure secrets is deleted, and `release.yml` reads no
`AZURE_*` secret; SmartScreen warns on every Windows binary until the account
exists and this slice's changes land. Decided in `OPEN-QUESTIONS.md`, **An
unsigned Windows release reaches the feed**.

**Slice 8 — the release pipeline. [blocked: the releases repository and its PAT]**
_Goal:_ a tag produces a signed, uploaded release with no local steps.
_Changes:_ the public `T-R3x3r/hearthscale-releases` repository; the PAT
secret; `.github/workflows/release.yml` with `preflight`, the `build` matrix
and `release` — the client's electron-builder run, the server's
`cargo tauri build`, the two installers' build and signing step on the Windows
leg, the `server.yml` the release job writes, the upload step carrying
`repository:` and the asset-name contract above, the body written by the
workflow, `generate_release_notes` **not** used; `AGENTS.md` amended for the new
tree; `tools/release/stamp-version.mjs`, run first by `preflight` and by the
local `package` script, writing `apps/desktop/package.json`'s version into
`apps/inference/hearthd/Cargo.toml`, `apps/inference/shell/Cargo.toml` and
`apps/inference/shell/tauri.conf.json` before any cargo build and failing when
any of the four disagree afterwards; and the release checklist above run for the
first time. **And
the dead download path deleted in the same commit:**
`apps/api/src/routes/downloads.ts`, its `app.use` at `app.ts:52`,
`config.clientDmgPath` and `config.clientWindowsExePath`, and
`apps/landing/src/download.ts`'s sign-in branch — `download.ts` becomes the
public release URLs and `landingOs()`.
_Verified:_ push `v0.1.1`; read the version out of the client's About row, the
dashboard's version line (`apps/inference/shell/ui/src/App.tsx:304-306`) and both
installers' manifests, and confirm one string; the workflow builds, signs and
uploads to the releases repository; the release page shows the written body, the versioned
packages and the unversioned copies; the stable URL downloads the installer
with no sign-in and it installs 0.1.1 from the real feed; an installed 0.1.0
offers 0.1.1 and updates itself; the landing's Download button reaches the same
file signed out.

_2026-09-09:_ `.github/workflows/release.yml`, `tools/release/stamp-version.mjs`
and the `AGENTS.md` amendment are written; the repository, the PAT and the first
run wait on the block. The PAT secret is **`RELEASES_TOKEN`**, and the macOS leg
maps the Apple secrets that already exist: `APPLE_CERTIFICATE_P12` to `CSC_LINK`,
`APPLE_CERTIFICATE_PASSWORD` to `CSC_KEY_PASSWORD`, `APPLE_NOTARY_KEY_P8` to the
file `APPLE_API_KEY` names, `APPLE_NOTARY_KEY_ID` to `APPLE_API_KEY_ID` and
`APPLE_NOTARY_ISSUER_ID` to `APPLE_API_ISSUER`. There is no `APPLE_TEAM_ID`
secret and electron-builder's API-key notarisation does not need one.

_2026-09-09:_ The build leg's order differs from the listing above in one place:
`pnpm --filter @hearthscale/inference-ui build` runs **before** the cargo build
rather than after the staging, because the Tauri shell embeds `ui/dist` at
compile time and `cargo build -p hearthscale-server` fails outright without it.
The pnpm filter for the CLI is `hearthp`, which is that package's name.

_2026-09-09:_ Each matrix leg runs `stamp-version.mjs` itself, after its install
and before its cargo build: a leg checks the tree out again, so `preflight`'s
write reaches nothing. `preflight`'s run is what stops a release whose manifests
cannot be stamped before three legs spend an hour.

_2026-09-09:_ The two installer surfaces are one Windows step:
`pnpm --filter @hearthscale/installer-ui build`, then `cargo build --release` and
`cargo build --release --features server` in `apps/installer`, each followed by a
copy, because both write the same
`$CARGO_TARGET_DIR/release/hearthscale-installer.exe`.

_2026-09-09:_ Two of the Windows leg's steps wait on slice 13. The collection
step reads the Tauri bundler's output directory, which exists only once
`bundle.active` is `true`; and `cargo build --release --features server` does not
compile while the server's manifest, program and name are unwritten. Slice 13 is
what supplies both.

_2026-09-14:_ The public `T-R3x3r/hearthscale-releases` repository exists, with
one README commit so a release can carry a tag. `RELEASES_TOKEN` is still unset,
and the `v0.1.0` tag waits on it. The dead download path is deleted:
`downloads.ts`, its mount, the two config fields, and the landing's sign-in
branch with the `better-auth` dependency that carried it.

_2026-09-14:_ The first run of the tag, `v0.1.0`: `preflight` passed, and all three
legs failed in the cargo build. `tauri-build` checks every `bundle.resources` path at
compile time and `shell/bundle/` is staged, not checked in, so the staging step
now precedes the cargo build.

_2026-09-14:_ The second run: the macOS leg failed in the staging itself.
The macOS engine archive names each dylib by version through symbolic links,
and `flatten` in `tools/release/engines.mjs` followed them with `stat`, so a
link whose target had already moved answered ENOENT. It reads `lstat` and moves
a link as a link.

_2026-09-14:_ A review of the whole release path before the third run, with the
Windows leg's own failure confirming its first finding. The staging assembled
each engine in the temporary directory and renamed it into place, and a
Windows runner keeps its temporary directory on another drive, so the rename
answered EXDEV; the scratch directory is now beside the destination, a download
retries a dropped connection, and a name that appears twice across an engine's
archives is refused rather than overwritten. `CSC_LINK` was job-wide, and
electron-builder on Windows reads it as an Authenticode certificate; it is
exported on the macOS leg alone. The Schedules app's page (`ui.js`, `ui.css`)
is built from `ui/` and not checked in, and no step built it, so the client
shipped the app without its page; the step is added and the install-layout
check now runs on every platform and names the page. Tauri's bundler signs
the program and not its resources, so the notary would refuse the Server
bundle's engines; they are signed after staging from a keychain the leg
creates and deletes again. The signature check over the client bundle ran
its loop in a subshell and could not fail; it reads from process substitution.
The Linux Server's `bundle_root()` looked beside the executable, and Tauri's
AppImage keeps resources in `usr/lib/<product>`; the daemon looks there.
`stamp-version.mjs` stamps the installer's two manifests too. The Linux apt
line carries `libssl-dev` and `pkg-config` for `openssl-sys`. The Tauri CLI is
pinned to 2.11.4 and `cargo tauri build` runs in the shell crate. The asset
search is bounded to `bundle/<format>/`. `CARGO_TARGET_DIR` is spelled with
forward slashes on Windows, and the installer builds in a target directory of
its own. electron-builder's `npmRebuild` is off: the three native modules are
N-API or wasm, and the rebuild compiled `tree-sitter-bash`, which nothing
loads. The client's tray icon was an ICO on every platform, which Electron
decodes on Windows alone; macOS and Linux read `tray.png` and `tray@2x.png`,
regenerated by `web/brand/generate-icons.py`. Not changed: the engines are
Ubuntu 24.04 builds while the leg runs on 22.04 for the glibc floor, so a
22.04 host runs the client and not the engines; this waits on an engine set
built for the floor.

_2026-09-14:_ The macOS leg is removed from `release.yml`, and the release is
Windows and Linux. The leg's last run, on commit c9ee158, reached further than
any before it: the credentials passed a `notarytool history` read, the staged
engines were signed from a keychain the leg created, the Server bundle was
built, signed and notarised by Tauri's bundler, and the client's packaging
began. It stopped in `after-pack.mjs`, whose `codesign` names the identity
without a keychain and did not find it in the search list, because the leg
had deleted its own keychain and electron-builder's temporary one is not in
the list. Two things were learned on the way and are needed when the leg
returns: `APPLE_SIGNING_IDENTITY` must be read out of the certificate
(`security find-identity`), not carried as a secret, or Tauri's bundler
refuses the name; and `APPLE_NOTARY_KEY_P8` is base64 of the `.p8`, decoded
before the file is written. That pass is fixed the same day: `after-pack.mjs`
reads the keychain electron-builder imported the certificate into
(`packager.codeSigningInfo.value.keychainFile`) and names it on every
`codesign` call. What remains is the leg itself: restoring it from commit
c9ee158 to the matrix and the release assembly, and one green run. The whole
leg, as it stood, is in the workflow at that commit. The certificate is Andreas K.'s Developer ID, which Simon
accepted for these releases on 2026-09-14. The landing's macOS Download link
answers GitHub's 404 until the leg returns.

_2026-09-14:_ The first release, `v0.1.0`, is published on the feed from the
sixth run of the tag, on commit cacd82a, by the Windows and Linux legs; the
macOS leg's story is under slice 11. The release carries twelve assets:
`Hearthscale-0.1.0-x64.exe` (180 MB) with its blockmap and `latest.yml`,
`Hearthscale-0.1.0-x86_64.AppImage` (255 MB) with `latest-linux.yml` and its
unversioned copy, `Hearthscale-Setup-x64.exe` and
`Hearthscale-Server-Setup-x64.exe` (8.6 MB each, the same installer twice),
`Hearthscale-Server-0.1.0-x64.exe` (45 MB) with `server.yml`,
`Hearthscale-Server-x86_64.AppImage` (158 MB) and `hearthscale.apparmor`.
Every `latest/download/` URL of the asset-name contract answers 200 except the
two macOS names, and both manifests carry the version, the package name, its
size and its sha512. What this run did not verify from the list above: the
version read out of an installed client and the dashboard, an install from the
feed, and an update from one release to the next, all of which need an
installed build and a second release.

**Slice 9 — the web deploy pipeline, restored for the merge. [agent]**
_Goal:_ the day the branch reaches `main`, `hearthscale.com` and the api
deploy from the merged tree instead of silently freezing.
_Changes:_ `Dockerfile`, `.dockerignore`, `docker-compose.yml` and
`.github/workflows/deploy.yml`, all authored on this branch and written to the
shape decided above — the filtered four-package build, `apps/landing/dist` at
`FRONTEND_DIST`, the allow-list `shippable` job, the installer-staging and
broker plumbing deleted, no `ci.yml`. `AGENTS.md`'s CI sentence names two
workflows and says both run no tests.
_Verified:_ `docker compose up --build` on this machine, then against the built
image: the site loads, a `/docs/` page resolves with JavaScript disabled,
`/app.schema.json` returns JSON, `/api/health` returns 200 and an unknown
`/api/*` path returns the JSON 404. The live cutover runs after it, in this
order: the origin the api answers on and the Google redirect URI (plan 03's),
the waitlist export and the rehearsal against a copy, the drop and recreate of
the `hearthscale` schema alone, the push to `main`, the Cloudflare hostnames,
and a deploy polled on a URL only the new image serves. After it, one query
confirms the co-tenant's tables are where they were.

_2026-09-09:_ The four files are written and the mirror passes: the site answers
200, `/docs/keyboard/` answers 5 330 bytes of rendered HTML with no JavaScript,
`/api/health` answers 200 with `db: configured`, an unknown `/api` path answers
the JSON 404, and the api's start applies every migration into the empty
disposable database — seven relations in the `hearthscale` schema and nothing
outside it. The deployed copy carries `@hearthscale/ui/dist`, `react` and
`react-dom`, and `/ui/ui.css` serves. **`/app.schema.json` answers 404**: nothing
in the landing build copies that file today, and plan 11 slice 8 is the slice
that adds the copy and owns the check.

_2026-09-09:_ The image copies the whole context and then installs once, rather
than installing over the four manifests first. pnpm reinstalls before it runs a
script whose set of workspace projects has changed, so an install over a partial
tree is an install that happens again, once per filtered build. The install is
`--ignore-scripts`, because `nodeLinker: hoisted` materialises one flat
`node_modules` for the whole lockfile whatever `--filter` selects, and `node-pty`
then wants a C++ toolchain the Alpine image does not carry.

_2026-09-09:_ `packages/ui`'s two icon generators resolved `remixicon` at
`packages/ui/node_modules/`, which a clean hoisted install does not create — the
folder exists on this machine only as a leftover of the isolated linker. Both now
resolve the package through Node, which is what let the image build the design
system at all.

_2026-09-09:_ The deploy workflow carries `PUBLIC_URL: https://app.hearthscale.com`.
Plan 03 slice 7 moves the api's origin to the apex, and that slice changes this
value. `ADMIN_EMAILS` stays in the app container because `apps/api`'s
`auth/admin.ts` reads it; `INTERNAL_API_SECRET` and `ALLOWED_ORIGINS` are gone
with the broker, and `.gitignore`'s `/.release/` stanza went with the staging
step.

_2026-09-09:_ The mirror's Postgres could not take host port 5433 in this run:
another project's container on this machine already held it. The stack came up
with an override that drops the mapping, which changes nothing the verification
reads — the app reaches Postgres over the compose network either way.

_2026-09-14:_ The live cutover ran, in the order above minus the waitlist
export (the table held no rows): `DROP SCHEMA "hearthscale" CASCADE;` by hand,
the fast-forward push to `main`, and the deploy. The first image build failed:
`build-docs.mjs` reads `apps/desktop/src/renderer/src/shell/docs-map.json`,
which `.dockerignore`'s `apps/desktop` line excluded from the context, so that
one file is excepted, and `.dockerignore` joined the `shippable` allow-list,
because the build context is part of what an image is built from. The
dispatched deploy went green, and the Lightsail rollout answered on the new
image about eight minutes later. Against the live host: `/docs/keyboard/`
answers 6 679 bytes of rendered HTML, zstd-encoded at the edge; `index.md`,
`/llms.txt` and `/llms-full.txt` carry their text types; `/app.schema.json` is
JSON; `/ui/ui.css` is CSS; `/docs/nonsense/` and its `index.md` answer 404; an
unknown `/api` path, the old download routes and the waitlist all answer the
JSON 404; `/api/health` answers 200 with `db: configured` and `auth:
configured`. The schema was recreated by the api's start: thirteen migrations
applied, the five end-state tables and the journal, and the co-tenant's
objects outside the schema are the same seven before and after.

**Slice 10 — macOS packaging. [agent]**
_Goal:_ the second platform, built on the same one version, ready for a Mac to
confirm.
_Changes:_ the `mac` block — `dmg` **and** `zip`, `hardenedRuntime`, the two
entitlements — arm64 only; `asarUnpack` covering `**/*.node`; `node-pty`'s
`spawn-helper` keeping its executable bit; the `macos-15` leg of the build
matrix; `stage-inference.mjs` staging the macOS arm64 engine set and the Server
bundle; the POSIX `hearthscale` shim staged into `Contents/Resources`,
executable, running the bundled Node over the `hearthp` bundle — the file
`/docs/install/`'s `ln -s` line targets.
_Verified now, on the runner and on this machine:_ the macOS leg builds and
produces the DMG, the ZIP, the blockmap and `latest-mac.yml`; the runner
enumerates the built bundle and confirms every `extraResources` entry is inside
`Contents/Resources`, that every `.node` is unpacked and that `spawn-helper` is
still executable; the mounted DMG's tree is read from the runner's artefact.
_Verified later, by Simon on an Apple-silicon Mac:_ install from the DMG,
Gatekeeper's first launch, link the shim and run `hearthscale doctor` from a
fresh shell, enable an app, open a session, run one `bash` call
against plan 05's Seatbelt provider, watch a Metal engine load a model, and run
one update that relaunches by itself. **Plan 06's terminal pass runs in that
sitting**, because it is the machine that can show `$SHELL` selection, the
`spawn-helper` executable bit and the signed `.node`.

_2026-09-09:_ The `mac` block is written, the leg is written, and **no runner
has run it**: a dispatch of `release.yml` is Simon's to make, and it needs
`RELEASES_TOKEN` and the Azure secrets to exist as well, because the Windows
leg fails by design without them. What this machine could check, it checked:
the whole `build` block validates against electron-builder's own
`app-builder-lib/scheme.json`, and the Windows package rebuilds clean over the
shared changes, with `win-unpacked\resources` still holding the install layout
this plan prints.

_2026-09-09:_ The version in the asset name is electron-builder's own default
and not a written pattern. The root `artifactName` moved into `win`, because
one pattern cannot spell three platforms; with none set, the DMG is
`${productName}-${version}-${arch}.${ext}` and the ZIP
`${productName}-${version}-${arch}-mac.${ext}`, which are exactly
`Hearthscale-<version>-arm64.dmg` and `Hearthscale-<version>-arm64-mac.zip`.
The AppImage's default is the same shape, so the Linux slice adds a target and
no name.

_2026-09-09:_ The Server program's staged shape is per platform, and so is the
path the client launches. Tauri's bundler writes
`Hearthscale Server.app` on macOS, whose executable inside keeps the crate's
name — `mainBinaryName` is unset, and Tauri then uses cargo's own output name —
so `stage-resources.mjs` copies the bundle whole into
`resources/inference/Hearthscale Server.app` and `main/index.ts` launches
`Contents/MacOS/hearthscale-server` under it. A bundle is sealed over its own
contents, so copying the executable alone would ship an unsigned program.
Linux stages the bare `hearthscale-server`. `server-app.ts` needed nothing: it
spawns, probes over HTTP and kills by signal, with no Windows-only call in it.

_2026-09-09:_ The build leg stages **after** `cargo tauri build` rather than
before it. The Server bundle is an output of that step and the client packages
it, so the older order staged a directory that did not exist yet. Nothing about
the Windows leg changes: both Rust programs still precede the staging.

_2026-09-09:_ The shim is `apps/hearthp/hearthscale`, committed executable
(mode `100755`), and it is one script for both POSIX platforms. It walks its
own symlink chain first, because `/docs/install/`'s `ln -s` line is what a user
runs and `$0` is then the link; from `Contents/Resources/bin` on macOS and
`resources/bin` inside the AppImage's mount, the client is two levels above,
under the name each platform's packager gives it — `MacOS/Hearthscale` and
`hearthscale`. The Linux slice's `linux` block therefore sets
`executableName: hearthscale`, and carries the same
`extraResources` entry the `mac` block does; `hearthscale.cmd` moved into
`win.extraFiles`, since on macOS a root `extraFiles` entry lands in `Contents`.

_2026-09-09:_ **The macOS client's Server child finds no engine set yet, and
`paths.rs` is what fixes it.** `hearthd`'s `bundle_root()` is the directory
beside the running executable. On Windows the Server program sits directly in
`resources\inference`, beside `hearthd.exe`, `catalog.json` and `engines\`, so
that expression is right. Inside an application bundle it resolves
`Hearthscale Server.app/Contents/MacOS`, which holds neither the client's
`resources/inference/engines` two levels above the bundle nor the copy the
Server bundle carries in its own `Contents/Resources`, so the catalogue and
every bundled engine are invisible to the daemon the client starts. The
standalone Server download reads the same way. `bundle_root()` climbing to
`Contents/Resources` when the executable is inside a `.app` is plan 01 slice
14's change, made the same day; without it a first run has no engine and no
curated model set. Which of the two engine copies the macOS daemon reads is
settled by that branch: the Server bundle's own, and not the client's
`resources/inference/engines`. The resolution is unrun on either side, because
no Mac is in the room.

_2026-09-09:_ `spawn-helper` is at
`node_modules/node-pty/prebuilds/darwin-arm64/spawn-helper`, beside the
`pty.node` it belongs to, and `unixTerminal.js` resolves it from the loaded
module's own directory — there is no `build/Release` in a published node-pty.
The leg checks the bit there rather than assuming electron-builder carried it:
this machine can only read a mode NTFS does not keep. The
`**/*.node` glob does its half already — the Windows package carries the
darwin-arm64 `pty.node` unpacked with the rest, and `app.asar` holds no
`.node` at all.

_2026-09-09:_ `apps/desktop/resources/icon.icns` is the ICNS
`apps/inference/shell/icons/` already carries, copied the way the `icon.ico`
and `icon.png` beside it were: each of those two is byte for byte a file of
that same directory. It holds `icp4` through `ic14`, 16 px to 1024 px.

_2026-09-10:_ **`web/brand/generate-icons.py` writes every icon.** The tile
(`web/brand/icon.svg`, the mark on a white rounded square) becomes the `.icns`,
the Linux PNG sets and the web app icons; the navy tile is gone. The bare mark
scaled to the width of the square becomes the Windows icons — gold for the client
(`icon.ico`, `icon.png`, the installer's `icon.ico`, the tray's own `tray.ico`),
white for the Server, whose dashboard title bar wears `<Lockup server>` — and the
site's favicons.

**Slice 11 — macOS signing and notarisation. [blocked: the Apple Developer ID]**
_Goal:_ a Mac trusts the build on its first launch, and the updater can swap it.
_Changes:_ `identity` and `notarize: true`; the Developer ID `.p12` and the App
Store Connect API key (`APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`,
`APPLE_TEAM_ID`) in repository secrets; the `afterSign` pass over every Mach-O
under `Contents/Resources`, run before notarisation; the same identity and the
same key signing and notarising the server bundle inside its own `tauri build`;
`disable-library-validation` tried both ways and kept only if the re-signed
third-party `.node` files refuse to load.
_Verified now, on the runner:_ `notarytool` accepts the submission and the
ticket staples; `codesign --verify --deep --strict --verbose=2` and
`spctl -a -t exec -vvv` pass on the shipped bundle; the signed set is
enumerated inside the bundle and every Mach-O is signed by the same identity.
_Verified later, by Simon on the Mac:_ Gatekeeper names him and no right-click
is needed, and one update from a signed build to a signed build relaunches by
itself — which on macOS is a signature check, not a convenience.

_2026-09-09:_ The configuration half is written; everything this slice verifies
needs the runner, and **no run was dispatched** — a `workflow_dispatch` of
`release.yml` with the version is Simon's to make. The Apple membership's
currency and the survival of the certificate's private key were not checked
from here either: the secrets exist under the names slice 8's note lists, and
whether the key behind `APPLE_CERTIFICATE_P12` still signs is what the first
run answers.

_2026-09-09:_ **The pass is `afterPack`, not `afterSign`.** electron-builder 26
notarises inside its signing step — `macPackager.sign` calls
`notarizeIfProvided` and only then does `doSignAfterPack` emit `afterSign` — so
a binary signed from an `afterSign` hook would land after the ticket was issued
and would break the app bundle's own seal as well.
`apps/desktop/scripts/after-pack.mjs` runs after `extraResources` are copied and
before the packager signs, which is the order this plan's text asks for. It sits
inside the client and not beside the release tools because electron-builder
refuses a hook path outside the root it resolves, and the root it resolves for
this tree is `apps/desktop`. It signs every Mach-O under
`Contents/Resources`, reading the magic rather than trusting an extension, and
treats a nested `.app` or `.framework` as one item, because signing a file
inside a bundle breaks that bundle's seal.

_2026-09-09:_ `identity` is **not** set. electron-builder's own documentation
for the key says that unset means it searches the keychain for a valid signing
certificate, which is the one `CSC_LINK` imported; naming it as well would be a
second source of truth for the same string.
`APPLE_SIGNING_IDENTITY` is what the `afterPack` pass and Tauri's bundler pass
to `codesign` directly, and both fail loudly when it is empty.

_2026-09-09:_ There is no `APPLE_TEAM_ID` secret and neither tool needs one:
both notarise with the App Store Connect key. They disagree over one variable
name, so the leg sets it per step — `APPLE_API_KEY` is the key **file's path**
to electron-builder and the key's **id** to Tauri, which takes the path as
`APPLE_API_KEY_PATH`. The credentials step writes the file once and exports
both path names; the Tauri step overrides `APPLE_API_KEY` with the id and adds
`APPLE_CERTIFICATE` and `APPLE_CERTIFICATE_PASSWORD`, which are that bundler's
names for the certificate `CSC_LINK` already carries.

_2026-09-09:_ The entitlements file is `apps/desktop/nsis/entitlements.mac.plist`
— `directories.buildResources` is `nsis`, for slice 4's reason — and it carries
the two entitlements this plan names and **not**
`com.apple.security.cs.disable-library-validation`. The runner run decides
whether the third one is needed: it is added only if the re-signed third-party
`.node` files refuse to load.

_2026-09-09:_ The enumeration this slice and slice 10 describe is written as
four steps of the macOS leg, each failing the leg loudly: every
`extraResources` entry present inside `Contents/Resources`; `bin/hearthscale`,
`hearthd`, the Server bundle's executable and node-pty's `spawn-helper` all
still executable; no `.node` left inside `app.asar`, read out of the archive's
own header; `codesign --verify --deep --strict --verbose=2` and
`spctl -a -t exec -vvv` over the bundle, `codesign --verify --strict` over every
Mach-O under `Contents/Resources`; and the DMG mounted, its tree listed and its
application and `Applications` link named.

**Slice 12 — Linux. [agent]**
_Goal:_ the third platform, and a first run that survives its two traps.
_Changes:_ the `linux` block with the AppImage target and the freedesktop icon
set; the `ubuntu-22.04` leg of the build matrix; `stage-inference.mjs` staging
the Linux x64 engine set and the Server bundle; the POSIX `hearthscale` shim
staged into the AppImage tree, executable, running the bundled Node over the
`hearthp` bundle — the file `/docs/install/`'s `ln -s` line targets; the
`/etc/apparmor.d/` profile shipped beside the artefact; `download.ts` gaining
the third arm.
_Verified now, in the Hyper-V Ubuntu 24.04 desktop guest this machine
provides, with WSL2 for the fence:_ the AppImage launches after the documented
`libfuse2t64` and AppArmor steps, and before them names the exact missing
piece; a `bash` tool call is fenced rather than asking; an update from the mock
feed downloads and relaunches with `APPIMAGE` set; an extracted copy reports
the named updater error instead of pretending to be up to date; the shim links
and `hearthscale doctor` runs from a fresh shell; plan 03's
Secret Service check — stop the daemon, run `hearthscale account link`, confirm
`secret-store-unavailable` — and plan 06's terminal pass run in the same guest.
_Verified later, by Simon on a real Linux desktop:_ the same first run on his
own hardware, and an engine loading on a real GPU, which a guest cannot show.

_2026-09-09:_ There is no Hyper-V guest on this machine — Hyper-V is not
installed and enabling it needs an administrator and a reboot — so every check
below ran in the WSL2 Ubuntu 24.04 distro under WSLg, as an ordinary user with a
desktop session's kernel keyring, which is the substitution plan 01 slice 14's
note already made. Two things that guest cannot give: AppArmor, which the WSL2
kernel does not enable, so the second trap cannot be provoked and the profile is
read by `apparmor_parser -Q` instead (it accepts it, warning only that the
kernel keeps no cache); and a compositor, since WSLg's GPU process does not
start and everything is drawn in software.

_2026-09-09:_ The `linux` block carries an `artifactName` after all, against
slice 10's note: the AppImage target's default is `Hearthscale-<version>.AppImage`
with no architecture in it, so the pattern is written out —
`Hearthscale-${version}-x86_64.${ext}` — and the built file is
`Hearthscale-0.1.0-x86_64.AppImage`, which is the name the download table prints
and the one the release job's unversioned copy is cut from. The rest of the
block is `AppImage` for `x64` alone, `executableName: hearthscale`,
`category: Development`, the shim under `extraResources` at `bin/hearthscale`,
and `icon: resources/icons` — a freedesktop set of seven `<size>x<size>.png`
copied from `web/brand/`, because `resources/icon.png` is 256 px and
electron-builder wants 512.

_2026-09-09:_ **`apps/desktop` pins `electron` to `43.4.0` rather than
`^43.4.0`, and without that no leg of the matrix builds.** electron-builder
reads the installed version from `<projectDir>/node_modules/electron`; the
hoisted linker puts the package at the workspace root instead, so it falls back
to the range in `package.json` and stops with "Electron version … is a range".
The Windows package builds today only because `apps/desktop/node_modules` still
holds an older install of its own; a runner checks out a clean tree and has
none. `electron` 43.4.0 also publishes no install script — the runtime is
electron-builder's own download, and `node_modules/electron/dist` is never
needed for a package.

_2026-09-09:_ The first trap reads exactly as designed. A bare start on a distro
without the library ends in `dlopen(): error loading libfuse.so.2` followed by
the AppImage runtime's own three lines about FUSE, and
`apt install libfuse2t64` clears it. A rootfs with no desktop needs Chromium's
own libraries as well — the next start stopped at `libnspr4.so: cannot open
shared object file` — which is the guest's furnishing rather than a step a
desktop user takes, and `/docs/install/` says nothing about it.

_2026-09-09:_ **The `ln -s` line cannot be written for Linux, so
`/docs/install/`'s Linux section carries none.** An AppImage mounts itself at
`/tmp/.mount_Hearth<random>` for the life of one run — a dozen starts here gave
a dozen paths — and the mount is readable only by the user who started it, so a
link into `resources/bin` dies with the process that made it and works for
nobody else meanwhile. The shim itself is right: linked while the program ran,
`hearthscale` resolved through it, walked its symlink chain and reached
`cli.mjs` under the client's own Node. What is missing is a stable path to link,
and this slice writes no wrapper to invent one; what puts `hearthscale` on a
Linux PATH is a decision this plan has not made.

_2026-09-09:_ **The packaged CLI did not start at all, on any platform.** This is
the first slice to run it from a package since plan 06 added the terminal, and
two faults had accumulated in `apps/hearthp/build.mjs`: the banner declared
`createRequire`, a name a bundled dependency imports itself, so `cli.mjs` failed
to parse with "Identifier 'createRequire' has already been declared"; and
`node-pty` was bundled rather than external, so it looked for `pty.node` beside
the bundle and threw on load. The banner now binds the name privately and
`node-pty` is the fourth external, resolved from the unpacked `node_modules`
above the bundle exactly as the keychain and the sandbox helper are.

_2026-09-09:_ **The packaged Linux sandbox was not enforced, and now is.**
`@anthropic-ai/sandbox-runtime` runs its vendored `apply-seccomp` by path inside
the namespace, and the path it computed was inside `app.asar` — a name only
Node's own file reads resolve — so every fenced command died with
`apply-seccomp: Not a directory`, the Permissions page read "Not enforced, so
every shell command asks", and `hearthscale sandbox status` hung with its proxy
up and no `bwrap` child ever spawned. `packages/platform/src/sandbox.ts` now
passes `seccomp.applyPath`, the library's own option, pointing at the unpacked
copy beside the archive. The Permissions page then reads "Enforced through
bubblewrap and seccomp", and the CLI answers "read enforced · write enforced ·
net enforced · process tree". `asarUnpack` was never the problem: the file was
unpacked all along and only the name was wrong.

_2026-09-09:_ **The fenced `bash` call and plan 06's terminal pass were not
run.** An installed build has no chat app, which is slice 4's note of
2026-09-07, and the dev link that would supply one belongs to the CLI, which
cannot reach a running platform from a second shell on Linux (see the keyring
note below). With no app there is no session and no panel column, so the
terminal has nowhere to open. What stands in their place is the sandbox reading
above, taken from the installed client's own platform and through the packaged
CLI. Both wait on the first installed chat app, exactly as slice 4's note says.

_2026-09-09:_ **The platform's secret store on Linux is not the Secret
Service.** `@napi-rs/keyring` falls back to the kernel's keyutils store when no
`org.freedesktop.secrets` answers the bus, so `SecretStore.set` never fails for
a missing daemon; what it fails on is a session with no kernel keyring, which is
what `su` and a bare WSL2 login give, and the client then stops at boot with
"Couldn't access platform storage: KeyRevoked". Every check here therefore ran
inside `keyctl session`. Two consequences follow, and neither belongs to a
desktop that runs gnome-keyring: the token lives in the session keyring and is
gone at the next login, and no other shell can read it — which is why
`hearthscale doctor` from a fresh shell answers "no running daemon was found"
here and is Simon's check, not this one. Plan 03 slice 3 carries the same
finding for its own answer.

_2026-09-09:_ The update run is 0.1.0 to 0.1.1, since the checkout stands at
0.1.0 and no slice bumps it. The 0.1.1 AppImage, its `latest-linux.yml` and
nothing else went into the feed — an AppImage carries its block map inside
itself and electron-builder writes no `.blockmap` file for the target. With
`HEARTHSCALE_MOCK_UPDATES=1` the client found 0.1.1, read the embedded map with
a range request and then the whole file, and `quitAndInstall` replaced
`Hearthscale-0.1.0-x86_64.AppImage` with `Hearthscale-0.1.1-x86_64.AppImage`
under the new name and started it. The relaunched process reported
`currentVersion: 0.1.1`. It is started with **no arguments**: whatever the old
process was given is not passed on.

_2026-09-09:_ **An extracted copy did pretend nothing was wrong, and was
fixed.** `AppImageUpdater.isUpdaterActive()` logs "APPIMAGE env is not defined,
current application is not an AppImage" and answers false, and
`checkForUpdates()` then resolves to **null** with no error and no event, so the
General page sat at "Checking…" for ever. `updates.ts` now reads that null as
the failure it is and names it — "This copy cannot update itself. Run the file
as it was downloaded." — which is what the Updates section shows on a tree
unpacked with `--appimage-extract` and run with `APPIMAGE` unset.

_2026-09-09:_ Found while reading that section, and belonging to slice 6 rather
than here: with no mock feed, a check against the real releases repository fails
with GitHub's 404 and the Updates row prints `reason(e)` verbatim — the message,
every response header and the cookies, a wall of JSON in Settings. It is not a
Linux fault and no slice has read it before, because no earlier check ran the
updater against a repository with no releases in it.

_2026-09-09:_ `download.ts` gains no third arm here. Slice 8's own change list
rewrites that file to the public release URLs and `landingOs()` when the first
release runs, and that slice is blocked on the releases repository, so the Linux
arm lands with it; nothing in `apps/landing/src` was touched.

_2026-09-09:_ The profile is `apps/desktop/linux/hearthscale.apparmor`, outside
the `resources` tree the client reads at run time, and the Linux leg uploads it
beside the AppImage under that name. Its attachment is
`/**/Hearthscale-*.AppImage`, because the file's owner chooses where it lives
and a profile must name a path; it grants `userns` and nothing else. The leg
also installs `libarchive-tools`, since the staging script takes `bsdtar` on
Linux and one Linux engine asset is a zip. No `libfuse2` is installed on the
runner: nothing there runs an AppImage, and Tauri's own bundler extracts
`linuxdeploy` rather than mounting it.

**Slice 13 — the Hearthscale Server download. [agent]**
_Goal:_ a machine can lend compute without installing the client, and its
window is the client's window.
_Changes:_ `apps/inference/shell/tauri.conf.json` — `bundle.active` turned on
(it is `false` today), the NSIS, DMG and AppImage targets, the product name and
identifier moved from "Hearthscale Inference" and `com.hearthscale.inference` to
"Hearthscale Server" and `com.hearthscale.server` — including the consent
dialog's title (`shell/src/main.rs:112`), which is the approval surface this
download carries — the Windows bundle installing
the WebView2 runtime where a machine has none, the signing entries slice 7 and
slice 11 supply, and `decorations: false`; the build itself — the Windows, macOS
and Linux legs each run `cargo tauri build` with `CARGO_TARGET_DIR` outside the
checkout, by the same house rule `apps/inference` already follows, producing the
bundle slice 7 and slice 11 sign; the shell's window frame — the drag
region over `ui/src/App.tsx`'s header, our caption buttons from the `Win*Glyph`
set, and `.hs-shell` around the tree; the `--show` and `--no-tray` arguments
plan 01 owns on the shell, with Tauri's single-instance plugin forwarding either
to the copy already running; the tray label "Quit Hearthscale Server", drawn only
when the program runs alone;
the engine set and `catalog.json` staged into the bundle's resources by
`stage-inference.mjs`; the uninstall entry, over the `inference` data root that
already exists; the same version and the same signed set as the client, from the
same workflow run; **the server's build of slice 6's installer** — the same
crate configured to read `server.yml`, to draw the two-step list and to hand
over to the installed server — with the release job writing `server.yml` from
what the Tauri bundler produced; its three rows on the download page, the
Windows one pointing at `Hearthscale-Server-Setup-x64.exe`, and the
`/docs/install/` lines that name the versioned package behind it and say that a
new version is installed by running the current installer over it.
_Verified:_ run `Hearthscale-Server-Setup-x64.exe` against the mock feed on a
machine with no Hearthscale installed and confirm it opens in the same design
the client's installer does, shows its two steps, verifies the package's
`sha512`, runs it silently and hands over to the server's own window. Then
install Hearthscale Server beside Hearthscale Desktop on this
machine and confirm the client's tray still stops everything while the Server's
own tray appears only for a Server-only install, and that the client attaches to
that `hearthd` on the loopback port instead of starting a second Server app; put the two windows side by side and confirm one design —
title bar, lockup, caption buttons, glass and colourway — and that the
appearance set in the client is the one the server's window opens with, which is
one machine-shared file read over the local plane
(`hearthd/src/server.rs:382-389`); confirm the server's uninstall leaves the
`inference` data root and names it on screen. The macOS and Linux server
artefacts build on their own legs and are installed in slice 10's and slice 12's
sittings, where the WebKit webview's text and scrollbars are read against the
client's Chromium. Reaching a server from a second machine needs pairing, which
the launch build does not carry, so the approval question this window owns has
no knock to answer until the accept half ships.

_2026-09-09:_ **The bundle's resources are staged inside the crate.** Tauri
resolves `bundle.resources` against the directory that holds `tauri.conf.json`
and the Cargo target directory is outside the checkout, so
`apps/inference/scripts/stage.mjs` fills a second root,
`apps/inference/shell/bundle/`, and the map `"resources": { "bundle": "" }`
copies it to the package's resource root, structure preserved. It is 207 MB of
engine files inside the checkout, which `.gitignore` excludes and which on this
machine carries Dropbox's `com.dropbox.ignored` attribute so it never syncs. The
release job gained one step for it, `node scripts/stage.mjs --release`, before
`cargo tauri build`; the Linux leg's `libarchive-tools` is what that step needs
there.

_2026-09-09:_ `bundle.targets` is one list — `nsis`, `app`, `dmg`, `appimage` —
because the bundler keeps only what the host platform can write, so no leg needs
a `--bundles` argument and the Windows run produced the NSIS package alone.
`app` stands beside `dmg` because the client's macOS staging copies
`Hearthscale Server.app` out of the bundle directory.

_2026-09-09:_ **Where Tauri's NSIS package installs, which is not where
electron-builder's does.** `installMode: currentUser` writes
`$LOCALAPPDATA\<productName>`, so the tree is `%LOCALAPPDATA%\Hearthscale
Server\` and not `%LOCALAPPDATA%\Programs\…`, and the executable keeps the
crate's name, `hearthscale-server.exe`, because `mainBinaryName` is unset. The
resources land beside it — `engines\<engine>\` and `catalog.json` — which is
exactly where `paths.rs`'s bundle root reads them, so the installed tree is
`hearthscale-server.exe`, `uninstall.exe`, `catalog.json` and `engines\`, and
nothing else. The installer's `PROGRAM` for the server build is that path, and
the two step sentences name it.

_2026-09-09:_ **A macOS `.app` puts those resources in `Contents/Resources`
while its executable is in `Contents/MacOS`**, so `hearthd`'s `bundle_root()`,
which is the directory beside the executable, finds no engines inside a `.app` —
neither the standalone Server's own copy nor the client's
`Contents/Resources/inference/engines`, since the client's macOS staging carries
the Server bundle whole. Plan 01 slice 14 owns that resolution, slice 10's note
records it, and the Windows bundle needs no change. Which of the two copies the
macOS daemon reads is what decides whether the nested one is 61 MB of
duplication or the one that works.

_2026-09-09:_ **The uninstaller's first page is Tauri's own confirm page**, and
it carries Tauri's "Delete the application data" checkbox — which removes
`%APPDATA%\com.hearthscale.server` and `%LOCALAPPDATA%\com.hearthscale.server`,
the webview's own folders, and never the inference data root. The sentence this
slice owns is the `NSIS_HOOK_PREUNINSTALL` message box in
`apps/inference/shell/nsis/hooks.nsh`, shown after that page and before anything
is removed; Cancel there aborts the uninstall and leaves the tree whole. It
carries `/SD IDOK`, without which NSIS skips a message box in a silent run and
falls straight into the `Abort` beside it, and a silent uninstall then removes
nothing.

_2026-09-09:_ `server.yml` is written in the shape electron-builder writes
`latest.yml` in — `version`, a `files` list carrying `url`, `sha512` and `size`,
then the flat `path` and `sha512` — because one parser in `apps/installer` reads
both manifests and what it reads is the list. The four keys this plan names are
all in it, and the two manifests are one shape rather than two.

_2026-09-09:_ **The two-step list belongs to the crate, not to the page.**
`product::STEPS` is two sentences for the server build and empty for the
client's, the window asks for the product's name and its steps as it opens, and
one renderer therefore serves both downloads with no second design vocabulary
and no branch in the page. The client's list stays plan 12's to write.

_2026-09-09:_ **The three rows on the download page wait where slice 8 leaves
them.** `apps/landing/src/download.ts` is rewritten with the first real release,
so the rows land in that change rather than pointing at assets no release has;
`/docs/install/` carries the server's Windows lines now — the stable installer
URL, the versioned package behind it, and that a new version is installed by
running the current installer over the old one.

_2026-09-09:_ **What the client's Quit does and does not stop.** With both
downloads installed and the standalone Server started first, the client's boot
probe found `hearthd` on the loopback port and attached: one
`hearthscale-server` process for both, and no second Server app. Quit on the
client's tray then stopped every Electron process and left that Server and its
`llama-server` serving, because `server-app.ts`'s `stop()` only ends a child it
owns — plan 01 slice 11's "attached to and owned by nobody". A Server the user
installed by itself is not the client's to stop, and its own tray's "Quit
Hearthscale Server" is what stops it; the slice text above reads "the Server it
attached to or started", and only the started half is the client's.

_2026-09-09:_ Verified on this machine, with nothing of Hearthscale installed at
the start. `Hearthscale-Server-Setup-x64.exe` against the mock feed
(`HEARTHSCALE_MOCK_UPDATES=1`): the window opened in the client's design about a
second after the launch, drew its two steps under the progress, checked the
package's `sha512`, ran it silently and handed over to the Server's own window
about nine seconds in — the whole run is
`hs-verify/slices/p12/10-13/shots/clean-*.png`, the served requests are
`feed.log`, and the installed tree is the one the note above prints. The
download stage itself is under one loopback second and no sample caught it; the
client's run in slice 6 is where that frame was read. Then the client's own
installer from the same feed: `%LOCALAPPDATA%\Programs\Hearthscale`, one
`hearthscale-server` process still, one tray each (`tray-two.png`), and the two
windows side by side in one design — title bar, lockup, caption buttons, glass
and colourway (`side-by-side.png`). The Purple colourway chosen on the client's
Appearance page reached the Server's window within its five-second read of
`/local/appearance` (`side-by-side-purple3-small.png`), and the appearance was
put back as it was. With the Server uninstalled, the client alone started its
Server child hidden and showed one tray icon, and Quit on it stopped the client,
the platform, that child and its engine. The uninstaller's page was read and
cancelled (`uninstall-page.png`, `unin-cancelled.png`), then run silently: the
program files and the HKCU entry went, `%LOCALAPPDATA%\Hearthscale` kept every
one of its entries. Both downloads were uninstalled at the end and no
Hearthscale process remains.

_2026-09-09:_ The version in the scratch feed is 0.1.0 for both downloads, which
is what `apps/desktop/package.json` carries; `stamp-version.mjs` is what makes
the Rust manifests agree at release time and it was not run for this sitting.

**There is no slice for `content-visibility`, transcript virtualisation or
realm `sandbox: true.`** They are in the Deferred table and in `SOMEDAY.md`
with their measurement triggers, and an item cannot be both scheduled and
deferred — a slice in the build order and a SOMEDAY entry with a trigger are
two different states for one item. "Gated on the numbers" means exactly this:
Slice 1 and Slice 3 produce the numbers, and if a number fires a trigger, the
item comes back with a written acceptance figure. Nothing here is built on a
guess that it might be needed.

---

## Open questions for Simon

None.

---

## What the older documents say that this plan supersedes

Each line is a statement in an older document that this plan makes false. No
replacement wording is proposed here; the decisions above are the plan of
record. `PLATFORM.md` and `DESKTOP.md` are archived under `docs/archive/` and
`docs/launch/` is the plan of record (2026-09-06); this list is what each of them
says that a reader must not carry forward.

### `docs/archive/PLATFORM.md`

- §1, line 44 — **"Three programs, two downloads, and a headless install."**
  The launch is a client download and a Hearthscale Server download per
  platform; the client download carries the client, `hearthp` and `hearthd` in
  one installed tree and draws the dashboard itself, and Hearthscale Server is
  the Tauri shell that already hosts the daemon; the headless install is
  deferred.
- §3.3, lines 207-209 — **"On a local install the desktop client probes
  `hearthp.json`; a live daemon is attached, otherwise the installed `hearthp`
  is spawned and owned."** The installed product carries no separate `hearthp`
  program to spawn.
- §3.3, lines 215-216 — **"each tray names the program it stops — 'Quit
  Hearthscale (platform)', 'Quit Hearthscale (inference)'."** The client
  download has one tray, stopping everything it installed, and its label is
  "Quit Hearthscale"; the rule survives, the example labels do not.
- §3.3, lines 227-230 — **"The desktop client updates the daemon it
  supervises. A headless install updates with `hearthscale update`."** The
  client and the platform are one artefact and update together;
  `hearthscale update` is not built. (The same bullet's `build` on `GET /hello`
  is left alone: it stays in canon and stays unbuilt.)
- §3.5, lines 252-257 — **"Programs install per user … to
  `%LOCALAPPDATA%\Programs\Hearthscale\{Client,Platform,Inference}`"** and
  **"Data roots are siblings under one
  `%LOCALAPPDATA%\Hearthscale\{client,platform,inference}`"**. There is one
  program folder, not three, and the client's data root is `desktop`.
- §3.5, lines 258-260 — **"the same binary with `--uninstall` as the
  uninstaller"** and **"Start-menu shortcuts per program"**. The NSIS package
  writes the uninstall entry and its own uninstaller. The rest of the sentence
  stands: the installer is drawn from `packages/ui`, and there is one HKCU
  uninstall entry.
- §3.5, lines 266-268 — **"the three offerings are compositions assembled at
  release."** There are two: the client download and Hearthscale Server, both
  composed in one release run. The same sentence's "the payload is streamed
  from our own origin with our own progress UI" is **not** superseded — the
  installer above is that sentence built.
- §11, line 1785 — **"`apps/api` and `packages/db` survive as the device
  directory, the download endpoints and the waitlist."** The download endpoints
  are deleted; the payload is public.
- §12, line 1848 — **"api/ the directory service, the download endpoints, the
  waitlist."** The same deletion. §12's tree also names no `.github/`, no
  `Dockerfile`, no `tools/release/` and no `apps/installer`, all of which this
  plan adds.
- §13 Slice 5, line 1953 — **"the sandbox, Windows only"** as the shape of the
  product. macOS and Linux ship at launch; plan 05 builds their providers.
- §14, line 2191 — **"The Windows code-signing certificate"** as blocked on a
  human. The purchase is decided; only the account creation remains.

### `docs/archive/DESKTOP.md`

- Slice 2, lines 312-313 — **"The three General rows (launch at login, start
  minimized, automatic updates) stay as `comingSoon` rows with no state and no
  write."** The updates row becomes the Updates section, renamed "Check for
  updates automatically"; the other two stay `comingSoon`.

### `docs/SOMEDAY.md`

- Release engineering, lines 188-190 — **"CI for build, packaging and signing
  only (not tests) … The family installer's design pass. Payload hosting."**
  The first clause is built as two workflows and payload hosting is the public
  releases repository. The family installer's design pass is not deferred: it
  is the installer above, and its flow is plan 12's.

---

## Deferred

| Deferred                                                                                                                                                                                             | Trigger that brings it back                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A second release channel (Nightly): the version regex, the offer guard, the channel setting and a scheduled build                                                                                    | someone other than Simon running pre-release builds. Adding it is one more manifest file and renames nothing published                                                    |
| The headless install, `hearthscale update`, and the pending knock printed in `hearthd`'s terminal output — an interactive prompt where a TTY is attached, `hearthd grant <endpointId>` where none is | a machine with no screen that must serve                                                                                                                                  |
| Splitting `hearthp` into its own process                                                                                                                                                             | the headless install, or a platform crash that takes the window with it                                                                                                   |
| The iroh **accept** listener, §6.5 pairing and paired remote surfaces — the launch build dials and accepts nothing                                                                                   | plan 03's successor and a second machine. The dial half ships: `@number0/iroh`, its N-API binary and `iroh-endpoint.cjs` are in the payload with an explicit `workerPath` |
| macOS x64 and Linux arm64                                                                                                                                                                            | a user on either, and an engine table row for it                                                                                                                          |
| `deb`, `rpm`, `flatpak` and `snap` Linux targets                                                                                                                                                     | a distribution relationship worth the packaging it costs                                                                                                                  |
| Evicting an idle app-host fork                                                                                                                                                                       | scenario 6 pricing a host high enough that three idle apps matter                                                                                                         |
| An in-app updater for Hearthscale Server — Tauri's own, with the second signing key and second manifest it needs                                                                                     | a server on a machine its user does not sit at, which needs pairing first. Until then the current installer run over it is the update                                     |
| Release notes rendered in the app                                                                                                                                                                    | a release whose changes someone other than Simon must read                                                                                                                |
| Staged rollouts                                                                                                                                                                                      | more installs than can be watched by hand                                                                                                                                 |
| The installer running a second time as a repair path                                                                                                                                                 | a repair that reinstalling the package over the top cannot serve. It is a first-install program, run once per machine                                                     |
| A user-visible resource panel; a Rust `sysinfo` sampler                                                                                                                                              | a support question `hearthscale doctor` cannot answer                                                                                                                     |
| React Compiler; transcript virtualisation; `content-visibility`                                                                                                                                      | Slice 1 and Slice 3 numbers naming renderer CPU or Blink memory as the limit. There is no slice for these; a deferred item is not also scheduled                          |
| Realms at `sandbox: true`                                                                                                                                                                            | a per-realm floor high enough to pay for losing ESM preloads                                                                                                              |
| The browser panel moved to `WebContentsView`                                                                                                                                                         | Electron announcing a removal date for `<webview>`                                                                                                                        |
| Discarding idle browser tabs                                                                                                                                                                         | scenario 3 showing tab count as the dominant term                                                                                                                         |
| A crash reporter                                                                                                                                                                                     | never — §3.4 decides "no telemetry and no crash reporter"; `hearthscale doctor --bundle` is the path                                                                      |
