# 10 — Distribution, updates, signing and performance

Date: 2026-09-05. Branch `feat/greenfield` at `f7fbde2`. Owner: Simon.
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

| Line | Path |
| --- | --- |
| `main/index.ts:67` | `join(import.meta.dirname,'..','..','..','..','bundled')` |
| `main/index.ts:68` | `join(…,'..','..','..','..','packages','ui','dist')` |
| `main/index.ts:147-149` | `join(import.meta.dirname,'../../resources/themes')`, `.../fonts` |
| `main/index.ts:186` | `join(import.meta.dirname,'../../resources/icon.png')` |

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

### The client's own update surface is a dimmed row

`apps/desktop/src/renderer/src/shell/settings/pages/General.tsx` is fourteen
lines: a `SettingsTitle` and three `ToggleRow`s — "Launch at startup", "Start
minimized", "Automatic updates" — all `on={false} comingSoon`, writing nothing.
`DESKTOP.md` Slice 2 line 312 pins that state: **"The three General rows
(launch at login, start minimized, automatic updates) stay as `comingSoon` rows
with no state and no write."**

`GET /hello` does not carry a build. `packages/contract/src/platform.ts:533`
defines `PlatformHello` with `api`, `instanceId`, `identity`, `node`,
`inference`, `seq`, `catalogSeq`, `index`, `sandbox`, `running` — and no
`build`, although `PLATFORM.md` §3.3 says **"`GET /hello` carries `build` and
`api`; a client on another major gets a card naming the machine to update."**
That gap stays open after this plan and the reason is written out under
"Provides": with one installer, the client and the platform are always the same
build, so nothing at launch reads a `build` field and nothing draws the card.

### Canon, and where the shipped shape has already left it

From `_research/codebase-canon-digest.md` §10 and `docs/PLATFORM.md` §1, §3.3,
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

| # | Defect | Where |
| --- | --- | --- |
| 1 | Realms are created and never destroyed; `hide()` only calls `removeChildView` | `main/realms.ts:117-146`, `173-179` |
| 2 | Hidden headless browse windows are `show:false` **and** `backgroundThrottling:false`, unbounded, closed only by an explicit `hs:hb:close` | `main/index.ts:336-372` |
| 3 | Every right-panel tab stays mounted (`display:none`), so N tabs are N live guests | `RightPanel.tsx:504-513`, `1069`, `1588` |
| 4 | `Shell.memory` is never pruned; it keeps drafts, attachment paths and a whole `PanelState` for every session visited since launch, including deleted ones | `Shell.tsx:160`, written at `412-421`, `707` |
| 5 | `hearthp` pins every session it opens: `loaded = new Map<string, Loaded>()`, deleted only on session delete | `packages/agent/src/session/store.ts:49` |
| 6 | `JSON.stringify(chatMessages).length` recomputed on every entry change — O(n²) allocation over a session | `ChatView.tsx:808` |
| 7 | `siteIcons.tsx`'s module-level `const cache = new Map<string, string \| null>()` keeps a favicon **data URL** per origin for the window's life, uncapped | `apps/desktop/src/renderer/src/siteIcons.tsx:8` |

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
although `DESKTOP.md` Slice 4 asked for that poll to be lifted and shared; the
Windows caption hover polls the cursor every 60 ms while the pointer is near the
bar (`main/index.ts:474-495`), self-cancelling after 2 s.

Process count today, with three apps installed, two browser tabs, one file
preview and a model loaded: roughly **17 OS processes**. The digest's
conclusion is the one this plan takes: *"Hearthscale's memory curve is dominated
by the count of live renderers and Node forks, not by the shell's own JS.
Micro-optimising React before capping renderer count optimises the wrong term."*

The only performance canon is `PLATFORM.md` §16 Evidence. It carries no idle
memory row at all — no working set, no per-renderer figure, no floor. There is
nothing to regress against.

---

## What we copy, and from whom

**Adopted as dependencies.** `electron-builder` 26.x and `electron-updater`
6.x, both MIT. Both are the default answer in 2026 and support GitHub Releases,
generic HTTP(S), S3, R2, Keygen and Bitbucket, so a later move off GitHub is a
config change, not a rewrite
(<https://www.electron.build/docs/features/auto-update/>). Windows target is
**NSIS**: Squirrel.Windows is deprecated and unsupported by electron-updater's
simplified auto-update, and MSIX is for the Microsoft Store, which does its own
updating (<https://www.electron.build/docs/win/>).

**Copied from T3 Code** — the local clone at
`C:\Users\Bebob\AppData\Local\t3code-src`, the `pingdotgg/t3code` monorepo, MIT,
"Copyright (c) 2026 T3 Tools Inc.". Everything below was read out of that tree
by `_research/ext-t3-updater.md` and `_research/ext-electron-performance.md`.
Copied as **design**, written fresh in our own style — none of their code is
pasted, and none of their Effect plumbing comes with it:

| Idea | Where in T3 | Why we take it |
| --- | --- | --- |
| Build with `--publish never`, upload in a separate CI step | `scripts/build-desktop-artifact.ts`; `softprops/action-gh-release@v3` | the build job never holds a release token |
| The publish block exists only so electron-builder writes a correct `app-update.yml` and `latest.yml` | same | one source of truth for the feed |
| Channel is a property of the **version string**, via one regex, applied identically at build and at runtime | `updateChannels.ts`, `build-desktop-artifact.ts`, `/-nightly\.\d{8}\.\d+$/` | a build's channel cannot drift from its config |
| Discard an offer whose version does not match the selected channel | `handleUpdateAvailable` | a mis-tagged asset can never cross channels |
| `autoDownload=false` and `autoInstallOnAppQuit=false`; the user presses every button | `DesktopUpdates.ts` | this is what lets a drain run before the restart |
| One action mutex over check / download / install / channel change | `tryStartUpdateAction` | the four actions can never interleave |
| Pure reducers for the update state, effects kept outside | `updates/updateMachine.ts` | the whole state is one small file with no Electron in it |
| Force `allowDowngrade` for one check while switching channel | `setChannel` | Nightly → Stable offers the stable build at once, even though it sorts lower |
| Throttle the download-progress IPC to each 10 % step | `shouldBroadcastDownloadProgress` | a progress bar must not be a message storm |
| Release `before-quit-for-update` from any quit guard | `DesktopLifecycle.ts` | without it, macOS never relaunches after an update |
| A mock update server plus an env flag that swaps the feed to `{provider:'generic'}` | `scripts/mock-update-server.ts`, `T3CODE_DESKTOP_MOCK_UPDATES=1` | the only way to verify the flow by hand without cutting a public release |
| Separate concurrency groups for stable and nightly, `cancel-in-progress: false` | `.github/workflows/release.yml` | a nightly never blocks a tag, and a running publisher is never cancelled |
| Nightly version = base with the patch bumped, then `-nightly.<YYYYMMDD>.<run>` | `scripts/resolve-nightly-release.ts` | sorts above the last stable and below the next one |
| Skip the nightly when the last nightly tag's commit is HEAD | `check_changes` job | no build, no release, no CI minutes when nothing changed |
| Scope `backgroundThrottling:false` to a consumer, never as a permanent setting | `preview/Manager.ts:654-666` | the exact fix for our headless windows |
| Sample process metrics **only while a consumer is subscribed** | `DesktopTelemetryPublisher.ts:198` | a metrics poll that always runs is itself a battery bug |
| `workingSetSize * 1024` for bytes; `getAppMetrics` reports kilobytes | `DesktopTelemetryPublisher.ts:258-262` | the unit trap, in writing |

**Explicitly not copied from T3, and why each is theirs and not ours:**

- Effect and its tagged errors; the Rust `resource-monitor` sidecar (their
  `native/resource-monitor`, `sysinfo`, 1160 lines); the release-note laundering
  module (`updates/releaseNotes.ts`); the arm64-on-Intel warning and
  `setDisableDifferentialDownload`; the multi-architecture `latest-mac.yml`
  merge script; the AUR package; npm dist-tags; PR-preview builds; staged
  rollouts (`stagingPercentage`).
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
- **The sidebar update pill.** Replaced by the surface in D-h, which open
  question 9 puts in front of Simon.

**Verified vs inferred.** Every T3 file, line and behaviour above was read out
of the clone by the two digests. The 2026 vendor facts — Azure Trusted Signing
at **$9.99/month** Basic (5,000 signatures), individual eligibility with a
government photo ID and a selfie check, the possible Entra ID P2 snag on the
role assignment; the Apple Developer Program at **$99/year** with `notarytool`
(altool retired 2023-11-01); OV certificates at ~$200-300/year plus a hardware
token; EV no longer bypassing SmartScreen since 2024 — come from vendor pages
checked in September 2026 and **must be re-checked at purchase time**, not
taken from this document.

**Signature verification is not a formality.** On Windows electron-updater
compares the downloaded installer's Authenticode subject against the
`publisherName` baked into `app-update.yml` at build time. A missing
`publisherName` historically **skipped verification silently**; it now warns,
and electron-builder v28 will fail closed. The 2020 Doyensec bypass (shell
injection through a crafted filename in that check) is why this path gets a
line in the release checklist rather than a shrug.

---

## Design

### D-a. The launch download is one signed Windows installer

**Decision.** Launch ships **one artifact**: `Hearthscale-Setup-<version>-x64.exe`,
a per-user NSIS installer built by electron-builder, carrying the Electron
client, `hearthp` bundled into the same tree, `hearthd.exe`, the inference
dashboard shell, the Windows x64 default engine set and `catalog.json`, the
`bundled/` apps, `packages/ui/dist` and the shipped colourways and fonts. macOS
is a later slice; Linux is deferred.

Reasoning: the sandbox provider is Windows-only (`PLATFORM.md` §13 Slice 5 —
"the macOS and Linux providers report `none` and are unbuilt"), so a macOS
launch would ship a product where every shell command asks; and rule 4 says
verification is by hand on the real machine, which for macOS means a Mac that
does not exist here.

**Deleted and replaced.** `PLATFORM.md` §3.5's family installer — "one
installer for the family, drawn from `packages/ui`", "the payload is streamed
from our own origin with our own progress UI", three program folders under
`%LOCALAPPDATA%\Programs\Hearthscale\{Client,Platform,Inference}`, the same
binary with `--uninstall`. A bespoke installer costs its own UI, its own
payload host, its own signature check and its own update protocol; NSIS plus
electron-updater is the simplest thing that fully meets the requirement, and it
is what the owner asked for. What survives from §3.5 and stays binding: per-user
install with no admin prompt except the one elevated sandbox step; one HKCU
uninstall entry; **the uninstaller never touches a data root and names on
screen the data it leaves behind and where it is**; one version and one signed
set for the whole family.

Install layout:

```
%LOCALAPPDATA%\Programs\Hearthscale\
  Hearthscale.exe                 the client (and the Node that runs everything else)
  hearthscale.cmd                 the CLI shim, on the user PATH
  resources\app.asar              main, preload, renderer
  resources\app.asar.unpacked\    @napi-rs/keyring*, @anthropic-ai/sandbox-runtime
  resources\host\app-host.cjs     forked per app; outside the archive (see below)
  resources\ui\                   packages/ui/dist
  resources\bundled\              bundled/chat, bundled/browser
  resources\themes\  resources\fonts\
  resources\icon.ico  resources\icon.png    the window, the tray and the shortcuts
  resources\bin\hearthd.exe
  resources\bin\hearthscale-inference.exe   the dashboard shell (Tauri)
  resources\inference\catalog.json          the curated set of this release
  resources\inference\engines\<engine>-<build>-win-x64-vulkan\
%LOCALAPPDATA%\Hearthscale\{desktop,platform,inference}\   data roots, never touched by uninstall
```

`main/index.ts:67-68`, `147-149` and `186` change from four-directory climbs
into the repository to `process.resourcesPath` joins.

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
pnpm places beside it) and `@anthropic-ai/sandbox-runtime` go in `asarUnpack`
as globs, `**/node_modules/@napi-rs/keyring*/**` and
`**/node_modules/@anthropic-ai/sandbox-runtime/**` — both carry binaries, and
the sandbox helper resolves its vendored `srt-win.exe` relative to its own
`node_modules` location. They are the only two externals of the main bundle
(`electron.vite.config.ts`); everything else in `@hearthscale/platform` and
`@hearthscale/agent` is bundled by electron-vite, and the session index is
`node:sqlite` (`index-db.ts:9`), which is part of the runtime and needs no
native module.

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
Windows, not a defect, and Slice 6 verifies both cases so the difference is
known rather than discovered.

**The engine set and the dashboard ship in the installer, reconciling plan 01.**
Plan 01 D4 says the installer carries the platform's default engine set
"because a first run must work offline", and plan 01's own line 893 assigns
that installer to this plan. For Windows x64 that is llama.cpp Vulkan (35 MB),
`sd-cli` Vulkan (39 MB) and `whisper-bin-x64` (8.4 MB), about **82 MB** on top
of an Electron payload of roughly 120 MB. They land in `resources\inference\`,
not in a program folder of their own, because D-a deletes the three-folder
layout; `engines.json` still records `root: "programs"` for them, and the
`programs` root now resolves to `<resourcesPath>\inference\engines`. Only the
optional CUDA and ROCm packs a user chooses land in the data root, exactly as
plan 01 decides. Because the set is versioned with the release and replaced
whole, an update never re-downloads it; the blockmap delta on a patch release
is the changed engine files only, and the engines change rarely, so the usual
patch delta stays a few tens of megabytes.

The **inference dashboard ships as a second signed program in the same
installer**: `apps/inference/shell` is built with `bundle.active: false` today,
so nothing packages it, and plan 01 slice 7 makes it the only surface with
Discover — without it an installed product has no way to obtain a model at all.
It costs a second Rust build leg in the release workflow, a second Start-menu
shortcut, and one line in the signed-set enumeration. One version across both
legs, as §3.5 requires.

### D-b. The platform stays in the client process, and a tray keeps it serving

**Decision.** `hearthp` continues to run inside the Electron main process
(`main/index.ts:64`), and the client gains a **tray icon** whose menu is "Open
Hearthscale" and "Quit Hearthscale". `window-all-closed` no longer quits; the
2000 ms race at `main/index.ts:135-139` is deleted.

**The one tray's label.** §3.3 says "each tray names the program it stops", and
the wording it gives is "Quit Hearthscale (platform)" — written for a machine
with two trays, where the parenthesis tells the two apart. Here there is one
tray and it stops everything: the client, the platform inside it, and `hearthd`
when this process owns it. "Quit Hearthscale" is therefore the honest label and
the parenthesis would name one of the three things it stops. The copy is
Simon's; open question 4 carries it.

Reasoning: the split into a separate daemon process costs one Node process
floor (~35-45 MB) against an explicit "less memory usage" goal, and buys
nothing the launch needs — the update path is identical either way, and the
seam already exists in code, because `connectPlatform()` attaches to a live
daemon whenever the discovery file names one. What canon actually requires and
the code does not do is that **closing a window never stops serving**; a tray
delivers that without a second process. A headless install, which is the one
deployment that genuinely needs the split, is deferred.

**Canon change** (stated, not silent): §3.5's three installed programs become
three programs in one installed tree — the client (which hosts the platform),
`hearthd` and the dashboard shell. §1's "three programs, two downloads" becomes
"three planes, one download at launch". The split deployment stays canon for
the headless install. **§3.3's supervision clause is struck and rewritten in
the same change**: the line "On a local install the desktop client probes
`hearthp.json`; a live daemon is attached, otherwise the installed `hearthp` is
spawned and owned" (`PLATFORM.md:207-209`) is no longer true of the shipped
product, and leaving it beside the new tray sentence would put two opposite
decisions in canon. The replacement is in Canon changes below.

**The launch build serves loopback only, and this is stated rather than
implied.** `main/index.ts:73` starts the platform with `iroh: false`, and plan
03 keeps it that way — "§2 rule 14 and §13 keep the listener off; this plan
does not turn it on." So the shipped launch build binds no iroh listener: §6.5
pairing, paired remote surfaces and the remote-inference path are not in the
product this installer carries, and the canon change says so. The packaging
list follows from that: `@number0/iroh` is required only by
`packages/platform/host/iroh-endpoint.cjs`, which is loaded only when the
listener binds, so neither is in the payload. The day pairing lands, both enter
the packaging list and `IrohListener` is given an explicit `workerPath` from
the resources tree, because the worker path defaults to a file resolved
relative to the platform **source** (`packages/platform/src/iroh.ts:63-78`) and
a bundler moves it.

### D-c. `hearthd` is supervised by the client

**Decision.** At boot, after the platform is up, the client probes
`GET http://127.0.0.1:7283/control/health` (`server.rs:24`); if nothing answers
it spawns `resources/bin/hearthd.exe` and owns it, and stops it on the same
shutdown path. This is §3.3's rule — "The desktop client supervises `hearthd`
only where the server app is absent" — and without it an installed product has
no models.

**`hearthd`'s `/hello` is not this probe.** `server.rs:20` registers `/hello`
as `post(hello)` taking a `HelloRequest { contractVersion }` — the inference
contract handshake a dialling peer sends (`client.rs:105`), unrelated to
`hearthp`'s `GET /hello` and to `PlatformHello`. A GET on it answers 405, so
probing it would spawn a second `hearthd` over a live one at every boot.

**The written restart policy** §3.3 demands of every supervised process:

| Event | What the client does |
| --- | --- |
| `/control/health` answers 200 at boot | attach; own nothing; never spawn |
| the port answers, but not as `hearthd` (no `/control/health`, or a body that is not the health document) | a named error in the log and on the Compute page — "port 7283 is held by another program" — and no spawn, ever |
| the port is silent | spawn `resources/bin/hearthd.exe`, own the child |
| an owned child exits on its own | restart with backoff 1 s, 2 s, 4 s, 8 s, 16 s, capped at five restarts in ten minutes |
| the cap is reached | stop restarting; the Compute page's row shows the last exit code and the last line `hearthd` wrote, and a Retry button clears the counter |
| shutdown, when this process owns it | `POST /local/quit` (`server.rs:47`), wait up to 5 s for the process to exit, then kill |

`POST /local/quit` rather than a kill because `hearthd` owns its own engine
children — `Engine::kill` at `engine.rs:150` and its `Drop` at `158` stop
`llama-server` — and a hard kill of the parent orphans a `llama-server` holding
the GPU. Both the restart policy and the stop sequence are in Slice 4's
verification.

Model files are **not** in the installer: the model bundle is downloaded from
the dashboard's Discover, so a patch release stays a small delta and the
blockmap keeps helping. The engine binaries **are** in the installer (D-a),
which is what plan 01's "a first run must work offline" requires.

### D-d. The feed is a public releases repository on GitHub

**Decision.** Source stays private. A second, **public** repository — proposed
`T-R3x3r/hearthscale-releases`, holding no source, only releases — carries every
artifact and manifest. `publish` in the electron-builder config is
`{ provider: 'github', owner, repo: 'hearthscale-releases', releaseType:
'release' | 'prerelease', channel? }`, and the build always runs
`--publish never`; a separate workflow step uploads with
`softprops/action-gh-release@v3` using a fine-grained PAT scoped to
`contents:write` on the releases repository only.

Reasoning: the GitHub provider against a private repository would require
shipping a token to every client. A generic provider behind R2 is the
alternative and stays available as a one-line config change if hosting ever
moves.

**Canon change.** §3.5's "the payload is streamed from our own origin with our
own progress UI" is struck; the payload is a GitHub release asset and the
progress UI is electron-updater's `download-progress` rendered on the General
page. `SOMEDAY.md`'s "Payload hosting" line retires with it.

**And the download endpoints go with it.** Moving the payload to a release
asset makes `apps/api`'s download routes pointless, so rule 2 deletes them in
the same change rather than leaving them to rot. Canon names them twice —
`PLATFORM.md:1785` ("the **device directory**, the download endpoints and the
waitlist") and §12's tree at line 1848 ("api/ the directory service, the
download endpoints, the waitlist") — and both lines are struck in the Canon
changes below. **This plan owns the deletion**, because there is no landing
plan in the set to hand it to: `apps/api/src/routes/downloads.ts`, its
`app.use('/api', downloadsRouter)` at `app.ts:52`, `config.clientDmgPath` and
`config.clientWindowsExePath`, and the sign-in branch of
`apps/landing/src/download.ts` — `useDownloadHref` returns `appHomeHref()` to
signed-out visitors, which is exactly the session gate a public release asset
removes. `download.ts` becomes one exported constant, the public release URL,
and `landingOs()` keeps choosing between the Windows asset and (when macOS
lands) the macOS one. It lands in Slice 7, with the first real release, so the
button never points at a page that has no asset.

**The asset-name contract the download page consumes**, so a page and a
workflow cannot drift:

```
https://github.com/<owner>/hearthscale-releases/releases/latest/download/Hearthscale-Setup-x64.exe
```

— electron-builder's `artifactName` is `Hearthscale-Setup-${version}-${arch}.exe`
for the versioned asset, and the release step uploads a second copy under the
unversioned name above so the page needs no API call and no version string.

### D-e. Two channels, decided by the version string

**Decision.** Two feeds, `latest` and `nightly`, shown as **Stable** and
**Nightly**. A build's channel is a property of its version and is computed by
one regex used identically at build and at runtime:

```
NIGHTLY = /-nightly\.\d{8}\.\d+$/
channelOf(version) = NIGHTLY.test(version) ? 'nightly' : 'latest'
```

Stable versions are `x.y.z`, tagged `v<version>`. Nightly versions are the
current `apps/desktop/package.json` version with the pre-release stripped and
the patch bumped, then `-nightly.<YYYYMMDD>.<run number>` — so
`0.1.0` yields `0.1.1-nightly.20260906.14`, which sorts above `0.1.0` and below
`0.1.1`.

Channel behaviour:

| channel | `autoUpdater.channel` | allowPrerelease | allowDowngrade |
| --- | --- | --- | --- |
| latest | `latest` | false | false |
| nightly | `nightly` | true | true |

Switching to Stable from Nightly forces `allowDowngrade = true` for exactly one
check and restores it afterwards, so the stable build is offered immediately
even though it is the lower semver. Every offer is re-checked:
`channelOf(info.version) !== state.channel` discards it and reports no update.

**Why two channels.** The reason is the ask — "maybe even with a 'nightly'
pre release version which always gets the latest builds" — and nothing else. A
retrofit is cheap, not costly: electron-builder writes `latest.yml` for the
default channel and `<channel>.yml` for any other, so adding `nightly` later
adds one manifest file and renames nothing already published. The research
digest's own recommendation is the opposite of shipping both
(`_research/ext-t3-updater.md:682` — "Start with one channel. Add `nightly`
only when someone other than Simon is running builds"), and this plan's own
SOMEDAY trigger for in-app release notes is "someone other than Simon runs
Nightly". Open question 8 therefore also asks whether Nightly ships at launch
or waits; the regex, the offer guard and the channel chips are the same work
whenever it lands.

### D-f. The update state, and where it lives

**Decision.** One module in the main process, `apps/desktop/src/main/updates.ts`,
holding a pure reducer over one state object and a thin effect layer over
`electron-updater`'s `autoUpdater`. The renderer never imports
`electron-updater`.

```ts
type UpdateStatus =
  | 'disabled' | 'idle' | 'checking' | 'up-to-date'
  | 'available' | 'downloading' | 'downloaded' | 'installing' | 'error';

interface UpdateState {
  status: UpdateStatus;
  channel: 'latest' | 'nightly';   // the feed names; shown as Stable / Nightly
  currentVersion: string;          // app.getVersion()
  availableVersion: string | null;
  downloadedVersion: string | null;
  percent: number | null;
  checkedAt: string | null;        // ISO
  message: string | null;          // the human error text
  context: 'check' | 'download' | 'install' | null;
  /** Turns still running while the install drains, or null when no drain
   *  is in progress. Pushed as the drain proceeds. */
  draining: number | null;
}
```

`'installing'` and `draining` exist because D-g's sequence has a visible phase
between the press and the relaunch, and a state that cannot say "a drain is
running, three turns to go" cannot draw the line the General page is told to
draw.

Reducers, all `(state, …) => state`, all in one file with no Electron import:

- `onCheckStart` → `checking`, keeping `downloadedVersion` and pinning
  `percent: 100` when something is already on disk, so a routine poll never
  wipes an offer the user has seen.
- `onCheckFailure` → back to `downloaded` with `message: null` when a download
  is on disk (a network blip must not hide a ready install); otherwise `error`,
  `context: 'check'`.
- `onUpdateAvailable` → `available`, unless the version equals
  `downloadedVersion`, in which case `downloaded` at 100.
- `onNoUpdate` → `downloaded` if something is on disk, else `up-to-date`.
- `onDownloadStart` / `onDownloadProgress` / `onDownloadComplete` /
  `onDownloadFailure` (→ `available` when a version is still known, else
  `error`).
- `onInstallStart` → `installing`, `draining: <the running count>`;
  `onDrainProgress(n)` → `draining: n`; `onInstallFailure` → back to
  `downloaded` with `context: 'install'` and `draining: null`, which is the
  state `hs:update:install` resolves with.

One mutex, `let busy: 'check' | 'download' | 'install' | 'channel' | null`;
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
than hidden. Open question 5 puts the default in front of Simon with the
alternative, because it is the difference between a product that makes a call
on first launch and one that does not.

IPC (`hs:update:*`), all `invoke` except the push:

| Channel | Kind | Answer |
| --- | --- | --- |
| `hs:update:state` | invoke | `UpdateState` |
| `hs:update:check` | invoke | `UpdateState` |
| `hs:update:download` | invoke | `UpdateState` |
| `hs:update:install` | invoke | resolves with `UpdateState` when the install could not start; otherwise the app quits and nothing resolves |
| `hs:update:channel` | invoke | `UpdateState` (persists, resets, re-checks) |
| `hs:update:auto` | invoke | `UpdateState` (starts or stops the poll) |
| `hs:update:changed` | send | `UpdateState`, on every transition |

Storage: `<shared>/updates.json`, beside `appearance.json` and
`keybindings.json` — this is exactly D15's "machine-wide client preferences
live in `<shared>/*.json`". **The file holds only the keys the user set**:
`{ channel?: 'latest' | 'nightly', auto?: boolean }`, each written by the
action that set it and neither written by the other. Writing both together
would make the two settings write each other: flipping only the automatic-check
toggle would pin whichever channel happened to be in effect, and if a build of
the other channel were then installed directly from the releases page, the
offer guard `channelOf(info.version) !== state.channel` would discard every
offer and the row would report "up to date" for ever, with no way back except
deleting the file.

With `channel` absent the channel is `channelOf(app.getVersion())` — the
running build's own channel, read from the one input that cannot be wrong. That
is a derived value, not an invented default: a Nightly build installed by hand
follows Nightly until the user says otherwise. Slice 8 verifies it by
installing the other channel's build directly from the releases page and
confirming it still updates.

### D-g. The install sequence drains first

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
1. status must be 'downloaded'
2. the renderer shows a ShellConfirm:
     "Install Hearthscale <v> and restart?"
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

### D-h. The surface: the General page, and how a user learns

**Decision.** The update surface is a section on the existing General settings
page, built from `packages/ui` components that already exist —
`SettingsSection`, `InfoRow`, `SettingsButton`, `ToggleRow`, `ModeChip`. No new
component, and **this section adds no icon role**. (How many roles exist is
read from `packages/ui/src/shell-icons.tsx`, never carried in prose: a count
written down is a stale note the moment a mark lands, which §15 rule 20 calls a
defect.)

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
  Channel                     [ Stable ][ Nightly ]       two ModeChips
      Nightly follows the latest build and can switch back to stable at once.
```

D1 binds the copy: "a row shows a second line only when that line is data… never
an explanation". "Checked 4 minutes ago" and "0.1.1" are data. The one
explanation, on the channel row, is a `HelpTip`, not a second line.

**Discoverability, and it is open.** The recommendation is: while the status is
`downloaded`, the title bar's Settings mark carries a 6 px `--accent` dot, and
that is the whole badge — no pill, no toast, no banner. (D8's "never the accent
colour" governs the session status glyph, not this.) But the part of the ask
Simon singled out is T3's update flow *from within the app*, and T3's is a
sidebar pill with a spinner and a percentage plus a toast; a dot on the
Settings mark means a user who never opens Settings never learns an update is
ready. **Open question 9 carries the choice**, and Slice 5 waits on the answer.

**No in-app release notes at launch.** The `available` row's version text is a
link that opens
`https://github.com/<owner>/hearthscale-releases/releases/tag/v<version>`
through the preload's existing `openExternal` member. That page is the release
the workflow created in the releases repository, and its notes are the body the
workflow writes (D-j) — not GitHub's generated notes, which would be empty
because the releases repository holds no source. This deletes T3's whole
laundering module. Notes return with a trigger (Deferred).

**Canon change.** `DESKTOP.md` Slice 2's third `comingSoon` row is replaced by
this section, and the row is renamed: "Automatic updates" becomes **"Check for
updates automatically"**, because the product never downloads or installs on its
own and the old label would be a lie. "Launch at startup" and "Start minimized"
stay `comingSoon` — autostart defaults are open in §14 and belong to whichever
plan owns first-run behaviour.

### D-i. Signing

**Decision.** Windows: **Azure Trusted Signing**, individual identity in
Simon's own name, matching §14's "Signing identity: Individual, in the
developer's own name, on both platforms". `win.azureSignOptions` with the
publisher name, endpoint, certificate profile, code-signing account and the
`AZURE_TENANT_ID` / `AZURE_CLIENT_ID` / `AZURE_CLIENT_SECRET` service-principal
triple in repository secrets; SHA256 file and timestamp digests;
`http://timestamp.acs.microsoft.com`. No hardware token, no certificate file in
CI, ~$9.99/month.

`win.publisherName` is set **explicitly** to the certificate subject and the
release checklist verifies it landed in the packaged `resources/app-update.yml`,
so update signature verification is on and stays on when electron-builder v28
makes it fail closed.

macOS, when it lands: Developer ID Application, hardened runtime, entitlements,
`notarytool`, and **both `dmg` and `zip` targets** — Squirrel.Mac cannot read a
DMG, so the ZIP is the update payload even though users install from the DMG.

**No graceful fallback.** The release workflow **fails** when signing secrets
are absent. T3's "sign if the secrets happen to be there" is exactly the
fallback branch rule 3 forbids for a shipped path. A local
`pnpm --filter @hearthscale/desktop package` builds unsigned by design: that is
a developer build, not a release, and it never reaches the feed because
uploading is a separate step.

**The non-Electron binaries are signed by an explicit pass, not by hope.**
electron-builder signs the Electron executable and what it packs; `hearthd.exe`,
`hearthscale-inference.exe` and the engine binaries arrive through
`extraResources` and are outside that guarantee — which is precisely §15 rule
13's "a packager's 'sign everything' is scoped to a list you may not be on". So
an `afterPack` hook runs before the NSIS target is built and signs every `.exe`
and `.dll` under `resources\bin\` and `resources\inference\engines\` with the
same Trusted Signing credentials the app is signed with. The engine binaries
are third-party builds; plan 01 already puts them in "the release's signed set,
enumerated and verified inside the shipped bundle", so signing them here is
that decision, carried out.

§15 rule 13 also becomes a checklist line: after every release build, enumerate
every `.exe`, `.dll` and `.node` inside the shipped bundle with
`Get-AuthenticodeSignature` and confirm each is Valid.

**What a signature buys, stated so the by-hand check does not fail on a wrong
expectation.** Trusted Signing removes the "Unknown publisher" line and puts
Simon's name on the elevation prompt, which is what §14's chain needs. It does
**not** buy SmartScreen reputation: since 2024 even an EV certificate no longer
bypasses the reputation check, so "Windows protected your PC" can still appear
for a new publisher until installs accumulate. Slice 6's criterion is therefore
"the publisher name is shown and correct", not "no warning appears".

### D-j. The release pipeline

**Decision.** One workflow, `.github/workflows/release.yml`, in the private
repository, publishing to the public releases repository. It builds and signs
only — no tests, honouring rule 4 and `SOMEDAY.md`'s "CI for build, packaging
and signing only (not tests)".

```yaml
on:
  push:    { tags: ['v*.*.*', '!v*-nightly.*'] }     # stable = push a tag
  schedule: [{ cron: '38 3 * * *' }]                 # nightly, once a day
  workflow_dispatch:
    inputs: { channel: [stable, nightly], version: string }
concurrency:
  group: release-${{ nightly && 'nightly' || 'stable' }}
  cancel-in-progress: false
```

Jobs, and SOMEDAY's rule that "'should this run' and 'did it pass' are two jobs,
never one trigger filter" kept literally:

```
check_changes (schedule only: skip when the last nightly tag's commit is HEAD)
      |
   preflight (resolve version, tag, release name, prerelease, commit range)
      |
    build  (windows-latest x64)
             pnpm install
             pnpm --filter @hearthscale/ui build
             pnpm --filter @hearthscale/hearthp build      esbuild bundle + hearthscale.cmd
             pnpm --filter @hearthscale/desktop build      electron-vite -> out/
             cargo build --release -p hearthd
             cargo tauri build (the dashboard shell)
             node tools/release/stage-inference.mjs        -> apps/desktop/resources/bin, /inference
             electron-builder --win --x64 --publish never  afterPack signs resources/bin + engines
      |
   release (softprops/action-gh-release@v3, repository: <owner>/hearthscale-releases,
            prerelease, fail_on_unmatched_files, body written by the workflow)
```

**`pnpm --filter @hearthscale/desktop build` is not optional and is the line
most easily missed.** `apps/desktop`'s only build is `electron-vite build`,
which writes `out/main`, `out/preload` and `out/renderer`; electron-builder
packages `out/`, so without it the release carries no bundle or a stale one.
The `hearthp` esbuild bundle and `hearthscale.cmd` that Slice 4 adds are on the
same list for the same reason. **The same list is what a local
`pnpm --filter @hearthscale/desktop package` runs** — the `package` script
Slice 4 adds calls the same steps in the same order, so the by-hand build and
the release build cannot diverge.

Collected assets: `Hearthscale-Setup-<version>-x64.exe` and a copy uploaded as
`Hearthscale-Setup-x64.exe` for the download page's stable URL, `*.blockmap`,
`latest.yml` (or `nightly.yml`). The version is stamped from
`apps/desktop/package.json` and written into `apps/inference/hearthd/Cargo.toml`
and the Tauri config before the cargo builds, so "one version and one signed
set" (§3.5) holds across the toolchains without a second source of truth.
`CARGO_TARGET_DIR` is set outside the checkout, matching the house rule, which
is also why `stage-inference.mjs` reads `$CARGO_TARGET_DIR/release/` rather
than a path inside the repository.

**The two-repository mechanics, written out because T3's workflow assumes one
repository and this design has two:**

- The upload step passes `repository: <owner>/hearthscale-releases` with the
  fine-grained PAT; without it `softprops/action-gh-release` publishes to the
  repository the workflow runs in, which is the private one.
- **Build tags live in the private repository.** `v<version>` is pushed there
  and is what triggers a stable release; `check_changes` reads the last nightly
  tag from that same checkout, so `git tag --list` has something to read.
- The public release is created **against the releases repository's default
  branch head**, with `tag_name: v<version>`. The action creates that tag
  there; it names a commit in the releases repository, not the source commit,
  and nothing in the product resolves it to source.
- **`generate_release_notes` is not used.** It computes notes from the target
  repository's own history, and the releases repository holds no source, so
  every generated note would be empty. The workflow writes the body instead:
  the version, the date, the channel, and the commit range in the private
  repository as text. That body is what D-h's version link opens.

**Canon change.** `AGENTS.md:12-13` ("There are no CI workflows") stops being
true and is amended to name this one workflow and say plainly that it runs no
tests. `PLATFORM.md` §12's repository tree gains `.github/workflows/` and
`tools/release/`.

### D-k. Verification without cutting a release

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

### D-l. Performance: measure, then close the unbounded caches

**Decision.** No optimisation lands before a number exists.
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
rows whose pid is in that set. One shell call per sample, Windows only, which
is the launch target, and no dependency.

No renderer surface, no polling while the flag is off, no dependency. It
follows the `HEARTHSCALE_SHOT` and `HEARTHSCALE_DRIVE` precedent already in
`main/index.ts:557-589`.

Six scenarios, run by hand, each recording the table at every checkpoint:

1. Idle, one minute after boot. **This is the floor**, and it becomes the first
   memory row §16 has ever had.
2. Open three apps in turn, then leave all three. Expect three resident realm
   renderers — tests defect 1.
3. Open six browser tabs, close four. Expect two guests — tests defect 3.
4. Run a 200-turn session, then reload the shell; compare the shell's working
   set and read `webFrame.getResourceUsage()` on both sides. Tests defect 6 and
   the Blink image cache.
5. Drive a headless browse session and never call `hs:hb:close`. Expect a
   resident hidden renderer with non-zero CPU — tests defect 2.
6. Enable three apps and run one turn in each, then leave them alone for five
   minutes. Read `forks`. This prices an app host, and it is the scenario that
   decides whether idle app-host lifetime is a defect worth a fix. **Nothing in
   this plan evicts an idle app host**; if scenario 6 says it should, that is a
   named change with a measured reason, and it goes to Simon rather than being
   assumed here.

Then the fixes, in the order the numbers justify:

**1. Realms are evicted on idle.** `RealmManager.hide(appId)` starts a
`REALM_IDLE_MS = 60_000` timer; on expiry it calls
`realm.view.webContents.close()` and deletes both map entries. `show()` cancels
the timer. A realm is closed at once on app disable, revoke or delete. Only
`webContents.close()` reclaims the process — `removeChildView` and
`View.setVisible(false)` both leave the renderer alive.

**This is not "safe by contract", and the plan does not claim it is.** §7.8's
clause — "An app never rigs a runtime capability up out of its Node access — no
private timer instead of a schedule, no direct OS notification, no own
transcript store" — governs the app **backend's** Node access; it says nothing
about a realm persisting its UI state. §7.4 gives an app a `storage` capability
it *may* use, not a duty to use it. So evicting a realm can lose an app's
unsaved UI state, and whether that is acceptable is **open question 7**, not a
guarantee the contract already gives. If the guarantee is wanted, it is a
contract change with its own §7.4/§7.8 edits, listed under Canon changes — this
plan does not make it silently.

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
refreshes — which is what `DESKTOP.md` Slice 4 asked for and did not get.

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

| Concern | Owner |
| --- | --- |
| Packaging, signing, artifact naming | the release workflow, over `apps/desktop` |
| The update state machine, the feed, the install sequence | Electron **main** (`main/updates.ts`) |
| The update surface, the confirm, the badge | the **renderer** (General page, TitleBar) |
| `stopAccepting()`, the drain, the one shutdown path | `hearthp`, in the main process (`boot.ts`, `server.ts`) |
| Supervising `hearthd`: the health probe, the restart policy, the stop | Electron **main** |
| Model files, their downloads, the engine set at runtime | `hearthd` and the dashboard |
| Realm, guest and headless-window lifetime | Electron main (`realms.ts`, `index.ts`) |
| The session-log cache | `packages/agent` |
| The download page's URL and the `apps/api` deletion | this plan, in Slice 7 |

### What this plan assumes from other plans, and gives them

**Assumes.**

- **Plan 01 (inference).** It builds `hearthd`, the dashboard and the engine
  survey; this plan carries all three into the installer, signs them and stamps
  one version across the toolchains. The engine-set split is settled in D-a and
  not left to be discovered: the Windows x64 default set and `catalog.json` are
  in the installer, in `resources\inference\` rather than in a program folder
  of its own, and only the optional CUDA and ROCm packs land in the data root.
  Plan 01's D16 already assigns "the installer that carries the engine binaries
  into the programs root" to this plan; D-a is that sentence, made concrete,
  with the root changed because the programs root it names is deleted.
- **The settings plan (08)** owns the General page's other two rows and any nav
  regrouping.

**What this plan does not assume, because the owner does not exist.** There is
no landing plan in the set — plan 11 disowns `download.ts`, `SiteHeader`'s
links and the `PlanCard` copy as "the site's copy pass and distribution", and
plan 03 points at "the landing plan" that is not there. So **this plan takes
the download page's mechanics**: the public release URL, the stable
unversioned asset name (D-d), the deletion of `apps/api`'s download routes and
the rewrite of `apps/landing/src/download.ts`. It does not take the marketing
copy, which is nobody's yet and is not this plan's to write.

**First-run onboarding has no owner either**, and this plan does not invent
one. §3.5 says the installer ends in a first-run flow and §14 blocks its design
on a human; plan 01 hands "the onboarding step that offers the bundle choice"
here. Until an owner exists, the installed product's first run is what the
client already has: the Permissions page's elevated-sandbox button and the chat
app's enable card, reached by hand. The installer's last page opens the app and
says nothing else. That is stated so nobody reads a designed onboarding into
this plan's scope.

**Provides.** A signed Windows installer, which unblocks the elevated sandbox
step and therefore the quiet tier (§9, §13 Slice 5, §14). A public feed, a
stable download URL and the asset-name contract. `stopAccepting()` and the
bounded drain on `platform.close()`, which every future planned restart and
every tray Quit uses. A measured memory floor in §16, which every plan that
adds a pane, a realm or a guest is measured against. Realm eviction and
headless reaping, without which a terminal pane, a PR pane or a diff pane
compounds an existing leak.

**Deliberately not provided: `build` on `GET /hello`.** Nothing at launch reads
it: no slice in this plan draws the version-mismatch card, no other plan is
named as owning that card, and with one
installer the client and the platform are always the same build, so the card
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
the platform — a paired remote surface — and D-b puts pairing outside the
launch build. So §3.3's `build` clause stays in canon, unbuilt, and the plan
that builds the remote surface builds it: as an optional field in the
authenticated answer only, with `PLATFORM_API` bumped and every reader updated
in the same commit if it is ever made required.

---

## Build order

**Slice 1 — the numbers. [agent]**
*Goal:* know the floor before changing anything.
*Changes:* `main/index.ts` gains the `HEARTHSCALE_METRICS` sampler beside the
existing `HEARTHSCALE_SHOT` block; `startPlatform` returns `childPids()`, which
the sampler is the only caller of, so the `forks` column can see the app-host
and connector forks `getAppMetrics` cannot; nothing else.
*Verified:* run the six scenarios by hand on Simon's machine, read
`<data>/metrics.jsonl`, and write the idle floor plus the per-realm, per-guest,
per-headless-window and per-app-host costs into `PLATFORM.md` §16 as new rows.

**Slice 2 — close the unbounded caches. [blocked: open question 7, and only for
the realm eviction; the rest is agent work]**
*Goal:* memory stops growing with use.
*Changes:* `main/realms.ts` — the idle close timer, `webContents.close()`, map
deletion, close on disable/revoke/delete. `main/index.ts` — headless idle reap,
the reaped-session record, `hs:hb:exec` rejecting with a named error on a
session with no live window, `hs:hb:navigate` as the only creator, scoped
`setBackgroundThrottling`, the `backgroundThrottling: false` preference
**deleted**, the `faviconMisses` cap. `Shell.tsx` — prune `memory` on
`session/deleted` and `app/disabled`. `siteIcons.tsx` — the module cache capped
at 64 origins, oldest dropped.
*Verified:* re-run scenarios 1, 2, 3 and 5; three opened-and-left apps leave no
resident realm after a minute; six-then-four tabs leave two guests; drive a
browse session, wait past the five-minute idle window, then run one
`hs:hb:exec` and confirm the **named error** rather than an empty result, then
`hs:hb:navigate` and confirm a fresh window; open more than 64 origins in the
grants list and confirm the marks still draw with no refetch from the sites.

**Slice 3 — the remaining named hot spots. [agent]**
*Goal:* remove the O(n²) allocation and stop pinning every opened session.
*Changes:* `ChatView.tsx:808` replaced by a per-entry character count cached by
entry id and summed over the current path; `packages/agent/src/session/store.ts`
— idle eviction (no running turn, nothing read for `SESSION_IDLE_MS`), with
`frozen` and `repaired` moved into a per-session record that outlives the
transcript, and **`byId` kept**; `pages/App.tsx:82`'s own interval **deleted**;
`webFrame.clearCache()` on session switch **only if** scenario 4 justified it.
*Verified:* scenario 4 re-run — a 200-turn session, shell reload, working set
and `getResourceUsage()` compared; the context ring's percentage read before
and after a fork, a rewind and a branch switch, and confirmed to match a fresh
count each time; twenty sessions opened from the sidebar with `hearthp`'s heap
read before, after, and three minutes later; fill a disk to freeze one session,
leave it past `SESSION_IDLE_MS`, then append again and confirm it is still
refused.

**Slice 4 — packaging, the tray, and the one shutdown path. [agent; the
uninstall page's copy is Simon's to amend, and it is written out below]**
*Goal:* an installed Hearthscale that runs entirely from its own tree, and a
shutdown that drains.
*Changes:*
- A root `.npmrc` with `node-linker=hoisted`, and one `pnpm install`.
- `electron-builder` added to `apps/desktop`; a `package` script that runs the
  same step list as the release job's `build`.
- `build` block in `apps/desktop/package.json`: appId, productName,
  `artifactName`, `files`, `extraResources` for `host/app-host.cjs`,
  `bundled/`, `ui/`, `themes/`, `fonts/`, `icon.ico`, `icon.png`,
  `bin/hearthd.exe`, `bin/hearthscale-inference.exe`, `inference/catalog.json`
  and `inference/engines/`; `asarUnpack` globs
  `**/node_modules/@napi-rs/keyring*/**` and
  `**/node_modules/@anthropic-ai/sandbox-runtime/**`; NSIS per-user with
  `oneClick: false`, `differentialPackage: true`, an `installer.nsh` uninstall
  page, the PATH entry and the `WM_SETTINGCHANGE` broadcast.
- `tools/release/stage-inference.mjs`, run by hand for this slice:
  `node tools/release/stage-inference.mjs` copies
  `$CARGO_TARGET_DIR/release/hearthd.exe`, the Tauri dashboard executable, the
  three Windows x64 engine directories and `catalog.json` into
  `apps/desktop/resources/{bin,inference}`. It exists because
  `CARGO_TARGET_DIR` is outside the repository by house rule, so no
  `extraResources` entry can name a fixed repo-relative source.
- `main/index.ts:67-68,147-149,186` rewritten onto `process.resourcesPath` —
  the repository climbs **deleted**; `appHostPath` resolved to
  `resources/host/app-host.cjs`.
- A `hearthp` bundle step (esbuild, already a dependency of `apps/hearthp`) and
  `hearthscale.cmd`.
- `hearthd` supervision: the `/control/health` probe, the spawn, the restart
  policy of D-c, and `POST /local/quit` on shutdown.
- The tray ("Open Hearthscale", "Quit Hearthscale"), and the
  `window-all-closed` 2000 ms race **deleted**.
- `packages/platform/src/boot.ts` — the two-phase `close({ drainMs, onDraining })`
  of D-g; `stopAccepting()` on the routes that start work;
  `scheduler.close()` moved into phase 1.

*The uninstall page's copy, for Simon to amend before the build:*

> **Your data stays on this computer.**
> Uninstalling removes Hearthscale's program files. It does not touch your
> sessions, apps, grants, models or settings, which stay in:
> `%LOCALAPPDATA%\Hearthscale`
> Delete that folder by hand if you want them gone.

*Verified, first line first:*
1. Install the artifact on Simon's machine with the repository checkout renamed
   away. **Enable an app and confirm its host forks** — this is the check for
   the `app-host.cjs`/permission-model trap, and nothing else reaches it.
2. Open a session (proves the keychain resolved through the packaged tree) and
   run one `bash` tool call (proves the sandbox helper found its vendored
   `srt-win.exe`).
3. Kill `hearthd` from Task Manager and confirm it comes back with backoff;
   kill it five times inside ten minutes and confirm it stops coming back and
   the Compute page names the last exit code with a Retry.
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

**Slice 5 — the updater, against the mock feed. [blocked: open question 9, how
a user learns an update is ready]**
*Goal:* the whole in-app update flow, provable without a public release.
*Changes:* `electron-updater` added; `main/updates.ts` (reducer + effects +
mutex + poller); the `hs:update:*` IPC and the preload members;
`<shared>/updates.json`, written one key at a time; the General page's Updates
section replacing the `comingSoon` row; the badge open question 9 chooses; the
install sequence of D-g over the `close({ drainMs, onDraining })` Slice 4
built, and `before-quit-for-update`; `tools/release/mock-update-server.mjs` and
`HEARTHSCALE_MOCK_UPDATES`.
*Verified:* with the mock server serving a higher version — check finds it,
Download shows progress that moves in 10 % steps, Restart drains a running turn
("Finishing 1 turn…" counting down as it drains), the app relaunches on the new
version, and the badge is gone. Then: start a turn that will outlast 30 s,
press Restart, and confirm the bound cuts it and one named log line says how
many turns were still running. Then: kill the network mid-download and confirm
the row returns to `available` with a message; switch channels while
downloading and confirm the action is ignored; flip only the automatic-check
toggle and confirm `updates.json` gained `auto` and **not** `channel`.

**Slice 6 — Windows signing. [blocked: an Azure Trusted Signing account in
Simon's name]**
*Goal:* a signed installer, and a verified signature check on update.
*Changes:* `win.azureSignOptions`, `win.publisherName`, the `afterPack` signing
pass over `resources\bin\` and `resources\inference\engines\`, the
TrustedSigning PowerShell module step in the workflow, and the
enumerate-the-signed-set line in the release checklist.
*Verified:*
1. Install the signed artifact and confirm **the publisher name is shown and is
   correct**. A SmartScreen reputation warning on a new certificate is expected
   and is **not** a failure; what is a failure is "Unknown publisher", a
   publisher name that is not Simon's, or a broken/expired signature.
2. Open `resources/app-update.yml` in the installed tree and confirm
   `publisherName` is present and matches the certificate subject.
3. Enumerate every `.exe`, `.dll` and `.node` in the bundle with
   `Get-AuthenticodeSignature` and confirm each is Valid — including
   `hearthd.exe`, the dashboard shell and every engine binary, which the
   `afterPack` pass and not electron-builder's own list is responsible for.
4. `hearthscale doctor` in a shell opened **after** the install resolves; the
   same command in a shell opened **before** it does not, which is the expected
   Windows behaviour for an inherited environment.
5. Run one real update from a signed build to a signed build.

**Slice 7 — the release pipeline. [needs Simon: the releases repository's owner
and name]**
*Goal:* a tag produces a signed, uploaded release with no local steps.
*Changes:* the public releases repository; the PAT secret;
`.github/workflows/release.yml` with `check_changes`, `preflight`, `build`,
`release` — the upload step carrying `repository:`, the body written by the
workflow, `generate_release_notes` **not** used;
`tools/release/resolve-nightly-version.mjs`; `AGENTS.md` amended;
`PLATFORM.md` §12 tree amended; the release checklist appended to §13. **And
the dead download path deleted in the same commit:**
`apps/api/src/routes/downloads.ts`, its `app.use` at `app.ts:52`,
`config.clientDmgPath` and `config.clientWindowsExePath`, and
`apps/landing/src/download.ts`'s sign-in branch — `download.ts` becomes the
public release URL and `landingOs()`.
*Verified:* push `v0.1.1`; the workflow builds, signs and uploads to the
releases repository; the release page shows the written body and both asset
names; the stable unversioned URL downloads the installer with no sign-in; the
installed 0.1.0 offers 0.1.1 from the real feed and installs it; the landing's
Download button reaches the same file signed out.

**Slice 8 — the nightly channel end to end. [blocked: open question 8, does
Nightly ship at launch?]**
*Goal:* Nightly is a real, switchable channel.
*Changes:* the schedule trigger and the nightly version resolver wired; the
channel chips wired to `hs:update:channel`; the one-check `allowDowngrade`
window; the offer guard on `channelOf(version)`.
*Verified:* switch to Nightly and take a nightly build; switch back to Stable
and confirm the lower stable version is offered at once and installs; confirm a
stable client never sees a nightly asset; **install the other channel's build
directly from the releases page over a client that never chose a channel, and
confirm it still updates** — the check that `updates.json` never pins a channel
the user did not pick.

**Slice 9 — macOS. [blocked: a Mac to verify on, and the Developer ID identity
of §14]**
*Goal:* a second platform, on the same one version.
*Changes:* `mac` block with `dmg` **and** `zip`, hardened runtime,
entitlements, `notarytool`; the macOS leg of the build matrix; arm64 only.
*Verified:* install from the DMG on a Mac, update once, and confirm the app
relaunches by itself.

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

1. **Which public repository carries the releases?**
   The feed's owner and name are baked into every shipped `app-update.yml`, and
   changing them later means every installed client stops updating.
   *Recommended:* a new public `T-R3x3r/hearthscale-releases` holding no source.
   *If otherwise:* a `hearthscale` GitHub organisation costs nothing and reads
   better on the download page, but every release URL a user has bookmarked
   moves once; a generic provider behind Cloudflare R2 removes GitHub from the
   product entirely but adds a bucket, a CDN and a bill.

2. **Do you sign up for Azure Trusted Signing, in your own name?**
   Without a certificate, every download shows a SmartScreen warning **and** the
   elevated sandbox step cannot ship, which under §9 means `bash` asks on every
   call and the quiet tier does not exist.
   *Recommended:* yes — $9.99/month, no hardware token, a service principal in
   CI, and the "Individual, in the developer's own name" identity §14 already
   decided. Budget for a government photo ID and a selfie check, and watch for
   the reported Entra ID P2 licence requirement on the role assignment.
   *If otherwise:* launch is Windows-unsigned, the installer cannot elevate, and
   §9's quiet tier is struck from the launch scope in writing rather than left
   implied.

3. **Windows only at launch?**
   macOS costs a second signing identity, a notarisation step, a 10×-billed
   runner leg, and a Mac to verify on; and with no macOS sandbox provider every
   shell command would ask.
   *Recommended:* yes, Windows only; macOS is Slice 9 when a Mac exists.
   *If otherwise:* Slice 9 moves before Slice 7, the Apple identity's
   2027-02-01 expiry becomes urgent, and the landing's "macOS and Windows" copy
   stays true instead of needing a fix.

4. **Does the platform stay inside the Electron main process at launch?**
   Splitting it out costs one Node process (~35-45 MB) against your "less
   memory" ask and buys crash isolation plus the headless install.
   *Recommended:* keep it in process and ship the tray, so closing the window
   never stops serving; the seam already exists because the client attaches to a
   live daemon when one is running.
   *If otherwise:* Slice 4 grows a spawn-and-supervise step, the shutdown path
   moves to `SIGTERM`, and the headless install comes back into launch scope.
   *And the label, which is yours:* one tray now stops the client, the platform
   inside it and `hearthd`. §3.3's wording is "Quit Hearthscale (platform)",
   written for a machine with two trays. *Recommended:* "Quit Hearthscale".

5. **How often may the product check for updates on its own, and does the
   toggle ship on?**
   Every check is a network call the product makes without being asked, against
   "Nothing leaves the machine unless the user made it so". The default is the
   difference between a product that calls out on first launch and one that
   never does until asked.
   *Recommended:* the toggle ships **on**; one check 15 seconds after start,
   then every 6 hours; off means no call at all. The call is one HTTPS GET of
   `latest.yml` — no identifier, no account, no body — and the row above the
   toggle says when the last check ran, so it is visible rather than hidden.
   *If otherwise:* shipping it **off** keeps §1 literal and costs the first
   security fix its delivery, because nobody opens Settings to look; a shorter
   interval is a one-constant change; making the check unconditional (no
   toggle) needs a sentence in the privacy copy and contradicts §1 as written.

6. **What memory number blocks a release?**
   Without a written budget, "less memory usage" has no finish line.
   *Recommended:* after Slice 1 measures it, state a ceiling in §16 —
   proposed: the client plus the in-process platform stay under **600 MB**
   working set at idle with chat open, one realm shown and no panel; a build
   over it does not ship.
   *If otherwise:* a higher number is fine if it is written down; no number at
   all means the work never ends.

7. **Is "an app you opened stays warm" part of the product?**
   Realm eviction reloads an app's UI a minute after you leave it, and it can
   lose whatever the app held only in its page. **The contract does not
   guarantee otherwise**: §7.8's "an app never rigs a runtime capability up out
   of its Node access" governs the backend, and §7.4 gives an app a `storage`
   capability it *may* use, not a duty to use it. So this is a product choice,
   not a rule already decided.
   *Recommended:* evict at 60 seconds, and accept that an app which keeps state
   only in its page loses it.
   *If otherwise:* keep an LRU of three realms instead, which costs roughly one
   renderer each and needs the number from Slice 1 to justify; or make the
   guarantee real, which is a contract change — "a realm's UI state must
   survive a reload; an app keeps what it needs in `storage`" — with the
   §7.4/§7.8 edits it needs, and it must be listed under Canon changes rather
   than assumed.
   *Blocks:* Slice 2's realm eviction.

8. **Does Nightly ship at launch, who is it for, and how often does it build?**
   A nightly on a solo project can burn CI minutes for an audience of one, and
   the research digest's recommendation is to start with one channel and add
   `nightly` "only when someone other than Simon is running builds". The
   retrofit is cheap: electron-builder writes `latest.yml` for the default
   channel and `<channel>.yml` for any other, so adding it later adds one file
   and renames nothing published.
   *Recommended:* ship both, because you asked for it; one scheduled build a
   day at 03:38 UTC, skipped when nothing changed, plus a manual dispatch.
   *If otherwise:* Slice 8 is dropped from launch and returns whole when
   someone else is running builds; every three hours matches T3 and costs
   roughly eight times the minutes.
   *Blocks:* Slice 8.

9. **How does a user learn an update is ready?**
   You singled out T3's in-app update flow, and T3's is a sidebar pill with a
   spinner and a percentage plus a toast. This plan's default is much quieter,
   and quiet means a user who never opens Settings never learns.
   *Recommended:* the dot alone — a 6 px `--accent` dot on the title bar's
   Settings mark while the status is `downloaded`, and nothing else. It is the
   only option that adds no new component and no new icon role.
   *Alternatives:* a sidebar row like T3's pill, which is a new component and
   permanent chrome; a one-time card in the transcript, which puts product
   news inside a user's record and would need a rule for what may appear
   there; a system notification, which the shell already raises for `notify`
   and costs nothing new, but interrupts.
   *What binds each:* D8's "never the accent colour" governs the session status
   glyph, not this, so the dot is allowed; D1's copy rules mean any row shows a
   second line only when that line is data.
   *Blocks:* Slice 5.

---

## Canon changes

Every line below is a change to a canon document, to be made in the same commit
as the slice that earns it, dated 2026-09-05 or later.

### `docs/PLATFORM.md`

**§1 — the program table's coda.** Replace "**Three programs, two downloads,
and a headless install.**" and the paragraph that follows with: *"Three planes,
one download at launch. The Windows installer carries the client with the
platform inside it, `hearthd`, and the inference dashboard; the server-app
download and the headless install return when a second machine is supported.
The launch build serves loopback only: it binds no iroh listener, so pairing, a
paired remote surface and a remote engine are not in it."*

**§2 rule 13 — the four consumers.** Strike the installer. It becomes:
*"Three consumers render outside the Electron client: the api-served approval
page, the server app's dashboard and `apps/landing`."* The installer is NSIS
chrome; the designed first-run flow lives in the client, where `packages/ui`
renders.

**§3.3 — Updates.** Replace the bullet with: *"The desktop client and the
platform ship in one tree and update together, through `electron-updater`
against a public GitHub releases repository, on two channels — Stable and
Nightly — whose membership is decided by the version string. Nothing downloads
or installs without a press. Installing runs the one shutdown path first and
waits up to thirty seconds for running turns to drain. A headless install
updates with `hearthscale update`, which is not built."* The sentence *"`GET
/hello` carries `build` and `api`; a client on another major gets a card naming
the machine to update"* **stays as written and stays unbuilt**: with one
installer the client and the platform are always the same build, so the card
has no case to fire on until a client on one machine talks to a platform on
another. The plan that builds a paired remote surface builds both.

**§3.3 — Supervision.** **Strike** the clause *"On a local install the desktop
client probes `hearthp.json`; a live daemon is attached, otherwise the
installed `hearthp` is spawned and owned"* (line 207-209): it describes a
separate `hearthp` process that the shipped product does not have, and leaving
it beside the new sentence would put two opposite decisions in canon. Replace
it with: *"On a local install the client hosts the platform in its own process.
It still attaches to a live daemon that `hearthp.json` names — that is how a
daemon started by hand on a development machine is used — but the installed
product carries no separate `hearthp` program to spawn. The client spawns and
owns `hearthd` when the loopback port does not answer, and reports a named
error rather than spawning a second one when that port is held by something
else. Closing the window leaves the client running behind one tray icon whose
menu is 'Open Hearthscale' and 'Quit Hearthscale'; that Quit stops the client,
the platform inside it and `hearthd`, which is everything this install runs."*
The clause about each tray naming the program it stops is written for a machine
with two trays and is kept for the split deployment.

**§3.3 — the one shutdown path.** No wording changes; the sentence is already
right and becomes true for the first time. Note in §13 that it is now built:
`stopAccepting()`, then a bounded drain over the running-turn set, then the
existing teardown, with the HTTP server and its event stream alive through the
drain.

**§3.5 — Packaging and install.** Rewrite the section:
- *"One per-user NSIS installer, built by `electron-builder`, installing to
  `%LOCALAPPDATA%\Programs\Hearthscale` with one HKCU uninstall entry and one
  Start-menu shortcut. Its uninstaller never touches a data root and names, on
  screen, the data it leaves behind and where it is."*
- *"The payload is a GitHub release asset in the public releases repository.
  One version and one signed set for the client, the platform, `hearthd`, the
  dashboard and the engine binaries, stamped by the release workflow."*
- *"Data roots are siblings under `%LOCALAPPDATA%\Hearthscale\{desktop,platform,inference}`."*
  (`client` → `desktop`, matching `apps/desktop/src/main/platform/`.)
- *"The engine set for the platform ships inside the installer, under the
  program tree's `resources\inference\engines\`, so a first run works offline.
  Only an optional pack the user chose to download lands in a data root."*
  (This is plan 01 D4's rule, with the engine root moved out of the deleted
  `…\Programs\Hearthscale\Inference\` folder.)
- *"First-run onboarding runs in the client, not in the installer."*
- Delete: the three program folders, "drawn from `packages/ui`", "the same
  binary with `--uninstall`", "the payload is streamed from our own origin with
  our own progress UI", "the three offerings are compositions assembled at
  release".

**§11 — the directory service.** Strike "the download endpoints" from *"`apps/api`
and `packages/db` survive as the **device directory**, the download endpoints
and the waitlist"* (line 1785). The payload is a public release asset, so the
session-gated download routes have nothing left to serve and are deleted in the
same commit.

**§12 — the repository tree.** Add `.github/workflows/` ("the release workflow;
it runs no tests") and `tools/release/` ("the nightly version resolver, the
inference staging step and the mock update server"). Amend the `api/` line
(1848) from *"the directory service, the download endpoints, the waitlist"* to
*"the directory service and the waitlist"*.

**§13 — Build status and the standing release script.** Add the packaging,
signing, updater and performance slices, and record that §3.3's one shutdown
path is built. Append to the release script: *"install the signed artifact into
a scratch profile → the publisher name is shown and correct; enumerate every
executable inside the bundle, `hearthd`, the dashboard and the engine binaries
included → every one signed; read `resources/app-update.yml` → `publisherName`
present; enable an app → its host forks; run one update from the previous
signed build → the app drains, restarts and reports the new version."*

**§14 — Open.** Strike "The Windows code-signing certificate" once the account
exists. **Narrow the design pass**: *"The design pass for the installer and the
onboarding flow"* loses its installer half, because D-a deletes the designed
family installer and NSIS chrome is not a `packages/ui` surface. It becomes
*"The design pass for the onboarding flow (the elevated step, self-pairing the
supervising desktop, the chat app's enable card, the model-bundle choice, the
data-root location check)."* The one piece of user-visible installer copy this
plan writes — the uninstall page that names the data it leaves behind — is
written out in Slice 4 for Simon to amend before the build. Leave "the
user-visible download names" open; the artifact name
`Hearthscale-Setup-<version>-x64.exe` is a file name, not a product name.

**§16 — Evidence.** Add the rows Slice 1 measures: idle working set of the
client with the platform in it; per-realm renderer; per-`<webview>` guest; per
headless window; **per app-host fork**, from the `forks` column, against §16's
existing "about 40-60 MB resident" estimate; `hearthp` heap per twenty opened
sessions; and the release ceiling from open question 6.

### `docs/DESKTOP.md`

**§1 — three new decisions. The numbers are assigned when the slice lands**, not
here: `DESKTOP.md` ends at D18 and every other launch plan also proposes D19
upward, so whichever lands first takes the number. Inside this plan the three
are referred to by name — **the Updates decision**, **the Realm-lifetime
decision**, **the Per-session-memory decision** — so a renumbering costs
nothing.

- **The Updates decision.** *"Updates are `electron-updater` against a public
  GitHub releases repository, on two channels, Stable and Nightly, whose
  membership is a property of the version string. The client checks fifteen
  seconds after start and every six hours while 'Check for updates
  automatically' is on, and makes no update network call while it is off. It
  never downloads and never installs on its own. The surface is one section on
  the General page — the current version and a Check now button, the offer, the
  progress, the Restart button, the automatic-check toggle and the channel
  chips — and the badge open question 9 chooses. Release notes are a link to
  the release page. Installing runs the platform's shutdown path, waits up to
  thirty seconds for turns to drain, then quits and installs."* The toggle's
  shipped default is whatever open question 5 answers, and it is written into
  this decision rather than left to the build.
- **The Realm-lifetime decision.** *"A realm is closed sixty seconds after it
  is hidden, and at once when its app is disabled, revoked or deleted. Closing
  destroys the renderer; detaching it does not. An app that keeps state only in
  its page loses it on eviction; the contract gives an app a `storage`
  capability but does not require a realm to persist its UI state."*
- **The Per-session-memory decision.** *"`SessionMemory` is dropped when its
  session is deleted and when its app is disabled. The renderer's favicon cache
  is one module-level map capped at sixty-four origins, over the client's own
  disk cache; a panel tab keeps the icon URL its guest reported."*

**Slice 2's General rows.** Replace *"The three General rows (launch at login,
start minimized, automatic updates) stay as `comingSoon` rows with no state and
no write"* with *"Launch at startup and Start minimized stay as `comingSoon`
rows. The updates row is replaced by the Updates section, and its label is
'Check for updates automatically', because nothing installs on its own."*

**§4, Not built.** Add: *"Release notes inside the app — trigger: someone other
than Simon runs Nightly."*

### `docs/SOMEDAY.md`

**Retire** the whole *Release engineering* entry — "CI for build, packaging and
signing only (not tests); 'should this run' and 'did it pass' are two jobs,
never one trigger filter. The family installer's design pass. Payload hosting."
The first clause lands in `PLATFORM.md` §12/§13 as built; the family installer
is struck by D-a; payload hosting is answered by the releases repository.

**Fires, and is handed to another plan:** *Backup, export and delete-everything*
— its trigger is "the first install by someone outside the project", and this
plan is what makes that possible.

**New entries, each with its trigger:**

- *macOS and Linux packaging.* Trigger: a Mac to verify on; for Linux, a user
  who asks and a sandbox provider that is not `none`.
- *The headless install and `hearthscale update`.* Trigger: a machine with no
  screen that must serve.
- *The server-app download as its own SKU.* Trigger: a second machine lending
  compute. (The dashboard itself ships in the launch installer; what waits is
  a download that carries `hearthd` and the dashboard **without** the client.)
- *Release notes in the app.* Trigger: someone other than Simon runs Nightly.
- *Staged rollouts (`stagingPercentage` in the manifest).* Trigger: more
  installs than can be watched by hand.
- *A user-visible resource panel and a `sysinfo` process sampler.* Trigger: a
  support question this plan's `hearthscale doctor` output cannot answer.
- *React Compiler, transcript virtualisation, and `content-visibility: auto`
  with `contain-intrinsic-size` on collapsed tool blocks.* Trigger: Slice 1 or
  Slice 3 measurement naming renderer CPU or Blink memory as the binding
  limit.
- *Realms at `sandbox: true`.* Trigger: a per-realm floor high enough to pay for
  giving up ESM preloads.
- *The browser panel off `<webview>` and onto `WebContentsView`.* Trigger:
  Electron announcing a removal date, or a guest bug that the DOM-owned
  lifetime causes.

### `AGENTS.md`

Lines 12-13, *"There are no CI workflows. Nothing is checked automatically"*,
become: *"One CI workflow exists: `.github/workflows/release.yml` builds, signs
and publishes releases. It runs no tests. Everything else is still checked by
hand."*

---

## Deferred

| Deferred | Trigger that brings it back |
| --- | --- |
| macOS packaging, notarisation and the DMG+ZIP pair | a Mac to verify on |
| Linux packaging (AppImage) | a user who asks, and a Linux sandbox provider that is not `none` |
| The headless install and `hearthscale update` | a machine with no screen that must serve |
| Splitting `hearthp` into its own process | the headless install, or a platform crash that takes the window with it |
| The server-app download as its own SKU — `hearthd` and the dashboard without the client (both ship inside the launch installer) | a second machine lending compute |
| Pairing, paired remote surfaces and remote inference — the iroh listener stays off in the launch build | plan 03's successor, a second machine, and the packaging entries `@number0/iroh` and an explicit `workerPath` for `iroh-endpoint.cjs` need |
| Evicting an idle app-host fork | scenario 6 pricing a host high enough that three idle apps matter, with Simon's answer on what an app may assume about staying warm |
| Release notes rendered in the app | someone other than Simon runs Nightly |
| Staged rollouts | more installs than can be watched by hand |
| A user-visible resource panel; a Rust `sysinfo` sampler | a support question `hearthscale doctor` cannot answer |
| React Compiler; transcript virtualisation; `content-visibility` | Slice 1 and Slice 3 numbers naming renderer CPU or Blink memory as the limit. There is no slice for these; a deferred item is not also scheduled |
| Realms at `sandbox: true` | a per-realm floor high enough to pay for losing ESM preloads |
| The browser panel moved to `WebContentsView` | Electron announcing a removal date for `<webview>` |
| Discarding idle browser tabs | scenario 3 showing tab count as the dominant term |
| A crash reporter | never — §3.4 decides "no telemetry and no crash reporter"; `hearthscale doctor --bundle` is the path |
