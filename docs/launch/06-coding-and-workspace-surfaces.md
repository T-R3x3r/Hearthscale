# 06 — Coding and workspace surfaces

Plan owner: Simon. Written 2026-09-05 against `feat/greenfield` at `f7fbde2`,
revised the same day with Simon's answers, and revised again on 2026-09-06 with
the second round. This plan stands on its own: the statements in the older
documents that it makes false are listed at the end, and nothing here is decided
anywhere else.

## The ask

> default diff viewer and some coding support

> terminal in sidebar

> pull requests in sidebar

## Where we stand

### The panel is the only pane host, and it is one string switch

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

The **pull-request plugin arrives the same way** (decided 2026-09-06): published
by the account that publishes Ash, from its own repository, as its own registry
entry — the crawl reads one release per repository and writes one entry per id
(`_research/ext-marketplace-publishing.md` §7.2). What stays inside the client is
platform-level and nothing else: `bundled/browser` and the `schedules` plugin.
This plan therefore writes no folder under `bundled/`, and installs what it tests
with `hearthscale dev` (`apps/hearthp/src/cli.ts:493`).

### What the manifest declares and nothing reads

Four surfaces this plan leans on are declared and dead, and the plan has to build
each one before it can use it.

| Declared | Read by | Consequence for this plan |
| --- | --- | --- |
| `contributes.corePanels` (`contract/src/app.ts:63`, `app-sdk/app.schema.json:108`, `PLATFORM.md:929`, `bundled/chat/app.json:30`) | **nothing.** `grep -rn corePanels` finds only those four | the launcher hard-codes a Browser row and a Files row for every `core-session` app (`RightPanel.tsx:474-489`) and `Shell.tsx:1120` passes only `contributes.panels`. Declaring `diff` or `terminal` buys nothing until the launcher reads the field |
| `'preview'` in that union | **nothing.** the body dispatch has three arms — `browser`, `files`, `app:<id>/<panel>` (`RightPanel.tsx:515-541`) | a third value with no renderer; rule 2 forbids "stubs for capabilities nothing calls" and this plan rewrites that line |
| `contributes.settings: { title, fields?: unknown[] }` (`app.ts:65`) | **nothing.** `settings/pages/App.tsx` draws Information, Permissions, Connectors, Publishes, Tools, Schedules and Sessions; the realm slot union is `main \| panel` (`main/realms.ts:150`), so the boot script's `client.settings(c)` (`server.ts:1197`) is never dispatched | it is deferred on "the first app declares it", and its slot is between About and Permissions on the per-app page. This plan is that first app |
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

### Canon on these three surfaces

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
- **Pull requests.** Absent from all three canon documents: no git, no VCS type,
  no GitHub client in `apps/desktop` or `packages/*`.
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
`~/Hearthscale/<App name>/<Project name>/`, minted by the platform
(`apps.ts:187-191`). Asks with no `sessionId` render in the global card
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
| PR list/detail field sets, `--limit N+1` to detect truncation, the five error sentences ("GitHub CLI is not authenticated…") | `apps/server/src/pullRequest/GitHubPullRequestCli.ts` | MIT | **Adapted**: the same fields and the same honest sentences, over HTTPS instead of `gh`. |
| `gh` as the transport | same | MIT | **Rejected.** An app cannot spawn a process (`ctx.sandbox.exec` refuses without enforcement and cannot start a binary outside its tree on Windows), and a CLI on the user's PATH is a hard external dependency. |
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
Microsoft's `node-pty` and of `@xterm/xterm`, and Remix Icon's Apache-2.0 notice;
plan 10 ships that file with the packaged app. Its wording is the licence text
itself, so there is nothing in it for anyone to decide.

**The `node-pty` ABI check is a prerequisite of this plan, not of one slice.**
`packages/platform` runs under **two runtimes in one install**: inside the
Electron main process (`apps/desktop/src/main/index.ts:64-74`) and under plain
Node for `apps/hearthp` and `pnpm serve`. The inference to check first, before
slice 6 starts, is that `node-pty`'s published prebuilds are N-API and therefore
load under both without a rebuild. If they do, the terminal ships as planned and
plan 10 only unpacks the module from the asar. If they do not, we do **not** ship
two native builds picked at load — that is the fallback branch rule 3 forbids.
The terminal then ships only where the platform runs as its own program
(`hearthp`, §3.5's installed topology), the Electron-hosted platform has no
terminal launcher row, and slice 6 becomes `[blocked: the platform running as
`hearthp` on Simon's machine]`.

**The check covers three platforms and only one of them is under this machine's
hands** (2026-09-06). Windows is checked by loading the module in both runtimes;
Linux is checked the same way under WSL2, where `hearthp` runs as plain Node;
macOS is checked by reading the published prebuild list for an N-API build of
the pinned version, and is proved by running only when Simon runs it. That is the
shape every macOS and Linux statement in this plan takes: built now, checked as
far as this machine reaches, and confirmed on the real hardware afterwards.

## Design

### The three surfaces split two ways, and the split is by who owns the resource

**Decision.** The **diff viewer** and the **terminal** are host-drawn core
panels; the **pull-request pane** is an app's own panel, drawn in that app's
realm and placed into another app's window under `panel.place`.

The reason is not taste. A core panel is right when the panel renders something
the core already owns and every app needs the same view of it — that is why
`browser` and `files` are host-drawn today. A patch is a view over the file kit,
which the core owns and confines; a pty is a long-lived OS process, and §7.8
already forbids an app rigging a runtime capability out of its Node access. A
pull request is a third party's product with a third party's vocabulary; it
belongs behind a manifest with `disclosures.network`, in its own realm, which is
canon's rule for app UI.

Two facts settle the diff case beyond the principle. First, "default diff
viewer" means the shipped app shows diffs; an app's own panel cannot be drawn
inside another app's window without the placement grant, and even with it, the
panel would be a second diff implementation bundled into a realm that cannot load
the design system's JavaScript. Second, the diff view wants virtualised rows and
a lot of shared style, and a realm's CSP forbids the worker that would carry the
heavy part. One diff implementation, in `packages/ui`, drawn by the shell, fed by
whoever has the patch.

### "In the sidebar" is the right panel

**Decision (2026-09-05).** The terminal and the pull-request pane are
right-panel tabs. The left sidebar keeps its row model —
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
             term?: { cwd: string, shell: string } }   // kind === 'terminal'

DiffSource =
  | { kind: 'git'; root: string; scope: 'working' | 'staged' | 'branch';
      base?: string; paths?: string[] }
  | { kind: 'app'; app: string; call: string; args: JsonValue }
```

`term` carries no id: a terminal tab's pty id **is** `tab.id`, which is why attach
needs no correlation table. Slice 8 writes `id`, `kind`, `title`, `path`, `url`,
`source` and `term` durably; `icon`, `driven` and everything a live pty knows
(pid, status, scrollback) are recomputed on attach and never stored.

Core routes, guarded exactly like `GET /fs/read` — the root must be inside a
granted `fs.read`/`fs.write` subject, and a path outside raises the existing
`root` ask:

| Route | Answers |
| --- | --- |
| `GET /vcs/repo?path=` | `{ root, branch, upstream, dirty }` or `{ error: 'not-a-repo' }` |
| `GET /vcs/refs?root=` | `{ current, branches: string[], remotes: string[] }` |
| `GET /vcs/diff?root=&scope=&base=&paths=` | `{ patch: string, base: string\|null, head: string\|null, truncated: boolean }` |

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
(decided 2026-09-05). A session's workspace `~/Hearthscale/<App name>/<Project
name>/` is minted by the platform (`apps.ts:187-191`); nothing in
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

**The `app` source** is how a pull-request pane, or any future app, shows a patch
without owning a renderer: the shell calls `POST /app/:id/call` with
`{ name, body }` and expects a patch string back. The app is named by the tab,
and when the app opened the tab itself the main process stamps its own id, so an
app can only ever feed its own patches.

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
TerminalSnapshot = { id, app, cwd, shell, pid: number|null,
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

### Pull requests

**Decision (2026-09-06).** A **plugin published to the marketplace**, `github-pulls`,
released from its own repository by the account that publishes Ash. It is not
inside the client and there is no `bundled/github`. It publishes a connector of
read-only PR tools for any app's agent, and it contributes one panel, `pulls`,
offered to every app. It reaches `https://api.github.com` itself over HTTPS with a
**fine-grained token the user pastes** (decided 2026-09-05), held by `ctx.secrets`
in the OS keychain. It is installed by the user and **enabled by the user**, per
§15 rule 4 ("Nothing that discloses to a third party ships enabled").

**Ash offers it, and never installs it.** Ash's manifest recommends the
`github-pulls` connector id, which plan 07 makes the attachment: enabling Ash
attaches every recommended connector whose publisher is installed and enabled,
and a recommended id that is not installed is one line on Ash's settings page
naming the Marketplace row that installs it. A user who wants pull requests meets
them where Ash is, installs one entry and reads its disclosures on the enable
card; a user who does not never downloads a byte of it. The plugin is equally
installable on its own and attachable to any other app: it is an ordinary
registry entry with nothing about Ash in it.

**The id is `github-pulls` because `github` is taken.** Plan 07's launch registry
carries a hand-written **connector** entry with id `github`, the GitHub MCP
server, and registry ids are global and claimed once
(`_research/ext-marketplace-publishing.md` §7.2). A second `github` would be
refused inside the product too: `packages/platform/src/boot.ts:344-350` logs
`connector id "<id>" is already taken; the publication is refused` and the
plugin's tools would silently never appear. The manifest id, the published
connector id and `registry/<id>.json` are therefore all `github-pulls`, the shown
name is "GitHub pull requests", and the panel keeps the id `pulls`, so a
placement subject is still `ash/pulls`.

The token is the user's own credential, and the product treats it the way a
coding harness treats any credential a user holds: we register no OAuth
application for it, host no client document, run no loopback listener and poll
nothing. The user pastes a token they made; revoking it on GitHub is the
revocation that counts, and the panel says so when GitHub refuses it.

It is a plugin, not an app, because it has no agent and no main view, so
`isPlugin` (`contract/src/app.ts:213`) is true: it never appears in the sidebar
and it lives in the Plugins section of settings, where its token field and its
panel offer sit.

**A plugin may contribute a placed panel.** Canon's plugin sentence says a plugin
"only publishes a connector for other apps to bind; it has **no window of its
own**". A `pulls` panel with a list, filters, a detail view, checks and a timeline
is drawn in that plugin's realm, which that sentence forbids even though the
`isPlugin` predicate happily returns true. This plan decides the narrower rule: a
plugin may contribute panels other apps place, and a placed panel is not "a window
of its own" — it opens only where a user placed it, inside another app's window,
never as a sidebar row and never as a main view. The predicate keeps its shape.

**Manifest sketch.**

```
{ "id": "github-pulls", "name": "GitHub pull requests", "api": 1,
  "license": "MIT",
  "disclosures": { "network": ["https://api.github.com"], "pathsOutsideDataRoot": [] },
  "uses": ["secrets"],
  "publishes": { "connector": "github-pulls" },
  "tools": [ pr_list, pr_view, pr_diff, pr_comments, pr_checks ],   // all outbound, none mutating
  "contributes": { "panels": [{ "id": "pulls", "title": "Pull requests",
                                "icon": "pulls", "offersTo": "*" }] } }
```

**Where the token is typed.** `contributes.settings` is canon's answer
(§7.2: "One settings tab; declared typed fields the client renders without app
code") and it has no producer and no renderer; it is deferred on "the first app
declares it", in the slot between About and Permissions on the per-app page.
**This plan is that first app**, so the field shape and its renderer are a
prerequisite slice of their own (slice 10), not a line inside the plugin's.
That slice also adds the route that puts a value into an app's `ctx.secrets` —
none exists today; only the connector upsert writes secrets
(`server.ts:764,778`).

**The panel** lists pull requests with T3's filter set (state, author,
involvement) and its truncation trick — ask for `limit + 1` and let the extra row
say "there are more" — then a detail view with the summary, the checks and the
timeline. **No remote images**: the realm's CSP is `img-src 'self' data:`, so an
author is a login name, not an avatar. "View changes" calls
`open({ patch: { title, call: 'pr.patch', args: { number } } })` and the shell
opens a core `diff` tab whose source is this app's call — one diff surface,
fed by the app that has the patch.

**Reads only, at launch** (decided 2026-09-05). Approve, comment and create are
not built; the panel offers "Open on GitHub" through the existing `open`
capability, and the setup copy asks for a token with read access and nothing
more. Writes are in Deferred with their trigger.

**What the realm hand-writes, and why that is allowed here when a second diff
was not.** `/ui/*` serves only `.css` and `.woff2` (`server.ts:1161-1163`), so
the realm gets the design vocabulary's tokens and classes and **none of its
JavaScript**; every control in `ui.js` is written in the app. The list is:
a row, three select controls, a search field, a segmented state filter, a
loading state, an empty state, an error state, a "there are more" row, a tabbed
detail header, a checks list and a timeline list. Each is markup over
`packages/ui`'s existing classes — no new visual vocabulary, nothing another
surface would ever reuse, no behaviour beyond fetch, filter and select.

The diff was different in kind, and the difference is the test we apply: a diff
view is a virtualised renderer with a parser, row windowing, collapse runs and
line selection, wanted by the shell itself and by every app that shows a patch;
building a second one inside a realm would be a second implementation of the same
component. `AGENTS.md:189-191` ("Every UI element starts from that package. Add
reusable product UI there, never as a one-off in an app") is about **reusable**
product UI, and a pull-request row is GitHub's vocabulary, not the product's — it
is exactly the app-shaped UI §7 says belongs in a realm. If any part of the pulls
panel turns out to be reusable, it goes to `packages/ui` and the realm loses it.

T3's equivalent is 45 files, so the work is sized as **two slices, not one**:
list and filters first (slice 11), detail with checks and timeline second
(slice 12).

**What the panel says when it cannot show a list.** §15 rule 17 wants "Offline",
"preparing" and "empty" to be three states a user can tell apart, so the panel
has four states and one row, each with its sentence:

| State | Sentence |
| --- | --- |
| Loading | "Reading your pull requests…" |
| Empty | "No open pull requests match these filters." |
| Offline | "No connection. Pull requests will load when this computer is back online." |
| Error | one of the five below |
| Truncated (a list that loaded) | "There are more than N. Narrow the filters to see the rest." — a row under the list, never the empty state |

**The five error sentences**, written for this transport. T3's five name `gh`
("GitHub CLI is not authenticated. Run `gh auth login` and retry.") and cannot be
shown by an HTTPS client with a pasted token, so only the *shape* is copied — one
named cause, one plain sentence, one action:

1. No token — "Add a GitHub token in Settings → Plugins → GitHub pull requests to
   read pull requests."
2. Rejected token (401) — "GitHub refused this token. It may have been revoked or
   it may have expired. Add a new one in Settings."
3. Missing scope (403 without a rate-limit header) — "This token cannot read pull
   requests in `<owner>/<repo>`. It needs read access to that repository's pull
   requests."
4. Rate limited (403 or 429 with `x-ratelimit-reset`) — "GitHub's hourly limit for
   this token is used up. It resets at `<local time>`."
5. Not found (404) — "`<owner>/<repo>` is not visible to this token. Check the
   repository name, or that the token covers private repositories."

**Why not `gh`.** An app cannot spawn a process; the core could, but then the PR
pane would be a core surface reading a third party's API, which is what
`disclosures.network` exists to prevent. HTTPS from the app host also removes a
hard dependency on a CLI that many Windows machines do not have.

### Placing a panel: `panel.place` gets its minting path

**Decision.** Build what §7.3 already decided. An app's settings page gains a
**Panels** section listing every panel other enabled apps offer to it
(`offersTo === '*'` or the list names it). A switch records the grant:

```
Grant { principal: { kind: 'app', id: 'github-pulls' }, capability: 'panel.place',
        subject: 'ash/pulls', label: 'Pull requests shows inside Ash' }
```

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
group.

**The route has to change to mint it.** `POST /grant` today requires a `path`,
resolves it, refuses any capability that is not `fs.read` or `fs.write`, and
builds the label itself. `panel.place`'s subject is `ash/pulls` and `terminal`'s
is a folder whose card wording is not "read <path>", while canon defines
`Grant.label` as "what the user was shown, verbatim". So the body becomes
`{ principal, capability, subject, label }`; the route validates that the subject
resolves to a real path **only** for `fs.read` and `fs.write`, and takes the
caller's label for every capability. `addGrant(path, capability, app)` in
`apps/desktop/src/renderer/src/api.ts:184` is replaced by
`createGrant(grant: Omit<Grant, 'createdAt'>)`; the two existing call sites move
to it in the same change, because rule 3 leaves no old signature behind.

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
| `github-pulls` read tools called by the agent | plan 05's connector row: one `connector.use` ask per app and connector, which mints the `connector` grant | the same ask, the same grant | silent, mints nothing |

The rule behind the table: **a card a user's own click raised is never
auto-answered**, at any level, and **the command reviewer governs the agent's
`bash` tool, never the user's terminal**. Plan 05 states the same for rows that
are user clicks; this plan depends on that line surviving review.

The `github-pulls` row is plan 05's, verbatim, not this plan's: plan 05 makes a
connector tool outbound under canon §8 and raises one `connector.use` ask per app
and connector that mints a `connector` grant. Two launch plans cannot answer the
same call differently, so this one follows 05. Slice 13's verification therefore
shows one card on the first `github-pulls` tool call in Ash and none afterwards.

### What is deleted and replaced

- `examples/coding-app/ui.js` and the app's own `diff` panel declaration are
  **deleted**. The manifest declares `contributes.corePanels: ["files", "diff",
  "terminal"]` instead, so the reference app demonstrates placing core panels and
  no longer ships a fake patch in a `<pre>`.
- `panel.place`'s row in `GrantGroups`' **Other** list is deleted; it renders in
  the app group.
- The `DocGlyph` stand-in for every app panel in the launcher
  (`RightPanel.tsx:489`) is deleted; the launcher reads
  `contributes.panels[].icon` and falls to the panel's kind mark only when the
  manifest names none.
- The **hard-coded Browser and Files launcher rows** (`RightPanel.tsx:474-486`)
  are deleted. The launcher and the tab strip draw one row per
  `contributes.corePanels` entry instead, so the manifest is the switch it was
  always declared to be.
- **`'preview'` is deleted** from the `corePanels` union in
  `packages/contract/src/app.ts:63` and from
  `packages/app-sdk/app.schema.json:108`, in the same change that adds `'diff'`
  and `'terminal'`. No arm has ever rendered it and this plan is the moment that
  line is touched.
- `addGrant(path, capability, app)` in `api.ts:184` is deleted and replaced by
  `createGrant(grant)`; its two call sites move in the same change.
- `shell.ts`'s comment "`executeShell` is the one spawn path" (`shell.ts:6`) is
  corrected to name what it is: the spawn path for the bash tool and the
  platform's sandboxed bash.

### What this plan needs from other plans

| From | What |
| --- | --- |
| 04 Ash harness | the composer's chip row (attachments today) taking a second chip kind; the turn-summary row being clickable; Ash's manifest, wherever its repository puts it, declaring `corePanels: ["browser", "files", "diff", "terminal"]` and `recommends: ["github-pulls"]`; **`@file` completion, which this plan does not build** — if it ships at launch it is 04's, and the parts to copy are T3's `composerTrigger.ts` and `composerInlineTokens.ts` (MIT, dependency-free, with the 512-character bound and the scoped-package guard already solved) |
| 05 permissions | the level picker, and the rule that a user-click card is never auto-answered; the `terminal` capability appearing in the level surface; **`terminal` in 05's §4.5 rewrite** — 05 replaces the ask-kind list with a closed shipped set, which excludes it; **05's connector row governs the `github-pulls` tools**, and this plan follows it; the macOS and Linux sandbox providers, which this plan deliberately does not use for the terminal |
| 07 plugins and connectors | the registry seeding Ash **and Ash's own plugins**, this one among them, and keeping the id `github` for its GitHub MCP connector row; `recommends` as the attachment, which is how Ash offers this plugin without installing it; the decision that a plugin disclosing to a third party is enabled by the user; the connector attach flow (already built); `hearthscale dev`, which is how every verification below installs what it tests |
| 09 design system | the `packages/ui` build ritual for two new icon roles, one new component pair, and the diff colour tokens. Both roles are **interface** icons; the transcript's tool marks are a separate, separately authorable vocabulary that plan 09 owns |
| 10 distribution | packaging a native module: `node-pty` unpacked from the asar, per-platform prebuilds, the `spawn-helper` executable bit on macOS and Linux, and that helper and the `.node` signed with the same Developer ID before notarisation (`_research/ext-sandbox-mac-linux.md` §7.4) — the signing half is the one piece of this plan's macOS work that waits on the Apple Developer ID, and it waits inside plan 10; **shipping `THIRD-PARTY-NOTICES.md` with the app** |

### What this plan gives other plans

- A **core diff panel any app can feed** through `open({ patch })` — the shape an
  artifacts or review plan would otherwise invent.
- A **manifest-driven launcher**: `contributes.corePanels` finally decides which
  core panels an app's window offers, Browser and Files included, so any plan
  that adds a core panel adds one union member and one arm.
- A **core terminal** any app can place by declaring `corePanels: ["terminal"]`.
- **`contributes.settings` built**: declared typed fields, including a masked
  secret field, rendered by the client between About and Permissions, and a route
  that writes an app secret. Every later app that needs a key uses it.
- **`panel.place` minted**, so any app may offer a panel to another app; this is
  the seam a marketplace app needs.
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
   `remix('branch', 'git-branch-line')` and `remix('pulls', 'git-pull-request-line')`
   — the names are the `remixicon` package's SVG file names with **no `ri-`
   prefix**, which is what `scripts/remix-icons.mjs` looks up and what every
   existing glyph uses (`remix('terminal', 'terminal-box-fill')`); that script is
   run; `.design-sync/config.json` and `packages/ui/CLASSES.md` gain their rows;
   `RightPanel.tsx` reads `contributes.panels[].icon`; `packages/ui` rebuilt.
   *Verify:* open the right panel in Ash; the launcher shows the correct mark
   per row and the example app's panel no longer shows a document glyph.

2. **The launcher reads the manifest.** [agent]
   *Goal:* `contributes.corePanels` is the switch it was always declared to be,
   so every later slice's manifest edit means something.
   *Changes:* the hard-coded Browser and Files `LauncherRow`s
   (`RightPanel.tsx:474-486`) are deleted; `Shell.tsx:1120` passes
   `contributes.corePanels` beside `contributes.panels`; the launcher draws one
   row per `corePanels` entry in manifest order, then one per contributed panel,
   and the tab strip opens only kinds the selected app declares. An app that
   declares no `corePanels` gets no core rows — with no contributed panels either,
   the empty state reads "This app offers no panels." `'preview'` is deleted from
   the union in `packages/contract/src/app.ts:63` and from
   `packages/app-sdk/app.schema.json:108`; Ash's manifest keeps
   `["browser", "files"]` until slices 3 and 6 add to it.
   *Verify:* remove `"browser"` from Ash's manifest, restart, and find the
   Browser row and `Ctrl+T` gone; put it back and find them return.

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
   built here — the only two sources are `git` (slice 4) and `app` (slice 12).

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

5. **The turn link and review comments.** [agent]
   *Goal:* "Changed 3 files" opens those three files, and a line comment reaches
   the model.
   *Changes:* the turn summary computes one list of absolute paths from each
   `write`/`edit` `ToolItem.arguments`, uses it for both the count and the diff
   filter, and becomes a button only when a path sits inside a repository the
   picker offers; line selection in `Diff.tsx`; a review-comment chip in the
   composer row; the `<review_comment>` block appended on send; `SessionMemory`
   gains `comments`.
   *Verify:* ask Ash to change two files in an attached repository, confirm the
   summary says two and the tab shows exactly those two, select lines, comment,
   send, and read a reply that quotes those lines. Then ask for a change through
   `bash` and confirm the summary stays a plain sentence with no link.

6. **The pty and the terminal routes.** [agent]
   *Goal:* a working shell in the panel.
   *Changes:* `node-pty` added to `packages/platform`; a `terminal.ts` module
   holding the sessions, the surface binding, the 5 000-line ring and the 16 ms
   coalescer; the five routes; `GrantCapability` gains `terminal`;
   `POST /grant` takes `{ principal, capability, subject, label }` and validates a
   path only for the fs capabilities, and `api.ts` gains `createGrant`; the global
   ask card gains the `terminal` kind and its sentences; `GrantGroups.tsx` gains
   the **Terminals** list inside the app group; `packages/ui/src/Terminal.tsx`
   wraps xterm with the fit addon and the token-derived theme; `RightPanel` gains
   the `terminal` arm; `PanelTab` gains `term`; `corePanels` gains `'terminal'`;
   Ash's manifest declares it.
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

7. **Terminal manners.** [agent]
   *Goal:* it behaves like a terminal.
   *Changes:* `Control+Backquote` as `terminal.open` in `COMMANDS`; copy and
   paste; click-to-open for URLs through the existing `openExternal`; "Send
   selection to the composer" as a chip.
   *Verify:* by hand, including a `Ctrl+C` into a running command and a paste of
   a multi-line block.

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
   *Note:* if plan 04 or plan 08 lands this first, this slice is dropped rather
   than duplicated.
   *Verify:* open a browser tab, a diff tab and a terminal, quit, relaunch, find
   the same three tabs, and find the terminal showing its exit code with a
   Restart control rather than a fresh prompt.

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
   *Verify:* `hearthscale dev` the example coding app, place its panel into Ash
   from Ash's settings page, open it from the launcher, then revoke it in
   Permissions and watch the row leave the launcher; then revoke the providing
   app's permissions and watch the same row leave.

10. **`contributes.settings`: declared fields and an app secret.** [agent]
    *Goal:* an app can ask the user for a value, and for a key, without a
    hand-written page.
    *Changes:* `contributes.settings.fields` becomes a typed union in
    `packages/contract/src/app.ts` and `app.schema.json` —
    `{ id, kind: 'text' | 'secret' | 'select' | 'switch', title, hint?, options? }`
    is the whole of it, and nothing more is added until an app needs it;
    `settings/pages/App.tsx` renders the declared section in its canon slot
    between About and Permissions; a `text`, `select` or `switch` value writes
    through the app's existing `ctx.store`, and a `secret` field writes through a
    new `POST /app/:id/secret` `{ name, value }` — write-only, never read back,
    landing in the keychain at `app:<id>/<name>` (`secrets.ts:16-42`) — with a
    **Clear** control that calls `DELETE /app/:id/secret/:name`.
    *Verify:* declare one field of each kind on the example app, set each, restart
    the platform, confirm the values survive, confirm the secret's field shows
    dots and never its value, and confirm Clear empties it.

11. **The `github-pulls` plugin: the list.** [agent]
    *Goal:* pull requests in the panel.
    *Changes:* the plugin's own repository — `app.json`, `backend.js`, `ui.js`,
    a `LICENSE` and the `license` field the registry requires — dev-linked with
    `hearthscale dev` (`apps/hearthp/src/cli.ts:493`) for the whole of this plan's
    verification, and released for the registry by plan 07's publishing path; its
    declared `settings.fields` carry the masked token field from slice 10; the
    `pulls` panel with rows, the three filters, the four states and the "there are
    more" row; the five error sentences.
    *Verify:* dev-link the plugin, paste a fine-grained token, place the panel
    into Ash, list your own open pull requests, then read each failure by causing
    it: clear the token, paste a revoked one, paste one without the repository,
    and pull the network cable for the offline state. A dev link enables the app
    itself and mints its disclosure grants (`apps.ts:544-563`), so the install and
    the enable card are the marketplace path's and plan 07 verifies them; nothing
    in this slice waits for the registry.

12. **The `github-pulls` plugin: the detail.** [agent]
    *Goal:* one pull request reads in full, and its patch opens in the diff panel.
    *Changes:* the detail view with the summary, the checks and the timeline;
    `pr.patch` feeding the core diff through `open({ patch })`; the `app` arm of
    `DiffSource` and the calling-app stamp.
    *Verify:* open a pull request with a failing check, read the check and the
    timeline, click "View changes" and read the patch in the core diff panel;
    confirm a second app cannot open a diff tab naming `github-pulls`'s call.

13. **The `github-pulls` connector for agents.** [agent]
    *Goal:* the model can read a pull request.
    *Changes:* the plugin's declared tools reach any app that attaches the
    connector; Ash recommends `github-pulls`, so enabling Ash with the plugin
    already enabled attaches it, and Ash's settings page attaches it by hand in
    the other order.
    *Verify:* enable Ash with the plugin already enabled and find the connector
    attached on Ash's page with no click; detach it, attach it again from that
    page, ask "what is failing on PR 12", read the one `connector.use` card plan
    05 raises, approve it, read the answer with the tool chips, and confirm the
    second question raises no card.

14. **The reference app follows the product.** [agent]
    *Goal:* no second diff implementation anywhere in the repository.
    *Changes:* `examples/coding-app/ui.js` deleted; its manifest declares
    `corePanels: ["files", "diff", "terminal"]` and contributes no panels.
    *Verify:* dev-link the example, confirm its launcher shows exactly Files, Diff
    and Terminal and nothing else — which now proves something, because slice 2
    made the manifest the switch — and confirm nothing in the repository still
    draws a patch by hand.

## Open questions for Simon

1. **Does `github-pulls` publish agent tools at all, when the catalogue's other
   GitHub row already gives an agent read-only pull requests?** Moving this
   plugin into the marketplace puts it beside plan 07's `github` connector — the
   GitHub MCP server with `X-MCP-Toolsets: repos,issues,pull_requests` and
   `X-MCP-Readonly: true` — so a user browsing sees two GitHub rows, and an agent
   can read a pull request through either, behind two credentials and two consent
   cards. *Recommended:* keep slice 13. The plugin holds a working token for its
   panel either way, so publishing its five read tools costs one manifest field
   and no second credential, and it is the path that works before the Hearthscale
   GitHub App is registered — an identity plan 07 still needs. The catalogue then
   carries one connector row for repositories and issues and one plugin row for
   the pull-request panel, and each browse description says so. *If otherwise:* the plugin's `publishes` block and slice 13 are
   deleted, the panel keeps its token, and an agent reads pull requests only
   through plan 07's connector.
   **Blocks:** nothing; it deletes one manifest field and one slice, or keeps
   both.

## What the older documents say that this plan supersedes

These statements in the older documents become false when this plan lands. They
are listed, not amended.

**`docs/PLATFORM.md`**

- §7.2, the `contributes` table (`:929`): `contributes.corePanels` is
  `('browser' | 'files' | 'preview')[]`. This plan deletes `'preview'`, which no
  arm ever rendered, and adds `'diff'` and `'terminal'`. The same row reads as
  though the field decides which core panels an app places; it does not — the
  launcher hard-codes Browser and Files, and this plan makes the field the switch.
- §7.2, the same table (`:931`): `contributes.settings: { title, fields?: … }`,
  "One settings tab; declared typed fields the client renders without app code".
  The fields are untyped and nothing renders them; this plan types them and
  builds the renderer.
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
  this plan adds three groups to it — the VCS reads, the terminal routes and the
  app secret routes.
- §7.4, the client bridge (`:1201`):
  `open(target: { url } | { file: FileHandleRef })`. A third form,
  `{ patch: { title, call, args } }`, opens the host's diff panel over a patch the
  calling app returns.
- §7.11, the plugin definition (`:1502`): a plugin "has no window of its own,
  never appears in the sidebar". A plugin may contribute a panel another app
  places, which is a body inside another app's window and not a window of its
  own.
- The slice 5 record (`:1953-1955`): "the sandbox, **Windows only** … the macOS
  and Linux providers report `none` and are unbuilt". Both providers ship at
  launch, so this plan's terminal sits outside a fence that exists, by decision,
  rather than outside one that is missing.

**`docs/DESKTOP.md`**

- `:152`: "`localStorage` holds only one window's view state (collapsed sidebar,
  open projects, unread marks)". The right panel's tabs per session join that
  list.
- `:294`, the drop-in icon role list ending "tune, copy, close, globe": `branch`
  and `pulls` join it.
- `:377`: "the three without a minting path (`connector`, `sessions.spawn`,
  `panel.place`) in an **Other** sub-list inside the app group — empty today".
  `panel.place` gets a minting path and leaves that list, and `terminal` grants
  render in a **Terminals** list of their own.
- `:970`, the not-built table: "App-declared settings fields
  (`contributes.settings`) — The first app declares it." This plan is that app,
  and builds the field union, the renderer and the secret route.

**`docs/SOMEDAY.md`** — nothing in it becomes false. The shared secrets vault
stays deferred: `github-pulls` is the first app to ask the user for a key, not
the second.

## Deferred

| Left out | Trigger that brings it back |
| --- | --- |
| Syntax highlighting in the diff | the transcript's code fences get an engine; the two land together, with one engine |
| Split view, word wrap, ignore-whitespace, and word-level highlighting inside a changed pair | a review too long to read unified |
| A code editor in the panel | never by this plan: the agent edits, the panel reads; revisit only if a user must fix a line by hand mid-review |
| Diffing a session workspace that is not a git repository, and inline per-call diffs in the transcript | the core recording before-and-after for `edit` and `write`, which it does not do today |
| PR writes: approve, comment, create, request changes | a user asks to answer a review inside the product; the setup copy then asks for a token with the scopes they need |
| GitLab, Azure DevOps, Bitbucket | a user whose work is not on GitHub |
| Avatars and other remote images in the PR panel | the realm CSP gaining an image disclosure, which is a §7.2 change with its own reason |
| Terminal splits, several terminals in one tab, tab labels from the running subprocess | two or more terminals open at once as normal use |
| A terminal that survives a platform restart | the platform running as its own program rather than inside the Electron main process (§3.5's installed topology) |
| A workspace file index (`@file` completion candidates) | a directory walk makes the composer's completion menu lag a keystroke on a real repository |
| Cross-app diff sources beyond `open({ patch })` — an app opening arbitrary panels | a second app that needs it; one narrow verb beats a general one |
| Sandboxing the terminal | a fence that can start the machine's own shell on **all three** platforms, so one card and one behaviour still describe the product; Windows cannot today |
| Two surfaces attached to one terminal | a second paired surface exists and a user asks to watch a build started on the other device |
| A surface that lists running terminals (and the `GET /terminal` route behind it) | a surface that draws the list; the route arrives with it, not before |
