# 04 — Ash: the chat agent and its harness

## State against the code — 2026-09-21

Built: every slice. Against D-a, `Shell.tsx` prefers the app id `ash` in the
`hearthscale://prompt` handler, and the transcript has no row for the `find`
core tool. `ctx.files.read` is built (the readers slice, `8fe25173`) and
`packages/harness` and `packages/protocol` are gone, so both Deferred rows are
done. Slice 7's `NATIVE_VIEW_EXTS` is `.svg` and `.png`, as D-g decides. In
full in [`NOT-BUILT.md`](NOT-BUILT.md), "The register against the tree — 2026-09-21".

Plan date: 2026-09-05, revised 2026-09-06. Repository
`C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale`, branch `feat/greenfield`, HEAD
`0002c8d`. Every decision below was taken on 2026-09-05, or on 2026-09-06 where the text
says so, and each is stated by its title; this plan allocates no decision numbers in any
other document. Bare `§` references name sections of `docs/archive/PLATFORM.md`, and the
references D4, D5, D8, D11, D12 and D17 name decisions of `docs/archive/DESKTOP.md`. Both
documents were archived on 2026-09-06 and bind nothing; they are cited for the record.
The D-a to D-j letters below are this plan's own sections and allocate no decision number
anywhere. Nothing in it waits on an answer. The statements in the older documents
that it makes false are listed under "What the older documents say that this plan
supersedes".

---

## The ask

> rename chat to "ash" and make it the default product, make it adapt to the model it is using, loads more tools when more context is available, so it gets more powerful automatically

> harness/chat improvements, support tagging files when operating inside a workspace folder

> slash commands for skills

> part of different harness level when higher param models are used: artifacts, ai powered artifacts, inline visualizations (all from claude) I guess all of these would be connectors which Ash would unlock when higher tier models are available

> subagent view in sidebar

Bullet 4 is answered differently from the way it is written, and the difference was
accepted on 2026-09-05: **artifacts and inline visualisations are not gated on the
model**, because neither costs a tool definition and both render on a
4-billion-parameter model. They work the way Claude's do — the same functions — and the
interactive half is Ash's own capability, published as a connector any other app may
attach. D-b, D-f, D-g and D-h say how.

Bullet 1's "make it the default product" is answered differently too, and the difference
was Simon's own on 2026-09-05: Ash is not shipped enabled and nothing in the product
prefers it by id. It stays the default in the only sense that survives — it is the app
onboarding installs first, the first app entry in the registry seed, and the only app a
fresh machine has — and D-a says how.

---

## Where we stand

Sources: `_research/codebase-providers-agent.md`, `_research/codebase-desktop-shell.md`,
`_research/codebase-canon-digest.md`, `_research/codebase-apps-connectors-scheduler.md`,
`_research/codebase-design-system.md`, `_research/ext-artifacts-tiers.md`,
`_research/ext-t3-coding-surfaces.md`, plus the files named below, read on 2026-09-05.

### The app that would become Ash

`bundled/chat/app.json` is `id: "chat"`, `name: "Chat"`, `version: "0.6.0"`,
`agent.name: "Hearthscale"`, `sessions: "many"`, `projects: true`,
`uses: ["tools.file", "tools.image", "exec", "roots"]`,
`contributes.main.kind: "core-session"`, `corePanels: ["browser", "files"]`,
`recommends: ["browser"]`, and
`disclosures.pathsOutsideDataRoot: ["~", "~/Hearthscale/Chat"]`.

`bundled/chat/backend.js` holds one persona layer, verbatim:

> You are Hearthscale, a private assistant that runs entirely on this computer. You may read the user's files silently; every mutating action asks the user first. Use the tools when they help. Be concise and direct.

The last sentence of the first line is false when the session runs on a cloud model
(`codebase-providers-agent.md` finding 15).

The same file carries a **literal that the rename breaks**:
`backend.js:24` is `roots.find((root) => root.label.includes('~/Hearthscale/Chat'))`.
It is the only way the backend finds the workspace root, and `shellRef` — and with it
`bash` — is `null` when it misses. `home` then falls to `roots[0]`, which may be the
workspace itself.

The backend also calls `a.tools.connectors()`, which sets `agentSpec.connectors` in
`packages/platform/host/app-host.cjs:156-158`; nothing in `packages/platform/src` reads
it, because `apps.ts:765` appends `connectors.toolsFor(id)` unconditionally. Separately,
`ctx.connectors.tools()` **is** live end to end (`app-sdk/src/index.ts:229-232`,
`app-host.cjs:232-233`, `apps.ts:954-955`) and returns connector tool names to the app.
No bundled app calls it.

The id `chat` is hard-coded in five places: `boot.ts:283-287` auto-enables `chat` once,
`POST /session` defaults `body.app ?? 'chat'` (`server.ts:322`), `Shell.tsx:124` starts
`selAppId` at `'chat'`, `Shell.tsx:314` selects the first `chat` session after a
reconnect, and `Shell.tsx:358` draws the brand `Mark` for `chat` and `PlugGlyph` for
every other app. `installBundledApps` (`boot.ts:453`, called at `:278`) copies every
folder under `bundled/` into `<data>/apps/`, so `bundled/chat` and `bundled/browser` are
installed by the platform itself.

**An app cannot bring its own mark today.** `contributes.main.icon`
(`packages/contract/src/app.ts:49`) and `AppManifest.icon` (`:139`) are declared and read
nowhere in the workspace — which is why `Shell.tsx:358` tests an id instead of reading a
manifest. The serving half is half-built with it: `GET /app/:id/ui/*` admits `ui.js`,
`ui.css`, `icon.svg` and `assets/` and nothing else (`server.ts:1128`), and
`hearthscale pack` copies `icon.svg` alone into the artifact
(`apps/hearthp/src/cli.ts:85-86`), so an app that ships a PNG ships a file no route
serves and no archive carries.

`hearthscale dev [dir]` dev-links an app folder into the running daemon and re-links it
when the folder changes (`apps/hearthp/src/cli.ts:7`, `:149`), so an app is built and
verified from its own checkout without the marketplace.

The id is immutable and equals the folder name (`PLATFORM.md` §7.2), and it namespaces
every contributed id (§2 rule 8). D5 keys the workspace folder on the app **name**:
`~/Hearthscale/<App name>/`. `consentedFacts` (`contract/src/app.ts:306-331`) includes
`uses:*`, `recommends:*`, `path:*` and `tool:*`, so a change to any of them puts the
installed app into `needs-review` and shows one review card. It does **not** include
`contributes.corePanels`.

### The turn, as it runs today

`runSessionTurn` (`packages/platform/src/server.ts:1649-1880`) does, per model round, in
this exact order:

```
prompt   = await agent.prompt(sessionId)                   // 1645
tools    = await agent.tools(sessionId)                    // 1646
refusal  = toolBudgetRefusal(tools, models.contextTokens)  // 1651  -> may end the turn
compacted= await maybeCompact(store, sessionId, prompt, { contextTokens, … })  // 1674
view     = await store.modelView(sessionId)                // 1682
runTurn(view, prompt, tools)
```

**The model id is read at `view.model` only after the prompt and the tool set are
built.** Nothing in that path knows which model the session uses when it decides what
the model may hold. `maybeCompact` runs **before** `store.modelView`, because compaction
appends an entry the view must include, and it takes `contextTokens` too.

`toolBudgetRefusal` (`server.ts:1956-1988`) is the only existing per-model gate:
`TOOL_BUDGET_FRACTION = 0.25` of `models.contextTokens`, cost measured as
`Math.ceil(JSON.stringify(t.definition).length / 4)`, already grouped **per connector**
in the refusal text. Over budget, the turn is refused with `assistant { stop: 'refused' }`
and a `notify` frame. Its text ends "Narrow with a.tools.connector(slot, { include, max })"
— a method that exists in no SDK and no host (`app-sdk/src/index.ts:103-119`,
`app-host.cjs:139-171`).

`models.contextTokens` comes from `InferencePlane.ensure()`
(`packages/platform/src/inference.ts:169-194`): the **first** model with `role === 'chat'`
in `hearthd`'s bundle, regardless of the session's model, with
`Number(process.env.HEARTHSCALE_CTX) || chat.contextLength` (184). The knob's own comment
says it "shrinks the window so compaction can be exercised by hand". `apps.ts:745` falls
back to a hard-coded `16_384` when the plane is unreachable; `Shell.tsx:531` falls back to
`16384` too; `ChatView.tsx:1554-1555` estimates the ring with
`JSON.stringify(messages).length / 4`.

`ModelInfo` (`packages/contract/src/control.ts:32-46`) publishes `toolCallFormat:
'native' | 'generic' | 'none'`, `contextLength: number` and `location?: 'cloud'`, and
`grep toolCallFormat` across the workspace finds **only the two type declarations**.
Nothing reads any of them. In the same file `TierBundle.tier: string` is commented
`e.g. "top" | "mid" — the curated hardware tiers from the vision doc`, and §14 lists
"Reference machines and tier-bundle contents" as open, so the noun _tier_ is taken.

`hearthd` publishes every provider-proxied model with **`context_length: 0`**
(`apps/inference/hearthd/src/server.rs:87-96`: `role: "cloud"`,
`tool_call_format: "native"`, `context_length: 0`, `location: Some("cloud")`).

`AgentInstance` (`packages/agent/src/types.ts:88-97`) is `{ id, prompt(sessionId),
tools(sessionId) }`, with the comment "Prompt and tool set are resolved at the turn
boundary and never mid-stream, so a capability granted mid-session needs no reload."
That comment is the seam the harness belongs on. There is **no accessor for the skills
list**: it exists only inside the prompt closure in `apps.ts` (`host.skills` plus
`this.userSkills`).

`AgentSpec` carries `defaultPanel` and `compactionKeep`; neither is read anywhere in
`packages/platform/src`.

### Tools, skills and attachments

Core tools implemented in `packages/agent/src/tools/`: `read` (`files.ts:122-200`),
`write` (202-227), `edit` (229-267), `bash` (`shell.ts:208-252`), `create_image`
(`image.ts:10-35`). **`find` is in `CORE_TOOL_NAMES` (`contract/src/app.ts:16`) and in
§2's tool-budget sentence, and has no implementation.** Under code principle 2 that is
a defect, not a gap.

`write` and `edit` return a **string** — `Wrote <n> bytes to <target>`,
`Applied <n> edits to <target>` — after `confine(root, path, roots)`. Neither calls
`run.file`. `ToolRun.file` (`types.ts:38-41`) is documented "Writes one artifact into the
session's `files/`… A tool never names a path for its output", and the loop
(`loop.ts:213-226, 249`) fills `ToolResultEntry.files[]` from it alone. Its only callers
are `create_image` (`image.ts:31`), connector spill (`connectors.ts:744`) and
`apps.ts:1313`. **So `files[]` never names a document the agent wrote**, and
`GET /session/:id/file/:name` serves only the session's `files/` folder.

Connector tools arrive as `<connectorId>_<tool>`, `origin: 'connector'`,
`outbound: true`, descriptions clamped to 400 characters, `parameters` taken from the
server's own `inputSchema` (`connectors.ts:692-762`). `consent.ts:170` runs every attached
connector tool silently, `by: 'grant'`, per D11.

`bundled/browser/app.json` declares **19 tools** whose descriptions total **3,215
characters** — roughly 800 tokens of description alone before parameter schemas, against
a budget of `0.25 × 16,384 = 4,096` tokens on the shipped chat model. The browser fits
today, and the harness must not take that away.

Skills: `packages/agent/src/skills.ts` scans `<dir>/<name>/SKILL.md`, reads `name` and
`description` from frontmatter, and mints an 8-hex `handle` per boot.
`SkillIndexEntry` is `{ name, description, handle, path }` (`skills.ts:12-19`) — there is
**no source field**. `prompt.ts` budgets the index at `SKILLS_BUDGET = 0.01` of the window
and writes `- <name>: <description> (instructions: read file:<handle>)`. The body arrives
only when the model calls `read file:<handle>`. **A skill therefore needs the `read`
tool.** Sources are `<data>/skills/`, each enabled app's `skills/`, and
`a.skills.fromFolder`. There is **no `/skill` route in `packages/platform/src` and no
skills client in `apps/desktop/src/renderer/src/api.ts`**
(`codebase-desktop-shell.md` §11 item 8).

Attachments: `POST /session/:id/message { text, attach: string[], model?, expectedLeaf? }`.
`appendUserEntry` (`server.ts:1481-1520`) does **`resolve(raw)` against the daemon's own
working directory**, mints an `fs.read` grant labelled `read <path> (attached)` on the
result **with no confinement check and no `denyRead` check**, and pushes
`{ kind: 'file', handle, name, path }` into the entry's `parts`. `store.toChatMessage`
(`session/store.ts:584-617`) renders them as a leading
"Attached files, to open with the read tool:" list of `- <name> (file:<handle>)`;
`server.ts:1996` writes the **same sentence a second time** for a mid-run steer, so the
two sites must not drift. The client holds attachments in `SessionMemory.attached: string[]`
(`Shell.tsx:108-114`), fills them from the `+` menu's native dialog
(`Shell.tsx:1389-1443`, D17), and draws a chip row above the textarea
(`ChatView.tsx:1386-1430`).

The session's workspace folder is **not reachable from any client**. `sessionCwd` and
`sessionContext` (`apps.ts:207-222`) are **private** methods of the app supervisor, used
only for prompt layers and `bash`'s cwd. `apps.catalog()` returns `{ manifest, state, ui }`;
`SessionSummary` has no workspace field; only `ProjectRecord.folder` exists, so a loose
session — the default — has nothing at all.

`GET /fs/read` refuses a path inside `options.denyRead` and a path outside the granted
root set (`server.ts:1353-1372`); `GET /fs/list` refuses a `denyRead` path
(`server.ts:1311-1320`). §4.4 step 2 puts browser profile directories, credential stores
and the platform data root in that set (`deny-read.ts`), and most of them are not
dot-folders. `AppSupervisor` does not receive `denyRead` today; `boot.ts:197` computes it
and hands it to the sandbox, the consent broker and the server only.

The composer is a plain `<textarea class="hs-ta">` (`ChatView.tsx:1431-1454`) with CSS
`field-sizing: content`. **There is no `/` handling and no `@` handling anywhere in the
renderer.**

### Rendering

`ChatView.tsx:1875` is `<ReactMarkdown remarkPlugins={[remarkGfm]}>{turn.text}</ReactMarkdown>`
with **no `components` map**. `packages/ui/src/CodeBlock.tsx` exists, is documented as
"the product's only code presentation", and is not wired in. `react-markdown` and
`remark-gfm` are dependencies of `apps/desktop`, not of `packages/ui`.

**The shell renderer has no Content-Security-Policy.** `apps/desktop/src/renderer/index.html`
is eleven lines with no `<meta http-equiv>`, and the preload exposes
`window.hearthscale.token`, read directly at `RightPanel.tsx:1436-1439`. A realm is the
only surface with a computed CSP (`server.ts:1185`, `script-src 'self' 'sha256-<boot>'`,
`style-src 'self' 'unsafe-inline'`). Anything model-authored that reaches the shell
renderer as HTML is a path to that token.

`GET /ui/*` (`server.ts:1161-1178`) serves **only `.css` and `.woff2`**; every consumer
bundles the design system's JavaScript itself. A dependency added to `packages/ui` costs
nothing to a realm that never imports it.

The right panel: `PanelTab.kind` is an untyped `string` and the body dispatch is a
three-arm ladder — `browser`, `files`, `app:<appId>/<panelId>` —
(`RightPanel.tsx:47-62`, `515-541`). Its launcher rows for Browser and Files are
**hard-coded** (`RightPanel.tsx:475-486`); the app rows come from `appPanels`.
`contributes.corePanels` is `('browser' | 'files' | 'preview')[]`
(`contract/src/app.ts:63`, mirrored at `app-sdk/app.schema.json:108`, declared by
`bundled/chat/app.json:30`). Nothing in `packages/platform/src` or `apps/desktop/src`
reads it: it is a declared switch with no consumer, and `preview` is a value no arm has
ever rendered.

`FilesTab` already mounts a `<webview src={fileUrl(path)} plugins="">` for the 24
extensions in `NATIVE_VIEW_EXTS` (`RightPanel.tsx:1277-1300`, `1588-1593`) — `pdf`, `png`,
`jpg`, `svg`, `mp4` and the rest — and `fileUrl` is a `file:///` URL. Anything not in that
set goes through `GET /fs/read` and is drawn as text.

Artifacts already exist as a canon noun. `PLATFORM.md` §5.6: "Generated images, spilled
tool output and anything a tool produces go to the session's `files/` and are named in
the `tool_result` entry… Artifacts have a budget per session and per data root, visible
in settings." `ToolResultEntry.files?: string[]` and `spill?: string` carry them
(`contract/src/platform.ts:233-246`), and `GET /session/:id/file/:name` serves them.
The transcript draws nothing for them except the `IMAGE_MARKER` case. **Nothing in the
platform enforces the budget §5.6 promises.**

`AssistantEntry.toolCalls[]` carries `{ id, name, arguments }` where `arguments` is
"JSON-encoded arguments exactly as the model emitted them"
(`contract/src/generation.ts:25-30`) — the model's own path string, which may be relative
to a root the client does not know.

The icon vocabulary is `packages/ui/src/shell-icons.tsx`: about 55 roles, each naming a
remixicon.com icon whose path `remix-paths.ts` holds (53 entries). `remix()` throws when
the name is missing. Existing roles this plan reuses: `doc` (`file-fill`), `image`
(`image-fill`), `code` (`code-s-slash-fill`), `eye` (`eye-fill`), `folder`
(`folder-line`), `tree-chevron` (`arrow-right-s-line`). There is
no table, chart or diagram role. `UiIconName` (`packages/ui/src/ui-icons.tsx:24`) is a
separate closed union of 14 settings-page roles and is not the vocabulary this plan
touches.

The transcript keeps a **third** vocabulary: `packages/ui/src/chat-icons.tsx` draws 20
roles from `lucide-react` at 16 px and a 1.8 stroke, and `ChatView.tsx:396`'s
`ACTION_ICON` maps six actions — read, edit, command, browse, image, other — onto them,
so every app tool the transcript does not recognise wears `wrench`. `AppToolDecl`
(`packages/contract/src/app.ts:30-39`) carries no mark, and `contributes.toolViews`
(`:67`) is declared and read nowhere.

### Subagents

`sessions.spawn` is a `GrantCapability` (`contract/src/platform.ts:31`) and an
`AppCapability` (`contract/src/app.ts:88`), typed in the SDK
(`app-sdk/src/index.ts:159-170`), and **has no handler in `apps.ts` and no member in
`app-host.cjs`**. `PLATFORM.md` §13 Build status lists it as declared but not
implemented. DESKTOP.md slice 3 puts it in the Permissions "Other" list and says its
presence there "is a bug signal, not a fallback".

Four more SDK members on the same object are dead in different ways:
`continue`, `wait` and `context` are typed with **no host member and no RPC handler**;
`onRewound` and `onForked` have host members (`app-host.cjs:295-296`) but the platform
**never fires `session.rewound` or `session.forked`** — `grep` finds only
`session/deleted`. `apps.ts:1105-1130` handles `sessions.list`, `sessions.open` and
`sessions.append` and nothing else.

`ctx.sessions` is built **only when the manifest declares the capability**:
`if (has('sessions'))` (`app-host.cjs:289`), and `bundled/chat/app.json` `uses` is
`["tools.file", "tools.image", "exec", "roots"]`. Ash must declare `uses: "sessions"`,
which `consentedFacts` emits as `uses:sessions`, which is a new enable-card line and puts
the installed app into `needs-review`.

The pieces that do exist: `UserOrigin` already includes `{ agent: string }`
(`contract/src/platform.ts:189`); `SessionHeader` carries `forkedFrom?: { session, leaf }`;
`store.create(app, forkedFrom?)` mints the header (`session/store.ts:182-198`).
`SessionSummary` has no parent field, and `store.list()` takes
`{ app?, updatedAfter?, archived? }` (`store.ts:200-202`). The index is a disposable
`node:sqlite` cache with `const FORMAT = 2` (`session/index-db.ts:12`) whose header says
"a mismatch deletes the file and rebuilds it, and there is no `ALTER TABLE` path, ever."
`Sidebar.tsx` builds a flat `Row[]` of `new-project | project | session` (222-240) with
fixed heights (`SESSION_ROW = 29`, `PROJECT_ROW = 31`, `BAR_ROW = 28`) and a prefix-sum
window over them (261-283). D4 fixes projects at one level; DESKTOP.md §4 rejects nested
projects outright.

### Canon that binds this plan

- §1: "They do not pick models, quantizations or context sizes; they install one app and it works."
- §2 rule 1: "A model's tool-call output is output format, never authority; `hearthd` never executes a tool."
- §2: "The core tool count is a budget too. Every addition to `read`, `write`, `edit`, `find`, `bash`, `create_image` is argued against the set, never appended to it."
- §7.3: "On-demand content — a skill body, a memory note — arrives as a tool result, never as a prompt append, so the prefix stays byte-identical and activation costs no re-prefill."
- §7.3: "`sessions.spawn` into another app needs a grant… The child runs under the target app's principal, its first entry carries `origin: { agent }`… Depth is capped at 1 and fan-out is small; local compute is the reason."
- §8, the budget ladder, and the sentence this plan builds on: "The threshold is a relationship, not a constant: the connector budget is what remains after the mandatory block — the core tools plus the app's own — clears the floor, and `hearthscale doctor` prints both numbers."
- §5.2: "Attachments are handles… the model sees a token, `file:<8 hex>` beside the file's name, in the message text, and `read` accepts the token."
- §4.3: "Attaching a file to a message mints an `fs.read` grant on that file for the app that owns the session, so attaching never asks."
- §15 rule 7: "No UI presents a derived number as a live measurement."
- `SOMEDAY.md`: "Deferred tool loading. A runtime-provided `find_tools` tool with `alwaysLoad` per tool… _Trigger:_ a curated local model that searches for tools well; a 7–14B model does not today."
- `SOMEDAY.md`: "route file-touching turns to local inference only; redact or summarise before" — one of three candidate answers to §1's cloud-disclosure problem.

---

## What we copy, and from whom

| Source                                                                                                                                         | Licence                                                                                     | What we copy                                                                                                                                                                                                                                                                                                                                                                                   | Verified or inferred                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| T3 Code, `packages/shared/src/composerTrigger.ts`                                                                                              | MIT (`C:\Users\Bebob\AppData\Local\t3code-src\LICENSE`, "Copyright (c) 2026 T3 Tools Inc.") | The trigger rules only: `/` counts at a **line start**, `@` counts at any token start where a token runs back to the previous whitespace. We write our own function over a `<textarea>`; T3's is written for Lexical.                                                                                                                                                                          | Verified in `ext-t3-coding-surfaces.md` §4                     |
| T3 Code, `packages/shared/src/composerInlineTokens.ts`                                                                                         | MIT                                                                                         | Three guards, adopted as rules: a mention label body bounded to 512 characters (unbounded scanning is quadratic on input like `" [[[[[…"`), the quoted form `@"path with spaces"` that `serializeComposerMentionPath` emits whenever the path holds whitespace, and `SCOPED_PACKAGE_REFERENCE_REGEX`, which rejects bare `@scope/package` prose so `@t3tools/contracts` is not a file mention. | Verified                                                       |
| T3 Code, `chat/composerSlashCommandSearch.ts`                                                                                                  | MIT                                                                                         | The ranking shape: exact < prefix < word-boundary < includes < fuzzy, with a name match always beating a description match. Written fresh; the idea is what we take.                                                                                                                                                                                                                           | Verified                                                       |
| T3 Code, `ComposerCommandMenu.tsx`                                                                                                             | MIT                                                                                         | One menu component serving every trigger, and `applyPromptReplacement(rangeStart, rangeEnd, replacement, { expectedText })` — an optimistic-concurrency guard so a stale menu selection cannot clobber text typed since.                                                                                                                                                                       | Verified                                                       |
| T3 Code, `provider/Drivers/ClaudeSkills.ts`                                                                                                    | MIT                                                                                         | Nothing. Our skill discovery already exists in `packages/agent/src/skills.ts` and already matches the published Agent Skills format.                                                                                                                                                                                                                                                           | Verified                                                       |
| T3 Code, `state/subagentRuntime.ts` and `AgentsPanel.tsx`                                                                                      | MIT                                                                                         | Two rules, not code: classify a run's kind **once, at ingestion, server-side** (the client only reads the stamp), and "active" means the user may still need to care — a run waiting on the user counts as active.                                                                                                                                                                             | Verified in `ext-t3-coding-surfaces.md` §6                     |
| Anthropic's Claude system prompt, `artifact_usage_criteria` (leaked, `github.com/asgeirtj/system_prompts_leaks`, `Anthropic/claude-opus-5.md`) | Not licensed to us                                                                          | The **design**, restated in our own words: "An artifact is a file written with create_file… it renders in the user interface." We copy the shape — a file plus a rendering extension — and we write our own prompt text. We do **not** copy their prose.                                                                                                                                       | Verified quotation in `ext-artifacts-tiers.md` §1.2            |
| `mermaid` 11.17.2                                                                                                                              | MIT                                                                                         | The library, as a dependency. `mermaid.render(id, text)` → `{ svg }`, run at `securityLevel: 'strict'`, which is its own HTML-stripping default.                                                                                                                                                                                                                                               | Verified live against npm in `ext-artifacts-tiers.md` §4       |
| `vega-lite` 6.4.3, `vega` 6.4.0, `vega-interpreter` 2.3.2                                                                                      | BSD-3-Clause                                                                                | The libraries. `vega` compiles expressions with `new Function`; `vega-interpreter` is the published CSP-safe evaluator, so one renderer works both in the shell renderer and inside a realm, whose CSP has no `'unsafe-eval'`.                                                                                                                                                                 | Verified                                                       |
| Raycast and Obsidian, how a third-party app reaches a store                                                                                    | not code                                                                                    | The release path, not code: an author installs the registry's GitHub App on the repository once, then publishes a release per version, and the listing follows. Ash uses that path exactly as a stranger does, with no privileged route into the registry.                                                                                                                                     | Verified in `_research/ext-marketplace-publishing.md` §6, §7.1 |
| Cline, `apps/vscode/src/shared/api.ts`                                                                                                         | Apache-2.0                                                                                  | One inverted lesson. Cline's comment says "Absent means 'capabilities unknown', which SDK checks fail open on." We **fail closed**, because our tool calls carry consent.                                                                                                                                                                                                                      | Verified                                                       |

**Not copied, and why.** OpenCode's tier flag (`opencode.ai/docs/agents/`, Apache-2.0)
and `ext-artifacts-tiers.md`'s own four-name tier table are read and **declined**: D-b
explains that §8's existing budget relationship already produces the behaviour a named
enum would encode, and a name we do not need is a noun we must not add.
`@pierre/diffs`, `@ff-labs/fff-node`, `node-pty` and libghostty are all in the T3 tree
and all belong to plan 06 (coding and workspace surfaces), not here. `@ff-labs/fff-node`
in particular is a native prebuilt; our workspace search walks a folder that is at most a
few thousand files, so principle 5 says use `readdir`.

---

## Design

_Corrected 2026-09-11._ The realm's client surface is typed in
`packages/app-sdk` as `AppClient`; its five stubs are deleted; `open` takes
a session as well as a URL; and an app's UI is React with the components of
`packages/ui`, bundled by vite into its one `ui.js` (plan 07, **Schedules as
the default app**, S4 and S8).

### D-a. Ash is an app anyone could have written: its own repository, its own id, and nothing in the product knows its name.

`AGENTS.md:186` fixes **the product** name as Hearthscale everywhere a user or developer
sees it. An app inside the product has always had its own name — "Chat" today — so
naming one app Ash does not touch that rule.

**The id is `ash`, and the app is a new app.** §7.2 calls the id "Immutable; equals the
folder name; namespaces every contributed id", and principle 3 forbids migration code,
so the `chat` sessions on this machine become "unavailable: `chat`" (§5.5) and are
cleared with the leftover route. No install outside this project has happened, so the
only history at risk is the project's own, and "deleted and replaced" is what the rule
asks for.

**Ash is not bundled with the product.** It is the open-source example app: it lives in
its own public repository under the MIT licence, it is released on GitHub like any other
app, it is the app entry in the registry seed, and it arrives on a machine because
onboarding installs it from the marketplace. Nothing in the platform installs or enables
it. The release path is the one every author uses — the registry's GitHub App installed
once on the repository, then `hearthscale pack` and a GitHub release tagged with the
manifest's `version` per version (`_research/ext-marketplace-publishing.md` §7.1). The
manifest's `license` must be present and non-empty; it is printed verbatim on the browse
card and is matched against no list and read by no one.

**The account that owns the repository is the account that owns the registry**
(2026-09-06). Ash's repository, and every repository holding a plugin of Ash's, belong to
the same account or organisation as the registry and releases repositories, so the
"Published by" line a stranger reads on the example app's browse card names the account
the product names everywhere else, and no second identity joins the publishing path.

**A plugin of Ash's is a marketplace entry too, published from the same account**
(2026-09-06). Ash publishes one — the artifacts plugin of D-h — and it does not ship
inside the client. It is its own registry entry, released exactly as Ash is, and it sits
in **its own repository**, because the publish signal is a release whose tag is the
manifest's `version` (`_research/ext-marketplace-publishing.md` §7.1) and two products
sharing one repository would collide on tags. Ash's manifest `recommends` it, so a person
installing Ash is offered it in the same step, and it also installs on its own and
attaches to any other app — Ash need not be installed for a plugin of Ash's to be useful.
What stays inside the client is what is platform-level and nothing else:
`installBundledApps` (`boot.ts:453`) installs `bundled/browser` and the `schedules` plugin
plan 07 ships. Being first-party is not a reason to be bundled; being part of the platform
is.

**Ash recommends no GitHub plugin** (2026-09-06). GitHub reaches an agent through plan
07's `github` MCP connector alone, which a person enables with every toolset that server
offers. There is no pull-request plugin to publish, to recommend or to install, no
pull-request panel, and Ash's `recommends` names no GitHub entry.

**A machine with no network installs nothing, and says so** (2026-09-06). A machine that
cannot reach the marketplace opens the product with no app, no session and nothing to type
into, and no copy of Ash ships inside the product to reach for. The Marketplace lists the
seeded entries and Install refuses in one line — a connection is needed to download
anything — onboarding says the same and offers Try again, and every settings page reads
correctly with no app installed. Nothing else is drawn and nothing is invented.

**Onboarding ends on the enable card** (2026-09-06). The step that installs Ash draws the
enable card inside the flow exactly as it is drawn outside it, and the person approves the
disclosed facts there. The reason for the step is that Ash is an app like any other, and
every other app meets its card; a flow that enabled an app on the person's behalf would
teach, as the product's first lesson about apps, that consent is optional.

**Nothing hard-codes an app id.** The five sites that name `chat` today all go: the
auto-enable at `boot.ts:283-287` is deleted; `POST /session` requires `body.app` and
refuses by name without it (`server.ts:322`); `selAppId` starts at the first enabled app
that contributes a `main` view (`Shell.tsx:124`) and the session it selects is that app's
(`Shell.tsx:314`); and the rail draws **the app's own mark** and never the brand `Mark`
(`Shell.tsx:358`). The brand belongs to Hearthscale; an app that wears it is an app the
shell prefers, and the shell prefers none.

**An app brings its own mark, as a file it ships** (2026-09-06). `AppManifest.icon`
(`packages/contract/src/app.ts:139`) gains its first reader instead of going with the
other dead contributions: an app or plugin ships `icon.svg` or `icon.png`, its manifest
names the file, and the client draws it everywhere the app appears — the rail row, the
settings header plate, the grant list and the enable card — and on the browse card as
well, once plan 07 carries the file in the registry entry, because a listing has no app
folder to read. Where a manifest names none, the generic role mark stands. Three things
change with the field: `GET /app/:id/ui/*`'s allow-list gains `icon.png` beside
`icon.svg` (`server.ts:1128`),
`hearthscale pack` copies whichever of the two the folder holds
(`apps/hearthp/src/cli.ts:85-86`), and `packages/contract/src/app.ts`'s folder-shape
comment names both.

**The file is drawn as an image and never inlined**, because the shell renderer has no
Content-Security-Policy and holds `window.hearthscale.token`. The client fetches the route
with the bearer token every other call carries, holds the answer as a data URL and sets it
as an `<img src>`: an SVG referenced by `<img>` runs no script, so app-authored markup
never enters the document that holds the token.

**`contributes.main.icon` is deleted in the same change**
(`packages/contract/src/app.ts:49`). With `AppManifest.icon` live it is a second way to
say the same thing, it has no reader in the workspace, and an app that wants one of our
marks instead of its own picture is served by the generic mark. Ash therefore ships
`icon.svg` and names no role. What the window shows when no app is installed at all is
the offline state above and onboarding's business.

While this plan is built, Ash is dev-linked from its checkout with `hearthscale dev`,
which is also how its author works on it afterwards.

`agent.name` is `Ash`. The persona layer is Ash's, and **every statement of place leaves
it**:

```
You are Ash, the assistant inside Hearthscale.
You may read the user's files silently; every mutating action asks the user first.
Use the tools when they help. Be concise and direct.
```

Where a turn runs is a **core-owned `turn` layer**, not an app claim. "Runs entirely on
this computer" and "working on this person's own computer" are false in the same case —
a cloud model — so neither may be an app's static text. §7.3's segment order already has
a `turn` slot, `AssistantEntry.inference` already records the resolved provider per turn,
and plan 02 owns the layer that fills it, built in 02-1. This plan deletes the claim and writes nothing
in its place.

**Ash declares what it needs from a model, and never a model** (2026-09-06). An app states
a requirement; the platform picks the model. Ash's manifest carries the `agent.model`
block plan 02 makes required — `kind: 'chat'` with the capabilities `tools` and `vision`,
because Ash calls tools on every turn and reads the images a person attaches — and it
names **no** list of compatible models, because it runs on any model that meets those two.
When Ash is enabled the platform resolves the best model on this machine that meets the
requirement, by hardware fit from the catalogue, and Ash's settings page lists the models
that meet it so the person may choose another. Ash declares no `models` and no
`providers` (`packages/contract/src/app.ts:168-169`): those fields and their types leave
the contract in plan 01, and an app that shipped a model of its own would be an app that
decides for the machine.

The workspace folder follows the app's name, because D5 keys it there:
`~/Hearthscale/Ash/`. That changes a disclosed path, which is a consented fact, which
shows one review card; and it changes the literal at `backend.js:24`,
`roots.find((root) => root.label.includes('~/Hearthscale/Chat'))`, which is the only way
the backend finds its workspace root and which silently removes `bash` when it misses.

### D-b. The harness adapts by filling the budget §8 already defines. There is no level enum.

Simon asked for "more tools when more context is available, so it gets more powerful
automatically". §8 already says how: "The threshold is a relationship, not a constant:
the connector budget is what remains after the mandatory block — the core tools plus the
app's own — clears the floor." `TOOL_BUDGET_FRACTION = 0.25` of the window is already
proportional, and `toolBudgetRefusal` already measures cost per connector. The only
things missing are that the budget reads the **wrong model's** window, and that going
over it **refuses the turn** instead of dropping what does not fit.

So the harness is one function, `admitTools`, in `packages/platform/src/harness.ts`:

```
admitTools(tools, { contextTokens, params, hosted })
  -> { tools; dropped: { connector, tools, tokens }[]; withheld: { name, minParams }[];
       mandatoryTokens; budgetTokens; refusal }

1. A declared tool whose `minParams` is above the model's `params` is withheld before
   anything is measured. Nothing declares one until slice 8, so this step is empty in
   slice 6. A row that states no `params` admits the tool when the row is
   hosted and withholds it when the model runs on a machine (D-i).
2. budget    = floor(contextTokens * TOOL_BUDGET_FRACTION)
   mandatory = every admitted tool whose origin is not 'connector'  // core + the app's own
   cost(t)   = ceil(JSON.stringify(t.definition).length / 4)        // today's measure
3. cost(mandatory) > budget
     -> refusal, naming the two numbers and the model. The turn does not run.
4. Otherwise walk the attached connectors in attachment order. A connector's whole
   tool group rides when it still fits the remaining budget; a group that does not
   fit is dropped whole and the walk continues to the next connector, so one large
   server does not silence every smaller one behind it.
```

The order is the one `connectors.toolsFor(app)` already returns
(`packages/platform/src/connectors.ts:692`), which is `bindingsFor(app)`'s order — the
order the user attached them in. `admitTools` walks that list unchanged and imposes no
order of its own, so the connector page and the model never disagree about which server
rides.

**Whole connectors, never half of one**, so the model never sees a partial server. That
is the same rule the old draft carried and the only one worth keeping from it.

On the shipped 16,384-token chat model the budget is 4,096 tokens, the core and app
tools cost a few hundred, and the browser's 19 tools cost roughly 800 tokens of
description plus their schemas — so **the browser rides today and keeps riding**. On a
64,000-token model the budget is 16,000 and three more connectors ride with it. That is
"more tools when more context is available", with no threshold to argue about and no
first-party capability lost to a count.

**Why no level enum.** A four-name enum (`none`/`small`/`standard`/`large`) adds a
contract type, three judgement numbers, an open question and a disclosure that must agree
with all of them — and on the numbers this plan first proposed it removed the browser
from every model a user will actually have. It also collides with `TierBundle.tier`, the
curated **hardware** tier in the same file, and with the paid tiers pricing may one day
name; pricing is an open area this plan must not touch. When the product does need a
word, the word is Simon's own — **harness level** — and it names a measured outcome, not
a purchase and not a product SKU. The enum is not built.

**A model that cannot call tools never reaches admission at all** (2026-09-06). Ash
declares `tools` and `vision` in `agent.model` (D-a), so a model lacking either is not a
model Ash runs on: `POST /session/:id/message` refuses a `body.model` that fails the
running app's declared requirement, and the resolver never picks one, so `admitTools`
never sees a `toolCallFormat: 'none'` model in an app that declares tools. **The rung that
used to handle it is deleted, and so is everything that degraded around it** — the skills
index is not conditionally omitted, the composer does not turn its attach and `@`
affordances off, and no surface carries a line explaining what this model cannot do.
Running an app on a model that cannot do the app's work, with three capabilities quietly
withdrawn, is a graceful fallback, and principle 3 forbids it: the requirement is stated,
and a model that fails it is refused by name. An app that declares its own tools or
`uses: tools.*` and does not declare the `tools` capability is a **manifest error at
install**, so the hole cannot be opened from the other side.

**`toolCallFormat: 'generic'` is still not a special case.** A prompted tool-call format
is a statement about output shape, and §2 rule 1 says format is never authority — a
generic model calls tools and meets the `tools` capability. A generic model with a small
window already gets a small budget, and that is enough. Adding a second rule for it would
be a judgement number with nothing measured behind it.

**`location: 'cloud'` is disclosed, not enforced.** `admitTools` reads it in one place
only — a row that states no parameter count, where being hosted is what makes the absence
a published fact rather than a gap (D-i) — and where a model is hosted is **not an axis**:
no tool is withheld from a model because it runs somewhere else, and the axes are the
model's own capability, its window and its size — what decides what it can hold and what
it can do with it. The fact that a turn ran on a
cloud provider is disclosed instead: the chip marks the model,
`AssistantEntry.inference` records the provider on every turn, and plan 02 owns the
copy. A person who picks a cloud model in the picker picks it deliberately, and silently
dropping `bash` and every connector would be a capability loss with no visible reason.

**Fail closed, on three inputs.** Principle 3: "no invented default hiding a missing
input."

- A model id the merged catalogue cannot resolve gets no turn. The turn fails with a card
  naming the model, and `POST /session/:id/message` refuses an unknown `body.model`
  (today it writes any string to a durable `settings` entry, `server.ts:435-441`).
- **A resolved model whose `contextLength` is `0` or absent gets no turn either**, with a
  card naming the model and saying its window is unknown. `hearthd` publishes
  `context_length: 0` for every provider model today (`server.rs:93`), and a zero window
  is a missing input, not a small one. Plans 01 and 02 must carry a real window on every
  catalogue row; this plan states the requirement and refuses without it.
- **A resolved model that does not meet the app's `agent.model` requirement gets no turn**
  (2026-09-06), with a card naming the model and the capability it lacks. The requirement
  is the app's own statement of what it needs (D-a), so a model failing it is refused, not
  accommodated.

A missing parameter count is not a fourth input, and it never fails a turn: D-i reads it
by where the row comes from rather than by a default, and it withholds one declared tool
at most.

**Order of resolution inside `runSessionTurn`**, complete, replacing today's order:

```
model     = the session's durable model setting (server.ts:435-441), else the
            bundle's default chat model
info      = inference.resolve(model)                       // plan 01
            -> no record, or !info.contextLength           -> refuse, card names the model
            -> fails the app's agent.model requirement     -> refuse, card names the lack
ctx       = info.contextLength                             // not the first chat model's
all       = await agent.tools(sessionId)
admitted  = admitTools(all, { contextTokens: ctx, params: info.params,
                              hosted: info.location === 'cloud' })
            -> admitted.refusal                            -> refuse, as §8's ladder ends today
prompt    = await agent.prompt(sessionId, { contextTokens: ctx, tools: admitted.tools })
compacted = await maybeCompact(store, sessionId, prompt, { contextTokens: ctx, … })
view      = await store.modelView(sessionId)
runTurn(view, prompt, admitted.tools)
```

`maybeCompact` stays where it is — **before** `store.modelView`, because it appends an
entry the view must include — and it takes the same resolved `ctx`, so compaction and
admission can never disagree about the window.

`agent.prompt` takes the resolved window (today `prompt.ts` budgets the skills index at
1 % of it) and the admitted tool set. The index tells the model to `read file:<handle>`
and `read` is a mandatory core tool on every turn that runs, so the index and the tool
that opens it can never disagree: no message tells a model to use a tool it does not have.

**Why this is not `find_tools`.** SOMEDAY's deferred-tool-loading entry needs "a curated
local model that searches for tools well". This searches nothing: it is a measurement and
a walk, evaluated once at the turn boundary. The SOMEDAY trigger stays unfired.

**Disclosure, measured not derived.** §15 rule 7 forbids a UI presenting a derived number
as a live measurement, and the renderer cannot cost a tool definition it never receives.
So the platform measures once and the surfaces read the measurement:

```
GET /session/:id/harness
  -> { model: string;
       contextTokens: number;
       params: number | null;              // the row's raw parameter count, or null
       budgetTokens: number;
       mandatoryTokens: number;
       withheld: { name: string; minParams: number }[];
       connectors: { id: string; tools: number; tokens: number; admitted: boolean }[] }
```

`params` and `withheld` arrive in slice 8 with `AppToolDecl.minParams`, which is their
only producer; slice 6 serves the other five fields, and `admitTools`' step 1 is empty
until a tool declares a minimum.

Two existing surfaces read it. The model chip's menu gains one row — "4,096 tokens for
tools; 3 of 4 connectors fit", and one line per withheld tool naming the model size it
asks for (D-i) — and the composer `+` menu's Connectors submenu, which already lists
every attachment with its pinned-tool
count, marks each row the walk dropped with its measured cost. A `recommends` hint on the
enable card does not change: recommending a plugin is not a claim that every model can
hold all of it, and the `+` menu is where the truth for this model lives.

**The ask's bullet 4 is reversed here, deliberately.** Simon wrote that artifacts,
AI-powered artifacts and inline visualisations "would be connectors which Ash would unlock
when higher tier models are available". This plan does not gate any of them on the model.
A fenced `mermaid` block costs **zero** tokens of tool schema and works on a 4-billion-
parameter model, so gating it would remove a capability for no saving. An artifact is an
ordinary `write` call the agent already has, so gating it would mean removing `write`.
What the harness gates is **tool definitions**, because those are the only thing that
costs context. The reversal was accepted on 2026-09-05: none of the three is gated, and
artifacts and visualisations carry the same functions Claude's do.

**Deleted in the same change**, because nothing reads them or they name a method that
does not exist:

- `a.tools.connectors()` in `packages/app-sdk/src/index.ts`, in `app-host.cjs:156-158`,
  in `AgentSpec.connectors` (`apps.ts:77`), and in Ash's backend, which calls it at
  `bundled/chat/backend.js:50` today.
- `ctx.connectors.tools()` in `app-sdk/src/index.ts:229-232`, `app-host.cjs:232-233` and
  `apps.ts:954-955`, with the `AppContext.connectors.tools` type. D11's sentence — "An
  app still never receives the connector list" — condemns both, and no bundled app calls
  either. `ctx.connectors.onChange` stays: an app that recomposes on attachment change is
  a live path.
- `AgentSpec.defaultPanel` and `AgentSpec.compactionKeep` — both cross the wire and are
  read nowhere.
- `.catch(() => 16_384)` in `apps.ts:745` and `?? 16384` in `Shell.tsx:531`. Both are
  invented defaults hiding a missing input, which is exactly what the fail-closed rule
  above forbids. The prompt composer and the context ring take the resolved window, or
  the turn fails with the card that names the model.
- The sentence "Narrow with a.tools.connector(slot, { include, max })" in
  `toolBudgetRefusal` (`server.ts:1987`) and everywhere it appears in canon; the refusal
  now names the mandatory cost and the budget, which is what the person can act on.

### D-c. `@` is a faster path to the attachment that already exists.

Typing `@` at a token start opens a menu of files under **the session's workspace
folder** — `~/Hearthscale/<App name>/<Project name>/` for a filed session, the app folder
for a loose one (D5).

**The client cannot learn that folder, and must not have to.** `sessionCwd` and
`sessionContext` are private to the app supervisor, no route carries a workspace, and
`SessionSummary` has no field for one. So the route is **session-scoped and the platform
resolves the root**:

```
GET /fs/find?session=<id>&q=<query>&limit=50
  -> { entries: { path: string; dir: boolean }[]; truncated: boolean }
```

`path` is **workspace-relative**, so the client never holds an absolute path it did not
already have. The platform resolves the root exactly as `sessionCwd` does, and refuses
with a named error when the session's app has no workspace.

The walker is a bounded recursive `readdir` under that root, capped at 20,000 entries and
250 ms, cached per root for 15 seconds, and it **prunes every `denyRead` subtree** as well
as dot-folders and `node_modules`. §4.4 step 2 puts browser profile directories and
credential stores in the deny set and most of them are not dot-folders, so pruning them is
not an optimisation — it is the same rule `GET /fs/read` and `GET /fs/list` already
enforce. No native dependency: a workspace holds a few thousand files and `readdir` is
enough (principle 5).

Ranking, in one function: exact name, then name prefix, then a word-boundary hit
(`-`, `_`, `/`, `.`), then a substring, then nothing. A name match always outranks a
path match. That is T3's `scoreQueryMatch` shape without its code.

**The grammar, completely.** Selecting a candidate inserts the workspace-relative path
into the draft as plain text, **with a trailing space**, and **in T3's quoted form
`@"path with spaces"` whenever the path holds whitespace** — otherwise the token the user
sees would not match the token the scanner reads, and the file would silently attach to
nothing. Path separators are normalised to `/` before matching, because the walker returns
Windows separators and the token grammar does not accept a backslash inside an unquoted
mention.

On every draft change the composer re-scans the draft with one regular expression:

```
/(^|\s)@(?:"((?:\\.|[^"\\])*)"|([^\s@"]{1,512}))(?=\s|$)/g
```

The 512-character bound is T3's, and it exists because an unbounded label body makes the
scan quadratic on adversarial input. **A mention that does not resolve to an existing file
inside the workspace stays prose and is not sent in `attach`** — so `@here`, an email
address and `@scope/package` cost nothing and warn nobody. T3's
`SCOPED_PACKAGE_REFERENCE_REGEX` is not copied because the resolve step already covers it
and one rule beats two. A mention deleted from the text is gone from the send list;
nothing drifts, and no new state is added to `SessionMemory`.

On send, `attach = [...picker attachments, ...resolved mentions]`, and the mentions are
**workspace-relative strings**. That makes `POST /session/:id/message` the place the path
becomes absolute, which is where it belongs and where a real defect lives today:

- `appendUserEntry` (`server.ts:1492`) calls **`resolve(raw)` against the daemon's own
  working directory**. A relative entry therefore resolves against a folder that has
  nothing to do with the session.
- It then mints an `fs.read` grant on the result with **no confinement check and no
  `denyRead` check**, which `GET /fs/read` performs on every one of its own reads.

Both are fixed in the same slice. `attach` accepts two shapes and no third: an **absolute**
path, whose consent is the native dialog that produced it (D17, §4.3, unchanged); or a
**relative** path, resolved against the session's workspace and refused when it escapes it.
Either shape is refused when it lands inside `denyRead`.

**The composer's action row carries no microphone.** No transcription engine ships at
launch, so there is nothing to dictate into and no button that would imply there is.

**Scope is the workspace and nothing wider.** The workspace is already the app's own root,
so a mention inside it mints a grant on a path the app already reaches — the click is not
a new authority. A file outside the workspace goes through the `+` menu's native dialog,
whose dialog is the consent (D17). Folders are not mentionable; "Attach external folder"
with its `root` card is the path for a folder.

### D-d. `find` becomes a real core tool, on the same walker, confined like `read`.

`find` is named in `CORE_TOOL_NAMES` and in §2's tool budget and has no implementation.
Principle 2 forbids leaving it there, and the harness makes it necessary: a model on a
small window, whose connectors did not fit, and on a machine where `bash` asks every call
because the sandbox reports `none`, has no other way to locate a file.

```
find({ query, path?, limit? })  -> matching paths, ranked as the menu ranks them
```

`find` is built like every other member of the file kit: `findTool(root, roots, deny)`
binds its root at composition, and the **model never supplies a root**. An optional `path`
narrows the search to a subfolder and goes through the same
`confine(root, path, roots)` the `read`, `write` and `edit` tools use
(`packages/agent/src/tools/files.ts`), so a model that asks for `C:\Users\…\Chrome\User
Data` gets the same refusal `read` gives it. The walk prunes every `denyRead` subtree, so
a granted home root does not become a way to enumerate a credential store.

`denyRead` reaches the kit the same way `roots` does — as a getter passed at composition.
`boot.ts:197` already computes the list; it must now also hand it to `AppSupervisor`,
which is one option on an object that already carries the rest.

`find` is not mutating and not outbound, and therefore runs silently under §4.4 step 3.
It is the sixth core tool and §2's budget sentence already names it, so the budget is
unchanged.

### D-e. `/` lists skills, and a slash command writes prose, never prompt.

`/` **at a line start** opens a menu of the skills the session's agent holds. That is
T3's rule, verified in `ext-t3-coding-surfaces.md` §4 (`/^\/(\S*)$/` against the line
prefix), and it is the rule this plan uses everywhere it states one — in D-c and in the
copy table. Selecting a skill replaces the `/query` range with `Use the <name> skill: `
and leaves the cursor after it.

That is the whole mechanism, and it is what keeps §7.3 intact: a slash command is a
typing shortcut for the person, not a second prompt channel. The skills index is already
in the system prompt with each skill's handle; the model resolves the name and reads the
body with `read file:<handle>` as a tool result. The prefix stays byte-identical and
activation still costs no re-prefill.

**There is no accessor for the list, so one is added.** The skills exist only inside the
prompt closure in `apps.ts`. `AgentInstance` (`packages/agent/src/types.ts:88-97`) gains a
third member beside `prompt` and `tools`, resolved at the same turn boundary:

```ts
skills(sessionId: string): Promise<{ name: string; description: string;
                                     source: 'user' | 'app'; app?: string }[]>;
```

`SkillIndexEntry` (`skills.ts:12-19`) gains `source: 'user' | 'app'` and `app?: string`;
the caller of `loadSkills` knows which folder it scanned, so nothing has to be inferred.
Handles stay inside the agent.

The route over it:

```
GET /skill[?session=<id>]
  -> { skills: { name: string; description: string; source: 'user' | 'app';
                 app?: string }[];
       collisions: { name: string; kept: string; dropped: string[] }[] }
```

**`session` is optional, and there is one route.** With a session the listing is what
that session's turn would carry; without one it is the whole index — the shape a settings
page reads, which has no session to name. One accessor answers both, so the composer menu
and the Skills page can never disagree about what exists.

Handles are **not** served. A handle is the model's token; a surface has no use for one,
and serving it widens the read path for nothing. The route answers the collision-resolved
index the agent already holds ("a name collision warns and keeps the first found",
§7.3), so the route and the prompt can never disagree — and it reports the collision
**once**, in `collisions`, which is the only place a surface reads it and the same fact
the platform log records.

The menu component is one component with two triggers (`@` and `/`), because they share
the range-replacement, the ranking and the keyboard handling. It carries T3's
optimistic-concurrency guard: a selection applies only when the text under the range is
still what the menu was opened against, so a slow selection cannot clobber newer typing.
Rows carry no icon; a name and a description are enough, and a new icon role for a menu
row is a noun the vocabulary does not need.

There are **no built-in slash commands**. `/model`, `/plan` and the rest are T3's; the
noun budget and principle 5 say we add none. `contributes.commands` is deleted in slice 1
with `contributes.toolViews`: it is declared in the contract (`:72`), offered by the SDK
and routed in `apps.ts:1385`, and no client calls it, so principle 2 removes it rather
than leaving a command surface `/` deliberately does not use.

### D-f. Inline visualisation is two fences and zero model plumbing.

`ChatView.tsx:1875` gains a `components` map. A fence tagged `mermaid` renders a
diagram; a fence tagged `vega-lite` renders a chart; every other fence goes to the
existing `packages/ui` `CodeBlock`, which is wired in for the first time.

Two renderers are added to `packages/ui`, because "every UI element comes from
`packages/ui`" is a cross-project invariant (§2 rule 13):

```
Diagram({ source })  -> mermaid.render(id, source) -> the returned SVG
Chart({ spec })      -> vega-lite compile -> vega with the interpreter -> an SVG
```

**The injection rule, because the shell renderer has no CSP and holds the platform
token.** `apps/desktop/src/renderer/index.html` carries no `Content-Security-Policy` and
the preload exposes `window.hearthscale.token`, so model-authored markup reaching that
document as HTML is a live path to it. Therefore:

- Mermaid runs at `securityLevel: 'strict'`, its own HTML-stripping default, and the SVG
  string it returns is sanitised before it is inserted. Nothing model-authored is set as
  inner HTML unsanitised, ever.
- Vega renders through its own DOM API into a container the component owns; no string
  ever becomes markup.
- `vega-interpreter` is used because `vega` compiles expressions with `new Function`.
  What it buys is **one renderer that also works inside a realm**, whose computed CSP has
  no `'unsafe-eval'` — not a property of the shell renderer, which has no CSP to satisfy.

Both components import their library with a dynamic `import()`, so a consumer that never
renders one never fetches it. `GET /ui/*` serves only `.css` and `.woff2`, so an app
realm's cost is unchanged.

A failed render shows the source, unchanged, in a `CodeBlock` with a one-line reason.
That is not a fallback branch keeping an old design alive; it is ordinary runtime error
handling, which principle 3 allows by name.

A fence costs **nothing** in the tool schema and works on a 4-billion-parameter model,
so this ships whatever the model is, including one whose whole budget goes on the core
kit. The
alternative — a `render_chart` tool — costs about 300 tokens on every request forever and
is deferred with a trigger.

One static prompt layer in Ash names the two fences in two sentences. Static, so the
prefix stays stable.

### D-g. An artifact is a file the agent wrote, and the record must name it

§5.6 already defines one kind of artifact: "anything a tool produces goes to the session's
`files/` and is named in the `tool_result` entry", served on `GET /session/:id/file/<name>`.
That is `create_image`'s PNG and a spilled connector result, and the transcript already
draws the first of those with `IMAGE_MARKER`.

**It is not the report.** `write` and `edit` put a file in the user's workspace and return
a sentence; they never call `run.file`, so `ToolResultEntry.files[]` stays empty and
`GET /session/:id/file/<name>` has nothing to serve. A card drawn from `files[]` could
never appear for a document the agent wrote, which is the whole ask.

**The decision: an artifact the person keeps lives in the workspace, and the record names
its path.** A report belongs in `~/Hearthscale/Ash/` where the person can open it in any
other program — that is what "a standalone thing the person will keep or use elsewhere"
means. `files/` stays what §5.6 says it is: what a tool produced for the model's own use,
collected on deletion. So one field carries the missing fact:

- `ToolRun` gains `wrote(path: string): void` beside `file(data, ext)`. `write` and `edit`
  call it with the **confined absolute path** they already computed.
- `ToolResultEntry` gains `wrote?: string[]` — "Absolute paths this call created or
  changed" — filled by the loop exactly as it fills `files[]` today
  (`loop.ts:213-226, 249`).

Parsing `Wrote 4096 bytes to C:\…` out of the result string is the alternative, and §15
rule 20 — a comment that contradicts its code is a defect — has a sibling here: a surface
that re-derives a fact the record could carry is a defect waiting for the sentence to
change.

Three additions on top of that:

1. **A card in the transcript.** A `tool_result` whose `wrote[]` names a file with a
   rendering extension draws an `ArtifactCard` from `packages/ui`: the mark for its kind,
   the file name, the size, and a click. Rendering extensions at launch: `.md`, `.csv`,
   `.mermaid`, `.vega-lite`, `.svg`, `.png`. **`.html` is not rendered** — see D-h.
2. **The `preview` core panel, and a clear line between it and the files panel.**
   `FilesTab` already mounts a `<webview src=file://…>` for the 24 extensions in
   `NATIVE_VIEW_EXTS`, which include `png`, `svg` and `pdf`. Two renderers for one
   extension, reached from two tabs, with different confinement, is the defect. So:
   **`preview` renders only what the files panel cannot** — `.md` through the same
   markdown path as the transcript, `.csv` as a table, `.mermaid` and `.vega-lite`
   through the same `Diagram` and `Chart` components as the fences. An artifact card for
   a native type (`.svg`, `.png`) opens the **files panel's existing viewer** at that
   path. One extension, one renderer.
   The panel body ladder (`RightPanel.tsx:515-541`) gains its arm and `PanelTab` gains
   `path?: string` so a `preview` tab knows what it shows. It reads bytes through
   `GET /fs/read`, the same route the files panel already uses, with the same deny-read
   and root-set checks.
3. **A prompt layer telling the model when to write one.** The criteria are Anthropic's,
   restated in our own words and kept short: a standalone thing the person will keep or
   use elsewhere is a file; a strategy, a summary, an outline or an explanation is chat.
   Explicitly **not** for lists and tables, whatever their length. Static layer, so the
   prefix is unchanged.

**`contributes.corePanels` stays in the contract, and plan 06 makes it the switch**
(decided 2026-09-06). This plan's manifest pruning deletes `contributes.toolViews` and
`contributes.commands` only; it does not delete `corePanels`, and Ash's `app.json` keeps
its line. **`'preview'` is deleted from the union by plan 06**: a `preview` tab is opened
by an artifact card's click and never by a launcher row, so the union needs no member for
it. The kind lives on `PanelTab`, never in a manifest.

Versions need no machinery. The path is the identity, a rewrite of the same path is a new
version, and the log already records every `tool_result` that named it — so "version 2" is
a query over the log the panel can run, not a store.

### D-h. The interactive half is a plugin Ash publishes and recommends, and any app may attach it.

An artifact that runs — a page that keeps state and answers clicks — **ships at launch**,
and it ships the way every plugin of Ash's now ships (D-a, 2026-09-06): as its own
marketplace entry, released from its own repository under the account that owns the
registry, recommended by Ash's manifest and installable on its own, so a person who wants
running artifacts in another app does not have to install Ash to get them. The plugin is
an app with no sessions. Its manifest carries `publishes: { connector: 'artifacts' }` with
one tool, `artifact_show(path)`, so a model raises an artifact deliberately, and
`contributes.panels: [{ id: 'artifact', kind: 'own', offersTo: '*' }]` so the panel is the
surface. Ash attaches that connector exactly as any other app attaches it, and the
connector's lifetime is the plugin's enablement. Nothing in the app contract changes: the
app-backed transport, the attachment, the per-connector grants and the tool pinning all
apply as written.

**The plugin names a path and never reads one.** The platform serves the artifact
document, and it checks the path against the roots and the deny-read list of **the app
whose session called the tool**, so attaching `artifacts` widens nothing that app could
not already read and the plugin holds no root of its own.

**One document per artifact, with its own CSP.** A realm is a `WebContentsView` on its
own `persist:app-<id>` partition loading `GET /realm/:id`, whose CSP is
`script-src 'self' 'sha256-<hash of the inline boot script>'` (`server.ts:1185`). A
single-file HTML artifact is inline script and inline style by construction, so under
that CSP its own script would not run and the artifact would render **inert**. So the
platform serves one document per artifact beside `GET /realm/:id`, on the same
partition, whose `script-src` is computed over **that artifact's own inline script
hashes**, over bytes read with the confinement and the deny-read checks `GET /fs/read`
already performs. The panel loads that document; the artifact's network access is what
the plugin's manifest discloses; and the platform token never enters it, as the comment
above the realm route already promises (`server.ts:1180-1184`).

**An artifact may not call the model.** It reads and it draws; the agent is what calls
the model. A call from inside the page would occupy the one engine slot outside any turn
boundary, or spend the user's provider key, with no record — and §5.2's per-turn
disclosure of where inference ran cannot have a hole in it. Deferred, with the record it
would need as its trigger.

`.html` renders here and nowhere else. The `preview` panel does not render it, and the
files panel's `file:///` `<webview>` is for files the person chose, which is a different
thing from a page the model wrote.

Anthropic's published-artifact contract has three rules worth having — a capability handle
answers only "can this view run it" while permission stays on the call; absence is
indistinguishable by design; a non-empty capability declaration revokes what it does not
restate. **They are not stated here**, because this plan builds no capability handle, no
declaration and no revocation surface: they describe a bridge from the page to the model,
and there is none. They arrive with the thing they govern.

### D-i. A subagent is a real session with a parent, and the sidebar shows the parent's children while the parent is selected.

Against the session model as it is:

- **The record.** `SessionHeader` gains `spawnedBy?: { session: string; app: string }`,
  written by `store.create(app, { spawnedBy })`. `SessionSummary` gains
  `spawnedBy?: string` (the parent session id) and the index gains the column. The index
  is a disposable cache with `const FORMAT = 2` and no `ALTER TABLE` path ever, so the
  same commit sets **`FORMAT = 3`**; without the bump every machine that already ran the
  product keeps a table with no such column.
- **The origin.** The child's first user entry carries `origin: { agent: '<app id>' }`,
  which `UserOrigin` already allows. §7.3 asks for exactly this.
- **Listing.** `store.list()` gains `spawnedBy?: string | null` and excludes sessions that
  carry `spawnedBy` unless `GET /session?spawnedBy=<id>` asks for them. Without this the
  sidebar fills with children.
- **Orphans.** Deleting a parent deletes its children, in the same operation that deletes
  the parent, and the same rule applies to the app-leftover path
  (`DELETE /app/leftover/:id`). Anything else leaves a session on disk that counts against
  the session and artifact budgets and that no surface can reach — which is the failure
  mode D12 says the Permissions "Other" list exists to prevent. Archiving a parent
  archives its children with it, for the same reason.
- **The sidebar.** `rowsOf` gains one row kind, `subagent`, drawn immediately under its
  parent session row and **only while that parent is selected**. Nothing nests
  permanently, so D4's one-level rule and §4's rejection of nested projects are
  untouched. Row height is a fourth constant beside `SESSION_ROW = 29`; the prefix-sum
  window needs no other change because it already sums a variable row list. The row
  carries the neutral `SessionStatusGlyph` D8 fixes — empty ring, rotating arc, filled
  dot, never the accent — the child's title, and the child app's own mark, drawn from
  that app's manifest as every app's mark now is (D-a). Clicking it selects that session,
  and everything works, because it is a session.
- **The transcript.** One card per spawn, naming the children and their live count. Not
  a roster: T3's rule is that the timeline carries one anchored row and the panel is the
  only roster, and duplicating a roster in two places is how they got a
  "duplicate agents" failure. Here the sidebar is the roster.
- **Classify once.** The `spawnedBy` stamp is written by the platform at creation and
  only read by the client. The client never infers a run's kind.
- **Spawning reaches any app, not only Ash.** Ash declares one tool,
  `delegate({ task, title, app? })`, which creates a child session, posts `task` as its
  first user entry, waits for the turn, and returns the child's final reply. `app` names
  the target app and its absence means another Ash session. It reaches the platform
  through `ctx.sessions.spawn`, and **`ctx.sessions` exists only when the manifest
  declares it** (`app-host.cjs:289`), so Ash's manifest declares
  `uses: ["sessions", "sessions.spawn"]`: `consentedFacts` emits both, the installed app
  goes to `needs-review`, and the enable card gains two lines. The **first spawn into a
  different app raises the `sessions.spawn` grant card** with subject `app:<target>`
  (§7.3), the child runs under the target app's principal with its own grants, and the
  Permissions "Other" list carries the row plan 05 owns. Delegating to an app the person
  has not granted asks; delegating to Ash itself does not. The tool's `timeoutMs` must
  exceed a full turn — the browser plugin already declares `630000` and is the precedent.
- **The dead members go with it.** `sessions.continue`, `sessions.wait` and
  `sessions.context` are typed in the SDK with no host member and no handler;
  `sessions.onRewound` and `sessions.onForked` have host members and the platform fires
  neither hook. The same commit implements each or deletes it: `continue` and `wait` are
  what `delegate` needs and are implemented; `context`, `onRewound` and `onForked` have no
  caller and are deleted from the SDK and the host. Leaving any of them is the same
  principle-2 defect this slice exists to close.
- **Depth and fan-out.** Depth is capped at 1: `spawn` refuses when the parent itself
  carries `spawnedBy`, with the error `sessions.depth`. Fan-out is capped at four live
  children per parent, refused with `sessions.fanout`, which is a tool error the model
  can work with. Both live in one `const` block. Canon fixes depth and says "fan-out is
  small" with the reason — the children share one engine slot, so two children serialise
  — and four is the number that reason gives on one machine: more than four is a wait
  the person watches. Both numbers are settled: depth 1, fan-out 4.
- **Delegation is offered only on a model large enough to use it** (2026-09-06). A small
  model that delegates makes four more small models and spends the person's wait on them,
  so `delegate` is admitted only when the session's model carries at least **100 billion
  parameters**. The seam is declarative, because nothing in the platform may know an app's
  tool by name (D-a): `AppToolDecl` (`packages/contract/src/app.ts:30-39`) gains
  `minParams?: number` — the smallest model the tool is offered on, as a **raw parameter
  count**, the unit plan 01's catalogue row states, so a 4-billion-parameter row reads
  `4022458880` and not `4`. `admitTools` withholds a declared tool whose `minParams` is
  above the row's count. Ash declares `minParams: 100_000_000_000` on `delegate` and on
  nothing else, so a 7-billion-parameter model simply has no such tool and is never told
  about one. The chip's harness row names the withheld tool and the size it asks for, so
  the absence is legible rather than mysterious. `minParams` is not a consented fact: it
  withholds a tool and never grants one, so `consentedFacts`
  (`packages/contract/src/app.ts:306-331`) is unchanged and no enable card gains a line
  for it.
- **A hosted row that states no count admits the tool** (2026-09-06). No closed vendor
  publishes a parameter count for its own models, so on a subscription or cloud row the
  absence is what the vendor states and not a number we failed to read, and a model
  reached that way is above the bar by the same reasoning that set the bar — a model of
  that size is hard to run locally. A model that runs on a machine is the other case: a
  GGUF always states its own size, so a device or paired row without a count does not
  exist, and a bring-your-own runtime whose row reports none has a gap rather than a fact
  and **withholds** the tool. `admitTools` therefore takes the row's `params` and one
  boolean for whether the row is hosted, and reads nothing else about where the model
  runs.
- **Asks.** A child's tool call raises its ask in the **child's** session, where the
  card's context is correct. The parent's spawn card shows a live "needs you" count from
  the `ask/opened` and `ask/closed` events the shell already handles, and clicking it
  selects the child. No new platform surface.
- **What this closes.** `sessions.spawn` stops being a declared capability with no
  minting path: it is minted by a real gesture, it renders on the Permissions page like
  every other grant, and it is no longer a name in a contract that nothing reaches.

### D-j. The transcript's marks are their own vocabulary, and an app may name its own.

The transcript's tool marks move to Remix, in their **line** variants, and they stay a
**separate, separately authorable** set: `chat-icons.tsx` keeps its own role table,
drawing from the same generated Remix path table the interface's marks use, so the
transcript's set can be re-authored without touching `shell-icons.tsx` and the other way
round. Plan 09 owns the move and the role names; what belongs here is the seam that lets
an app bring its own.

**The seam is one optional field on a declaration that is already live**, and it lands
with its first declarer in slice 8 rather than ahead of one. `AppToolDecl`
(`packages/contract/src/app.ts:30-39`) gains `icon?: string`, a chat role name, and the
transcript draws that role for the app's tool instead of the `ACTION_ICON` mapping's
`other`/`wrench` (`ChatView.tsx:396`). An app that names nothing keeps the mapping, which
is what every core tool uses.

**An app names a mark; it never draws one.** Every icon comes from Remix Icon by its
remixicon.com name (`AGENTS.md:192-196`), and the shell renderer has no CSP while holding
the platform token, so app-authored markup must never reach it — a name resolves against
a table we ship, and a drawing does not. The names are a closed list published in
`packages/app-sdk/app.schema.json` and checked when the app installs, so an unknown name
is a manifest error and never a missing glyph at draw time: `remix()` throws on a name
its table does not hold.

**A tool mark is a name; an app mark is a file**, and the difference is deliberate. A
transcript mark is a 16 px glyph inside running text at one stroke weight, where a shipped
picture would break the line; an app mark is the app's identity, drawn once at a plate's
size, and D-a serves it as a file drawn as an image. Neither lets app-authored markup into
the document that holds the platform token.

### What this plan assumes other plans provide

| From                                           | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01 — inference engine and models               | A resolved `ModelInfo` for the **session's** model, per turn, before the first token, with a **non-zero `contextLength` on every catalogue row**; `contextTokens` taken from that model rather than the bundle's first chat model (`inference.ts:184`), and the per-model load setting 01-6 exposes, so a small window is produced by loading a model at a small `contextLength` rather than by an environment variable; `HEARTHSCALE_CTX` is deleted in 01-3 and this plan asks for no replacement knob. Without those the harness measures the wrong model. Also `params` — the raw parameter count the GGUF states — on **every** device row, which is what `minParams` is measured against and why a locally-run model never reaches the harness without a size (D-i), and the deletion of `AppModel`, `AppProvider` and `ctx.models` (`packages/contract/src/app.ts:106`, `:121`, `:168-169`) in 01-12, so an app declares a requirement and never a model.                                                                                                                                                                                            |
| 02 — cloud, subscriptions and the model picker | The merged catalogue served through the platform, `body.model` validated against it, a real window on every cloud row (`hearthd` publishes `context_length: 0` today), and the model chip menu that hosts the harness row. Also the `agent.model` block's shape, the capability flags a requirement is matched against (`tools`, `vision`) on every catalogue row, the resolver that picks the best model on this machine meeting an app's requirement, the per-app choice on an app's settings page, and `params` for cloud and subscription rows from the maintained model table — `null` where the vendor publishes none, with no second mark beside it, because a hosted row with no count admits a `minParams` tool (D-i). Also the card's `location`, which the harness reads as one boolean and for nothing else. Plan 02 also owns the copy that marks a cloud model on the chip, which is the whole of what this plan does about where a model runs. Plan 02 also owns the core `turn` prompt layer that states where a turn ran, built in 02-1 for `location !== 'local'`, which is what replaces the place claim D-a removes from Ash's persona. |
| 05 — permissions and approvals                 | The `sessions.spawn` grant row on the Permissions page's "Other" list, which this plan gives its first minting path.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 06 — coding and workspace surfaces             | The `panel.place` minting path: the Panels section on an app's settings page, the grant `{ principal: app `artifacts`, capability: `panel.place`, subject: `'ash/artifact'` }`, and the `POST /grant` body that carries `{ principal, capability, subject, label }`. Without it a plugin's panel reaches no app's window.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 07 — plugins, connectors and marketplace       | The registry seed that carries Ash **and the artifacts plugin**, each its own entry — and a marketplace that installs them on a first run, offering an app's `recommends` in the same step; without it Ash reaches no machine and D-h's panel reaches no app. Also `ConnectorTool.tokens` (`packages/contract/src/platform.ts:500-504`), the per-tool measured cost 07-1 prints on the connector page. The measure is this plan's — `ceil(JSON.stringify(t.definition).length / 4)`, defined in D-b and shipped in 04-6, which lands first — and `GET /session/:id/harness` sums it per connector, so the connector page's per-tool number and the chip's per-connector number can never disagree.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 08 — settings and UI polish                    | A Skills page over the session-less `GET /skill` slice 5 builds. Also what every settings page reads with no app installed at all.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 09 — design system                             | The vocabulary: the class names and tokens for `Diagram`, `Chart` and `ArtifactCard`, and the transcript's Remix line roles this plan lets an app name (D-j). The three new interface roles are added by slice 7 itself, under plan 09's own rule that a plan may name a mark of its own in its own slice; plan 09's shipped drop-in list counts them. **The components themselves are built in this plan**, in slices 2 and 7, each with its `CLASSES.md` row and its `.design-sync/config.json` row in the same commit and `packages/ui` rebuilt.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 12 — onboarding                                | The step that installs Ash from the marketplace and ends on its enable card. Nothing in the platform enables an app by itself, so onboarding is how Ash reaches a person's machine and the card is how it is consented to.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

**Icon roles, named.** Every glyph comes from remixicon.com by name in
`packages/ui/src/shell-icons.tsx`, never drawn by hand, and its path is added to
`remix-paths.ts` (53 entries today). Verify each name on remixicon.com before adding it.

| Role               | Remix name                 | New or reused | Where                                                     | Slice |
| ------------------ | -------------------------- | ------------- | --------------------------------------------------------- | ----- |
| `doc`              | `file-fill`                | reused        | `ArtifactCard` for `.md`                                  | 7     |
| `image`            | `image-fill`               | reused        | `ArtifactCard` for `.svg` and `.png`                      | 7     |
| `table`            | `table-fill`               | **new**       | `ArtifactCard` for `.csv`; the `preview` panel's CSV view | 7     |
| `diagram`          | `flow-chart`               | **new**       | `ArtifactCard` for `.mermaid`                             | 7     |
| `chart`            | `bar-chart-fill`           | **new**       | `ArtifactCard` for `.vega-lite`                           | 7     |
| `eye`              | `eye-fill`                 | reused        | the `preview` tab's strip mark                            | 7     |
| `folder`, `doc`    | `folder-line`, `file-fill` | reused        | the `@` menu's rows                                       | 4     |
| the app's own mark | —                          | reused        | the `subagent` sidebar row, from the child app's manifest | 8     |

Ash takes no row: its rail mark is the `icon.svg` it ships (D-a), and an app that ships
one never spends a role.

### What this plan provides to others

- `admitTools` and `GET /session/:id/harness` — plans 01 and 02 render the row; plan 07
  sizes connectors against the same measurement.
- `GET /skill` with `session` optional, and `AgentInstance.skills` — plan 08's Skills
  page reads the session-less form, which slice 5 builds.
- `GET /fs/find`, the `find` core tool, and a session-scoped workspace resolution on the
  platform side — plan 06's coding surfaces.
- `ToolResultEntry.wrote[]` — the absolute paths a turn created or changed, filled by the
  loop from `ToolRun.wrote(path)`. Plan 06's turn-link slice reads it for "Changed 3
  files" and for the diff filter, rather than re-deriving the list from each `write`/`edit`
  call's `ToolItem.arguments`, which carries the model's own string and may be relative to
  a root the client does not hold.
- `sessions.spawn` with `spawnedBy`, minted and rendered — the router app §10 asks for,
  and any app that delegates into another.
- `AppManifest.icon` and `AppToolDecl.icon` as live fields, and a route that serves an
  SVG or a PNG — every app's mark, in the rail, on its settings plate, in the grant list
  and in the transcript, with no id known to the shell.
- `AppToolDecl.minParams` and the `params` the harness reports — any app whose tool is
  only worth offering on a large model.
- The `artifacts` connector and the per-artifact document behind it — any app that wants
  a page that runs, whether or not Ash is installed.
- `Diagram`, `Chart`, `ArtifactCard` and the wired-in `CodeBlock` — every markdown
  surface in the product.

---

## Build order

Which ask each slice answers:

| Ask                                                            | Slices                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Rename Chat to Ash, make it the default                        | 1                                                                                                                                                                                                                                                      |
| Adapt to the model; more tools when more context is available  | 6                                                                                                                                                                                                                                                      |
| Tag files in a workspace folder                                | 3, 4                                                                                                                                                                                                                                                   |
| Slash commands for skills                                      | 5                                                                                                                                                                                                                                                      |
| Artifacts and inline visualisations                            | 2, 7, 9                                                                                                                                                                                                                                                |
| AI-powered artifacts, meaning an artifact that calls the model | none — deferred. Q36 was answered on 2026-09-05: an artifact reads and draws, and the agent is what calls the model; the trigger is in Deferred. Slice 9's interactive artifact is the running half of the ask, and it runs without reaching the model |
| Subagent view in the sidebar                                   | 8                                                                                                                                                                                                                                                      |

**1. Ash leaves the tree, and no app id is hard-coded. [agent]**
_Goal:_ Ash is an ordinary app, installed like any other, and the product has no
favourite.
_Changes, in Ash's own repository:_ today's `bundled/chat/` becomes the Ash app under the
MIT licence — `app.json` `id: "ash"`, `name: "Ash"`, `agent.name: "Ash"`,
`agent.model` declaring `kind: 'chat'` with the capabilities `tools` and `vision` and no
model list, `contributes.main.title`, `license`, an `icon.svg` of its own,
`disclosures.pathsOutsideDataRoot: ["~", "~/Hearthscale/Ash"]`,
`contributes.corePanels: ["browser", "files"]` kept as it is, which 06-2 turns into the
launcher's switch and 06-3 and 06-6 add `diff` and `terminal` to,
`recommends: ["browser", "schedules"]` — the browser connector Ash already recommends and
the schedules plugin 07-11 attaches by that same list, with the artifacts plugin's id
added by slice 9 — the persona layer of D-a,
**`backend.js:24`'s `root.label.includes('~/Hearthscale/Chat')`** and every other `Chat`
or `chat` literal inside the app folder — the workspace lookup is the one that silently
removes `bash` when it misses, because `shellRef` becomes `null` and `home` falls to
`roots[0]`.
_Changes, in this repository:_ `bundled/chat/` is deleted, so `installBundledApps`
(`boot.ts:453`) installs `bundled/browser` and the `schedules` plugin plan 07 ships and
nothing else; the auto-enable at `boot.ts:283-287` goes; `POST /session` requires
`body.app` and refuses by name without it (`server.ts:322`); `Shell.tsx:124` starts
`selAppId` at the first enabled app that contributes a `main` view and `Shell.tsx:314`
selects that app's first session; `Shell.tsx:358` draws the app's own mark — the file
`AppManifest.icon` (`packages/contract/src/app.ts:139`) names, fetched with the bearer
token, held as a data URL and set as an `<img src>` — and `PlugGlyph` when a manifest
names none, never the brand `Mark`; `GET /app/:id/ui/*`'s allow-list gains `icon.png`
(`server.ts:1128`), `hearthscale pack` copies whichever icon file the folder holds
(`apps/hearthp/src/cli.ts:85-86`), and the folder-shape comment at
`packages/contract/src/app.ts:5` names both;
`contributes.main.icon` (`:49`), `contributes.toolViews` (`:67`) and
`contributes.commands` (`:72`) are deleted with their schema keys, their SDK members
(`packages/app-sdk/src/index.ts:226`) and the route that reads the last
(`apps.ts:1385`) — the first is a second way to say what the manifest's `icon` now says,
and the other two are declared surfaces no client reaches; `AGENTS.md`'s layout table
loses `bundled/chat`.
_Verify:_ `hearthscale dev <the Ash checkout>`; the app installs, the rail draws the
`icon.svg` the folder ships and not the brand mark, a session starts in it, **one shell
command runs in `~/Hearthscale/Ash`**, and `read` still reaches a file in the home folder
outside the workspace. Swap the icon for an `icon.png` and confirm the rail draws that,
and that `hearthscale pack` carries it. Put a `<script>` inside the SVG and confirm
nothing runs. Confirm the enable card lists the disclosed path. Remove the
app through `DELETE /app/leftover/ash` and restart: nothing re-enables anything, the rail
is empty, and `POST /session` with no `app` is refused by name. Start the product with the
network off and no app installed: every window and settings page reads, the rail is empty
and no session can start. The Marketplace's one-line refusal is 07-7's verification,
because no Marketplace surface exists when this slice lands. Open the browser plugin's
realm and confirm it still loads.

**2. Fenced diagrams and charts. [agent]**
_Goal:_ every model, whatever it is, can draw.
_Changes:_ add `mermaid`, `vega-lite`, `vega`, `vega-interpreter` to `packages/ui`; new
`Diagram.tsx` and `Chart.tsx` with dynamic imports, Mermaid at `securityLevel: 'strict'`
with its SVG sanitised before insertion and Vega rendering through its own DOM API;
`packages/ui/CLASSES.md` and `.design-sync/config.json` rows added and `packages/ui`
rebuilt; `ChatView.tsx:1875` gains a `components` map routing `mermaid`, `vega-lite` and
every other fence to `CodeBlock`; one static prompt layer in Ash's `backend.js` naming the
two fences.
_Verify:_ ask Ash for a flowchart of the boot sequence and a bar chart of three numbers;
both render in the transcript. Paste a broken Mermaid source; the source shows with a
reason and the transcript keeps scrolling. Paste a Mermaid node label holding
`<img src=x onerror=…>`; nothing executes. Open an app realm (the browser plugin's) and
confirm it still loads.

_Found while building, 2026-09-07:_ Mermaid draws its labels as SVG text
(`htmlLabels: false`) and the sanitiser allows the SVG vocabulary only. DOMPurify does not
count `foreignObject` as an HTML integration point, so every HTML label inside one is
removed and the diagram comes out with empty boxes; turning the HTML labels off is what
makes the label survive, and it also leaves nothing HTML in a model-authored diagram at
all.

_Found while building, 2026-09-07:_ `vega.parse(spec, config, { ast: true })`. Without
`ast`, Vega compiles its expressions to code, `vega-interpreter` cannot read it, and the
view runs to an empty chart with no error. The frame — background, type, axis and legend
ink — comes from the scope's tokens through Vega's config; the marks keep Vega's own
palette, which carries data.

_Found while building, 2026-09-07:_ The `components` map replaces the `pre` the parser
emits, because each of the three renderers presents the fence body itself. That makes
`.hs-md pre` and `.hs-md pre code` unreachable, so both go, and `CodeBlock` gains a
`reason` prop for the one line the failed render says. The map is
`apps/desktop/src/renderer/src/markdown.tsx`: `AppMainView.tsx` renders markdown on the
same path, so one map serves both surfaces. `CodeBlock`'s own type sizes become `em` in
the same change, because the rule that went carried the reply's scale and the component
that replaces it must carry it too.

**3. The workspace walker: `GET /fs/find` and the `find` core tool. [agent]**
_Goal:_ one bounded, confined search, reachable by the client and the model.
_Changes:_ new walker module in `packages/platform/src` that prunes `denyRead`,
dot-folders and `node_modules`; `GET /fs/find?session=&q=&limit=` beside `/fs/list` in
`server.ts`, resolving the root from the session as `sessionCwd` does and answering
workspace-relative paths; `packages/agent/src/tools/find.ts` as `findTool(root, roots,
deny)` wired into the file kit beside `read`/`write`/`edit`, with `path` confined by
`confine(root, path, roots)`; **`pathOf` (`packages/platform/src/consent.ts:239`) gains
`find`**, so the deny-read floor reaches the sixth core tool in the same commit that adds
it and never trails it by a slice; `boot.ts` hands `denyRead` to `AppSupervisor`.
_Verify:_ in `~/Hearthscale/Ash`, ask Ash to find every `.md` file; the tool runs silently
(no card) and returns paths. Ask Ash to find files in your Chrome profile folder; the tool
refuses and the model says so in words. Call the route with a session id whose app has no
workspace; it refuses by name. Confirm the walker returns nothing from a `denyRead`
subtree even when that subtree sits inside a granted root.

_Found while building, 2026-09-07:_ The walker is `packages/agent/src/walk.ts`, not a
module in `packages/platform/src`. The route and the tool run on one walker, and
`packages/agent` may not depend on `packages/platform`, so the shared module goes in the
package the other one already depends on; the platform reaches `walkRoot` and
`rankMatches` through `@hearthscale/agent`.

_Found while building, 2026-09-07:_ `confine(root, path, roots)` does not refuse a Chrome
profile folder: Ash's file kit is rooted at the home folder, and the profile sits inside
it. So `find` refuses a `path` inside `denyRead` itself, by name, on top of the ask
`pathOf` raises at the gate — the walk never enumerates a deny-read subtree, and an
approval of that ask cannot turn the search into a way to list a credential store.

_2026-09-07:_ The route resolves the root through one public method,
`AppSupervisor.sessionWorkspace(appId, sessionId)`, which `sessionContext` reads too;
`sessionCwd` stays private, because its own answer is a shell's working directory and a
root other than the workspace is used as given.

**4. `@` mentions in the composer. [agent]**
_Goal:_ tag a workspace file by typing, without inventing an authority.
_Changes:_ `api.ts` gains the `GET /fs/find` client, in the slice that has its first
caller; new `composer-trigger.ts` and `ComposerMenu.tsx` in the renderer, with T3's
line-start `/` rule and token-start `@` rule, the 512-character bound, the quoted form for
any path holding whitespace, separators normalised to `/`, and a trailing space on
insertion; `ChatView`'s textarea gains the trigger, the menu and the re-scan; `sendText`
merges resolved mentions into `attach` as workspace-relative strings; `appendUserEntry`
(`server.ts:1492`) resolves a relative entry against the **session's workspace** instead of
the daemon's cwd, refuses one that escapes it, and refuses any entry inside `denyRead`
— the confinement check that is missing today.
_Verify:_ type `@` in a session filed to a project; the menu lists that project's folder
only. Select a file with a space in its name; the draft shows the quoted form and the file
attaches. Send, and confirm the chip, the `file` part in `GET /session/:id/entries`, and
the new `fs.read` grant in Permissions. Type `@here` and `@scope/pkg` and send; neither
attaches anything and neither warns. Delete the mention text before sending; the file is
not attached. Post a message whose `attach` holds `../../Windows/System32/config`; the
route refuses.

_2026-09-07:_ Both menus are session-scoped, because `GET /fs/find` and
`GET /skill` both are, so neither opens on the unsaved screen: starting a session
on `@` would write the record "starting a session is an intent, not a record"
keeps unwritten. The first send creates the session and both work from then on.

_2026-09-07:_ The walker answers folders as well as files and the menu draws them
with the `folder` mark, so a folder row is drawn dimmed and inert: a mention names
a file, and "Attach external folder" is the path for a folder.

_2026-09-07:_ A mention draws no chip above the textarea. The chip row draws
`SessionMemory.attached`, and D-c adds no state there; the attachment is visible
where the send puts it, in the sent message's `Attached: <name>` line, and in the
`fs.read` grant.

**5. Slash commands for skills. [agent]**
_Goal:_ `/` lists skills and writes prose, and the same index answers a settings page.
_Changes:_ `SkillIndexEntry` gains `source` and `app`, set by the caller of `loadSkills`;
`AgentInstance` gains `skills(sessionId)` beside `prompt` and `tools`, resolved at the
turn boundary; **one `GET /skill` route in `server.ts` whose `session` query is
optional** — with a session it answers what that session's turn would carry, without one
it answers the whole index, every entry carrying `source` and `app` — over **one
accessor**, with **one place a name collision is reported**, a warning the route returns
beside the listing and the platform log records once; `api.ts` client; the same
`ComposerMenu` gains the `/` trigger and the skill item.
_Verify:_ put a `SKILL.md` in `<data>/skills/`, restart the platform, type `/` and pick
it; the draft reads `Use the <name> skill: `. Send a task; the transcript shows the model
calling `read` on the skill's handle before it acts. Type `/` mid-line after other words;
no menu opens. Add a second skill with the same name in an app's `skills/`; the menu shows
one row and the platform log warns. Read `GET /skill` **with no `session`** and confirm it
returns both skills with their `source` and `app`, and the same collision reported once —
the listing 08-7 draws.

_2026-09-07:_ The accessor is `skills()`, and it answers
`{ carried, found, collisions }`. It takes no session id, because the index is one
host's and does not vary by session, and `GET /skill` with no session must call it
with none — a session id there would be an invented input. `carried` is the
collision-resolved index the prompt composes from and the session listing returns;
`found` is what the app's folders and the user's hold between them, which is what
the whole-index listing must return, since it shows both skills of a collision while
a turn carries one. The collision is recorded once where it is found — in `init` for
the user's folder, at host start for an app's — and the log carries the names only,
never a path.

_2026-09-07:_ On the shipped 4B chat model a `/` prompt does not make the model
read the skill's handle: it answers from the index line, which carries the name and
the description. The handle itself resolves — asked for `file:<handle>` by name, the
`read` tool returns the SKILL.md body — so the mechanism holds and the judgement is
the card's.

**6. The harness. [agent]**
_Goal:_ the tool set adapts to the model, automatically and visibly.
_Depends on:_ plan 01's per-turn model resolution and its per-model `contextLength`
setting, without which the harness measures the wrong model's window and no small window
can be produced by hand; and plan 02's capability flags on a catalogue row, without which
an app's requirement cannot be checked.
_Changes:_ `admitTools` in `packages/platform/src/harness.ts`; `runSessionTurn` reordered
to resolve the model first and to keep `maybeCompact` before `store.modelView`, both on
the resolved window; `agent.prompt(sessionId, { contextTokens, tools })`;
`toolBudgetRefusal` folded into `admitTools` and its text rewritten to name the mandatory
cost and the budget; an install-time manifest check that an app declaring its own tools or
`uses: tools.*` also declares the `tools` capability, which is this plan's alone;
`GET /session/:id/harness`; the model chip menu row and the `+` menu's Connectors submenu
read it. The three fail-closed refusals D-b requires are already in place when this slice
lands — 01-3 refuses a row carrying no window with `model_unavailable`, and 02-3 validates
`body.model` against the merged catalogue and against the app's `agent.model` block — so
this slice adds no refusal of its own and only reads the resolved model.
_Deleted in the same commit:_ `a.tools.connectors()` from the SDK, the host, `AgentSpec`
and Ash's `backend.js`; `ctx.connectors.tools()` from the SDK, the host and
`apps.ts:954-955`; `AgentSpec.defaultPanel`; `AgentSpec.compactionKeep`; and the
`a.tools.connector(slot, …)` sentence wherever it appears in code and canon. Those three
go here, in phase 6, so plan 07's connector page inherits the deletion rather than
repeating it. `apps.ts:745`'s `.catch(() => 16_384)` and `Shell.tsx:531`'s `?? 16384` are
deleted by 01-3 in phase 2, which is where the resolved window arrives; this plan states
the rule and deletes nothing twice.
_Verify:_ with the shipped 16,384-token chat model, attach the browser plugin to Ash and
confirm all 19 `browser_*` tools reach the model and the chip row says how many tokens
the tool block took. Set the chat model's `defaults.load.contextLength` to 6,000 in
`hearthd`'s catalogue, reload it, and confirm `instance.contextLength` reads 6,000, the
browser is dropped whole, the chip names it with its measured cost, the `+` menu marks the
row, and Ash still answers with its core tools. Set it to 1,000, reload, and confirm the
turn is refused with the mandatory cost and the budget named, and a `notify` frame. Select a model id that is not in the catalogue; the turn fails with a card naming
it and no `settings` entry is written. Select a cloud model, whose window `hearthd`
reports as `0`; the turn fails with a card saying the window is unknown, and it names the
model. Give that cloud model a real window and confirm its tool set is the one a local
model of the same size gets. Point Ash at a model whose row carries no `vision`
capability; the turn is refused with a card naming the model and what it lacks, and the
same model still runs a session of an app that asks for no vision.

_2026-09-07:_ `admitTools(tools, card)` takes the whole resolved card rather than
`{ contextTokens, params, hosted }`. All three values are fields of the card the turn
already holds — `contextTokens`, `params` and `location` — so slice 8's step 1 reads
`card.params` and `card.location` without changing the signature, and the refusal names
the card's own name.

_2026-09-07:_ `admitTools` answers the whole connector walk, `connectors: { id, tools,
tokens, admitted }[]`, instead of a `dropped` list. `GET /session/:id/harness` serves
exactly that shape, and a second field holding the same measurement is a second place it
could disagree with itself.

_2026-09-07:_ The route serves six fields: `model`, `contextTokens`, `params`,
`budgetTokens`, `mandatoryTokens` and `connectors`. `params` costs nothing — it is on the
card. `withheld` is not served and `admitTools` does not answer it: nothing declares
`minParams` until slice 8, and an always-empty list is a stub for a capability nothing
calls. Slice 8 adds the field with its only producer.

_2026-09-07:_ `agent.prompt` keeps the `(sessionId, card)` signature 02-3 gave it and
gains no `tools` parameter. The resolved window reaches the prompt composer as
`card.contextTokens`, which is what budgets the skills index, and no prompt layer reads
the admitted tool set; a parameter nothing reads is dead code. The order D-b requires
does land: the tool set is admitted before the prompt is composed, and `maybeCompact`
still runs on the same window before `store.modelView`.

_2026-09-07:_ The `a.tools.connector(slot, …)` sentence is deleted from `server.ts`, the
only place it was ever stated as canon. Its other occurrences are records of the
deletion — this plan's own D-b, plan 07's supersession list and the README's table — and
`docs/archive` is never written to. `.design-sync` never named it. `AgentBuilder.panels`
and `AgentBuilder.compaction` go with the two `AgentSpec` fields they set, in the SDK,
the host and `examples/coding-app/backend.js`, which called `a.panels.default('diff')`:
a builder method whose only effect was a field nothing reads is dead with it.

_2026-09-07:_ The Verify's 6,000- and 1,000-token windows could not be produced as
written: 01-6, which exposes the per-model load setting, is a phase 11 slice, and
`hearthd` reads `defaults.load.contextLength` once at start, so a smaller window needs
the Server app stopped, which the other agents' turns run on. The same three cases were
verified on cards the machine already carries. The drop: Ash on
`hearthd/hearthscale/qwen3-0.6b` (8,192 tokens, budget 2,048) drops the browser whole —
`{ id: 'browser', tools: 19, tokens: 1756, admitted: false }` — while its six core tools,
769 tokens, still ride and the model answers with them. The refusal: a scratch app whose
own 20 declared tools cost 3,120 tokens, over the same 2,048 budget, ends the turn with
`assistant { stop: 'refused' }` and the `notify` frame. What is measured is the ratio of
the mandatory block to the budget, which is what the harness decides on; how the ratio
was reached — a smaller window or a larger tool block — changes nothing in the code the
case exercises.

_2026-09-07:_ The chip row measures the session's **durable** model, because the route
resolves the card the next turn would run on and a model picked in the menu reaches the
session only with the next message. The row is a measurement of the turn as the platform
would run it, so it takes no query parameter naming a card the session has not chosen.

_2026-09-07:_ `ConnectorInfo.tokenCost`, which the connector page draws, summed the
characters of every pinned definition and rounded once (1,759 for the browser), while
`admitTools` rounds each definition and sums (1,756). Both read one `definitionCost`
from `harness.ts` since the same day, so the page and the chip name one number; plan 07's
`ConnectorTool.tokens` reads it too.

**7. Artifact cards and the `preview` panel. [agent]**
_Goal:_ a file the agent wrote is a thing you can look at.
_Changes:_ `ToolRun.wrote(path)` in `packages/agent/src/types.ts`, called by `write` and
`edit` with their confined absolute path; the loop collects it into
`ToolResultEntry.wrote?: string[]`; `ArtifactCard` in `packages/ui` plus its `CLASSES.md`
and `.design-sync` rows; the three new icon roles `table`, `diagram` and `chart` as
`remix()` calls in `packages/ui/src/shell-icons.tsx`, with
`packages/ui/scripts/remix-icons.mjs` re-run and the regenerated
`packages/ui/src/remix-paths.ts` committed, a `CLASSES.md` row and a
`.design-sync/config.json` entry each, and `packages/ui` rebuilt, all in one commit; `ChatView` draws the card from
`wrote[]`; `RightPanel`'s body ladder gains the `preview` arm for `.md`, `.csv`,
`.mermaid` and `.vega-lite` only, reading bytes through `GET /fs/read`; `PanelTab` gains
`path?: string`; a card for a `NATIVE_VIEW_EXTS` type opens the files panel's existing
viewer instead; one static prompt layer with the artifact criteria; **the artifact
budget §5.6 promises, enforced here** — two shipped ceilings in one `const` block, per
session and per data root, measured over `files/` when `ToolRun.file` writes and refused
by name in the `tool_result` when either is reached, so the sentence stops being a promise
nothing keeps.
_Verify:_ ask Ash to write a two-page report as `report.md` in its workspace; confirm the
card with the `doc` mark, click it, and read it in the `preview` panel. Ask for a chart as
`spend.vega-lite`; the card carries the `chart` mark and the panel draws it. Ask for a
diagram as `flow.mermaid`; same. Ask for a picture; the card opens the **files** panel's
viewer, not `preview`. Ask for a list of five things; confirm it stays in the transcript
and no file is written. Ask it to revise the report; confirm the same path, a second
`tool_result` carrying it, and the panel showing the new text.

_2026-09-07:_ The two ceilings ship as **256 MiB per session and 2 GiB per data root**,
one `const` block in `session/store.ts`, measured over every session's `files/` folder on
each `saveArtifact` and refused in words the model reads: "the artifact budget for one
session is 256 MB and this session already holds 256 MB". A session is one conversation's
pictures and spilled output, and a data root is every conversation on the machine, so the
root ceiling is eight sessions' worth.

_2026-09-07:_ **A `create_image` picture raises no card.** The image goes to the session's
`files/` and the `tool_result` names it in `files[]` — §5.6's artifact — so `wrote[]` is
empty and the transcript draws it inline through `IMAGE_MARKER`, as it always has. The
card's `NATIVE_VIEW_EXTS` arm belongs to a picture the agent **writes into the workspace**,
which is what the verification exercised with a `badge.svg`: the card carries the `image`
mark and opens the files panel's viewer at that path.

_2026-09-07:_ `PanelTab.path` was already there — the tree, a turn's output and an app all
set it — so the slice adds only the `preview` arm beside it, and `'preview'` joins the
kind's comment. The panel reads through `GET /fs/read`, which serves the first 256 KiB of
a file; a rendering artifact past that size is drawn from its head.
_Goal:_ Ash delegates — to itself or to another app — and the sidebar shows the children.
_Changes:_ `spawnedBy` on `SessionHeader` and `SessionSummary`; the index column and
**`FORMAT` 2 → 3** in `session/index-db.ts`; `store.create` signature; `store.list`
gains `spawnedBy`; `GET /session?spawnedBy=`; deleting or archiving a parent deletes or
archives its children, on the session route and on `DELETE /app/leftover/:id`; the
`sessions.spawn`, `sessions.continue` and `sessions.wait` RPC handlers in `apps.ts` and
their `ctx.sessions` members in `app-host.cjs`; `sessions.context`, `onRewound` and
`onForked` deleted from the SDK and the host; the `sessions.spawn` grant with subject
`app:<target>` minted on the first spawn into another app;
`uses: ["sessions", "sessions.spawn"]` added to Ash's manifest; a
`delegate({ task, title, app? })` tool in Ash's manifest and backend with
`timeoutMs: 630000` and `minParams: 100_000_000_000`; `AppToolDecl.minParams` in the
contract and in `app.schema.json`, the withholding rule in `admitTools` with its
hosted-row admission, and `params` and `withheld` on
`GET /session/:id/harness` — the rule lands with its only declarer and never before it;
`AppToolDecl.icon` in the contract and in `app.schema.json`, checked at install against
the 20 chat role names 09-2 published, with the transcript drawing that role in place of
`ACTION_ICON`'s `other` (`ChatView.tsx:396`) — Ash's `delegate` declares one, so the field
lands with its first declarer;
`Sidebar.tsx` gains the `subagent` row kind and its height constant; `ChatView` gains the
spawn card.
_Verify:_ restart after the manifest change and confirm the app shows `needs-review` with
two enable-card lines reading `uses: sessions` and `uses: sessions.spawn`; approve them.
Ask Ash to research two topics at once; two rows appear under the selected session with
rotating arcs, the parent's card counts them, and both children are selectable. Confirm
the index file was rebuilt, not altered. Ask a child to write a file; its consent card
opens in the child's transcript and the parent's card shows "1 needs you". Ask Ash to
delegate into another installed app; the grant card opens once, the child runs under that
app's principal, and the row appears in Permissions under "Other". Ask a child to
delegate; the tool returns `sessions.depth` and the model says so in words. Ask for five
children; the fifth is refused by name. Delete the parent while two children are live;
both children go with it and `GET /session?spawnedBy=` returns nothing. Switch the session
to a model whose row carries fewer than 100 billion parameters, and then to a
bring-your-own runtime row that carries no count at all: in both, `delegate` is absent
from the request, the model never mentions it, and the chip's harness row names the tool
and the size it asks for. Switch to a hosted model whose row carries no count; `delegate`
is in the request and a child session runs on it. Declare an unknown tool-mark name in
Ash's manifest and confirm the app refuses to install, by name.

_2026-09-07:_ `ctx.sessions.spawn({ parent, app?, title? })` creates the child and carries
no message; `continue(id, text)` writes the first user entry and starts the turn; `wait(id)`
answers `{ text, stop }`. The SDK's dead `spawn({ text })` shape would have left `continue`
with no caller, and this slice implements each of the three or deletes it. `delegate` calls
all three in that order.

_2026-09-07:_ The app supervisor reaches the turn machinery through one late-bound seam,
`options.turns.post` and `options.turns.wait`, bound in `boot.ts` to the server's `postTurn`
and `awaitTurn` exactly as the scheduler's `fire` is: `runSessionTurn` and `appendUserEntry`
live in `server.ts` and the supervisor is built before the server exists.

_2026-09-07:_ The enable card gains **three** lines, not two. A declared tool is a consented
fact of its own, so `consentedFacts` emits `tool:delegate:::` beside `uses:sessions` and
`uses:sessions.spawn`, and the review card names all three.

_2026-09-07:_ Fan-out counts the parent's existing children, not the ones with a turn
running. `delegate` blocks until its child's turn ends, so a running count never reaches
four and the cap could never refuse anything.

_2026-09-07:_ The transcript's spawn card is drawn once, at the tail, from the session's
children — not one card per `delegate` call. Nothing in the log names the child a call
created: the client learns a child from `GET /session?spawnedBy=<id>`, and putting the id
into the `tool_result` would be a contract field for the client's benefit alone.

_2026-09-07:_ `POST /ask/:id` admits a `sessions.spawn` grant whose subject is `app:<id>`.
The route resolves every other subject it takes as a filesystem path, which on this one
would have made the subject an absolute path ending in `app:coding`, and the broker's
label reads "start sessions in <app>": the subject of that capability is an app, not a
path.

_2026-09-07:_ The closed list of transcript role names lives in `packages/contract/src/app.ts`
as `CHAT_ICON_NAMES`, beside `CORE_TOOL_NAMES`: `parseAppManifest` is the install check and
`packages/contract` depends on nothing, so it cannot read `packages/ui`'s table or the
schema file. `app.schema.json` publishes the same names as the `chatIcon` enum, and
`AppToolDecl.icon` is typed to them.

_2026-09-07:_ The `needs-review` case cannot be produced on a dev-linked app: `devLink`
accepts the manifest's facts outright, because the dev-link card is the consent. It was
verified on an installed folder — a copy of Ash's manifest as `ashrev` under the scratch
root's `apps/`, enabled with the old `uses`, then rewritten with the new one, which parked
it in `needs-review` with the three lines above.

_2026-09-07:_ The hosted-row and runtime-row cases could not be exercised on this machine
and are not verified. Every card here is built from a `hearthd` catalogue, and
`inference.ts`'s `location()` answers `local` or `lan` and never `cloud`, while every other
provider kind is added as an error record with no models — so no card can carry
`location: 'cloud'`, and a row with no count that runs on a machine (the one local card
that states no `params` is the image model) is refused a turn for its kind before the
harness sees it. The branch that decides both is one line of `admitTools`:
`card.params === undefined ? card.location === 'cloud' : card.params >= tool.minParams`.

_2026-09-07:_ The depth refusal reaches the model as the tool error `sessions.depth`, but
the 4-billion-parameter card does not "say so in words": it repeated the same refused call
430 times until the turn ended in an error. The cap holds; what the model does with a tool
error is the model's.

**9. Interactive artifacts, as a plugin of Ash's. [agent]**
_Goal:_ an artifact that runs, and any app can have one.
_Depends on:_ plan 06's `panel.place` minting slice, without which the plugin's panel can
be contributed but never placed — so slice 9 lands after it, not in the phase the other
Ash slices sit in.
_Changes, in the artifacts plugin's own repository:_ a new app with no sessions, released
and listed as its own marketplace entry (D-a) — `publishes: { connector: 'artifacts' }`,
one tool `artifact_show(path)`, `contributes.panels: [{ id: 'artifact', kind: 'own',
offersTo: '*' }]`, its own `icon.svg`, `license`, and `disclosures.network` stating what an
artifact may reach.
_Changes, in Ash's repository:_ `recommends` gains the plugin's id, which is a consented
fact, so the installed app shows one review card with that line.
_Changes, in this repository:_ a document route beside `GET /realm/:id` in `server.ts`
serves one artifact per document on the app's own partition, with `script-src` computed
over that artifact's own inline script hashes, over bytes read with the confinement and
deny-read checks `GET /fs/read` performs, **against the roots of the app whose session
called the tool**; `.html` renders there and in no other surface.
_Review before it lands:_ the artifact document is read against the token path — it loads
on the plugin's partition and never the shell renderer's, its CSP names only that
artifact's own hashes, it receives no bridge to the model, its network is what the
plugin's manifest discloses, and the path it serves is one the calling app could already
read.
_Verify:_ dev-link the plugin from its own checkout with `hearthscale dev` and ask Ash to
build a small interactive page; the marketplace path — the plugin offered as a row under
Install on Ash's recommendation — is verified in 07-7 and 07-11. Confirm it opens in the
panel, that its own script runs,
that its network access matches `disclosures.network`, and that it cannot reach the
platform token. Ask for an artifact whose path is outside the calling app's roots; the
document route refuses. Edit the artifact by hand and reload; the recomputed hash still
admits it. Attach the `artifacts` connector to another app; `artifact_show` appears in
that app's tool set under its own per-connector grant. Detach it; the tool disappears.
Disable the plugin; the connector goes with it, and Ash keeps working without it. Remove
Ash and confirm the plugin still installs and still serves the other app.

_2026-09-08:_ The document route is `GET /artifact/:id` and it answers **before the bearer
token**, like `GET /realm/:id`, because the panel frames it and a realm sends no header.
So the id is the whole authority: the core mints 16 random bytes when the tool runs, holds
`{ path, caller, provider }` against it, and the URL names neither the path nor the caller.
A route that took a path and an app id in its query would have been an unauthenticated
reader of every file the named app can open, which is the token path this slice's review
asks about.

_2026-09-08:_ The mint is `run.artifact(path)` on the tool run — one host RPC beside
`run.file`, `ToolRunContext.artifact` in the SDK. It reads the caller from the running
published call exactly as `ctx.schedule.*` reads its subject (`subjectOf`), so the caller
is never a parameter, and it applies `GET /fs/read`'s two checks against that caller before
it answers an id. D-h's "nothing in the app contract changes" holds for the transport, the
attachment, the grants and the pinning; raising an artifact needed this one member, because
the plugin cannot mint an unguessable id the core will honour.

_2026-09-08:_ **The `script-src` covers the artifact's inline event handlers too, with
`'unsafe-hashes'`.** A model writes `<button onclick="…">`, which is inline script that no
`<script>` hash reaches, so the page drew and the button did nothing — the inert artifact
D-h set out to prevent, in another form. Every quoted `on*` attribute value is hashed
beside every inline `<script>` body, character references resolved as the parser resolves
them, and `'unsafe-hashes'` is added only when the document holds one. Nothing outside that
one file is admitted.

_2026-09-08:_ The realm CSP gains `frame-src 'self'`: `default-src 'none'` blocked every
frame, and the artifact document is a frame the panel opens on this platform's own origin.
The panel's frame carries `sandbox="allow-scripts"` and **not** `allow-same-origin`, so the
document runs on an opaque origin — `window.hearthscale` is undefined in it, reading
`window.parent.hearthscale` throws, and `document.cookie` is refused.

_2026-09-08:_ The plugin discloses `network: []`, so an artifact is served
`connect-src 'none'` and reaches nothing. The disclosure read is the **plugin's**, not the
calling app's: what an artifact may reach is what the plugin's enable card promised.

_2026-09-08:_ One artifact per providing app. The core drops that app's previous record on
each mint, so the id a panel last loaded stops resolving, and the plugin's own record —
`{ id, name, path }` in `ctx.store`, with an `app:artifacts/shown` event — is what the
panel reads. The panel knows no host app, so a plugin placed in two windows shows the
artifact it last raised in both.

_2026-09-08:_ `ConnectorSupervisor.teardown` now clears the runtime's tool list.
`toolsFor` composes from `runtime.tools`, and a disabled app-backed connector kept its
tools there — so disabling the plugin left `artifact_show` in every attached agent's
request, calling it only to fail. "The connector's lifetime is the plugin's enablement"
now holds in the tool set as well as in the connector page's state.

_2026-09-08:_ `.html` renders in the artifact document and in no other model-authored
surface, confirmed against the code slice 7 landed: `artifactKind` finds `.html` in
neither map, so a `wrote[]` naming one draws no card, and `previewKind` returns null, so
the `preview` panel draws nothing for it. The files panel's `file:///` `<webview>` keeps
`html` in `NATIVE_VIEW_EXTS`, which is D-h's own distinction — a file the person chose.

---

## Open questions for Simon

None. Everything this plan asked is answered and stated above as a decision: the id is
`ash`, depth is 1 and fan-out is 4, Ash's repository belongs to the account that owns the
registry, a first run with no network shows the offline state and installs nothing, a
hosted row that publishes no parameter count is large enough to delegate (2026-09-06),
GitHub reaches an agent as one MCP connector rather than as a plugin of Ash's
(2026-09-06), and `contributes.corePanels` stays in the contract as the launcher's switch
plan 06 builds, with `preview` opened by a card and never by a launcher row (2026-09-06).
Every slice in the build order is `[agent]`.

---

## What the older documents say that this plan supersedes

The statements below stop being true when this plan is built. Nothing here is an
amendment; it is the list. The launch plan is approved: `PLATFORM.md` and
`DESKTOP.md` are archived under `docs/archive/` and the canon rule in `AGENTS.md`
and `CLAUDE.md` names `docs/launch/` (2026-09-06), so this list is a record of
what was retired and nobody edits either document.

### `docs/archive/PLATFORM.md`

- **§7.9, the service table** (`docs/archive/PLATFORM.md:1382`): "Chat | first-party app, shipped
  enabled; `bundled/chat`, installed into `<data>/apps/chat`". The app is Ash, it is not
  shipped with the product, and the platform enables nothing by itself.
- **§12, repository and naming** (`docs/archive/PLATFORM.md:1890`, `:2069`): the entries that place the
  app at `bundled/chat`. The folder leaves this repository for Ash's own.
- **§8, the tool-definition budget** (`docs/archive/PLATFORM.md:1588-1596`): "In order:
  `a.tools.connector(slot, { include, max })` narrows at composition; … and only then is
  the turn refused with `budget.tools`". There is no app-side narrowing: admission is
  measured at the turn boundary and whole connectors are dropped before anything is
  refused. The same passage measures the budget against "the chat model on this machine
  [which] has a 16,384-token context"; it is measured against the session's own model, and
  a model whose window is `0` or absent gets no turn at all.
- **§7, the agent builder** (`docs/archive/PLATFORM.md:1088`, and the call in the example at `:1098`):
  "`a.tools.connector(slot, { include, max })` narrows before the budget refuses (§8)".
  The method exists in no SDK and leaves the contract.
- **§7.2, the manifest table** (`docs/archive/PLATFORM.md:923`, `:927`): `icon` sits among the fields
  that are merely "shown", and `contributes.main` carries an `icon?` of its own. The
  manifest's `icon` is the app's mark, drawn wherever the app appears and served as an
  SVG or a PNG; `contributes.main.icon` is deleted, and no app names a role for its mark.
- **§7.3, `sessions.spawn`** (`docs/archive/PLATFORM.md:1059`): "Depth is capped at 1 and fan-out is
  small". Fan-out is four, named in one `const` block and refused by name.
- **§13, build status** (`docs/archive/PLATFORM.md:1991-1993`): "**`sessions.spawn`** (and the SDK's
  `continue`/`wait`): present in the capability union and the SDK types, with no handler
  and no child-grant narrowing. The router app is what builds it." This plan builds them,
  and `find` stops being a core-kit name with no implementation.
- **§5.6, artifacts** (`docs/archive/PLATFORM.md:650-653`): "Generated images, spilled tool output and
  anything a tool produces go to the session's `files/` and are named in the `tool_result`
  entry" is no longer the whole account. An artifact the person keeps is written into the
  workspace and named in `tool_result.wrote[]`; `files/` keeps what a tool produced for
  the model.
- **§5.6, the budget** (`docs/archive/PLATFORM.md:650-653`): "Artifacts have a budget per session and
  per data root, **visible in settings**". The two ceilings are shipped constants enforced
  in slice 7, and no page shows them: a number nobody may change needs no control, and a
  control that only reports would be a settings row with nothing to set.

### `docs/archive/DESKTOP.md`

- **D17, the composer `+` menu** (`docs/archive/DESKTOP.md:163-167`): a file offers itself from the
  files panel's tree or the native dialog. It now also offers itself from an `@` mention.
- **The Permissions "Other" list** (`docs/archive/DESKTOP.md:376-378`): "the three without a minting
  path (`connector`, `sessions.spawn`, `panel.place`) in an **Other** sub-list inside the
  app group — empty today; its presence is a bug signal, not a fallback". `sessions.spawn`
  gets a minting path and a row, and the row is correct rather than a signal.
- **The transcript's icons** (`docs/archive/DESKTOP.md:614-616`): "The transcript's marks come from
  Lucide (ISC) through `ChatIcon` in `packages/ui/src/chat-icons.tsx`, 16 px at a 1.8
  stroke". They are Remix line variants; `chat-icons.tsx` keeps its own role table, and an
  app may name its own marks in it.

### `docs/SOMEDAY.md`

Nothing. "Deferred tool loading" (`SOMEDAY.md:50-53`) stays unfired, because the harness
measures and walks where that entry needs a model that searches, and no other entry
becomes false.

---

## Deferred

| Left out                                                                     | Trigger that brings it back                                                                                                                                                                                  |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| An artifact calling the model                                                | a log record shaped like a turn to put the call in, and an artifact that cannot do its work without asking                                                                                                   |
| `render_chart` as a validated tool                                           | fenced specs failing often enough to annoy                                                                                                                                                                   |
| A named harness-level enum                                                   | the measured numbers stop explaining a dropped connector to the person reading them                                                                                                                          |
| A smaller tool set for a cloud model                                         | the first report that a cloud turn read a file the person did not expect it to read                                                                                                                          |
| `@` outside the workspace, and `@` on folders                                | a person asks for the same file from outside the workspace three times in a week                                                                                                                             |
| Built-in slash commands (`/model`, `/plan`)                                  | a second thing worth a command; today there is none, and the noun budget says no                                                                                                                             |
| Permanent nesting of child sessions in the sidebar                           | a person loses a live child when its parent is not the selected row                                                                                                                                          |
| A settings control over the artifact budget                                  | a person who needs a ceiling other than the shipped one. Slice 7 enforces both ceilings; only the control is left out                                                                                        |
| `ctx.files.read`                                                             | typed in the SDK, built by no host, and needed by nothing here. `ctx.models` is not deferred with it: an app declares what it needs from a model and never reaches one outside a turn, so plan 01 deletes it |
| Removing the `packages/harness` and `packages/protocol` leftover directories | housekeeping in whichever slice next touches `packages/`                                                                                                                                                     |
