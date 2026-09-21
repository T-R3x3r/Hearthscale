# 06 — Coding and workspace surfaces

## State against the code — 2026-09-21

Built: every slice. `examples/coding-app/assets/` survives for the
onboarding's `intro.svg`, against slice 10's note. `contributes.settings` is
declared in the contract and read by nothing. In full in [`NOT-BUILT.md`](NOT-BUILT.md), "The register against the tree — 2026-09-21".

Plan owner: Simon. Written 2026-09-05 against `feat/greenfield` at `f7fbde2`,
revised the same day with Simon's answers, and revised again on 2026-09-06 with
the second, third and fourth rounds. This plan stands on its own: the statements in the
older documents that it makes false are listed at the end, and nothing here is
decided anywhere else.

## The ask

> default diff viewer and some coding support

> terminal in sidebar

> pull requests in sidebar

**The third line is dropped by decision (2026-09-06).** Pull requests ship in no
form at launch: no panel, no plugin, no pull-request tools for an agent. GitHub is
served by plan 07's seeded `github` MCP connector alone, which a user enables with
everything it offers. A pull-request surface returns when a user asks to review
pull requests inside the product; it sits in Deferred with that trigger. The first
two lines are this plan, and they are unchanged by it.

## Where we stand

### The panel is the only pane host, and it is one string switch

*Corrected 2026-09-11.* The panel renders for every app that declares or
holds a panel, not only where `showChat` is true; a declared panel may open
many instances, each a tab keyed by an instance key the realm receives with
its slot; and an app's page opens and closes its own panel tabs through the
bridge (plan 07, **Schedules as the default app**, S1 to S3).

`PanelState` (`apps/desktop/src/renderer/src/shell/RightPanel.tsx:64-71`) is
`{ open, w, full, tabs: PanelTab[], active }`. `PanelTab` (47-62) is
`{ id, kind, title, url?, icon?, path?, driven? }` where `kind` is an untyped
string: `'browser'`, `'files'`, or `` `app:<appId>/<panelId>` ``. The body
dispatch is a ternary ladder at 515-541 with those three arms. Every tab stays
mounted and is hidden with `display: none` (504-512). The empty state
(`RightPanel.tsx:471-499`) is a `LauncherRow` list: Browser, Files, then one row
per panel the **selected app** declares, each drawn with a `DocGlyph` — the
`contributes.panels[].icon` field is ignored, and `offersTo` is never read
(`Shell.tsx:1120` maps only `selApp?.manifest.contributes?.panels`).

The panel renders only when `showChat` is true (`Shell.tsx:1117`), that is when
the selected app's `contributes.main.kind === 'core-session'`. Panel state lives
in `Shell.memory` (`Shell.tsx:114,160`), keyed per session, **in memory only**,
never pruned and never written to disk. (Source: `codebase-desktop-shell.md`
§5.7, §12.)

The shell's tab strip is one window's view state, and view state already lives in
`localStorage` — the collapsed sidebar, the open projects, the unread marks. That
list does not name panel tabs, so slice 8 adds them to it.

### Nothing this plan ships lives inside the client

Ash — the shipped chat app, `bundled/chat/` in the tree today — is **not bundled
at launch**. It is the open-source example app, released on GitHub, seeded into
the registry, and installed during onboarding (plans 04, 07 and 12). Every
sentence below that reads "Ash declares `X`" is therefore an edit to Ash's own
manifest in Ash's repository, not to a folder inside the client. Nothing else in
this plan changes because of it: the manifest fields, the launcher and the panels
behave the same wherever the app was installed from.

What stays inside the client is platform-level and nothing else:
`bundled/browser` and the `schedules` plugin. This plan therefore writes no folder
under `bundled/`. Every slice that edits Ash's manifest works on a checkout of
Ash's repository dev-linked with `hearthscale dev`
(`apps/hearthp/src/cli.ts:493`), which is what each verification opens; the
released artefact and plan 07's seed row
(`07-plugins-connectors-marketplace.md`, the seed catalogue) advance with Ash's
next release, after slice 10, so one release carries
`corePanels: ["browser", "files", "diff", "terminal"]` rather than three.

### What the manifest declares and nothing reads

Three surfaces this plan leans on are declared and dead, and the plan has to build
each one before it can use it.

| Declared | Read by | Consequence for this plan |
| --- | --- | --- |
| `contributes.corePanels` (`contract/src/app.ts:63`, `app-sdk/app.schema.json:108`, `docs/archive/PLATFORM.md:929`, `bundled/chat/app.json:30`) | **nothing.** `grep -rn corePanels` finds only those four | the launcher hard-codes a Browser row and a Files row for every `core-session` app (`RightPanel.tsx:474-489`) and `Shell.tsx:1120` passes only `contributes.panels`. Declaring `diff` or `terminal` buys nothing until the launcher reads the field |
| `'preview'` in that union | **nothing.** the body dispatch has three arms — `browser`, `files`, `app:<id>/<panel>` (`RightPanel.tsx:515-541`) | a third value with no renderer; rule 2 forbids "stubs for capabilities nothing calls" and this plan rewrites that line |
| `panel.place` in `GrantCapability` | **nothing mints it.** `POST /grant` refuses every capability that is not `fs.read` or `fs.write` (`server.ts:648-654`), requires a `path`, and writes the label itself (line 657) | the routes are `GET /grant`, `POST /grant`, `POST /grant/revoke` (`server.ts:639,641,674`), mirrored by `api.ts:182-193`. Minting `panel.place` or `terminal` means changing that route |

Two more shapes are not what a first reading suggests.

- **`executeShell` cannot carry a patch.** `packages/agent/src/tools/shell.ts`
  holds `MAX_LINES = 2000`, `MAX_BYTES = 50_000` and `CAPTURE_BYTES = 400_000` as
  module constants with no options (`:19-22`). It folds stderr into the same
  buffer, trims the raw ring **from the front** while running, returns the
  **tail**, appends its clipping sentence in English prose, and on clipping calls
  a mandatory `file()` spill — which a caller outside a turn has to pass as a
  thrower, the way `apps.ts:866-868` does, so a large diff would reject rather
  than truncate. A tail-clipped, stderr-mixed, prose-appended patch does not
  parse.
- **The root set is install-wide.** `readInRootSet` (`server.ts:1344-1350`)
  matches an `fs.read`/`fs.write` grant of **any** principal. It is not per-app
  confinement. Ash discloses `["~", "~/Hearthscale/Chat"]`, and `enable()` mints
  one `fs.read` grant per disclosed path (`apps.ts:498-516`), so the whole of the
  user's home is already in the set.

### What a panel can reach

Two kinds of panel body exist today.

| Body | Draws where | Reaches what |
| --- | --- | --- |
| Host-drawn (`browser`, `files`) | the shell renderer | platform routes with the bearer token straight from `window.hearthscale` (`RightPanel.tsx:1396-1399` calls `GET /fs/list`), plus main-process IPC (`hs:file-icon`, `hs:hb:*`) |
| App-drawn (`app:<id>/<panel>`) | a `WebContentsView` realm on `persist:app-<id>` (`main/realms.ts:117-146`) | exactly the §7.4 bridge: `call`, `events`, `session(id).entries`, `storage`, `roots`, `open`, `onSlot`, `ready` (`preload/realm.ts`) |

_2026-09-12:_ The app-drawn body is **not** a `WebContentsView`. A realm is a
guest element inside the shell page, on `persist:app-<id>`, loading the same
platform-served document with the same realm preload, which the main process
sets when the guest attaches and which no other guest gets. A native view sat
above the page and was cut by nothing the page drew, so the grip, the panel's
clipping, its maximise, dialogs and tips each needed a rule of their own; a
guest is an element, and an app's panel is the panel primitive the
conversation's panels are, with nothing special. `OPEN-QUESTIONS.md`,
**A realm is a guest of the shell page**.

The realm document is served by the platform (`packages/platform/src/server.ts:1185`)
with a CSP built from the manifest: `default-src 'none'`, `script-src 'self'
'sha256-<boot>'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data:`,
`font-src 'self'`, `connect-src 'self' <disclosures.network>`. Two consequences
the design has to obey: **a realm cannot load a Web Worker** (`worker-src` falls
back to `default-src 'none'`), and **a realm cannot show a remote image** —
`img-src` never carries the network disclosures. `/ui/*` serves only `.css` and
`.woff2` (`server.ts:1161-1163`), so a realm gets the design system's tokens and
classes but **none of its JavaScript**; an app that wants a component must bundle
its own into the one served `ui.js` (`server.ts:1119-1128` allows `ui.js`,
`ui.css`, `icon.svg` and `assets/**`).

### Canon on these two surfaces

- **Diff.** It exists only as the reference app's own panel: §7 "the second
  consumer is `examples/coding-app`: a coding app with a diff panel, its own
  sandbox, its own memory"; §7.3's builder example `a.panels.default('diff');`;
  §12's layout line. The host-drawn set is closed:
  `contributes.corePanels: ('browser' | 'files' | 'preview')[]`
  (`packages/contract/src/app.ts:63`). The shipped example
  (`examples/coding-app/ui.js`) draws four hard-coded lines of fake patch into a
  `<pre>`.
- **Terminal.** Nothing decides one. `terminal` is an icon role in the drop-in
  role list, and §7.6 uses the word for the developer's own console. `run/output`
  (`packages/contract/src/platform.ts:408`) is per tool call, not a process.
  There is no pty dependency anywhere.
- **Placing a panel elsewhere is already decided.** §7.3: "**Placing a panel into
  another app's window is a user act.** An app declares `offersTo`; the settings
  action records a `panel.place` grant; the client draws the tab and the app
  draws the body." `panel.place` is in `GrantCapability`
  (`packages/contract/src/platform.ts:32`) with **no minting path**, and
  `GrantGroups.tsx:173` parks it in the **Other** list, whose presence is a bug
  signal rather than a fallback.
- **No sandbox provider hosts an interactive shell for us.** On Windows, §9:
  "srt-win grants ancestor traverse only for the working tree, not for arbitrary
  `allowRead` paths, so a spawned `node`/`npx` server never starts under it, even
  from `Program Files`" — the same limit that took connectors out of the fence
  (§8, decided 2026-09-02). The macOS and Linux providers are built at launch
  (plan 05, following Anthropic's open-source sandbox runtime: `sandbox-exec` and
  bubblewrap, `packages/platform/src/sandbox.ts:140-157`,
  `_research/ext-sandbox-mac-linux.md`), and those two **can** start an arbitrary
  binary — which makes the terminal's place a decision this plan takes rather
  than a limit it reports. See "The terminal".
- **The consent ladder is written for tool calls.** §4.4's seven steps all begin
  from a tool; §4.5's ask kinds are `tool`, `root`, `connector.bind`,
  `reader.promote`, `surface.pair`, `manifest.review` plus app-declared kinds.

### What an app can and cannot do

`ctx.sandbox.exec(argv, opts)` (`packages/platform/src/apps.ts:844-873`) refuses
outright when the machine has no enforcement (`sandbox.unavailable`) and
otherwise wraps the command in the app's quiet policy — which on Windows cannot
launch a binary outside the working tree. **An app therefore cannot shell out to
`gh`, `git` or anything else on the user's PATH.** An app can open a socket:
Node's permission model does not gate the network, and §7.2 makes
`disclosures.network` the realm CSP and the sandbox net policy. `ctx.secrets`
puts a value in the OS keychain under `app:<id>/<name>`
(`packages/platform/src/secrets.ts:16-42`).

### Everything else this plan leans on

`readInRootSet` (`server.ts:1344-1350`) is the file panel's guard: a path is
readable when it is inside a granted `fs.read`/`fs.write` subject of any
principal, or the user approved it this session; outside it, the route answers
403 and raises a `root` ask. `executeShell`
(`packages/agent/src/tools/shell.ts:111`) is the spawn path **for the bash
tool**, with capture, clipping, wall deadline and a Windows `taskkill` tree kill;
its file comment (`shell.ts:6`) calls it "the one spawn path", which this plan
makes untrue and corrects in the same change (slice 4). The bash tool resolves
**Git Bash** on Windows (`findBash`, `shell.ts:26`), which is not the shell a
terminal panel opens — see "The terminal". `COMMANDS`
(`shell/keybindings.ts:18-24`) holds five ids. A session's workspace is
`~/Hearthscale/<App name>/` (`workspaceRoot`, `apps.ts:188-191`), with the
project's own folder inside it (`sessionCwd`, `apps.ts:198-211`), both minted by
the platform. Asks with no `sessionId` render in the global card
(`Shell.tsx:161,243,1104-1108`); only `tool`, `sandbox.violation`, `origin.read`
and `app:<id>/<kind>` park below a transcript (`sessionCardKind`,
`ChatView.tsx:2129-2136`). `GrantGroups.tsx:105-111` buckets a grant by
capability into **Local files**, **Websites** and a catch-all **Other**, grouped
by principal, where a non-app principal collapses to its kind (line 33).
Icons come from `packages/ui/src/shell-icons.tsx`; every change to a class or a
component also updates `packages/ui/CLASSES.md` and `.design-sync/config.json`
and rebuilds the package, because "the desktop consumes `dist`, not `src`".

## What we copy, and from whom

Source read: `C:\Users\Bebob\AppData\Local\t3code-src`, the T3 Code monorepo,
**MIT**, "Copyright (c) 2026 T3 Tools Inc." Everything below was verified in that
tree by the `ext-t3-coding-surfaces.md` digest; where I say *adapted*, we take
the idea and write our own code.

| Thing | Source | Licence | Copied or adapted |
| --- | --- | --- | --- |
| The diff engine itself | `@pierre/diffs` | Apache-2.0 (library) | **Rejected as a dependency** (2026-09-05). We write the parser and the view in `packages/ui`. The pin is `1.3.0-beta.10` and T3 already carries a local patch against it; its off-main-thread path needs a worker, which a realm's CSP forbids and the shell does not need; and Shiki arrives with it, deciding syntax highlighting by turning up. The behaviours it gets right are copied instead, and they are listed below |
| `RenderablePatch = { kind: 'files' } \| { kind: 'raw'; text; reason }` — a parser that gives up shows plain text with a reason | `apps/web/src/lib/diffRendering.ts` | MIT | Copied as a shape. |
| The review-comment prompt block `<review_comment file="…" range="L120-L124" section="…">` with a fenced diff excerpt | `apps/web/src/reviewCommentContext.ts` | MIT | **Copied verbatim as a wire format.** It is prose in a prompt. |
| Re-anchoring a stored comment onto a freshly parsed patch, and dropping it silently when the patch moved (`restoreDiffReviewCommentRange`) | same | MIT | Adapted. |
| "A diff comment is not sent anywhere on its own — it attaches to the composer draft and rides the next prompt" | `components/diffs/AnnotatableCodeView.tsx` | MIT | **Copied as the design.** |
| PTY contract: client-chosen terminal ids, snapshot-then-stream attach, `TerminalSessionSnapshot`, the event variants, `DEFAULT_HISTORY_LINE_LIMIT = 5_000` | `packages/contracts/src/terminal.ts`, `apps/server/src/terminal/Manager.ts` | MIT | **Copied as the contract**, trimmed to what we need. |
| `node-pty` as the pty | `apps/server/src/terminal/NodePtyAdapter.ts` | MIT (Microsoft) | Copied as the dependency choice. |
| The `spawn-helper` chmod-on-first-load trap on non-Windows packaged builds | same | MIT | Copied as a packaging note for plan 10. |
| The renderer | T3 uses libghostty-vt in WebAssembly | MIT | **Rejected.** It costs a Zig toolchain, a vendored C ABI pin and a Canvas renderer. We use `@xterm/xterm` (MIT), which the digest itself recommends. |
| A right panel as an ordered list of typed surface descriptors with a one-line disabled reason per kind | `apps/web/src/rightPanelStore.ts` | MIT | Adapted; Hearthscale already has `PanelTab`. |

**The diff behaviours we copy, named.** Writing our own viewer is not licence to
relearn what the good ones already know, so the view copies these and none of
them is left to discover during the slice:

1. **A parser that gives up shows the patch as text with a reason** — T3's `raw`
   arm, above.
2. **Sticky per-file headers** while a file's rows scroll (T3 sets
   `stickyHeaders: true`), so the path and the counts stay readable.
3. **Collapse from the file header, and collapse-all in the toolbar** (T3's
   chevron header prefix; GitHub's file header behaves the same way).
4. **"N unmodified lines" separators that expand in place**, loading the old and
   new file text only when the user expands (T3's `FileDiffContentsLoader`, which
   resolves a rename's old path from `prevName`), rather than reading whole files
   up front.
5. **`+N −M` per file, summed from the hunks** (T3's `getDiffLineStat`), and a
   rename shown as `old → new`.
6. **Two gutters, old and new line numbers** — every viewer worth the name has
   them, and they are what makes a unified row addressable for a comment.
7. **A virtualiser whose item metrics equal the rendered geometry.** T3's
   sharpest bug is a viewer that paints 8px under a file's last row while the
   virtualiser is told `paddingBottom: 0`, so every expanded file ran 8px short
   and the end of the list sat past the reachable scroll range. Our row window
   measures the same constants the rows render with, and a slice check scrolls to
   the last row of a long patch.
8. **A cache key over the patch text**, so re-reading the same patch does not
   re-parse it (T3's `buildPatchCacheKey`, an fnv1a pair over length and content).

Intra-line (word-level) highlighting is not copied: T3 itself ships with
`lineDiffType: "none"`, and it sits in Deferred beside split view.

**Where the notices go.** The repository has no `LICENSE`, no `NOTICE` and no
third-party notices file anywhere outside `node_modules`. MIT requires the
copyright notice and the permission notice to travel with copied material, and
code principle 1 forbids a comment that explains where an idea came from, so the
notice cannot live as a comment. This plan creates `THIRD-PARTY-NOTICES.md` at
the repository root in slice 1, holding the verbatim MIT notices of T3 Tools, of
Microsoft's `node-pty` and of `@xterm/xterm`, and Remix Icon's Apache-2.0 notice; slice 1 also adds the file to the
`extraResources` of the `electron-builder` configuration 10-4 creates, so it lands
beside `resources/` in every packaged tree. Its wording is the licence text
itself, so there is nothing in it for anyone to decide.

**The `node-pty` ABI check is a prerequisite of this plan, not of one slice.**
`packages/platform` runs under **two runtimes in one install**: inside the
Electron main process (`apps/desktop/src/main/index.ts:64-74`) and under plain
Node for `apps/hearthp` and `pnpm serve`. The inference to check first, before
slice 6 starts, is that `node-pty`'s published prebuilds are N-API and therefore
load under both without a rebuild. If they do, the terminal ships as planned and
plan 10 only unpacks the module from the asar. If they do not, we do **not** ship
two native builds picked at load — that is the fallback branch rule 3 forbids.
If they do not, the terminal ships in **no** host until they do: slice 6 becomes
`[blocked: `node-pty` prebuilds that load under the shipped Electron and under
plain Node from one install]`, slices 7 and the terminal halves of 8 go with it,
and Ash's manifest declares `corePanels: ["browser", "files", "diff"]`. A terminal
row that exists under `hearthp` and not under the client is the same "two products
under one name" this plan refuses for the fence, and two native builds picked at
load is the fallback branch rule 3 forbids. The diff half of this plan is
unaffected and ships whole.

**The check covers three platforms and only one of them is under this machine's
hands** (2026-09-06). Windows is checked by loading the module in both runtimes;
Linux is checked the same way under WSL2, where `hearthp` runs as plain Node;
macOS is checked by reading the published prebuild list for an N-API build of
the pinned version, and is proved by running only when Simon runs it. That is the
shape every macOS and Linux statement in this plan takes: built now, checked as
far as this machine reaches, and confirmed on the real hardware afterwards.

**Note (2026-09-07): the check passed, so the terminal ships as planned.**
`node-pty`'s current release is **1.1.0**, and it builds against
`node-addon-api` 7, so every binary it loads is N-API and no runtime pins it.
From **one** hoisted install of that release:

- **Windows.** `prebuilds/win32-x64/pty.node` loaded and spawned
  `powershell.exe` under plain Node 22.16.0 (module ABI 127) and under the
  shipped Electron 43.4.0's main process (Node 24.18.1, module ABI 148), N-API
  10 in both. Two runtimes, two module ABIs, one install, no rebuild.
- **Linux.** The published tarball carries prebuilds for `darwin-arm64`,
  `darwin-x64`, `win32-arm64` and `win32-x64` and **none for Linux**, so a
  Linux install compiles `pty.node` from source through the same install
  script; that one binary is N-API too. Under WSL2 it loaded under plain Node
  22.23.2 and spawned `$SHELL`. The consequence belongs to plan 10: the machine
  that builds the AppImage needs a compiler and Python for that install step.
- **macOS.** `prebuilds/darwin-arm64/pty.node` in the published tarball is a
  64-bit Mach-O that imports only `napi_*` and exports
  `node_api_module_get_api_version_v1`, with no V8 symbols at all, and
  `spawn-helper` sits beside it. Simon proves it by running it.
- **`spawn-helper` is a macOS-only target** in 1.1.0's `binding.gyp`, and the
  Linux build produces none, so there is no executable bit to read under WSL2.
  It is a packaging fact for the two `darwin` prebuilds alone, which is where
  plan 10 already puts it.

## Design

### Both surfaces are host-drawn core panels, because the core owns what they show

**Decision.** The **diff viewer** and the **terminal** are host-drawn core
panels, the way `browser` and `files` are today.

**`contributes.corePanels` stays in the contract, and this plan makes it the
switch** (decided 2026-09-06). The field
(`packages/contract/src/app.ts:63`, `packages/app-sdk/app.schema.json:108`) is
how an app offers a core panel — Browser, Files, Diff, Terminal — inside its own
window, so slice 2 makes the launcher read it instead of hard-coding two rows.
Plan 04's manifest pruning deletes `contributes.toolViews` and
`contributes.commands` only; it does not delete `corePanels`.

The reason is not taste. A core panel is right when the panel renders something
the core already owns and every app needs the same view of it. A patch is a view
over the file kit, which the core owns and confines; a pty is a long-lived OS
process, and §7.8 already forbids an app rigging a runtime capability out of its
Node access. Anything that is a third party's product with a third party's
vocabulary is the opposite case: it belongs behind a manifest with
`disclosures.network`, in its own realm, which is canon's rule for app UI.

Two facts settle the diff case beyond the principle. First, "default diff
viewer" means the shipped app shows diffs; an app's own panel cannot be drawn
inside another app's window without the placement grant, and even with it, the
panel would be a second diff implementation bundled into a realm that cannot load
the design system's JavaScript. Second, the diff view wants virtualised rows and
a lot of shared style, and a realm's CSP forbids the worker that would carry the
heavy part. One diff implementation, in `packages/ui`, drawn by the shell.

### "In the sidebar" is the right panel

**Decision (2026-09-05).** The terminal and the diff viewer are right-panel
tabs. The left sidebar keeps its row model —
`new-project | project | session` (`Sidebar.tsx:106-109`) — and gains nothing.

Reason: the left column is the session list, and its windowing arithmetic
(`windowOf`, prefix sums over three row heights) assumes rows that are sessions.
A terminal is a body, not a row. Every body in this product lives in the inner
window or the right panel.

### The diff viewer

**Decision.** `packages/ui` gains a patch parser and a diff view; the shell gains
a `diff` panel kind; the core gains a small VCS read surface; Ash declares the
panel. **No syntax highlighting at launch** (2026-09-05): the transcript's code
fences are plain `<pre>`, a highlighted diff beside an unhighlighted fence reads
as a bug, and when highlighting comes it comes once, for both, with one engine.

**Shapes.** In `packages/ui`:

```
PatchFile = { path, oldPath?, status: 'added'|'deleted'|'modified'|'renamed',
              additions: number, deletions: number, hunks: Hunk[] }
Hunk      = { header: string, oldStart: number, newStart: number, lines: DiffLine[] }
DiffLine  = { kind: 'add'|'del'|'ctx', text: string, oldNo?: number, newNo?: number }
parsePatch(text): { kind: 'files'; files: PatchFile[] } | { kind: 'raw'; text; reason }
```

The `raw` arm is T3's: a patch the parser does not understand is shown as plain
text with the reason on the header, never dropped and never guessed at.

`<DiffView>` renders unified rows only, virtualised with the row-window recipe
already used twice in the shell (`Sidebar.windowOf`, `FilesTab.useRowWindow`),
with the eight copied behaviours above and line selection for comments. Split
view, word wrap and ignore-whitespace are deferred.

**Where the patch comes from.** A `diff` tab carries a source descriptor, and
`PanelTab` grows the two members the new kinds need. The whole shape, once:

```
PanelTab = { id, kind, title, url?, icon?, path?, driven?,
             source?: DiffSource,      // kind === 'diff'
             term?: { cwd: string } }  // kind === 'terminal'

DiffSource = { root: string; scope: 'working' | 'staged' | 'branch';
               base?: string; paths?: string[] }
```

`DiffSource` names a repository and a scope and nothing else, because `git` is the
only thing that produces a patch at launch. A patch an app holds is in Deferred;
the day an app holds one, `DiffSource` becomes a union whose second member names
that app and the call that returns the patch.

`term` carries no id: a terminal tab's pty id **is** `tab.id`, which is why attach
needs no correlation table. Slice 8 writes `id`, `kind`, `title`, `path`, `url`,
`source` and `term` durably; `icon`, `driven` and everything a live pty knows —
its shell, its status and its scrollback — are recomputed on attach and never
stored.

Core routes, guarded exactly like `GET /fs/read` — the root must be inside a
granted `fs.read`/`fs.write` subject, and a path outside raises the existing
`root` ask:

| Route | Answers |
| --- | --- |
| `GET /vcs/repo?path=` | `{ root, branch }` or `{ error: 'not-a-repo' }` |
| `GET /vcs/refs?root=` | `{ current, branches: string[] }` |
| `GET /vcs/diff?root=&scope=&base=&paths=` | `{ patch: string, truncated: boolean }` |

**`git` is the user's own, exactly as in any coding harness** (2026-09-05). We do
not ship it, install it, or wrap an installer around it, any more than we sign a
user into an MCP server on their behalf. A machine without `git` on PATH gets one
named error sentence in the panel and one line in the documentation (plan 11),
which is the same bargain the product makes for every other tool a developer
already has.

**How the routes run `git`.** Not through `executeShell`. That function returns
the **tail** of a combined stdout-and-stderr buffer inside `MAX_LINES = 2000` and
`MAX_BYTES = 50_000`, appends its clipping sentence to the text, trims its raw
ring from the front, and on clipping calls a mandatory session spill a route does
not have. Every one of those makes a patch unparseable, and the numbers this plan
needs (4 MB, a `truncated` flag) exist nowhere in that code.

A new `packages/platform/src/vcs.ts` spawns `git` itself with
`child_process.spawn`, and the shape is:

- **stdout only** into the patch, to a named cap of `VCS_PATCH_BYTES = 4_000_000`;
  **stderr into a separate buffer**, capped at 8 KB, which supplies the error
  sentence and never enters the patch;
- the cap **keeps the head and drops the tail**, so the parser always sees a
  valid prefix — `truncated: true` means "the first N bytes of the patch, whole
  files up to the last complete hunk, and the rest dropped", and the panel says
  "This patch is larger than the viewer reads. Showing the first N files.";
- a 10 s wall deadline with the same Windows `taskkill /F /T` tree kill
  `executeShell` uses, and an `AbortSignal` from the request, so a closed tab
  kills its `git`;
- no spill callback anywhere: nothing is written to a session.

`shell.ts`'s file comment says `executeShell` "is the one spawn path". Slice 4
corrects that sentence to name the bash tool and the sandboxed bash, because
leaving a comment that describes the code wrongly is worse than no comment.

**The diff panel serves repositories the user attached, and says so**
(decided 2026-09-05). A session's workspace is `~/Hearthscale/<App name>/`
(`workspaceRoot`, `apps.ts:188-191`) with the project's own folder inside it
(`sessionCwd`, `apps.ts:198-211`), both minted by the platform; nothing in
`packages/platform/src` runs `git`, so that folder is not a repository and
`GET /vcs/repo` answers `{ error: 'not-a-repo' }` for it. The repo picker in the
panel toolbar lists the granted roots that answer `/vcs/repo` — no ambient
scanning of the disk — and when none does, the panel's empty state says so in
those words: "No repository here yet. Attach a folder that is a git repository to
read its changes." That is what "default diff viewer" promises: every repository
the user attached, read in one viewer, with no per-app implementations. Diffing a
workspace that is not a repository would need the core to record before-and-after
for every `edit` and `write`, which it does not do; that is in Deferred with its
trigger.

**Transcript link.** The turn summary already computes "Changed N files" from the
turn's `ToolItem`s (`ChatView.tsx:377-441`), but **its subjects are display
strings, not paths**: `subjectOf` returns `baseNameOf(value)` for a `path`
argument (line 357) and clips every other subject to 42 characters (line 361), so
two files named `index.ts` in different folders count as one and neither string
can address a file.

So the turn gains **one** list, computed once and used twice: read the `path`
argument out of each `write` and `edit` `ToolItem.arguments` on the turn, resolve
each against the chosen repository root, keep the distinct results, and use that
list both for the count the summary shows and for the `paths` the diff tab
filters on. The count and the filter can then never disagree.

The row is a click target when — and only when — at least one of those paths sits
inside a repository the picker offers; otherwise it stays the plain sentence it is
today. A turn whose only changes came from `bash` contributes no paths: `bash`
counts as a command, not a file, `subjectOf` returns the command's first word, and
the core records no before-and-after for a shell edit. The link is honest about
that by not appearing.

From the user's side this is the whole of it: the agent changed three files in a
repository you attached, you click, you read them.

**Review comments.** Selecting lines offers **Comment**; the comment becomes a
chip above the composer beside the attachment chips, held in `SessionMemory` like
attachments are, and on send it is appended to the prompt in T3's format:

````
<review_comment file="src/app.ts" range="L120-L124" section="Working tree">
```diff
@@ -118,6 +118,8 @@
-  old line
+  new line
```
Please explain this change.
</review_comment>
````

Nothing is persisted, nothing is sent on its own, and a comment whose lines moved
under it is dropped when the patch is re-read. This is the coding support that
makes a diff worth having next to an agent.

### The terminal

**Decision.** The pty is an ordinary child of the **platform process** — today
the Electron main process (`main/index.ts:64-74`), in §3.5's installed topology
`hearthp` — with the user's own account and permissions, **outside the sandbox on
Windows, macOS and Linux alike**. The panel is `@xterm/xterm` in the shell
renderer. No tool can write to a terminal: it is a user surface, not an agent
capability. Ash declares `"terminal"` in `corePanels`, so the row is in the
default app's launcher from the first release (2026-09-05).

**Why outside the fence, on all three platforms** (decided 2026-09-05). On
Windows there is no choice: §9's provider cannot start a binary outside the
working tree, so `powershell.exe` in `System32` never launches under the sandbox
account — the same finding that removed connectors from the fence (§8,
2026-09-02). On macOS and Linux the providers ship at launch (plan 05) and
*could* wrap a shell. We do not use them for this, because a terminal fenced on
two platforms and open on the third is two products under one name: the same
command would work on a Mac and fail on a PC, and the card would have to promise
something different on each. The terminal is the user's own shell everywhere,
with one card and one sentence, and the honest sentence is on the card rather
than a fence implied by the chrome.

Two consequences are worth stating rather than discovering. First, the agent's
`bash` tool **is** fenced wherever a provider reports enforcement, so the shell a
model runs and the shell a user types in differ in confinement as well as in
syntax. Second, on Linux the fence has no network stack of its own
(`_research/ext-sandbox-mac-linux.md` §3.2), so a dev server the agent starts
under it is unreachable from the user's browser, while one started in the
terminal is reachable. The terminal is where a user starts a server they mean to
open.

**Why the model cannot type.** §4.4's ladder governs tool calls, and plan 05's
command reviewer sits on that ladder. Rather than inventing a keystroke-shaped
consent state, the terminal stays out of the tool plane entirely: the agent's
shell is the core `bash` tool under the existing ladder and its reviewer, and the
terminal is the user's own shell, which nothing reviews because nothing but the
user drives it. The two never meet except in one direction the user drives — a
selection can be sent to the composer, exactly like attaching a file, and it
rides the next prompt as quoted text.

**Consent.** One new grant capability, `terminal`, with the **starting folder**
as subject:

```
Grant { principal: { kind: 'app', id: 'ash' }, capability: 'terminal',
        subject: 'C:\\code\\myrepo',
        label: 'A terminal may start in C:\\code\\myrepo from the Ash window' }
```

Three things this grant is not, said plainly because §15 rule 22 is "a compromise
is never marketed as the design":

- **It is not confinement.** The subject is where the shell *starts*. `cd` leaves
  it on the first command, and nothing stops that. The card says so in those
  words: "A terminal here runs your own shell with your full permissions, outside
  any sandbox. It starts in this folder and can move anywhere on this computer."
- **The root-set precondition is install-wide.** `readInRootSet` matches a grant
  of any principal, and Ash's disclosed `~` already puts the whole home folder in
  the set (`apps.ts:498-516`), so "the folder is in the root set" means "the user
  has already shown this install that folder", not "this app may reach it". It
  stays as the precondition because it keeps a terminal off paths no app has ever
  been shown, and for no stronger reason.
- **The app is not the caller.** `POST /terminal` is called by the local surface;
  `c.set('principal', { kind: 'surface', id: 'local' })` (`server.ts:243`) is the
  request principal, and no tool and no app reaches a terminal at all. The app id
  in the grant is the **window the tab lives in**, which is what gives the grant
  one home in Permissions and one revoke. The body carries it; the route reads it.

The card is raised by the user's click on the launcher row, so it has no
`sessionId` and renders as the **global** card (`Shell.tsx:161,243,1104-1108`),
not below the transcript: `sessionCardKind` admits only `tool`,
`sandbox.violation`, `origin.read` and `app:<id>/<kind>`, and this plan does not
change it. It borrows the *sentence* the unsandboxed-run card uses
(`ChatView.tsx:2162-2179`), not its place. One card per app and folder, ever.
`AskKind` is open (`packages/contract/src/platform.ts:74`), so the `terminal` kind
needs no union member and no change in plan 05; slice 6 adds the global card's arm
and its sentences and nothing else.

**Where it shows in Permissions.** `GrantGroups.tsx:105-111` would drop a
`terminal` grant into the catch-all **Other** list, which is reserved for
capabilities with no minting path. Slice 6 adds a fourth named list inside the
app's group, **Terminals**, one row per folder, with the empty-state sentence
"None yet — a terminal is granted the first time you open one in a folder."

**Routes and the stream.**

| Route | Does |
| --- | --- |
| `POST /terminal` `{ id, app, cwd, cols, rows }` | opens or re-attaches; answers a `TerminalSnapshot`; 403 plus a `terminal` ask when no grant covers the folder; 409 `terminal.bound` when another surface holds that id |
| `GET /terminal/:id/stream` | SSE: one `snapshot` frame, then `output` and `exited` frames |
| `POST /terminal/:id/write` `{ data }` | keystrokes, ≤64 KB |
| `POST /terminal/:id/resize` `{ cols, rows }` | |
| `DELETE /terminal/:id` | kills the tree and forgets the history |

There is **no list route**. Nothing in this plan lists running terminals: the tab
knows its own id, and a route nothing calls is the stub rule 2 forbids. If a
"terminals running" surface is ever wanted, it arrives with the surface that
draws it.

```
TerminalSnapshot = { id, app, cwd, shell,
                     status: 'running'|'exited', history: string,
                     exitCode: number|null }
```

**Ids are chosen by the client and sent explicitly; the core allocates none.**
That is T3's rule and it is the reason attach is idempotent: a panel re-attaches
by id, gets the scrollback in the `snapshot` frame, then live output, with no
correlation table anywhere.

**One terminal belongs to one surface.** §4.6 makes every paired surface a
full-authority client, and client-chosen ids make a collision reachable, so the
core records the surface that opened each terminal and refuses `POST /terminal`
from any other with `409 terminal.bound` and the sentence "This terminal is open
on another device." A second surface opens its own terminal with its own id;
keystrokes and `resize` therefore have exactly one writer and never fight. Two
surfaces sharing one shell is in Deferred with its trigger.

The output stream is **its own SSE route, not the platform event bus**. The bus
has a bounded send queue that answers overflow with `resync`; one `dir /s` would
trip it for every surface. A byte stream and a state-change bus are different
things, and canon's stream is documented as the latter.

History is capped at 5 000 lines, output is coalesced in the core at 16 ms and
flushed as one frame, and the shell writes it straight into xterm.

**Shell selection.** Windows: `powershell.exe` resolved from `SystemRoot`.
macOS and Linux: `$SHELL`; if it is unset the open fails with a named error
rather than an invented default. Environment is the platform's own, plus
`TERM=xterm-256color` and `COLORTERM=truecolor`.

**The two shells differ on Windows, and the panel says which one it runs.** The
agent's `bash` tool resolves **Git Bash** and never the WSL stub
(`findBash`, `shell.ts:26`), while a terminal panel opens **PowerShell**. So a
command the model proposes is bash syntax, and pasting it into the panel runs it
under PowerShell; a selection sent back to the composer is PowerShell output read
by a model whose own shell is bash. We keep PowerShell, because the terminal is
the user's own shell and PowerShell is the machine's native one — the tool's Git
Bash is an implementation detail of the tool, not a fact about the machine. The
difference is made visible rather than surprising: the terminal tab's title is
the shell's own name (`PowerShell`, `zsh`, `bash`) followed by the folder, and the
card names the binary it will start.

**Where xterm lives.** `packages/ui` exports a `Terminal` component that owns the
xterm instance, its fit addon and its theme, and takes `onData` plus an imperative
write handle; the desktop wires it to the routes. The grid is a foreign renderer
inside our chrome, which is exactly what the browser panel's `<webview>` already
is. The 16 ANSI colours are fixed per scheme in `packages/ui`; background,
foreground, cursor and selection come from the colourway tokens.

### Placing a panel: `panel.place` gets its minting path

**Decision.** Build what §7.3 already decided. An app's settings page gains a
**Panels** section listing every panel other enabled apps offer to it
(`offersTo === '*'` or the list names it). A switch records the grant:

```
Grant { principal: { kind: 'app', id: 'artifacts' }, capability: 'panel.place',
        subject: 'ash/artifact', label: 'Artifacts shows inside Ash' }
```

The launch consumer is plan 04's artifacts plugin, which contributes
`{ id: 'artifact', kind: 'own', offersTo: '*' }` and draws inside Ash's window.
That plugin is a plugin by `isPlugin` (`contract/src/app.ts:213`) — it publishes a
connector, has no agent and no main view — so canon's plugin sentence, "it has no
window of its own", has to be read narrowly, and this plan reads it so: **a plugin
may contribute a panel another app places, and a placed panel is not a window of
its own.** It opens only where a user placed it, inside another app's window,
never as a sidebar row and never as a main view. The predicate keeps its shape.

The section sits beside the Connectors section on the same page, and like it the
click is the consent, so there is no card. The launcher then lists placed panels
beside the app's own, and the tab body is the existing `RealmSlot`, which already
works end to end. A placed panel gains nothing from its host:
`hs:realm:session-entries` still refuses another app's session
(`capability.denied: not this app's session`).

**It does not behave the same way as an attached connector, and the page says
so.** An attachment is a *setting*, which survives `POST /app/:id/revoke` — a
connector the user chose is a setting, not a grant. A placement is a *grant*,
because §7.3 decided it is one, and `POST /app/:id/revoke` drops every grant of
that principal (`server.ts:1057`). So revoking the **providing** app's
permissions removes its placed panels from every window that had them. The Panels
section carries that sentence under its switches — "Revoking this app's
permissions also removes the panels it shows inside other apps".

This closes a capability that has sat in `GrantCapability` with no minting path,
so it leaves the **Other** list and renders as one line in the providing app's
group. Plan 05 leaves this capability in the **Other** list and once deferred
deleting it from `GrantCapability` under the trigger "an app placing a panel in
another app's window". That trigger fires here: plan 04's artifacts plugin is that
app, so the capability is **minted rather than deleted**, and this slice — which
lands in phase 9, after all of plan 05 — removes the row plan 05 leaves in
**Other** and closes that deferral.

**The route has to change to mint it.** `POST /grant` today requires a `path`,
resolves it, refuses any capability that is not `fs.read` or `fs.write`, and
builds the label itself. `panel.place`'s subject is `ash/artifact` and
`terminal`'s is a folder whose card wording is not "read <path>", while canon defines
`Grant.label` as "what the user was shown, verbatim". So the body becomes
`{ principal, capability, subject, label }`; the route validates that the subject
resolves to a real path **only** for `fs.read` and `fs.write`, and takes the
caller's label for every capability. `addGrant(path, capability, app)` in
`apps/desktop/src/renderer/src/api.ts:184` is replaced by
`createGrant(grant: Omit<Grant, 'createdAt'>)`; its one call site —
`settings/pages/Permissions.tsx:321`, imported at `:26` — moves to it in the same
change, because rule 3 leaves no old signature behind.

### What the permission levels from plan 05 mean here

Plan 05's picker (Manual, Auto, Skip all — per app, then global) answers **asks
that a tool call raised**, and its Auto level runs a command reviewer over the
agent's shell calls. Every consent in this plan is either a user's own click or
an ordinary tool call, so the effect is small and exact:

| Consent | Manual | Auto | Skip all |
| --- | --- | --- | --- |
| Opening a terminal in a folder | one card, once per folder per app | **the same card** — it is a user click, not a tool gate | the same card |
| Typing into an open terminal | never asks, and no reviewer reads it | the same | the same |
| `GET /vcs/*` inside a granted root | never asks | never asks | never asks |
| `GET /vcs/*` outside every root | the existing `root` ask, raised by the user's click | the same ask | the same ask |
| Placing a panel | no card at any level (the switch is the consent) | same | same |

The rule behind the table: **a card a user's own click raised is never
auto-answered**, at any level. The rule is already plan 05's, and it is the
enumerated one: no level answers an ask raised outside a session, because a
session-less yes is written down nowhere and would mint a grant whose label claims
a card nobody saw. The `terminal` ask carries no `sessionId`, so slice 6 adds
`terminal` to that list in the same change that adds the kind, and the command
reviewer governs the agent's `bash` tool and never the user's terminal.

### What is deleted and replaced

- `examples/coding-app/ui.js` and the app's own `diff` panel declaration are
  **deleted**. The manifest declares `contributes.corePanels: ["files", "diff",
  "terminal"]` instead, so the reference app demonstrates placing core panels and
  no longer ships a fake patch in a `<pre>`.
- `panel.place`'s row in `GrantGroups`' **Other** list is deleted; it renders in
  the app group.
- The `DocGlyph` stand-in for every app panel in the launcher
  (`RightPanel.tsx:489`) is deleted; the launcher reads
  `contributes.panels[].icon` and falls to the app's own `AppManifest.icon` when
  the manifest names none.
- The **hard-coded Browser and Files launcher rows** (`RightPanel.tsx:474-486`)
  are deleted. The launcher and the tab strip draw one row per
  `contributes.corePanels` entry instead, so the manifest is the switch it was
  always declared to be.
- **`'preview'` is deleted** from the `corePanels` union in
  `packages/contract/src/app.ts:63` and from
  `packages/app-sdk/app.schema.json:108`, in the same change that adds `'diff'`
  and `'terminal'`. No arm has ever rendered it and this plan is the moment that
  line is touched. Plan 04's artifact preview is a tab kind an artifact card's
  click opens, never a launcher row, so it needs no member of this union.
- `addGrant(path, capability, app)` in `api.ts:184` is deleted and replaced by
  `createGrant(grant)`; its one call site moves in the same change.
- `shell.ts`'s comment "`executeShell` is the one spawn path" (`shell.ts:6`) is
  corrected to name what it is: the spawn path for the bash tool and the
  platform's sandboxed bash.

### What this plan needs from other plans

| From | What |
| --- | --- |
| 08 settings and polish | `FileChip` in `packages/ui` (`08-settings-and-ui-polish.md`, slice 08-2), which slice 5's review-comment chip draws with — `mark` is the `branch` glyph slice 1 adds, `name` is the file and line range, `onRemove` drops the chip. 08-2 lands in phase 1, so the component exists before this plan starts |
| 04 Ash harness | Ash's manifest, wherever its repository puts it, declaring `corePanels: ["browser", "files", "diff", "terminal"]`, and `contributes.corePanels` left standing when 04 prunes the manifest; the artifacts plugin, which is the app that places a panel this plan mints the grant for; **`@file` completion, which this plan does not build** — if it ships at launch it is 04's, and the parts to copy are T3's `composerTrigger.ts` and `composerInlineTokens.ts` (MIT, dependency-free, with the 512-character bound and the scoped-package guard already solved) |
| 05 permissions | the level picker, and the rule that a user-click card is never auto-answered; the macOS and Linux sandbox providers, which this plan deliberately does not use for the terminal |
| 09 design system | the `packages/ui` build ritual — a `remix()` role, `remix-icons.mjs` re-run, a `CLASSES.md` row, a `.design-sync/config.json` entry and a `dist` rebuild in one commit — and the status colours 09-3 lands, which slice 3's diff tokens are `color-mix`ed from so every colourway inherits them. The role is an **interface** icon; the transcript's tool marks are a separate, separately authorable vocabulary that plan 09 owns |
| 10 distribution | packaging a native module: `node-pty` unpacked from the asar, per-platform prebuilds, the `spawn-helper` executable bit on macOS and Linux, and that helper and the `.node` signed with the same Developer ID before notarisation (`_research/ext-sandbox-mac-linux.md` §7.4) — the signing half is the one piece of this plan's macOS work that waits on the Apple Developer ID, and it waits inside plan 10 |

### What this plan gives other plans

- A **core diff panel** over any repository the user attached, which every app's
  window offers by declaring one manifest value.
- A **manifest-driven launcher**: `contributes.corePanels` finally decides which
  core panels an app's window offers, Browser and Files included, so any plan
  that adds a core panel adds one union member and one arm.
- A **core terminal** any app can place by declaring `corePanels: ["terminal"]`.
- **`panel.place` minted**, so any app may offer a panel to another app; this is
  the seam plan 04's artifacts plugin and every later marketplace app needs. Until
  this slice lands, an `offersTo` panel is offered and not placeable, so plan 04
  slice 9's "confirm it opens in the panel" is the one half of that slice's
  verification re-run after this one; everything else 04-9 checks — the artifact
  document's CSP, its network, the connector's attachment and detachment — stands
  on its own.
- A **VCS read surface** (`/vcs/*`) with the root-set guard, reusable by anything
  that needs a patch or a branch name.

## Build order

**Prerequisite, before slice 6 starts:** the `node-pty` ABI check described under
"What we copy". Its two outcomes are named there.

1. **Notices, icon roles and panel marks.** [agent]
   *Goal:* copied work carries its licence, and the launcher and tab strip draw
   real marks for every panel kind.
   *Changes:* `THIRD-PARTY-NOTICES.md` at the repository root carrying the
   verbatim MIT notices of T3 Tools, Microsoft's `node-pty` and `@xterm/xterm`,
   and Remix Icon's Apache-2.0 notice; `packages/ui/src/shell-icons.tsx` gains
   `remix('branch', 'git-branch-line')` — the name is the `remixicon` package's
   SVG file name with **no `ri-` prefix**, which is what
   `scripts/remix-icons.mjs` looks up and what every
   existing glyph uses (`remix('terminal', 'terminal-box-fill')`); that script is
   run; `.design-sync/config.json` and `packages/ui/CLASSES.md` gain their rows;
   `packages/ui` rebuilt; `THIRD-PARTY-NOTICES.md` added to the `extraResources`
   of the `electron-builder` configuration 10-4 creates. This is the mark plan
   09's rule reserves for a plan that draws its own surface, one of the marks
   named outside plan 09's own set and counted in the shipped drop-in list that
   plan keeps. `RightPanel.tsx` reads `contributes.panels[].icon`, which is a path
   inside the app's own folder, served by the `assets/**` arm of
   `GET /app/:id/ui/*` (`server.ts:1119-1128`) — an app brings its own drawing, as
   every app icon does (`AppManifest.icon`, `contract/src/app.ts:139`). Where the
   manifest names none, the row draws the app's own `AppManifest.icon`, so a panel
   is always marked by the app it belongs to and no new interface role is spent on
   a kind. `examples/coding-app/app.json` gains `"icon": "assets/diff.svg"` and the
   file beside it, so the change is visible.
   *Verify:* open the right panel in Ash; the launcher shows the correct mark
   per row, the example app's panel draws the icon its manifest names rather than
   a document glyph, and `resources/THIRD-PARTY-NOTICES.md` is in the packaged
   tree.

   _2026-09-07:_ The notices file already existed: plan 10 slice 4 wrote
   `apps/desktop/resources/THIRD-PARTY-NOTICES.md`, a table of the programs and
   libraries an install ships. This slice moves that file to the repository root,
   keeps its table, adds the verbatim notices under it, and points
   `extraResources.from` at `../../THIRD-PARTY-NOTICES.md`, which electron-builder
   resolves against `apps/desktop` the way the config's other `../../` entries are
   resolved.

   _2026-09-07:_ The pinned `remixicon@4.9.1` declares `Apache-2.0` in its
   `package.json` and ships the text of the **Remix Icon License v1.0**. The
   notices file records both and carries the attribution sentence that licence
   names for itself.

   _2026-09-07:_ `packages/ui/CLASSES.md` is the `hs-*` class list, and a glyph
   adds no class, so a role has no row there; the ritual's other three steps —
   the `remix()` call, the regenerated `remix-paths.ts` and the
   `.design-sync/config.json` entry — are all this mark needs.

   _2026-09-07:_ The panel's mark is `AppIcon`
   (`apps/desktop/src/renderer/src/appIcons.tsx`), which already fetches an
   app-served image with the bearer token and falls to a role mark. `Shell.tsx`
   resolves `panel.icon ?? manifest.icon` where it holds the manifest, and the
   launcher and the tab strip both draw the result.

2. **The launcher reads the manifest.** [agent]
   *Goal:* `contributes.corePanels` is the switch it was always declared to be,
   so every later slice's manifest edit means something.
   *Changes:* the hard-coded Browser and Files `LauncherRow`s
   (`RightPanel.tsx:474-486`) are deleted; `Shell.tsx:1120` passes
   `contributes.corePanels` beside `contributes.panels`; the launcher draws one
   row per `corePanels` entry in manifest order, then one per contributed panel,
   and the tab strip opens only kinds the selected app declares. An app that
   declares no `corePanels` gets no core rows — with no contributed panels either,
   the empty state reads "This app offers no panels."
   `Shell.tsx:490-500`'s `tab.new` and `files.open` arms return without opening a
   tab when the selected app's `contributes.corePanels` does not name `browser` or
   `files`, so the keystroke and the row answer to one switch; `keyChip` still
   draws the chip on the row that exists. `'preview'` is deleted from
   the union in `packages/contract/src/app.ts:63` and from
   `packages/app-sdk/app.schema.json:108`; Ash's manifest keeps
   `["browser", "files"]` until slices 3 and 6 add to it.
   *Note:* the field itself survives plan 04's manifest pruning, which deletes
   `contributes.toolViews` and `contributes.commands` only.
   *Verify:* remove `"browser"` from Ash's manifest, restart, and find the
   Browser row and `Ctrl+T` gone; remove `"files"` and find the Files row and
   `Ctrl+P` gone; put both back and find them return.

   _2026-09-07:_ The launcher's chips were the literal strings `Ctrl+T` and
   `Ctrl+P`, not `keyChip`, which is Shell's own helper. Each core kind names its
   command in the launcher's table and the row reads `bindingOf` and
   `displayCombo` from `shell/keybindings.ts`, so a rebound command shows its new
   chip.

   _2026-09-07:_ That table is a `Record<CorePanel, …>` over the manifest union,
   so a core kind cannot join `contributes.corePanels` without a label, a mark and
   the title of the tab it opens.

   _2026-09-07:_ `'preview'` stays a `PanelTab.kind`: plan 04 slice 7's artifact
   card opens one (`Shell.tsx`'s `openArtifact`), and only the `corePanels` union
   and the schema lose the member.

3. **The patch parser and the diff view.** [agent]
   *Goal:* a unified patch renders in the panel.
   *Changes:* `packages/ui/src/Diff.tsx` (parser, view, row window, sticky
   headers, collapse, expandable "N unmodified lines" runs, two gutters, the
   `+N −M` header, the patch cache key), diff tokens in `theme.css` derived with
   `color-mix` so every colourway inherits them, `CLASSES.md` and `.design-sync`
   rows; `RightPanel` gains the `diff` arm; `PanelTab` gains `source`;
   `contributes.corePanels` gains `'diff'`; Ash's manifest declares it.
   *Verify:* through the drive hook (`HEARTHSCALE_DRIVE`,
   `apps/desktop/src/main/index.ts:576-589`), which runs a script in the real
   renderer and ships nothing: the script opens a `diff` tab over a patch string
   pasted into it from `git diff`. Read the patch in both colourways and both
   schemes, collapse and expand a context run, and scroll to the last row of a
   long patch to prove the row window's geometry. No file-reading diff source is
   built here — the one source is `git`, and it lands in slice 4.

   _2026-09-07:_ The cache key is the patch text itself. A `Map` keyed by the
   string is exact where an fnv1a pair over length and content can collide, and
   it costs no code; the map holds the last three patches, and `parsePatch`
   hands back the identical result object for a text it has already read.

   _2026-09-07:_ `<DiffView>`'s `loadFile(path, oldPath)` answers **one** file's
   text. An unmodified run between two hunks is the same on both sides, so one
   text fills both gutters; `oldPath` is passed so a rename's source can be
   resolved by whoever reads the file.

   _2026-09-07:_ Separators are drawn for the run before the first hunk and for
   every run between hunks. The run after the last hunk has no length until a
   file is read, so nothing claims one.

   _2026-09-07:_ The `diff` arm draws the "No repository here yet" empty state
   this plan names above, because `git` is the only source of a patch and it
   lands in slice 4. `PanelTab.source` is declared here, as the shape of a diff
   tab, and first read there.

4. **`/vcs/*` and the real diff.** [agent]
   *Goal:* the panel shows the working tree of a repository the user attached.
   *Changes:* `packages/platform/src/vcs.ts` spawns `git` itself — stdout to the
   patch under `VCS_PATCH_BYTES`, stderr kept separate for the error sentence,
   head kept and tail dropped on truncation, a 10 s wall deadline, the Windows
   tree kill, the request's `AbortSignal`, no spill; `server.ts` gains the three
   routes with the `readInRootSet` guard; `api.ts` gains the client calls; the
   panel gains its repo picker and scope selector (working, staged, branch with a
   base-ref list) and the "no repository here yet" empty state; `shell.ts`'s
   "the one spawn path" comment is corrected in the same change.
   *Verify:* attach a real repository as a root in Ash, open Diff, change a file
   in an editor, hit refresh, see the change; open Diff in a session whose only
   root is its own workspace and read the "no repository here yet" state; point it
   at a folder that is not a repository and read the same; rename `git.exe` out of
   PATH and read the named error; run it on a repository with a patch over the cap
   and read the truncation sentence with the first files whole.

   _2026-09-07:_ `git` writes a repository's top level with forward slashes on
   Windows (`C:/Users/…`), so a root the picker offers never matches a path the
   rest of the product spells with backslashes character for character. Every
   comparison this plan makes across that boundary — a turn's changed paths
   against a repository, a comment's file against a tab's filter — is made on
   one separator.

   _2026-09-07:_ `GET /vcs/repo` reads the top level with
   `git rev-parse --show-toplevel` and the branch with `git branch
   --show-current`, not with `rev-parse --abbrev-ref HEAD`: a repository with no
   commits has no HEAD to resolve and is still a repository.

   _2026-09-07:_ The three scopes are `git diff` (the working tree against the
   index), `git diff --cached` and `git diff <base>...HEAD`. A file the agent
   created and never added is in none of them, because it is in none of `git`'s
   own answers either.

   _2026-09-07:_ `loadFile` reads the working tree's file through
   `GET /fs/read`, the same silent read the file panel uses. An unmodified run
   is identical on both sides of a patch, so one file fills both gutters and a
   rename's old path is never opened; the head cap that route reads under is the
   bound on how far a run expands.

   _2026-09-07:_ A scope with nothing in it answers an empty patch, which the
   parser would report as "this is not a unified patch". The panel says
   "Nothing has changed here yet." instead, and the parser is left for patches.

5. **The turn link and review comments.** [agent]
   *Goal:* "Changed 3 files" opens those three files, and a line comment reaches
   the model.
   *Changes:* the turn summary computes one list of absolute paths from each
   `write`/`edit` `ToolItem.arguments`, uses it for both the count and the diff
   filter, and becomes a button only when a path sits inside a repository the
   picker offers; line selection in `Diff.tsx`; a review-comment chip in the
   composer row, drawn with `packages/ui`'s `FileChip`; the `<review_comment>`
   block appended on send; `SessionMemory` gains `comments` — each comment holds
   the file path, the old and new line numbers of its anchor and the excerpt, and
   on every re-read of the patch a comment whose anchor no longer matches is
   dropped silently, never re-pointed and never guessed at.
   *Verify:* ask Ash to change two files in an attached repository, confirm the
   summary says two and the tab shows exactly those two, select lines, comment,
   send, and read a reply that quotes those lines. Then edit the file so the
   commented hunk moves, refresh the tab, and confirm the chip is gone rather than
   pointing at the wrong lines. Then ask for a change through `bash` and confirm
   the summary stays a plain sentence with no link.

   _2026-09-07:_ The turn's one list is read from `ToolItem.wrote`, not from the
   `path` argument. The core already resolves every `write` and `edit` against
   the session's own root and records the absolute path it landed on
   (`run.wrote`, `packages/agent/src/tools/files.ts`), and that list rides the
   `tool_result` entry to the renderer, which holds no session cwd and could not
   resolve a relative argument itself. It is therefore exact, and a call that
   failed contributes nothing to the count.

   _2026-09-07:_ The summary row already opens the calls it folds, so the
   **sentence** is the link and the row keeps its own click. A turn with no
   changed path in an offered repository draws the sentence with no link, which
   is what a `bash`-only turn gets.

   _2026-09-07:_ The repositories the picker offers are read once per window in
   `apps/desktop/src/renderer/src/repos.ts` — the granted folders `git` answers
   for — and again when the grants change, so the panel and the summary read one
   list. `Shell.tsx` wraps `ChatView` in the `PlatformEvents.Provider` for that
   second half, as it already wraps `RightPanel` and the settings view.

   _2026-09-07:_ The words the user typed ride the prompt beside the blocks
   rather than inside one. The plan's example carries "Please explain this
   change." inside the tag because one comment is one message there; here one
   message answers every chip on the composer. The tag, its three attributes and
   the fenced excerpt are verbatim.

   _2026-09-07:_ A comment is checked against the patch it was made in and no
   other: a reading of a different repository, or one narrowed away from the
   comment's file, leaves it standing rather than dropping a comment it cannot
   see.

6. **The pty and the terminal routes.** [agent]
   *Goal:* a working shell in the panel.
   *Changes:* `node-pty` added to `packages/platform`; a `terminal.ts` module
   holding the sessions, the surface binding, the 5 000-line ring and the 16 ms
   coalescer; the five routes; `GrantCapability` gains `terminal`;
   `POST /grant` takes `{ principal, capability, subject, label }` and validates a
   path only for the fs capabilities, and `api.ts` gains `createGrant`; the global
   ask card gains the `terminal` kind and its sentences; `GrantGroups.tsx` gains
   the **Terminals** list inside the app group; `packages/ui/src/Terminal.tsx`
   wraps xterm with the fit addon and the token-derived theme;
   `packages/ui/src/index.ts` exports it, `packages/ui/CLASSES.md` and
   `.design-sync/config.json` gain its rows with a
   `.design-sync/previews/Terminal.tsx`, and `packages/ui` is rebuilt, because the
   desktop consumes `dist`, not `src`; `RightPanel` gains the `terminal` arm, and
   a terminal tab's `title` is the snapshot's `shell` followed by the folder's
   base name, recomputed on every attach, so the strip always names the binary
   that is running; `PanelTab` gains `term`; `corePanels` gains `'terminal'`;
   `terminal` joins plan 05's list of session-less asks no level answers; Ash's
   manifest declares it.
   *Verify:* open Terminal, read the card — it must name the shell binary, the
   folder and that the shell can leave it — approve, run a build that prints
   thousands of lines, resize the window, close the tab and reopen it to see the
   scrollback; revoke the grant in Permissions, find it under **Terminals** and
   not under Other, and watch the next open ask again.
   The macOS and Linux halves are written in this slice and checked as far as this
   machine reaches: under **WSL2**, a `hearthp` started there answers the five
   routes over HTTP, so `$SHELL` selection, the `spawn-helper` executable bit, the
   N-API load under plain Node, the ring, `resize` and the exit code are all read
   there; **Simon runs the panel itself on his Mac and on a real Linux desktop
   afterwards**, which is where `zsh` as `$SHELL`, the packaged unpacked module
   and the signed `.node` are proved. Nothing here waits for that: the code ships
   written, and the signing half sits in plan 10.
   *Note (2026-09-07):* **where a terminal starts.** The plan says the body
   carries `cwd` and never says which folder the launcher's row opens in, and
   the renderer holds no absolute path for a session's workspace — the platform
   mints that folder and answers only workspace-relative paths. So a terminal
   tab the launcher opened starts in the **user's own folder**, which every
   install has already been shown, and `PanelTab.term` records the folder the
   shell started in on the first attach, which is what a restored tab reopens
   with.
   *Note (2026-09-07):* **closing the tab ends the shell.** There is no list
   route by decision, so a tab is the only way back to a terminal and a tab
   nobody can reach must not leave a shell running; `closeTab` calls
   `DELETE /terminal/:id`. "Close the tab and reopen it" is therefore read as
   detach and re-attach, which is the same code path slice 8 restores through:
   leaving the session unmounts the body, and returning re-attaches the same id
   and paints the scrollback from the stream's `snapshot` frame.
   *Note (2026-09-07):* the scrollback rides the **stream's** first frame and
   not the `POST /terminal` answer, so output between the open and the attach
   is neither lost nor drawn twice.
   *Note (2026-09-07):* the grant's label names the app by its **id** — "A
   terminal may start in `<folder>` from the ash window" — because the broker
   records the grant where no display name is in hand, and every other label it
   writes names the principal the same way.
   *Note (2026-09-07):* `terminal` joining plan 05's session-less asks is
   **structural, not a list**: no list of those kinds exists in the code, and an
   ask raised outside a session never reaches `LevelStore` at all. The route
   raises its ask with no `sessionId` and reads no level, which is what plan 05
   states in prose.
   *Note (2026-09-07):* the panel needs the platform event stream to retry by
   itself once the card mints the grant, so `Shell.tsx` wraps `RightPanel` in
   the `PlatformEvents.Provider` it already gives the settings view, and
   `RightPanel` gains an `appId` prop — the window the tab lives in, which is
   the app the grant names.
   *Note (2026-09-07):* `POST /terminal/:id/write` answers **413** over 64 KB
   and **409 `terminal.exited`** for a shell that has ended, so a keystroke into
   a dead shell is refused rather than dropped.

7. **Terminal manners.** [agent]
   *Goal:* it behaves like a terminal.
   *Changes:* ``Control+` `` as `terminal.open` in `COMMANDS`
   (`shell/keybindings.ts:18-24`) — the canonical form is the symbol, not the
   code, because `keyName` maps `Backquote` through `PUNCTUATION`
   (`keybindings.ts:36-56`); copy and
   paste; click-to-open for URLs through the existing `openExternal`; "Send
   selection to the composer" as a chip.
   *Verify:* by hand, including a `Ctrl+C` into a running command and a paste of
   a multi-line block.

   _2026-09-07:_ **The convention is `Ctrl+Shift+C` to copy and `Ctrl+V` to
   paste, and `Ctrl+C` is always the shell's interrupt.** Only copy needs code:
   Chromium already writes the clipboard into the textarea xterm reads, so a
   custom `Ctrl+V` arm pasted the block twice and is not written. The copy arm
   also answers `Cmd+C`, because a Mac's own copy would take the empty textarea
   instead of the grid's selection, and it calls `preventDefault` so the two
   never race.

   _2026-09-07:_ **A right-click on the grid is where the actions live** — Copy,
   Paste, and "Send selection to the composer", the first and last dim without a
   selection. It is the pointer path on every platform and the one home the
   selection action needs, so no control is drawn over the grid itself.

   _2026-09-07:_ `terminal.open` **opens or returns to the tab.** A shell is a
   running process rather than a view, so the keystroke activates the terminal
   tab the session already has instead of starting a second one; where the app
   declares no `terminal` in `contributes.corePanels` it does nothing, exactly as
   slice 2 left `tab.new` and `files.open`. The card is raised by the tab body's
   own refusal, which is where slice 6 put it.

   _2026-09-07:_ **A link in the terminal leaves the product.** The shell's other
   panes open a link in the panel browser (`Shell.tsx`'s document listener), and
   this plan names `openExternal` instead: what a program printed is an address
   on the user's own machine, and it opens where the user's other addresses open.
   `@xterm/addon-web-links` draws and activates it; the addon is published from
   the xterm.js repository under the same notice, so `THIRD-PARTY-NOTICES.md`
   names it and `@xterm/addon-fit` beside `@xterm/xterm` rather than repeating
   the licence.

   _2026-09-07:_ **A quote is held exactly as an attachment is**:
   `SessionMemory.quotes`, one `FileChip` per selection beside the attachment
   chips, named "`<shell>` · N lines" with the lines themselves as its tooltip.
   On send each becomes a `<terminal_selection shell="…">` block with the lines
   fenced, ahead of the typed prompt. The shell's name rides with it because the
   agent's own shell is Git Bash and the panel's is PowerShell, which is the
   difference this plan says to make visible rather than surprising.

   _2026-09-07:_ **What a message consumes is not carried into the session it
   creates.** `ensureSession` seeded the new session from the unsaved screen's
   memory and cleared the draft alone, so a chip whose text had already been sent
   stayed in the composer — the callbacks that clear it hold the old key. The
   attachments and the quotes are cleared in that same statement.

8. **Panel tabs survive a restart.** [agent]
   *Goal:* the tabs a user left open are there after a relaunch.
   *Changes:* `Shell.tsx` writes the per-session `PanelState` — `open`, `w`,
   `full`, `active` and the durable `PanelTab` fields — into `localStorage`,
   debounced, keyed by session id, and prunes a session's record when the session
   is deleted. This is one window's view state, which is what `localStorage`
   already holds. A terminal tab re-attaches by its stored id; **a dead shell is
   not restarted silently** — the tab shows "This shell exited (code N)." with one
   **Restart** control the user clicks, because the snapshot's `status` and
   `exitCode` are the state the user came to read, and the scrollback of a process
   the platform ended is gone.
   *Note:* this slice is the only one that makes `PanelState` durable. Plan 08
   names it as such and cuts its own Deferred row for a surviving draft to the
   half neither this plan nor plan 10 owns, so nothing here is duplicated
   anywhere.
   *Verify:* open a browser tab, a diff tab and a terminal, quit, relaunch, find
   the same three tabs, and find the terminal showing its exit code with a
   Restart control rather than a fresh prompt.

   _2026-09-07:_ One record per key of `Shell.memory`, at
   `shell:panel:<key>`. That map is keyed by session id **or** by
   `new:<app>` for the session an app has not started yet, so the record
   follows the same key, and `app/disabled` removes the `new:<app>` record
   beside the `memory` entry plan 10 slice 2 already drops there. That prune
   has landed, so this slice adds the `localStorage` half of both events and
   nothing else.

   _2026-09-07:_ **A restored terminal tab attaches through the stream, not
   through `POST /terminal`.** That route opens a shell for an id the
   platform does not hold (`terminal.ts`'s `open`), so a tab that posted
   first would answer a relaunch with a fresh prompt — the one thing this
   slice forbids. `GET /terminal/:id/stream` answers `404` for an id the
   platform holds nothing under, which makes it the question the tab needs to
   ask: a tab whose record carries `term` has run a shell before, so it
   attaches and reads the answer. A shell that is still there — a `hearthp`
   the client only attached to outlives the window — comes back live with its
   scrollback in the `snapshot` frame; one that is gone leaves the tab in its
   exited state. `subscribeTerminal` gains the callback that reports the
   `404`.

   _2026-09-07:_ A shell the platform no longer holds has **no exit code to
   name**, so that tab reads "This shell exited when Hearthscale last
   closed."; a shell that ended while the tab watched keeps "This shell
   exited (code N)." from its `exited` frame or its snapshot. Both are one
   `Notice` with a `GoldActionButton` over the foot of the grid rather than a
   sheet over it, so the scrollback a shell left behind stays readable while
   the sentence sits under it.

   _2026-09-07:_ **Restart drops the id before it opens one.** A shell that
   ended under this launch is still held with its scrollback, and
   `POST /terminal` would answer that same ended snapshot, so the control
   calls `DELETE /terminal/:id` first and then opens the same id in the same
   folder.

9. **`panel.place` minting.** [agent]
   *Goal:* one app's panel appears inside another's window.
   *Changes:* a **Panels** section on `settings/pages/App.tsx` beside Connectors,
   carrying the sentence about revoking the providing app's permissions; the
   switch calls `POST /grant` with the label the switch showed and
   `POST /grant/revoke` to drop it; the launcher lists placed panels;
   `GrantGroups.tsx` moves the capability out of Other.
   *Note:* the `POST /grant` and `createGrant` change belongs to slice 6, where
   `terminal` first needs it. If the ABI check blocked slice 6, it lands here
   instead — one new capability or two, it is the same route change.
   *Verify:* `hearthscale dev` the example coding app — which still declares a
   panel of its own until slice 10 — place its panel into Ash from Ash's settings
   page, open it from the launcher, then revoke it in Permissions and watch the
   row leave the launcher; then revoke the providing app's permissions and watch
   the same row leave. The app that uses this seam at launch is plan 04's
   artifacts plugin.

   _2026-09-07:_ Slice 6 landed the route, so this slice mints through
   `createGrant` unchanged and adds nothing to `POST /grant`.

   _2026-09-07:_ The launcher needed no new shape. `Shell.tsx` resolves each
   `panel.place` grant whose subject names the selected app to the providing
   app's manifest panel and hands it to `RightPanel` in the same list as the
   app's own, so the `app:<providing id>/<panel id>` tab id, the providing
   app's mark and the `RealmSlot` body are the ones that already existed. That
   list is also the window's authority to draw the panel: a tab whose panel the
   list no longer names reads "This panel is no longer placed here." rather than
   the app's realm, so a revoked placement stops drawing in a tab that was
   already open and in one a restart restores.

   _2026-09-07:_ The section sits on the page of the app a panel is placed
   **into**, while each grant's principal is the app that draws it, so the
   sentence under the switches is about the app the row names and not the app
   the page is about.

10. **The reference app follows the product.** [agent]
    *Goal:* no second diff implementation anywhere in the repository.
    *Changes:* `examples/coding-app/ui.js` deleted; its manifest declares
    `corePanels: ["files", "diff", "terminal"]` and contributes no panels.
    *Verify:* dev-link the example, confirm its launcher shows exactly Files, Diff
    and Terminal and nothing else — which now proves something, because slice 2
    made the manifest the switch — and confirm nothing in the repository still
    draws a patch by hand.

    _2026-09-08:_ `examples/coding-app/assets/diff.svg` goes with `ui.js`. Slice 1
    added it as the mark of the app's own `diff` panel, and with no contributed
    panel nothing names it; the `assets` folder is deleted with it. The manifest's
    `description` and `AGENTS.md`'s layout line both said "a diff panel", and both
    now say what the app is: its own tools, its own memory, and the core panels it
    places.

    _2026-09-08:_ `tools/create-hearthscale-app` needed no change. Its scaffolded
    panel is `hello`, which prints one sentence, so it is the smallest app that
    runs rather than a second diff. `.design-sync/previews/DiffView.tsx` feeds its
    sample patches to `packages/ui`'s own `DiffView`, so it renders the one
    implementation rather than repeating it.

    _2026-09-08:_ A `panel.place` grant whose panel the providing app no longer
    contributes draws nothing and revokes normally. `Shell.tsx`'s `appPanels`
    resolves each placement to the provider's manifest panel and contributes
    nothing when the lookup misses, so the launcher has no row for it and a tab
    restored over it reads "This panel is no longer placed here." The **Panels**
    section on the host app's settings page is built from what the other enabled
    apps offer, so a stale placement has no switch there and Permissions' Panels
    list is where it is dropped — which it does, by subject, leaving the app's
    other grants alone.

## Open questions for Simon

**None.** The one question this plan carried on 2026-09-06 — whether the
pull-request plugin published agent tools beside the seeded `github` connector —
is answered by the decision that removed the plugin: GitHub reaches both a user
and an agent through that one connector, enabled with everything it offers, and a
pull-request surface of our own is deferred with its trigger. No slice here waits
on anything outside the repository.

## What the older documents say that this plan supersedes

These statements in the older documents become false when this plan lands. They
are listed, not amended.

**`docs/archive/PLATFORM.md`**

- §7.2, the `contributes` table (`:929`): `contributes.corePanels` is
  `('browser' | 'files' | 'preview')[]`. This plan deletes `'preview'`, which no
  arm ever rendered, and adds `'diff'` and `'terminal'`. The same row reads as
  though the field decides which core panels an app places; it does not — the
  launcher hard-codes Browser and Files, and this plan makes the field the switch.
- §7 (`:882`) and the folder map (`:1854`): "The second consumer is
  `examples/coding-app`: a coding app with a diff panel, its own sandbox, its own
  memory and the shared mail connector." The diff panel is host-drawn; the
  example app places core panels and draws no patch of its own.
- §4.3, `GrantCapability` (`:336`): the list has eight capabilities, and
  `panel.place`'s comment reads "subject: the app whose window hosts the panel".
  This plan adds `terminal`, and makes `panel.place`'s subject
  `<host app id>/<panel id>`, because an app may offer more than one panel to one
  window. The same section's grant record describes a `POST /grant` that takes a
  path and writes its own label; the route takes
  `{ principal, capability, subject, label }` and stores the caller's label
  unchanged.
- §4.5, the ask kinds (`:429-432`): `tool`, `root`, `connector.bind`,
  `reader.promote`, `surface.pair`, `manifest.review` and app-defined kinds. A
  `terminal` ask is none of those, and a user's click raises it rather than a
  tool.
- §6.3, the route table (`:756`): it is the platform's whole route surface, and
  this plan adds two groups to it — the VCS reads and the terminal routes.
- §7.11, the plugin definition (`:1502`): a plugin "has no window of its own,
  never appears in the sidebar". A plugin may contribute a panel another app
  places, which is a body inside another app's window and not a window of its
  own.
- The slice 5 record (`:1953-1955`): "the sandbox, **Windows only** … the macOS
  and Linux providers report `none` and are unbuilt". Both providers ship at
  launch, so this plan's terminal sits outside a fence that exists, by decision,
  rather than outside one that is missing.

**`docs/archive/DESKTOP.md`**

- `:152`: "`localStorage` holds only one window's view state (collapsed sidebar,
  open projects, unread marks)". The right panel's tabs per session join that
  list.
- `:294`, the drop-in icon role list ending "tune, copy, close, globe": `branch`
  joins it, as one of the marks added beyond that list; plan 09 keeps the count.
- `:377`: "the three without a minting path (`connector`, `sessions.spawn`,
  `panel.place`) in an **Other** sub-list inside the app group — empty today".
  `panel.place` gets a minting path and leaves that list, and `terminal` grants
  render in a **Terminals** list of their own.

`:970`, the not-built row for app-declared settings fields
(`contributes.settings`), stays true: no app this plan builds declares them, so
the field union, its renderer and an app-secret route wait for the app that does.

**`docs/SOMEDAY.md`** — nothing in it becomes false. The shared secrets vault
stays deferred: no app this plan builds asks the user for a key.

## Deferred

| Left out | Trigger that brings it back |
| --- | --- |
| Syntax highlighting in the diff | the transcript's code fences get an engine; the two land together, with one engine |
| Split view, word wrap, ignore-whitespace, and word-level highlighting inside a changed pair | a review too long to read unified |
| A code editor in the panel | never by this plan: the agent edits, the panel reads; revisit only if a user must fix a line by hand mid-review |
| Diffing a session workspace that is not a git repository, and inline per-call diffs in the transcript | the core recording before-and-after for `edit` and `write`, which it does not do today |
| A pull-request surface of any kind: the panel, the plugin that would draw it, its agent tools, PR writes, and hosts other than GitHub | a user asks to review pull requests inside the product. GitHub is served meanwhile by plan 07's seeded `github` MCP connector, which a user enables with everything it offers |
| Terminal splits, several terminals in one tab, tab labels from the running subprocess | two or more terminals open at once as normal use |
| A terminal that survives a platform restart | the platform running as its own program rather than inside the Electron main process (§3.5's installed topology) |
| A workspace file index (`@file` completion candidates) | a directory walk makes the composer's completion menu lag a keystroke on a real repository |
| An app feeding the core diff panel: the third `open` form `{ patch: { title, call, args } }`, a second `DiffSource` member naming an app call, and the calling-app stamp | an app that holds a patch a user wants to read; one narrow verb beats a general one, so an app opening arbitrary panels stays out with it |
| `contributes.settings`: the typed field union, its renderer in the canon slot between About and Permissions, and a route that writes an app secret | the first app that declares the field; canon's own trigger, and no app this plan builds declares it |
| Sandboxing the terminal | a fence that can start the machine's own shell on **all three** platforms, so one card and one behaviour still describe the product; Windows cannot today |
| Two surfaces attached to one terminal | a second paired surface exists and a user asks to watch a build started on the other device |
| A surface that lists running terminals (and the `GET /terminal` route behind it) | a surface that draws the list; the route arrives with it, not before |
