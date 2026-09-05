# Hearthscale — launch plan (2026-09-05)

## How to read this

This folder holds twelve category plans, numbered `01` to `12`, plus this master
plan and [`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md). Each category plan states
where the code stands today, what it copies and from whom, the design decisions
it makes, a build order of slices, the questions it still cannot answer, the
statements in the older documents that it supersedes, and what it defers. The
research the plans are built on lives beside them in `_research/`.

Simon answered Q01 to Q102 on 2026-09-05, and the plans are written against
those answers: what was a proposal is now a decision, stated by title inside the
plan that owns it. **Twenty-five questions are still open** — six where he asked
for an explanation before deciding, and nineteen the revision pass raised. A
slice tagged `[needs Simon]` or `[blocked]` does not start at all; an agent that
starts one builds the wrong scope rather than a smaller one. Every slice carries
exactly one of three tags: `[agent]` means it is decided end to end and an agent
can build and verify it alone; `[needs Simon]` means a product or design
judgement inside the slice is open; `[blocked]` means something outside this
repository is missing — a machine, an account, a certificate or a live origin.
No slice carries two.

There are **121 slices**: 96 `[agent]`, 6 `[needs Simon]`, 19 `[blocked]`, and
**121 questions**, 25 of them open.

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
- **Every icon comes from Remix Icon** (https://remixicon.com/). A new mark is a
  `remix('role', 'name')` call, the `remix-icons.mjs` script re-run, a
  `CLASSES.md` row, a `.design-sync/config.json` entry and a `packages/ui`
  rebuild, all in one commit. There are two role tables, both Remix-backed and
  separately authorable: the interface's in `shell-icons.tsx`, and the
  transcript's tool marks in `chat-icons.tsx`. **Two hand-drawn sets stand
  outside the rule and are named** (plan 09): the four caption and window
  rectangles in `shell-icons.tsx`, which must stroke a whole device pixel as the
  system does and which no masked SVG can promise, and the landing's own 20×20
  stroked `icons.tsx`, which is the marketing site's vocabulary and not the
  shell's. An app **names** a transcript role and never supplies a drawing.
- **Pricing is an open area and must not be assumed.** No plan invents a price.
  Legal is not a gate anywhere: nothing waits on a trademark check, a licence
  allow-list, a weight-licence review or a licence review of copied work. A
  licence notice travels beside the artefact it covers, and that is the whole
  obligation.
- **The branch merges to `main` once the launch plan is built.** The merge is a
  fast-forward, and `apps/api` and the site reach the internet through main's
  existing pipeline — `deploy.yml` to a Lightsail container service in
  eu-west-2, behind Caddy and a Cloudflare Tunnel, over PlanetScale. There is no
  CI on this branch until plan 10 slice 7 adds the release workflow and slice 8
  restores the deploy workflow; neither runs tests.
- **The older documents do not bind.** `docs/PLATFORM.md` and `docs/DESKTOP.md`
  are the pre-launch plans of record; where a launch plan contradicts one, the
  launch plan is what is built, and the plan lists the statement it supersedes
  rather than proposing an amendment. No decision number is allocated in either
  document. Whether they are deleted or archived is Q121.

## Build order across categories

Thirteen phases. The order is set by dependency first: nothing sits before the
thing it reads. Inside that constraint, work an agent can finish alone comes
early, and work that needs Simon's judgement or an outside prerequisite sits as
late as its dependents allow. Every phase names the slices it holds, why it sits
there, what it unblocks, and the questions to answer before it starts.

### The dependency graph

Read `A → B` as "A needs something from B".

| Plan | Needs, and for what |
| --- | --- |
| 01 inference engine | 02 (the provider registry the cloud upstreams re-home into; the Providers page) · 03 (the account the dashboard's Account card links) · 09 (the vocabulary the dashboard's new mark is reviewed against) · 10 (the installer that carries the engines and the signed set) · 12 (the step that offers the surveyed tier) |
| 02 cloud and the picker | **01** (the catalogue with `capabilities.tools`, the rewritten TypeScript client, a real window per row) · 04 (Ash's manifest declaring `agent.model`; the composer's chip) · 09 (the two picker marks) |
| 03 account and pairing | **01** (`hearthd`'s bearer token and origin allowlist) · **02** (the provider registry, and the Providers page this plan adds one row to) · 10 (a packaged install carrying `@number0/iroh`, and the deploy after the merge) |
| 04 Ash and the harness | **01** (a resolved model per turn with a real window) · **02** (the merged catalogue and the validated `body.model`) · 05 (the `sessions.spawn` grant row) · 07 (the registry seed and the install path that puts Ash on a machine) · 08 (the Skills page over the session-less `/skill`) · 09 (two icon vocabularies, the tokens) · 12 (the step that installs Ash) |
| 05 permissions | 02 (the utility role the Auto reviewer resolves through) · 04 (the cross-app `delegate` that mints `sessions.spawn`) · 08 (the Permissions page's grouping) · 09 (two new marks, `CLASSES.md`, the `dist` rebuild) · **10** (the elevated Windows sandbox step; the Linux desktop session 05-4's WSL2 check cannot stand in for) |
| 06 workspace surfaces | **05** (the level; the `terminal` ask kind inside 05's closed rewrite; the connector row) · **07** (`installBundledApps` carrying `bundled/github`) · 04 (Ash's manifest declaring the panels; the composer's chip row) · 09 (two icon roles, the diff tokens) · **10** (`node-pty` packaged; the notices file) · 11 (the `git` prerequisite line) |
| 07 marketplace and connectors | **10** (a packaged install where `bundledAppsDir` is not a source path; the signing identity that also registers both GitHub Apps) · 05 (the connector card and its grant) · 04 (Ash as the first app entry) · 06 (whether `bundled/github` is a client folder or a registry row — Q109) · 11 (the publishing page and the policies) |
| 08 settings and polish | **04** (the session-less `/skill` listing 04-5 builds; Ash's departure from the tree) · 02 (the Providers page's read-write half) · 05 (the Permissions page's cards and the level) · 06 (a durable `PanelState`) · 07 (the Marketplace row) · 10 (the Updates section) |
| 09 design and themes | **10** (`resources/themes` and `dist/fonts` in the artifact; the two other platforms) · 11 (`.hs-doc` ordering against the deleted `.chat-markdown`) · 08 (the Appearance page keeps its nav slot) · 04 (`AppToolDecl.icon`, the role name an app declares against this plan's closed list) |
| 10 distribution | **01** (`hearthd`, the dashboard, the survey, the three engine sets) · **05** (the macOS and Linux fences the two new platforms depend on) · 03 (the live origin; the api's `@hearthscale/ui` dependency) · 08 (the General page's other two rows) · 12 (the hand-over from the installer) |
| 11 documentation | 02, 03, 04, 05, 06, 07, 08, 09, 10, 12 — every page waits on the plan that freezes the surface it describes, and the publish slice waits on the merge and plan 10's deploy slice |
| 12 onboarding | 01 (the survey and the tier bundle) · 03 (the account step's routes and pages) · 04 (Ash outside the tree, and its enable card) · 05 (the level on a fresh install; the sandbox control) · 07 (the seed, the install path and the Marketplace surface) · 08 (a General row that re-opens the flow; pages that read with zero apps) · 10 (the signed installer and the hand-over) |

The graph has cycles at plan level; every one is broken at slice level by the
phase order below, and these are the breaks that carry the order:

- **01↔02** — 01-3 serves the catalogue before 02-1 re-homes the registry on it.
- **01↔10** — 01-1 to 01-3 land before 10-4 packages `hearthd` and its engines.
- **04↔07** — 07-3 seeds Ash's row from its released artefact, which 04-1 cut
  from this tree in phase 1.
- **04↔08** — 04-5 builds the session-less `/skill` listing before 08-7 draws it.
- **05↔08** — 05-1 to 05-8 settle the cards and the level before 08-1 and 08-6
  reshape the page that holds them; 05-9 lands after, on the settled nav.
- **05↔10** — 05-4 and 05-5 build the two fences before 10-9 and 10-10 package
  the platforms that need them; the elevated Windows step waits on 10-4.
- **06↔07** — 07-6's install path lands in phase 8, before 06-11's GitHub plugin
  in phase 9.
- **07↔11**, **09↔11**, **10↔12** — documentation and onboarding are phase 13,
  after every surface they describe.

---

### Phase 1 — Repair, measure, and let go of the favourite app

**Slices.** 09-1 Repair the written vocabulary `[agent]` · 09-2 Two icon
vocabularies, one source `[agent]` · 04-1 Ash leaves the tree, and no app id is
hard-coded `[agent]` · 10-1 The numbers, and the bar `[agent]` · 10-2 Close the
unbounded caches `[agent]` · 10-3 The remaining named hot spots `[agent]` · 11-1
Clear the landing; an unknown URL is a real 404 `[agent]` · 11-2 The docs
pipeline, chrome, template, markdown twin and first two pages `[agent]` · 08-2
One chip, in `packages/ui` `[agent]` · 08-3 An image attachment shows its
picture `[agent]` · 08-5 The breadcrumb learns two-level pages `[agent]`.

**Why here.** Nothing in the repository waits on any of it. Every slice either
deletes something dead, repairs a written statement that is already false, or
produces a number the later phases are measured against. The two icon
vocabularies land before the seven plans that each add a mark to one of them.
04-1 sits here because the shell selects `chat` by id today: until the six
hard-coded literals are gone, every later slice would be written into a folder
that then moves, and plan 02's slice 1 would delete a line inside a folder that
is about to leave. The metrics sampler lands before any slice that could make
memory worse.

**What it unblocks.** Every later UI slice adds to one of two icon tables and
one class list. Every later app slice reads an app id as data. 11-2 must land
after 09-1, or `.hs-doc` is authored against tokens 09-1 deletes.

**Questions first.** Q106 (which account owns Ash's repository — 04-1 moves the
folder into it), Q107 (a first run with no network — 04-1's first-run
verification), Q108 (the shield glyph and the level's three words — 09-2 adds
the roles), Q111 (whether an app draws its own icon — 04-1 deletes
`AppManifest.icon`, and re-adding it in phase 10 is what rule 3 forbids),
Q116 (a Copy Markdown button — 11-2's template).

### Phase 2 — The engine: one router, one catalogue, two planes

**Slices.** 01-1 Engine artefacts and the hardware survey `[agent]` · 01-2
Router mode, the model library layout and the prompt-cache bench check
`[agent]` · 01-3 The catalogue, the two planes and the TypeScript client
`[agent, two commits]`.

**Why here.** It is the root of the graph. Plans 02, 03, 04 and 10 all read
`GET /control/models`; 03-4 waits on the bearer token and the origin allowlist
that 01-3 puts on `hearthd`'s loopback routes; 02-1 grows on the rewritten
`packages/platform/src/inference.ts` rather than competing with it. The three
slices are strictly sequential: 01-1 keeps `probe.rs` alive because five files
read it, 01-2 deletes it with all five readers in one commit, and 01-3 moves
every caller of `/control/bundle` in the same commit that deletes the route.

**What it unblocks.** 02-1, 02-2, 03-4, 03-6, 04-6, 10-4. It also closes eight
of the fifteen defects plan 01 lists, including the open management plane
(`CorsLayer::permissive()` with no token) and the invented `16_384` context
default in two places.

**Questions first.** None. Q06 and Q07 are answered, so the engine table 01-1
writes carries Vulkan on all three platforms with CUDA and ROCm as packs. The
prompt-cache choice is a bench measurement inside 01-2, not a question, and only
the winning mechanism is built.

### Phase 3 — Where a turn runs, and it says so

**Slices.** 02-1 The provider registry, the id scheme, the disclosure and the
client switch `[agent]` · 02-2 Structured failure across providers `[agent]` ·
01-4 Image renders as a queued job `[agent]` · 01-11 Supervision, logging and
the drain inside `hearthd` `[agent]`.

**Why here.** It repairs the defect §5.2 and §10 already forbid: every assistant
entry records `hearthd:loopback` whatever model ran. Plans 04 and 05 both read
the resolved provider id, and plan 08 cannot sort the Providers page into a nav
group until the page's shape is known. 02-1 lands after 01-3 because a token
added before the three callers move breaks every turn. 01-4 lands after 02-1
because 02-1 moves the `/v1` relay's base URL into the registry.

**What it unblocks.** 04-6 (a real window per model, so `admitTools` measures
the right one), 03-6, 02-3 to 02-8, and the honest per-turn disclosure every
later surface draws.

**Questions first.** None. Q16 and Q17 are applied provisionally and block
nothing; Q03's answer already cut plan 01's slice 8 and put discovery in
`hearthp`.

### Phase 4 — The permission level, the review, and two new fences

**Slices.** 05-1 The level replaces the skip, end to end `[agent]` · 05-2 The
level reaches the sandbox and the origin gate `[agent]` · 05-3 Auto reviews
every command `[agent]` · 05-6 Connector tools come under the gate `[agent]` ·
05-7 The browser profile becomes one card per app `[agent]` · 05-8 The ask
surface tells the truth when nobody is there `[agent]` · 05-4 The fence on Linux
`[agent]` · 05-5 The same fence on macOS `[blocked: a Mac to verify on]`.

**Why here.** Plans 04, 06 and 07 all read the level, the ask-kind list and the
connector decision, and 06's `terminal` kind must land inside 05's closed
rewrite rather than beside it. The two new fences sit here rather than with
packaging because they are the enforcement the level rests on: without them,
macOS and Linux would ship with the sandbox provider reporting `none` and every
shell command asking at Manual. 05-2 also deletes the gate's `cwd` input, so the
gate stops deciding on a different absolute path than the file kit opens.

**What it unblocks.** 06-6 (the `terminal` ask kind), 07-1 and 07-12 (the
connector gate), 04-8's grant row, 08-1 and 08-6 (the Permissions page's shape),
and the macOS and Linux packaging of phase 12.

**Questions first.** Q103's Mac half, for 05-5 alone. **05-4 needs no machine
Q103 names:** the bubblewrap fence is a kernel-namespace property, so Ubuntu
24.04 under WSL2 proves it exactly as a desktop does. What needs a real Linux
desktop session — the AppImage's first run, the freedesktop icon set, the engine
load — is phase 12's. Everything else in the phase is decided: Manual on a fresh
install, the deny-read floor at every level, the Auto Review pipeline, one card
per app for the browser profile, and no connector card at Skip all.

### Phase 5 — The token vocabulary and the cascade

**Slices.** 09-3 Colour completeness `[agent]` · 09-4 Shape, depth and the class
hooks `[agent]` · 09-5 Material and motion tokens `[agent]` · 09-6 Type tokens
`[agent]` · 09-6a The reconciliations `[agent]` · 09-7 The cascade: four layers,
the six `!important` and their inline partners `[agent]`.

**Why here.** After this phase no slice writes an inline radius, shadow, blur,
padding, gap or font size, and `hs.guard` pins the approval surfaces so no theme
can hide what a person is approving. Before it, every UI slice in phases 6 to 11
would write literals somebody has to unpick later. It sits after phase 4 because
the guard layer pins the permission card phase 4 defines.

**What it unblocks.** 04-2 and 04-7, all of 06, 08-1, 09-8 to 09-14.

**Questions first.** Q112 (a visible keyboard focus ring), because 09-4 already
touches every control the rule would cover; answering it later means a second
pass over all of them.

### Phase 6 — Ash: the harness, the tools and what it draws

**Slices.** 04-2 Fenced diagrams and charts `[agent]` · 04-3 The workspace
walker: `GET /fs/find` and the `find` core tool `[agent]` · 04-4 `@` mentions
`[agent]` · 04-5 Slash commands for skills `[agent]` · 02-3 The merged catalogue
gates the picker `[agent]` · 04-6 The harness `[agent]` · 04-7 Artifact cards
and the `preview` panel `[agent]` · 04-8 Subagents, and `delegate` into any app
`[agent]` · 04-9 Interactive artifacts `[agent]` · 01-9 Vision for a text-only
primary `[agent]`.

**Why here.** 04-6 measures the session's own model, so it needs the resolved
per-turn model of phases 2 and 3. 02-3 lands beside it because both read
`capabilities.tools`, and 02-3 makes `agent.model` a required manifest block — a
consented fact, so every enabled app goes `needs-review` once. 04-4 also repairs
a live confinement hole: `appendUserEntry` resolves an attach path against the
daemon's cwd today. 04-8 needs the `sessions.spawn` grant path phase 4 built.

**What it unblocks.** 06's composer chip row and clickable turn summary, 07's
connector sizing against one measurement, 08-7's Skills page, and the artifacts
connector Ash publishes from 04-9.

**Questions first.** Q104 (confirm no voice ships), because 04's composer action
row is drawn here and a microphone button drawn now would be deleted later.
Q100 is answered and carried: 04-5 builds one `GET /skill` route with an optional
`session` query, one accessor and one place a collision is reported, which is
what 08-7 reads in phase 10.

### Phase 7 — One installed tree: packaging, the tray and the drain

**Slices.** 10-4 Windows packaging, the tray, and the one shutdown path
`[agent]` · 10-5 The updater, against the mock feed `[agent]`.

**Why here.** Four later phases cannot be verified from a source checkout. The
marketplace writes into a data root and needs a `bundledAppsDir` that is not a
source path. The terminal needs `node-pty` unpacked from the asar with its
per-platform prebuild. The theme loader resolves `resources/themes`, which
`main/index.ts` reaches today with `../../resources`. It sits after phase 2
because the installer carries `hearthd`, the dashboard and the Windows engine
set, and after phase 4 because the elevated Windows sandbox step is what makes
the quiet tier real.

**What it unblocks.** All of phase 8, 06-6, 09-8 to 09-13, 10-6, and the
onboarding hand-over of phase 13.

**Questions first.** None. Q85, Q86, Q88 and Q90 are answered: **one tray per
installed download** — the all-in-one download owns one tray labelled “Quit
Hearthscale” that stops all three of its programs, and a Hearthscale Server
download beside it owns a second labelled “Quit Hearthscale Server” — the
automatic check on, a realm evicted 60 s after it is hidden, and the update
surface a fourth title-bar button left of Help.

### Phase 8 — The marketplace, its connectors and the scheduler

**Slices.** 07-1 Per-tool narrowing on the connector page `[agent]` · 07-2 The
OAuth relay to spec `[agent]` · 07-3 The registry client and the seed catalogue
`[agent]` · 07-4 `headers` and `scope`, and connector install `[agent]` · 07-6
`pack`, install, update and uninstall `[agent]` · 07-7 The Marketplace surface
`[agent]` · 07-9 Caller-scoped published calls `[agent]` · 07-10 The scheduler
finished `[agent]` · 07-11 The `schedules` plugin and `recommends` as the
attachment `[agent]` · 07-13 The publishing page and the developer policies
`[agent]`.

**Why here.** It needs the gate of phase 4 and the installed tree of phase 7. It
is ten consecutive `[agent]` slices, the second-longest unaided run in the plan
after phase 9's fourteen, and it is what puts Ash on a machine at all now that
Ash is not bundled. It is also
what plan 06 installs `bundled/github` through and what plan 11 documents.

**What it unblocks.** 06-11, 06-12, 06-13; 11-9's marketplace and connectors
pages; plan 12's install-Ash step; the `api.mismatch` producer §7.7 has never
had.

**Held back inside this phase.** 07-5 The device authorization grant
`[blocked: the connector GitHub App]` · 07-8 The registry repository, the
crawler and the hosted schema `[blocked: the hearthscale/registry repository
and the registry GitHub App]` · 07-12 GitHub as the first registry connector
`[blocked: the connector GitHub App]`. These move to phase 12.

**Questions first.** Q109 (whether `bundled/github` ships inside the client or
from the marketplace), because 07-3's seed and `installBundledApps` both name
the answer. Q107 again, because 07-3's seed must show something sensible with no
network.

### Phase 9 — The workspace surfaces: diff, terminal and pull requests

**Slices.** 06-1 Notices, icon roles and panel marks `[agent]` · 06-2 The
launcher reads the manifest `[agent]` · 06-3 The patch parser and the diff view
`[agent]` · 06-4 `/vcs/*` and the real diff `[agent]` · 06-5 The turn link and
review comments `[agent]` · 06-6 The pty and the terminal routes `[agent]` ·
06-7 Terminal manners `[agent]` · 06-8 Panel tabs survive a restart `[agent]` ·
06-9 `panel.place` minting `[agent]` · 06-10 `contributes.settings` and the app
secret `[agent]` · 06-11 The GitHub plugin: the list `[agent]` · 06-12 The
GitHub plugin: the detail `[agent]` · 06-13 The GitHub connector for agents
`[agent]` · 06-14 The reference app follows the product `[agent]`.

**Why here.** It is the last of the large feature phases because it needs four
other plans at once: 05's ask kinds and its two new fences, 07's install path,
09's tokens and 10's native packaging. 06-2 must land before every later
manifest edit means anything, because `contributes.corePanels` is declared and
read by nothing today.

**What it unblocks.** 11's `/docs/panels/` diff and terminal sections; a masked
secret field every later app that needs a key uses.

**Before it starts.** The `node-pty` ABI check against the shipped Electron. It
is an agent's task and it takes minutes; if it fails, 06-6 becomes
`[blocked: the platform running as hearthp on Simon's machine]`.

### Phase 10 — The settings shape, the themes and the composer picker

**Slices.** 08-1 Anchor the app page header `[agent]` · 08-4 The sent prompt
shows chips `[agent]` · 08-6 Four groups in the nav `[agent]` · 08-7 Skills
joins Integrations `[agent]` · 05-9
The composer picker, and the ask card from `packages/ui` `[needs Simon]` · 02-5
The Providers page becomes read-write `[agent]` · 09-8 The theme format, its
loader and its watchers `[agent]` · 09-9 The Appearance page's Theme section
`[agent]` · 09-10 Cupertino, the ported theme `[agent]` · 09-11 Regenerate the
bundled colourways `[agent]` · 09-12 The default interface font `[agent]` ·
09-13 The design-sync pass `[agent]`.

**Why here.** Every slice reshapes a page another plan also writes. Landing them
after phases 5 to 9 means the nav, the tokens and the pages have stopped moving,
so Simon judges one settled surface instead of four drafts. 02-5 must precede
03-6, which adds one row to the same page. 08-7 sits after 04-5, which built the
session-less listing it reads.

**What it unblocks.** 03-6 (the second computer's row), 11-9 (the settings and
skills pages), and 01-7 (the dashboard, which shares the Providers naming
decision).

**Questions first.** Q108 (the shield glyph and the picker's words) for 05-9;
Q110 (a mark on a nav group header) and Q111 (an app drawing its own icon) for
08-6 and 08-1; Q113 (whether the ported theme is called Cupertino) for 09-10.

### Phase 11 — The account, the providers and the model library

**Slices.** 03-1 Confirm the key math and the bare-id dial `[agent]` · 03-2a The
database column and the directory response `[agent]` · 03-2b The approval page
`[blocked: a Google OAuth client with the local redirect URI registered]` · 03-3
The platform's account routes and the CLI `[agent]` · 03-4 `hearthd` links as an
inference device `[agent]` · 03-5 The profile mark and the account menu
`[agent]` · 03-6 A second computer serves models `[agent]` · 01-5 Downloads,
disk and delete `[agent]` · 01-6 Load settings and per-model defaults `[agent]` ·
01-7 The dashboard `[agent]` · 01-12 Cloud upstreams re-homed
`[needs Simon: Q08]` · 01-13 Tier bundles `[agent]` · 02-4 Ollama and LM Studio
`[blocked: Ollama and LM Studio installed and running]` · 02-6 Cloud providers
by API key `[blocked: a working API key for one OpenAI-compatible endpoint]` ·
02-7 Codex, text only `[blocked: the codex CLI installed and signed in]` · 02-8
The subscription tool bridge `[blocked: the codex CLI installed and signed in]`.

**One rule for third-party software.** A slice that cannot be verified until a
program somebody else ships is installed and signed in on the machine is
`[blocked]`, whichever program it is. That is why 02-4, 02-6, 02-7 and 02-8 all
carry the tag: the code is an agent's, and the verification is not.

**Why here.** Every slice sits on a page phase 10 just settled, or needs a
credential a person supplies. The dashboard (01-7) is the largest UI in the plan
and it shares its naming decision with 02-5 and 03-6. The tier bundles (01-13)
are what a first run downloads, and phase 13's onboarding offers them.

**What it unblocks.** The launch bundle's actual contents; the account-wide
memory app §13 records as blocked on accounts; plan 12's account step and its
bundle step.

**Questions first.** Q08, the one pending explanation that still holds a slice
(01-12). Nothing else in the phase waits on a decision.

### Phase 12 — The other two platforms, and the signed release

**Slices.** 01-14 macOS and Linux `[blocked: a Mac and a Linux machine to verify
on]` · 09-14 The other two platforms `[blocked: a Mac and a Linux machine to
verify on]` · 10-6 Windows signing `[blocked: an Azure Trusted Signing
account]` · 10-7 The release pipeline `[blocked: the releases repository and its
PAT]` · 10-8 The web deploy pipeline, restored for the merge `[agent]` · 10-9
macOS `[blocked: a Mac to verify on, and the Apple identity]` · 10-10 Linux
`[blocked: an Ubuntu 24.04 desktop to verify on]`, which also runs plan 03 slice
3's `secret-store-unavailable` check with the Secret Service daemon stopped ·
10-11 The Hearthscale Server
download `[needs Simon: the server SKU]` · 07-5 The device authorization grant
`[blocked: the connector GitHub App]` · 07-8 The registry repository, the
crawler and the hosted schema `[blocked: the registry repository and its GitHub
App]` · 07-12 GitHub as the first registry connector `[blocked: the connector
GitHub App]` · 03-7 The live origin `[blocked: a Google OAuth client
whose external consent screen Google has verified]`.

**Why here.** Every slice waits on a machine, an account, a certificate or the
merge. The two non-Windows platforms are launch work, and their code is written
by an agent inside their own plans — what waits is the by-hand verification rule
4 requires. 10-8 restores the pipeline that the merge needs, and 03-7 and 11-12
both stand behind it.

**What it unblocks.** The launch itself, and the documentation pages that claim
three platforms.

**Questions first.** Q103 (the Mac, the Linux desktop and the Apple membership),
Q105 (whether the production database is migrated or replaced at the first
deploy from the merged tree), Q114 (whether the Hearthscale Server download
ships at launch).

### Phase 13 — Onboarding, the documentation, and the live tree

**Slices.** 12-1 The design pass `[needs Simon]` · 12-2 The flow, built
`[needs Simon: 12-1]` · 11-3 The pages the shipped UI already fixes `[agent]` ·
11-4 The URL map and the type that closes one direction `[agent]` · 11-5 Wire
the Help button `[agent]` · 11-6 `HelpTip` carries a link, on three rows
`[agent]` · 11-7 The sitemap, `robots.txt` and the two `llms` files `[agent]` ·
11-8 `app.schema.json` at its `$id` `[agent]` · 11-11 The build-time link check
`[agent]` · 11-9 The pages other plans decide `[blocked: plans 02, 03, 05, 06,
07, 08 and 10]` · 11-10 The pages that make claims `[blocked: the installer and
the onboarding flow]` · 11-13 The site's copy pass, and the way in from the
marketing page `[needs Simon]` · 11-12 Publish, and verify on the real host
`[blocked: the merge to main and plan 10's deploy slice]`.

**Why here.** Onboarding is the last thing built because it strings together
every surface the other twelve plans ship: it sits after 01-13, 03-5, 05-9,
07-6, 07-7 and 10-4. Documentation describes surfaces, so it is written after
those surfaces stop moving, and `/docs/install/` cannot describe a first run
until 12-2 has drawn one. **11-12 is the release gate for 11-5 and 11-6:** no
client build that ships a documentation URL reaches a user before the tree is
live, or every `?` lands on the marketing hero.

**Questions first.** Q117 (hand-over or one surface), Q118 (can the flow be
re-opened), Q119 (does it mention the level), Q120 (does the Ash step end on the
enable card) and Q107 for 12-1; Q115 (the marketing copy and the Pricing
section) for 11-13.

---

## Within each category

Slices in build order, copied from the plans.

### 01 — Inference engine and models

There is no slice 8, no slice 10 and no slice 15: external-runtime discovery is
category 02's, dictation does not ship, and speech output is deferred with it.
The numbers are left where they were so other plans' references still land.

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Engine artefacts and the hardware survey | agent | Engines become versioned, surveyed, selectable artefacts |
| 2 | Router mode, the model library layout and the prompt cache | agent | One `llama-server` in router mode owns every GGUF model |
| 3 | The catalogue, the two planes and the TypeScript client | agent | One catalogue document, push instead of polling, a management plane a web page cannot reach |
| 4 | Image renders as a queued job | agent | Images run on the engine this machine has, never at chat latency |
| 5 | Downloads, disk and delete | agent | No unconsented 7 GB, and a library the user controls |
| 6 | Load settings and per-model defaults | agent | LM Studio's settings, in the order LM Studio learned to give them |
| 7 | The dashboard | agent | The expert surface, built from `packages/ui`, with Discover and a folder-scan library |
| 9 | Vision for a text-only primary | agent | A text-only model meets an image through a labelled, untrusted description |
| 11 | Supervision, logging and the drain | agent | §3.3 and §3.4, built; `link.rs` and `device-token.json` stay |
| 12 | Cloud upstreams re-homed, and the app-facing model surface settled | needs Simon | One place a cloud upstream is configured; no declared model surface left unreachable |
| 13 | Tier bundles | agent | What a first run actually downloads: small, mid and large by surveyed device memory |
| 14 | macOS and Linux | blocked | The daemon stops being Windows-only; Metal through llama.cpp and no MLX |

### 02 — Cloud, subscriptions and the model picker

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | The provider registry, the id scheme, the disclosure and the client switch | agent | One registry, one id scheme, the resolved provider id on every turn |
| 2 | Structured failure across providers, and what the log records | agent | An error from any provider is a code with a provider on it |
| 3 | The merged catalogue gates the picker | agent | The picker shows only what the owning app can use |
| 4 | Ollama and LM Studio | blocked | The two local runtimes appear without configuration, read-only |
| 5 | The Providers page becomes read-write | agent | Add, check and remove a provider; set the role defaults; every `hearthd` row read-only |
| 6 | Cloud providers by API key | blocked | A user-configured OpenAI-compatible endpoint works end to end |
| 7 | Codex, text only | blocked | A ChatGPT subscription answers a turn |
| 8 | The subscription tool bridge | blocked | A subscription model can call Hearthscale's tools |

### 03 — Account and device pairing

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Confirm the key math and the bare-id dial | agent | Prove the two facts the design rests on, before any code |
| 2a | The database column and the directory response | agent | The server half's data is complete, with no browser in the loop |
| 2b | The approval page | blocked | A person signs in with Google and approves, on a `packages/ui` page |
| 3 | The platform's account routes and the CLI | agent | `hearthp` can link, list, cancel and unlink with no client involved |
| 4 | `hearthd` links as an inference device | agent | A GPU box, or this machine's engine, appears in the directory |
| 5 | The profile mark and the account menu | agent | The ask, end to end, through the real UI |
| 6 | A second computer serves models | agent | Add one of your computers as a source of compute, with no address typed |
| 7 | The live origin | blocked | The flow runs against the deployed api, from an installed build |

### 04 — Ash: the chat agent and its harness

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Ash leaves the tree, and no app id is hard-coded | agent | Ash is an ordinary app, installed like any other, and the product has no favourite |
| 2 | Fenced diagrams and charts | agent | Every model, whatever it is, can draw |
| 3 | The workspace walker: `GET /fs/find` and `find` | agent | One bounded, confined search, reachable by the client and the model |
| 4 | `@` mentions in the composer | agent | Tag a workspace file by typing, without inventing an authority |
| 5 | Slash commands for skills | agent | `/` lists skills and writes prose; one route, `session` optional, answers a settings page too |
| 6 | The harness | agent | The tool set adapts to the model, automatically and visibly |
| 7 | Artifact cards and the `preview` panel | agent | A file the agent wrote is a thing you can look at |
| 8 | Subagents, and `delegate` into any app | agent | Ash delegates — to itself or to another app — and the sidebar shows the children |
| 9 | Interactive artifacts | agent | An artifact that runs, on its own per-artifact CSP, and any app can have one |

### 05 — Permissions and approvals

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | The level replaces the skip, end to end | agent | One dial, one file, one route, one event |
| 2 | The level reaches the sandbox and the origin gate | agent | The two loudest cards obey the dial, and every automatic yes is written down |
| 3 | Auto reviews every command | agent | Every command approved or denied — a deterministic judge, then a reviewer turn |
| 4 | The fence on Linux | agent | The quiet tier exists on Linux, and the probe stops claiming it already does |
| 5 | The same fence on macOS | blocked | The quiet tier exists on macOS, with no install step and no elevation |
| 6 | Connector tools come under the gate | agent | The level means something for MCP; `connector` gets its minting path |
| 7 | The browser profile becomes one card per app | agent | "Signed in" stops meaning "has a cookie", and one card replaces a per-origin run |
| 8 | The ask surface tells the truth when nobody is there | agent | An unattended turn refuses instead of parking |
| 9 | The composer picker, and the ask card from `packages/ui` | needs Simon | The dial where Simon asked for it, drawn from one component library |

### 06 — Coding and workspace surfaces

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Notices, icon roles and panel marks | agent | Copied work carries its licence; every panel kind draws a real mark |
| 2 | The launcher reads the manifest | agent | `contributes.corePanels` is the switch it was always declared to be |
| 3 | The patch parser and the diff view | agent | A unified patch renders in the panel |
| 4 | `/vcs/*` and the real diff | agent | The panel shows the working tree of a repository the user attached |
| 5 | The turn link and review comments | agent | "Changed 3 files" opens those three files; a line comment reaches the model |
| 6 | The pty and the terminal routes | agent | A working shell in the panel |
| 7 | Terminal manners | agent | It behaves like a terminal |
| 8 | Panel tabs survive a restart | agent | The tabs a user left open are there after a relaunch |
| 9 | `panel.place` minting | agent | One app's panel appears inside another's window |
| 10 | `contributes.settings`: declared fields and an app secret | agent | An app can ask for a value, and for a key, with no hand-written page |
| 11 | The GitHub plugin: the list | agent | Pull requests in the panel, on a token the user pasted |
| 12 | The GitHub plugin: the detail | agent | One pull request reads in full; its patch opens in the diff panel |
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
| 7 | The Marketplace surface | agent | The sidebar row has a destination, and Ash has a way in |
| 8 | The registry repository, the crawler and the hosted schema | blocked | Anyone can publish, from a public or a private repository |
| 9 | Caller-scoped published calls | agent | A plugin can reach a core capability on the caller's behalf |
| 10 | The scheduler finished | agent | Every schedule can be seen, stopped and trusted |
| 11 | The `schedules` plugin and `recommends` as the attachment | agent | One central point for schedules, attached by the manifest that recommends it |
| 12 | GitHub as the first registry connector | blocked | One click adds GitHub |
| 13 | The publishing page and the developer policies | agent | The store says exactly what it does and does not claim |

### 08 — Settings and UI polish

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Anchor the app page header | agent | The app name and its logo sit in the same place for every app and plugin |
| 2 | One chip, in `packages/ui` | agent | One `FileChip` in the composer and in the sent prompt |
| 3 | An image attachment shows its picture | agent | A real thumbnail on Windows and macOS, a type mark on Linux, bounded at 104 px |
| 4 | The sent prompt shows chips | agent | Inert chips replace the "Attached:" prose, down all three rewind paths |
| 5 | The breadcrumb learns two-level pages | agent | The trail is derived from the page id, with no per-page special case |
| 6 | Four groups in the nav | agent | General, Integrations, Apps, Plugins, from one `group` field |
| 7 | Skills joins Integrations | agent | A Skills settings page over the session-less `/skill` 04-5 builds |

### 09 — Design system, themes and appearance

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Repair the written vocabulary | agent | Nothing describes a theme format, a class or a font arrangement that does not exist |
| 2 | Two icon vocabularies, one source | agent | 74 interface roles and 20 transcript roles, both Remix, separately authorable; `lucide-react` deleted |
| 3 | Colour completeness | agent | `--accent-ink`, the status colours, the turn mark's stops, the light-scheme grain |
| 4 | Shape, depth and the class hooks | agent | A radius, a shadow and a resting metric a theme can actually reach |
| 5 | Material and motion tokens | agent | Blur, grain and easing become the theme's |
| 6 | Type tokens | agent | 12 sizes, 3 weights, and a chat size that scales the reply and the prompt |
| 6a | The reconciliations | agent | 12 radii, 2 weights, 8 type sizes moved onto the house roles |
| 7 | The cascade | agent | Four layers; the six `!important` and their inline partners removed |
| 8 | The theme format, its loader and its watchers | agent | A theme is a folder a person writes |
| 9 | The Appearance page's Theme section | agent | Pick and remove a theme, with no synthetic head entries |
| 10 | Cupertino, the ported theme | agent | Prove the system with a real look carried across under MIT |
| 11 | Regenerate `ember`, `moss` and `ocean` | agent | One generator, no hand-authored second design |
| 12 | The default interface font, vendored | agent | Inter Variable on every machine, and a wordmark that does not move |
| 13 | The design-sync pass | agent | Conventions, config, the missing previews, the pipeline |
| 14 | The other two platforms | blocked | The corner shape, the fonts and the watchers read the same on macOS and Linux |

### 10 — Distribution, updates, signing and performance

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | The numbers, and the bar | agent | Know the floor, and where T3 Code stands, before changing anything |
| 2 | Close the unbounded caches | agent | Memory stops growing with use |
| 3 | The remaining named hot spots | agent | Remove the O(n²) allocation; stop pinning every opened session |
| 4 | Windows packaging, the tray, and the one shutdown path | agent | An installed Hearthscale that runs from its own tree, and a shutdown that drains |
| 5 | The updater, against the mock feed | agent | The whole in-app update flow, provable without a public release |
| 6 | Windows signing | blocked | A signed installer, and a verified signature check on update |
| 7 | The release pipeline | blocked | A tag produces a signed, uploaded release with no local steps |
| 8 | The web deploy pipeline, restored for the merge | agent | The day the branch reaches `main`, the site and the api deploy |
| 9 | macOS | blocked | The second platform, on the same one version; the terminal's macOS pass rides here |
| 10 | Linux | blocked | The third platform, a first run that survives its two traps, the terminal's Linux pass, and plan 03's `secret-store-unavailable` check |
| 11 | The Hearthscale Server download | needs Simon | A machine can lend compute without installing the client |

### 11 — Documentation and help

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | Clear the landing of dead code; a real 404 | agent | The site tells the truth about a URL it does not have, in the page and the status |
| 2 | The pipeline, the chrome, the template, the markdown twin, the first two pages | agent | `/docs/` reads with JavaScript disabled, at every width, and has a twin beside it |
| 3 | The pages the shipped UI already fixes | agent | Everything a user can see today is written down |
| 4 | The URL map, and the type that closes one direction | agent | A settings page cannot exist without a documentation page |
| 5 | Wire the Help button | agent | Help opens the documentation for what is on screen |
| 6 | `HelpTip` carries a link, on three rows | agent | A row that can be misunderstood offers depth without a second line |
| 7 | The sitemap, `robots.txt` and the two `llms` files | agent | A crawler and an agent both find the whole documentation from the site root |
| 8 | `app.schema.json` at its `$id` | agent | The URL every scaffolded manifest points at returns a schema |
| 9 | The pages other plans decide | blocked | Each surface gets its page once its wording is frozen |
| 10 | The pages that make claims | blocked | Install, privacy, troubleshooting, and what Hearthscale is, on three platforms |
| 11 | The build-time link check | agent | A shipped link cannot point at a page, an anchor or a twin that does not exist |
| 12 | Publish, and verify on the real host | blocked | Every URL the client ships resolves on `hearthscale.com` |
| 13 | The site's copy pass, and the way in from the marketing page | needs Simon | One origin, one story |

### 12 — Onboarding

| # | Slice | Tag | Goal |
| --- | --- | --- | --- |
| 1 | The design pass | needs Simon | The flow exists on paper, in Simon's own hand, with the installer beside it |
| 2 | The flow, built | needs Simon | The first window is the flow, and its last step leaves the user in a chat with Ash |

---

## What Simon must decide before coding starts

Full text, reasoning and consequences are in
[`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md). Q01 to Q102 are answered; only these
remain.

**Before phase 1.**

- **Q106** — which GitHub account owns Ash's repository? 04-1 moves the app
  folder into it, and the account is the "Published by" line on the marketplace
  card of the product's own example app.
- **Q107** — what does a first run with no network show? It bounds 04-1's
  first-run verification, 07-3's seed and plan 12's install-Ash step, and no
  plan may invent a fallback for it.
- **Q108** — which shield mark stands for Auto and Skip all, and do the picker's
  words read Manual / Auto / Skip all? 09-2 adds the two roles in phase 1;
  answering later means a second pass over the icon table.
- **Q111** — does an installed app draw its own icon? 04-1 deletes
  `AppManifest.icon` in phase 1. A Yes answered after that would make 08-1 re-add
  a contract field an earlier slice deleted, which rule 3 forbids.
- **Q116** — does a documentation page draw a "Copy Markdown" button? It decides
  one control in 11-2's template, and whether "no script tag of any kind" stays
  a property the build can check.

**Before phase 4.**

- **Q103** — which Mac, which Linux desktop, and is the Apple membership
  current? 05-5 is the first slice that waits on it, and only its Mac half:
  05-4's bubblewrap fence is proved under WSL2, because a fence is a
  kernel-namespace property. The Linux **desktop** is phase 12's, for the
  AppImage's first run, the freedesktop icon set and the engine load — 01-14,
  09-14, 10-9 and 10-10.

**Before phase 5.**

- **Q112** — does the shell get a visible keyboard focus ring? 09-4 already
  touches every control the rule would cover.

**Before phase 6.**

- **Q104** — confirm that no voice capability ships at launch, so the composer's
  action row is drawn once.

**Before phase 8.**

- **Q109** — does the GitHub pull-request plugin ship inside the client, or from
  the marketplace like Ash? It settles `installBundledApps` and 07-3's seed.

**Before phase 10.**

- **Q110** — does a settings nav group header carry a mark?
- **Q113** — is the bundled port called Cupertino, and does its tile credit its
  author?

**Before phase 11.**

- **Q08** — do we delete app-declared models and providers, and `ctx.models`
  with them? It is the one pending explanation that still holds a slice, 01-12.

**Before phase 12.**

- **Q105** — is the production database migrated in place or replaced at the
  first deploy from the merged tree? Plans 03 and 10 recommend opposite answers.
- **Q114** — does Hearthscale Server ship as its own download at launch?

**Before phase 13.**

- **Q117, Q118, Q119, Q120** — the onboarding flow's shape: hand-over or one
  surface, whether it can be re-opened, whether it mentions the permission
  level, and whether the Ash step ends on the enable card.
- **Q115** — what the marketing page says at launch, and whether the Pricing
  section survives.

**Not gating a phase, but answer it early.**

- **Q121** — are `PLATFORM.md` and `DESKTOP.md` deleted or archived once this
  plan is approved? It decides whether eighty superseded statements are a to-do
  list spread across twelve plans or a record nobody edits.
- **Q16, Q17, Q31, Q38, Q94** — the five pending explanations that block
  nothing. Each recommended answer is applied provisionally, so a different
  answer is a change to a plan rather than to a build.

## What is blocked on the outside world

| What is missing | Who obtains it | What waits |
| --- | --- | --- |
| A **Mac** to verify on — any Apple-silicon machine on the current macOS, borrowed for a week | Simon (Q103) | 05-5, 09-14, 01-14, 10-9 |
| An **Ubuntu 24.04 desktop session** — a Hyper-V guest is enough. **Only a desktop session waits**: the bubblewrap fence is a kernel-namespace property, so 05-4 proves it under WSL2 in phase 4. What needs a desktop is the AppImage's first run, the freedesktop icon set and the engine load | Simon (Q103) | 10-10, 09-14, 01-14, and 03-3's `secret-store-unavailable` check, run inside 10-10 |
| An **Apple Developer ID**. §14 records an identity expiring 2027-02-01 whose private key cannot be reissued; enrolment is not instant | Simon (Q103) | 10-9, and macOS notarisation with it |
| An **Azure Trusted Signing** account in Simon's own name ($9.99/month) | Simon | 10-6, and the elevated Windows sandbox step through it. Unsigned means the installer cannot elevate and the quiet tier is struck from launch in writing |
| A **public releases repository** — `T-R3x3r/hearthscale-releases` — and its PAT secret | Simon | 10-7; the feed's name is baked into every shipped `app-update.yml` |
| A **Google OAuth client** with the local redirect URI registered, and an external consent screen Google has verified | Simon, in the Google Cloud console | 03-2b for local verification, 03-7 for the live origin |
| A **connector GitHub App**, registered with the device flow enabled | Simon | 07-5, 07-12 |
| A **registry GitHub App** and the **`hearthscale/registry`** repository, with the App's private key in that repository's secrets | Simon | 07-8 |
| The **merge to `main`**, and the first deploy from the merged tree | Simon | 10-8's live cutover, 03-7, 11-12 |
| A **working API key** for one OpenAI-compatible endpoint | Simon | 02-6 |
| **Ollama and LM Studio (0.4.0 or later)** installed and running, each with a model | Simon's machine | 02-4 |
| The **`codex` CLI** installed and signed in through `codex login` | Simon's machine | 02-7, 02-8 |
| A **second machine or a GPU box** | Simon | Cross-machine verification of the remote engine; 03-6 verifies by dialling this machine's own `hearthd` |

Two slices are blocked inside the repository rather than outside it, and both
wait on an agent's work: 11-9 and 11-10 wait on the surfaces plans 02, 03, 05,
06, 07, 08, 10 and 12 freeze.

## Cross-plan conflicts, settled

Nothing is left open here. Each of these was a place two plans said different
things, and each is now one statement in the plan that owns it, recorded so that
nobody re-opens it:

- **The provider id is one path segment.** Plan 02 splits `<providerId>/<modelId>`
  on the first slash, so this machine's engine is `hearthd` and a paired remote is
  `hearthd-<endpointId8>`. Plans 01 and 03 write it that way.
- **The session-less `GET /skill` listing is 04-5's.** One route, `session`
  optional, one accessor, one place a collision is reported (Q100). 08-7 is
  `[agent]` and reads it.
- **`installBundledApps` installs the browser and the `schedules` plugin.**
  Plans 04, 07 and 12 all say so in those words. Whether `bundled/github` joins
  them is Q109, which is still open.
- **The composer picker is 05-9**, after plan 05 was renumbered. Plan 12 and the
  Blocks lines of Q42 and Q47 name it.
- **The engine set lives inside the app bundle** at `resources/inference/engines/`,
  with the CUDA and ROCm packs in the data root (Q99). Plans 01 and 10 agree.
- **An app names a transcript mark and never draws one.** `AppToolDecl.icon` is
  a role name from plan 09's closed list, checked at install; `setChatIconSet`
  and a theme's `chat/` folder are the user's seam alone.
- **The launch build dials over iroh and accepts nothing.** `@number0/iroh`, its
  N-API binary and `iroh-endpoint.cjs` are in the payload with an explicit
  `workerPath`; the accept listener is deferred.
- **The artifacts connector is not a marketplace entry.** Ash publishes it, so
  installing Ash supplies it; the seed holds two rows, the GitHub connector and
  Ash.
- **Runtime discovery lives in `hearthp`** and plan 01 slice 8 is cut (Q03), the
  settings page is called Providers and plan 02 owns its shape (Q24), onboarding
  is plan 12 (Q101), and the transcript's marks are Remix line variants in their
  own authorable table (Q102).

## What the older documents say that the plans supersede

One line per statement that becomes false, with the plan whose build makes it
so. No amendment text is proposed anywhere, and no decision number is allocated
in either document. Whether the documents are struck slice by slice or archived
whole is Q121.

### `docs/PLATFORM.md`

| Section | The statement that becomes false | Plan |
| --- | --- | --- |
| §1 (:32-33) | "They do not pick models, quantizations or context sizes; they install one app and it works" | 01, 02 |
| §1 (:84) | The disclosure ladder's "An app-declared cloud provider: opt-in, marked in the model list and on every turn" | 02 |
| §1 | "the two things we host — the device directory and the hash-pinned OAuth client document" | 07 |
| §1 | "Internal — do not communicate publicly, like the store and the platform ambition, until the SDK is published on purpose" | 07 |
| §1 (:44) | "Three programs, two downloads, and a headless install" | 10 |
| §2 rule 2 (:107-108) | "unless a durable grant the user created covers it or the user has set the skip" | 05 |
| §2, the noun budget (:151) | "The noun budget is eleven" — Skip leaves it, and Provider joins as a twelfth | 05, 02 |
| §2 rule 13 (:142-146) | "Four consumers render outside the Electron client: the installer, …" — the installer renders nothing from `packages/ui`, and the landing's documentation pages render in Node at build time | 10, 11 |
| §2 rule 14 (:147-149) | "`hearthp` binds no iroh listener before Slice 6, and none before a written threat model" | 03 |
| §3 (:296, :355-356) | "grants folders, binds connectors, sets the skip", and the authority log's "skip set" | 05 |
| §3.3 (:207-209) | "On a local install the desktop client probes `hearthp.json`; … the installed `hearthp` is spawned and owned" | 10 |
| §3.3 (:215-216) | The tray labels "Quit Hearthscale (platform)" and "Quit Hearthscale (inference)" | 10 |
| §3.3 (:227-230) | "The desktop client updates the daemon it supervises. A headless install updates with `hearthscale update`" | 10 |
| §3.5 (:252-260, :266-268) | The three program folders, the family installer drawn from `packages/ui`, and the payload streamed from our own origin | 10 |
| §3.5 (:271-276) | The first-run bullet's ordered step list, and "The installer ends in first-run onboarding" | 12 |
| §4.3 (:334, :336) | "'connector' // subject: a connector id, with the slot"; the eight-capability list and `panel.place`'s subject | 05, 06 |
| §4.3 | `POST /grant` taking a path and writing its own label | 06 |
| §4.4 (:364-399) | The whole two-state-with-one-skip model: the opening, the ladder's step 6, the deny-list bullet, the skip paragraph and the record sentence | 05 |
| §4.5 (:429-432) | The ask kinds, which name four that are never raised and omit `connector.use` and `terminal`; and the stale unattended sentence | 05, 06 |
| §5.2 (:547) | `consent.by: 'user' \| 'grant' \| 'skip' \| 'manifest'`; and the `assistant` and `compaction` entries carrying no `usage` and no `inference` | 05, 02 |
| §5.6 (:650-653) | Artifacts going only to the session's `files/` and named only in the `tool_result` entry | 04 |
| §6.3 (:756, :768, :769, :773) | The route table as the whole surface; the Inference row's three routes; the Account group as exactly four routes; "About 55 routes" | 01, 02, 03, 04, 06 |
| §6.4 (:816) | `model/residency` listed as a server-scope event with no `PlatformEvent` member behind it | 01 |
| §7 (:882, :1854) | "The second consumer is `examples/coding-app`: a coding app with a diff panel" — the diff panel is host-drawn | 06 |
| §7 (:1088, :1098) and §8 (:1588-1596, :1590) | `a.tools.connector(slot, { include, max })`, which exists in no SDK; and the app-side narrowing order in the tool budget | 04, 07 |
| §7.1 (:910-911) | "installation and `hearthscale dev` are the only writers" | 07 |
| §7.2 (:925, :929, :931, :943) | The `agent` row's `{ name, description? }`; `contributes.corePanels` as `('browser' \| 'files' \| 'preview')[]`; `contributes.settings` as typed fields nothing renders; the `models`, `providers` manifest row; `schedules[].session` as two values | 02, 04, 06, 07 |
| §7.3 (:1059) | "Depth is capped at 1 and fan-out is small" | 04 |
| §7.4 (:1201) | `open(target: { url } \| { file: FileHandleRef })` | 06 |
| §7.6 | `hearthscale pack` writing a per-file `sha256.json` | 07 |
| §7.9 (:1382) | "Chat \| first-party app, shipped enabled; `bundled/chat`"; and the Scheduler row's authoring surface | 04, 07 |
| §7.11 (:1502) | A plugin "has no window of its own, never appears in the sidebar"; and "The first read of an authenticated origin asks once per origin" | 05, 06 |
| §8 (:1540, :1552, :1600, :1606-1610, :1616) | "it asks unless the skip is set"; the two cards that survive the skip; the identity ladder without the device grant; "An inward tools-only MCP tier stays shelved"; "defaults live in an editable file" | 02, 05, 07 |
| §9 (:1621, :1699-1706) | "static binaries bundled so no apt install is asked of the user"; "unless the skip is set, which the settings page says beside the switch"; `sandbox: 'own'` stated without a level | 05, 06 |
| §10 (:1717, :1721, :1742, :1756, :1765, :1767, :1775) | "Apps reach models through `ctx.models` and nothing else"; one `InferenceProvider` per client; the effective context value as one number; app-declared cloud providers and their keys; the stable session key; "The core names a role and never an engine"; "Voice is a v0.5 capability" | 01, 02 |
| §10 | It says nothing about where the residency plan's memory arithmetic comes from, and it does not split `hearthd`'s HTTP surface into a contract plane and a local plane | 01 |
| §11 (:1785, :1790-1792, :1812-1814, :1819-1822) | "the download endpoints"; the Account card's two states; "The linking client moves from `hearthd/link.rs` into `hearthp`"; "It has never run against the deployed api" | 03, 10 |
| §12 (:1848, :1849, :1857, :1890, :1909, :2069) | The `api/` tree line; `landing/` as the marketing site alone; `docs/` as two files; `bundled/chat`; "The trademark check … is due before `@hearthscale/app` is published" | 04, 07, 10, 11 |
| §13 (:1953-1955, :1973-1993, :2029) | "the sandbox, Windows only"; the account routes as not built; the iroh surfaces as turned off; `<data>/inference.json`; `sessions.spawn` and `find` as unimplemented; "the skip in `trust.json`"; the inference plane's build record | 01, 03, 04, 05, 06, 07, 10 |
| §14 (:2171, :2174, :2183, :2191, :2198, :2201) | The trademark check as open; "Reference machines and tier-bundle contents; the router taxonomy"; "The server app's UI stack (Tauri today)"; "The Windows code-signing certificate"; "The domain: registry lock and CAA"; "The design pass for the installer and the onboarding flow" | 01, 02, 03, 07, 10, 12 |
| §15 | Not amended, and stated because of it: §15 records nothing about the SPA fallback, `express.static` or the landing's serving path, so the 404 rule and the one-client-side-route rule are stated in plan 11 instead | 11 |
| §16 (:2151) | "send mail → a card, unless the skip is set" | 05 |
| §17 (:2323-2326) | "Not adopted: approvals are two-state with one skip"; the scheduler as core-only; the per-file `sha256.json` | 05, 07 |

### `docs/DESKTOP.md`

| Where | The statement that becomes false | Plan |
| --- | --- | --- |
| :24-28, :325 | "the sections **Settings**, **Apps** and **Plugins**"; the Settings run ending at Schedules | 08 |
| :31-33 | "a connector's own page is `Settings / Connectors / <id>`" as the one two-level trail | 08 |
| :114-124 (D11) | "A manifest may name `recommends` — a hint the page offers, carrying no behaviour"; "that click is the consent, so there is no bind card"; "revoking its permissions leaves its attachments alone" | 05, 07 |
| :131 (D12) | "The global skip toggle stays above the groups; each app's skip is in its group" | 05 |
| :139-146 (D14) | The colourway folder's three required files; "Full themes … are undecided and stay in SOMEDAY.md" | 09 |
| :152 | "`localStorage` holds only one window's view state" — the right panel's tabs per session join it | 06 |
| :163-167 (D17) | The composer `+` menu's two paths to a file; the microphone button | 01, 04 |
| :169-171 (D18) | Revoke "drops connector bindings as well as grants and roots" | 07 |
| :245 | "The `Providers` page stays read-only" | 02, 03, 08 |
| :270, :287-295 | The drop-in icon role list of 60 names, ending at "globe" | 06, 08, 09, 10 |
| :306 (Slice 6) | "A theme brings its icons and fonts by dropping such folders in on install" | 09 |
| :312-313 (Slice 2) | "The three General rows … stay as `comingSoon` rows with no state and no write" | 10 |
| :374-390, :451 | The Permissions page's "three without a minting path"; the global skip toggle; the per-app skip toggle and the folding sub-lists | 04, 05, 06 |
| :571-572 | "A full theme editor over the whole palette is part of the undecided theme system" | 09 |
| :614-616 | "The transcript's marks come from Lucide (ISC) through `ChatIcon` … 16 px at a 1.8 stroke" | 04, 09 |
| :970, :972-973, :976 | The not-built rows for `contributes.settings`, full themes and a theme editor, and project memory | 03, 06, 09 |

### `docs/SOMEDAY.md`

| Entry | What changes | Plan |
| --- | --- | --- |
| An automatic approval classifier (:25-30) | Both halves are false: approvals are not two-state with one skip, and the classifier ships as the Auto level | 05 |
| Apps callable over MCP — the inbound server (:85-93) | Its trigger's store half has fired; it stays deferred on the stability decision alone | 07 |
| Themes (:112-125) | Its trigger has fired, and five statements inside it are false | 09 |
| The store (:157-163) | Submission by pull request, automated checks and human review — none of the four survives | 07 |
| The landing site's outstanding work (:165-167) | The dead link goes in 11-1 and the real copy is written in 11-13; self-hosted fonts and the `www` redirect stand | 11 |
| Detecting and tunnelling existing runtimes (:183) | Detection ships in 02-4; tunnelling was never the design | 02 |
| Release engineering (:188-190) | CI is built as two workflows, the family installer is deleted, and payload hosting is the public releases repository | 10 |
| Inference | "Owned by the inference project when it resumes" is false, and MLX's trigger gains a sharper test with a named reference set | 01 |

### `AGENTS.md`

- Line 112: "`landing/`     hearthscale.com — the marketing site." The landing
  also carries the user documentation, its markdown sources and twins,
  `llms.txt`, `llms-full.txt` and `app.schema.json` — **11**
- "There are **no CI workflows**." Two exist after plan 10: `release.yml` builds,
  signs and publishes releases, and `deploy.yml` deploys the api and the site.
  Neither runs tests — **10**
- The icon rule names one table and says a mark is "never drawn by hand". There
  are **two** tables, both Remix-backed and separately authorable, and the rule
  gains **two named exceptions**: the four caption and window rectangles in
  `shell-icons.tsx`, which must stroke a whole device pixel, and the landing's
  own 20×20 stroked `icons.tsx` — **09**
- Line 22 ("proposals, decided only when a slice lands its canon changes") and
  the Conventions bullet at `:215-217` ("the pre-launch plan in `docs/launch/`
  proposes; a proposal becomes a decision only when the slice that builds it
  writes the change into one of those three files, dated"), and the same
  sentence at `CLAUDE.md:62-63` ("It proposes; nothing in it is decided until a
  slice lands and writes its canon changes into the three documents"). Under Q98 the plans stand on their own, allocate no
  decision number, and each ends in a list of what it supersedes — no amendment
  is written back into any of the three documents. Under the live convention
  nothing in `docs/launch/` would ever be decided, because no slice writes canon
  changes any more — **Q98, and Q121 decides where the rule lands**

## Deferred

The union of the plans' deferred items, with the trigger that brings each back.
Nothing here is scheduled; an item cannot be both in a build order and deferred.

### 01 — inference

| Item | Trigger |
| --- | --- |
| Voice dictation, and the transcription engine it needs | Simon asking for voice. The design is written; the engine choice is a listening test on twenty of his own recordings, and the winner is one row in `engines.json`, one line in the extension rule and one role |
| Speech output and hands-free conversation | Dictation shipped, and a hardware tier that answers inside the conversational budget. Kokoro-82M on sherpa-onnx is the pair, and a semantic turn detector a third resident model |
| MLX on Apple silicon | A measured win over llama.cpp's Metal backend on a Mac in the reference set, prefill included; a Rust binding over `mlx-c` is the only acceptable route |
| macOS x64 and Linux arm64 | A user who asks on hardware we can verify on |
| Speculative decoding and RoPE overrides | A bundle model with MTP heads, or a measured 1.5× on the reference machine |
| Video generation | A reference machine that renders five seconds in under two minutes, plus a queued job surface |
| Multiple loaded instances of one model | Two consumers needing different load configs for the same weights |
| Embeddings as a capability, and `POST /v1/embeddings` | The first memory work |
| A datacenter engine (vLLM, SGLang) | The enterprise GPU-server shape, a different product |
| `model.yaml` adoption | The LM Studio catalogue becoming worth consuming, and the spec leaving Draft |
| Per-app model configuration | Two apps that disagree about a model's settings |
| Parakeet for transcription | A decision that CC-BY-4.0 attribution in an about screen is acceptable |
| A global voice keyboard | A decision that Hearthscale wants a surface outside its own window |
| Serving the engine on the local network | **Never**, as an open bind; the remote path is iroh with pairing |

### 02 — cloud and the picker

| Item | Trigger |
| --- | --- |
| The Claude subscription as a provider | Simon accepts Anthropic's Commercial Terms of Service — a signature, not an engineering step |
| A first-party Hearthscale cloud endpoint | Pricing decided, and plan 03's account able to mint a key |
| Per-model options (reasoning effort, service tier, thinking budget) | A user asks for a reasoning level, or a shipped default is visibly wrong |
| A remote model manifest | A shipped model list going stale between releases — and it means phoning home |
| Multiple accounts per subscription provider | A user with two accounts asks, accepting that we then own a credential directory |
| Non-chat model kinds beyond image | The first app that declares the kind |
| Anthropic as a plain API key | A user with an Anthropic key and no subscription asks; OpenAI's own API is already an `openai-compatible` record |
| Load settings for local runtimes | Plan 01 decides them; they belong to the engine |
| The router as an app | An author who wants to classify turns differently than the core's role defaults do. `sessions.spawn` is not the trigger — 04-8 ships it |

### 03 — account and pairing

| Item | Trigger |
| --- | --- |
| Apple and email sign-in | Post-launch, when Simon wants them |
| Paid plans, entitlements, seats and billing | Pricing and the legal terms being decided |
| Signed directory reads | A leaked device token, or the first hardening pass on the api |
| Linked-device expiry, and pruning a row from another computer | A user reporting a device list they cannot explain |
| `hearthd`'s secrets in the OS keychain | A hardening pass that also answers what a `hearthd` with no Secret Service does |
| Our own iroh relays and DNS origin | The privacy statement being written, or a relay rate limit reached |
| Pairing a second desktop as a remote surface | A second machine that must drive this platform |
| The directory offering a pairing ticket | Remote surfaces shipping |
| `GET /surface/pair` and the surface list | The remote-surface plan |
| An operator console over other people's accounts | A support case that cannot be answered without it |
| Cross-machine verification of the remote engine | A second machine or a GPU box |
| Persisting a link in flight across a restart | A second api replica, or a deploy that interrupts real users |
| An account avatar or an account page | A decision that the product needs more than a name |

### 04 — Ash and the harness

| Item | Trigger |
| --- | --- |
| An artifact calling the model | A log record shaped like a turn to put the call in, and an artifact that cannot work without asking |
| `render_chart` as a validated tool | Fenced specs failing often enough to annoy |
| A named harness-level enum | The measured numbers stop explaining a dropped connector to the person reading them |
| A smaller tool set for a cloud model | The first report that a cloud turn read a file the person did not expect |
| `@` outside the workspace, and `@` on folders | The same file asked for from outside three times in a week |
| Built-in slash commands (`/model`, `/plan`) | A second thing worth a command |
| Permanent nesting of child sessions | A person loses a live child when its parent is not the selected row |
| A settings control over the artifact budget | A person who needs a ceiling other than the shipped one. 04-7 enforces both ceilings |
| `ctx.models` and `ctx.files.read` | Plan 01 owns `ctx.models`; neither is needed here |
| Removing `packages/harness` and `packages/protocol` | Housekeeping in whichever slice next touches `packages/` |

### 05 — permissions

| Item | Trigger |
| --- | --- |
| A per-session permission level | A task that needs a different level for one conversation, often enough to be named |
| Durable grants for sandbox path approvals | A user at Manual approving the same path on more than a few days |
| A judge rule table as wide as Bionic's | A measured share of commands reaching the reviewer large enough to make a turn feel slow |
| A per-tool "always allow" | A shipped app tool declared `outbound` that asks on every call |
| Deleting `panel.place` from `GrantCapability` | An app placing a panel in another app's window, or a decision that none ever will |
| A better browser-profile measurement than `httpOnly` | A site Simon is signed into that the agent reads without ever having asked |
| Whether a listing may draw thumbnails | A user who asks to see pictures in a file listing, at which point the listing needs a read decision of its own |
| A level shown per turn in the transcript | A user asking "why did that run without asking?" |

### 06 — workspace surfaces

| Item | Trigger |
| --- | --- |
| Syntax highlighting in the diff | The transcript's fences get an engine; both land together |
| Split view, word wrap, ignore-whitespace, word-level highlighting | A review too long to read unified |
| A code editor in the panel | **Never** by this plan; revisit only if a user must fix a line by hand mid-review |
| Diffing a session workspace that is not a repository, and inline per-call diffs | The core recording before-and-after for `edit` and `write` |
| PR writes: approve, comment, create, request changes | A user asks to answer a review inside the product |
| GitLab, Azure DevOps, Bitbucket | A user whose work is not on GitHub |
| Avatars and remote images in the PR panel | The realm CSP gaining an image disclosure |
| Terminal splits, several terminals per tab, labels from the subprocess | Two or more terminals open at once as normal use |
| A terminal that survives a platform restart | The platform running as its own program |
| A workspace file index for `@file` candidates | A directory walk making the completion menu lag a keystroke |
| Cross-app diff sources beyond `open({ patch })` | A second app that needs it |
| Sandboxing the terminal | A fence that can start the machine's own shell on **all three** platforms; Windows cannot today |
| Two surfaces on one terminal | A second paired surface, and a user who asks |
| A surface listing running terminals | A surface that draws the list; the route arrives with it |

### 07 — marketplace and connectors

| Item | Trigger |
| --- | --- |
| Slack as a shipped default | A Slack Marketplace listing, a confidential client, a hosted token exchange and a fixed scope subset |
| The hosted Client ID Metadata Document | The first connector whose server advertises `client_id_metadata_document_supported` |
| A bundled stdio MCP server, and Node on the connector PATH | A connector worth having that has no remote endpoint |
| Extra registry URLs | Someone outside Hearthscale wanting a catalogue of their own |
| Signing the registry file or any artifact | The catalogue moving off an origin we control |
| Download counts, "popular", "trending" | **Never**, while "No telemetry, ever" stands |
| Ratings and reviews | **Never** at this scale — they need identity, moderation and abuse handling |
| Paid apps, a `price` field, an install-time licence gate | Pricing decided |
| A remote kill switch for a de-listed app | A policy incident a warning line cannot answer |
| `hearthscale publish` | The first author who reports that attaching the zip by hand was the step they got wrong |
| `find_tools` deferred loading | A curated local model that searches tools well |
| A connector directory from `registry.modelcontextprotocol.io` | More entries than one person can curate |
| Non-time triggers (file watchers, webhooks) | An app that needs one |
| Authoring a schedule in settings | **Never** — the user lists and revokes, never authors |
| A per-entry version history in the registry | A supported major older than the current one |
| A progress bar in `packages/ui` | A second surface that needs one |
| Dynamic client registration verified against a real server | A public MCP server that advertises `registration_endpoint` |
| A code scan and an OSV check on submissions | A bundle rule that allows an import beyond `@hearthscale/app` and Node core |
| A review queue, a reviewed badge, any turnaround promise | A person to staff it |
| Namespacing an app id by its publisher | A squatted id that matters |
| A crawler over a GitHub topic, or any GitHub API call from a user's machine | **Never**; Search caps at 1,000 results and sees no private repository |

### 08 — settings and polish

| Item | Trigger |
| --- | --- |
| Chip metrics in `em` | The shell's type scale becomes tokens |
| `@file` tagging inside the prompt text | Plan 04 decides a composer trigger menu |
| Drag a file onto the composer | Simon asks, or the files panel gains a drag source |
| Pasting a picture into the composer | The first time an image lands in the clipboard and the composer ignores it |
| A draft and its attachment list surviving a restart | The first time a lost draft costs real work |
| A picture for an attachment on Linux | A Linux user asks, and the freedesktop thumbnail cache proves worth reading |
| Removing the duplicated `236`/`60` widths | The sidebar width changes |
| Lifting the 2 s connector poll out of the per-app page | Whichever plan owns the client's idle budget |
| Making the General page's remaining two rows do something | A plan claims Launch at startup and Start minimized |
| Group labels in the collapsed rail | **Nothing** — a 60 px rail cannot carry a word |
| Splitting `plugin`/`connectors` off `PlugGlyph`, and `app` off `PackageGlyph` | An app that draws its own icon (Q111) leaving the role marks free |
| An account surface in the client | Plan 12 designs the account step; if a page follows it joins General |

### 09 — design system and themes

| Item | Trigger |
| --- | --- |
| Theme-declared settings | A theme wants two variants and would otherwise ship twice |
| A snippets folder and a fourth cascade layer | A user asks to change one thing and a whole theme is the wrong unit |
| A theme gallery, submission and in-app install | A theme written outside the project exists |
| A theme's CSS reaching an app realm | The first app with its own main view ships |
| `preview.png` gallery images | The gallery |
| Merging the `.hs-app` and `.hs-shell` vocabularies | A landing design pass, which no plan in this set owns |
| Icon size and stroke tokens | An icon set whose marks read wrong at 16 px |
| Contrast and density controls | The accessibility pass |
| Interface size as a token scale instead of page zoom | A realm that must not scale with the shell |
| An in-app theme editor | **Never** — a theme is a folder a person writes |
| Restyling the landing through a theme | A landing design pass |

Density is decided against as a token group rather than deferred: the resting
padding, gap, height and min-height of a themed `hs-*` class move out of the
style prop in 09-4, and a theme reaches them through the class.

### 10 — distribution and performance

| Item | Trigger |
| --- | --- |
| A second release channel (Nightly) | Someone other than Simon running pre-release builds |
| macOS x64 and Linux arm64 | A user on either, and an engine table row for it |
| `deb`, `rpm`, `flatpak` and `snap` Linux targets | A distribution relationship worth the packaging it costs |
| The headless install and `hearthscale update` | A machine with no screen that must serve |
| Splitting `hearthp` into its own process | The headless install, or a platform crash that takes the window with it |
| The iroh accept listener, §6.5 pairing and paired remote surfaces | Plan 03's successor and a second machine. The dial half ships: `@number0/iroh`, its N-API binary and `iroh-endpoint.cjs` are in the payload |
| Evicting an idle app-host fork | Scenario 6 pricing a host high enough that three idle apps matter |
| Release notes rendered in the app | A release whose changes someone other than Simon must read |
| Staged rollouts | More installs than can be watched by hand |
| A resource panel; a Rust `sysinfo` sampler | A support question `hearthscale doctor` cannot answer |
| React Compiler; transcript virtualisation; `content-visibility` | Slice 1 and 3 numbers naming renderer CPU or Blink memory as the limit |
| Realms at `sandbox: true` | A per-realm floor high enough to pay for losing ESM preloads |
| The browser panel on `WebContentsView` | Electron announcing a removal date for `<webview>` |
| Discarding idle browser tabs | Scenario 3 showing tab count as the dominant term |
| A crash reporter | **Never** — no telemetry and no crash reporter |

### 11 — documentation

| Item | Trigger |
| --- | --- |
| Search across the documentation, and a Pagefind index | About thirty pages |
| A help popover and a `help.open` keybinding | The same thirty pages |
| A "Copy Markdown" button | The deferred search lands, which is the page's first script anyway |
| An offline copy of the documentation | The installer exists and a support answer needs a page the reader could not reach |
| An in-app markdown viewer | The offline copy lands |
| A markdown twin for anything outside `/docs/` | **Never** for `/legal/` — legal copy publishes in one representation only |
| A `?` on `connectors`/`install` | **Never** in its present shape — the row has no label |
| A `?` on a section heading | **Never**, while section headings carry no marks |
| Documentation versioning | Two supported client majors at once |
| A second language | A market decision; the URL shape is reserved now |
| Developer documentation and `docs.hearthscale.com` | The SDK is published on purpose |
| A public documentation repository and community contributions | The repository becomes public |
| Screenshots and recordings | The UI stops moving |
| A "Report a problem" route inside the client | The feedback entry gets its server, its public list and its moderation answer |
| Legal copy under `/legal/` | Simon writes it; the namespace is reserved now |
| A roadmap page | The copy slice has a roadmap worth reading |
| Analytics of any kind | **Never**, unless a decision reverses "no telemetry, ever" |

### 12 — onboarding

| Item | Trigger |
| --- | --- |
| A product tour — coach marks, tooltips over a live UI, a video | A first-run drop-off Simon can see: a user who finishes the flow and sends no message |
| Importing non-credential data from another AI app | A documented, supported export from a product a real user is leaving. Credentials are never imported |
| Restoring a profile from another machine | The export and import of a data root existing |
| Any measurement of the flow | **None.** A funnel would be the first telemetry in the product |
| A per-app first-run flow | A shipped app whose enable card cannot state what it needs — at which point the card is what is wrong |
| The installer as a `packages/ui` surface | Q117 answered the other way, and then it is plan 10's work |
