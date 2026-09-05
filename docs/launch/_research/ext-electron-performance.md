# Electron memory and performance — research digest

Topic: `electron-performance`. Prepared 2026-09-05 for the Hearthscale launch plan.

Scope: what each Electron process costs, `WebContentsView` vs `<webview>`,
background throttling, Chromium/V8 flags, preload cost, how to measure,
React-side wins for a streaming transcript, Node-side wins for `hearthp`, and
how T3 Code (`C:\Users\Bebob\AppData\Local\t3code-src`) solves the same
problems.

**Verified** = I read the file or the vendor doc. **Inferred** = my reasoning on
top of it. Every file reference below is a real line I read.

---

## 1. Hearthscale's current process shape (verified)

Read from `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\apps\desktop\src`
and `packages\`.

Electron `^43.4.0`, `electron-vite ^5`, React `^18.3.1`
(`apps/desktop/package.json`).

| Process | Where it is made | Notes |
| --- | --- | --- |
| Browser (main) | `apps/desktop/src/main/index.ts:180` | one `BrowserWindow`, `webviewTag: true`, `sandbox: false` |
| Shell renderer | same window | React 18 shell: sidebar, chat, right panel |
| GPU + network/storage/audio utility | Chromium | always present, not app code |
| One realm renderer per app | `apps/desktop/src/main/realms.ts:120` | `new WebContentsView({ webPreferences: { partition: 'persist:app-<id>', sandbox: false } })` |
| One guest renderer per browser tab | `apps/desktop/src/renderer/src/shell/RightPanel.tsx:1069` | `<webview>` |
| One guest renderer per native file preview | `RightPanel.tsx:1588` | `<webview key={preview.path}>` |
| One hidden `BrowserWindow` per headless browse session | `main/index.ts:342` | `webPreferences: { session: session.defaultSession, backgroundThrottling: false }` |
| One Node fork per running app | `packages/platform/src/apps.ts:623` | `fork(hostPath, [], { execArgv, env, stdio: 'pipe' })` under Node's permission model |
| `hearthp` | Node | platform daemon |
| `hearthd` | Rust | inference |

A user with three apps installed, two browser tabs open, one file preview open
and a model loaded is running roughly **17 OS processes**. Every one has a floor
cost, and the floor dominates.

### Five structural hot spots I can name from source, not from guesswork

1. **Realms are never destroyed.** `RealmManager.ensure()` creates a realm on
   first show; `hide()` only calls
   `this.win.contentView.removeChildView(realm.view)` (`realms.ts:176-182`).
   `this.realms` has no `delete`, no eviction, no `view.webContents.close()`.
   Once an app has been opened, its renderer lives until the window closes.
   Ten apps opened once = ten resident renderers.
2. **Hidden headless windows run unthrottled, forever.** `headlessWindow()`
   keeps a `Map<string, BrowserWindow>`; only `hs:hb:close` removes an entry
   (`main/index.ts:336-372`). The windows are `show: false` **and**
   `backgroundThrottling: false` — invisible so nobody notices, and exempt from
   Chromium's timer/rAF throttling so a page with a `setInterval` animation
   burns CPU indefinitely. A driven session never explicitly closed leaks a full
   renderer with a live event loop.
3. **Browser tabs stay mounted by design.** `RightPanel.tsx:504-513` renders
   every tab body and switches with
   `display: tab.id === state.active ? 'flex' : 'none'`; the `BrowserTab`
   comment says "The webview stays mounted per tab so navigation history
   survives tab switches". Correct UX, but N tabs = N live renderers, with no
   discarding.
4. **`hearthp` pins every session it has ever opened.**
   `packages/agent/src/session/store.ts:49`:
   `private readonly loaded = new Map<string, Loaded>()`, where `Loaded` holds
   `entries: SessionEntry[]` **and** `byId: Map<string, SessionEntry>`
   (lines 25-26) — the whole transcript twice. `openLog` reads the file in one
   shot with `readFile(path)` (`jsonl.ts:69`). The only `loaded.delete` is at
   line 489, on session deletion. Browsing twenty old sessions in the sidebar
   loads and pins twenty transcripts.
5. **An O(n²) allocation on the chat path.**
   `apps/desktop/src/renderer/src/shell/ChatView.tsx:808`:
   `const historyChars = useMemo(() => JSON.stringify(chatMessages).length, [chatMessages])`.
   The entire conversation is serialised to a throwaway string purely to count
   characters, re-running on every change to `entries` — every tool call, tool
   result and completed message. Over a 200-turn session with large tool
   outputs that is many megabytes of transient allocation and O(n²) total work.

---

## 2. What each process costs

Order-of-magnitude only; re-measure on the owner's machine.

* **Browser (main)**: Node + Chromium browser process, typically 50-120 MB
  working set. Its CPU matters more than its bytes — it is the only process
  that can freeze the whole UI.
* **GPU process**: 60-200 MB depending on driver and how many compositing
  surfaces are *visible*.
* **Each renderer** (shell, each realm, each `<webview>` guest, each hidden
  window): a fresh V8 isolate + Blink document + compositor. A commonly cited
  figure is that "an empty Electron app with a basic window uses 50-100 MB";
  a real React app is 80-250 MB, a heavy third-party page 150-600 MB. Mechanism
  verified; the numbers are community reports, not vendor figures.
* **Utility processes** (network, storage, audio): 20-60 MB each, spawned and
  reaped by Chromium.
* **Node app-host fork**: ~35-45 MB RSS before the app's own code. Shape
  verified at `apps.ts:623`; number inferred.

**Consequence: Hearthscale's memory curve is dominated by the count of live
renderers and Node forks, not by the shell's own JS.** Micro-optimising React
before capping renderer count optimises the wrong term.

### Process reuse and partitions

Chromium's site isolation reuses a renderer for the same site inside the same
`StoragePartition`, and starts reusing processes aggressively once a soft
process limit is hit. Two facts that bite here:

* Each realm uses `partition: 'persist:app-<id>'`. A different `StoragePartition`
  means a different process, always — no sharing, even for two apps served from
  the same localhost origin. That is the right security posture, and it is why
  realm count maps 1:1 to process count.
* Electron does **not** currently reuse a renderer across `WebContents` for
  same-origin pages (electron#49960 is the open request). `--process-per-site`
  and `--renderer-process-limit` are Chromium switches that partly work in
  Electron (electron#11303, electron#37437) but they cut across the partition
  boundary and are not a supported configuration. Do not reach for them.

---

## 3. `WebContentsView` vs `<webview>` vs `<iframe>`

Verified from Electron's own docs.

`https://www.electronjs.org/docs/latest/tutorial/web-embeds`:

> "Compared to an `<iframe>`, `<webview>` tends to be slightly slower but offers
> much greater control."

> "We do not recommend you to use WebViews, as this tag undergoes dramatic
> architectural changes that may affect stability … We do not guarantee that the
> WebView API will remain available in future versions of Electron."

| | `<iframe>` | `<webview>` | `WebContentsView` |
| --- | --- | --- | --- |
| Process | same renderer (or OOPIF) | own guest renderer | own renderer |
| Owned by | DOM | DOM, renderer places it | main process |
| Layout | CSS, free | CSS, guest composited separately | main computes and pushes `setBounds` |
| Overlay/z-order | native | glitchy above guests | views paint above the window's web content |
| Own session/partition | no | yes | yes |
| Deprecation risk | none | stated by Electron | none — the recommended path |

The migration guide is `https://www.electronjs.org/blog/migrate-to-webcontentsview`.
One community report cited in search results claims a seven-view app saw
**~8 % memory drop and ~200 ms faster startup** moving BrowserView →
WebContentsView, because views go through the standard Chromium Views
compositing path. I could not verify that at source — directional only.

**Hearthscale is split down the middle**: realms use `WebContentsView`, browser
tabs and file previews use `<webview>`. Defensible — the browser panel wants
DOM-driven layout with a glass nav row above it, the realm wants main-process
control — but it puts the deprecation risk on the most user-visible surface.

Memory semantics that matter:

* `removeChildView(view)` detaches from the window's view tree, so the view
  stops painting, but **the renderer stays alive**.
* `View.setVisible(false)` — "If false, the view will be hidden from display"
  (Electron `View` docs) — likewise hides without freeing.
* Only `view.webContents.close()` (which "closes the page, as if the web content
  had called `window.close()`") reclaims the process. `forcefullyCrashRenderer()`
  "forcefully terminates the renderer process that is currently hosting this
  webContents" and fires `render-process-gone`; it is the recovery path, not the
  eviction path.
* Unmounting a `<webview>` element from the DOM destroys its guest — which is
  why the React tree, not the main process, owns webview lifetime today.

---

## 4. Background throttling and hidden windows

Chromium throttles hidden renderers. The relevant behaviours (from Chrome for
Developers, "Heavy throttling of chained JS timers beginning in Chrome 88" and
the blink-dev intents):

* `requestAnimationFrame` is not called at all for a background page (since
  2011).
* Background timers are clamped: sub-100 ms timers become ~500 ms, animation
  frames drop to roughly 10 fps where they run at all.
* **Intensive throttling**: timers scheduled once the page has been hidden more
  than 5 minutes, with a chain count ≥ 5, silent for ≥ 30 s and no WebRTC, are
  checked **once per minute**.
* A page playing audible audio is treated as user-visible and exempt, for
  several seconds after the audio stops.

Electron exposes this as `webPreferences.backgroundThrottling` (default `true`)
and `webContents.setBackgroundThrottling(allowed)`.

**T3 Code's pattern is the one to copy** — verified at
`apps/desktop/src/window/DesktopWindow.ts:364-370`:

```
// The window boots hidden (show: false until ready-to-show), and
// Chromium throttles hidden renderers: timers coalesce and rAF stops,
// which stalls first paint. Boot unthrottled; the first-reveal trigger
// re-enables throttling so a hidden or minimized window goes back to
// being cheap after it has been shown once.
backgroundThrottling: false,
```

and at `DesktopWindow.ts:731-737`:

```
bindFirstRevealTrigger(revealSubscribers, () => {
  // Boot is done; hand the window back to normal hidden-window throttling
  if (!window.isDestroyed()) {
    window.webContents.setBackgroundThrottling(true);
  }
  ...
});
```

Reveal subscribers are `ready-to-show`, plus `did-finish-load` on Linux.

T3 applies the same shape to frame capture (`preview/Manager.ts:654-666`): a
`setWindowBackgroundThrottling(window, enabled)` helper flips throttling off only
while a picture-in-picture or recording consumer needs frames, and back on when
the last consumer detaches. The PiP window itself is `backgroundThrottling:
false` (`Manager.ts:2921`) because it is an always-on-top panel that must keep
painting while the main window has focus. That is the correct use of the escape
hatch: **scoped to a consumer, not a permanent setting.**

Hearthscale's headless windows are the anti-pattern: permanently unthrottled,
permanently hidden, unbounded in number.

Other levers: `powerSaveBlocker.start('prevent-app-suspension')` only while a
turn runs; `webContents.setAudioMuted(true)` on background guests (a guest
playing audio exempts itself from throttling); `webContents.setFrameRate(n)` for
offscreen rendering only.

---

## 5. Chromium features, V8 flags and preload size

### The strongest empirical data point

**T3 Code, a shipping Electron app with an embedded browser, PiP, recording,
automation and multiple views, sets no performance-related Chromium switches at
all.** I grepped every `appendSwitch` call site in
`apps/desktop/src`: `DesktopPreReadyPlatform.ts:59` sets `class` (Linux WM
class), `:61` sets `password-store`, and `DesktopApp.ts:250` sets
`password-store` again. That is the entire list. No `js-flags`, no
`--disable-features`, no `--renderer-process-limit`.

### Switches, mechanically

Append **before** `app.whenReady()`, in the main process, via
`app.commandLine.appendSwitch(name, value?)`. T3 wraps it in `ElectronApp.ts:188-210`
with a matching `removeCommandLineSwitch`, so a switch can be replaced rather
than duplicated.

The one switch Hearthscale should keep in mind but not enable blindly:
`--disable-features=CalculateNativeWinOcclusion`. On Windows, Chromium's
occlusion detection can wrongly mark a window occluded and blank its guests
(this repo has a memory note about exactly that class of artefact). Disabling
occlusion fixes the artefact but keeps hidden windows painting — it trades a
visual bug for memory. Prefer the capture-bounce workaround already known here.

The largest cheap startup win — `Menu.setApplicationMenu(null)`, listed in
Electron's own performance checklist — Hearthscale already does
(`main/index.ts:222`).

### V8 heap flags

`app.commandLine.appendSwitch('js-flags', '--max-old-space-size=2048')` raises
the heap ceiling for **renderers spawned after that point**. Known limits from
electron#5305, #22705, #41248, #37214:

* No-op for the main process once its isolate exists;
  `v8.setFlagsFromString('--max-old-space-size=…')` is likewise a no-op after
  isolate creation.
* `performance.memory.jsHeapSizeLimit` does not reliably follow the flag, so it
  cannot be used to verify the flag took effect.
* Raising the ceiling **does not reduce memory**; it converts an OOM crash into
  more RSS.

Recommendation: do not set V8 flags at launch. Only if a renderer actually OOMs.

### Preload size

Preloads compile and run in every renderer that uses them, before page script.
Hearthscale has two: `preload/index.mjs` (shell, once) and `preload/realm.mjs`
(**once per app**). The realm preload is the one that multiplies. Keep it to the
bridge surface, with no heavy imports and no transitive pull of the platform
SDK; check the built size in `out/preload/`.

Both Hearthscale surfaces run `sandbox: false` (shell `main/index.ts:200-201`,
realm `realms.ts:124`), with the comment "ESM preloads need the sandbox off".
T3 does the opposite: main window `sandbox: true`, and `<webview>` guests
`"contextIsolation=false,sandbox=true,nodeIntegration=false"`
(`preview/WebviewPreferences.ts:41`) with a `will-attach-webview` handler in
`main.ts` that force-sets `sandbox: true` as defence in depth. Sandboxed
renderers skip the Node bootstrap, so they are cheaper as well as safer.
Moving realms to `sandbox: true` costs the ESM preload (CJS preload instead).

---

## 6. How to measure

### From the main process, whole-app

`app.getAppMetrics(): ProcessMetric[]` — verified from
`.../api/structures/process-metric` and `.../api/structures/memory-info`:

```ts
interface ProcessMetric {
  pid: number
  type: 'Browser' | 'Tab' | 'Utility' | 'Zygote' | 'Sandbox helper' | 'GPU'
      | 'Pepper Plugin' | 'Pepper Plugin Broker' | 'Unknown'
  serviceName?: string   // e.g. 'network.mojom.NetworkService'
  name?: string          // e.g. 'Audio Service', 'Network Service'
  cpu: { percentCPUUsage: number; idleWakeupsPerSecond: number
         cumulativeCPUUsage?: number }
  creationTime: number   // ms since epoch; (pid, creationTime) is the stable key
  memory: {
    workingSetSize: number      // KILOBYTES — "pinned to actual physical RAM"
    peakWorkingSetSize: number  // KILOBYTES
    privateBytes?: number       // KILOBYTES, Windows only
  }
  sandboxed?: boolean                                             // macOS/Win
  integrityLevel?: 'untrusted'|'low'|'medium'|'high'|'unknown'    // Windows
}
```

> "All statistics are reported in Kilobytes."

T3's telemetry publisher does the conversion and the labelling
(`apps/desktop/src/telemetry/DesktopTelemetryPublisher.ts:258-262`):

```ts
workingSetBytes: Math.max(0, Math.round(metric.memory.workingSetSize * 1024)),
peakWorkingSetBytes: Math.max(0, Math.round(metric.memory.peakWorkingSetSize * 1024)),
```

and **only samples when a consumer is subscribed**:
`demand ? electronApp.getAppMetrics : Effect.succeed([])` (line 198), with
intervals of 1 s live, 5 s on battery, 15 s constrained, 30 s active / 2 min idle
for host power (lines 172-177), and its sample loop also folds in
`powerMonitor` lock/suspend/battery/thermal/speed-limit events. **Copy that
gating** — a metrics poll that always runs is itself a battery bug.

`getAppMetrics` gives pids, not labels. Join them yourself:
`webContents.getAllWebContents()` → `wc.getOSProcessId()` for the pid, and your
own map for the name. Hearthscale already keeps
`private readonly byWebContents = new Map<number, string>()` (`realms.ts:19`),
so realm labelling is nearly free.

### Inside a process

* `process.getProcessMemoryInfo(): Promise<{ residentSet?, private, shared }>` —
  kilobytes, after ready. **`residentSet` is absent on macOS** because of
  in-memory compression; use `private`.
* `process.getHeapStatistics()` — V8 heap in KB: `totalHeapSize`,
  `usedHeapSize`, `heapSizeLimit`, `totalAvailableSize`, `mallocedMemory`,
  `peakMallocedMemory`, `totalPhysicalSize`, `doesZapGarbage`.
* `process.getBlinkMemoryInfo()` — `{ allocated, total }` in KB. A leak visible
  here but not in `getHeapStatistics` is DOM/Blink, not JS.
* `process.getSystemMemoryInfo()` — `total`, `free`, `swapTotal`, `swapFree` (KB).
* `process.takeHeapSnapshot(filePath): boolean` — writes a `.heapsnapshot` for
  DevTools → Memory. Works in main and renderer.

### `webFrame.getResourceUsage()` — the one most people miss

From a renderer, `webFrame.getResourceUsage()` returns Blink's internal memory
cache usage:

```
{ images, scripts, cssStyleSheets, xslStyleSheets, fonts, other }
// each is { count: number, size: number, liveSize: number }   // bytes
```

The canonical case study (seenaburns.com, "Debugging Electron Memory Usage") is
worth repeating in full because it matches Hearthscale's shape exactly. The
author's app was using 859 MB RSS with a **7.3 MB** JS heap and 142 MB
`external`. `getResourceUsage()` showed `images: 694 count, 1022.10 MB size,
879.37 MB liveSize` — images cached by Blink and never released, because
"this being a single page app, there is no navigating away to flush the cache
from the current page." Calling `webFrame.clearCache()` dropped RSS from
885 MB to 533 MB immediately.

Electron's own warning: `clearCache()` "attempts to free memory that is no
longer being used (like images from a previous navigation)", but "blindly
calling this method probably makes Electron slower since it will have to refill
these emptied caches" — call it on an event that means the page now needs less.

**Hearthscale's shell is exactly that shape**: a single-page app that never
navigates away (`will-navigate` is refused at `main/index.ts:204-209`), showing
site icons, file icons, image attachments and file previews. This is my
highest-confidence prediction for where a slow memory climb will be found.

### Tracing

`contentTracing` (main process) records a Chromium trace you open in
`chrome://tracing` or Perfetto:

```js
await contentTracing.startRecording({ included_categories: ['*'] })
// ... reproduce the jank ...
const path = await contentTracing.stopRecording()
```

For memory specifically:

```js
await contentTracing.enableHeapProfiling()          // experimental
await contentTracing.startRecording({
  included_categories: ['disabled-by-default-memory-infra'],
  excluded_categories: ['*'],
  memory_dump_config: { triggers: [{ mode: 'detailed', periodic_interval_ms: 1000 }] }
})
```

`enableHeapProfiling()` "only takes effect if the `disabled-by-default-memory-infra`
category is included". `getTraceBufferUsage()` returns `{ value, percentage }`.

### Out-of-process, whole tree (the T3 pattern worth stealing)

`getAppMetrics` only sees Electron's own children. It cannot see `hearthp`,
`hearthd`, the Node app-host forks or a model process — and it never reports IO.

T3 ships a **Rust sidecar**, `native/resource-monitor` (`t3-resource-monitor`
0.1.0, `license = "MIT"`, `edition = "2024"`, `publish = false`), 1160 lines,
depending only on `serde 1.0.228`, `serde_json 1.0.150` and `sysinfo 0.39.3`.
It speaks newline-delimited JSON on stdio with a versioned protocol
(`RESOURCE_MONITOR_PROTOCOL_VERSION = 2`; the TypeScript contract is
`packages/contracts/src/resourceTelemetry.ts`).

Commands in: `configure { version, rootPid, sampleIntervalMs, externalProcesses }`,
`setExternalProcesses`, `setSampleInterval`, `setStreaming`, `sampleNow { requestId }`,
`readHistory { requestId, windowMs }`, `shutdown`. Guard rails compiled in:
`MIN_SAMPLE_INTERVAL_MS = 250`, `MAX_SAMPLE_INTERVAL_MS = 60_000`,
`HISTORY_RETENTION_MS = 1 h`, `MAX_HISTORY_SNAPSHOTS = 3_600`,
`MAX_HISTORY_RETAINED_ENTRIES = 20_000`,
`MAX_HISTORY_RETAINED_BYTES = 64 MiB`, `HISTORY_CHUNK_SNAPSHOTS = 32`,
`INPUT_QUEUE_CAPACITY = 64`.

Per-process sample:

```ts
{ pid, ppid, startTimeMs, runTimeMs, name, command, status,
  cpuPercent, cpuTimeMs, residentBytes, virtualBytes,
  ioReadBytes, ioWriteBytes, ioSemantics: 'storage' | 'all-io' }
```

plus a declared capability set so the UI can grey out what the OS will not give
(`cumulativeCpuTime`, `currentCpuPercent`, `residentMemory`, `virtualMemory`,
`ioBytes`, `processStartTime`, `processTree`), a source status of
`starting | healthy | degraded | unavailable | stopped`, and a process category
enum: `server | server-child | provider-root | terminal-root | electron-main |
electron-renderer | electron-gpu | electron-utility | resource-monitor |
unknown-t3`. Process identity is `{ pid, startTimeMs }` with
`PROCESS_START_TIME_PRECISION_MS = 1_000`, so a recycled pid cannot be confused
with the original.

`sysinfo` is MIT/Apache-2.0 dual-licensed, so it can be used freely. T3's crate
is MIT but `publish = false` in a private repo — **copy the design, not the
file**. Hearthscale already has a Cargo workspace at `apps/inference`, so this is
a ~300-line addition, not a new build system.

---

## 7. React-side wins

### What T3 does (verified)

* **React Compiler in production**: `babel-plugin-react-compiler` 1.0.0
  (`apps/web/package.json`), wired in `apps/web/vite.config.ts:161-167` through
  `@rolldown/plugin-babel` with `presets: [reactCompilerPreset()]` from
  `@vitejs/plugin-react`. Automatic memoisation removes hand-written `useMemo`
  and `memo` from every row component.
* **Virtualised transcript**: `@legendapp/list` (`LegendList`) at
  `apps/web/src/components/chat/MessagesTimeline.tsx:612-627` with
  `keyExtractor`, `estimatedItemSize={90}` and `maintainVisibleContentPosition`.
  Comments at lines 144, 254, 587 and 2035 spell out the discipline: shared
  callbacks travel through a `TimelineRowCtx` React context so item props stay
  referentially stable and "LegendList (and React) can skip re-rendering
  unchanged items".
* **Auto-scroll gating**: on only while the user is pinned at the bottom, off
  while reading history (line 254).
* `@tanstack/react-pacer` for debounce/throttle of input-driven work.

### What Hearthscale does (verified, `ChatView.tsx`)

* **Already right — delta coalescing.** Stream deltas accumulate in
  `streamBuffer.current` and are flushed in a single `requestAnimationFrame`
  (lines 623-733). This is the single most important streaming fix and it is
  already in place.
* **Already right — stable identities.** `AssistantTurn` (line 1735) and
  `UserBubble` (line 1576) are `memo`'d, and `turns` is built so settled turns
  keep object identity across streaming updates (line 929): "Memoized — settled
  turns keep stable props, so streaming re-renders only …".
* **Hot spot** — the `JSON.stringify(chatMessages).length` counter at line 808
  (see §1.5). Replace with a running character total updated as entries arrive.
* **Hot spot** — the transcript is not virtualised. Every turn's DOM stays
  mounted; a long session with many diffs and tool blocks grows Blink memory
  without bound and lengthens every streaming flush's layout work. Symptom to
  watch: `getBlinkMemoryInfo().total` rising while `getHeapStatistics().usedHeapSize`
  stays flat.
* No `content-visibility` or `contain` anywhere in the renderer (grepped).

### React Compiler is available to Hearthscale

React Compiler 1.0 (react.dev, 2025-10-07) is "compatible with React 17 and up".
For React 18 you add the `react-compiler-runtime` package and set
`target: '18'` in the compiler config. Hearthscale is on React 18.3.1, so this
is a build-time change with a small runtime shim — no upgrade required.

### The general rules

1. Coalesce stream deltas to one frame (done).
2. Keep settled items referentially stable so `memo` bites (done).
3. Virtualise anything unbounded: transcript, file tree, session list.
4. Never derive an O(history) value per tick — keep running totals.
5. `content-visibility: auto` with `contain-intrinsic-size` on collapsed tool
   blocks is the cheap half-step: it skips layout and paint for off-screen
   subtrees with one CSS rule.
6. Long-lived SPA + many images ⇒ budget for `webFrame.clearCache()` on a
   meaningful event (session switch, panel close).

---

## 8. Node-side wins for `hearthp`

* **Cap the session cache.** `SessionLogStore.loaded` should be an LRU of a
  handful of sessions. `byId` is a pure derivation of `entries` and can be
  rebuilt on demand, halving retained size per session.
* **Stop `readFile`-ing whole transcripts for partial reads.** The primitives
  already exist: `openLog` records `offsets[]` and `lengths[]` per entry
  (`jsonl.ts:26-30`), and `readEntryAt(dir, offset, bytes)` opens the file and
  reads exactly one line (`jsonl.ts:152-166`). Range-read the tail for the
  transcript view; stream with `readline` for full scans. T3's
  `apps/server/src/usage/usageTranscriptReader.ts:118-155` is the model:

  ```ts
  const lines = NodeReadline.createInterface({
    input: NodeFS.createReadStream(filePath, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });
  for await (const line of lines) {
    if (!mightCarryUsage(line, provider)) continue;   // cheap substring reject
    ...
  }
  ```

  The substring pre-filter before `JSON.parse` is what makes a full-file scan
  cheap — parsing is the expensive part and most lines reject on a string
  search. T3 also memoises per file on `(size, mtime)` and distinguishes "empty
  file" (cacheable) from "read failed" (not cacheable).
* **Keep streaming to the client.** The SSE path already streams
  (`apps/desktop/src/renderer/src/api.ts:232-270`, and `realms.ts:76-110` reads
  `res.body.getReader()` with a `\n\n` frame splitter and reconnect backoff).
  Never build a whole response array in `hearthp` before sending.
* **Backpressure on app-host stdio.** `fork(..., { stdio: 'pipe' })`
  (`apps.ts:623`) means a chatty app's stdout accumulates in `hearthp` unless
  drained. Cap retained log bytes per app and drop the middle, or write straight
  through to the day file that `packages/platform/src/logs.ts:20` already
  appends to.
* **Sidecar the sampling.** If a resource panel ships, sample from a small Rust
  process (§6) so hearthp's heap does not grow with a metrics ring buffer.
* Node flags on `hearthp`: `--max-old-space-size` only after a real OOM.
  `--max-semi-space-size=16` can reduce scavenge frequency on a JSONL-parsing
  workload with a high short-lived allocation rate, but it raises RSS — measure
  both sides.

---

## 9. A measurement-first plan for the owner's machine

In order. Each step is a gate: if the number is fine, stop.

**Step 0 — baseline (10 min).** Freshly launched, idle, record
`app.getAppMetrics()` once to a file. That is the floor.

**Step 1 — a process panel.** One `ipcMain.handle` returning
`app.getAppMetrics()` joined with
`webContents.getAllWebContents().map(wc => [wc.getOSProcessId(), label(wc)])`,
polled at 2 s **only while the panel is open** (T3's demand gating). Columns:
label, type, pid, working-set MB, CPU %. ~60 lines, no new dependency. Put it
behind the same env-flag convention `HEARTHSCALE_SHOT` already uses if it should
not be user-visible.

**Step 2 — five scripted scenarios**, recording working set per process at each
checkpoint:

1. Idle, one minute after boot.
2. Open three apps in turn, then navigate away from all three. *Expect three
   realm renderers still resident — tests hot spot 1.*
3. Open six browser tabs, close four. *Expect two guests; if six remain, webview
   teardown is wrong — tests hot spot 3.*
4. Run a 200-turn session, then reload the shell. Compare shell working set
   before and after; take DevTools heap snapshots on both sides and diff, and
   read `webFrame.getResourceUsage()` before and after. *Tests hot spot 5 and
   the Blink image cache.*
5. Drive a headless browse session and never call `hs:hb:close`. *Expect a
   resident hidden renderer with non-zero CPU — tests hot spot 2.*

**Step 3 — hearthp heap.** Add a one-shot `process.memoryUsage()` +
`v8.getHeapStatistics()` to hearthp's diagnostics, open twenty sessions from the
sidebar, read it again. The delta is the `loaded` cache.

**Step 4 — fixes, simplest first.**

1. **Evict realms.** `RealmManager.close(appId)` calling
   `view.webContents.close()` and dropping both map entries, driven by an LRU of
   about three plus whatever is attached. ~20 lines.
2. **Reap headless windows.** Idle timer (say 5 minutes since last command) that
   destroys the window; drop `backgroundThrottling: false` and instead disable
   throttling only for the duration of an `hs:hb:navigate` / `hs:hb:exec`. ~15
   lines.
3. **Bound the hearthp session cache.** LRU of ~4 `Loaded`; rebuild `byId`
   lazily. ~15 lines.
4. **Replace the `JSON.stringify(chatMessages).length` counter** with a running
   total. ~10 lines.
5. **`webFrame.clearCache()` on session switch**, if scenario 4 shows a large
   `images.liveSize`. ~5 lines.
6. **Discard background browser tabs** — store `{url, title, scrollY}` for tabs
   untouched for N minutes and unmount the `<webview>`, restoring on activation.
   Only if scenario 3 says so.
7. **Virtualise the transcript**, or start with `content-visibility: auto` on
   collapsed blocks. Only if scenario 4 says so.
8. **Realm `sandbox: true`** (giving up ESM preloads) — a security and memory
   win, but a real refactor. Defer unless the per-realm floor measures high.

**What I predict** (inferred, to be falsified): realm accumulation and browser
tab count dominate memory; the Blink image cache is second; the transcript is
third; V8 flags and Chromium switches are noise. The `JSON.stringify` line will
appear as CPU jank on long sessions rather than as memory.

---

## Recommendation for Hearthscale

* **Ship a dev-only process panel first** — one `ipcMain.handle` over
  `app.getAppMetrics()` joined to `webContents.getAllWebContents()`,
  `workingSetSize * 1024` for bytes, polled only while open. ~60 lines, no new
  dependency, and it turns every later argument into a number.
* **Then close the four unbounded caches, in this order**: realms that are never
  closed (`realms.ts` — LRU + `webContents.close()`), headless browse windows
  that are hidden *and* `backgroundThrottling: false` (`main/index.ts` — idle
  reap, scoped throttling), `SessionLogStore.loaded` (`store.ts:49` — LRU, drop
  `byId`), and the Blink image cache in the never-navigating shell
  (`webFrame.clearCache()` on session switch). These are named from source, not
  guessed.
* **Adopt T3's boot-throttling pattern verbatim**: create the window
  `backgroundThrottling: false`, then `setBackgroundThrottling(true)` on first
  reveal, so a minimised Hearthscale becomes genuinely cheap.
* **Replace `JSON.stringify(chatMessages).length` in `ChatView.tsx:808`** with an
  incremental character count — ten lines, removes an O(n²) allocation.
* **Only if measurement says so**, virtualise the transcript;
  `content-visibility: auto` on collapsed tool blocks is the cheap first half.
* **Do not set V8 or Chromium flags at launch.** They do not reduce memory, they
  move failure modes around, and T3 — a bigger Electron app with more embedded
  views — ships with none.

## Open questions

* Should realms be evictable at all, or is "an app you opened stays warm" part
  of the product promise? Eviction costs the app its in-memory state and a
  reload on next open, unless apps are required to persist their own state.
* Is there a supported ceiling on browser tabs, or is unbounded tab count a
  feature? Chrome-style silent discarding changes what "my tab is still there"
  means to a user.
* Is a user-visible resource panel (processes, memory, CPU, per app) a shipped
  launch feature or a developer diagnostic behind a flag? T3 ships it in
  Settings; that is a product decision with a support cost.
* Is the `<webview>` deprecation risk acceptable for the browser panel through
  launch, or should the panel move to `WebContentsView` before 1.0? Electron
  states it does not guarantee the API remains available.
* What is the target machine floor — is "runs well on 8 GB with a local model
  loaded" a launch requirement? If so, what memory budget does the shell get
  once `hearthd` has taken its share, and does exceeding it block a release?
* Is a second Rust binary (a `sysinfo` process sampler) acceptable in the
  installer, given it is the only way to see hearthp, hearthd and app hosts in
  one tree?
* Is giving up ESM preloads (to run realms `sandbox: true`) an acceptable trade
  for lower per-realm memory and a stronger boundary?

---

### Sources

* [Electron — Web Embeds](https://www.electronjs.org/docs/latest/tutorial/web-embeds)
* [Electron — `<webview>` Tag](https://www.electronjs.org/docs/latest/api/webview-tag)
* [Electron — WebContentsView](https://www.electronjs.org/docs/latest/api/web-contents-view)
* [Electron — View](https://www.electronjs.org/docs/latest/api/view)
* [Electron — webContents](https://www.electronjs.org/docs/latest/api/web-contents)
* [Electron — webFrame](https://www.electronjs.org/docs/latest/api/web-frame)
* [Electron — Migrating from BrowserView to WebContentsView](https://www.electronjs.org/blog/migrate-to-webcontentsview)
* [Electron — Performance checklist](https://www.electronjs.org/docs/latest/tutorial/performance)
* [Electron — Process Model](https://www.electronjs.org/docs/latest/tutorial/process-model)
* [Electron — `process`](https://www.electronjs.org/docs/latest/api/process)
* [Electron — contentTracing](https://www.electronjs.org/docs/latest/api/content-tracing)
* [Electron — ProcessMetric](https://www.electronjs.org/docs/latest/api/structures/process-metric)
* [Electron — MemoryInfo](https://www.electronjs.org/docs/latest/api/structures/memory-info)
* [Chrome for Developers — Heavy throttling of chained JS timers (Chrome 88)](https://developer.chrome.com/blog/timer-throttling-in-chrome-88)
* [Chrome for Developers — Background tabs in Chrome 57](https://developer.chrome.com/blog/background_tabs)
* [Chromium — Site Isolation design document](https://www.chromium.org/developers/design-documents/site-isolation/)
* [Seena Burns — Debugging Electron Memory Usage](https://seenaburns.com/debugging-electron-memory-usage/)
* [Scott Logic — Analysing multi-window Electron performance using Chromium tracing](https://blog.scottlogic.com/2019/05/21/analysing-electron-performance-chromium-tracing.html)
* [electron#5305 — js-flags max_old_space_size](https://github.com/electron/electron/issues/5305)
* [electron#22705 — js-flags in packaged apps](https://github.com/electron/electron/issues/22705)
* [electron#41248 — jsHeapSizeLimit unchanged by max-old-space-size](https://github.com/electron/electron/issues/41248)
* [electron#11303 — process-per-site proposal](https://github.com/electron/electron/issues/11303)
* [electron#49960 — renderer reuse for same-origin WebContents](https://github.com/electron/electron/issues/49960)
* [electron#37437 — limiting renderer process count](https://github.com/electron/electron/issues/37437)
* [React Compiler v1.0](https://react.dev/blog/2025/10/07/react-compiler-1)
* [sysinfo crate](https://crates.io/crates/sysinfo)

### Local sources read

* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\apps\desktop\src\main\index.ts`
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\apps\desktop\src\main\realms.ts`
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\apps\desktop\src\renderer\src\shell\RightPanel.tsx`
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\apps\desktop\src\renderer\src\shell\ChatView.tsx`
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\apps\desktop\src\renderer\src\api.ts`
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\packages\agent\src\session\store.ts`
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\packages\agent\src\session\jsonl.ts`
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\packages\platform\src\apps.ts`
* `C:\Users\Bebob\AppData\Local\t3code-src\apps\desktop\src\window\DesktopWindow.ts`
* `C:\Users\Bebob\AppData\Local\t3code-src\apps\desktop\src\preview\Manager.ts`
* `C:\Users\Bebob\AppData\Local\t3code-src\apps\desktop\src\preview\WebviewPreferences.ts`
* `C:\Users\Bebob\AppData\Local\t3code-src\apps\desktop\src\telemetry\DesktopTelemetryPublisher.ts`
* `C:\Users\Bebob\AppData\Local\t3code-src\apps\desktop\src\electron\ElectronApp.ts`
* `C:\Users\Bebob\AppData\Local\t3code-src\native\resource-monitor\src\main.rs`
* `C:\Users\Bebob\AppData\Local\t3code-src\packages\contracts\src\resourceTelemetry.ts`
* `C:\Users\Bebob\AppData\Local\t3code-src\apps\web\src\components\chat\MessagesTimeline.tsx`
* `C:\Users\Bebob\AppData\Local\t3code-src\apps\web\vite.config.ts`
* `C:\Users\Bebob\AppData\Local\t3code-src\apps\server\src\usage\usageTranscriptReader.ts`
