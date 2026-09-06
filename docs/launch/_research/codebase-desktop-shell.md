# Codebase digest — the desktop shell (`apps/desktop`)

Research for the launch plan. Repository: `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale`, branch `feat/greenfield`. All paths below are repo-relative to that root unless absolute. Line numbers are as of 2026-09-05 (HEAD `f7fbde2`).

Canon read: `AGENTS.md`, `docs/archive/PLATFORM.md`, `docs/archive/DESKTOP.md`, `docs/SOMEDAY.md`. Where a decision binds, it is quoted verbatim.

---

## 1. Shape of the client

`apps/desktop` is an `electron-vite` project (`apps/desktop/electron.vite.config.ts`), Electron `^43.4.0`, React 18, TypeScript. It is a pnpm workspace member `@hearthscale/desktop`. Three bundles: `main`, `preload` (two entry points, `index` and `realm`), `renderer`.

File inventory with sizes (`wc -l`), largest first — the shell is concentrated in five files:

| File | Lines |
| --- | --- |
| `src/renderer/src/shell/ChatView.tsx` | 2391 |
| `src/renderer/src/shell/RightPanel.tsx` | 1796 |
| `src/renderer/src/shell/Shell.tsx` | 1625 |
| `src/renderer/src/shell/Sidebar.tsx` | 1033 |
| `src/renderer/src/shell/settings/pages/Appearance.tsx` | 949 |
| `src/main/index.ts` | 592 |
| `src/renderer/src/shell/settings/pages/App.tsx` | 439 |
| `src/renderer/src/shell/settings/pages/Permissions.tsx` | 405 |
| `src/renderer/src/shell/settings/pages/Connectors.tsx` | 373 |
| `src/renderer/src/browserDriver.tsx` | 357 |
| `src/renderer/src/shell/settings/GrantGroups.tsx` | 355 |
| `src/renderer/src/api.ts` | 297 |
| `src/main/realms.ts` | 289 |
| `src/renderer/src/shell/settings/SettingsView.tsx` | 288 |
| `src/shared/colourway.ts` | 241 |
| `src/renderer/src/shell/settings/pages/Keybindings.tsx` | 227 |
| `src/renderer/src/shell/settings/search.ts` | 213 |
| `src/preload/index.ts` | 210 |
| `src/renderer/src/shell/settings/SettingsNav.tsx` | 201 |
| `src/renderer/src/shell/TitleBar.tsx` | 194 |
| (total `src/**/*.ts*`) | 13 958 |

There are **no test files** in `apps/desktop` — consistent with AGENTS.md rule 4 ("No programmatic tests").

---

## 2. Main process (`src/main/index.ts`)

### 2.1 Boot sequence

`app.whenReady().then(start)` (line 592). `start()`:

1. `loadPlatform()` → the OS seam (`src/main/platform/platform.ts:15-24`), dispatching to `windows/index.ts`, `macos/index.ts` or `linux/index.ts`. The interface has **exactly one method**, `dataDir()`. Windows: `%LOCALAPPDATA%\Hearthscale\desktop`; macOS: `~/Library/Application Support/Hearthscale/desktop`; Linux: `$XDG_DATA_HOME/hearthscale/desktop`. Its doc comment says "Stub: methods accrete as capabilities land (tray, autostart, protocol handlers, per-OS file dialogs)."
2. `sharedDir = join(dataDir, '..', 'shared')` (line 108) — the machine-wide client preference directory, and `<shared>/themes` is created (line 110).
3. `connectPlatform()` (lines 48-80): reads the discovery file with `readDiscovery(platformDataRoot())`, verifies `hello.instanceId === discovery.instanceId && hello.api === PLATFORM_API`, and takes the keychain token via `KeychainSecretStore`. If that fails it calls **`startPlatform(...)` in-process** (line 64) with `iroh: false`. **The Electron main process therefore hosts the entire `hearthp` platform** — session store, SQLite index, app supervisor, connector supervisor — in the ordinary case where no daemon is already running. This is the single biggest memory fact about the client.
4. Failure → `dialog.showErrorBox('Hearthscale', ...)` and `app.quit()` (lines 115-122).
5. `ipcMain.on('hs:conn')` returns `{ url, token }` synchronously (128-130). The comment states the reason: "the token never rides the command line, where any code in the renderer could read it from process.argv."
6. `app.on('window-all-closed')` races `conn.close()` against a 2000 ms timer, then quits (135-139).

### 2.2 The window

One `BrowserWindow` (lines 180-203): 1360×860, min 860×560, `titleBarStyle: 'hidden'`, `backgroundColor` resolved from the colourway before the renderer paints. macOS gets `trafficLightPosition: { x: 13, y: 15 }`; Windows/Linux get `titleBarOverlay: captionOverlay(symbol)` with `CAPTION_HEIGHT = 42` (line 87) and `TRANSPARENT = '#00000000'` (line 84). On Windows the overlay draws **no symbols** — `symbolColor` is transparent and the page draws them (`captionOverlay`, 94-100), so one caption button can be styled while the system keeps hit-testing for Snap Layouts.

`webPreferences`: `preload: ../preload/index.mjs`, **`webviewTag: true`**, **`sandbox: false`** (ESM preload requires it; the comment notes "context isolation stays on and is the boundary that matters").

Navigation lock-down (209-214): `will-navigate` is refused unless the URL starts with `ELECTRON_RENDERER_URL` (dev) or `file://` (prod); `setWindowOpenHandler(() => ({ action: 'deny' }))`.

`Menu.setApplicationMenu(null)` and `win.setMenuBarVisibility(false)` (225-226) — the shell owns every shortcut.

### 2.3 The full IPC surface of the main process

| Channel | Kind | What it does |
| --- | --- | --- |
| `hs:conn` | sync | `{ url, token }` of the platform |
| `hs:open-path` | invoke | `shell.openPath` |
| `hs:pick` | invoke | `dialog.showOpenDialog`, `'files'` (multi) or `'folder'` |
| `hs:folder-icon` | invoke | `nativeImage.createThumbnailFromPath(dataDir)`, memoised in `plainFolder` |
| `hs:file-icon` | invoke | `app.getFileIcon` for files, thumbnail for folders |
| `hs:favicon` | invoke | fetches `<origin>/favicon.ico` once, caches a data URL under `<userData>/favicons/<host>.txt`, misses recorded in a process-lifetime `Set` |
| `hs:open-external` | invoke | `shell.openExternal`, `http(s)` only |
| `hs:browser-authenticated` | invoke | any cookie on `session.defaultSession` for the origin |
| `hs:browser-capture` | invoke | `webContents.fromId(...).capturePage()` → base64 PNG |
| `hs:hb:navigate` / `hs:hb:exec` / `hs:hb:close` | invoke | the headless browser: a hidden `BrowserWindow` **per session** on `session.defaultSession`, `backgroundThrottling: false` |
| `hs:sandbox-setup` | invoke | dynamic-imports `setupWindowsSandbox` from `@hearthscale/platform` |
| `hs:connector-login` | invoke | spins a loopback `http` listener, POSTs `/connector/:id/login`, opens the browser, waits up to 10 min, POSTs the callback |
| `hs:caption-area` / `hs:caption-near` | on | Windows caption-hover machinery |
| `hs:maximized` / `hs:maximized-changed` | invoke / send | Windows restore glyph |
| `hs:appearance` | on | re-runs `recolorFrame` |
| `hs:panel-step` | send (main→renderer) | mouse back/forward buttons pressed over a `<webview>` |
| `hs:realm:*` | see §3 | realm manager |

### 2.4 Caption hover polling (Windows only, lines 454-510)

Because the system owns the caption buttons' events, the main process **polls `screen.getCursorScreenPoint()` every 60 ms** while the pointer is near the bar (`setInterval(read, 60)`, line 493), giving up after `WATCH_IDLE = 2000` ms away. It is started by `win.hookWindowMessage(WM_NCMOUSEMOVE, watch)` (0x00A0) and by an `hs:caption-near` message the preload sends on `mousemove`, throttled to 150 ms (`preload/index.ts:62-67`).

### 2.5 Verification hooks

`HEARTHSCALE_SHOT` (557-571): prints the API token, mirrors renderer console messages, and every 2500 ms writes `win.capturePage()` plus `realms.captureAttached()` per app. `HEARTHSCALE_DRIVE` (576-589): watches a script file at 300 ms and `executeJavaScript`s its content in the renderer. Both are dev-run only and off unless the env var is set. These are the documented way to drive the shell headlessly.

### 2.6 Frame recolouring

`frameColors()` (155-174) re-reads `appearance.json` from both `<shared>` and `<data>`, resolves the scheme (mapping `system` through `nativeTheme.shouldUseDarkColors`), loads the colourway folder and lifts `--bg` and `--capt` with `themeColor`. `recolorFrame()` (532-539) sets `nativeTheme.themeSource`, `win.setBackgroundColor`, `setTitleBarOverlay` **on Linux only**, and `realms.applyTheme()`. It fires on `nativeTheme.on('updated')`, on the `hs:appearance` IPC, and on `watchFile(..., { interval: 500 })` over both appearance files (544-546).

---

## 3. Realms (`src/main/realms.ts`) — the app-UI process model

`class RealmManager` (line 25) holds `realms: Map<string, Realm>` and `byWebContents: Map<number, string>`.

- `ensure(appId)` (117-146) creates a `WebContentsView` with `preload: ../preload/realm.mjs`, **`partition: 'persist:app-<appId>'`** (its own cookies, storage and cache) and `sandbox: false`, then `loadURL('<platform>/realm/<appId>')`.
- `show(appId, slot, bounds)` (148-161) attaches with `win.contentView.addChildView` and `setBounds`, then sends `hs:realm:slot`.
- `hide(appId)` (173-179) calls `removeChildView` only. **No realm is ever destroyed.** Once an app's realm has been shown, its renderer process lives for the whole window session.
- `forwardEvents()` (73-115) keeps **one long-lived SSE connection in the main process** to `GET /event`, parsing `data: ` frames and delivering `app/event` frames to the owning realm. Reconnects with a fixed 2000 ms backoff.
- `refreshCatalog()` (58-69) fetches `/app` once at construction; the realm's `hs:realm:info` reads from it.
- Scoped IPC for realms: `hs:realm:call` (POST `/app/:id/call`), `hs:realm:store-get` / `store-set` (`/app/:id/store/:key`), `hs:realm:session-entries` (checks `summary.app === appId` before returning, error string `capability.denied: not this app's session`), `hs:realm:roots` (filters `/grant` by principal), `hs:realm:open` (`http(s)` only), `hs:realm:ready` (re-sends `lastSlot` because the first send races the page load).

DESKTOP.md D1 states the structural reason realms force settings to be a mode rather than a modal, verbatim:

> "The reason is structural as well as the UX: an app realm is a native `WebContentsView` that paints above the DOM, so no DOM overlay can cover it, while replacing the body subtree unmounts it."

The renderer side is `RealmSlot` (`src/renderer/src/shell/AppMainView.tsx:45-77`): an absolutely positioned empty `<div>` that reports its `getBoundingClientRect()` scaled by `window.hearthscale.zoomFactor()` on mount, on `ResizeObserver` and on `window resize`, and calls `realmHide(app)` on unmount.

---

## 4. Preload (`src/preload/index.ts`)

One `contextBridge.exposeInMainWorld('hearthscale', …)` (line 70) with these members: `harnessUrl`, `token`, `platform`, `home`, `openPath`, `pick`, `fileIcon`, `folderIcon`, `favicon`, `openExternal`, `browserAuthenticated`, `browserCapture`, `hbNavigate`, `hbExec`, `hbClose`, `connectorLogin`, `sandboxSetup`, `realmShow`, `realmHide`, `onPanelStep`, `onCaptionHover`, `onMaximized`, `appearance`, `colourways`, `loadColourway`, `listColourways`, `userColourways`, `themesDir`, `iconsDir`, `fontsDir`, `listIconSets`, `loadIconSet`, `listFontSets`, `loadFontSet`, `saveColourway`, `deleteColourway`, `previewColourwayCss`, `setAppearance`, `setZoom`, `zoomFactor`, `keybindings`, `setKeybindings`.

Notable: the preload does **synchronous filesystem work at boot** — `readAppearance`, two `loadColourway` calls, `readKeybindings`, and `mkdirSync` for `<shared>/icons` and `<shared>/fonts` (line 36). This is D15's "read by the preload at boot":

> **D15. Client preference storage.** "Machine-wide client preferences live in `<shared>/*.json` beside `appearance.json` and are read by the preload at boot. `localStorage` holds only one window's view state (collapsed sidebar, open projects, unread marks). There is one shell window, so no cross-window push exists."

The realm preload (`src/preload/realm.ts`) exposes exactly the §7.4 surface — `app`, `call`, `events`, `session(id).entries`, `storage` (local + `remote`), `roots`, `open`, `onSlot`, `ready` — and carries `data-theme` into the realm document.

---

## 5. The renderer shell

### 5.1 Mount and theme root (`src/renderer/src/main.tsx`)

`createRoot(...).render(<StrictMode><App /></StrictMode>)`. `App` reads `useAppearance()` and renders `<ThemeRoot theme={prefs.scheme} palettes={{ light: light.light, dark: dark.dark }} style={{ '--gs': glassFactor, '--chat-size': `${prefs.chatSize}px`, '--font-app': …, '--font-mono': … }}>`. `glassFactor = (prefs.glass - 70) / (100 - 70)`, running −1…1 around the designed look. `uiSize` is applied as **Chromium page zoom** via `window.hearthscale.setZoom(prefs.uiSize / 100)` (main.tsx:22).

### 5.2 `Shell.tsx` — state, events, layout

State (lines 117-177): `apps`, `sessions`, `bundle`, `collapsed`, `openLists`, `selAppId` (defaults `'chat'`), `selSession`, `menu`/`menuSession`/`menuApp`/`menuFile`/`menuProject`/`menuMoveApp`, `renaming`, `projects`, `openProjects`, `renamingProject`, `creatingProject`, `instructionsFor`, `pendingProject`, `running: Set<string>`, `unread: Set<string>`, `memory: Record<string, SessionMemory>`, `globalAsk`, `ctxPct`, `settings: { page, query, reveal } | null`, `connectors`, `rdrag`, `sdrag`, `selected: Set<string>`, `anchor`, `deleting`, `vswitch`.

`SessionMemory` (108-114) is `{ draft?, attached?: string[], model?, panel?: PanelState }`, keyed by `selSession ?? \`new:${selAppId}\`` (line 410). **It is in-memory only** — never written to `localStorage`, never pruned.

`localStorage` keys written: `shell:collapsed` (332), `shell:unread` (335), `shell:openProjects` (338). Read at init: 121, 132, 152.

One `subscribeEvents` subscription for the window's lifetime (194-276) fans every `PlatformEvent` out through `listeners.current` and handles `turn/started`, `turn/finished`, `session/created|updated|deleted`, `project/changed`, `app/enabled|disabled|changed`, `ask/opened|closed`, `notify` (raises a real `Notification` whose `onclick` selects the session). `onReconnect` refetches sessions, re-seeds `running` from `/hello`, and pushes a synthetic `{ type: 'resync' }` to listeners.

Layout (721-1139): a `.hs-shell` root carrying `data-collapsed`, `data-rdrag`, `data-sdrag`, `data-vswitch`; four absolutely positioned decoration layers (`--fadeL`, `--glass` with `backdrop-filter: blur(36px) saturate(1.45)`, `--gloss`, and a base64 SVG turbulence grain at `zIndex: 90` with `opacity: var(--grain)`); then `<TitleBar>`; then a flex row of `.hs-side` (the sidebar column) and the inner window (`borderRadius: 12`, `color-mix(in srgb, var(--win) calc(var(--wino) * 100%), transparent)`, `1px solid var(--winb)`, `var(--wshadow)`).

The sidebar column swaps between `<SettingsNav>` and `<Sidebar>` on `settings !== null` (786-865); the inner window swaps between `<SettingsView>` and the chat header + `.hs-crow` body (882-1136). This is exactly D1.

### 5.3 The chat header (Shell.tsx 899-1072)

A 46 px row, `borderBottom: 1px solid var(--line)`, `padding: '0 12px 0 8px'`, `gap: 10`, holding in order:

1. Sidebar collapse toggle, 30×30, `SideNarrowGlyph`/`SideWideGlyph` at 16 px, `Tip` with the live keybinding chip.
2. App logo (22×22 box, `translateY(-1px)`) + app name at `fontSize: 15.5, fontWeight: 620, color: var(--mut)`. Clicking it starts a new session when the app has `sessions: 'many'`.
3. When a session is open: a hand-rolled `/` separator at `fontSize: 18.5, fontWeight: 620, color: var(--dim), transform: scaleY(1.12)`, then the session title in `var(--text)` with ellipsis.
4. Spacer.
5. **The model chip** (1003-1048), rendered only when `showChat && modelInfo`: `CloudGlyph` or `LaptopGlyph` at 16 px in `--mut`, the model name in `var(--font-mono)`, `fontSize: 11`, `letterSpacing: 0.1em`, uppercase, `--mut`; a `ChevronDownGlyph` at 11 px in `--dim`. Height 26, padding `0 8px`, radius 6. It opens `menu.key === 'model'`. Its `Tip` reads "Runs in the cloud" / "Runs locally" with the sub line `via <provider>` (derived from `modelId.split(':')[1].split('/')[0]`) or "on this computer". The tip is suppressed while the menu is open.
6. Panel toggle, 30×30, `PanelOpenGlyph`/`PanelClosedGlyph`.

The model list comes from a **direct fetch to the inference daemon**, not the platform: `fetch('http://127.0.0.1:' + LOOPBACK_PORT + '/control/bundle')` (line 323). `localModels` are `role === 'chat' && !m.location`; `cloudModels` are `location === 'cloud'` (517-524). `contextTokens` falls back to `16384` (531). The model menu (1351-1388) is two `MSection`s, `ON THIS DEVICE` and `CLOUD PROVIDERS`.

### 5.4 The composer (`ChatView.tsx:1334-1545`)

A rounded card, `background: var(--pane)`, `backdrop-filter: blur(14px) saturate(1.35)`, `border: 1px solid var(--tipline)`, plus a 1 px `--glimmer` gradient hairline inset 9 % from each edge (1375-1385).

**Attachments** (1386-1430): rendered above the textarea when `attached.length > 0`, as a `flexWrap` row of chips at `gap: 5`, `padding: '10px 12px 0'`. Each chip is `className="hs-mitem hs-ptab"`, height 28, `maxWidth: 240`, radius 8, `fontSize: 12`, `--mut`, holding a `<SystemIcon path isDir={false} size={14} fallback={<DocGlyph size={13}/>} />` (the machine's own file icon via `hs:file-icon`), the ellipsised `baseName(path)`, and a 20×20 `CloseGlyph size={9}` remove button. Attachments are **absolute paths held in `SessionMemory.attached`** and are per-`memKey`, so they survive session switching within the window but not a restart.

**Textarea** (1431-1454): `className="hs-ta hs-scroll"`, `fontSize: 14.5`, `lineHeight: 1.55`, `resize: none`, `margin: '14px 16px 4px'`, placeholder "Ask anything, attach pictures or files, let it do work for you". Enter sends, Shift+Enter newlines. Auto-growth is pure CSS, not JavaScript: `packages/ui/src/theme.css:629-634` gives `.hs-ta` `field-sizing: content; min-height: 48px; max-height: 136px; overflow-y: auto`. `field-sizing` is a recent Chromium feature — it works because the shell is Electron, and it would not survive a move to any other renderer.

**The action row** (1455-1542): the `+` button (30×30, `AttachPlusGlyph` 16, `title="Attach"`) calling `onPlusClick`; a spacer; the `ContextRing` (26×26 hit box, an 18 px SVG donut, `--tipline` track and `--mut` arc) calling `onCtxClick`; then one of three 30×30 round buttons — stop (a square, `var(--accent-grad)`), send (`SendGlyph` 18, `var(--accent-grad)`) when `draft.trim()`, or a disabled send at `var(--accent-grad-off)` with `opacity: 0.6`.

`ContextRing` (1547-1571) estimates tokens as `JSON.stringify(messages).length / 4` — a character heuristic, not the engine's tokeniser.

**The `+` menu** lives in `Shell.tsx:1389-1443` and implements D17 exactly: "Attach files" (`window.hearthscale.pick('files')` → `attachFile` per path, silent), "Attach external folder" (`pick('folder')` → `attachRoot(selAppId, path)`, which raises the platform's `root` card), and an `MSub` "Connectors" listing each attached connector with its pinned tool count and an on/off switch calling `setConnectorDisabled`, an empty state "Nothing attached / Attach one in settings", and a last row "Manage connectors" that opens the app's settings page.

> **D17. The composer `+` menu.** "Attach files (native dialog, silent — a named file mints its own read grant), Attach external folder (native dialog, then the existing `root` consent card offering read or read-and-write), and Connectors (the app's slots with their switches, plus Manage connectors, which opens the app's settings page)."

### 5.5 The permission / ask UI

Two surfaces:

- **In-transcript** `PermissionAsk` (`ChatView.tsx:2142-2330`). A dashed-border card (`1px dashed var(--cardb)`, no fill — "nothing has happened yet"), a mono all-caps label line with a `LockClosedGlyph`, a sentence built from `ask.facts`, and a button row: an optional "Always allow in this folder" on the left (only when `(tool === 'write' || tool === 'edit') && path && !ask.facts.denyRead`, line 2156), then Deny (`hs-glassbtn`) and Allow (`var(--accent-grad)`, `var(--accent-ink)`). The label ladder at 2162-2179 produces `PERMISSION · SIGNED-IN ORIGIN`, `THE <APP> APP ASKS`, `PERMISSION · NOT PRE-CHECKED`, `PERMISSION · SANDBOX`, `PERMISSION · PROTECTED PATH`, `PERMISSION · FILE WRITE`, `PERMISSION · RUN COMMAND (UNSANDBOXED)`, `PERMISSION · RUN COMMAND`, or `PERMISSION · <TOOL>`. Facts consumed: `tool`, `path`, `command`, `denyRead`, `origin`, `paths`, `hosts`, `notPreChecked`, `unsandboxed`, `sandbox`, `argumentsText`.
- **Session-less** `GlobalAskBody` (`Shell.tsx:1502-…`), floated over the shell and handed to `ChatView` as the `serverAsk` prop (1104-1111). It covers `Accept all` / `Not now`, `Sign in` / `Deny`, `Link it` / `Deny`, the `root` card with **Read** / **Read and write** / Deny, and a folder card with "Always allow this folder" / "Open once" / Deny.

`sessionCardKind` (`ChatView.tsx:2129-2136`) decides which asks render in the transcript: `tool`, `sandbox.violation`, `origin.read`, and anything starting with `app:`.

### 5.6 The sidebar (`Sidebar.tsx`)

Row model (`rowsOf`, 222-240): per app, a flat `Row[]` of kinds `new-project | project | session`. Projects first (each open one immediately followed by its members), then loose sessions. Heights: `SESSION_ROW = 29`, `PROJECT_ROW = 31`, `BAR_ROW = 28` (99-101). Sorting is `byRank` (217-218) — `pinned` desc, then `rank` desc, matching D3.

> **D3. Sidebar order is manual.** "Within an app: pinned rows first, then by `rank` descending. `rank` defaults to the session's creation time in milliseconds… A drag sets `rank` to the midpoint of its new neighbours. Activity never moves a row."

Windowing (`windowOf`, 261-283): a prefix sum over the block's row heights with `OVERSCAN = 15`, engaged only when `rows.length > 60`. Scroll is throttled through `requestAnimationFrame`.

Drag (285-…): hand-rolled on mouse events with `DRAG_ARM_PX = 4`, `SPRING_MS = 600` spring-loading for collapsed projects, `EDGE_SCROLL_PX = 24` auto-scroll. Hit-testing is `document.elementFromPoint(x, y).closest('[data-drop]')` (305) with `data-drop` values `project:<id>`, `app:<id>` and `row:<id>`; the shell sets `data-sdrag` so a CSS rule can disable `pointer-events` on `webview`. This is D16 in full.

Drop handling is `dropSessions` in `Shell.tsx:604-648`: one `PATCH /session/:id` per row; between two rows the rank is spread evenly, and when the gap cannot hold distinct values the whole list is re-ranked at 1000-unit spacing.

### 5.7 The right panel (`RightPanel.tsx`)

`PanelState` (64-71): `{ open: boolean; w: number /* percent */; full: boolean; tabs: PanelTab[]; active: string | null }`; `PANEL_DEFAULT` is `{ open: false, w: 60, full: false, tabs: [], active: null }` (73-79). `PanelTab` (47-62): `{ id, kind, title, url?, icon?, path?, driven? }` where `kind` is the string `'browser' | 'files' | 'app:<appId>/<panelId>'`.

Tab-body dispatch (504-544): **every tab in `state.tabs` is rendered**, hidden with `display: none` unless active. A `browser` tab mounts `<BrowserTab>` which mounts a real `<webview>` (1069-1073) whose `src` is held in `srcRef` so a re-render never restarts navigation. A `files` tab mounts `<FilesTab>`, which for a natively-viewable file mounts a second `<webview key={preview.path} src={fileUrl(path)} plugins="">` (1588-1593). An `app:` tab mounts `<RealmSlot app slot={{ kind: 'panel', id }} />`.

The panel is rendered only when `showChat` is true (`Shell.tsx:1117`) — i.e. when the selected app's `contributes.main.kind === 'core-session'`. **An app with its own main view has no right panel at all.**

Browser features present: back/forward/reload, address bar, zoom ladder `ZOOM_STEPS` (100-102), find-in-page, print, favicon capture, driven-tab marking (`registerDrivenWebview` from `browserDriver.tsx`), and `usePanelHistory`/`RegisterHistory` (`panelHistory.ts`) so the mouse's side buttons (delivered from main as `hs:panel-step`) step the right tab.

### 5.8 The transcript (`ChatView.tsx`)

Built out of slices 7, 8 and 10 and matching them closely.

- **`Elapsed`** (81-92): a `useRef<HTMLSpanElement>` and a 1000 ms interval writing `textContent` directly, `fontVariantNumeric: 'tabular-nums'`, so the tick never forces a React commit. `formatElapsed` (94-100) gives `Xs`, then `Xm Ys`, then `Xh Ym` — exactly slice 1's spec.
- **Tool words** (`CORE` 269, `BROWSER` 279, `wordsFor` 311, `toolPhrase` 327) produce the status phrase; `subjectOf` (350) pulls a subject from `SUBJECT_KEYS = ['url','query','text','selector','label','path']` capped at `SUBJECT_MAX = 42`.
- **Turn summaries**: `ToolAction = 'read'|'edit'|'command'|'browse'|'image'|'other'` (377), `actionOf` (379) keyed on tool name with `browser_` as the browse prefix, `ACTION_NOUN` (387-394) giving "Read N files", "Changed N files", "Ran N commands", "Browsed N times", "Made N images", "Used N tools", and `ACTION_ICON` (396-403) mapping to `eye | pen | terminal | globe | image | wrench`. `summaryIcon` (406-410) uses the single kind's mark or the hammer. `turnSummary` (412-441) joins two parts with "and" and three or more with commas plus a final "and", and counts files by distinct subject.
- **`ShellMsg`** (459-471): `{ id, role, parentId, text, tools: ToolItem[], running, workedMs?, appEntry? }`. `ToolItem` (447-456) is `{ callId, name, arguments, done, isError, result?, output?, ms? }` — `output` is filled live from the `run/output` event (735-737).
- **Message actions (D10)**: `UserBubble` (1576-…) takes `locked`, `editing`, `onEdit`, `onEditSubmit`, `onEditCancel`, `onRegenerate` and `pager: { index, count, onStep } | null`; the reply carries `onFork` (1125). `rewindTo` (859-…) rewinds to the prompt's parent and re-posts. The confirmation is a `ShellConfirm` (1214-1217) reading "Regenerate from here?" / "A new reply replaces the old one. The N exchanges after it will no longer show in this conversation; the branch pager above the prompt brings them back." — the "will no longer show" wording D10 demands. `SessionSummary.forkedFrom` renders as a "Forked from …" line (1167).
- **`TurnRail`** (119-…): one mark per user turn beside the transcript for the whole session, appearing from the third turn, swelling under the pointer with a preview of that exchange, click-to-travel. Constants `RAIL_STEP = 9`, `RAIL_STEP_MIN = 4`, `RAIL_PAD = 10` (63-67). **This component appears nowhere in `DESKTOP.md`** — see Findings.
- **The empty screen** picks a headline from `GREETINGS` (71-76): "Ready when you are.", "What's on the agenda today?", "What should we work on?", "What's on your mind?", one per session.

### 5.9 The files pane (`RightPanel.tsx:1353-…`)

`FilesTab` holds `listing`, `typing`, `filter` and a `preview` of `{ path, text?, binary?, native?, denied?, size }`. Listing is `GET /fs/list?path=` with the bearer token straight from `window.hearthscale` (1396-1399); icons are primed with `primeIcons(...)` **before** the listing is set so a folder opens fully drawn (1402). Two monotonic request counters, `listingAsk` and `previewAsk` (1382-1383), discard out-of-order answers. History is `walked: string[]` + `stood: number` with browser semantics (opening a folder from anywhere but a step drops what lay ahead, 1404-1410) and is wired to the mouse side buttons through `usePanelHistory({ back, forward })` (1419).

A refused read sets `preview.denied` and renders a `LockClosedGlyph` card reading "&lt;name&gt; / &lt;reason&gt; Approve the card in the chat to open it." (1576-1583) — the consent card is raised in the session, not in the panel.

The filter field (1684-1706) is the `hs-url` recipe with a `SearchGlyph` and the sliding placeholder; DESKTOP.md slice 2 names it "the working reference for the field" that `SettingsSearch` was built from.

Supporting tables: `FILE_COLORS` (1100), `FILE_KINDS` (1194), `NATIVE_VIEW_EXTS` (1277) deciding which files get a `<webview>` preview, `fileUrl` (1304), and a row window `useRowWindow` with `ROW_H = 27`, `ROW_MARGIN = 12` (1318-1351).

### 5.10 The title bar (`TitleBar.tsx`)

Height 42, `WebkitAppRegion: 'drag'`, `paddingRight: calc(100% - env(titlebar-area-width, 100%))` on Windows/Linux so the system's caption strip is never overlapped. The lockup is left-aligned except on macOS where it is absolutely centred (146-161). Three `UtilityButton`s follow: **Help**, **Profile**, **Settings** (168-176). `UtilityButton` (26-62) takes an optional `onClick`; **only Settings passes one**. Help and Profile render with `cursor: 'pointer'` and a tooltip and do nothing. On Windows a 1 px `--tipline` divider and `<CaptionSymbols />` follow.

---

## 6. Settings

### 6.1 The nav (`settings/SettingsNav.tsx`)

Wide 236 px (line 119) / rail 60 px (line 61) — the same two widths as `Sidebar.tsx`, kept in sync by hand as D1's slice note warns ("the widths are inline in `Sidebar.tsx` too and must match").

Expanded order:
1. `<SettingsSearch>` bound to `props.query`.
2. `<NavHeader>Settings</NavHeader>` + one `<NavRow>` per `CORE_PAGES` entry.
3. `<NavHeader>Apps</NavHeader>` + one row per non-plugin catalog entry.
4. `<NavHeader>Plugins</NavHeader>` + one row per plugin.
5. Foot: a `hs-glassbtn hs-hovink` **← Back** at height 40, `BackGlyph size={16}`.

`CORE_PAGES` (`settings/corePages.tsx:9-17`) is a **flat array with no group field**:

```
general | appearance | keys | providers | connectors | permissions | schedules
```

each with a `UiIcon` role of the same name. App pages are addressed as `p-<appId>`; `appOfPage` (19-21) and `pageName` (23-25) implement that convention.

Each header renders only when its list is non-empty (`coreRows.length > 0`, `appRows.length > 0`, `pluginRows.length > 0`, lines 145/155/165), which is how the search filter hides empty sections. `visiblePages` comes from `Shell.tsx:407` as `new Set(settingsHits.map(h => h.page))`.

The collapsed rail (37-113) renders `coreRows` then `[...appRows, ...pluginRows]` as 38×34 icon boxes with **no group separation at all**, then a glyph-only Back.

### 6.2 The view (`settings/SettingsView.tsx`)

The breadcrumb (162-268) reuses the chat header's 46 px slot: collapse toggle, `GearGlyph` + "Settings" in `--mut` (click → `general`), then `trail`. `trail` (97-101) is:
- `[{ name: 'Search' }]` while a query is active;
- `[{ name: 'Connectors', page: 'connectors' }, { name: connector }]` for a page id of the form `connectors/<id>`;
- otherwise `[{ name: pageName(page, apps) }]`.

**Only `connectors/<id>` has a two-level trail.** The split is `props.page.split('/')` (line 95).

The body is a string ladder (140-160): `general | appearance | keys | providers | connectors[/<id>] | permissions | schedules`, falling through to `appOfPage(...)` → `<AppPage key={app.manifest.id} …>`.

The content column (269-285): `padding: '30px 40px 36px'`, inner `maxWidth: 720, margin: '0 auto'`, `flexDirection: column`, `gap: 2` — D1's "one centred column".

Row reveal (56-91): a hit's `data-row` is polled for at 50 ms up to 30 times, then `scrollIntoView({ block: 'center' })` and `classList.add('hs-flash')` for 1200 ms.

Escape (44-52) is the two-step D1 behaviour: clear the query first, close the mode second.

### 6.3 The search index (`settings/search.ts`)

`SettingsHit = { id, page, title, sub?, keywords? }` where `id` is the target's `data-row` or the literal `'page'`. `FIXED` (22-…) hand-writes the General and Appearance rows (`launch`, `minimized`, `updates`, `scheme`, `colourway`, `icons`, `font`, `glass`, `uisize`, `chatsize`, …); the rest is generated in `useSettingsIndex` from apps, connectors, grants, schedules and `COMMANDS`. Matching is lowercase substring.

### 6.4 The pages

Every core page opens with `<SettingsTitle title="…" />` — `packages/ui/src/settings.tsx:63-69`, a plain `fontSize: 18, fontWeight: 620, color: var(--text), marginBottom: 14` span. Confirmed users: Appearance:660, Connectors:239, General:8, Keybindings:77, Permissions:76, Providers:16, Schedules:28. **`pages/App.tsx` does not use it** — see §8.

`GeneralPage` (`pages/General.tsx`) is 14 lines: a title and three `ToggleRow`s — "Launch at startup", "Start minimized", "Automatic updates" — all `on={false} comingSoon`, taking no input. That is the whole General page today.

`AppearancePage` (`pages/Appearance.tsx:569-949`) sections, in order: `Colour scheme` (`first`, 662), the colourway grid (687), the icon/font `Interface` section (852), `Glass` (899), `Typography` (924). Local components: `ShellPreview` (52), `Tile` (193), `Orb` (241), `EmptyOrb` (307), `ColourwayTile` (349), `Strip` (385), `AccentPicker` (441), `Stepper` (491).

`KeybindingsPage`, `PermissionsPage` (with `GrantGroups`), `ConnectorsPage` (list + `connectors/<id>` detail), `SchedulesPage`, `ProvidersPage` (29 lines, read-only) round it out.

---

## 7. The appearance system

Four files under `src/shared/` plus one renderer store.

**`palette.ts` (75 lines)** — the pure vocabulary, imported by main, preload and renderer:
- `type Scheme = 'system' | 'light' | 'dark'`.
- `interface Appearance { scheme; light: string|null; dark: string|null; glass: number; uiSize: number; chatSize: number; icons: string|null; font: string|null }`.
- `interface Colourway { folder; name; light: string; dark: string }` — the two values are the **raw CSS text** of the sheets.
- Ranges: `GLASS = { min: 40, max: 100, default: 70 }`, `UI_SIZE = { min: 80, max: 130, default: 100 }`, `CHAT_SIZE = { min: 12, max: 19, default: 15 }`.
- `BUILT_IN` (44-63) with per-scheme `bg`, `win`, `winb`, `text`, `mut`, `capt`, `accent`. Dark accent `#ff9d2e`, light accent `#cf7514`.
- `themeColor(css, token)` (70-75) regex-lifts the **last** plain colour literal a stylesheet assigns to a token; a token built from `var()` chains yields `undefined`.

**`appearance.ts` (108 lines)** — `readAppearance(sharedDir, dataDir)` merges `<shared>/appearance.json` under `<data>/appearance.json` (the app-local file overrides per field), strips a BOM, clamps the numbers; `loadColourway(dirs, folder)` and `listColourways(dirs)` walk the directory list in order (user first, bundled second) and require all three of `manifest.json` with a non-empty `name`, `light.css` and `dark.css`.

**`colourway.ts` (241 lines)** — the generator behind D14's maker. A `LADDER: Record<'light'|'dark', Record<token, { l, s }>>` fixes each token's lightness and its saturation as a share of the accent's; `generateColourway(name, lightAccent, darkAccent)` returns `{ manifest, light, dark }` as strings, written by the preload's `saveColourway` (`preload/index.ts:176-185`).

**`interface.ts` (138 lines)** — drop-in icon sets (`<shared>/icons/<name>/manifest.json` + one `<role>.svg` per role, delivered as data URLs) and fonts (`<shared>/fonts/<name>/manifest.json` with `name`, `app`, optional `mono`, and `faces` as `{ family, weight, style, url }`).

**`src/renderer/src/appearance.tsx` (76 lines)** — a `useSyncExternalStore` singleton. `useAppearance()` reads `{ prefs, light, dark, icons, font }`; `applyAppearance(patch)` writes the shared file through the preload and re-renders in place; `previewColourway(draft)` applies a draft to the schemes it names **without writing**, so the maker's draft can be previewed and abandoned. The comment states the rule: "switching anything never reloads the window."

D14 binds all of this verbatim:

> **D14. Appearance.** "Scheme is System, Light or Dark and always applies. A **colourway** is a recolour: a folder `<shared>/themes/<name>/` with `manifest.json { name }`, `light.css` and `dark.css`, each assigning tokens only; the built-in look is the Hearthscale colourway and a few bundled colourways ship read-only with the app. The pinned `base` of the earlier theme format is gone. Full themes — the kind that changes radius, shadows, icons, glass, everything — are undecided and stay in `SOMEDAY.md`; the page carries no control for them. Glass opacity is one token and one slider. Typography is the interface size and the chat text size. Contrast, accent picking and density are not built."

Bundled colourways confirmed on disk: `apps/desktop/resources/themes/{ember,moss,ocean}/{manifest.json,light.css,dark.css}` — the "warm, cool and green" trio of slice 6. Bundled fonts: `apps/desktop/resources/fonts/System/manifest.json` only.

---

## 8. The app-page header that does not stay anchored

**The exact cause is `apps/desktop/src/renderer/src/shell/settings/pages/App.tsx:107`.**

```
<div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 6 }}>
```

Inside it:
- line 108-126: a fixed 52×52 logo plate (`borderRadius: 14`, `background: var(--hov)`), `flex: 'none'`;
- line 127-134: a `<span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>` holding the name at `fontSize: 18, fontWeight: 620` and, **conditionally**, the description at `fontSize: 12.5, color: var(--mut)` with no width clamp and no line clamp.

Three defects compound:

1. **`alignItems: 'center'` centres a variable-height column against a fixed 52 px plate.** With no `description` the column is one ~22 px line and the name's top lands at `(52 − 22) / 2 ≈ 15`. With a one-line description the column is `22 + 3 + ~16 ≈ 41` and the name's top lands at `(52 − 41) / 2 ≈ 5.5`. So the app **name jumps roughly 9-10 px vertically** between an app with a description and one without.
2. **A two-line description makes the row taller than the plate.** The available text width is the 720 px column minus `52 + 14`, i.e. ~654 px; a description longer than roughly 110 characters at 12.5 px wraps. The column then measures `22 + 3 + ~32 ≈ 57 > 52`, the flex row grows to 57, and the **logo plate re-centres downward** while the name's top goes to 0. Both marks move.
3. **Everything below moves too.** The header's height feeds `marginBottom: 6`, after which the first `<SettingsSection>Information</SettingsSection>` adds `margin: '40px 0 6px'` (`packages/ui/src/settings.tsx:93`, `first` is not passed). So the whole page shifts by the header's height delta.

Cross-check: every other settings page starts with `SettingsTitle` (a bare 18 px span with `marginBottom: 14`), so its first row is always at the same y. The App page is the only page with a bespoke header, which is why only it drifts. `SettingsView.tsx:159` passes `key={app.manifest.id}`, so switching apps fully remounts the page — the drift is pure layout, not stale state.

Directions the plan can take (any one fixes it): fix the header block's height (52 px) and switch to `alignItems: 'flex-start'` with the name on a fixed line-height row optically aligned to the plate; clamp the description to one line (`whiteSpace: 'nowrap'; overflow: 'hidden'; textOverflow: 'ellipsis'`) or two with `-webkit-line-clamp`; or move the description out of the header entirely (it is already available as a `FactRow`-shaped fact) and give the App page the same `SettingsTitle` treatment every other page has, with the logo plate beside the title only.

---

## 9. Packaging, signing, updates

**There is no packaging configuration in the repository.** Confirmed by:
- `apps/desktop/package.json` has no `build` key, no `electron-builder` dependency, no `files`/`asar`/`nsis`/`mac`/`win` block. Its scripts are exactly `dev`, `build` (`electron-vite build`), `start` (`electron-vite preview`), `typecheck`.
- No `electron-builder.*` file anywhere outside `node_modules` (`find . -maxdepth 3 -name "electron-builder*" -not -path "*/node_modules/*"` returns nothing).
- No `electron-updater`, no `autoUpdater` reference in any source, config or document under version control.

`apps/desktop/resources/` holds only `icon.ico`, `icon.png`, `themes/{ember,moss,ocean}/`, `fonts/System/manifest.json`.

The main process resolves bundled assets relative to `import.meta.dirname` with `../../..` hops into the **repo tree**, which only works from a source checkout:
- `bundledAppsDir: join(import.meta.dirname, '..','..','..','..','bundled')` (`main/index.ts:67`)
- `uiDir: join(import.meta.dirname, '..','..','..','..','packages','ui','dist')` (line 68)
- `join(import.meta.dirname, '../../resources/themes')` and `.../fonts` (147-149)
- `join(import.meta.dirname, '../../resources/icon.png')` (186)

**Updates in the product are canon but unbuilt.** `PLATFORM.md` §3.3 decides:

> "**Updates.** The desktop client updates the daemon it supervises. A headless install updates with `hearthscale update`. A planned restart drains turns first. `GET /hello` carries `build` and `api`; a client on another major gets a card naming the machine to update."

and §3.4 decides the installer:

> "**One installer for the family**, drawn from `packages/ui`: one HKCU uninstall entry and Start-menu shortcuts per program, the same binary with `--uninstall` as the uninstaller. **An uninstaller never touches a data root**… The payload is streamed from our own origin with our own progress UI; the three offerings are compositions assembled at release, never per-SKU forks: one version and one signed set, agreed across the platform repository and the inference repository by the release script."

and:

> "**Programs** install per user, with no admin prompt except the one elevated sandbox step (§9), to `%LOCALAPPDATA%\Programs\Hearthscale\{Client,Platform,Inference}` and the OS equivalents… **Data roots** are siblings under one `%LOCALAPPDATA%\Hearthscale\{client,platform,inference}`."

and:

> "**The installer ends in first-run onboarding**, one designed flow that carries, in order: the data-root location check, the elevated Windows sandbox step with its opt-out, self-pairing of the supervising desktop, the model-bundle choice, and the chat app's enable card… Its design pass is blocked on a human (§14). Autostart defaults and the user-visible download names are open (§14)."

So: **nothing signs, packages, installs or updates today.** The client's own General page carries "Automatic updates" as a `comingSoon` row, which is the honest state.

---

## 10. Process architecture and memory

What exists at idle with one shell window open, chat selected, panel closed:

1. **One Electron browser process** + GPU + utility processes.
2. **One main process that also runs the whole platform.** `startPlatform` (`main/index.ts:64`) runs in-process unless a `hearthp` daemon is already listening. The platform's index database, session store, grant/trust stores, connector supervisor and app supervisor (which `fork`s `host/app-host.cjs` per enabled app) all live in the Electron main process's heap and child tree.
3. **One renderer for the shell window.**
4. **One `WebContentsView` renderer per app whose realm has ever been shown**, each on its own `persist:app-<id>` partition. `RealmManager.hide()` detaches but never destroys (`realms.ts:173-179`); there is no `destroy`, no LRU, no idle eviction anywhere in the file.
5. **One `<webview>` guest per browser tab in the selected session's panel** — all tabs stay mounted, hidden with `display: none` (`RightPanel.tsx:504-512`). Switching sessions swaps `PanelState` and therefore unmounts the previous session's guests; switching back re-navigates from `tab.url`.
6. **One extra `<webview>` for a natively-previewed file** in an open files tab (`RightPanel.tsx:1588`), keyed by path so each new file mounts a fresh guest.
7. **One hidden `BrowserWindow` per session that the agent has driven headlessly** (`main/index.ts:338-350`), with `backgroundThrottling: false`. It is created lazily by `headlessWindow(sessionId)` and destroyed **only** by an explicit `hs:hb:close` — nothing closes it on session delete, session switch, or window close.
8. **One SSE connection in the renderer** (`subscribeEvents`) plus **one SSE connection in the main process** (`RealmManager.forwardEvents`), both long-lived with reconnect loops.
9. **A 60 ms cursor poll on Windows** while the pointer is near the caption bar, self-cancelling after 2 s away.

Identified hot spots, in order of likely impact:

- **Realms are never freed.** Opening every installed app in one session leaves one Chromium renderer per app resident for the window's lifetime.
- **The platform shares the main process's heap.** Session log reads, index rebuilds and app-host supervision compete with window management. A leak in either half is a leak in both.
- **`Shell.memory` grows without bound.** `Record<memKey, SessionMemory>` (`Shell.tsx:160`) is never pruned — not on `session/deleted`, not on archive, not on app switch. It holds the draft text, the attachment path list, and the entire `PanelState` (every tab, its URL and its cached favicon data URL) for **every session visited since launch**. Favicons in `PanelTab.icon` are data URLs, so this is the largest per-entry cost.
- **Headless browser windows accumulate per session.** See point 7.
- **Hidden panel tabs stay live.** Six open browser tabs are six live Chromium guests, all painting nothing but all resident.
- **`faviconMisses`** (`main/index.ts:275`) grows for the process lifetime; small, but unbounded.
- **The 2 s connector poll** in `pages/App.tsx:82` (`setInterval(refreshConnectors, 2000)`) runs the whole time an app settings page is open. DESKTOP.md slice 4 asked for this poll to be lifted and shared ("Lift the 2 s connectors poll so the per-app page shares it"); it is instead duplicated per page.

---

## 11. What a settings reorganisation would touch

Target grouping: **General / Integrations (connectors + skills) / Apps / Plugins**.

Every file below has to change; nothing is data-driven enough to absorb a new group.

1. `settings/corePages.tsx:9-17` — `CORE_PAGES` is a flat `{ id, name, icon }[]` with **no group field**. A grouping needs either a `group` key here or a new grouped structure.
2. `settings/SettingsNav.tsx` — the three group headers are hard-coded at lines 145 (`Settings`), 155 (`Apps`), 165 (`Plugins`), each guarded by `.length > 0`. The membership predicates are `coreRows = CORE_PAGES.filter(show)` (35), `appRows`/`pluginRows` split by `isPlugin` (33-34). A fourth group and a re-split of the core pages both land here.
3. `settings/SettingsNav.tsx:37-113` — the **collapsed rail** renders `coreRows` then `[...appRows, ...pluginRows]` flat, with no visual group boundary. Four groups in a 60 px rail is an unsolved design problem today.
4. `settings/SettingsView.tsx:140-160` — the page ladder. A `skills` page is a new branch; a `skills/<id>` detail page needs the `trail` logic at 97-101 generalised, because **`connectors/<id>` is the only two-level page id the breadcrumb understands**.
5. `settings/search.ts` — the `FIXED` array carries General and Appearance rows by hand; a General page that gains real content needs new fixed hits, and skills need generated hits. `Shell.tsx:404-407` derives `visiblePages` from the hits, which is what hides empty groups.
6. `packages/ui/src/ui-icons.tsx:24-54` — `UiIconName` is a closed union of 14 roles (`general | appearance | keybindings | providers | connectors | permissions | schedules | about | archive | sessions | publishes | app | plugin | marketplace`). An "Integrations" or "Skills" role is a new member, a new Remix Icon pick, and — per DESKTOP.md slice 2 — a `.design-sync/config.json` entry with its `@category` tag and a `packages/ui/CLASSES.md` row, plus a `packages/ui` rebuild ("the desktop consumes `dist`, not `src`").
7. `Shell.tsx:169` (`lastSettingsPage = useRef('general')`), `Shell.tsx:393-401` (`openSettings`/`setSettingsPage`), and `Shell.tsx:1147` (`openSettings(\`p-${menuApp}\`)`) all encode page ids as opaque strings.
8. **Skills have no platform surface at all.** `packages/agent/src/skills.ts` and `packages/agent/src/prompt.ts` implement discovery; `PLATFORM.md` §7 decides "Users may add their own skills under `<data>/skills/`; discovery scans that folder and every enabled app's `skills/`; a name collision warns and keeps the first found. Skills follow the published Agent Skills format". But `grep` finds **no `/skill` route in `packages/platform/src`** and **no skills client in `apps/desktop/src/renderer/src/api.ts`** (whose full export list is `getHello, listSessions, patchSession, getSession, listLeftovers, removeLeftover, listApps, enableApp, disableApp, revokeApp, deleteSessionsOfApp, callApp, createSession, listProjects, createProject, patchProject, deleteProject, attachRoot, listSchedules, listReaderClaims, promoteReader, getLeafEntries, getEntries, setLeaf, forkSession, sendMessage, abortTurn, deleteSession, listAsks, answerAsk, listGrants, addGrant, revokeGrant, listConnectors, upsertConnector, removeConnector, connectorAction, setConnectorDisabled, attachConnector, detachConnector, getTrust, setTrust, subscribeEvents`). A Skills page is a new platform route group first and a page second.
9. D1 constrains the shape of whatever is built:

> **D1.** "In the mode the sidebar becomes the settings nav — a search field on top, then the sections **Settings**, **Apps** and **Plugins**, and a left-aligned **← Back** in the foot slot… A page shows a title and nothing under it; a section shows a heading and nothing under it; a row shows a second line only when that line is data (a schedule's last run), never an explanation — an explanation goes behind a `HelpTip` or nowhere… Section headings carry no marks: icons belong to the nav alone. Enumerations are joined with commas ("2 folders, 6 sites"), never with a middle dot."

Renaming the "Settings" group to "General" and adding "Integrations" **contradicts D1's named sections**, so it needs a dated amendment in `DESKTOP.md` §1, not a silent edit.

---

## 12. What a subagent view, terminal pane, PR pane and diff viewer would touch

These four are all "a new body in the sidebar or the right panel". The seams:

**The right panel is the natural host, and it is one string switch.**
- `PanelTab.kind` (`RightPanel.tsx:47-62`) is an untyped `string`; the dispatch is a ternary ladder at `RightPanel.tsx:515-541` with three arms (`browser`, `files`, `/^app:([a-z0-9-]+)\/(.+)$/`). A new built-in kind is one arm plus a tab-strip icon (`state.tabs.map` at 395, with `tab.icon`/`fileColor`/`SystemIcon` deciding the mark) plus a `LauncherRow` in the empty state (`RightPanel.tsx:573`).
- Panel state is **per session and in memory only** (`SessionMemory.panel`, `Shell.tsx:114`). A terminal or a PR pane that should survive a restart needs a persistence decision that does not exist today; D15 pins `localStorage` to "one window's view state" only.
- The panel does not render for apps whose `contributes.main.kind !== 'core-session'` (`Shell.tsx:1117`). A pane that must exist for every app has to move out of `showChat`.
- Keybindings: `COMMANDS` in `shell/keybindings.ts:18-24` has exactly five entries (`sidebar.toggle` Control+B, `panel.toggle` Control+., `tab.new` Control+T, `files.open` Control+P, `settings.open` Control+,), and `Shell.tsx:481-508` dispatches them in an `if/else` chain. Each new pane wants a command id here; D13 binds the format:

> **D13. Keybindings.** "`<shared>/keybindings.json`, a flat map of command id to one canonical combination string built from `KeyboardEvent.code` with the modifiers in the fixed order Control, Shift, Alt, Meta. A missing id uses the code default; there is no migration. Single combinations only — no two-step chords. A conflict blocks the save and offers one inline remedy."

**A terminal pane** has a partial substrate: `run/output { runId, chunk }` is a declared transient event (`packages/contract/src/platform.ts:408`) and `ChatView.tsx:735-737` already folds it into the matching `ToolItem.output`. But that is **per tool call, not a live PTY** — there is no pty dependency, no `node-pty`, no shell session concept in the client or the platform. A real terminal is new platform surface (a long-lived process, input as well as output, and a permission story — `exec` today is a per-command ask through `PermissionAsk`).

**A diff viewer** has one precedent named in canon but not in this app: `AGENTS.md` lists `examples/coding-app/` as "The reference third-party app: own tools, per-session memory, **a diff panel drawn in its own realm**". That is the decided pattern — a diff pane belongs in an app realm reached through `contributes.panels`, not as a fourth built-in `PanelTab` kind. Building it into the shell would contradict "every app draws its own UI in its own realm".

**A pull-request pane** has no substrate at all: no git integration, no GitHub client, no VCS types anywhere in `apps/desktop` or `packages/*`. It would be an app (or a connector plus an app), and its panel would ride `contributes.panels` → `app:<id>/<panelId>` → `RealmSlot`, which already works end to end.

**A subagent view** has the least support of the four:
- `sessions.spawn` exists as a `GrantCapability` (`packages/contract/src/platform.ts:31`) and an app `uses` value (`packages/contract/src/app.ts:89`), and the App page prints its disclosure line "Starts sessions in another app" (`pages/App.tsx:414`). **It has no minting path**, which DESKTOP.md slice 3 states explicitly: "the three without a minting path (`connector`, `sessions.spawn`, `panel.place`) in an **Other** sub-list inside the app group — empty today; its presence is a bug signal, not a fallback."
- The shell has no notion of a session's parent, no nesting in the sidebar row model (`Row` is `new-project | project | session`, `Sidebar.tsx:106-109`), and D1's projects decision forbids nesting:

> **D4. Projects.** "A project is one level deep, belongs to exactly one app… Nothing is nested and nothing is shared across apps."

and §4's rejected list closes the door further: "Rejected, not deferred: nested projects, cross-app projects, two-step chord keybindings, a per-session connector picker, gold on default status marks."

So a subagent view needs a new relation on the session record (a parent id or a run tree), a new event, a new row kind in the sidebar's flattened model and its prefix-sum windowing (`Sidebar.tsx:222-283`), and a dated amendment to D4 or a decision that subagents are a transcript concept rather than a sidebar concept.

**What §4 says is not built** (verbatim, the whole table plus its coda):

| Item | Trigger |
| --- | --- |
| App-declared settings fields (`contributes.settings`) | "The first app declares it. The contract field exists (`app.ts:65`) and canon decides it (`PLATFORM.md` §7.2); nothing produces or renders it. Its slot is between About and Permissions on the per-app page." |
| Running or unread roll-up on a collapsed project row | "D8 says a project shows its folder only. Revisit if a running session inside a closed folder gets lost. The data is already in Shell." |
| Full themes (radius, shadows, icons, glass, everything) and a theme editor | "The theme system in `SOMEDAY.md` is decided. The Appearance page then gains its section." |
| Contrast, density, window materials | "The theme system is decided; row heights are tokenised." |
| Cross-surface unread state | "A second paired surface ships; it needs a read cursor per surface and session." |
| Bulk session `PATCH` | "Moving more than about twenty sessions at once feels slow." |
| Project memory | "The account-wide memory app (`PLATFORM.md` §11)." |

> "Rejected, not deferred: nested projects, cross-app projects, two-step chord keybindings, a per-session connector picker, gold on default status marks."

Note the tension with the standing project rule in `MEMORY.md` — "Do it properly now: no trigger-based deferral of foundational seams" — which the plan should reconcile against this table rather than assume either side.

---

## 13. The remaining DESKTOP.md decisions, verbatim

D1, D3, D4, D13, D14, D15, D17 and §4 are quoted where they bind above. The rest, for completeness, since a planner must not re-decide any of them:

> **D2. Session filing is a log entry.** "`filing { project: string | null, pinned: boolean, archived: boolean, rank: number }` is out of tree, latest wins, beside `title`, `leaf` and `settings`. The index caches it in columns and its `FORMAT` goes from 1 to 2; the index is disposable and rebuilt from the logs, so the log is the record. A fork does not copy the filing entry: a fork is a new conversation and lands loose, unpinned and unarchived."

> **D5. Workspaces.** "`~/Hearthscale/` is the user-facing workspace root. An app whose manifest declares `sessions: 'many'` with `projects: true` gets `~/Hearthscale/<App name>/`; a project's folder is `~/Hearthscale/<App name>/<Project name>/`. A session's workspace is its project's folder, or the app folder when it is loose. The platform mints the folders, hands a session its workspace, roots the app's shell tool there, and the persona text names it. The workspace folder is a disclosed path on the enable card. Renaming a project renames its folder; the platform refuses a name that is not a valid folder name."

> **D6. Manifest flags for sessions and projects.** "`sessions: 'many' | 'one'` says whether an app has a session list or exactly one session; absent means none. `projects: boolean` is allowed only with `'many'`. The shell draws the list, the `+` menu and the projects from these fields, never from the presence of an `agent`."

> **D7. Generated titles.** "A session shows **New session** until it has a `title` entry. After every turn, while no title entry exists, the platform runs one short completion on the resolved summary model over the first user text (≤600 characters) and the first reply (≤300), asks for two to three words, cleans the result, and appends a `title` entry. A manual rename appends a `title` entry and therefore wins forever. There is no retry timer: the next turn is the retry."

> **D8. Per-session status.** "`GET /hello` reports the running turn set. The shell keeps `running` from `hello` plus `turn/started`/`turn/finished`, and `unread` (a turn finished in a session that was not selected) in `localStorage`, pruned on delete, archive and load. The status glyph in front of every session row is neutral: an empty ring at rest, a rotating arc while running, a filled dot when unread. Never the accent colour. A project row shows its folder glyph and nothing else."

> **D9. The status line.** "One row: an activity phrase with a verb and a subject ("Reading store.ts", "Running git") and an icon for the tool, a soft white sweep over the phrase, and the elapsed time after it in tabular figures. The sweep is a masked duplicate layer (the text never moves), base `--mut`, highlight `--text`, so it is theme-correct in both colourways and a theme can change it. Written by us; nothing is copied from another product. The streaming caret is removed; the sweep is the liveness mark."

> **D10. Message actions.** "Regenerate and Edit live on the user prompt: both rewind to the prompt's parent and post text again (canon defines regenerate as rewind plus re-run, and an empty message body is refused). Fork lives on the reply and forks from that entry. A branch pager (`‹ 1 / 2 ›`) sits above any turn with more than one child on the log, so no reply is ever lost. A confirmation appears only when a rewind would hide more than the reply being regenerated, and it says "will no longer show", never "delete"."

> **D11. A connector attaches to an app; there are no slots.** "…The user attaches an installed connector to an app from the app's settings page — that click is the consent, so there is no bind card — and each attachment carries a `disabled` flag, absent while enabled, switchable from the page and from the composer's `+` menu. An attachment contributes every pinned tool of its connector, named `<connector>_<tool>`; a disabled one contributes none. A manifest may name `recommends` — a hint the page offers, carrying no behaviour. An app still never receives the connector list, and revoking its permissions leaves its attachments alone: a connector the user chose is a setting, not a grant."

> **D12. The Permissions surface.** "Grants group by app. `fs.read`/`fs.write` subjects are **Local files**; `origin.read` subjects are **Websites**; `reader` grants live in the readers section; `schedule` grants on the app's own page; any capability without a minting path renders in an **Other** list so a grant can never vanish from the surface. One line per grant. The global skip toggle stays above the groups; each app's skip is in its group."

> **D16. Selection and drag.** "Shift-click extends a range; Ctrl-click toggles one row; both stay inside one app. Drag is hand-rolled on pointer events — every drag library sits on the HTML5 drag API, which loses events over Electron views and never fires `dragend` for a row that unmounts under windowing. A drop on a project files the selection; a drop between rows re-ranks it; a drop on the app row un-files it."

> **D18. Revoke is honest.** "`POST /app/:id/revoke` drops connector bindings as well as grants and roots, matching its own description; the implementation is fixed rather than the text softened. Remove app is wired to it only then."

The build-order coda that binds every UI change:

> "Every slice that adds or removes a `packages/ui` class or component updates `packages/ui/CLASSES.md` and `.design-sync/config.json` in the same commit, and rebuilds `packages/ui` — the desktop consumes `dist`, not `src`."

And the icon rule, from slice 2:

> "**The icons are Remix Icon.** The built-in set, shown as **Default**, is Remix Icon — https://remixicon.com/ (Apache-2.0)… Each glyph in `packages/ui/src/shell-icons.tsx` names its icon by its remixicon.com name, and `scripts/remix-icons.mjs` writes the path table from the `remixicon` package before every build. Every mark the product adds is picked on remixicon.com and named there; nothing is drawn by hand."

`DESKTOP.md` §3 slice 2 also fixes the 55-role icon vocabulary a drop-in set may cover: "help, person, gear, dots, kebab, plus, pin, pencil, archive, trash, chevron-right, chevron-down, laptop, cloud, check, side-wide, side-narrow, panel-closed, panel-open, market, folder, doc, back, forward, reload, expand, search, go, send, retry, edit, attach-plus, lock-closed, lock-open, palette, keyboard, package, plug, clock, eye, terminal, brain, sun, moon, chat, hammer, code, cursor, scroll, image, fork, tree-chevron, project-open, project-closed, project-open-empty, project-closed-empty…, tune, copy, close, globe" — note that `terminal` and `code` already have roles, so a terminal or diff surface has marks waiting for it.

---

## Findings

1. **`pages/App.tsx:107` — the header is centred against a variable-height text column, so the app name and logo shift between apps.** Full analysis in §8. It is the only settings page that does not use `SettingsTitle`, and the drift propagates to every section below through `marginBottom: 6` + `SettingsSection`'s `margin: '40px 0 6px'`. Concrete: an app with no `description` puts its name ~9-10 px lower than an app with a one-line one; a description over ~110 characters wraps and moves the 52 px logo plate down as well.
2. **Realms are created and never destroyed** (`main/realms.ts:117-146` creates, `173-179` only detaches). One resident Chromium renderer per app ever opened, each on its own persistent partition.
3. **Headless browser windows leak per session** (`main/index.ts:338-350`). `headlessWindows` is only emptied by an explicit `hs:hb:close`; nothing closes a window when its session is deleted, when the shell window closes, or on any idle timer.
4. **`Shell.memory` is never pruned** (`Shell.tsx:160`, written at 412-421, 707, and by `patchPanel`). It retains drafts, attachment paths and complete `PanelState` objects — including favicon data URLs on every tab — for every session visited since launch, including deleted ones.
5. **Two title-bar controls are inert.** `TitleBar.tsx:168-173` renders Help and Profile as `UtilityButton`s with `cursor: 'pointer'` and a tooltip but no `onClick` (`UtilityButton`'s `onClick` is optional, line 35). Under AGENTS.md rule 2 ("No dead code… No stubs for capabilities nothing calls") these are either unbuilt product surface that needs a plan slot, or dead code.
6. **The 2 s connector poll was supposed to be shared and is not.** DESKTOP.md slice 4 says "Lift the 2 s connectors poll so the per-app page shares it"; `pages/App.tsx:82` starts its own `setInterval(refreshConnectors, 2000)` and `Shell.tsx:433-436` has a separate `refreshConnectors` fired on demand by the `+` menu.
7. **The context ring is a character heuristic, not a token count.** `ChatView.tsx:1554-1555` computes `JSON.stringify(messages).length / 4` against `contextTokens`, and `contextTokens` falls back to a hard-coded `16384` (`Shell.tsx:531`) when neither the selected model nor the default model reports a `contextLength`. Compaction runs on the engine's real count (`PLATFORM.md` §; "it runs where the tokenizer and the window are, so the count it acts on is the engine's"), so the ring and the engine can disagree.
8. **The model chip's provider label is parsed out of the model id.** `Shell.tsx:1042`: `modelId?.split(':')[1]?.split('/')[0] ?? 'provider'`. A cloud model whose id does not carry that shape shows the literal word "provider".
9. **No packaging, no signing, no updater, and the resource paths only resolve from a source checkout** (§9). `bundledAppsDir` and `uiDir` climb four directories out of `out/main` into `bundled/` and `packages/ui/dist`. Any packaging work starts by rewriting `main/index.ts:67-68` and `147-149`, and by deciding what `extraResources` carries the bundled apps and the design system.
10. **The settings breadcrumb only understands one detail level, and only for connectors.** `SettingsView.tsx:95-101` splits on `/` and special-cases `connectors`. Any second detail page (a skill, a grant, a schedule) needs that generalised.
11. **`GeneralPage` is three dimmed rows.** `pages/General.tsx` is 14 lines and writes nothing. If launch needs autostart or a data-root control, General is empty ground — and `PLATFORM.md` §3.4 records that "Autostart defaults and the user-visible download names are open (§14)".
12. **Skills exist in the agent and in canon but have no route, no client and no surface.** §11 item 8.
13. **`sessions.spawn` and `panel.place` are declared capabilities with no minting path**, which DESKTOP.md slice 3 already flags as "a bug signal, not a fallback". Any subagent work has to close that first.
14. **`AppMainView`'s `kind` union includes `'core-session'` but never renders it.** `AppMainView.tsx:16-20` accepts `'markdown' | 'own' | 'core-session'` and returns a `RealmSlot` for anything that is not `'markdown'`; `Shell.tsx:1085` already branches on `showChat` so `AppMainView` is only reached with `'markdown'` or `'own'`. The third member of the union is unreachable.
15. **The 236/60 px sidebar widths are duplicated** across `Sidebar.tsx` and `SettingsNav.tsx:61,119` as inline numbers, with only a prose warning that they must match (DESKTOP.md slice 2). Any width change is two edits.
16. **Windows caption hover costs a 60 ms cursor read** whenever the pointer is within 2 s of the bar (`main/index.ts:474-495`). Correct by design, but it is main-process work on a timer and worth naming in any battery/idle discussion.
17. **`TurnRail` is shipped product that canon does not mention.** `ChatView.tsx:119-260` plus the constants at 63-67 implement a per-turn rail beside the transcript with hover swell, an exchange preview and click-to-travel. `grep -i "rail\|minimap\|turn mark" docs/archive/DESKTOP.md docs/SOMEDAY.md` finds only the settings rail and unrelated prose. `AGENTS.md` and `DESKTOP.md` both say "a decision that is in neither plan is not decided", so this is either an undocumented decision that needs a dated entry in `DESKTOP.md` §1 or product that shipped outside the plan. The same applies to the `GREETINGS` empty-screen headlines (71-76).
18. **The renderer talks to two servers with two different auth stories.** Everything goes through `api.ts` with the platform bearer token, except (a) `Shell.tsx:323` which fetches `http://127.0.0.1:${LOOPBACK_PORT}/control/bundle` on the **inference daemon** with no auth, and (b) `RightPanel.tsx:1396-1399` and its siblings which build platform URLs by hand from `window.hearthscale.harnessUrl`/`token` rather than through `api.ts`. Both are working code; both are places a packaging or port change will break silently.
19. **`hs:pick` returns raw paths with no confinement check in the client.** `main/index.ts:234-239` returns whatever the dialog gave; `Shell.tsx:424` calls `attachFile` per path and `Shell.tsx:428-431` sends a folder to `attachRoot`. That is the intended D17 design (a named file mints its own read grant; a folder raises the root card), but it means the client's attachment list can name a path the platform will later refuse, and the composer chip shows no state for that.

---

## Questions the plan must answer

1. **Does the settings nav's group vocabulary change?** D1 names the sections "Settings, Apps and Plugins" verbatim. A General / Integrations / Apps / Plugins reorganisation contradicts it and needs a dated D-numbered amendment in `DESKTOP.md` §1. Which sections exist, what each holds, and what "Integrations" means for the existing Connectors page and the not-yet-existing Skills page are all open.
2. **Is a Skills surface in scope for launch, and where does its data come from?** There is no `/skill` route, no client, no page. If it ships, someone must decide the route group, whether user skills under `<data>/skills/` are editable from the client or only listed, and how a name collision (which the agent "warns and keeps the first found") is shown.
3. **How does the collapsed 60 px rail express four groups?** Today it is one flat icon column with no separators. Either the rail grows separators, or the reorganisation is expanded-only.
4. **What is the packaging target for launch — installer, signing identities, and per-OS scope?** `PLATFORM.md` §3.4 decides the shape (one streamed installer, per-user, HKCU, `--uninstall`) but nothing is built and no certificate, notarisation account, or code-signing pipeline exists in the repository. Windows-only at launch, or all three?
5. **Does an updater ship at launch, and of what kind?** §3.3 says the desktop client updates the daemon it supervises and that `GET /hello` carries `build` and `api`, but no update channel, no signature check and no restart flow exists. The General page's "Automatic updates" row is a placeholder that needs either an implementation or removal.
6. **What is the memory budget, and what gets evicted?** Realms never die, panel guests stay mounted, `Shell.memory` never prunes, headless windows accumulate. Someone must decide an eviction policy (idle realm teardown? a cap on live panel guests? pruning `memory` on `session/deleted`?) or accept the growth and state a number.
7. **Where do a terminal, a PR pane and a diff viewer live — the shell or an app realm?** `examples/coding-app` is canon's reference for "a diff panel drawn in its own realm", which argues all three are apps. If any becomes a built-in panel kind, that is a reversal of the app-draws-its-own-UI rule and needs writing down.
8. **Does a terminal mean a live PTY?** Today the only substrate is per-tool-call `run/output`. A persistent shell is new platform surface, a new long-lived child process, and a permission model that does not fit the per-command `PermissionAsk` ladder. Scope and consent story are both open.
9. **What is a subagent, in the data model?** Sessions have no parent. D4 fixes projects at one level and §4 rejects nested projects outright. Is a subagent a session with a parent (new field, new event, new sidebar row kind and windowing arithmetic), or a transcript-level construct inside one session? Nothing in canon decides it.
10. **Does panel state persist across restarts?** D15 confines `localStorage` to "collapsed sidebar, open projects, unread marks". A terminal or PR pane the user expects to find where they left it needs either an amendment to D15 or a platform-side store.
11. **Should the App page's description live in the header at all?** The anchoring fix has two shapes — clamp the description inside a fixed-height header, or move it below a standard `SettingsTitle`. The second makes the App page consistent with every other page; the first keeps the app-store-like header. That is a design call, not a code call.
12. **What do Help and Profile in the title bar do?** They are drawn, tooltipped and inert. Either they get destinations (a help surface, an account surface — and §11 accounts are explicitly deferred on this branch) or they come out.
13. **Is the in-process platform the shipping topology?** `main/index.ts:64` starts the whole platform inside the Electron main process when no daemon is found, while `PLATFORM.md` §3.4 installs `Client`, `Platform` and `Inference` as three separate programs. Which one launch ships decides the memory story, the crash-isolation story and the installer.
