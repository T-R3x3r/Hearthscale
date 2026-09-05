# Hearthscale — launch plan (2026-09-05)

## How to read this

This folder holds eleven category plans, numbered `01` to `11`, plus this master
plan and [`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md). Each category plan states
where the code stands today, what it copies and from whom, the design decisions
it proposes, a build order of slices, the questions it cannot answer, the canon
changes it carries, and what it defers. The research the plans are built on
lives beside them in `_research/`. **Nothing here is decided.** These are plans
for Simon to read and amend. No build starts until he has answered the questions
that gate the first phases, and a slice tagged `[needs Simon]` or `[blocked]`
does not start at all — an agent that starts one builds the wrong scope rather
than a smaller one. Every slice carries one of three tags: `[agent]` means it is
decided end to end and an agent can build and verify it alone; `[needs Simon]`
means a product, design or legal judgement inside the slice is open;
`[blocked]` means something outside this repository is missing — a machine, an
account, a certificate, a signature or a domain. There are **117 slices**: 54
`[agent]`, 45 `[needs Simon]`, 18 `[blocked]`, and **102 open questions**.

## The rules every slice follows

These are the repository's own rules, quoted from `CLAUDE.md` and `AGENTS.md`.
They are not softened here, and no plan may soften them.

1. **Comments describe the code, and nothing else.** Every comment must stand
   alone. Never refer to the conversation, the request, a review, or the change
   history — no "as discussed", "per the user", "new behavior", "previously",
   "no longer", "for now". A reader who sees only the file, with no knowledge of
   any chat, must fully understand the comment. Keep comments to an absolute
   minimum; a comment states a constraint the code cannot show, and is never an
   excuse for a shortcut or a workaround.
2. **No dead code.** No unused exports, unreachable branches, orphaned files,
   commented-out blocks, or code left stranded by another change. No stubs for
   capabilities nothing calls. If a change makes something pointless, delete it
   in the same change.
3. **No backwards compatibility, no graceful fallbacks.** Anything that no
   longer matches the main idea gets deleted and replaced. No compatibility
   shims, no aliases kept so old callers keep compiling, no migration code for
   old formats, no fallback branch keeping an old design alive, no invented
   default hiding a missing input. Ordinary runtime error handling is not a
   fallback.
4. **No programmatic tests.** No unit, integration, or browser tests.
   Verification is by hand, on the real machine, through the real UI. The vitest
   suites in `apps/api` and `packages/db` are frozen pre-greenfield code — do
   not extend them.
5. **Simplest wins.** Choose the simplest implementation that fully meets the
   current requirement. No speculative abstraction. Grow the system in layers on
   top of something that already works. Reach for the dependencies already in
   the project before adding or writing your own.

And, in the same standing:

- The product is named **Hearthscale** everywhere a user or a developer sees it.
  The daemons keep the hearth stem: `hearthd`, `hearthp`.
- **Every UI element comes from `packages/ui`.** No surface draws its own.
- **Every icon comes from Remix Icon** (https://remixicon.com/), named in
  `packages/ui/src/shell-icons.tsx`, never drawn by hand. A new mark is a
  `remix('role', 'name')` call, the `remix-icons.mjs` script re-run, a
  `CLASSES.md` row, a `.design-sync/config.json` entry and a `packages/ui`
  rebuild, all in one commit.
- **Pricing and legal are open areas and must not be assumed.** No plan invents
  a price, a licence allow-list, a privacy sentence or a terms URL.
- **A decision that is in neither canon plan is not decided.** Every change to
  `docs/PLATFORM.md`, `docs/DESKTOP.md` or `docs/SOMEDAY.md` is written down
  explicitly and dated, in the same commit as the slice that builds it.
- Branch `feat/greenfield` does not merge to `main` during the trial. There is
  no CI, so nothing is checked automatically — until plan 10 slice 7 adds one
  workflow that builds, signs and publishes releases and runs no tests.

## Build order across categories

Thirteen phases. The order is set by dependency first: nothing sits before the
thing it reads. Inside that constraint, work an agent can finish alone comes
early, and work that needs Simon's judgement or an outside prerequisite sits as
late as its dependents allow. Every phase names the slices it holds, why it sits
there, what it unblocks, and the questions that must be answered before it
starts.

### The dependency graph

Read `A → B` as "A needs something from B".

| Plan | Needs, and for what |
| --- | --- |
| 01 inference engine | 02 (who may add a cloud upstream; what the chip offers) · 03 (accounts; the dashboard's Account card) · 08 (the Compute page's copy) · 09 (the vocabulary the two new marks are reviewed against) · 10 (the installer that carries the engines, the notices, the signing, the update channel) |
| 02 cloud and the picker | **01** (the catalog with `capabilities.tools`, and the rewritten TypeScript client — hard) · 04 (only that the composer draws the chip from `turn/started`) |
| 03 account and pairing | **01** (`hearthd`'s bearer token and origin allowlist; the `inference.ts` rewrite; the provider-id spelling) · 02 (the Providers page's read-write shape) · 10 (a packaged install that carries `@number0/iroh`) |
| 04 Ash and the harness | **01** (a resolved model per turn with a real window) · **02** (the merged catalogue and the chip menu) · 05 (the `sessions.spawn` grant row) · 07 (a stable connector attachment order) · 08 (the Skills page; the artifact budget) · 09 (class names, tokens, three icon roles) |
| 05 permissions | 08 (the Permissions page's grouping; onboarding) · 09 (`CLASSES.md`, `.design-sync`, the `dist` rebuild) · **10** (the elevated Windows sandbox step, which decides whether the quiet tier exists) |
| 06 workspace surfaces | **05** (the level; the `terminal` ask kind inside 05's §4.5 rewrite; the connector row) · **07** (`installBundledApps` carrying `bundled/github`) · 04 (the composer's chip row) · 09 (the build ritual, two icon roles, the diff tokens) · **10** (`node-pty` packaged; `THIRD-PARTY-NOTICES.md`) |
| 07 store and connectors | **10** (a packaged install where `bundledAppsDir` is not a source path; the signing certificate) · 05 (the `consent.ts:170` decision) · 11 (the developer-policy page) |
| 08 settings and polish | **04** (a session-less `/skill` listing) · 02 (the Providers page read-write) · 06 (a durable `PanelState`) · 10 (the Updates section) |
| 09 design and themes | **10** (`resources/themes` and `dist/fonts` in the artifact; the launch platform) · 11 (`.hs-doc` ordering against the deleted `.chat-markdown`) · 08 (the Appearance page keeps its nav slot) · 03 (whether a theme choice follows the user) |
| 10 distribution | **01** (`hearthd`, the dashboard, the engine survey, the default engine set) · 08 (the General page's other two rows) |
| 11 documentation | 02, 03, 04, 05, 06, 07, 08, 09, 10 — every page waits on the plan that freezes the surface it describes; and the publish slice waits on an owner for the site |

Four cycles exist at plan level: 01↔02, 01↔10, 05↔08 and 06↔07. Each is broken
at slice level by the phase order below.

---

### Phase 1 — Repair, measure, and write down

**Slices.** 09-1 Repair the written vocabulary `[agent]` · 09-2 One icon
vocabulary; `lucide-react` deleted `[needs Simon: Q102]` · 10-1 The numbers: the
`HEARTHSCALE_METRICS` sampler, six scenarios, the first §16 rows `[agent]` ·
10-2 Close the unbounded caches `[blocked: Q88, for the realm eviction only]` ·
10-3 The remaining hot spots `[agent]` · 11-1 Clear the landing; an unknown URL
is a real 404 `[agent]` · 08-2 One chip in `packages/ui` `[agent]` · 08-3 An
image attachment shows its picture `[agent]` · 08-5 The breadcrumb learns
two-level pages `[agent]` · 11-2 The docs pipeline, chrome and first two pages
`[needs Simon: Q91]` · 05-1 Write the three permission levels into canon
`[needs Simon: approval of plan 05]`.

**Why here.** Nothing in the repository waits on any of it. Every slice either
deletes something dead, repairs a written statement that is already false, or
produces a number the later phases are measured against. One icon vocabulary
lands before the seven plans that each add a mark to it. The metrics sampler
lands before any slice that could make memory worse.

**What it unblocks.** Every later UI slice adds to one icon table and one class
list. 05-2 cannot start until 05-1 has written the decision, because a decision
in neither canon plan is not decided. 11-2 must land after 09-1, or `.hs-doc`
must be authored from the `.chat-markdown` text 09-1 deletes.

**Questions first.** Q88 (does an opened app stay warm) for 10-2's realm
eviction only; Q91 (prerender or a client route) for 11-2; Q102 (the
transcript's marks: Remix or Lucide) for 09-2; Simon's approval of the three
levels for 05-1.

### Phase 2 — The engine: one router, one catalog, two planes

**Slices.** 01-1 Engine artefacts and the hardware survey `[needs Simon: Q06]` ·
01-2 Router mode, the model library layout and the prompt-cache bench check
`[agent]` · 01-3 The catalog, the two planes and the TypeScript client
`[agent, two commits]`.

**Why here.** It is the root of the graph. Plans 02, 03, 04 and 10 all read
`GET /control/models`; 03-4 waits on the bearer token and the origin allowlist
that 01-3 puts on `hearthd`'s loopback routes; 02-1 grows on the rewritten
`packages/platform/src/inference.ts` rather than competing with it. The three
slices are strictly sequential: 01-1 keeps `probe.rs` alive because five files
read it, 01-2 deletes it with all five readers in one commit, and 01-3 moves
every caller of `/control/bundle` in the same commit that deletes the route.

**What it unblocks.** 02-1, 02-2, 03-4, 03-6, 04-5, 10-4. It also closes eight
of the fifteen defects plan 01 lists, including the open management plane
(`CorsLayer::permissive()` with no token) and the invented `16_384` context
default in two places.

**Questions first.** Q06 (CUDA as a pack or the default) and Q07 (which
platforms ship), which together fix the engine table 01-1 writes. The D9
prompt-cache choice is a bench measurement inside 01-2, not a Simon question,
and only the winning mechanism is built.

### Phase 3 — Where a turn runs, and it says so

**Slices.** 02-1 The provider registry, the id scheme, the disclosure and the
client switch `[needs Simon: two lines of copy; Q16 shapes §1]` · 02-2
Structured failure across providers, and what the log records `[agent]` · 01-4
Image renders as a queued job `[agent]` · 01-11 Supervision, logging and the
drain inside `hearthd` `[agent]`.

**Why here.** It repairs the defect §5.2 and §10 already forbid: every assistant
entry records `hearthd:loopback` whatever model ran. Plans 04 and 05 both read
the resolved provider id, and plan 08 cannot sort the Providers page into a nav
group until the page's shape is known. 02-1 lands after 01-3 because a token
added before the three callers move breaks every turn. 01-4 lands after 02-1
because 02-1 moves the `/v1` relay's base URL into the registry.

**What it unblocks.** 04-5 (a real window per model, so `admitTools` measures
the right one), 03-6, 02-3 to 02-9, and the honest per-turn disclosure every
later surface draws.

**Questions first.** Q16 (how far the picker reverses "they do not pick
models"), because it decides the §1 amendment and whether a **Context window**
field may exist at all. Q03 (where runtime discovery lives) must be answered
before 01-8 is either built or cut.

### Phase 4 — The permission level, end to end

**Slices.** 05-2 The level replaces the skip `[agent; Q41 sets the default]` ·
05-6 The ask surface tells the truth when nobody is there `[agent]` · 05-3 The
level reaches the sandbox and the origin gate `[blocked: Q43, Q44, Q48, Q49]` ·
05-5 The origin measurement and its words `[needs Simon: Q45]` · 05-4 Connector
tools come under the gate `[needs Simon: Q46]`.

**Why here.** Plans 04, 06 and 07 all read the level, the ask-kind list and the
connector decision. 05 rewrites §4.5's ask kinds into a closed shipped set, and
06's `terminal` kind must land inside that rewrite rather than beside it. 05-2
also deletes the gate's `cwd` input, so the gate stops deciding on a different
absolute path than the file kit opens — a bug every app whose root is not `~`
carries today.

**What it unblocks.** 06-6 (the `terminal` ask kind), 07-12 (the connector
gate), 04-7's grant row, 08-1 and 08-6 (the Permissions page's shape).

**Questions first.** Q41 (the level on a fresh install), Q43, Q44 and Q48
(what each level answers), Q49 (a command reviewer at all), Q45 (what replaces
"signed in" — measure ten sites first), Q46 (a connector's first use).

### Phase 5 — The token vocabulary and the cascade

**Slices.** 09-3 Colour completeness `[blocked: Q79]` · 09-4 Shape and depth
tokens, and the inline-to-class move `[agent]` · 09-5 Material and motion tokens
`[blocked: Q79]` · 09-6 Type tokens `[blocked: Q81]` · 09-6a The reconciliations
`[needs Simon: Q82]` · 09-7 The cascade: four layers, the six `!important` and
their inline partners `[agent]`.

**Why here.** After this phase no slice writes an inline radius, shadow, blur or
font size, and `hs.guard` pins the approval surfaces so no theme can hide what a
person is approving. Before it, every UI slice in phases 6 to 10 would write
literals that somebody has to unpick later. It sits after phase 4 because the
guard layer pins the permission card that phase 4 defines.

**What it unblocks.** 04-1 and 04-6, all of 06, 08-1, 09-8 to 09-13.

**Questions first.** Q79 (the light scheme's grain), Q81 (does the chat size
scale the whole reply), Q82 (the 22 reconciliations — Simon's eye).

### Phase 6 — Ash: the agent, its tools and what it draws

**Slices.** 04-1 Fenced diagrams and charts `[agent]` · 04-2 The workspace
walker: `GET /fs/find` and the `find` core tool `[agent]` · 04-3 `@` mentions
and the attach confinement fix `[agent]` · 04-4 Slash commands for skills
`[agent]` · 02-3 The merged catalog gates the picker `[needs Simon: two marks]`
· 04-5 The harness `[needs Simon: Q32, Q33, Q34]` · 04-6 Artifact cards,
`wrote[]` and the preview panel `[agent]` · 01-9 Vision for a text-only primary
`[agent]`.

**Why here.** 04-5 measures the session's own model, so it needs the resolved
per-turn model of phases 2 and 3. 02-3 lands beside it because both read
`capabilities.tools`, and 02-3 makes `agent.model` a required manifest block —
a consented fact, so every enabled app goes `needs-review` once. 04-3 also
repairs a live confinement hole: `appendUserEntry` resolves an attach path
against the daemon's cwd today.

**What it unblocks.** 06's composer chip row and clickable turn summary, 07's
connector sizing against one measurement, 08-7's Skills page.

**Questions first.** Q32 (a named harness enum or the measured budget), Q33
(gate artifacts on the model), Q34 (a smaller tool set for a cloud model), Q39
(mentions outside the workspace).

### Phase 7 — One installed tree: packaging, the tray and the drain

**Slices.** 10-4 Packaging, the tray, and the one shutdown path `[agent; the
uninstall page's copy is Simon's to amend]` · 10-5 The updater against the mock
feed `[blocked: Q90]`.

**Why here.** Three later phases cannot be verified from a source checkout. The
store writes into a data root and needs a `bundledAppsDir` that is not a source
path. The terminal needs `node-pty` unpacked from the asar with its per-platform
prebuild. The theme loader resolves `resources/themes`, which `main/index.ts`
reaches today with `../../resources`. It sits after phase 2 because the
installer carries `hearthd`, the dashboard and the Windows x64 engine set.

**What it unblocks.** All of phase 8, 06-6, 09-8 to 09-12, 10-6, and the
elevated Windows sandbox step, which is what makes §9's quiet tier real.

**Questions first.** Q85 (does the platform stay in the client process, and what
does the tray say), Q87 (what memory number blocks a release), Q90 (how a user
learns an update is ready), Q86 (how often the product may check). **Q99 must be
settled here:** plan 01 puts the engine set in a programs root and plan 10
deletes that root — see "Cross-plan conflicts" below.

### Phase 8 — The store, its connectors and the scheduler

**Slices.** 07-1 Per-tool narrowing on the connector page `[agent]` · 07-2 The
OAuth relay to spec `[agent]` · 07-3 The registry client and the seed catalogue
`[agent; Q69 fixes the seed]` · 07-4 `headers` and `scope`, and connector
install `[agent]` · 07-6 `pack`, install, update and uninstall `[agent]` · 07-9
Caller-scoped published calls `[agent]` · 07-10 The scheduler finished
`[agent]` · 07-11 The bundled `schedules` plugin `[agent; Q62]` · 07-7 The
Marketplace surface `[agent]`.

**Why here.** It needs the gate of phase 4 and the installed tree of phase 7. It
is nine consecutive `[agent]` slices, the largest unaided run in the plan. It is
also what plan 06 installs `bundled/github` through and what plan 11 documents.

**What it unblocks.** 06-11, 06-12, 06-13; 11-9's marketplace and connectors
pages; the `api.mismatch` producer §7.7 has never had.

**Held back inside this phase.** 07-5 The device authorization grant
`[blocked: a registered GitHub App]` · 07-8 The registry repository and the
Action `[blocked: Q60]` · 07-12 GitHub as the first registry connector
`[needs Simon]` · 07-13 Submission policy and the review copy
`[needs Simon: Q67, Q68]`. These move to phase 12.

**Questions first.** Q69 (the seed's contents), Q61 (the plugin or three tools
in Chat), Q62 (auto-attached to Chat), Q66 (the access-log disclosure).

### Phase 9 — The workspace surfaces: diff, terminal and pull requests

**Slices.** 06-1 Notices, icon roles and panel marks `[needs Simon: the notice
wording]` · 06-2 The launcher reads the manifest `[agent]` · 06-3 The patch
parser and the diff view `[agent; Q56]` · 06-4 `/vcs/*` and the real diff
`[agent]` · 06-5 The turn link and review comments `[agent]` · 06-6 The pty and
the terminal routes `[agent; the `node-pty` ABI check first]` · 06-7 Terminal
manners `[agent]` · 06-8 Panel tabs survive a restart `[agent]` · 06-9
`panel.place` minting `[agent]` · 06-10 `contributes.settings` and the app
secret `[agent]` · 06-11 The GitHub plugin: the list `[needs Simon: Q51]` ·
06-12 The GitHub plugin: the detail `[needs Simon: Q51]` · 06-13 The GitHub
connector for agents `[agent]` · 06-14 The reference app follows the product
`[agent]`.

**Why here.** It is the last of the large feature phases because it needs four
other plans at once: 05's ask kinds, 07's bundled install path, 09's tokens and
10's native packaging. 06-2 must land before every later manifest edit means
anything, because `contributes.corePanels` is declared and read by nothing
today.

**What it unblocks.** 11's `/docs/panels/` diff and terminal sections; a masked
secret field every later app that needs a key uses.

**Questions first.** Q56 (the diff engine), Q51 (GitHub credentials), Q50 ("in
the sidebar"), Q52 (does Chat offer the terminal), Q55 (what the diff panel
promises), Q57 (the terminal on macOS and Linux). Q53 (syntax highlighting) and
Q54 (PR writes) block nothing.

### Phase 10 — The settings shape, the themes and the composer picker

**Slices.** 08-1 Anchor the app page header `[needs Simon: Q72]` · 08-6 Four
groups in the nav `[needs Simon: Q70, Q71, Q74, Q75]` · 08-4 The sent prompt
shows chips `[needs Simon: Q73]` · 08-7 Skills joins Integrations
`[blocked: a session-less /skill; Q74]` · 05-7 The composer picker and
`PermissionCard` `[needs Simon: Q42, Q47]` · 02-5 The Providers page becomes
read-write `[needs Simon: Q16, Q24]` · 09-8 The theme format, its loader, lint
and watcher `[agent]` · 09-9 The Appearance page's Theme section `[agent]` ·
09-10 Porcelain `[needs Simon: Q78]` · 09-11 Regenerate the bundled colourways
`[needs Simon: Q80]` · 09-12 The default interface font `[needs Simon: Q76,
Q77]` · 09-13 The design-sync pass `[agent]` · 04-7 Subagents `[needs Simon:
Q37, Q38, Q40]` · 04-8 The rename to Ash `[needs Simon: Q31]`.

**Why here.** Every slice reshapes a page another plan also writes. Landing them
after phases 5 to 9 means the nav, the tokens and the pages have stopped moving,
so Simon judges one settled surface instead of four drafts. 02-5 must precede
03-6, which adds one row to the same page. 04-8 lands last inside the phase
because it renames a workspace folder, changes a disclosed path and clears the
sessions the earlier slices were verified through.

**What it unblocks.** 03-6 (the engine row), 11-9 (the settings and skills
pages), and 01-7 (the dashboard, which shares the Compute naming decision).

**Questions first.** Q70 to Q75 (the nav and the header), Q42 and Q47 (the
level chip), Q76 to Q82 (the font, the wordmark, Porcelain, the colourways),
Q31 (the app's id), Q37, Q38, Q40 (subagents). **Q100 must be settled here:**
who builds the session-less `/skill` listing 08-7 needs.

### Phase 11 — The account, the engine choice and the model library

**Slices.** 03-1 Confirm the key math and the bare-id dial `[agent]` · 03-2a The
database column and the directory response `[agent]` · 03-2b The approval page
and the sign-in page `[needs Simon: Q23, Q28, plus a Google OAuth client]` ·
03-3 The platform's account routes and the CLI `[agent]` · 03-4 `hearthd` links
as an inference device `[needs Simon: Q10]` · 03-5 The profile mark and the
account menu `[needs Simon: Q22, Q28, Q29]` · 03-6 The engine choice
`[needs Simon: Q24, Q27]` · 01-5 Downloads, disk and delete
`[needs Simon: Q02, Q09, Q13]` · 01-6 Load settings and per-model defaults
`[needs Simon: Q13]` · 01-7 The dashboard `[needs Simon: Q01, Q02, Q10]` · 01-12
Cloud upstreams re-homed and `ctx.models` settled `[needs Simon: Q08]` · 01-13
Tier bundles and the reference machines `[needs Simon; blocked: weight licences]`
· 01-10 Voice dictation `[needs Simon: Q04, Q12]` · 02-4 Ollama and LM Studio
`[needs Simon: Q03]` · 02-6 Cloud providers by API key `[needs Simon; blocked: a
real key]` · 02-7 Codex, text only `[needs Simon: Q14, Q19]` · 02-8 The
subscription tool bridge `[needs Simon: Q17]`.

**Why here.** Every slice is a product judgement, an outside credential, or a
surface that sits on a page phase 10 just settled. The dashboard (01-7) is the
largest UI in the plan and it shares its naming decision with 02-5 and 03-6. The
model library work (01-5, 01-6, 01-13) waits on the weight-licence review, and
legal is an open area.

**What it unblocks.** The launch bundle's actual contents; the account-wide
memory app §13 records as blocked on accounts; the download gate's sign-in
destination.

**Questions first.** Q10, Q22, Q23, Q24, Q27, Q28, Q29 (the account and the
engine row); Q01, Q02, Q08, Q09, Q13 (the library and the dashboard); Q03, Q04,
Q12, Q14, Q17, Q19 (runtimes, voice and subscriptions).

### Phase 12 — Documentation, signing and the release

**Slices.** 11-3 The pages the shipped UI already fixes `[agent]` · 11-4 The URL
map and the type that closes one direction `[agent]` · 11-5 Wire the Help button
`[agent]` · 11-6 `HelpTip` carries a link, on three rows `[agent]` · 11-8
`app.schema.json` at its `$id` `[needs Simon: Q94]` · 11-9 The pages other plans
decide `[blocked: plans 02, 03, 05, 06, 07, 08, 10]` · 11-10 The pages that make
claims `[needs Simon: Q92, Q95; blocked: the installer]` · 11-11 The build-time
link check `[agent]` · 11-7 The site's own way into the documentation
`[blocked: the marketing copy]` · 07-5 The device authorization grant
`[blocked: a registered GitHub App]` · 07-8 The registry repository and the
Action `[blocked: Q60]` · 07-12 GitHub as the first registry connector
`[needs Simon]` · 07-13 Submission policy and the review copy `[needs Simon]` ·
10-6 Windows signing `[blocked: an Azure Trusted Signing account]` · 10-7 The
release pipeline `[needs Simon: Q83]` · 10-8 The nightly channel
`[blocked: Q89]` · 03-7 The live origin `[blocked: the domain, the OAuth client,
the legal URLs, a deploy path]` · 11-12 Publish, and verify on the real host
`[blocked: Q93 — no plan owns the site]`.

**Why here.** Documentation describes surfaces, so it is written after those
surfaces stop moving. Signing, the pipeline and the live origin all wait on
accounts and a domain that only Simon can obtain. **11-12 is the release gate
for 11-5 and 11-6:** no client build that ships a documentation URL reaches a
user before the tree is live, or every `?` lands on the marketing hero.

**What it unblocks.** The launch itself.

**Questions first.** Q83 (the releases repository), Q84 (Azure Trusted Signing),
Q89 (Nightly at launch), Q92 (a public download), Q93 (who owns the site), Q94,
Q95, Q60, Q65, Q67, Q68, Q20, Q21, Q30.

### Phase 13 — Held back: hardware, terms and taste

**Slices.** 10-9 macOS `[blocked: a Mac, and the Developer ID identity]` · 01-14
macOS and Linux `[blocked: a Mac and a Linux machine; Q07, Q11]` · 02-9 The
Claude Code provider `[blocked: Anthropic's Commercial Terms]` · 04-9 The
artifacts plugin `[needs Simon: Q35, Q36]` · 01-15 Speech output and hands-free
`[needs Simon: Q04]`.

**Why here.** Not one of these can be verified on the machine this plan is built
for, or its prerequisite is a signature rather than an engineering step. None of
them blocks a launch that ships Windows x64 only.

---

## Within each category

Slices in build order, copied from the plans.

### 01 — Inference engine and models

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Engine artefacts and the hardware survey | needs Simon | Engines become versioned, surveyed, selectable artefacts |
| 2 | Router mode, the model library layout and the prompt cache | agent | One `llama-server` in router mode owns every GGUF model |
| 3 | The catalog, the two planes and the TypeScript client | agent | One catalog document, push instead of polling, a management plane a web page cannot reach |
| 4 | Image renders as a queued job | agent | Images run on the engine this machine has, never at chat latency |
| 5 | Downloads, disk and delete | needs Simon | No unconsented 7 GB, and a library the user controls |
| 6 | Load settings and per-model defaults | needs Simon | LM Studio's settings, in the order LM Studio learned to give them |
| 7 | The dashboard | needs Simon | The expert surface, built from `packages/ui` |
| 8 | Ollama and LM Studio | needs Simon | An existing user's library appears — **cut if Q03 keeps discovery in `hearthp`** |
| 9 | Vision for a text-only primary | agent | A text-only model meets an image through a labelled, untrusted description |
| 10 | Voice dictation | needs Simon | Press-to-talk into the composer |
| 11 | Supervision, logging and the drain | agent | §3.3 and §3.4, built |
| 12 | Cloud upstreams re-homed, the app-facing model surface settled | needs Simon | One place a cloud upstream is configured; no declared model surface left unreachable |
| 13 | Tier bundles and the reference machines | needs Simon | What a first run actually downloads |
| 14 | macOS and Linux | blocked | The daemon stops being Windows-only |
| 15 | Speech output and hands-free | needs Simon | The product speaks back, if it should |

### 02 — Cloud, subscriptions and the model picker

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | The provider registry, the id scheme, the disclosure and the client switch | needs Simon | One registry, one id scheme, the resolved provider id on every turn |
| 2 | Structured failure across providers, and what the log records | agent | An error from any provider is a code with a provider on it |
| 3 | The merged catalog gates the picker | needs Simon | The picker shows only what the owning app can use |
| 4 | Ollama and LM Studio | needs Simon | The two local runtimes appear without configuration |
| 5 | The Providers page becomes read-write | needs Simon | Add, check and remove a provider; set the role defaults |
| 6 | Cloud providers by API key | needs Simon | A user-configured OpenAI-compatible endpoint works end to end |
| 7 | Codex, text only | needs Simon | A ChatGPT subscription answers a turn |
| 8 | The subscription tool bridge | needs Simon | A subscription model can call Hearthscale's tools |
| 9 | The Claude Code provider | blocked | A Claude subscription answers a turn under Anthropic's published rules |

### 03 — Account and device pairing

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Confirm the key math and the bare-id dial | agent | Prove the two facts the design rests on, before any code |
| 2a | The database column and the directory response | agent | The server half's data is complete, with no browser in the loop |
| 2b | The approval page and the sign-in page | needs Simon | A person signs in with Google and approves, on `packages/ui` pages |
| 3 | The platform's account routes and the CLI | agent | `hearthp` can link, list, cancel and unlink with no client involved |
| 4 | `hearthd` links as an inference device | needs Simon | A GPU box, or this machine's engine, appears in the directory |
| 5 | The profile mark and the account menu | needs Simon | The ask, end to end, through the real UI |
| 6 | The engine choice | needs Simon | Pick which of your computers runs inference, with no address typed |
| 7 | The live origin | blocked | The flow runs against the deployed api, from an installed build |

### 04 — Ash: the chat agent and its harness

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Fenced diagrams and charts | agent | Every model, whatever it is, can draw |
| 2 | The workspace walker: `GET /fs/find` and `find` | agent | One bounded, confined search, reachable by the client and the model |
| 3 | `@` mentions in the composer, and the attach confinement fix | agent | Tag a workspace file by typing, without inventing an authority |
| 4 | Slash commands for skills | agent | `/` lists skills and writes prose |
| 5 | The harness: `admitTools`, the turn reorder, `GET /session/:id/harness` | needs Simon | The tool set adapts to the model, automatically and visibly |
| 6 | Artifact cards, `ToolResultEntry.wrote[]`, the preview panel | agent | A file the agent wrote is a thing you can look at |
| 7 | Subagents: `spawnedBy`, `delegate`, the sidebar row | needs Simon | Ash delegates, and the sidebar shows the children |
| 8 | The rename to Ash | needs Simon | The app is Ash, including `backend.js`'s workspace literal |
| 9 | The artifacts plugin | needs Simon | An artifact that runs, on its own per-artifact CSP |

### 05 — Permissions and approvals

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Write the decision into canon | needs Simon | The three levels exist as a dated decision before any code |
| 2 | The level replaces the skip, end to end | agent | One dial, one file, one route, one event |
| 3 | The level reaches the sandbox and the origin gate | blocked | The two loudest cards obey the dial, and every automatic yes is written down |
| 4 | Connector tools come under the gate | needs Simon | The level means something for MCP; `connector` gets its minting path |
| 5 | The origin measurement and its words | needs Simon | "Signed in" stops meaning "has a cookie" |
| 6 | The ask surface tells the truth when nobody is there | agent | An unattended turn refuses instead of parking |
| 7 | The composer picker, and the ask card from `packages/ui` | needs Simon | The dial where Simon asked for it, drawn from one component library |

### 06 — Coding and workspace surfaces

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Notices, icon roles and panel marks | needs Simon | Copied work carries its licence; every panel kind draws a real mark |
| 2 | The launcher reads the manifest | agent | `contributes.corePanels` is the switch it was always declared to be |
| 3 | The patch parser and the diff view | agent | A unified patch renders in the panel |
| 4 | `/vcs/*` and the real diff | agent | The panel shows the working tree of a repository the user attached |
| 5 | The turn link and review comments | agent | "Changed 3 files" opens those three files; a line comment reaches the model |
| 6 | The pty and the terminal routes | agent | A working shell in the panel |
| 7 | Terminal manners | agent | It behaves like a terminal |
| 8 | Panel tabs survive a restart | agent | The tabs a user left open are there after a relaunch |
| 9 | `panel.place` minting | agent | One app's panel appears inside another's window |
| 10 | `contributes.settings`: declared fields and an app secret | agent | An app can ask for a value, and for a key, with no hand-written page |
| 11 | The GitHub plugin: the list | needs Simon | Pull requests in the panel |
| 12 | The GitHub plugin: the detail | needs Simon | One pull request reads in full; its patch opens in the diff panel |
| 13 | The GitHub connector for agents | agent | The model can read a pull request |
| 14 | The reference app follows the product | agent | No second diff implementation anywhere in the repository |

### 07 — Plugins, connectors and marketplace

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Per-tool narrowing on the connector page | agent | A 30-tool connector fits a 16k model |
| 2 | The OAuth relay to spec | agent | A real remote connector discovers correctly; one we cannot authorise says so |
| 3 | The registry client and the seed catalogue | agent | The catalogue is in the daemon, offline and online |
| 4 | `headers` and `scope` on the http transport, and connector install | agent | The GitHub entry can be expressed and installed |
| 5 | The device authorization grant | blocked | GitHub authorises without a client secret |
| 6 | `pack`, install, update and uninstall | agent | An app arrives and leaves through the product |
| 7 | The Marketplace surface | agent | The sidebar row has a destination |
| 8 | The registry repository, the Action and the hosted schema | blocked | A third party can submit |
| 9 | Caller-scoped published calls | agent | A plugin can reach a core capability on the caller's behalf |
| 10 | The scheduler finished | agent | Every schedule can be seen, stopped and trusted |
| 11 | The bundled `schedules` plugin | agent | One central point for schedules across agents |
| 12 | GitHub as the first registry connector | needs Simon | One click adds GitHub |
| 13 | Submission policy and the review copy | needs Simon | The store is honest about what a badge means |

### 08 — Settings and UI polish

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Anchor the app page header | needs Simon | The app name and its logo sit in the same place for every app and plugin |
| 2 | One chip, in `packages/ui` | agent | One `FileChip` in the composer and in the sent prompt |
| 3 | An image attachment shows its picture | agent | A real thumbnail, asked for by name, bounded at 104 px |
| 4 | The sent prompt shows chips | needs Simon | Chips replace the "Attached:" prose, down all three rewind paths |
| 5 | The breadcrumb learns two-level pages | agent | The trail is derived from the page id, with no per-page special case |
| 6 | Four groups in the nav | needs Simon | General, Integrations, Apps, Plugins, from one `group` field |
| 7 | Skills joins Integrations | blocked | A Skills settings page over a session-less `/skill` |

### 09 — Design system, themes and appearance

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Repair the written vocabulary | agent | Nothing describes a theme format, a class or a font arrangement that does not exist |
| 2 | One icon vocabulary | needs Simon | 63 Remix roles through one table; `lucide-react` deleted — or the Lucide exception written down (Q102) |
| 3 | Colour completeness | blocked | `--accent-ink`, the status colours, the turn mark's stops, the light-scheme grain |
| 4 | Shape and depth tokens, and the inline-to-class move | agent | A radius a theme can actually reach |
| 5 | Material and motion tokens | blocked | Blur, grain and easing become the theme's |
| 6 | Type tokens | agent (after Q81) | 13 sizes, 3 weights, `--chat-lh`, `.hs-md` in `em` |
| 6a | The reconciliations | needs Simon | 12 radii, 2 weights, 8 type sizes moved onto the house roles |
| 7 | The cascade | agent | Four layers; the six `!important` and their inline partners removed |
| 8 | The theme format, its loader, its lint and its watcher | agent | A theme is a folder a person writes |
| 9 | The Appearance page's Theme section | agent | Pick and remove a theme, with no synthetic head entries |
| 10 | Porcelain, the proof theme | needs Simon | Prove the system with a look the house style forbids |
| 11 | Regenerate `ember`, `moss` and `ocean` | needs Simon | One generator, no hand-authored second design |
| 12 | The default interface font, vendored | needs Simon | One face, one licence, no Google Fonts request |
| 13 | The design-sync pass | agent | Conventions, config, the 33 missing previews, the pipeline |

### 10 — Distribution, updates, signing and performance

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | The numbers | agent | Know the floor before changing anything |
| 2 | Close the unbounded caches | blocked (realm eviction only) | Memory stops growing with use |
| 3 | The remaining hot spots | agent | Remove the O(n²) allocation; stop pinning every opened session |
| 4 | Packaging, the tray, and the one shutdown path | agent | An installed Hearthscale that runs from its own tree, and a shutdown that drains |
| 5 | The updater against the mock feed | blocked | The whole in-app update flow, provable without a public release |
| 6 | Windows signing | blocked | A signed installer, and a verified signature check on update |
| 7 | The release pipeline | needs Simon | A tag produces a signed, uploaded release with no local steps |
| 8 | The nightly channel end to end | blocked | Nightly is a real, switchable channel |
| 9 | macOS | blocked | A second platform, on the same one version |

### 11 — Documentation and help

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Clear the landing of dead code; a real 404 | agent | The site tells the truth about a URL it does not have, in the page and the status |
| 2 | The pipeline, the docs chrome, the template, the first two pages | needs Simon | `/docs/` reads with JavaScript disabled, at every width |
| 3 | The pages the shipped UI already fixes | agent | Everything a user can see today is written down |
| 4 | The URL map, and the type that closes one direction | agent | A settings page cannot exist without a documentation page |
| 5 | Wire the Help button | agent | Help opens the documentation for what is on screen |
| 6 | `HelpTip` carries a link, on three rows | agent | A row that can be misunderstood offers depth without a second line |
| 7 | The site's own way into the documentation | blocked | A visitor finds the documentation, and finds one story |
| 8 | `app.schema.json` at its `$id` | needs Simon | The URL every scaffolded manifest points at returns a schema |
| 9 | The pages other plans decide | blocked | Each surface gets its page once its wording is frozen |
| 10 | The pages that make claims, and the index's opening | needs Simon | Install, privacy, troubleshooting, and what Hearthscale is |
| 11 | The build-time link check | agent | A shipped link cannot point at a page or anchor that does not exist |
| 12 | Publish, and verify on the real host | blocked | Every URL the client ships resolves on the public host |

---

## What Simon must decide before coding starts

Full text, reasoning and consequences are in
[`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md).

**Before phase 1.**

- **Q88** — does an app you opened stay warm? Decides 10-2's realm eviction, and
  nothing else in the phase.
- **Q91** — does a documentation page prerender, or is it a client route?
  Decides 11-2 and every documentation slice after it.
- **Q102** — do the transcript's tool marks move to Remix, or stay Lucide as a
  written exception to the icon rule? Decides the shape of 09-2.
- **Plan 05's three levels.** Simon's approval of plan 05 *is* the decision;
  slice 05-1 is only the writing down. Without it nothing in phase 4 may start.

**Before phase 2.**

- **Q06** — CUDA as an offered pack, or the default for NVIDIA machines?
- **Q07** — which platforms ship at launch? Windows only is the recommendation,
  and five plans read the answer (01, 05, 06, 10, 11).

**Immediately after, before phases 3 and 4.**

- **Q16** — how far does the picker reverse "they do not pick models", and who
  states a context window a runtime does not report? It rewrites §1.
- **Q03** — does runtime discovery live in `hearthp` (and 01 slice 8 is cut) or
  in `hearthd`? Two plans build the same discovery in two places today.
- **Q41, Q43, Q44, Q45, Q46, Q48, Q49** — what each permission level answers,
  and whether a connector's first use raises a card.

## What is blocked on the outside world

| What is missing | Who obtains it | What waits |
| --- | --- | --- |
| An **Azure Trusted Signing** account in Simon's own name ($9.99/month) | Simon | 10-6, and through it the elevated Windows sandbox step and §9's quiet tier. Unsigned means the installer cannot elevate and the quiet tier is struck from launch in writing |
| A **public releases repository** (recommended `T-R3x3r/hearthscale-releases`) and its PAT secret | Simon | 10-7, 10-8; the feed's name is baked into every shipped `app-update.yml` |
| A **Google OAuth client**, with a verified external consent screen, a privacy URL and a terms URL | Simon (Google Cloud console); the URLs come from legal | 03-2b for local verification, 03-7 for the live origin |
| A **domain decision** for the api, the approval page and the catalogue (recommended `hearthscale.com` and `apps.hearthscale.com`) | Simon | 03-7, 07-8 |
| A **deploy path for `apps/api` from this branch** that carries `packages/ui/dist` (there is no `Dockerfile` at HEAD) | Simon | 03-7 |
| An **owner for the marketing site** and the `FRONTEND_DIST` deploy | Simon — **no launch plan owns it today** | 11-7, 11-12, and therefore the release of any client built by 11-5 and 11-6 |
| A **registered Hearthscale GitHub App** with the device flow enabled | Simon | 07-5, 07-12, and 06-11/12 if Q51 chooses the device flow |
| **Anthropic's Commercial Terms of Service**, accepted | Simon's signature | 02-9 entirely |
| A decision on **OpenAI's silence** about driving a ChatGPT subscription | Simon | 02-7, 02-8 |
| The **weight licence review** for every curated model row (redistribution, and output restrictions) | Legal, which §14 keeps open | 01-13, and therefore what a first run downloads |
| An **accepted-licence allow-list** for store submissions | Legal | The licence check in 07-8's Action, and 07-13 |
| The **trademark check** against Blizzard's *Hearthstone* | Simon — **the longest lead time in the plan; start it first** | Publishing `@hearthscale/app`, the third-party half of 07-8 |
| A **Mac** to verify on, and a **Developer ID** identity | Simon | 10-9, 01-14, and the second verification platform for themes |
| A **Linux machine** | Simon | 01-14, and the `secret-store-unavailable` path in 03-3 |
| A **second machine or a GPU box** | Simon | Cross-machine verification of the remote engine (03-6 verifies by dialling this machine's own `hearthd`) |
| A **working API key** for one OpenAI-compatible endpoint | Simon | 02-6 |
| **Ollama and LM Studio (0.4.0 or later)** installed and running, each with a model | Simon's machine | 02-4 |
| The **`node-pty` ABI check** against the shipped Electron | An agent, before 06-6 starts | 06-6 |

## Canon changes at a glance

One line per change, with the plan that carries it. Every one is dated
2026-09-05 and lands in the same commit as the slice that builds it.

### `docs/PLATFORM.md`

| Section | Change | Plan |
| --- | --- | --- |
| §1 | Amend "they do not pick models, quantizations or context sizes": the default path picks nothing, and the dashboard is a separate surface an expert opens on purpose | 01 |
| §1 | Narrow the same sentence again: Hearthscale never asks for a quantization or window for a model it ships; a user who brings a runtime states what it does not report | 02 |
| §1 | The disclosure-ladder rung for an app-declared cloud provider becomes a user-configured cloud provider or subscription | 02 |
| §1 | Add: picking a computer to run inference is the act that starts publication to `dns.iroh.link`, what the packet carries, and that returning to This computer stops it | 03 |
| §1 | "Three programs, two downloads, and a headless install" becomes "Three planes, one download at launch"; the launch build serves loopback only and binds no iroh listener | 10 |
| §1 | The registry becomes the **third** hosted thing; the internal-list sentence is amended in one of two branches (Q59); the access-log disclosure is added (Q66) | 07 |
| §2 rule 1 | Untouched, and load-bearing: `hearthd` never executes a tool | — |
| §2 rule 2 | "the user has set the skip" becomes "the app's permission level covers it" | 05 |
| §2 noun budget | Skip leaves, **Level** takes its place; then the budget goes from eleven to twelve, adding **Provider**, with §2's own twelfth-noun test answered | 05, 02 |
| §2 rule 13 | Strike the installer from the four `packages/ui` consumers; amend the consumer sentence so the landing names its marketing *and* documentation pages | 10, 11 |
| §2 rule 14 | Amend: the engine dialer binds an endpoint with an **empty ALPN list**; "the listener stays unbound" would contradict the code | 03 |
| §3 (line 296, 356) | The full-authority surface "sets the permission level"; the authority log reads "level set" | 05 |
| §3.3 | Updates replaced with electron-updater, two channels, press-to-install, drain-first; `build` on `GET /hello` stays in canon **unbuilt**, with the reason recorded | 10 |
| §3.3 | Supervision rewritten: the client hosts the platform in its own process, spawns and owns `hearthd`, and one tray Quit stops all three; the one shutdown path is built | 10 |
| §3.5 | **Conflict.** 01 says no amendment (engines in the programs root); 10 rewrites it (one per-user NSIS installer, engines in `resources/inference`, the three program folders deleted). See Q99 | 01, 10 |
| §4.3 | The connector capability comment drops "with the slot"; the log gains "account linked and unlinked"; new `terminal` capability; `panel.place` subject becomes `<host app id>/<panel id>`; `POST /grant` carries `{ principal, capability, subject, label }` | 05, 03, 06 |
| §4.4 | "two-state, with one skip" replaced by three levels; the ladder's step 6 becomes the app's level; the deny-list bullet states its limit; the skip paragraph is deleted and replaced by the level paragraph and the action-class table | 05 |
| §4.5 | The ask kinds are replaced by the shipped closed set; the stale unattended sentence is deleted; `terminal` joins the set | 05, 06 |
| §4.6 | One sentence: no level crosses the deny-read set, and a level set from a remote surface cannot open it | 05 |
| §5 | A terminal's output does not ride the event stream; a byte stream gets its own route | 06 |
| §5.1 | The layout tree gains `market.json`, `market-staging/`, `schedules.json` and `apps.json` | 07 |
| §5.2 | `consent.by` gains `'level'` and `'sandbox'`, and the row gains `ask?`; the `assistant` entry gains `usage?`; the `compaction` entry gains `inference` | 05, 02 |
| §5.6 | Artifacts extended: an artifact lives in the app's workspace, is named in `tool_result.wrote[]`, and one extension has one renderer | 04 |
| §6.3 | Inference row rewritten twice (01 strikes `/inference/usage`; 02 deletes `/inference/health` and serves models from the registry); a Providers row of five routes added; `/inference/engine` added; new VCS, Terminal and App-secret groups; `/skill`, `/fs/find`, `/session/:id/harness`, `spawnedBy`; `DELETE /account/link`; the "growth" rule restated | 01, 02, 03, 04, 06 |
| §6.4 | `PlatformEvent` gains `model/residency`, `provider/changed` and `level/changed`; `turn/started` carries `{ sessionId, model, provider, location }` | 01, 02, 05 |
| §7.1 | The marketplace installer is installation; `DELETE /app/:id` is the only deleter; a bundled app has no Remove control | 07 |
| §7.2 | `contributes.corePanels` becomes the launcher's switch and `'preview'` is deleted; `contributes.settings` gains a typed field union with a secret kind; `contributes.corePanels` struck by 04 and rebuilt by 06 — **read 06's version, which supersedes**; the `providers` row is deleted; the `agent` row requires `model: { kind, tools }`; `schedules[].session` refuses `'here'` | 06, 04, 02, 07 |
| §7.3 | Prompt composition gains the slash-command rule; `sessions.spawn` gains `spawnedBy`, the caps and the deletion rule; the schedule paragraph gains the caller-resolved grant and the `'here'` union; both `a.tools.connector(slot, …)` mentions deleted | 04, 07 |
| §7.4 | `open()` gains `{ patch: { title, call, args } }`, with the client stamping the calling app | 06 |
| §7.6 | `hearthscale pack` produces one zip and prints the registry entry; the per-file `sha256.json` is struck; `doctor` fails a non-SDK import | 07 |
| §7.7 | New codes with their cards: `market.busy`, `market.artifact`, `market.mismatch`, `schedule.limit`, `schedule.deferred`, `schedule.noCall`, `schedule.noAgent`; `api.mismatch` and `storage.full` gain producers | 07 |
| §7.8 | `sessions.spawn`: "the target app's level applies" | 05 |
| §7.9 | The Scheduler row keeps the timer in the core and names the bundled plugin as the authoring surface; `bundled/chat` becomes `bundled/ash` | 07, 04 |
| §7.11 | The origin gate is a server-set `HttpOnly` cookie and the card names the browser profile; a plugin may contribute panels other apps place; a published tool's core capability is resolved from the running call | 05, 06, 07 |
| §7.12 (new) | **The store**: the registry, verbatim consent facts, the seed, the refresh policy, the install state machine, the `api` check, the submission rules | 07 |
| §8 | The tool-definition budget rewritten around `admitTools`, keeping "the threshold is a relationship, not a constant" verbatim; silence comes from a per-connector grant or the level; `headers?`/`scope?` on the http transport; the device grant in the identity ladder; "there are no built-in connectors at all" | 04, 05, 07 |
| §9 | "unless the skip is set" becomes "unless the level is Auto approve or No checks", with what the fence does **not** hold said beside it; `sandbox: 'own'` settles the §9/§4.4 conflict; the terminal is a user surface, not a tool | 05, 06 |
| §10 | Rewritten hardest of all: one client per host and one merged catalog → a **provider registry** of many records; the effective context value defined; `utility` always resolves to a device model; router mode and `--fit`; the two planes and two principals; model kinds; the vision-description rule; voice becomes dictation; app-declared models and `ctx.models` settled; the session-key sentence amended if the bench says so; model cards state capability never authority; no scheduled turn on a subscription; a subscription is an agent; one inward MCP adapter; the remote-engine bullet and the provider-id spelling | 01, 02, 03 |
| §11 | Each program links its own identity, storing `{ token, api }`; `kind` is `'platform' \| 'inference'`; the directory answers the account name; two sign-in pages on the api origin; linking and unlinking are authority lines; strike "It has never run against the deployed api"; strike "the download endpoints" | 03, 10 |
| §12 | Add `.github/workflows/` and `tools/release/`; amend the `api/` tree line; the theme API is two files and the drift check reads both; documentation is markdown under `apps/landing/docs/`, prerendered, shipping no JavaScript, with the URL shape and the anchor contract | 10, 09, 11 |
| §13 | Build status amended across the board: `model/residency` has an emitter; `sessions.spawn` and `find` land; the store, connector and scheduler slices; the one shutdown path; the directory service moves to built; the empty-ALPN sentence; the release script gains the account line and the signed-set line | 01, 03, 04, 07, 10 |
| §14 | Strike "the router taxonomy", "The server app's UI stack (Tauri today)", "Reference machines and tier-bundle contents", "The domain: registry lock and CAA", "The Windows code-signing certificate"; narrow the design pass to onboarding; add two named legal questions and the registry name, domain and GitHub App identity | 01, 02, 03, 07, 10 |
| §15 | Not amended, stated explicitly: §15 carries no record of the SPA fallback or `express.static`, so the 404 rule is stated in §12 instead | 11 |
| §16 | Add the rows slice 10-1 measures, including a per-app-host-fork row and a proposed ceiling | 10 |
| §17 | Two reversals recorded (the scheduler as core-only; the per-file `sha256.json`); the two-state-approvals bullet rewritten as one dated line naming the three levels | 07, 05 |

### `docs/DESKTOP.md`

**The number allocation is a master-plan job.** §1 ends at D18 and nine plans
each propose a D19: 02 (2), 03 (2, by title), 04 (4), 05 (1), 06 (4), 07 (2, by
title), 08 (4, by title), 09 (1), 10 (3, by name), 11 (1, by name) — **24 new
decisions**. Every plan writes its decision **by title**, and the number is
assigned from this register in landing order. See Q98.

| Decision, by title | Plan |
| --- | --- |
| The Providers page is read-write · The model chip lists everything the device can reach | 02 |
| The profile mark owns the account · Which computer runs inference is one row on the Providers page | 03 |
| The composer has two triggers · Artifacts render by extension · Subagents are rows under their parent · The model chip states what the harness admitted | 04 |
| The permission level lives in the composer | 05 |
| The host-drawn diff panel · The terminal · A placed panel is a settings switch · A diff comment rides the composer | 06 |
| The Marketplace · Schedules and connector narrowing | 07 |
| The settings breadcrumb · The settings groups · A settings page header is a fixed block · An attachment is a chip | 08 |
| The theme folder, the cascade and `hs.guard` | 09 |
| Updates · Realm lifetime · Per-session memory | 10 |
| Help opens the documentation | 11 |

Amendments to existing decisions: D1 (sections, and a `HelpTip` may link) —
08, 11 · D11 (a revoke drops the connector-use grant; a switched-off tool
contributes to no app) — 05, 07 · D12 (the global level above the groups;
Terminals and Panels lists; Other keeps only capabilities with no minting path)
— 05, 06 · D13 (`dictation.toggle` is one combination) — 01 · D14 (themes; the
colourway only recolours; typography) — 09 · D15 (panel tabs join the view
state) — 06 · D17 (the microphone button; the third path to a file) — 01, 04 ·
D18 (revoke is grants and roots only) — 07 · Slice 2 (the nav order, the icon
role list, the General rows, the sidebar marketplace slot) — 06, 07, 08, 09, 10
· Slice 6 (theme icons and fonts; no per-app appearance override; the
wordmark's line stands) — 09 · §4 Not built (delete the `contributes.settings` row; the
project-memory row; add release notes) — 06, 03, 10.

### `docs/SOMEDAY.md`

| Action | Entry | Plan |
| --- | --- | --- |
| Retire | Detecting and tunnelling existing runtimes (Ollama, LM Studio) | 01, 02 |
| Retire | Themes — replaced by four smaller entries | 09 |
| Retire | The store — moves into §7.12, with the code scan and the OSV check struck by name | 07 |
| Retire | Release engineering in full | 10 |
| **Fires** | Backup, export and delete-everything — its trigger is the first install by someone outside the project; category 10 owns it | 01, 10 |
| Amend | The automatic approval classifier (three levels, not one skip); the inbound MCP server's trigger; the landing site's outstanding work; MLX's trigger | 05, 07, 11, 01 |
| Add (01) | Speculative decoding · local video generation · speech output and hands-free · app-declared models · multiple instances of one model | 01 |
| Add (02) | Per-model options · location-based tool tiers · more than one account per subscription | 02 |
| Add (03) | Signed directory reads · linked-device expiry · `hearthd`'s secrets in the keychain · our own iroh relays and DNS origin | 03 |
| Add (04) | A validated chart tool · interactive artifacts · mentions outside the workspace · a smaller tool set for a cloud model | 04 |
| Add (05) | A per-session permission level · durable sandbox path approvals | 05 |
| Add (06) | Syntax highlighting · split view · PR writes · a second VCS provider · terminal tab names · terminal splits · a workspace file index · inline per-call diffs · two surfaces on one terminal | 06 |
| Add (07) | Extra registry URLs · signing the catalogue · Slack as a default · `hearthscale publish` | 07 |
| Add (08) | A draft that survives a restart · drop a file on the composer | 08 |
| Add (09) | Theme-declared settings · a snippets folder · a theme gallery · a theme inside an app realm | 09 |
| Add (10) | macOS and Linux packaging · the headless install · the server-app SKU · release notes · staged rollouts · a resource panel · React Compiler and virtualisation · realms at `sandbox: true` · the browser panel on `WebContentsView` | 10 |
| Add (11) | Offline documentation · an in-app viewer · Pagefind search · screenshots · a roadmap page · versioning · a second language · developer documentation · community contributions | 11 |

### `AGENTS.md` and `.design-sync/`

- `AGENTS.md` lines 12-13: "There are no CI workflows" becomes "One CI workflow
  exists: `.github/workflows/release.yml` builds, signs and publishes releases.
  It runs no tests." — **10**
- `AGENTS.md` line 112: `landing/` is the marketing site **and** the user
  documentation — **11**
- `AGENTS.md`: the icon rule loses its undeclared exception; `icons.tsx` is named
  as the landing's own set; the `examples/theme-example/` pointer is replaced —
  **09**
- `.design-sync/conventions.md`: the corner rule binds the built-in look and
  every new surface but **not** a theme; and no inline `color`, `opacity`,
  `background`, `border-radius`, `border` or `box-shadow` on an element carrying
  an `hs-*` class a base rule also styles — **09**

## Cross-plan conflicts to settle

These are not any one plan's to answer. They are listed as Q98 to Q102 in
`OPEN-QUESTIONS.md`.

1. **The engine set's root.** Plan 01 D4/D5 install engines under
   `%LOCALAPPDATA%\Programs\Hearthscale\Inference\engines\` and state that §3.5
   needs no amendment. Plan 10 D-a deletes the three program folders and puts
   the engines in `resources/inference/engines/` inside the app bundle, and
   rewrites §3.5. Both cannot be written. **Recommendation: plan 10's**, because
   one installer with one signed set is the simpler shape and it keeps
   "an uninstaller never touches a data root" true; plan 01's optional CUDA and
   ROCm packs still land in the data root.
2. **Runtime discovery is built twice.** Plan 01 slice 8 probes Ollama and LM
   Studio inside `hearthd`; plan 02 slice 4 does the same discovery in `hearthp`
   and states that plan 01 slice 8 must be **cut**. Two routers means two
   disclosure surfaces and two id namespaces. **Recommendation: cut 01 slice 8**
   and `GET /local/runtimes` with it; the dashboard may still list a detected
   runtime as a fact about the machine. This is Q03.
3. **The Providers page has three owners.** Plan 01 renames it **Compute** and
   keeps it read-only; plan 02 makes it read-write and keeps the name
   **Providers**; plan 03 adds one engine row; plan 08 sorts it into a nav
   group. This is Q24, and it must be answered once for all four.
4. **`GET /skill` has two shapes.** Plan 04 slice 4 builds `GET /skill?session=`.
   Plan 08 slice 7 needs a **session-less** listing carrying `source`, `app` and
   a name-collision report, because a settings page has no session. Nobody owns
   the difference. This is Q100.
5. **First-run onboarding has no owner.** §3.5 says the installer ends in a
   first-run flow, §14 blocks its design on a human, plan 01 hands the bundle
   step to plan 10, and plan 10 states plainly that it does not invent one. This
   is Q101.
6. **The marketing site has no owner.** Plan 11 says so explicitly: eleven plans
   and none is a site plan. Plan 10 takes the download page's mechanics only.
   This is Q93, and it gates the release of any client that ships a `?`.
7. **Two standing rules meet on the transcript's marks.** The tool marks were
   kept outside the drop-in icon sets on purpose, and the icon rule says every
   icon is Remix. Plan 09 slice 2 chose Remix on its own; the choice is Q102.

## Deferred

The union of the plans' deferred items, with the trigger that brings each back.
Nothing here is scheduled; an item cannot be both in a build order and deferred.

### 01 — inference

| Item | Trigger |
| --- | --- |
| MLX on Apple silicon | A Mac in the reference set and a measured win over llama.cpp's Metal backend, prefill included |
| Speculative decoding and RoPE overrides | A bundle model with MTP heads, or a measured 1.5× on the reference machine |
| Local video generation | A reference machine that renders five seconds in under two minutes, plus a queued job surface |
| Speech output and hands-free conversation | Dictation shipped, and a hardware tier that answers inside the conversational budget |
| A semantic turn detector | Hands-free voice being built at all |
| Multiple loaded instances of one model | Two consumers needing different load configs for the same weights |
| Embeddings as a capability, and `POST /v1/embeddings` | The first memory work |
| A datacenter engine (vLLM, SGLang) | The enterprise GPU-server shape, a different product |
| `model.yaml` adoption | The LM Studio catalog becoming worth consuming, and the spec leaving Draft |
| Per-app model configuration | Two apps that disagree about a model's settings |
| Parakeet for transcription | A decision that CC-BY-4.0 attribution in an about screen is acceptable |
| A global voice keyboard | A decision that Hearthscale wants a surface outside its own window |
| Serving the engine on the local network | **Never**, as an open bind; the remote path is iroh with pairing |

### 02 — cloud and the picker

| Item | Trigger |
| --- | --- |
| A first-party Hearthscale cloud endpoint | Pricing decided, and plan 03's account able to mint a key |
| Per-model options (reasoning effort, service tier, thinking budget) | A user asks for a reasoning level, or a shipped default is visibly wrong |
| A remote model manifest | A shipped model list going stale between releases — and it means phoning home |
| Multiple accounts per subscription provider | A user with two accounts asks, accepting that we then own a credential directory |
| Non-chat model kinds beyond image | The first app that declares the kind |
| Location-based tool narrowing | A real complaint that the pre-turn disclosure was not enough of a brake |
| Anthropic and OpenAI as plain API keys | A user with a key and no subscription asks |
| Load settings for local runtimes | Plan 01 decides them; they belong to the engine |
| The router as an app | `sessions.spawn` shipping |

### 03 — account and pairing

| Item | Trigger |
| --- | --- |
| Paid plans, entitlements, seats and billing | Pricing and legal decided |
| Pairing a second desktop as a remote surface | A second machine that must drive this platform |
| The directory offering a pairing ticket | Remote surfaces shipping |
| `GET /surface/pair` and the surface list | The remote-surface plan |
| An operator console over other people's accounts | A support case that cannot be answered without it, and a legal answer |
| Cross-machine verification of the remote engine | A second machine or a GPU box |
| Persisting a link in flight across a restart | A second api replica, or a deploy that interrupts real users |
| An account avatar or an account page | A decision that the product needs more than a name |

### 04 — Ash and the harness

| Item | Trigger |
| --- | --- |
| HTML and interactive artifacts | Q35 answered yes, or a model that writes a working single-file page first try |
| An artifact calling the model | Q36 answered yes; it needs a turn-shaped log record first |
| `render_chart` as a validated tool | Fenced specs failing often enough to annoy |
| A named harness-level enum | Q32 answered yes; the measurement ships either way |
| Gating artifacts or visualisations on the model | Q33 answered yes; it needs a reason a user can read |
| A smaller tool set for cloud models | Q34 answered yes |
| `@` outside the workspace, and folder mentions | The same file asked for from outside three times in a week |
| Built-in slash commands (`/model`, `/plan`) | A second thing worth a command |
| Permanent nesting of child sessions | Q40 answered yes; it needs a dated D4 amendment |
| Cross-app `delegate` | Q37 answered yes |
| Enforcing §5.6's artifact budget | Plan 08 owns the row and the enforcement |
| Fixing `contributes.commands` | Plan 08 either surfaces it or deletes it |
| Removing `packages/harness` and `packages/protocol` | Housekeeping in whichever slice next touches `packages/` |

### 05 — permissions

| Item | Trigger |
| --- | --- |
| A command analyser (Bionic's Shell Judge) | Only if Q44 and Q49 both decline it: a measured rate of shell cards on a non-Windows machine high enough that Auto approve is unusable |
| An approval classifier | Unchanged and unfired |
| A per-tool "always allow" | A shipped app tool declared `outbound` that asks on every call |
| Durable grants for sandbox path approvals | A user at Manual approving the same path on more than a few days |
| Deleting `sessions.spawn` and `panel.place` from `GrantCapability` | The router app, and an app placing a panel — or a decision that neither ships |
| A better sign-in measurement than `httpOnly` | A site Simon is signed into that raises no card, or one he is not that raises one |
| A deny-read floor for `find` | The slice that builds `find`, which extends `pathOf` in the same change |
| macOS and Linux sandbox providers | Not this category |
| A level shown per turn in the transcript | A user asking "why did that run without asking?" |

### 06 — workspace surfaces

| Item | Trigger |
| --- | --- |
| Syntax highlighting in the diff | The transcript's fences get an engine; both land together |
| Split view, word wrap, ignore-whitespace | A review too long to read unified |
| A code editor in the panel | **Never** by this plan; revisit only if a user must fix a line by hand mid-review |
| Inline per-call diffs in the transcript | The core recording before-and-after for `edit` and `write` |
| PR writes: approve, comment, create | A user asks to answer a review inside the product |
| GitLab, Azure DevOps, Bitbucket | A user whose work is not on GitHub |
| Avatars and remote images in the PR panel | The realm CSP gaining an image disclosure |
| Terminal splits, several terminals per tab, tab labels from the subprocess | Two or more terminals open at once as normal use |
| A terminal that survives a platform restart | The platform running as its own program |
| A workspace file index for `@file` candidates | A directory walk making the completion menu lag a keystroke |
| Cross-app diff sources beyond `open({ patch })` | A second app that needs it |
| Sandboxing the terminal | A sandbox provider that can start a shell outside its working tree |
| Two surfaces on one terminal | A second paired surface, and a user who asks |
| A surface listing running terminals | A surface that draws the list; the route arrives with it |

### 07 — store and connectors

| Item | Trigger |
| --- | --- |
| Slack as a shipped default | Q58 answered yes, plus a Slack Marketplace listing and a hosted token exchange |
| The hosted Client ID Metadata Document | The first connector whose server advertises `client_id_metadata_document_supported` |
| A bundled stdio MCP server, and Node on the connector PATH | A connector worth having that has no remote endpoint |
| Extra registry URLs | The first author we will not list |
| Signing the registry file or any artifact | The catalogue moving off an origin we control |
| Download counts, "popular", "trending" | **Never**, while "No telemetry, ever" stands |
| Ratings and reviews | **Never** at this scale — they need identity, moderation and abuse handling |
| Paid apps, a `price` field, an install-time licence gate | Pricing decided |
| A remote kill switch for a de-listed app | A policy incident a warning line cannot answer |
| `hearthscale publish` | The tenth third-party submission |
| `find_tools` deferred loading | A curated local model that searches tools well |
| A connector directory from `registry.modelcontextprotocol.io` | More entries than one person can curate |
| Non-time triggers (file watchers, webhooks) | An app that needs one |
| Authoring a schedule in settings | **Never** — §7.3 says the user lists and revokes, never authors |
| A per-entry version history in the registry | A supported major older than the current one |
| A progress bar in `packages/ui` | A second surface that needs one |
| Dynamic client registration verified against a real server | A public MCP server that advertises `registration_endpoint` |
| A code scan and an OSV check on submissions | A bundle rule that allows an import beyond `@hearthscale/app` and Node core |

### 08 — settings and polish

| Item | Trigger |
| --- | --- |
| Chip metrics in `em` | The shell's type scale becomes tokens |
| `@file` tagging inside the prompt text | Plan 04 decides a composer trigger menu |
| Drag a file onto the composer | Simon asks, or the files panel gains a drag source |
| Pasting a picture into the composer | The first time an image lands in the clipboard and the composer ignores it |
| A draft and its attachment list surviving a restart | The first time a lost draft costs real work |
| Whether a **listing** may draw thumbnails | Plan 05 — it is a permissions question |
| Removing the duplicated `236`/`60` widths | The sidebar width changes |
| Lifting the 2 s connector poll out of the per-app page | Whichever plan owns the client's idle budget |
| Making the General page's other two rows do something | A plan claims Launch at startup and Start minimized |
| Group labels in the collapsed rail | **Nothing** — a 60 px rail cannot carry a word |
| Splitting `plugin`/`connectors` off `PlugGlyph` | A second mark reads right beside the first |

### 09 — design system and themes

| Item | Trigger |
| --- | --- |
| Theme-declared settings | A theme wants two variants and would otherwise ship twice |
| A snippets folder and a fourth cascade layer | A user asks to change one thing and a whole theme is the wrong unit |
| A theme gallery, submission and in-app install | A theme written outside the project exists |
| A theme's CSS reaching an app realm | The first app with its own main view ships |
| `preview.png` gallery images | The gallery |
| Spacing, row-height and density tokens | Slice 09-10: a theme that cannot express its look without them. Porcelain is the test |
| Merging the `.hs-app` and `.hs-shell` vocabularies | A landing design pass, which no plan owns |
| Icon size and stroke tokens | An icon set whose marks read wrong at 16 px |
| A focus-ring token and a keyboard-focus pass | The accessibility pass |
| Contrast and density controls | The accessibility pass |
| Interface size as a token scale instead of page zoom | A realm that must not scale with the shell |
| An in-app theme editor | **Never**, by D19 — a theme is a folder a person writes |
| Restyling the landing through a theme | A landing design pass |
| A second verification platform for themes | Plan 10 slice 9 — a Mac |

### 10 — distribution and performance

| Item | Trigger |
| --- | --- |
| macOS packaging, notarisation, the DMG+ZIP pair | A Mac to verify on |
| Linux packaging (AppImage) | A user who asks, and a Linux sandbox provider that is not `none` |
| The headless install and `hearthscale update` | A machine with no screen that must serve |
| Splitting `hearthp` into its own process | The headless install, or a platform crash that takes the window with it |
| The server-app download as its own SKU | A second machine lending compute |
| Pairing, paired remote surfaces and remote inference | Plan 03's successor, a second machine, and the `@number0/iroh` packaging entries |
| Evicting an idle app-host fork | Scenario 6 pricing a host high enough that three idle apps matter |
| Release notes rendered in the app | Someone other than Simon runs Nightly |
| Staged rollouts | More installs than can be watched by hand |
| A resource panel; a Rust `sysinfo` sampler | A support question `hearthscale doctor` cannot answer |
| React Compiler; transcript virtualisation; `content-visibility` | Slice 1 and 3 numbers naming renderer CPU or Blink memory as the limit |
| Realms at `sandbox: true` | A per-realm floor high enough to pay for losing ESM preloads |
| The browser panel on `WebContentsView` | Electron announcing a removal date for `<webview>` |
| Discarding idle browser tabs | Scenario 3 showing tab count as the dominant term |
| A crash reporter | **Never** — §3.4 decides no telemetry and no crash reporter |

### 11 — documentation

| Item | Trigger |
| --- | --- |
| Search across the documentation, and a Pagefind index | About thirty pages |
| A help popover and a `help.open` keybinding | The same thirty pages |
| An offline copy of the documentation | The installer exists and a support answer needs a page the reader could not reach |
| An in-app markdown viewer | The offline copy lands |
| A `?` on `connectors`/`install` | **Never** in its present shape — the row has no label |
| A `?` on a section heading | **Never**, while D1 line 37 stands |
| Documentation versioning | Two supported client majors at once |
| A second language | A market decision; the URL shape is reserved now |
| Developer documentation and `docs.hearthscale.com` | The SDK is published on purpose |
| A public documentation repository and community contributions | The repository becomes public |
| Screenshots and recordings | The UI stops moving |
| A "Report a problem" route inside the client | The feedback entry gets its server, its public list and its moderation answer |
| Legal copy under `/legal/` | The legal area opens; the namespace is reserved now |
| A roadmap page | The plan that owns the site's copy writes one with content in it |
| Analytics of any kind | **Never**, unless a decision reverses "no telemetry, ever" |
