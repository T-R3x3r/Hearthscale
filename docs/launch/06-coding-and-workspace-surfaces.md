# 06 — Coding and workspace surfaces

Plan owner: Simon. Written 2026-09-05 against `feat/greenfield` at `f7fbde2`.
Nothing here is canon until it is written back into `docs/PLATFORM.md` or
`docs/DESKTOP.md` with a date (`AGENTS.md:210-215`).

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

§7.3's sentence "**Panel state in a session is a durable `app` entry**, so a
second surface renders the same panel with no extra call; outside a session it
lives in `ctx.store`" is **not** about this. It sits in the app-UI bridge
section, its companion clause is `ctx.store`, and it governs the body state of an
app's own panel. The shell's tab strip is one window's view state, which D15
already pins: "`localStorage` holds only one window's view state (collapsed
sidebar, open projects, unread marks)". D15 does not name panel tabs, so adding
them is an amendment, listed under Canon changes.

### What the manifest declares and nothing reads

Four surfaces this plan leans on are declared and dead, and the plan has to build
each one before it can use it.

| Declared | Read by | Consequence for this plan |
| --- | --- | --- |
| `contributes.corePanels` (`contract/src/app.ts:63`, `app-sdk/app.schema.json:108`, `PLATFORM.md:929`, `bundled/chat/app.json:30`) | **nothing.** `grep -rn corePanels` finds only those four | the launcher hard-codes a Browser row and a Files row for every `core-session` app (`RightPanel.tsx:474-489`) and `Shell.tsx:1120` passes only `contributes.panels`. Declaring `diff` or `terminal` buys nothing until the launcher reads the field |
| `'preview'` in that union | **nothing.** the body dispatch has three arms — `browser`, `files`, `app:<id>/<panel>` (`RightPanel.tsx:515-541`) | a third value with no renderer; rule 2 forbids "stubs for capabilities nothing calls" and this plan rewrites that line |
| `contributes.settings: { title, fields?: unknown[] }` (`app.ts:65`) | **nothing.** `settings/pages/App.tsx` draws Information, Permissions, Connectors, Publishes, Tools, Schedules and Sessions; the realm slot union is `main \| panel` (`main/realms.ts:150`), so the boot script's `client.settings(c)` (`server.ts:1197`) is never dispatched | `DESKTOP.md` §4 defers it with the trigger "The first app declares it… Its slot is between About and Permissions on the per-app page". This plan is that first app |
| `panel.place` in `GrantCapability` | **nothing mints it.** `POST /grant` refuses every capability that is not `fs.read` or `fs.write` (`server.ts:648-654`), requires a `path`, and writes the label itself (line 657) | the routes are `GET /grant`, `POST /grant`, `POST /grant/revoke` (`server.ts:639,641,674`), mirrored by `api.ts:182-193`. Minting `panel.place` or `terminal` means changing that route |

Two more shapes are not what a first reading suggests.

- **`executeShell` cannot carry a patch.** `packages/agent/src/tools/shell.ts`
  holds `MAX_LINES = 2000`, `MAX_BYTES = 50_000` and `CAPTURE_BYTES = 400_000` as
  module constants with no options. It folds stderr into the same buffer
  (`child.stderr.on('data', …); collect(chunk)`), trims the raw ring **from the
  front** while running, returns the **tail**, appends English prose
  (`[Showing last N of M output lines.]`), and on clipping calls a mandatory
  `file()` spill — which a caller outside a turn has to pass as a thrower, the
  way `apps.ts:866-868` does, so a large diff would reject rather than truncate.
  A tail-clipped, stderr-mixed, prose-appended patch does not parse.
- **The root set is install-wide.** `readInRootSet` (`server.ts:1344-1350`)
  matches an `fs.read`/`fs.write` grant of **any** principal. It is not per-app
  confinement. Chat discloses `["~", "~/Hearthscale/Chat"]`, and `enable()` mints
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
- **Terminal.** Nothing decides one. `terminal` is an icon role in `DESKTOP.md`
  slice 2's 55-role list, and §7.6 uses the word for the developer's own console.
  `run/output` (`packages/contract/src/platform.ts:408`) is per tool call, not a
  process. There is no pty dependency anywhere.
- **Pull requests.** Absent from all three canon documents: no git, no VCS type,
  no GitHub client in `apps/desktop` or `packages/*`.
- **Placing a panel elsewhere is already decided.** §7.3: "**Placing a panel into
  another app's window is a user act.** An app declares `offersTo`; the settings
  action records a `panel.place` grant; the client draws the tab and the app
  draws the body." `panel.place` is in `GrantCapability`
  (`packages/contract/src/platform.ts:32`) with **no minting path**, which
  `DESKTOP.md` slice 3 calls "a bug signal, not a fallback"; `GrantGroups.tsx:173`
  parks it in the **Other** list.
- **The sandbox cannot host an interactive shell.** §9: "srt-win grants ancestor
  traverse only for the working tree, not for arbitrary `allowRead` paths, so a
  spawned `node`/`npx` server never starts under it, even from `Program Files`."
  That is the same limit that took connectors out of the fence on Windows
  (§8, decided 2026-09-02). macOS and Linux providers "report `none` and are
  unbuilt" (§13). (Source: `codebase-canon-digest.md` §6, findings 8-10;
  `codebase-apps-connectors-scheduler.md` §3.6.)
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
its file comment calls it "the one spawn path", which this plan makes untrue and
corrects in the same change (slice 4). The bash tool resolves **Git Bash** on
Windows (`findBash`), which is not the shell a terminal panel opens — see D-d.
`COMMANDS` (`shell/keybindings.ts:18-24`) holds five ids; D13 binds the format.
Asks with no `sessionId` render in the global card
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
| Unified-patch data model, hunk collapse, "N unmodified lines" separators | `@pierre/diffs` behaviour described in `lib/diffRendering.ts` | Apache-2.0 (library) | **Open question 7.** *Recommended:* adapted — we write the parser and the view in `packages/ui`. The argument: the pin is `1.3.0-beta.10` and T3 already carries a local patch against it; its off-main-thread path is `WorkerPoolContextProvider` plus `worker.js?worker`, and the shell renderer is where the panel draws, so the worker only pays off in a realm, where the CSP forbids it outright; and it carries Shiki, which decides open question 4 by arriving. Against: the digest calls adopting it "the largest single win here", and `AGENTS.md:75-90` prefers an established library that reduces complexity. Simon decides. |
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

**Where the notices go.** The repository has no `LICENSE`, no `NOTICE` and no
third-party notices file anywhere outside `node_modules`. MIT requires the
copyright notice and the permission notice to travel with copied material, and
code principle 1 forbids a comment that explains where an idea came from, so the
notice cannot live as a comment. This plan creates
`THIRD-PARTY-NOTICES.md` at the repository root in slice 1 and adds the T3 Tools
MIT notice, the Microsoft `node-pty` MIT notice, the `@xterm/xterm` MIT notice
and the Remix Icon Apache-2.0 notice; plan 10 ships that file with the packaged
app. Legal is an open area, so the file's wording is **`[needs Simon]`**.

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

## Design

### D-a. The three surfaces split two ways, and the split is by who owns the resource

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
viewer" means the shipped chat app shows diffs; an app's own panel cannot be
drawn inside another app's window without the placement grant, and even with it,
the panel would be a second diff implementation bundled into a realm that cannot
load the design system's JavaScript. Second, the diff view wants a worker or at
least virtualised rows and a lot of shared style; a realm's CSP forbids workers
outright. One diff implementation, in `packages/ui`, drawn by the shell, fed by
whoever has the patch.

### D-b. "In the sidebar" means the right panel

**Decision.** The terminal and the pull-request pane are right-panel tabs. The
left sidebar keeps its row model — `new-project | project | session`
(`Sidebar.tsx:106-109`), ranked by D3, dragged by D16 — and gains nothing.

Reason: the left column is the session list and its windowing arithmetic
(`windowOf`, prefix sums over three row heights) assumes rows that are sessions.
A terminal is a body, not a row. Every body in this product lives in the inner
window or the right panel. If Simon means the left column literally, this is open
question 1 and the design changes shape, not scope.

### D-c. The diff viewer

**Decision.** `packages/ui` gains a patch parser and a diff view; the shell gains
a `diff` panel kind; the core gains a small VCS read surface; `chat` declares the
panel.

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
with a per-file header (path, `+N −M`, collapse chevron), collapsed context runs
shown as one "N unmodified lines" row that expands, and line selection for
comments. Split view, word wrap and ignore-whitespace are deferred.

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

**How the routes run `git`.** Not through `executeShell`. That function returns
the **tail** of a combined stdout-and-stderr buffer inside `MAX_LINES = 2000` and
`MAX_BYTES = 50_000`, appends `[Showing last N of M output lines.]` to the text,
trims its raw ring from the front, and on clipping calls a mandatory session
spill a route does not have. Every one of those makes a patch unparseable, and
the plan's numbers (4 MB, a `truncated` flag) exist nowhere in that code.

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
`git` missing from PATH is one named error sentence in the panel, not a fallback
to some other mechanism. A folder that is not a repository is an honest empty
state.

**The diff panel serves repositories the user attached, not every session.**
D5 gives a session the workspace `~/Hearthscale/<App name>/<Project name>/`,
which the platform mints; nothing in `packages/platform/src` runs `git`, so that
folder is not a repository and `GET /vcs/repo` answers `{ error: 'not-a-repo' }`
for it. The repo picker in the panel toolbar lists the granted roots that answer
`/vcs/repo` — no ambient scanning of the disk — and when none does, the panel's
empty state says so in those words: "No repository here yet. Attach a folder that
is a git repository to read its changes." This is what "default diff viewer"
means in this plan, and open question 6 puts the alternative to Simon.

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

```
<review_comment file="src/app.ts" range="L120-L124" section="Working tree">
```diff
@@ -118,6 +118,8 @@
-  old line
+  new line
```
Please explain this change.
</review_comment>
```

Nothing is persisted, nothing is sent on its own, and a comment whose lines moved
under it is dropped when the patch is re-read. This is the coding support that
makes a diff worth having next to an agent.

### D-d. The terminal

**Decision.** The pty is an ordinary child of the **platform process** — today
the Electron main process (`main/index.ts:64-74`), in §3.5's installed topology
`hearthp` — with the user's own account and permissions, **outside the sandbox on
every platform**. The panel is `@xterm/xterm` in the shell renderer. No tool can
write to a terminal: it is a user surface, not an agent capability.

**Why outside the sandbox.** §9's Windows provider cannot start a binary outside
the working tree, so `powershell.exe` in `System32` never launches under the
sandbox account — the same finding that removed connectors from the fence
(§8, 2026-09-02). macOS and Linux report `none`. There is no configuration in
which a fenced terminal exists today, so we say what is true on the card and in
the panel chrome rather than implying a fence.

**Why the model cannot type.** §4.4's ladder governs tool calls. Rather than
inventing a keystroke-shaped consent state, the terminal stays out of the tool
plane entirely: the agent's shell is the core `bash` tool under the existing
ladder, and the terminal is the user's own shell. The two never meet except in
one direction the user drives — a selection can be sent to the composer, exactly
like attaching a file (D17), and it rides the next prompt as quoted text.

**Consent.** One new grant capability, `terminal`, with the **starting folder**
as subject:

```
Grant { principal: { kind: 'app', id: 'chat' }, capability: 'terminal',
        subject: 'C:\\code\\myrepo',
        label: 'A terminal may start in C:\\code\\myrepo from the Chat window' }
```

Three things this grant is not, said plainly because §15 rule 22 is "a compromise
is never marketed as the design":

- **It is not confinement.** The subject is where the shell *starts*. `cd` leaves
  it on the first command, and nothing stops that. The card says so in those
  words: "A terminal here runs your own shell with your full permissions, outside
  any sandbox. It starts in this folder and can move anywhere on this computer."
- **The root-set precondition is install-wide.** `readInRootSet` matches a grant
  of any principal, and chat's disclosed `~` already puts the whole home folder
  in the set (`apps.ts:498-516`), so "the folder is in the root set" means "the
  user has already shown this install that folder", not "this app may reach it".
  It stays as the precondition because it keeps a terminal off paths no app has
  ever been shown, and for no stronger reason.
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
`terminal` grant into the catch-all **Other** list, which D12 reserves for
capabilities with no minting path. Slice 5 adds a fourth named list inside the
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
has a bounded send queue that answers overflow with `resync` (`server.ts` event
route); one `dir /s` would trip it for every surface. A byte stream and a
state-change bus are different things, and canon's stream is documented as the
latter.

History is capped at 5 000 lines, output is coalesced in the core at 16 ms and
flushed as one frame, and the shell writes it straight into xterm.

**Shell selection.** Windows: `powershell.exe` resolved from `SystemRoot`.
macOS and Linux: `$SHELL`; if it is unset the open fails with a named error
rather than an invented default. Environment is the platform's own, plus
`TERM=xterm-256color` and `COLORTERM=truecolor`.

**The two shells differ on Windows, and the panel says which one it runs.** The
agent's `bash` tool resolves **Git Bash** and never the WSL stub
(`findBash`, `shell.ts`), while a terminal panel opens **PowerShell**. So a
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

### D-e. Pull requests

**Decision.** A bundled first-party **plugin**, `bundled/github`. It publishes a
connector of read-only PR tools for any app's agent, and it contributes one panel,
`pulls`, offered to every app. It reaches `https://api.github.com` itself over
HTTPS with a token the user pastes, held by `ctx.secrets` in the OS keychain. It
ships **found, not enabled**, per §15 rule 4 ("Nothing that discloses to a third
party ships enabled").

It is a plugin, not an app, because it has no agent and no main view, so
`isPlugin` (`contract/src/app.ts:213`) is true: it never appears in the sidebar
and it lives in the Plugins section of settings, where its token field and its
panel offer sit.

**This needs a canon amendment, and here it is named.** §7.11 currently reads: a
plugin "only publishes a connector for other apps to bind; it has **no window of
its own**, never appears in the sidebar, and lives in a separate Plugins section
of settings". A `pulls` panel with a list, filters, a detail view, checks and a
timeline is drawn in that plugin's realm, which the sentence forbids even though
the `isPlugin` predicate happily returns true. §7.11 is amended (dated, under
Canon changes) to say that a plugin may also contribute panels other apps place,
that a placed panel is not "a window of its own" in the sense the rule forbids —
it opens only where a user placed it, inside another app's window, and never as
a sidebar row or a main view — and that the predicate keeps its shape.

**Manifest sketch.**

```
{ "id": "github", "name": "GitHub", "api": 1,
  "disclosures": { "network": ["https://api.github.com"], "pathsOutsideDataRoot": [] },
  "uses": ["secrets"],
  "publishes": { "connector": "github" },
  "tools": [ pr_list, pr_view, pr_diff, pr_comments, pr_checks ],   // all outbound, none mutating
  "contributes": { "panels": [{ "id": "pulls", "title": "Pull requests",
                                "icon": "pulls", "offersTo": "*" }] } }
```

**Where the token is typed.** `contributes.settings` is canon's answer
(§7.2: "One settings tab; declared typed fields the client renders without app
code") and it has no producer and no renderer; `DESKTOP.md` §4 defers it with the
trigger "The first app declares it… Its slot is between About and Permissions on
the per-app page." **This plan is that first app**, so the field shape and its
renderer are a prerequisite slice of their own (slice 10), not a line inside the
GitHub slice, and the contract change is listed under Canon changes. That slice
also adds the route that puts a value into an app's `ctx.secrets` — none exists
today; only the connector upsert writes secrets (`server.ts:764,778`).

**The panel** lists pull requests with T3's filter set (state, author,
involvement) and its truncation trick — ask for `limit + 1` and let the extra row
say "there are more" — then a detail view with the summary, the checks and the
timeline. **No remote images**: the realm's CSP is `img-src 'self' data:`, so an
author is a login name, not an avatar. "View changes" calls
`open({ patch: { title, call: 'pr.patch', args: { number } } })` and the shell
opens a core `diff` tab whose source is this app's call — one diff surface,
fed by the app that has the patch.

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

1. No token — "Add a GitHub token in Settings → Plugins → GitHub to read pull
   requests."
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

**Why a pasted token.** It is the user's own credential, our servers are not
involved, and it needs no registered OAuth application, no hosted client
document, no loopback listener and no polling. GitHub's device flow is nicer and
is open question 2; if Simon picks it, the paste field is deleted, not kept
beside it.

**Writes** — approve, comment, create — are not in this plan. The panel offers
"Open on GitHub" through the existing `open` capability. See Deferred.

### D-f. Placing a panel: `panel.place` gets its minting path

**Decision.** Build what §7.3 already decided. An app's settings page gains a
**Panels** section listing every panel other enabled apps offer to it
(`offersTo === '*'` or the list names it). A switch records the grant:

```
Grant { principal: { kind: 'app', id: 'github' }, capability: 'panel.place',
        subject: 'chat/pulls', label: 'Pull requests shows inside Chat' }
```

The section sits beside the Connectors section on the same page, and like it the
click is the consent, so there is no card (D11's reasoning). The launcher then
lists placed panels beside the app's own, and the tab body is the existing
`RealmSlot`, which already works end to end. A placed panel gains nothing from
its host: `hs:realm:session-entries` still refuses another app's session
(`capability.denied: not this app's session`).

**It does not behave the same way as an attached connector, and the page says
so.** D11 and D18 make an attachment a *setting*, which survives
`POST /app/:id/revoke` — "a connector the user chose is a setting, not a grant".
A placement is a *grant*, because §7.3 decided it is one, and
`POST /app/:id/revoke` drops every grant of that principal (`server.ts:1057`).
So revoking the **providing** app's permissions removes its placed panels from
every window that had them. The Panels section carries that sentence under its
switches — "Revoking this app's permissions also removes the panels it shows
inside other apps" — and D21 records it.

This closes a capability that has sat in `GrantCapability` with no minting path
since slice 3, so it leaves D12's **Other** list and renders as one line in the
providing app's group.

**The route has to change to mint it.** `POST /grant` today requires a `path`,
resolves it, refuses any capability that is not `fs.read` or `fs.write`, and
builds the label itself. `panel.place`'s subject is `chat/pulls` and `terminal`'s
is a folder whose card wording is not "read <path>", while canon defines
`Grant.label` as "what the user was shown, verbatim". So the body becomes
`{ principal, capability, subject, label }`; the route validates that the subject
resolves to a real path **only** for `fs.read` and `fs.write`, and takes the
caller's label for every capability. `addGrant(path, capability, app)` in
`apps/desktop/src/renderer/src/api.ts:184` is replaced by
`createGrant(grant: Omit<Grant, 'createdAt'>)`; the two existing call sites move
to it in the same change, because rule 3 leaves no old signature behind.

### D-g. What the permission picker from plan 05 means here

Plan 05's picker (manual / auto approve / no checks, per app then global) answers
**asks that a tool call raised**. Every consent in this plan is either a user's
own click or an ordinary tool call, so the picker's effect is small and exact:

| Consent | Manual | Auto approve | No checks |
| --- | --- | --- | --- |
| Opening a terminal in a folder | one card, once per folder per app | **the same card** — it is a user click, not a tool gate | the same card |
| Typing into an open terminal | never asks | never asks | never asks |
| `GET /vcs/*` inside a granted root | never asks | never asks | never asks |
| `GET /vcs/*` outside every root | the existing `root` ask, raised by the user's click | the same ask | the same ask |
| Placing a panel | no card at any level (the switch is the consent) | same | same |
| `github` read tools called by the agent | plan 05's connector row: one `connector.use` ask per app and connector, which mints the `connector` grant | the same ask, the same grant | silent, mints nothing |
| A future `github` write tool | asks | silent, recorded | silent, recorded |

The rule behind the table: **a card a user's own click raised is never
auto-answered**, at any level. Plan 05 states the same for rows that are user
clicks; this plan depends on that line surviving review.

The `github` row is plan 05's, verbatim, not this plan's. An earlier reading had
it silent because attaching the connector was the consent; plan 05's D-5 deletes
`consent.ts:170`, makes a connector tool outbound under canon §8, and raises one
`connector.use` ask per app and connector that mints a `connector` grant. Two
launch plans cannot answer the same call differently, so this one follows 05.
Slice 13's verification therefore shows one card on the first github tool call in
chat and none afterwards.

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
  `packages/contract/src/app.ts:63`, from `packages/app-sdk/app.schema.json:108`
  and from the §7.2 table row, in the same change that adds `'diff'` and
  `'terminal'`. No arm has ever rendered it and this plan is the moment that line
  is touched.
- `addGrant(path, capability, app)` in `api.ts:184` is deleted and replaced by
  `createGrant(grant)`; its two call sites move in the same change.
- `shell.ts`'s comment "`executeShell` is the one spawn path" is corrected to
  name what it is: the spawn path for the bash tool and the platform's sandboxed
  bash.

### What this plan needs from other plans

| From | What |
| --- | --- |
| 05 permissions | the level picker, and the rule that a user-click card is never auto-answered; the `terminal` capability appearing in the level surface; **`terminal` in 05's §4.5 rewrite** — 05 replaces the ask-kind list with a closed shipped set (`tool`, `root`, `sandbox.violation`, `origin.read`, `connector.use`, `connector.tools`, `connector.login`, `schedule`, `app.dev`, plus app-defined kinds), which excludes it; **05's connector row governs the `github` tools**, and this plan follows it |
| 07 plugins and connectors | `installBundledApps` carrying a new `bundled/github` folder; the decision that a first-party plugin ships disabled; the connector attach flow (already built) |
| 04 chat harness | the composer's chip row (attachments today) taking a second chip kind; the turn-summary row being clickable; **`@file` completion, which this plan does not build** — if it ships at launch it is 04's, and the parts to copy are T3's `composerTrigger.ts` and `composerInlineTokens.ts` (MIT, dependency-free, with the 512-character bound and the scoped-package guard already solved) |
| 09 design system | the `packages/ui` build ritual for two new icon roles, one new component pair, and the diff colour tokens |
| 10 distribution | packaging a native module: `node-pty` unpacked from the asar, per-platform prebuilds, and the `spawn-helper` executable bit on macOS and Linux; **shipping `THIRD-PARTY-NOTICES.md` with the app** |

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

1. **Notices, icon roles and panel marks.** [needs Simon: the notice file's
   wording, because legal is an open area]
   *Goal:* copied work carries its licence, and the launcher and tab strip draw
   real marks for every panel kind.
   *Changes:* `THIRD-PARTY-NOTICES.md` at the repository root with the T3 Tools
   MIT notice, the Microsoft `node-pty` MIT notice, the `@xterm/xterm` MIT notice
   and the Remix Icon Apache-2.0 notice; `packages/ui/src/shell-icons.tsx` gains
   `remix('branch', 'git-branch-line')` and `remix('pulls', 'git-pull-request-line')`
   — the names are the `remixicon` package's SVG file names with **no `ri-`
   prefix**, which is what `scripts/remix-icons.mjs` looks up and what every
   existing glyph uses (`remix('terminal', 'terminal-box-fill')`); that script is
   run; `.design-sync/config.json` and `packages/ui/CLASSES.md` gain their rows;
   `RightPanel.tsx` reads `contributes.panels[].icon`; `packages/ui` rebuilt.
   *Verify:* open the right panel in chat; the launcher shows the correct mark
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
   `packages/app-sdk/app.schema.json:108`; `bundled/chat/app.json` keeps
   `["browser", "files"]` for now.
   *Verify:* remove `"browser"` from chat's manifest, restart, and find the
   Browser row and `Ctrl+T` gone; put it back and find them return.

3. **The patch parser and the diff view.** [agent]
   *Goal:* a unified patch renders in the panel.
   *Changes:* `packages/ui/src/Diff.tsx` (parser, view, row window, collapse,
   `+N −M` header), diff tokens in `theme.css` derived with `color-mix` so every
   colourway inherits them, `CLASSES.md` and `.design-sync` rows; `RightPanel`
   gains the `diff` arm; `PanelTab` gains `source`; `contributes.corePanels`
   gains `'diff'`; `bundled/chat/app.json` declares it.
   *Verify:* through the drive hook (`HEARTHSCALE_DRIVE`,
   `apps/desktop/src/main/index.ts:576-589`), which runs a script in the real
   renderer and ships nothing: the script opens a `diff` tab over a patch string
   pasted into it from `git diff`. Read the patch in both colourways and both
   schemes, collapse and expand a context run. No file-reading diff source is
   built for this — the only two sources are `git` (slice 4) and `app` (slice 12).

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
   *Verify:* attach a real repository as a root in chat, open Diff, change a file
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
   *Verify:* ask chat to change two files in an attached repository, confirm the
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
   chat declares it.
   *Verify:* open Terminal, read the card — it must name the shell binary, the
   folder and that the shell can leave it — approve, run a build that prints
   thousands of lines, resize the window, close the tab and reopen it to see the
   scrollback; revoke the grant in Permissions, find it under **Terminals** and
   not under Other, and watch the next open ask again.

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
   is deleted. This is one window's view state, which D15 already governs; the
   amendment adding panel tabs to D15's list is under Canon changes. A terminal
   tab re-attaches by its stored id; **a dead shell is not restarted silently** —
   the tab shows "This shell exited (code N)." with one **Restart** control the
   user clicks, because the snapshot's `status` and `exitCode` are the state the
   user came to read, and the scrollback of a process the platform ended is gone.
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
   *Verify:* `hearthscale dev` the example coding app, place its panel into chat
   from chat's settings page, open it from the launcher, then revoke it in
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

11. **The GitHub plugin: the list.** [needs Simon: the auth decision]
    *Goal:* pull requests in the panel.
    *Changes:* `bundled/github/{app.json,backend.js,ui.js}`; its declared
    `settings.fields` carry the masked token field from slice 10; the `pulls`
    panel with rows, the three filters, the four states and the "there are more"
    row; the five error sentences.
    *Verify:* enable the plugin, paste a fine-grained token, place the panel into
    chat, list your own open pull requests, then read each failure by causing it:
    clear the token, paste a revoked one, paste one without the repository, and
    pull the network cable for the offline state.

12. **The GitHub plugin: the detail.** [needs Simon: the same auth decision]
    *Goal:* one pull request reads in full, and its patch opens in the diff panel.
    *Changes:* the detail view with the summary, the checks and the timeline;
    `pr.patch` feeding the core diff through `open({ patch })`; the `app` arm of
    `DiffSource` and the calling-app stamp.
    *Verify:* open a pull request with a failing check, read the check and the
    timeline, click "View changes" and read the patch in the core diff panel;
    confirm a second app cannot open a diff tab naming `github`'s call.

13. **The GitHub connector for agents.** [agent]
    *Goal:* the model can read a pull request.
    *Changes:* the plugin's declared tools reach any app that attaches the
    connector; the chat app's settings page attaches it.
    *Verify:* attach it in chat's settings, ask "what is failing on PR 12", read
    the one `connector.use` card plan 05 raises, approve it, read the answer with
    the tool chips, and confirm the second question raises no card.

14. **The reference app follows the product.** [agent]
    *Goal:* no second diff implementation anywhere in the repository.
    *Changes:* `examples/coding-app/ui.js` deleted; its manifest declares
    `corePanels: ["files", "diff", "terminal"]` and contributes no panels;
    `PLATFORM.md` §7 and §12 prose amended; `docs/DESKTOP.md` §1 gains the new
    decisions.
    *Verify:* dev-link the example, confirm its launcher shows exactly Files, Diff
    and Terminal and nothing else — which now proves something, because slice 2
    made the manifest the switch — and confirm nothing in the repository still
    draws a patch by hand.

## Open questions for Simon

1. **Does "in the sidebar" mean the right panel, or literally the left column?**
   It decides whether the terminal and the PR pane are tabs or a new row kind in
   the session list. *Recommended:* the right panel — the left column is the
   session list, its windowing assumes session-shaped rows, and every body in the
   product already lives in the panel. *If otherwise:* D3, D16 and
   `Sidebar.rowsOf` are re-opened, and the plan grows a slice for a second row
   family. **Blocks:** nothing while the recommendation stands; answered
   otherwise it reshapes slices 2, 6, 9, 11 and 12 and adds one.

2. **GitHub credentials: a pasted fine-grained token, or the OAuth device flow?**
   It decides whether the build is blocked on registering a GitHub OAuth
   application in Simon's name. *Recommended:* the pasted token at launch — the
   user's own credential, no hosted client, no polling, nothing to register.
   *If otherwise:* the plugin gains the device-flow poll and the settings page
   gains a code screen, and the paste field is deleted rather than kept.
   **Blocks:** slices 11 and 12, which stay `[needs Simon]` until it is answered;
   answered "device flow", slice 11 becomes `[blocked: a registered GitHub OAuth
   app with device flow enabled]`.

3. **Does chat ship with the terminal panel offered to everyone?**
   §1 says the product is "local AI for people who know nothing about AI", and a
   terminal row in the default app's launcher is a developer affordance in a
   consumer product. Slice 2 gives the answer a mechanism: the row exists exactly
   when `bundled/chat/app.json` lists `"terminal"` in `corePanels`.
   *Recommended:* yes, chat declares it — the card is the brake, and the row is
   one of four in an empty panel. *If otherwise:* the line is removed from chat's
   manifest and only a coding-shaped app declares it, so launch has no terminal
   until such an app ships. **Blocks:** nothing; it changes one line of slice 6
   either way.

4. **Syntax highlighting: none at launch, or Shiki now?**
   The product highlights nothing today — transcript code fences are plain
   `<pre>`. A highlighted diff beside an unhighlighted fence looks like a bug.
   *Recommended:* none at launch; highlight both together later, with one engine.
   *If otherwise:* Shiki lands in `packages/ui`, adds several megabytes and a
   worker, and the transcript's fences are converted in the same slice.
   **Blocks:** nothing; it grows slice 3. Answering question 7 "adopt" answers
   this one too, because the library carries Shiki.

5. **Do pull-request writes ship at launch — approve, comment, create?**
   *Recommended:* no; the panel is read-only and "Open on GitHub" covers the
   rest. *If otherwise:* the plugin's write tools are mutating and outbound and
   ask under the ordinary gate, the panel gains a review bar, and the token's
   required scopes grow, which changes the setup copy. **Blocks:** nothing;
   answered otherwise it adds a slice after 12 and changes slice 11's setup copy.

6. **What does "default diff viewer" promise: any session, or an attached
   repository?** D5 gives a session the workspace
   `~/Hearthscale/<App name>/<Project name>/`, which the platform mints and never
   makes a git repository, so as designed the diff panel and the turn link work
   only where the user attached a repository as a root. *Recommended:* say so
   plainly — the panel serves repositories, and its empty state asks for one.
   *If otherwise:* the core has to record before-and-after for `edit` and `write`
   so a turn can be diffed with no VCS at all, which is a slice of its own in the
   core and retires the "Inline per-call diffs" deferral. **Blocks:** nothing;
   answered otherwise it adds one slice before slice 5 and rewrites slice 5's
   source.

7. **The diff engine: adopt `@pierre/diffs`, or write ours?**
   `ext-t3-coding-surfaces.md` calls adopting it "the largest single win here"
   and asks the same question. Adopting means a beta pin (`1.3.0-beta.10`) that
   T3 already patches locally, an Apache-2.0 licence with its notice and a
   statement of changes, and Shiki arriving with it; its worker pool is unusable
   in a realm and unnecessary in the shell. *Recommended:* write ours — the view
   this plan needs is unified rows, collapse and line selection, and owning it
   keeps the one component the whole product renders patches through inside
   `packages/ui`, where every other UI element lives. *If otherwise:* the parser
   and the view are replaced by T3's `StyledDiffCodeView` wrapper restyled to our
   tokens, question 4 is answered "Shiki now", and the notice file gains the
   Apache-2.0 terms and a statement of changes. **Blocks:** slices 3, 4 and 5.

8. **Does the terminal ship on macOS and Linux at launch, where nothing is
   fenced?** It is the same story as Windows in practice (no platform fences an
   interactive shell), but it is worth saying out loud once. *Recommended:* yes,
   because the terminal is the user's own shell on every platform and the card
   says so. *If otherwise:* the launcher row is Windows-only and the plan gains a
   platform check. **Blocks:** nothing; it adds one condition to slice 6.

## Canon changes

Each line is a dated statement to write into canon; nothing here is decided until
it is written.

**`docs/PLATFORM.md` §7.2**, the `contributes` table, amend the `corePanels`
row:

> `contributes.corePanels: ('browser' | 'files' | 'diff' | 'terminal')[]`
> — Core panels the app places; host-drawn. **The field is the switch**: the
> launcher and the tab strip draw one row per entry, Browser and Files included,
> and an app that declares none offers no core panel. A panel is host-drawn when
> it renders something the core owns and every app needs the same view of it: a
> patch over the file kit, a pty the core supervises. `'preview'` is deleted: no
> arm ever rendered it (amended 2026-09-05).

**`docs/PLATFORM.md` §7.2**, the `contributes` table, amend the `settings` row:

> `contributes.settings: { title, fields: Field[] }` where
> `Field = { id, kind: 'text' | 'secret' | 'select' | 'switch', title, hint?, options? }`
> — one settings tab of declared typed fields the client renders without app
> code, in the slot between About and Permissions on the per-app page. `text`,
> `select` and `switch` values live in the app's `ctx.store`; a `secret` value
> goes to the keychain at `app:<id>/<field id>` through `POST /app/:id/secret`
> and is never read back to any surface (decided 2026-09-05).

**`docs/PLATFORM.md` §7** and **§12**, amend the two sentences that describe the
reference app:

> The second consumer is `examples/coding-app`: a coding app that places the core
> files, diff and terminal panels, has its own sandbox, its own memory and the
> shared mail connector (amended 2026-09-05: the diff panel is host-drawn, not
> drawn in the app's realm).

**`docs/PLATFORM.md` §4.3**, `GrantCapability`, add:

> `terminal` — subject: the folder a terminal **starts** in, which is not
> confinement: the shell leaves it on the first `cd` and the card says so. The
> precondition is that the folder is already in the install's root set, which is
> matched across every principal, so it means "the user has shown this install
> that folder", not "this app may reach it". The principal is the app whose
> window hosts the tab — the caller is always the local surface, and no tool and
> no app can reach a terminal — so the grant has one home in Permissions and one
> revoke. One grant per app and folder. The card states that commands typed there
> run with the user's full permissions, outside any sandbox (decided 2026-09-05).

and amend the `panel.place` comment:

> `panel.place` — subject: `<host app id>/<panel id>`, because an app may offer
> more than one panel to the same window (amended 2026-09-05).

**`docs/PLATFORM.md` §4.3**, the grant record, add one sentence:

> `POST /grant` carries `{ principal, capability, subject, label }` and stores the
> caller's label unchanged, because `Grant.label` is what the user was shown,
> verbatim. The route resolves and validates a filesystem path only for `fs.read`
> and `fs.write` (amended 2026-09-05).

**`docs/PLATFORM.md` §4.5**, the ask kinds, add one:

> `terminal` — raised by the user's own click on a terminal launcher row, never
> by a tool. It carries no `sessionId`, so it draws as the global card, and it
> names the shell binary, the starting folder, that the shell can leave that
> folder, and that commands run with the user's full permissions outside any
> sandbox (decided 2026-09-05).
>
> Plan 05 rewrites this list to the shipped set; `terminal` belongs in that
> rewrite, and this plan's "needs from other plans" says so.

**`docs/PLATFORM.md` §6.3**, the route table, add three groups:

> **VCS reads** — `GET /vcs/repo`, `GET /vcs/refs`, `GET /vcs/diff`. Read-only,
> guarded by the root set exactly like `GET /fs/read`; a path outside every
> granted root raises the `root` ask.
> **Terminal** — `POST /terminal`, `GET /terminal/:id/stream`,
> `POST /terminal/:id/write`, `POST /terminal/:id/resize`,
> `DELETE /terminal/:id`. Terminal ids are chosen by the client and sent
> explicitly; the core allocates none, so attach is idempotent. There is no list
> route. A terminal belongs to the surface that opened it; another surface
> attaching to the same id is refused with `terminal.bound`.
> **App secret** — `POST /app/:id/secret`, `DELETE /app/:id/secret/:name`.
> Write-only: a secret goes to the keychain and no route reads it back.

**`docs/PLATFORM.md` §5 (the event stream)**, add:

> A terminal's output does not ride the event stream. The stream is a
> state-change bus with a bounded send queue that answers overflow with `resync`;
> a byte stream that a single command can fill belongs on its own route,
> `GET /terminal/:id/stream`, which sends one snapshot and then output frames
> (decided 2026-09-05).

**`docs/PLATFORM.md` §7.4**, the client bridge, amend `open`:

> `open(target: { url } | { file: FileHandleRef } | { patch: { title, call, args } })`
> — the last form asks the client to open the host's diff panel over a patch this
> app returns from its own `call` handler. The client stamps the calling app, so
> an app can only feed its own patches; there is one diff surface in the product
> and an app never re-implements it (decided 2026-09-05).

**`docs/PLATFORM.md` §9**, add a paragraph:

> **The terminal is a user surface, not a tool.** No tool writes to a terminal
> and the agent never reads one; the agent's shell is the core `bash` tool under
> §4.4. A pty runs as an ordinary child of the platform process with the user's
> own permissions on every platform, because the Windows provider cannot start a
> binary outside the working tree and the macOS and Linux providers report
> `none`. The card says so in those words (decided 2026-09-05).

**`docs/PLATFORM.md` §7.3**, clarify one sentence that this plan would otherwise
be read against:

> **Panel state in a session is a durable `app` entry** — this is an app's own
> panel *body* state, written by the app host, which is why the same sentence
> sends it to `ctx.store` outside a session. The shell's tab strip — which tabs
> are open, which is active, how wide the panel is — is one window's view state
> and lives where `DESKTOP.md` D15 puts view state (clarified 2026-09-05).

**`docs/PLATFORM.md` §7.11**, amend the plugin definition:

> A _plugin_ publishes a connector for other apps to bind, and **may contribute
> panels other apps place**. It still has no window of its own in the sense this
> rule means: no sidebar row, no main view, and no surface it can open by itself.
> A placed panel appears only inside another app's window, only where a user's
> switch recorded the `panel.place` grant. The distinction stays derived from the
> manifest, not a declared field (amended 2026-09-05).

**`docs/DESKTOP.md` §1**, four new decisions:

> **D19. The diff panel is host-drawn and there is one of it.** A `diff` tab
> renders a unified patch from `packages/ui`, sourced either from the core's VCS
> reads over a **git repository** the user attached as a root, or from an app's
> `call` through `open({ patch })`. A session's own workspace is not a
> repository, so the panel's empty state asks for one; the panel serves attached
> repositories and says so. The scopes are the working tree, the staged set and a
> branch against a base ref; a turn's "Changed N files" row becomes a link only
> when that turn's `write` and `edit` paths sit inside the chosen repository, and
> the count and the link's filter are computed from the same list of absolute
> paths. Split view, word wrap, ignore-whitespace and syntax highlighting are not
> built.

> **D20. The terminal.** A `terminal` tab is `@xterm/xterm` over a pty the
> platform process owns. Ids are chosen by the client, a terminal belongs to the
> surface that opened it, and attach replays the 5 000-line scrollback and then
> streams.
> Opening one in a folder raises one `terminal` card per app and per folder and
> mints the grant; the folder is where the shell starts, not a fence, and the
> card says the shell can leave it. Keystrokes never ask, and no tool can write
> to it. A selection can be sent to the composer as a chip, which is the only
> path from the terminal to the model. **A terminal's process ends with the
> platform; its tab does not.** A tab whose shell exited shows the exit code and
> a Restart control the user clicks; nothing restarts a shell on its own, and the
> scrollback of an ended process is gone. On Windows the terminal runs
> PowerShell while the agent's `bash` tool runs Git Bash; the tab is titled with
> the shell it runs so the difference is visible.

> **D21. A placed panel is a settings switch.** An app's settings page lists the
> panels other enabled apps offer it; the switch records the `panel.place` grant
> and the launcher lists it. The click is the consent, so there is no card, and
> the panel gains nothing of its host — a placed realm still cannot read the host
> app's sessions. Unlike an attached connector, which is a setting, a placement
> is a grant: revoking the **providing** app's permissions removes its placed
> panels from every window, and the Panels section says so.

> **D22. A diff comment rides the composer.** Selecting lines in a diff makes a
> chip beside the attachment chips; on send it becomes one `<review_comment>`
> block with the file, the range and the excerpt. It is never stored and never
> sent on its own, and a comment whose lines moved under it is dropped.

**`docs/DESKTOP.md` D12**, amend one clause:

> `panel.place` grants render in the app's group as the panel they place, and
> `terminal` grants render there in a **Terminals** list, one row per folder; the
> **Other** list keeps only capabilities with no minting path (amended
> 2026-09-05).

**`docs/DESKTOP.md` D15**, amend the view-state clause:

> `localStorage` holds only one window's view state: collapsed sidebar, open
> projects, unread marks, **and the right panel's tabs per session — which tabs
> are open, which is active, the panel's width and whether it is full** (amended
> 2026-09-05).

**`docs/DESKTOP.md` slice 2**, the drop-in icon role list, add two roles:

> …tune, copy, close, globe, **branch, pulls** (amended 2026-09-05).
>
> A drop-in icon set built to the earlier list simply leaves those two roles to
> their built-in marks, which is what the rule already says happens.

**`docs/DESKTOP.md` §4**, the not-built table: **delete the row** "App-declared
settings fields (`contributes.settings`)". Its trigger — "The first app declares
it" — is fired by `bundled/github`, and slice 10 builds it in the declared slot
between About and Permissions.

**`docs/SOMEDAY.md`**, new entries:

- *Syntax highlighting.* One engine for transcript code fences and the diff view.
  *Trigger:* the transcript's fences get highlighting; the two land together or
  not at all.
- *Split view, word wrap and ignore-whitespace in the diff.* *Trigger:* a review
  that does not fit a screen makes unified reading painful.
- *Pull-request writes.* Approve, comment, create, with the token scopes they
  need. *Trigger:* a user asks to answer a review without leaving the product.
- *A second VCS provider.* GitLab, Azure, Bitbucket behind the same panel.
  *Trigger:* a user whose work is not on GitHub.
- *A terminal tab named by what runs in it.* Poll the child processes so a tab
  reads `pnpm build` instead of the folder name. *Trigger:* more than two
  terminals open at once regularly.
- *Terminal splits and more than one terminal per tab.* *Trigger:* the same.
- *A workspace file index for `@file` completion.* A candidate index behind
  `searchEntries({ cwd, query, limit })`, rather than a directory walk.
  *Trigger:* the composer's file completion, whoever ships it, takes long enough
  on a real repository that the menu lags a keystroke.
- *Inline per-call diffs in the transcript.* *Trigger:* the core records
  before-and-after for `edit` and `write`, which it does not today.
- *Two surfaces on one terminal.* Fan-out output with a shared scrollback and one
  writer. *Trigger:* a second paired surface exists and a user asks to watch a
  build started on the other device.

**SOMEDAY entries this plan fires or retires:** none. The shared secrets vault's
trigger ("the second app that asks the user for a key another app already holds")
is **not** fired — `github` is the first. Deep links are not fired. The
`contributes.settings` deferral is **not** in SOMEDAY: it is a row in
`DESKTOP.md` §4, and this plan fires it, as the DESKTOP.md line above says.

**`@file` completion is not in this plan.** The ask's "some coding support" is
answered by the diff panel and its review comments; the composer's completion menu
belongs to plan 04, which owns the composer. This plan neither builds it nor
blocks it, and the SOMEDAY entry above is about the *index*, whose trigger is
speed rather than another plan's schedule.

## Deferred

| Left out | Trigger that brings it back |
| --- | --- |
| Syntax highlighting in the diff | the transcript's code fences get an engine; both land together |
| Split view, word wrap, ignore-whitespace | a review too long to read unified |
| A code editor in the panel | never by this plan: the agent edits, the panel reads; revisit only if a user must fix a line by hand mid-review |
| Inline per-call diffs in the transcript | the core recording before-and-after for `edit` and `write` |
| PR writes: approve, comment, create, request changes | a user asks to answer a review inside the product |
| GitLab, Azure DevOps, Bitbucket | a user whose work is not on GitHub |
| Avatars and other remote images in the PR panel | the realm CSP gaining an image disclosure, which is a §7.2 change with its own reason |
| Terminal splits, several terminals in one tab, tab labels from the running subprocess | two or more terminals open at once as normal use |
| A terminal that survives a platform restart | the platform running as its own program rather than inside the Electron main process (§3.5's installed topology) |
| A workspace file index (`@file` completion candidates) | a directory walk makes the composer's completion menu lag a keystroke on a real repository |
| Cross-app diff sources beyond `open({ patch })` — an app opening arbitrary panels | a second app that needs it; one narrow verb beats a general one |
| Sandboxing the terminal | a sandbox provider that can start a shell outside its working tree, on any platform |
| Two surfaces attached to one terminal | a second paired surface exists and a user asks to watch a build started on the other device |
| A surface that lists running terminals (and the `GET /terminal` route behind it) | a surface that draws the list; the route arrives with it, not before |
| Diffing a session workspace that is not a git repository | open question 6 answered "any session", which needs the core to record before-and-after for `edit` and `write` |
