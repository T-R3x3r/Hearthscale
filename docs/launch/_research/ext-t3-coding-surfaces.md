# T3 Code coding surfaces — what to copy for Hearthscale

Research digest, 2026-09-05. Source read: `C:\Users\Bebob\AppData\Local\t3code-src`
(the T3 Code monorepo, `@t3tools/monorepo`, **MIT licence**, "Copyright (c) 2026 T3 Tools
Inc.", `LICENSE` at the repository root). Everything marked *verified* is quoted or
paraphrased from that tree; *inferred* marks my reading of a design.

Stack: Node `^24.13.1`, `pnpm@11.10.0`, React `19.2.6`, Tailwind 4, `@base-ui/react` for
primitives, `lucide-react` for icons, `zustand` for local UI state, and `effect` (Effect 4
beta) `Schema` for every wire contract. Because the whole tree is MIT, **any file below can
be copied into Hearthscale** with the MIT notice kept. Third-party libraries carry their
own licences, listed per section.

---

## 1. The diff viewer

### The library

*Verified.* T3 writes no diff renderer. It uses **`@pierre/diffs`**, pinned in
`pnpm-workspace.yaml`:

```yaml
"@pierre/diffs": 1.3.0-beta.10
"@pierre/diffs>@shikijs/transformers": ^4.2.0
```

and patched at `patches/@pierre%2Fdiffs@1.3.0-beta.10.patch` (hunks against
`dist/editor/editor.js` so line selection survives inside the editable file view).

- npm <https://www.npmjs.com/package/@pierre/diffs>, docs <https://diffs.com/docs>
- source <https://github.com/pierrecomputer/pierre> (`packages/diffs`), **Apache-2.0**
  (verified: `gh api repos/pierrecomputer/pierre --jq .license.spdx_id` → `Apache-2.0`)
- built on **Shiki**; T3 requests `preferredHighlighter: "shiki-js"` and themes
  `pierre-light` / `pierre-dark`
- companion **`@pierre/trees` 1.0.0-beta.4** supplies the file tree and file-type icons

Apache-2.0 allows vendoring and modification inside a closed product; it requires the
licence text, the NOTICE file if present, and a statement of changes, and it grants a
patent licence.

### Entry points T3 uses (*verified* by import)

| Import | Used for |
| --- | --- |
| `CodeView`, `CodeViewHandle`, `Controlled/UncontrolledCodeViewProps` — `@pierre/diffs/react` | the multi-file virtualised diff surface |
| `FileDiff` — `@pierre/diffs/react` | a single inline diff inside a chat message |
| `File`, `EditProvider`, `Virtualizer` — `/react`; `Editor` — `/editor`; `VirtualizedFile` — root | the file preview / edit pane (`components/files/FilePreviewPanel.tsx`) |
| `parsePatchFiles` — `/utils/parsePatchFiles` | unified patch string → `FileDiffMetadata[]` |
| `getSharedHighlighter`, `DiffsHighlighter`, `SupportedLanguages`, `getFiletypeFromFileName` | highlighting outside the diff (search hits, code fences) |
| `WorkerPoolContextProvider`, `useWorkerPool` + `@pierre/diffs/worker/worker.js?worker` | off-main-thread tokenising |
| `preloadPatchFile` — `/ssr` | font previews in settings |

### The three-file wrapper worth copying

**a. `apps/web/src/components/diffs/StyledDiffCodeView.tsx`** (300 lines) — the *only*
place allowed to import the raw viewer, enforced by an oxlint `no-restricted-imports`
directive and the comment *"This is the single styled adapter around Pierre's raw
viewer."* It injects an `unsafeCSS` string into the viewer's shadow root and pins geometry:

```ts
options={{
  ...options,
  unsafeCSS: DIFF_VIEW_UNSAFE_CSS,
  itemMetrics: { diffHeaderHeight: 32, hunkSeparatorHeight: 24,
                 spacing: 0, paddingTop: 0, paddingBottom: 8 },
  layout: { paddingTop: 0, paddingBottom: 0, gap: 0 },
}}
```

`paddingBottom: 8` is the sharpest edge case in the file. The virtualiser derives scroll
extent from `itemMetrics`; the library paints 8px under a file's last line unconditionally
(`--diffs-gap-fallback`), so at `0` *"every expanded file's virtual height ran 8px short of
its rendered height, and the end of the list sat past the reachable scroll range — one
clipped file row per expanded file above it."* Copy the comment with the code.

Styling is entirely by the library's data attributes, which is the whole contract:
`[data-line]`, `[data-line-annotation]`, `[data-merge-conflict]`,
`[data-merge-conflict-actions]`, `[data-no-newline]`, `[data-gutter-buffer]`,
`[data-column-number]`, `[data-selected-line]`, `[data-file-info]`, `[data-diffs-header]`,
`[data-separator="line-info"]`, `[data-title]`, `[data-additions-count]`,
`[data-deletions-count]`, `[data-change-icon]`, `[data-rename-icon]`,
`[data-indicators="bars"]`, `[data-diff]`, `[data-file]`. Expansion is animated with
`@starting-style { opacity: 0 }` + a 200 ms opacity transition, with a
`prefers-reduced-motion` opt-out, because *"the viewer owns geometry, so height cannot
animate."*

**b. `apps/web/src/lib/diffRendering.ts`** (257 lines) — pure functions:

```ts
type RenderablePatch =
  | { kind: "files"; files: FileDiffMetadata[] }
  | { kind: "raw";   text: string; reason: string }   // parser gave up → show plain text
getRenderablePatch(patch, cacheScope = "diff-panel", { compactPartialHunkOffsets? })
getDiffLineStat(files) // sums hunk.additionLines / hunk.deletionLines
buildPatchCacheKey(patch, scope) // `${scope}:${len}:${fnv1a(p)}:${fnv1a(p, seed2, mult2)}`
fnv1a32(input, seed?, multiplier?)
resolveDiffThemeName("light"|"dark") // → "pierre-light" | "pierre-dark"
compactPartialHunkOffsets(file)
resolveFileDiffPath(fileDiff), buildFileDiffRenderKey, getDiffCollapseIconClassName
```

`compactPartialHunkOffsets` documents a real trap: *"Pierre's partial-patch parser keeps
hunk render starts in source-file coordinates. Its virtualizer iterates partial patches as
compact rows, so review diffs need compact render starts while retaining `collapsedBefore`
for the 'N unmodified lines' separator."* It rewrites `splitLineStart` / `unifiedLineStart`
cumulatively and suffixes the cache key with `:compact-partial`.

**c. `apps/web/src/components/DiffPanel.tsx`** (979 lines) — the shipped pane. Its mount:

```tsx
<AnnotatableCodeView
  key={collapseScopeKey ?? reviewSectionId}
  codeViewKey={codeViewMountKey}
  files={codeViewFiles}                 // { fileDiff, filePath, fileKey, collapsed }[]
  sectionId={reviewSectionId} sectionTitle={reviewSectionTitle}
  composerDraftTarget={composerDraftTarget}
  renderHeaderPrefix={(fileDiff, fileKey, collapsed) => /* chevron button */}
  options={{
    diffStyle: diffRenderMode === "split" ? "split" : "unified",
    lineDiffType: "none",
    overflow: wordWrap ? "wrap" : "scroll",
    theme: resolveDiffThemeName(resolvedTheme),
    themeType: resolvedTheme,           // "light" | "dark"
    stickyHeaders: true,
    ...(loadDiffFiles ? { loadDiffFiles } : {}),
  }}
/>
```

Toolbar: base-ref combobox (with `AUTOMATIC_BASE_REF = "__automatic_base_ref__"` and a
per-choice local/remote `Switch`), scope `"branch" | "unstaged"`, refresh, collapse-all
(`ChevronsUpDownIcon` / `ChevronsDownUpIcon`), split/unified `ToggleGroup`
(`Columns2Icon` / `Rows3Icon`), word wrap (`TextWrapIcon`), ignore-whitespace
(`PilcrowIcon`), search, and a `DiffStatLabel` with `+N −M`.

Click routing is done by walking `event.composedPath()` for `[data-title]` (→ open the file
in the preferred editor) then `[data-diffs-header]` (→ toggle collapse) — a neat way to add
behaviour to a shadow-DOM component you do not own.

`lib/diffFileContents.ts` builds the `FileDiffContentsLoader` the viewer calls when the
user expands collapsed context. Signature: `async (fileDiff) => ({ oldFile, newFile })`,
resolving `oldPath` from `fileDiff.prevName` for renames, and carrying a `cacheKey`
described as *"the comparison identity Pierre carries into its hydrated render cache."*
Two sources exist: local git (`{environmentId, cwd, sourceKind, baseRef, headRef}`) and a
pull request (`{environmentId, reference, commit}`).

### Worker pool

`components/DiffWorkerPoolProvider.tsx` — pool size `clamp(2, floor(hardwareConcurrency/2), 6)`;
on theme flip it reads `workerPool.getDiffRenderOptions()` and calls
`setRenderOptions({...current, theme})`. Failures become a tagged `DiffWorkerError` with
`operation: "create-worker" | "get-render-options" | "set-render-options"`.

### Comments and annotations

*Verified.* `components/diffs/AnnotatableCodeView.tsx` (270 lines):

```ts
interface DiffCommentAnnotationEntry {
  id: string; kind: "draft" | "comment";
  range: SelectedLineRange;   // { start, side, end, endSide }
  rangeLabel: string;         // e.g. "L120-L124"
  text: string;
}
interface DiffCommentAnnotationGroup { entries: DiffCommentAnnotationEntry[] }
type DiffCommentLineAnnotation = DiffLineAnnotation<DiffCommentAnnotationGroup>;
// DiffLineAnnotation<T> = { side: "additions"|"deletions"; lineNumber: number; metadata: T }
```

State machine:

1. Gutter utility is live only while no draft is open:
   `enableGutterUtility: !hasOpenComment`, `enableLineSelection: !hasOpenComment`.
2. `onGutterUtilityClick(range, { item })` → `beginComment`: resolve the file by
   `item.id`, mint `nextFileCommentId()`, build a provisional comment (for its
   `rangeLabel`), set a single `draft = { fileKey, annotation }`.
3. `annotationSide(range)` = `(range.endSide ?? range.side) === "deletions" ? "deletions" : "additions"`;
   `appendAnnotationEntry` merges entries onto an existing annotation at the same
   `(side, lineNumber)` instead of stacking annotations.
4. `renderAnnotation(annotation)` paints one `DiffCommentAnnotation` per entry (draft →
   `py-1`; settled → divided borders).
5. Submit → `addReviewComment(composerDraftTarget, comment)`; cancel/delete →
   `removeReviewComment`.

The design decision to steal: **a diff comment is not sent anywhere on its own — it is
attached to the chat composer draft** and rides the next prompt. Per-file re-render is
driven by `items[i].version = fnv1a32(collapsed + every "id:rangeLabel:text")`.

Wire format — `apps/web/src/reviewCommentContext.ts` (700 lines). A comment serialises
into the prompt as:

```
<review_comment file="src/app.ts" range="L120-L124" section="Changes">
```diff
@@ -118,6 +118,8 @@
-  old line
+  new line
```
Please explain this change.
</review_comment>
```

Parsers: `/<review_comment\b([^>]*)>\s*([\s\S]*?)<\/review_comment>/g`,
`/([a-zA-Z][a-zA-Z0-9_-]*)="([^"]*)"/g`, `` /(`{3,})([^\s`]*)[^\n]*\n([\s\S]*?)\n\1/g ``.
Attributes are HTML-escaped on write, unescaped on read. Persisted shape:

```ts
ReviewCommentContext = {
  id, sectionId, sectionTitle, filePath,
  startIndex: number, endIndex: number,   // character offsets into the patch
  rangeLabel: string, text: string, diff: string,
  fenceLanguage?: string,
  selection?: { start: number; side: "additions"|"deletions";
                end: number;  endSide: "additions"|"deletions" },
}
```

Exports worth copying verbatim: `buildDiffReviewComment`, `buildFileReviewComment`,
`restoreDiffReviewCommentRange(fileDiff, comment)` (re-anchors a stored comment onto a
freshly parsed patch — the edge case is the patch changing under the comment; it returns
`null` and the annotation is silently dropped), `resolveDiffReviewPosition` (→
`PullRequestReviewPosition` for GitHub), `inferReviewCommentFenceLanguage(filePath)`,
`parseReviewCommentMessageSegments`, `appendReviewCommentsToPrompt`,
`buildReviewCommentRenderablePatch`.

### Listing files

`chat/ChangedFilesTree.tsx` + `changedFilesPresentation.ts` (per-turn changed files),
`lib/turnDiffTree.ts` (tree building), `lib/diffCollapse.ts`
(`areAllDiffFilesCollapsed` / `toggleAllDiffFiles`), and
`components/files/FileBrowserPanel.tsx` using `@pierre/trees` (`FileTree`, `useFileTree`,
`useFileTreeSearch`) with icons from `apps/web/src/pierre-icons.ts`. PR file ordering lives
in `pullRequest/pullRequestFileOrder.logic.ts`.

Inline diffs inside a chat message are the cheap path (`MessagesTimeline.tsx:2014`):

```tsx
<FileDiff key={resolveFileDiffPath(fileDiff)} fileDiff={fileDiff}
  options={{ collapsed: false, diffStyle: "unified", theme: resolveDiffThemeName(theme) }} />
```

---

## 2. The terminal

*Verified.* **T3 does not use xterm.js** — no `xterm` dependency exists in the tree (the
only hits are `TERM=xterm-256color` strings in a node-pty test). The renderer is a bespoke
adapter over **libghostty-vt compiled to WebAssembly**; the back end is **node-pty**.

### Front end — `apps/web/src/terminal/ghostty/`

Its README, quoted because it *is* the design:

> This directory is the browser adapter for the same official `libghostty-vt` C ABI used by
> Android. It is intentionally not an xterm compatibility layer.
> - `runtime.ts` owns the singleton WebAssembly instance and runtime ABI layouts.
> - `ghostty-write-pty.wasm` is a 112-byte callback trampoline for terminal-generated PTY replies.
> - `core.ts` owns per-terminal Ghostty handles and translates the C ABI into render snapshots.
> - `renderer.ts` batches backgrounds and style runs into a Canvas 2D frame.
> - `surface.ts` owns browser input, IME, selection, scrolling, sizing, links, and cursor blinking.
> - `fonts/` vendors the symbols-only Nerd Font (MIT)…
> - `vendor/` holds only the artifacts, reproducibly generated by
>   `apps/web/scripts/build-libghostty-wasm.sh`…
> Keep browser behavior here and terminal transport in the existing client runtime. Do not
> add React state to the render loop. Both WASM artifacts are ordinary read-only assets.

Facts: `native/libghostty-vt/LICENSE` is **MIT, "Copyright (c) 2024 Mitchell Hashimoto,
Ghostty contributors"**; `native/libghostty-vt/VERSION` pins
`9f62873bf195e4d8a762d768a1405a5f2f7b1697`; headers at `native/libghostty-vt/include/ghostty`;
artifacts `vendor/ghostty-vt.wasm` and `vendor/ghostty-write-pty.wasm`; font
`SymbolsNerdFontMono-Regular.woff2` with its own MIT `LICENSE` (Ryan L McIntyre, Nerd
Fonts). The build script is Bash + a small `ghostty-write-pty.zig`, so it needs a Zig
toolchain. Rendering is **Canvas 2D**, not DOM.

The drawer is `components/ThreadTerminalDrawer.tsx`, mounting `GhosttyTerminalSurface`
directly with `GhosttyTerminalSurfaceOptions` / `GhosttyTheme` / `GhosttyColor`, plus tab
splitting (`SquareSplitHorizontal` / `SquareSplitVertical`), clipboard, link activation
(`terminal-links.ts`: `isTerminalLinkActivation`, `isTerminalUrl`, `resolvePathLinkTarget`)
and keybindings (`isTerminalNewShortcut`, `isTerminalClearShortcut`, `isDiffToggleShortcut`).

### Back end — `apps/server/src/terminal/`

`PtyAdapter.ts` (contract), `NodePtyAdapter.ts`, `BunPtyAdapter.ts`, `Manager.ts`.
Dependency `node-pty ^1.1.0` (**MIT**, Microsoft).

```ts
export interface PtyProcess {
  readonly pid: number;
  write(data: string): void;
  resize(cols: number, rows: number): void;
  kill(signal?: string): void;
  onData(cb: (data: string) => void): () => void;
  onExit(cb: (e: { exitCode: number; signal: number | null }) => void): () => void;
}
export interface PtySpawnInput {
  shell: string; args?: string[]; cwd: string;
  cols: number; rows: number; env: NodeJS.ProcessEnv;
}
```

Packaging trap worth stealing: `NodePtyAdapter.ts` locates node-pty's `spawn-helper` at
`build/Release/spawn-helper`, `build/Debug/spawn-helper` or
`prebuilds/<platform>-<arch>/spawn-helper` and `chmod 0o755`s it once per process on
non-Windows, because packaged bundles lose the executable bit. Failures are a tagged
`PtySpawnError { adapter, shell?, attemptedShells?, cause? }`;
`NodePtyModuleLoadError { platform, architecture, cause }` covers a missing native build.

`Manager.ts`: `DEFAULT_HISTORY_LINE_LIMIT = 5_000`, `DEFAULT_PERSIST_DEBOUNCE_MS = 40`,
`DEFAULT_SUBPROCESS_POLL_INTERVAL_MS = 1_000`, `DEFAULT_PROCESS_KILL_GRACE_MS = 1_000`. It
polls for a running subprocess so a tab can read `pnpm build` instead of `bash`, and
persists history through a `KeyedCoalescingWorker`.

### The wire contract — `packages/contracts/src/terminal.ts` (352 lines)

```ts
TerminalOpenInput   = { threadId, terminalId, cwd, worktreePath?, cols?, rows?, env? }
TerminalAttachInput = { ...open, restartIfNotRunning? }
TerminalWriteInput  = { threadId, terminalId, data /* 1..65536 chars */ }
TerminalResizeInput = { threadId, terminalId, cols, rows }
TerminalCloseInput  = { threadId, terminalId?, deleteHistory? }
TerminalSessionStatus = "starting" | "running" | "exited" | "error"

TerminalSessionSnapshot = {
  threadId, terminalId, cwd, worktreePath: string|null, status,
  pid: number|null, history: string, exitCode: number|null, exitSignal: number|null,
  label: string,          // server-computed: idle shell vs subprocess command, ≤128
  updatedAt: string, sequence?: number,
}

TerminalEvent =                       // every variant also has { threadId, terminalId, sequence? }
  | { type: "started";   snapshot }
  | { type: "output";    data: string }
  | { type: "exited";    exitCode: number|null; exitSignal: number|null }
  | { type: "closed" }
  | { type: "error";     message: string }
  | { type: "cleared" }
  | { type: "restarted"; snapshot }
  | { type: "activity";  hasRunningSubprocess: boolean; label: string }

TerminalAttachStreamEvent = { type: "snapshot"; snapshot } | <all above except "started">
```

One comment carries a whole design decision, *verified*:

> `/** Terminal ids are ALWAYS chosen by the client and sent explicitly — no server-side allocation. */`

That makes attach idempotent: the client re-attaches by id, receives a `snapshot` event
whose `history` replays the scrollback, then a live `output` stream. Reconnect after a
daemon restart needs no correlation table.

---

## 3. Branch and pull-request surfaces

### Branch toolbar

`components/BranchToolbar.tsx` (539) + `BranchToolbar.logic.ts` (293) +
`BranchToolbarBranchSelector.tsx` (871) + `…EnvironmentSelector.tsx` + `…EnvModeSelector.tsx`.
It sits above the composer and holds three orthogonal selectors:

- **Environment** — which daemon runs the work (local `MonitorIcon`, cloud `CloudIcon`);
  `EnvironmentOption { environmentId, isPrimary, … }`.
- **Env mode** (`EnvMode`) — `"worktree"` (isolated git worktree, `FolderGit2Icon`) vs the
  current workspace (`FolderGitIcon` / `FolderIcon`). Helpers: `resolveEffectiveEnvMode`,
  `resolveEnvModeLabel`, `resolveCurrentWorkspaceLabel`, `resolveLockedWorkspaceLabel`,
  `resolvePreviousWorktreeLabel`, `resolvePreviousWorktreeSeed`,
  `shouldShowEnvironmentIndicator`.
- **Branch / base ref**, plus `startFromOrigin: boolean` and
  `onCheckoutPullRequestRequest(reference)`.

`envLocked` and `envModeLocked` both exist: once a thread has run, its workspace is fixed.

### Pull requests: `gh` CLI, not the GitHub API

*Verified.* There is no `@octokit/*` dependency. Four providers sit behind one interface in
`apps/server/src/pullRequest/`: `GitHubPullRequestCli.ts`, `GitLabPullRequestCli.ts`,
`AzureDevOpsPullRequestCli.ts`, `BitbucketPullRequestApi.ts` (REST — Bitbucket has no
first-party CLI), chosen by `PullRequestProviderRegistry.ts`, fronted by
`PullRequestService.ts`. A mirror set for repo operations lives in
`apps/server/src/sourceControl/`.

Exact argv (*verified* quotes):

```ts
["repo","create", repository, `--${visibility}`]
["pr","create","--base",baseBranch,"--head",headSelector,"--title",title,"--body-file",bodyFile]
["repo","view","--json","defaultBranchRef","--jq",".defaultBranchRef.name"]
["pr","checkout", reference, ...(force ? ["--force"] : [])]
["pr","list", ...repositoryArgs, ...involvementArgs, "--state", state,
 "--limit", String(limit + 1),          // "One extra row reveals that the repository has more"
 "--json", PULL_REQUEST_LIST_JSON_FIELDS]
["pr","view", String(number), ...repositoryArgs, "--json", PULL_REQUEST_DETAIL_JSON_FIELDS]
["pr","view", String(number), ...repositoryArgs, "--json", PULL_REQUEST_ACTIVITY_JSON_FIELDS]
["pr","diff", String(number), ...repositoryArgs, "--color","never"]
["api","user","--jq",".login"]
["api","graphql","--hostname", host, "--input","-"]   // reviews, reactions, review threads
```

The body always goes through `--body-file`, never `--body`: it dodges argv length limits
and cross-platform quoting. GraphQL is used for everything `gh`'s porcelain cannot express
(`RESOLVE_REVIEW_THREAD_GRAPHQL_MUTATION`, `REMOVE_REACTION_GRAPHQL_MUTATION`,
`PULL_REQUEST_NODE_ID_GRAPHQL_QUERY`, `BASE_COMPARISON_GRAPHQL_QUERY`), guarded by
`sourceControl/githubGraphQlBudget.ts` and `SourceControlRateLimit.ts`.

Errors are modelled with user-facing sentences, not swallowed:
`GitHubCliUnavailableError` — "GitHub CLI (`gh`) is required but not available on PATH.";
`GitHubCliAuthenticationError` — "GitHub CLI is not authenticated. Run `gh auth login` and
retry."; `GitHubCliRateLimitError` — "GitHub API rate limit exceeded. Run `gh api
rate_limit` to inspect the quota and reset time."; `GitHubPullRequestNotFoundError`;
`GitHubCliCommandError`. `DEFAULT_TIMEOUT_MS = 30_000`. Viewer identity is cached, with the
comment *"Who is signed in moves on the timescale of `gh auth login`, not of a page visit."*

### The PR pane — `apps/web/src/components/pullRequest/` (45 files)

- **List**: `PullRequestRow.tsx`, `PullRequestListFilters.tsx` (16 KB: state, author,
  involvement), `PullRequestListEmptyState.tsx`, `PullRequestGhosts.tsx` (skeletons),
  `PullRequestsUnavailableState.tsx` (shown when `gh` is missing or unauthenticated),
  logic in `pullRequestList.logic.ts` (34 KB).
- **Detail**, three tabs: `PullRequestSummaryTab.tsx` (39 KB — description, reactions,
  reviewer picker), `PullRequestCodeTab.tsx` (57 KB — the *same* `CodeViewItem` /
  `DiffLineAnnotation` / `SelectedLineRange` machinery as §1, so PR review comments and
  local diff comments share one code path), `PullRequestTimelineTab.tsx` (21 KB).
- **Review**: `PullRequestReviewBar.tsx`, `PullRequestReviewAnnotation.tsx`,
  `PullRequestReviewerPicker.tsx`, `pullRequestReviewStore.ts`,
  `PullRequestChecksPopover.tsx` + `pullRequestChecks.ts`, `PullRequestReactions.tsx`,
  `PullRequestMarkdownEditor.tsx`, `PullRequestThreadDialog.tsx` (start a chat thread from
  a PR).
- Contract `packages/contracts/src/pullRequest.ts`; PR-template detection
  `sourceControl/PrTemplateDetection.ts`; `web/src/pullRequestReference.ts` parses
  `owner/repo#123` and PR URLs.

### The pane container (worth copying on its own)

`apps/web/src/rightPanelStore.ts` is a small zustand+persist store that makes every
right-hand surface a tab:

```ts
RIGHT_PANEL_KINDS = ["diff","files","file","preview","terminal","pull-request","agents"];

type RightPanelSurface =
  | { id: `browser:${string}`; kind: "preview"; resourceId: string }
  | { id: "browser:new"; kind: "preview"; resourceId: null }
  | { id: `terminal:${string}`; kind: "terminal"; resourceId: string;
      terminalIds: string[]; activeTerminalId: string;
      splitDirection?: "horizontal" | "vertical" }
  | { id: "diff";  kind: "diff" }
  | { id: "files"; kind: "files" }
  | { id: `file:${string}`; kind: "file"; relativePath: string;
      revealLine: number | null; revealRequestId: number }
  | { id: `pull-request:${string}`; kind: "pull-request";
      environmentId?: string; projectId: string; repository: string; number: number }
  | { id: "agents"; kind: "agents" };

interface ThreadRightPanelState { isOpen: boolean; activeSurfaceId: string|null;
                                  surfaces: RightPanelSurface[] }
// byThreadKey: Record<string, ThreadRightPanelState>
```

*"This is intentionally a shallow workspace model: it owns an ordered set of surface
descriptors and the active surface, while each feature continues to own its durable
resource state."* Storage key `t3code:right-panel-state:v2`, version 11, with a migration
log in comments. Disabled tabs carry a one-line reason
(`SURFACE_DISABLED_REASONS`), e.g. *"Diff is only available for server threads in Git
repositories."*

---

## 4. `@file` tagging in the composer

The editor is **Lexical** (`lexical` + `@lexical/react` `^0.41.0`, **MIT**, Meta) in
`components/ComposerPromptEditor.tsx` (1 844 lines).

### Trigger detection — `packages/shared/src/composerTrigger.ts` (self-contained, copy it)

```ts
export function detectComposerTrigger(
  text: string, cursorInput: number, isWhitespaceChar?: (c: string) => boolean,
): { kind: "path"|"slash-command"|"slash-model"|"skill";
     query: string; rangeStart: number; rangeEnd: number } | null
```

Rules: `/` only counts at a **line start** (`/^\/(\S*)$/` against the line prefix; `/model`
is split out as its own kind); `$` and `@` count at any **token start**, where a token runs
back to the previous whitespace. The `isWhitespaceChar` override exists so a caller can
treat an inline placeholder as a boundary — the web composer passes one that also treats
`\uFFFC` (the terminal-context chip) as whitespace.

Serialisers in the same file, with *verified* test expectations:

```ts
serializeComposerMentionPath("src/index.ts")        // "src/index.ts"
serializeComposerMentionPath("docs/My File.md")     // '"docs/My File.md"'
serializeComposerMentionPath('docs/My "File".md')   // '"docs/My \\"File\\".md"'

serializeComposerFileLink("path/to/package.json")   // "[package.json](path/to/package.json)"
serializeComposerFileLink("docs/My File (draft).md")// "[My File (draft).md](docs/My%20File%20%28draft%29.md)"
serializeComposerFileLink("C:\\repo\\src\\index.ts")// "[index.ts](C:%5Crepo%5Csrc%5Cindex.ts)"
serializeComposerFileLink("@scope/package.json")    // "[package.json](@scope/package.json)"
```

`encodeMarkdownLinkDestination` is `encodeURI` plus `( ) # ? \` → percent form.
`replaceTextRange(text, start, end, replacement)` returns `{ text, cursor }`.

### Token grammar — `packages/shared/src/composerInlineTokens.ts`

```ts
const SKILL_TOKEN_REGEX     = /(^|\s)\$([a-zA-Z][a-zA-Z0-9:_-]*)(?=\s)/g;
const MENTION_TOKEN_REGEX   = /(^|\s)@(?:"((?:\\.|[^"\\])*)"|([^\s@"]+))(?=\s)/g;
const FILE_LINK_TOKEN_REGEX = /(^|\s)\[((?:\\.|[^\]\\]){0,512})\]\(([^)\s]+)\)(?=\s)/g;
```

Three surface syntaxes for one concept: `@path`, `@"path with spaces"`, and the canonical
`[basename](encoded/path)` that autocomplete emits. Two documented edge cases:

- The label body is bounded to 512 chars: *"Unbounded, every whitespace in the composer is a
  candidate start: the engine scans the rest of the text for a closing `]`, fails, and
  rescans from the next whitespace — quadratic on input like `" [[[[[…"`."* A file link is
  only accepted when `label === basename(path)` and the destination has no external URI
  scheme (Windows drive letters excepted).
- `SCOPED_PACKAGE_REFERENCE_REGEX = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(?:\/[^\s@"]+)*$/`
  rejects bare `@scope/package` prose so `@t3tools/contracts` is not a file mention. A
  quoted mention bypasses it.

`collectComposerInlineTokens(text, { preserveTrailingFrom? })` →
`{ type: "mention"|"skill"; value; source; start; end }[]`.
`apps/web/src/composer-editor-mentions.ts` splits a prompt into segments:

```ts
type ComposerPromptSegment =
  | { type: "text"; text: string }
  | { type: "mention"; path: string; source: string }
  | { type: "skill"; name: string }
  | { type: "terminal-context"; context: TerminalContextDraft | null };
```

A terminal selection occupies **one sentinel character**
(`INLINE_TERMINAL_CONTEXT_PLACEHOLDER = "\uFFFC"`, `lib/terminalContext.ts`), so offsets
stay simple. `composer-logic.ts` then maintains two cursor spaces —
`expandCollapsedComposerCursor` / the collapsed inverse — because a chip is 1 char to the
user and N chars on the wire.

### Candidate indexing

RPC `projects.searchEntries` (`WS_METHODS.projectsSearchEntries`, handled at
`apps/server/src/ws.ts:1952`). Contract (`packages/contracts/src/project.ts:17`):

```ts
ProjectSearchEntriesInput  = { cwd, query /* trimmed, ≤256 */, limit,
                               kind?: "file"|"directory", imageOnly?: boolean }
ProjectSearchEntriesResult = { entries: { path, kind }[], truncated: boolean }
```

with the comment *"An empty query is a bounded browse: the index returns frecency-ordered
entries, which the file picker uses for its initial results."*

The index is `apps/server/src/workspace/WorkspaceSearchIndex.ts` (566 lines) over
**`@ff-labs/fff-node` 0.9.4** — a Rust fuzzy file finder with Node bindings
(<https://github.com/dmtrKovalenko/fff>, **MIT**, Windows supported, prebuilt binaries;
locally patched at `patches/@ff-labs__fff-node@0.9.4.patch`):

```ts
FileFinder.create({
  basePath: cwd,
  disableMmapCache: true,
  disableContentIndexing: variant !== "content",  // path-only consumers stay lightweight
  aiMode: false,
  enableFsRootScanning: true,
  enableHomeDirScanning: true,
})
await finder.waitForIndexReady(15_000)
```

Budgets: `WORKSPACE_INDEX_MAX_ENTRIES = 25_000`, page size `MAX + 2`, scan timeout 15 s,
`WORKSPACE_INDEX_IDLE_TTL = 15 minutes` (a keyed `LayerMap`, so a cold workspace is torn
down), `CONTENT_SEARCH_TIME_BUDGET_MS = 250`, `CONTENT_SEARCH_MAX_MATCHES_PER_FILE = 100`.
Errors: `WorkspaceSearchIndexCreateFailed`, `…ScanTimedOut`, `…SearchFailed`,
`…RefreshFailed`, `…DestroyFailed`. Gitignored files are excluded (asserted by a server
test). Sibling `projects.searchContents` does grep with
`{ caseSensitive, wholeWord, useRegex }` → `ProjectContentMatch { path, lineNumber,
lineContent, matchRanges: {start,end}[] }`.

Client: `lib/composerPathSearchState.ts` → `useComposerPathSearch(target)` →
`{ entries: {path,kind}[], error, isPending }`. Drag-and-drop:
`chat/workspaceFileDrop.ts` + `chat/composerMentionDrag.ts`. Rendered chip:
`chat/FileTagChip.tsx`.

---

## 5. Slash commands and skills

`components/chat/ComposerCommandMenu.tsx` (224 lines) is **one menu for three triggers**
(`@` path, `/` command, `$` skill):

```ts
export type ComposerCommandItem =
  | { id; type: "path"; path; pathKind: "file"|"directory"; label; description }
  | { id; type: "slash-command"; command: "model"|"plan"|"default"; label; description }
  | { id; type: "provider-slash-command"; provider: ProviderDriverKind;
      command: ServerProviderSlashCommand; label; description }
  | { id; type: "skill"; provider: ProviderDriverKind;
      skill: ServerProviderSkill; label; description };
```

Three command sources: **built-ins** (`ComposerSlashCommand = "model" | "plan" |
"default"`), **provider-declared slash commands**, and **skills**. Selecting a built-in
consumes the text and opens a picker or flips interaction mode; selecting a provider
command inserts `` `/${name} ` ``; selecting a path inserts
`` `${serializeComposerFileLink(path)} ` `` — all via `applyPromptReplacement(rangeStart,
rangeEnd, replacement, { expectedText })`, an optimistic-concurrency guard so a stale menu
selection cannot clobber text typed since.

Ranking — `chat/composerSlashCommandSearch.ts` over `@t3tools/shared/searchRanking`
(`normalizeSearchQuery(query, { trimLeadingPattern: /^\/+/ })`, `scoreQueryMatch`,
`insertRankedSearchResult`). Lower score wins:

```ts
scoreQueryMatch({ value: commandName, query,
  exactBase: 0, prefixBase: 2, boundaryBase: 4, includesBase: 6, fuzzyBase: 100,
  boundaryMarkers: ["-", "_", "/"] })
scoreQueryMatch({ value: description, query,
  exactBase: 20, prefixBase: 22, boundaryBase: 24, includesBase: 26 })
```

A name match always beats a description match; fuzzy is a distant last. Ties break on
`"0\0<command>"` / `"1\0<name>\0<provider>"` / `"2\0<skill>\0<provider>"`, so built-ins
outrank provider commands outrank skills. Typing `skill` or `skill:` lists every skill.

### Skill discovery

```ts
ServerProviderSkill = { name, description?, path, scope?, enabled: boolean,
                        displayName?, shortDescription? }   // contracts/src/server.ts:88
```

`apps/server/src/provider/Drivers/ClaudeSkills.ts` scans the filesystem. Its header is the
spec:

> Claude Code loads skills from `<config dir>/skills` (user scope), then `<cwd>/.agents/skills`
> and `<cwd>/.claude/skills` (project scope), one directory per skill with a `SKILL.md`
> carrying YAML frontmatter. Later roots win on name collisions, so precedence is user,
> `.agents`, then `.claude`. The Agent SDK init handshake surfaces skills only as slash
> commands without their filesystem paths, so the provider snapshot scans the same
> locations directly…

Frontmatter: `/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/` → `yaml.parse` → a tagged union
`{kind:"missing"} | {kind:"malformed"} | {kind:"parsed"; name?; description?}`. Discovery
is best-effort: unreadable roots and malformed entries are skipped, never fatal. Config-dir
precedence is instance `homePath` → `CLAUDE_CONFIG_DIR` from the env (**never
tilde-expanded**, because env vars reach the subprocess verbatim) → `~/.claude`.
`GrokSkills.ts` mirrors it; OpenCode asks its SDK (`app.skills()`).

Presentation: `@t3tools/client-runtime/providerSkills` gives
`formatProviderSkillDisplayName`, `resolveProviderSkillSourceKind`,
`getProviderSlashCommandsForSlashMenu`, `getProviderSkillsForSlashMenu`; the source kind
renders as a badge (`FolderIcon` project, `UserRoundIcon` user, `PackageIcon` bundled,
`BlocksIcon` plugin). Fuzzy scorer: `apps/web/src/providerSkillSearch.ts`. Inline rendering
of a used skill in the transcript: `chat/SkillInlineText.tsx`.

---

## 6. Subagents in the timeline

Two layers: a canonical **item type** on the wire, and a derived **panel model** on the
client.

`packages/contracts/src/providerRuntime.ts:105`:

```ts
TOOL_LIFECYCLE_ITEM_TYPES = ["command_execution","file_change","mcp_tool_call",
  "dynamic_tool_call","collab_agent_tool_call","web_search","image_view"];
CanonicalItemType = ["user_message","assistant_message","reasoning","plan",
  ...TOOL_LIFECYCLE_ITEM_TYPES,"review_entered","review_exited",
  "context_compaction","error","unknown"];
```

Adapters map native events onto these (`ClaudeAdapter.ts:724/732`, `CodexAdapter.ts:232` —
`if (type.includes("collab")) return "collab_agent_tool_call"`, `OpenCodeAdapter.ts:441`).

Timeline rendering (`chat/MessagesTimeline.tsx:2245`, logic mirrored in
`MessagesTimeline.logic.ts:407` and `client-runtime/work-log/presentation.ts:181`):

```ts
switch (workEntry.itemType) {
  case "mcp_tool_call":         return "wrench";
  case "dynamic_tool_call":     return "hammer";
  case "collab_agent_tool_call":return "bot";
}
// Subagent lifecycle rows (grouped by taskId) get agent identity chrome.
if (workEntry.taskId) return "bot";
```

Grouping: `if (entry.itemType === "collab_agent_tool_call" || entry.taskId) return "agent-tool";`
Consecutive tool rows collapse into a group whose summary kind is `"mixed"` unless every
member agrees; group identity is `tool:${turnId ?? "no-turn"}:${toolCallId}`.

The transcript renders **no roster** — only an `AgentSpawnCtaRow`:

> A1 spawn CTA: one anchored row per workflow run (or per-turn direct-spawn batch). Live
> status is derived from the shared agent panel model at render time — the row itself never
> re-renders a roster; the Agents panel is the only roster. Freezes to past tense when every
> member settles. Static dot, no animation.

The roster is `components/AgentsPanel.tsx` (583 lines) over
`packages/client-runtime/src/state/subagentRuntime.ts` (941 lines):

```ts
type RuntimeSubagentStatus = "pending"|"running"|"waiting"|"idle"
                           | "completed"|"failed"|"cancelled"|"interrupted";

interface RuntimeSubagent {
  id: string; kind: "subagent"|"workflow"|"workflow_agent";
  title: string; role: string|null; model: string|null; effort: string|null;
  status: RuntimeSubagentStatus; activationCount: number;
  usage: { totalTokens; inputTokens?; cachedInputTokens?; outputTokens?;
           reasoningOutputTokens?; toolUses?; durationMs? } | null;
  progress: string|null; lastToolName: string|null;
  result: string|null; error: string|null; outputFile: string|null;
  parentAgentId: string|null; agentIndex: number|null;
  phaseIndex: number|null; phaseTitle: string|null; attempt: number|null;
  workflowName: string|null; phases: { index: number; title: string }[];
  runHandles: { runId?; scriptPath?; transcriptDir?; sessionUrl? } | null;
  recentActivity: { at: string; summary: string }[];
  firstSeenAt: string; startedAt: string|null; completedAt: string|null; updatedAt: string;
}

interface AgentPanelModel {
  workflows: { workflow: RuntimeSubagent;
               phases: { index; title; members; state: "pending"|"running"|"done";
                         activeCount; settledCount }[];
               unphasedMembers: RuntimeSubagent[] }[];
  directAgents: RuntimeSubagent[];
  runningCount; waitingCount; idleCount; settledCount; totalTokens;
  hasAgents: boolean; liveCount: number;
}
```

Budgets: `RECENT_ACTIVITY_LIMIT = 6`, `SUMMARY_CHAR_LIMIT = 180`, `ROSTER_LIMIT = 100`.
`isTerminalSubagentStatus` = completed/failed/cancelled/interrupted;
`isActiveSubagentStatus` = pending/running/waiting — *"Active = the user may still need to
care while it runs. Idle is settled-ish but resumable; waiting counts as active because it
needs the user."*

Four hard-won rules, all *verified* comments:

1. **Classify once, server-side.** `isBackgroundTaskActivity(payload)` is just
   `payload.agentKind !== "agent"`: *"Classification happens exactly once, server-side at
   ingestion (`classifyTaskAgentKind` → the persisted `agentKind` stamp); the client only
   reads it. Rows without a stamp … are background by definition."*
2. **Never merge two sources.** `deriveAgentPanelModel({ agents, v2Projection })`: *"the
   orchestration-v2 subagent projection … wins outright — the two sources are never merged
   (duplicate-agents failure mode)."*
3. **The coordinator is authoritative for liveness**, because dynamic spawns can leave every
   known member momentarily settled mid-run — called *"the 'completed' lie from live
   testing"*.
4. **Count coordinator tokens only when it has no members**, because some providers
   aggregate member usage upward.

---

## 7. Permissions and approvals

### Modes (`packages/contracts/src/orchestration.ts`)

```ts
RuntimeMode = ["approval-required","auto-accept-edits","auto","full-access"];
DEFAULT_RUNTIME_MODE = "full-access";
ProviderInteractionMode = ["default","plan"];
ProviderApprovalPolicy  = ["untrusted","on-failure","on-request","never"];
ProviderSandboxMode     = ["read-only","workspace-write","danger-full-access"];
```

`RuntimeMode` is T3's own four-step ladder, stored **per thread and per session**
(`OrchestrationThread.runtimeMode`, `OrchestrationSession.runtimeMode`,
`ThreadCreateCommand.runtimeMode`); there is **no global setting**. UI labels
(`chat/ChatComposer.tsx:337`):

| value | label | description | icon |
| --- | --- | --- | --- |
| `approval-required` | Supervised | Ask before commands and file changes. | `LockIcon` |
| `auto-accept-edits` | Auto-accept edits | Auto-approve edits, ask before other actions. | `PenLineIcon` |
| `auto` | Auto | Supported providers approve routine actions; others still ask. | `SparklesIcon` |
| `full-access` | Full access | Allow commands and edits without prompts. | `LockOpenIcon` |

The mode is translated per provider at session start. **Codex**
(`provider/Layers/CodexSessionRuntime.ts:499`):

```ts
"approval-required" → { approvalPolicy:"untrusted",  sandbox:"read-only",          approvalsReviewer:"user" }
"auto-accept-edits" → { approvalPolicy:"on-request", sandbox:"workspace-write",    approvalsReviewer:"user" }
"auto"              → { approvalPolicy:"on-request", sandbox:"workspace-write",    approvalsReviewer:"auto_review" }
"full-access"       → { approvalPolicy:"never",      sandbox:"danger-full-access", approvalsReviewer:"user" }
// per-turn sandbox: readOnly | workspaceWrite | workspaceWrite | dangerFullAccess
```

**Claude** (`provider/Layers/ClaudeAdapter.ts:4268`):

```ts
const runtimeModeToPermission: Record<string, PermissionMode> = {
  "auto-accept-edits": "acceptEdits",
  auto: "auto",
  "full-access": "bypassPermissions",
};
// "approval-required" is absent → permissionMode undefined → the CLI's default (ask)
```

A small related grant: the attachments directory is added to `additionalDirectories` so the
agent can read pasted images without a prompt — *"It is a leaf directory holding only
attachment files; siblings like secrets/ and state.sqlite stay ungranted."*

### Requests and decisions

```ts
ProviderRequestKind      = ["command","file-read","file-change","mcp-elicitation"];
ProviderApprovalDecision = ["accept","acceptForSession","acceptAlways","decline","cancel"];
ProviderApprovalOption   = { decision: ProviderApprovalDecision; label: string };
CanonicalRequestType     = ["command_execution_approval","file_read_approval",
  "file_change_approval","apply_patch_approval","exec_command_approval",
  "mcp_elicitation_approval","tool_user_input","dynamic_tool_call",
  "auth_tokens_refresh","unknown"];
```

Command: `ThreadApprovalRespondCommand { type:"thread.approval.respond", threadId,
requestId, decision }`. Events: `request.opened` / `request.resolved`,
`user-input.requested` / `user-input.resolved`, `"thread.approval-response-requested"` with
payload `{ requestId, decision }`. The thread projection carries
`hasPendingApprovals: boolean` and `ProjectionPendingApprovalStatus = ["pending","resolved"]`
with a nullable decision.

### UI — approvals live in the composer, not the transcript

*Verified*: `ComposerPendingApprovalPanel` and `ComposerPendingApprovalActions` are
imported **only** by `chat/ChatComposer.tsx`. There is no approval row in
`MessagesTimeline.tsx` and no approval branch in the work-log presentation. Approvals are
never a modal either.

- `chat/ComposerPendingApprovalPanel.tsx` — an ARIA `role="group"` labelled by kind
  ("Command approval" / "File read approval" / "File change approval" / "App access
  approval"), an optional `appName` chip, the `detail` in a scrollable focusable `<code>`
  block (`max-h-20`, `tabIndex={0}`), and a `1/N` counter when several are queued.
- `chat/ComposerPendingApprovalActions.tsx` — buttons from the provider's `options`, else:

  ```ts
  const DEFAULT_APPROVAL_OPTIONS = [
    { decision: "cancel",           label: "Cancel" },
    { decision: "decline",          label: "Decline" },
    { decision: "acceptForSession", label: "Always allow this session" },
    { decision: "accept",           label: "Approve" },
  ];
  ```

  Destructive styling on `decline`, emphasis on `accept`, all disabled while `isResponding`.
- `PendingApproval` (`apps/web/src/session-logic.ts:120`) =
  `{ requestId, requestKind, createdAt, detail?, appName?, options? }`. Sibling
  `PendingUserInput { requestId, createdAt, questions }` →
  `ComposerPendingUserInputPanel.tsx`.
- The composer footer is a **stack** of pending contexts sharing one banner surface:
  `ComposerBannerStack.tsx`, `ComposerPendingReviewComments.tsx`,
  `ComposerPendingTerminalContexts.tsx`, `ComposerPendingElementContexts.tsx`,
  `ComposerPreviewAnnotationCards.tsx`.

Consequence: one queue, always visible, answered without leaving the composer, and the
decision vocabulary is provider-supplied so "Always allow" only appears when a provider
means it.

---

## Recommendation for Hearthscale

- **Diff viewer: adopt `@pierre/diffs` (Apache-2.0) and port T3's three-file wrapper.**
  Copy `StyledDiffCodeView.tsx` (single styled adapter + a lint rule banning direct
  imports), `lib/diffRendering.ts` (`getRenderablePatch`, `getDiffLineStat`, FNV cache key)
  and `DiffWorkerPoolProvider.tsx`; restyle by rewriting the `unsafeCSS` block against
  Hearthscale tokens and keep `itemMetrics.paddingBottom: 8`. This is the largest single win
  here — it removes the need to build a virtualised, Shiki-highlighted, split/unified,
  annotatable diff at all.
- **Terminal: copy the contract, not the renderer.** Take `PtyAdapter`, client-chosen
  terminal ids, the eight-variant `TerminalEvent` union, snapshot-then-stream attach, the
  5 000-line history cap and the `spawn-helper` chmod fix — but drive the front end with
  `@xterm/xterm` (MIT) rather than Ghostty-wasm, which costs a Zig toolchain, a vendored ABI
  pin and a Canvas renderer. `native/libghostty-vt` is MIT if fidelity later becomes a
  differentiator.
- **Pull requests: shell out to `gh`.** Copy the argv lists verbatim (`pr create
  --body-file`, `pr list --limit N+1` to detect truncation, `pr view --json <fields>`,
  `api graphql --input -`) and the five tagged errors with their user-facing sentences.
  Ship GitHub only; the registry shape shows how a second provider is added later without
  touching the pane.
- **Panes: copy `rightPanelStore.ts` first.** A per-thread ordered list of typed surface
  descriptors, persisted with a version number and a one-line disabled reason per kind, is
  ~150 lines and makes diff, terminal, files and PR panes the same feature.
- **`@file` tagging: copy `composerTrigger.ts` and `composerInlineTokens.ts` whole.** They
  are dependency-free, fully tested modules, and the 512-char bound plus the scoped-package
  guard are bugs you would otherwise rediscover. Back the picker with `@ff-labs/fff-node`
  (MIT, Rust, Windows, frecency and gitignore built in) behind
  `searchEntries({cwd, query, limit, kind?})` → `{entries:{path,kind}[], truncated}`, and
  reuse the budgets: 25 000 entries, 15 s scan timeout, 15 min idle TTL, empty query =
  frecency browse.
- **Slash commands: one menu, three triggers (`@` file, `/` command, `$` skill), one item
  union, one ranking function**, with `applyPromptReplacement(..., { expectedText })` so a
  stale selection cannot clobber newer typing. Discover skills by scanning `SKILL.md`
  frontmatter across user-then-project roots, best-effort, never fatal.
- **Subagents: derive a panel model; put one CTA row in the transcript and the roster in a
  pane.** Copy `RuntimeSubagent` / `AgentPanelModel` and the four rules: classify once
  server-side, never merge two projections, trust the coordinator for liveness, count
  coordinator tokens only when it has no members.
- **Approvals: a queue in the composer footer, never a modal, never a transcript row.**
  Adopt `ProviderApprovalDecision` with provider-supplied labels, T3's four defaults, the
  `1/N` counter, and a per-thread four-step mode ladder translated per provider at session
  start.

## Open questions

1. Is a **beta** dependency (`@pierre/diffs` `1.3.0-beta.10`, already carrying a local
   patch in T3) acceptable for launch, or must the diff viewer be something we own outright?
2. Do we ship a terminal at launch at all? If yes, is `@xterm/xterm` acceptable, or does
   the product want Ghostty-grade fidelity from day one?
3. Do we require the user to install and authenticate the **GitHub CLI**, or must
   Hearthscale carry its own GitHub OAuth app and token storage? `gh` is far cheaper and
   inherits existing auth, but it is a hard external dependency and weaker on Windows
   machines without winget.
4. Which providers must the slash-command and skill menus cover at launch, and is `$` the
   right key for skills in Hearthscale, or should skills share `/`?
5. What is the **default approval mode**? T3 ships `full-access`; that is a product and
   liability decision, not an engineering one.
6. Is a native dependency (`@ff-labs/fff-node`, prebuilt Rust binaries per platform,
   alongside `node-pty`) acceptable in the packaged app, or must file search be pure JS?
7. Do diff comments attach to the composer draft (T3's model, which needs no server round
   trip) or become first-class persisted review objects?
