# Hearthscale — launch plan (2026-09-06)

## How to read this

This folder holds thirteen category plans, numbered `01` to `13`, plus this
master plan and [`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md). Plan 13, the
marketplace, was written on 2026-09-19 and replaces plan 07's registry,
hosting and publishing design; it is the one plan written after the build of
the other twelve.
[`NOT-BUILT.md`](NOT-BUILT.md) is the register of what the build did not build,
did not build as its plan wrote it, or did not verify. Each category plan states
where the code stands today, what it copies and from whom, the design decisions
it makes, a build order of slices, a section for open questions that now reads
None, the statements in the archived documents that it supersedes, and what it
defers. The
research the plans are built on lives beside them in `_research/`.

Simon answered Q01 to Q102 on 2026-09-05 and Q103 to Q131 on 2026-09-06, and the
plans are written against all five rounds: what was a proposal is now a decision,
stated by title inside the plan that owns it. **Nothing is open.** Every question
across the set is answered, every plan's list of open questions reads None, and
Simon approved the plan on 2026-09-06 with coding held until he has read it
whole. A gap found in a plan from here on is closed by that plan's own best
recommendation and recorded as a dated decision, in the plan and in
[`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md); it is not put to him. A slice tagged
`[needs Simon]`
or `[blocked]` does not start at all; an agent that starts one builds the wrong
scope rather than a smaller one. Every slice carries exactly one of three tags:
`[agent]` means it is decided end to end and an agent can build and verify it
alone; `[needs Simon]` means a product or design judgement inside the slice is
open; `[blocked]` means something outside this repository is missing — a machine,
an account, a certificate or a live origin. No slice carries two.

There are **120 slices**: 102 `[agent]`, 1 `[needs Simon]`, 17 `[blocked]`, and
**168 questions**, none of them open. The sixth round of 2026-09-06 put one
Server program in every install — the Tauri Server app, its window, its tray, its
knock popup and `hearthd` under it — which the desktop client starts hidden and
shows from a new CPU mark in its title bar. That removed 05-10, the client's
approval card, and added 08-9, the title bar's Server button, so the total is
unchanged. 07-13 became `[blocked]` in the same pass, because every artefact it
writes lives in the registry repository 07-8 creates. The one `[needs Simon]`
slice is 12-1, and what it waits on is his own design pass rather than an
answer.

**macOS and Linux are built now, from this Windows machine, and Simon verifies
them on his own machines afterwards** (Q103). Every slice for those two platforms
is `[agent]`, and each names in its Verified paragraph what is checked here —
under WSL2, in the Hyper-V Ubuntu 24.04 guest Windows 11 Pro provides, or on a
GitHub Actions runner — and what Simon checks on the real machine later. The one
half that still waits on the outside world is macOS code signing and
notarisation, which needs the Apple Developer ID.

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
  (2026-09-18: the site states the Supporter plan and the organisation licence,
  `OPEN-QUESTIONS.md` **Pricing, as the site states it**; cloud models and every
  other paid service stay open.)
  Legal is not a gate anywhere: nothing waits on a trademark check, a licence
  allow-list, a weight-licence review or a licence review of copied work. A
  licence notice travels beside the artefact it covers, and that is the whole
  obligation.
- **The branch merges to `main` once the launch plan is built.** The merge is a
  fast-forward, and `apps/api` and the site reach the internet through main's
  existing pipeline — `deploy.yml` to a Lightsail container service in
  eu-west-2, behind Caddy and a Cloudflare Tunnel, over PlanetScale. There is no
  CI on this branch until plan 10 slice 8 adds the release workflow and slice 9
  restores the deploy workflow; neither runs tests.
- **`docs/launch/` is the plan of record, and the older documents are
  archived.** On 2026-09-06 `PLATFORM.md` and `DESKTOP.md` moved under
  `docs/archive/`, the canon rule in `AGENTS.md` and `CLAUDE.md` was rewritten to
  name `docs/launch/`, and every path to either document outside the archive was
  rewritten to `docs/archive/…`. `docs/archive/PLATFORM.md` and
  `docs/archive/DESKTOP.md` bind nothing and are cited at those paths alone; where
  a launch plan contradicts one, the launch plan is what is built, and the plan
  lists the statement it supersedes rather than proposing an amendment. No
  decision number is allocated in either document. `SOMEDAY.md` stays live,
  because the plans still fire and amend its entries.

## Build order across categories

Thirteen phases. The order is set by dependency first: nothing sits before the
thing it reads. Inside that constraint, work an agent can finish alone comes
early, and work that needs Simon's judgement or an outside prerequisite sits as
late as its dependents allow. Every phase names the slices it holds, why it sits
there, what it unblocks, and that nothing in it waits on an answer.

### The dependency graph

Read `A → B` as "A needs something from B".

| Plan                          | Needs, and for what                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01 inference engine           | 02 (the provider registry the cloud upstreams re-home into; the Providers page; the requirement block an app's model is matched against) · 03 (the account the dashboard's Account card links) · 09 (the vocabulary the dashboard's new mark is reviewed against) · 10 (the installer that carries the engines and the signed set; the two packaging legs both dashboard hosts sit in — `electron-builder` for the client, `cargo tauri build` for Hearthscale Server) · 12 (the step that offers the surveyed tier) |
| 02 cloud and the picker       | **01** (the catalogue with `capabilities.tools`, `capabilities.vision`, `params` and a real window per row; the rewritten TypeScript client) · 04 (Ash's manifest declaring `agent.model`; the composer's chip) · 08 (the Model row its resolver feeds) · 09 (the two picker marks 02-3 adds through 09-2's role table and its `remix-icons.mjs` generator — `server-line` for an engine or runtime on the network and `account-circle-line` for a subscription)                                                     |
| 03 account and pairing        | **01** (`hearthd`'s bearer token and origin allowlist) · **02** (the provider registry, and the Providers page this plan adds one row to) · 10 (a packaged install carrying `@number0/iroh`; the cutover that drops and recreates the `hearthscale` schema, and the deploy after the merge)                                                                                                                                                                                                                          |
| 04 Ash and the harness        | **01** (a resolved model per turn with a real window, and `params` on the row) · **02** (the merged catalogue, the requirement matching and the validated `body.model`) · 05 (the `sessions.spawn` grant row) · 07 (the registry seed that carries Ash and Ash's own plugins, and the install path that puts them on a machine) · 08 (the Skills page over the session-less `/skill`; the app page's Model row) · 09 (two icon vocabularies, the tokens) · 12 (the step that installs Ash)                           |
| 05 permissions                | 02 (the utility role the Auto reviewer resolves through) · 04 (the cross-app `delegate` that mints `sessions.spawn`) · 08 (the Permissions page's grouping) · 09 (three new level marks, `CLASSES.md`, the `dist` rebuild) · **10** (the elevated Windows sandbox step)                                                                                                                                                                                                                                              |
| 06 workspace surfaces         | **05** (the level; the rule that a user-click card is never auto-answered, and `terminal` on 05's list of session-less asks no level answers) · 04 (Ash's manifest declaring the panels; the composer's chip row; the artifacts plugin, which is the app that places a panel this plan mints the grant for) · 09 (one icon role, one component pair, the diff tokens) · **10** (`node-pty` packaged and signed; the notices file)                                                                                    |
| 07 marketplace and connectors | **10** (a packaged install where `bundledAppsDir` is not a source path; the signing identity that also registers both GitHub Apps) · 05 (the connector card and its grant) · 04 (Ash as the first app entry, and its artifacts plugin as the one plugin row beside it) · 01 and 02 (the matcher's answer when an app's requirement meets no row: the missing capability, and the rows that would meet it) · 11 (the publishing page and the policies)                                                                |
| 08 settings and polish        | **04** (the session-less `/skill` listing 04-5 builds; Ash's departure from the tree) · **02** (the requirement matching, the resolved model and the per-app choice the Model row draws) · 05 (the Permissions page's cards and the level) · 06 (a durable `PanelState`) · 07 (the Marketplace row) · 10 (the Updates section) · 12 (the row that re-opens onboarding)                                                                                                                                               |
| 09 design and themes          | **10** (`resources/themes` and `dist/fonts` in the artifact; the two other platforms' packaging) · 11 (`.hs-doc` ordering against the deleted `.chat-markdown`) · 08 (the Appearance page keeps its nav slot) · 04 (`AppToolDecl.icon`, the role name an app declares against this plan's closed list)                                                                                                                                                                                                               |
| 10 distribution               | **01** (`hearthd`, the Tauri Server app that supervises it in every install, the survey, the three engine sets) · **05** (the macOS and Linux fences the two new platforms depend on) · 03 (the live origin; the drop list its cutover runs; the api's `@hearthscale/ui` dependency) · 08 (the General page's other two rows) · **12** (the steps the installer's own window draws)                                                                                                                                  |
| 11 documentation              | 02, 03, 04, 05, 06, 07, 08, 09, 10, 12 — every page waits on the plan that freezes the surface it describes, and the publish slice waits on the merge and plan 10's deploy slice                                                                                                                                                                                                                                                                                                                                     |
| 12 onboarding                 | 01 (the survey and the tier bundle) · 03 (the account step's routes and pages) · 04 (Ash outside the tree, and its enable card) · 05 (the level on a fresh install; the sandbox control) · 07 (the seed, the install path, the Marketplace surface and the recommended rows) · 08 (a General row that re-opens the flow; pages that read with zero apps) · **10** (the signed installer program whose window draws the first steps)                                                                                  |

The graph has cycles at plan level; every one is broken at slice level by the
phase order below, and these are the breaks that carry the order:

- **01↔02** — 01-3 serves the catalogue before 02-1 re-homes the registry on it.
- **01↔10** — 01-1 to 01-3 land before 10-4 packages `hearthd` and its engines.
- **02↔08** — 02-3 lands the requirement matching, the resolved model and the
  per-app choice before 08-8 draws the one Model row over them.
- **01↔08** — 01-5 builds `POST /inference/models/pull` before 08-8 draws the
  **Download** that presses it. That is why 08-8 sits in phase 11 beside 01-5
  rather than in phase 10 with the rest of the settings shape.
- **04↔07** — 07-3 seeds Ash's row from its released artefact, which 04-1 cut
  from this tree in phase 1.
- **04↔08** — 04-5 builds the session-less `/skill` listing before 08-7 draws it.
- **05↔08** — 05-1 to 05-8 settle the cards and the level before 08-1 and 08-6
  reshape the page that holds them; 05-9 lands after, on the settled nav.
- **05↔10** — 05-4 and 05-5 build the two fences before 10-10 and 10-12 package
  the platforms that need them; the elevated Windows step waits on 10-4.
- **10↔12** — 10-6 builds the installer as a program that draws its payload's
  progress; 12-2 fills its window with the steps, in phase 13.
- **07↔11**, **09↔11** — documentation is phase 13, after every surface it
  describes.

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
vocabularies land before the seven plans that each add a mark to one of them, and
09-2 now carries fifteen new interface roles rather than fourteen, because the
permission level takes three marks and not two. 04-1 sits here because the shell
selects `chat` by id today: until the six hard-coded literals are gone, every
later slice would be written into a folder that then moves. 04-1 **keeps**
`AppManifest.icon` and deletes `contributes.toolViews`, `contributes.commands`
and `contributes.main.icon`, because an app brings its own mark as a file it
ships and names no role for it. The metrics sampler lands before any slice that
could make memory worse.

**What it unblocks.** Every later UI slice adds to one of two icon tables and
one class list. Every later app slice reads an app id as data. 11-2 must land
after 09-1, or `.hs-doc` is authored against tokens 09-1 deletes.

**Questions first.** None.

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

**What it unblocks.** 02-1, 02-2, 03-4, 03-6, 04-6, 10-4. The catalogue row 01-3
serves is also where `capabilities.vision` and `params` live, which is what plan
02's requirement matching and plan 04's `delegate` gate read. It closes eight of
the fifteen defects plan 01 lists, including the open management plane
(`CorsLayer::permissive()` with no token) and the invented `16_384` context
default in two places.

**Questions first.** None.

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

**Questions first.** None.

### Phase 4 — The permission level, the review, and two new fences

**Slices.** 05-1 The level replaces the skip, end to end `[agent]` · 05-2 The
level reaches the sandbox and the origin gate `[agent]` · 05-3 Auto reviews
every command `[agent]` · 05-6 Connector tools come under the gate `[agent]` ·
05-7 The browser profile becomes one card per app `[agent]` · 05-8 The ask
surface tells the truth when nobody is there `[agent]` · 05-4 The fence on Linux
`[agent]` · 05-5 The same fence on macOS `[agent]`.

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

**Questions first.** None.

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

**Questions first.** None.

### Phase 6 — Ash: the harness, the tools and what it draws

**Slices.** 04-2 Fenced diagrams and charts `[agent]` · 04-3 The workspace
walker: `GET /fs/find` and the `find` core tool `[agent]` · 04-4 `@` mentions
`[agent]` · 04-5 Slash commands for skills `[agent]` · 02-3 The app's
requirement gates the picker and drives the pick `[agent]` · 04-6 The harness
`[agent]` · 04-7 Artifact cards and the `preview` panel `[agent]` · 04-8
Subagents, and `delegate` into any app `[agent]` · 01-9 Vision for a text-only
primary `[agent]`.

**Why here.** 04-6 measures the session's own model, so it needs the resolved
per-turn model of phases 2 and 3. 02-3 lands beside it because both read the
catalogue's capability flags, and 02-3 makes `agent.model` a required manifest
block — a consented fact, so every enabled app goes `needs-review` once. It is
also where an app stops naming a model and starts stating a requirement: the
predicate, the automatic pick and the per-app override all land here, and 08-8
draws them in phase 11. 04-4 repairs a live confinement hole: `appendUserEntry`
resolves an attach path against the daemon's cwd today. 04-8 needs the
`sessions.spawn` grant path phase 4 built, and it is where `minParams` and the
hundred-billion bar arrive with their only declarer.

**What it unblocks.** 06's composer chip row and clickable turn summary, 07's
connector sizing against one measurement, 08-7's Skills page, 08-8's Model row,
and the artifacts plugin's own registry entry.

**Questions first.** None.

### Phase 7 — One installed tree: packaging, the tray and the drain

**Slices.** 10-4 Windows packaging, the tray, and the one shutdown path
`[agent]` · 10-5 The updater, against the mock feed `[agent]`.

**Why here.** Four later phases cannot be verified from a source checkout. The
marketplace writes into a data root and needs a `bundledAppsDir` that is not a
source path. The terminal needs `node-pty` unpacked from the asar with its
per-platform prebuild. The theme loader resolves `resources/themes`, which
`main/index.ts` reaches today with `../../resources`. It sits after phase 2
because the installed tree carries `hearthd`, the dashboard renderer and the
Windows engine set, and after phase 4 because the elevated Windows sandbox step
is what makes the quiet tier real.

**What it unblocks.** All of phase 8, 06-6, 09-8 to 09-13, 10-6, and the
installer's own window in phase 13.

**Questions first.** None.

### Phase 8 — The marketplace, its connectors and the scheduler

**Slices.** 07-1 Per-tool narrowing on the connector page `[agent]` · 07-2 The
OAuth relay to spec `[agent]` · 07-3 The registry client and the seed catalogue
`[agent]` · 07-4 `headers` and `scope`, and connector install `[agent]` · 07-6
`pack`, install, update and uninstall `[agent]` · 07-7 The Marketplace surface
`[agent]` · 07-9 Caller-scoped published calls `[agent]` · 07-10 The scheduler
finished `[agent]` · 07-11 The `schedules` plugin and `recommends` as the
attachment `[agent]`.

**Why here.** It needs the gate of phase 4 and the installed tree of phase 7. It
is nine consecutive `[agent]` slices, and it is what puts Ash on a machine at all
now that Ash is not bundled. The seed it writes carries **three** rows by hand —
the GitHub connector, Ash, and Ash's artifacts plugin — each with a `data:` icon
so an offline first run still draws them. It is also where a browse card learns
to draw an entry's icon and to offer what an entry recommends in the same
install, which is how Ash's plugin arrives with Ash. The GitHub entry asks the
server for **everything it serves** (Q126): the transport URL is the all-toolsets
endpoint, `X-MCP-Toolsets` and `X-MCP-Readonly` are off the entry, and
`X-MCP-Lockdown: true` is the one header left, because it removes no tool — it
hides text written by accounts without push access, which a small model reads as
instructions. Narrowing happens per tool, on the connector page, where each
tool's cost is printed beside it.

**What it unblocks.** 11-9's marketplace and connectors pages; plan 12's
install-Ash step; the `api.mismatch` producer §7.7 has never had.

**Held back inside this phase.** 07-5 The device authorization grant
`[blocked: the connector GitHub App, registered with the device flow enabled and
with the repository, issue and pull-request permissions the server's tools need]` ·
07-8 The registry repository, the crawler and the compiled catalogue
`[blocked: the `hearthscale/registry`repository, the registry GitHub App
with its private key in that repository's secrets, and the`apps.hearthscale.com`
DNS record pointing at that repository's Pages site]` · 07-12 GitHub as the first
registry connector `[blocked: the connector GitHub App of slice 5]`. These move
to phase 12.

**Questions first.** None.

### Phase 9 — The workspace surfaces: diff and terminal

**Slices.** 06-1 Notices, icon roles and panel marks `[agent]` · 06-2 The
launcher reads the manifest `[agent]` · 06-3 The patch parser and the diff view
`[agent]` · 06-4 `/vcs/*` and the real diff `[agent]` · 06-5 The turn link and
review comments `[agent]` · 06-6 The pty and the terminal routes `[agent]` ·
06-7 Terminal manners `[agent]` · 06-8 Panel tabs survive a restart `[agent]` ·
06-9 `panel.place` minting `[agent]` · 04-9 Interactive artifacts, as a plugin
of Ash's `[agent]` · 06-10 The reference app follows the product `[agent]`.

**Why here.** It needs three other plans at once: 05's ask kinds and its two new
fences, 09's tokens, and 10's native packaging — `node-pty` unpacked from the
asar with its per-platform prebuild, which a source checkout cannot prove. 06-2
must land before every later manifest edit means anything, because
`contributes.corePanels` is declared and read by nothing today. **No
pull-request surface is built here** (Q126, 2026-09-06): the plugin, its panel
and its agent tools left the plan, and GitHub reaches a user and an agent
through plan 07's one `github` connector, enabled with everything it offers.
`contributes.settings` and the app-secret route left with them, because the
plugin's token field was their only launch consumer and a field no app declares
is the stub principle 2 forbids.

04-9 sits here rather than with the other Ash slices, immediately after 06-9: a
plugin has no window of its own, so its contributed panel reaches Ash's window
only through the `panel.place` grant 06-9 mints.

**What it unblocks.** 11's `/docs/panels/` diff and terminal sections;
`panel.place` minted, which is the seam plan 04's artifacts plugin uses to put
its panel in Ash's window.

**Questions first.** None.

**Before it starts.** The `node-pty` ABI check against the shipped Electron: the
module loaded in both runtimes on Windows, the same under WSL2 where `hearthp`
runs as plain Node, and the published prebuild list read for macOS until Simon
runs it. It is an agent's task and it takes minutes.

### Phase 10 — The settings shape, the themes and the composer picker

**Slices.** 08-1 Anchor the app page header, and draw the app's own icon
`[agent]` · 08-4 The sent prompt shows chips `[agent]` · 08-6 Four groups in the
nav `[agent]` · 08-7 Skills joins Integrations `[agent]` · 05-9 The composer
picker, and the ask card comes
from `packages/ui` `[agent]` · 02-5 The Providers page becomes read-write `[agent]` ·
09-8 The theme format, its loader and its watchers `[agent]` · 09-9 The
Appearance page's Theme section `[agent]` · 09-10 Cupertino, the ported theme
`[agent]` · 09-11 Regenerate the bundled colourways `[agent]` · 09-12 The
default interface font `[agent]` · 09-13 The design-sync pass `[agent]`.

**Why here.** Every slice reshapes a page another plan also writes. Landing them
after phases 5 to 9 means the nav, the tokens and the pages have stopped moving,
so Simon judges one settled surface instead of four drafts. 02-5 must precede
03-6, which adds one row to the same page. 08-7 sits after 04-5, which built the
session-less listing it reads. **08-8 is the one settings slice that is not
here**: it needs 02-3's resolved model _and_ 01-5's download route, and the
second of those is phase 11, so the Model row is drawn there.

**What it unblocks.** 03-6 (the second computer's row), 11-9 (the settings and
skills pages), and 01-7 (the dashboard, which shares the Providers naming
decision).

**Questions first.** None.

### Phase 11 — The account, the providers and the model library

**Slices.** 03-1 Confirm the key math and the bare-id dial `[agent]` · 03-2a The
database column and the directory response `[agent]` · 03-2b The approval page
`[blocked: a Google OAuth client with the local redirect URI registered]` · 03-3
The platform's account routes and the CLI `[agent]` · 03-4 `hearthd` links as an
inference device `[agent]` · 03-5 The profile mark and the account menu
`[agent]` · 03-6 A second computer serves models `[agent]` · 01-5 Downloads,
disk and delete `[agent]` · 08-8 One Model row on an app's page `[agent]` · 01-6
Load settings and per-model defaults `[agent]` ·
01-7 The dashboard, in the Tauri shell `[agent]` · 08-9 The Server button in the
title bar `[agent]` · 01-12 Cloud upstreams
re-homed, and the app-facing model surface settled `[agent]` · 01-13 Tier bundles
`[agent]` · 02-4 Ollama and LM Studio `[blocked: Ollama and LM Studio installed
and running on the machine]` · 02-6 Cloud providers by API key `[blocked: a working API key for
one OpenAI-compatible endpoint]` · 02-7 Codex, text only `[blocked: the codex CLI
installed and signed in]` · 02-8 The subscription tool bridge `[blocked: the
codex CLI installed and signed in]`.

**One rule for third-party software.** A slice that cannot be verified until a
program somebody else ships is installed and signed in on the machine is
`[blocked]`, whichever program it is. That is why 02-4, 02-6, 02-7 and 02-8 all
carry the tag: the code is an agent's, and the verification is not.

**Why here.** Every slice sits on a page phase 10 just settled, or needs a
credential a person supplies. The dashboard (01-7) is the largest UI in the plan,
it shares its naming decision with 02-5 and 03-6, and it stays in the Tauri shell
`apps/inference/shell` already is, which gains the title bar, the caption buttons
and the glass that make its window the client's twin. 08-8 joins the phase for
one reason, and sits immediately after the slice it needs: its **Download**
presses `POST /inference/models/pull`, which 01-5 builds, so the row and the
route land together and the verification that compares a client pull with a
dashboard pull can actually run. 08-9 sits beside 01-7 for the same reason: the
title bar's Server mark shows the window 01-7 finishes, over the
launch-and-forward mechanism 10-4 built in phase 7.
The tier bundles (01-13) are what a first run downloads, and phase 13's
onboarding offers them.

**What it unblocks.** The launch bundle's actual contents; 10-13, which packages
the shell 01-7 finishes; the account-wide memory app §13 records as blocked on
accounts; plan 12's account step, its bundle step and the one client function
08-8 leaves behind for the route.

**Questions first.** None.

### Phase 12 — The other two platforms, and the signed release

**Slices.** 01-14 macOS and Linux `[agent]` · 09-14 The other two platforms
`[agent]` · 10-6 The Windows installer surface `[agent]` · 10-7
Windows signing `[blocked: an Azure Trusted Signing account]` · 10-8 The release
pipeline `[blocked: the releases repository and its PAT]` · 10-9 The web deploy
pipeline, restored for the merge `[agent]` · 10-10 macOS packaging `[agent]` ·
10-11 macOS signing and notarisation `[blocked: the Apple Developer ID]` · 10-12
Linux `[agent]`, which also runs plan 03 slice 3's `secret-store-unavailable`
check with the Secret Service daemon stopped · 10-13 The Hearthscale Server
download `[agent]` · 07-5 The device authorization grant
`[blocked: the connector GitHub App, registered with the device flow enabled and
with the repository, issue and pull-request permissions the server's tools need]` ·
07-8 The registry repository, the crawler and the compiled catalogue
`[blocked: the `hearthscale/registry`repository, the registry GitHub App
with its private key in that repository's secrets, and the`apps.hearthscale.com`
DNS record pointing at that repository's Pages site]` · 07-13 The publishing page
and the developer policies `[blocked: the `hearthscale/registry` repository of
slice 8]` · 07-12 GitHub as the first
registry connector `[blocked: the connector GitHub App of slice 5]` · 03-7 The live
origin `[blocked: a Google OAuth client whose external consent screen Google has
verified]`.

**Why here.** Every slice waits on an account, a certificate or the merge. The two non-Windows platforms are launch work and they are written
here, from Windows: 01-14, 09-14, 10-10 and 10-12 are all `[agent]`, each naming
the Hyper-V guest, WSL2 or the runner that checks it now and the by-hand pass
Simon runs on his own machines afterwards. **10-6 is a Tauri bootstrapper**
(Q122, 2026-09-06): it opens with the `+crt-static` single-file experiment, which
is the one thing that can send the build to the named second choice; it adds
`apps/installer` as a **third workspace root** and as the tree's **second** Tauri
program, since Q127 keeps the server shell on the same toolchain; and it must
precede 10-7, which signs both Tauri bundles — the bootstrapper and Hearthscale
Server — with the same credentials. 10-9 restores the pipeline the merge needs,
and 03-7 and 11-12
both stand behind it; 07-13 follows 07-8 because every artefact it writes lives in
the repository that slice creates; its cutover dumps the `hearthscale` schema, rehearses the
drop against a restored copy, then runs `DROP SCHEMA "hearthscale" CASCADE;`
against production before the merged tree starts.

**What it unblocks.** The launch itself, and the documentation pages that claim
three platforms and two downloads.

**Questions first.** None.

_Found while building phase 12, 2026-09-09:_ the seven `[agent]` slices are
built (01-14, 09-14, 10-6, 10-9, 10-10, 10-12, 10-13), and the authoring halves
of two blocked ones are in the tree — 10-8's `release.yml` and
`stamp-version.mjs`, and 10-11's `mac` signing configuration against the six
`APPLE_*` secrets the private repository already holds. What each slice found is
noted beside it in its plan. Blocked and untouched: 10-7 (no Azure Trusted
Signing account), 07-5, 07-12 (no connector GitHub App), 07-8, 07-13 (no
`hearthscale/registry` repository, no registry App, no DNS record), 03-7 (no
verified Google consent screen). Before 10-8 can run: the public
`T-R3x3r/hearthscale-releases` repository does not exist yet, and the
fine-grained PAT is stored as `RELEASES_TOKEN`; the first `workflow_dispatch`
of `release.yml` is also the first run of every runner-side check of 10-10 and
10-11. There is no Hyper-V guest on this machine, so every Linux check ran under
WSL2 with WSLg, which has no Vulkan device and no AppArmor; Simon's by-hand Linux
pass is where those two are first seen.

### Phase 13 — Onboarding, the documentation, and the live tree

**Slices.** 12-1 The design pass, both lists `[needs Simon]` · 12-2 The flow,
built in both hosts `[blocked: 12-1, Simon's design pass]` · 11-3 The pages the
shipped UI already fixes `[agent]` · 11-4 The URL map and the type that closes
one direction `[agent]` · 11-5 Wire the Help button `[agent]` · 11-6 `HelpTip`
carries a link, on three rows `[agent]` · 11-7 The machine-readable surface: the
sitemap, `robots.txt` and the two `llms` files `[agent]` · 11-8 `app.schema.json` at its `$id` `[agent]` ·
11-11 The build-time link check `[agent]` · 11-9 The pages other plans decide
`[blocked: plans 02, 03, 05, 06, 07, 08, 09, 10 and 12]` · 11-10 The pages that make
claims `[blocked: the installer and the onboarding flow]` · 11-12 Publish, and
verify on the real host `[blocked: the merge to main and plan 10's deploy slice]`.

**Why here.** Onboarding is the last thing built because it strings together
every surface the other eleven plans ship: it sits after 01-13, 03-5, 05-9, 07-6,
07-7, 07-11 and 10-4, and after 10-6, whose window it fills. The installer and
the first run are one designed surface with two hosts, so 12-1 is Simon's own
design work over the client's step list and the Hearthscale Server download's two
steps, and 12-2 builds both in both hosts. Documentation
describes surfaces, so it is written after those surfaces stop moving, and
`/docs/install/` cannot describe one walk-through per platform until 12-2 has
drawn it. **11-12 is the release gate for 11-5 and 11-6:** no client build that
ships a documentation URL reaches a user before the tree is live, or every `?`
lands on a page that does not exist.

**Questions first.** None.

_Found while building phase 13, 2026-09-09:_ every slice but 11-12 is built.
12-1 is a **placeholder** step list written beside slice 1 of plan 12 for Simon
to replace, and 12-2 is built against it and verified on a scratch profile from
the bootstrapper to a first reply through Ash installed from the Marketplace.
11-9 and 11-10 lost their blocks when their sibling plans landed, so all nineteen
pages exist, the link check is on, and the four sentences that still wait on
07-8 and 07-13 are listed beside 11-9. 11-12 stays blocked on the merge to
`main`; until it runs, every Help URL and every `?` lands on the marketing
page. One conflict between plans was resolved in favour of the decided text:
the daemon's own tier pull on an empty library (01-13) stands and the models
step shows its progress (note Seven beside 12-2).

### Phase 14 — The marketplace, live on the site and in the client

**Slices.** 13-1 The entry shape, the category list, and the theme manifest
`[agent]` · 13-2 Install means enabled, and updates apply themselves `[agent]`
· 13-3 The catalogue address `[agent]` · 13-4 The tables and the public
catalogue `[agent]` · 13-5 Sign in with GitHub, the submission and the
ownership check `[agent]` · 13-6 The release watch and the scan `[agent]` ·
13-7 The publisher dashboard `[agent]` · 13-8 Verified source through GitHub's
runners `[blocked]` · 13-9 The store components `[agent]` · 13-10 The site's
marketplace, rendered live by the api `[agent]` · 13-11 The desktop's store
mode `[agent]` · 13-12 Themes in the store `[agent]` · 13-13 The documentation
and the policies `[agent]` · 13-14 The design pass, both hosts `[needs Simon]`.

**Why here.** Planned 2026-09-19, after the thirteen phases were built and the
documentation stood in its final shape. Phase A (13-1 to 13-3) changes the
contract and the daemon and nothing a user sees; phase B (13-4 to 13-8) is the
registry service inside the api; phase C (13-9 to 13-13) is the surface in
both hosts and the docs. 13-11 and 13-12 wait on 13-9; 13-10 waits on 13-4;
13-14 is Simon's pass over the running store, as 12-1 was over the flow.

**Questions first.** None.

---

## Within each category

Slices in build order, copied from the plans.

### 01 — Inference engine and models

There is no slice 8, no slice 10 and no slice 15: external-runtime discovery is
category 02's, dictation does not ship, and speech output is deferred with it.
The numbers are left where they were so other plans' references still land.

| #   | Slice                                                              | Tag   | Goal                                                                                                                                     |
| --- | ------------------------------------------------------------------ | ----- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Engine artefacts and the hardware survey                           | agent | Engines become versioned, surveyed, selectable artefacts                                                                                 |
| 2   | Router mode, the model library layout and the prompt cache         | agent | One `llama-server` in router mode owns every GGUF model                                                                                  |
| 3   | The catalogue, the two planes and the TypeScript client            | agent | One catalogue document, push instead of polling, a management plane a web page cannot reach                                              |
| 4   | Image renders as a queued job                                      | agent | Images run on the engine this machine has, never at chat latency                                                                         |
| 5   | Downloads, disk and delete                                         | agent | No unconsented 7 GB, and a library the user controls                                                                                     |
| 6   | Load settings and per-model defaults                               | agent | LM Studio's settings, in the order LM Studio learned to give them                                                                        |
| 7   | The dashboard, in the Tauri shell                                  | agent | The expert surface, built from `packages/ui`, in a window that reads as the client's twin                                                |
| 9   | Vision for a text-only primary                                     | agent | A text-only model meets an image through a labelled, untrusted description                                                               |
| 11  | Supervision, logging and the drain                                 | agent | §3.3 and §3.4, built; `link.rs` and `device-token.json` stay                                                                             |
| 12  | Cloud upstreams re-homed, and the app-facing model surface settled | agent | One place a cloud upstream is configured, and an app that declares what it needs instead of what it brings                               |
| 13  | Tier bundles                                                       | agent | What a first run actually downloads: small, mid and large by surveyed device memory                                                      |
| 14  | macOS and Linux                                                    | agent | The daemon stops being Windows-only; both platforms built from Windows and confirmed by Simon later                                      |
| 15  | Engines fetched on first boot                                      | agent | No engine in any package: the daemon fetches each kind's default row into the data root before its text engine starts, on every platform |

Slice 7 keeps the Tauri main process, the tray and the native consent dialog
`apps/inference/shell` already has (Q127, 2026-09-06), and adds the window that
matches the client's: `decorations: false`, a drag region, the lockup, caption
buttons from `packages/ui`'s own window glyphs, and the client's glass. Slice 5
gains the platform's `POST /inference/models/pull` beside `hearthd`'s own pull
(Q129, 2026-09-06).

### 02 — Cloud, subscriptions and the model picker

| #   | Slice                                                                      | Tag     | Goal                                                                                                                     |
| --- | -------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------ |
| 1   | The provider registry, the id scheme, the disclosure and the client switch | agent   | One registry, one id scheme, the resolved provider id on every turn                                                      |
| 2   | Structured failure across providers, and what the log records              | agent   | An error from any provider is a code with a provider on it                                                               |
| 3   | The app's requirement gates the picker and drives the pick                 | agent   | The picker shows only what the owning app can use, and the best card meeting its requirement runs when nobody picked one |
| 4   | Ollama and LM Studio                                                       | blocked | The two local runtimes appear without configuration, read-only                                                           |
| 5   | The Providers page becomes read-write                                      | agent   | Add, check and remove a provider; set the role defaults; every `hearthd` row read-only                                   |
| 6   | Cloud providers by API key                                                 | blocked | A user-configured OpenAI-compatible endpoint works end to end                                                            |
| 7   | Codex, text only                                                           | blocked | A ChatGPT subscription answers a turn                                                                                    |
| 8   | The subscription tool bridge                                               | blocked | A subscription model can call Hearthscale's tools                                                                        |

### 03 — Account and device pairing

| #   | Slice                                          | Tag     | Goal                                                                                    |
| --- | ---------------------------------------------- | ------- | --------------------------------------------------------------------------------------- |
| 1   | Confirm the key math and the bare-id dial      | agent   | Prove the two facts the design rests on, before any code                                |
| 2a  | The database column and the directory response | agent   | The server half's data is complete, with no browser in the loop                         |
| 2b  | The approval page                              | blocked | A person signs in with Google and approves, on a `packages/ui` page                     |
| 3   | The platform's account routes and the CLI      | agent   | `hearthp` can link, list, cancel and unlink with no client involved                     |
| 4   | `hearthd` links as an inference device         | agent   | A GPU box, or this machine's engine, appears in the directory                           |
| 5   | The profile mark and the account menu          | agent   | The ask, end to end, through the real UI                                                |
| 6   | A second computer serves models                | agent   | Add one of your computers as a source of compute, with no address typed                 |
| 7   | The live origin                                | blocked | The flow runs against the deployed api, from an installed build, on the replaced schema |

### 04 — Ash: the chat agent and its harness

| #   | Slice                                                         | Tag   | Goal                                                                                                         |
| --- | ------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------ |
| 1   | Ash leaves the tree, and no app id is hard-coded              | agent | Ash is an ordinary app, installed like any other, and the product has no favourite                           |
| 2   | Fenced diagrams and charts                                    | agent | Every model, whatever it is, can draw                                                                        |
| 3   | The workspace walker: `GET /fs/find` and the `find` core tool | agent | One bounded, confined search, reachable by the client and the model                                          |
| 4   | `@` mentions in the composer                                  | agent | Tag a workspace file by typing, without inventing an authority                                               |
| 5   | Slash commands for skills                                     | agent | `/` lists skills and writes prose; one route, `session` optional, answers a settings page too                |
| 6   | The harness                                                   | agent | The tool set adapts to the model, automatically and visibly                                                  |
| 7   | Artifact cards and the `preview` panel                        | agent | A file the agent wrote is a thing you can look at                                                            |
| 8   | Subagents, and `delegate` into any app                        | agent | Ash delegates — to itself or to another app — and `delegate` appears only on a model large enough to run one |
| 9   | Interactive artifacts, as a plugin of Ash's                   | agent | An artifact that runs, on its own per-artifact CSP, from a plugin any app can attach                         |

### 05 — Permissions and approvals

| #   | Slice                                                          | Tag   | Goal                                                                                 |
| --- | -------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------ |
| 1   | The level replaces the skip, end to end                        | agent | One dial, one file, one route, one event                                             |
| 2   | The level reaches the sandbox and the origin gate              | agent | The two loudest cards obey the dial, and every automatic yes is written down         |
| 3   | Auto reviews every command                                     | agent | Every command approved or denied — a deterministic judge, then a reviewer turn       |
| 4   | The fence on Linux                                             | agent | The quiet tier exists on Linux, and the probe stops claiming it already does         |
| 5   | The same fence on macOS                                        | agent | The quiet tier exists on macOS, written from Windows and confirmed by Simon on a Mac |
| 6   | Connector tools come under the gate                            | agent | The level means something for MCP; `connector` gets its minting path                 |
| 7   | The browser profile becomes one card per app                   | agent | "Signed in" stops meaning "has a cookie", and one card replaces a per-origin run     |
| 8   | The ask surface tells the truth when nobody is there           | agent | An unattended turn refuses instead of parking                                        |
| 9   | The composer picker, and the ask card comes from `packages/ui` | agent | The dial where Simon asked for it, on three marks that read without colour           |

### 06 — Coding and workspace surfaces

| #   | Slice                                 | Tag   | Goal                                                                        |
| --- | ------------------------------------- | ----- | --------------------------------------------------------------------------- |
| 1   | Notices, icon roles and panel marks   | agent | Copied work carries its licence; every panel kind draws a real mark         |
| 2   | The launcher reads the manifest       | agent | `contributes.corePanels` is the switch it was always declared to be         |
| 3   | The patch parser and the diff view    | agent | A unified patch renders in the panel                                        |
| 4   | `/vcs/*` and the real diff            | agent | The panel shows the working tree of a repository the user attached          |
| 5   | The turn link and review comments     | agent | "Changed 3 files" opens those three files; a line comment reaches the model |
| 6   | The pty and the terminal routes       | agent | A working shell in the panel                                                |
| 7   | Terminal manners                      | agent | It behaves like a terminal                                                  |
| 8   | Panel tabs survive a restart          | agent | The tabs a user left open are there after a relaunch                        |
| 9   | `panel.place` minting                 | agent | One app's panel appears inside another's window                             |
| 10  | The reference app follows the product | agent | No second diff implementation anywhere in the repository                    |

Four slices left this plan on 2026-09-06 (Q126): the three that built the
`github-pulls` plugin and its connector, and `contributes.settings`, whose only
launch consumer was that plugin's token field. Old slice 14 is now slice 10, and
every reference from another plan names this plan's slices by goal rather than by
number.

### 07 — Plugins, connectors and marketplace

| #   | Slice                                                              | Tag     | Goal                                                                                                 |
| --- | ------------------------------------------------------------------ | ------- | ---------------------------------------------------------------------------------------------------- |
| 1   | Per-tool narrowing on the connector page                           | agent   | A 30-tool connector fits a 16k model                                                                 |
| 2   | The OAuth relay to spec                                            | agent   | A real remote connector discovers correctly; one we cannot authorise says so                         |
| 3   | The registry client and the seed catalogue                         | agent   | The catalogue is in the daemon, offline and online, with an icon on every row                        |
| 4   | `headers` and `scope` on the http transport, and connector install | agent   | The GitHub entry can be expressed and installed                                                      |
| 5   | The device authorization grant                                     | blocked | GitHub authorises without a client secret                                                            |
| 6   | `pack`, install, update and uninstall                              | agent   | An app arrives and leaves through the product                                                        |
| 7   | The Marketplace surface                                            | agent   | The sidebar row has a destination, Ash has a way in, and what an entry recommends is offered with it |
| 8   | The registry repository, the crawler and the compiled catalogue    | blocked | Anyone can publish, from a public or a private repository                                            |
| 9   | Caller-scoped published calls                                      | agent   | A plugin can reach a core capability on the caller's behalf                                          |
| 10  | The scheduler finished                                             | agent   | Every schedule can be seen, stopped and trusted                                                      |
| 11  | The `schedules` plugin and `recommends` as the attachment          | agent   | One central point for schedules, attached by the manifest that recommends it                         |
| 12  | GitHub as the first registry connector                             | blocked | One click adds GitHub                                                                                |
| 13  | The publishing page and the developer policies                     | blocked | The store says exactly what it does and does not claim                                               |

_2026-09-19:_ slices 3 (the address), 7, 8, 12 and 13 are superseded by plan
13; the connector row of 12 is an admin-written row there.

### 13 — The marketplace

Planned 2026-09-19, after the twelve; the store on the site and in the client,
publishing without a person, and themes.
[`13-marketplace.md`](13-marketplace.md).

| #   | Slice                                                       | Tag         | Goal                                                                         |
| --- | ----------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------- |
| 1   | The entry shape, the category list, and the theme manifest  | agent       | Every reader of the catalogue speaks one shape                               |
| 2   | Install means enabled, and updates apply themselves         | agent       | One press puts the app in the sidebar; a differing version arrives by itself |
| 3   | The catalogue address                                       | agent       | The daemon reads `hearthscale.com/api/market`                                |
| 4   | The tables and the public catalogue                         | agent       | The catalogue answers live from Postgres                                     |
| 5   | Sign in with GitHub, the submission and the ownership check | agent       | A repository the publisher owns becomes an entry                             |
| 6   | The release watch and the scan                              | agent       | A release becomes a version, or a finding                                    |
| 7   | The publisher dashboard                                     | agent       | A publisher reads every finding and presses two buttons                      |
| 8   | Verified source through GitHub's runners                    | agent       | A build that matches its source carries the mark                             |
| 9   | The store components                                        | agent       | Browse and detail, host-free, in `packages/ui`                               |
| 10  | The site's marketplace, rendered live by the api            | agent       | Every listing is a page, indexed, with no deploy                             |
| 11  | The desktop's store mode                                    | agent       | The foot button opens the same store; the settings page is gone              |
| 12  | Themes in the store                                         | agent       | A theme installs, updates and leaves from its tile                           |
| 13  | The documentation and the policies                          | agent       | The docs root says what the store does and asserts                           |
| 14  | The design pass, both hosts                                 | needs Simon | The store looks like Hearthscale                                             |

### 08 — Settings and UI polish

| #   | Slice                                                   | Tag   | Goal                                                                                                                       |
| --- | ------------------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------- |
| 1   | Anchor the app page header, and draw the app's own icon | agent | The app name and its logo sit in the same place for every app and plugin, and the logo is the app's own where it ships one |
| 2   | One chip, in `packages/ui`                              | agent | One `FileChip` in the composer and in the sent prompt                                                                      |
| 3   | An image attachment shows its picture                   | agent | A real thumbnail on Windows and macOS, a type mark on Linux, bounded at 104 px                                             |
| 4   | The sent prompt shows chips                             | agent | Inert chips replace the "Attached:" prose, down all three rewind paths                                                     |
| 5   | The breadcrumb learns two-level pages                   | agent | The trail is derived from the page id, with no per-page special case                                                       |
| 6   | Four groups in the nav                                  | agent | General, Integrations, Apps, Plugins, from one `group` field, each header wearing its mark                                 |
| 7   | Skills joins Integrations                               | agent | A Skills settings page over the session-less `/skill` 04-5 builds                                                          |
| 8   | One Model row on an app's page                          | agent | An app's page says which model it runs on, and lets the user take another that meets what the app asked for                |
| 9   | The Server button in the title bar                      | agent | A fourth utility button left of Help shows the Server window, over plan 10's launch-and-forward                            |

### 09 — Design system, themes and appearance

| #   | Slice                                         | Tag   | Goal                                                                                                                                   |
| --- | --------------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Repair the written vocabulary                 | agent | Nothing describes a theme format, a class or a font arrangement that does not exist                                                    |
| 2   | Two icon vocabularies, one source             | agent | Sixteen new interface roles, taking the list to 76, and 20 transcript roles, both Remix, separately authorable; `lucide-react` deleted |
| 3   | Colour completeness                           | agent | `--accent-ink`, the status colours, the turn mark's stops, the light-scheme grain                                                      |
| 4   | Shape, depth and the class hooks              | agent | A radius, a shadow, a resting metric and a keyboard focus ring a theme can actually reach                                              |
| 5   | Material and motion tokens                    | agent | Blur, grain and easing become the theme's                                                                                              |
| 6   | Type tokens                                   | agent | 12 sizes, 3 weights, and a chat size that scales the reply and the prompt                                                              |
| 6a  | The reconciliations                           | agent | 15 radii, 3 weights, 8 type sizes moved onto the house roles                                                                           |
| 7   | The cascade                                   | agent | Four layers; the six `!important` and their inline partners removed                                                                    |
| 8   | The theme format, its loader and its watchers | agent | A theme is a folder a person writes                                                                                                    |
| 9   | The Appearance page's Theme section           | agent | Pick and remove a theme, with no synthetic head entries                                                                                |
| 10  | Cupertino, the ported theme                   | agent | Prove the system with a real look carried across under MIT, credited on its tile                                                       |
| 11  | Regenerate the bundled colourways             | agent | One generator, no hand-authored second design                                                                                          |
| 12  | The default interface font                    | agent | Inter Variable on every machine, and a wordmark that does not move                                                                     |
| 13  | The design-sync pass                          | agent | Conventions, config, the missing previews, the pipeline                                                                                |
| 14  | The other two platforms                       | agent | The corner shape, the fonts and the watchers read the same on macOS and Linux, checked in a guest now and on the real machines later   |

### 10 — Distribution, updates, signing and performance

| #   | Slice                                                  | Tag     | Goal                                                                                                                                               |
| --- | ------------------------------------------------------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The numbers, and the bar                               | agent   | Know the floor, and where T3 Code stands, before changing anything                                                                                 |
| 2   | Close the unbounded caches                             | agent   | Memory stops growing with use                                                                                                                      |
| 3   | The remaining named hot spots                          | agent   | Remove the O(n²) allocation; stop pinning every opened session                                                                                     |
| 4   | Windows packaging, the tray, and the one shutdown path | agent   | An installed Hearthscale that runs from its own tree, and a shutdown that drains                                                                   |
| 5   | The updater, against the mock feed                     | agent   | The whole in-app update flow, provable without a public release                                                                                    |
| 6   | The Windows installer surface                          | agent   | The first thing a user sees is ours, and the payload arrives behind it                                                                             |
| 7   | Windows signing                                        | blocked | A signed installer, a signed package, and a verified signature check on update                                                                     |
| 8   | The release pipeline                                   | blocked | A tag produces a signed, uploaded release with no local steps                                                                                      |
| 9   | The web deploy pipeline, restored for the merge        | agent   | The day the branch reaches `main`, the site and the api deploy onto the replaced `hearthscale` schema                                              |
| 10  | macOS packaging                                        | agent   | The second platform, built on the same one version, ready for a Mac to confirm                                                                     |
| 11  | macOS signing and notarisation                         | blocked | A Mac trusts the build on its first launch, and the updater can swap it                                                                            |
| 12  | Linux                                                  | agent   | The third platform, a first run that survives its two traps, the terminal's Linux pass, and plan 03's `secret-store-unavailable` check             |
| 13  | The Hearthscale Server download                        | agent   | A machine can lend compute without installing the client                                                                                           |
| 14  | The installer's set-up                                 | agent   | After the package: the Server under the installer's lease, the survey as a receipt, the pack and the tier's models downloaded before the hand over |

### 11 — Documentation and help

| #   | Slice                                                                                   | Tag     | Goal                                                                              |
| --- | --------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------- |
| 1   | Clear the landing of dead code, and make an unknown URL a real 404                      | agent   | The site tells the truth about a URL it does not have, in the page and the status |
| 2   | The pipeline, the docs chrome, the template, the markdown twin, and the first two pages | agent   | `/docs/` reads with JavaScript disabled, at every width, and has a twin beside it |
| 3   | The pages the shipped UI already fixes                                                  | agent   | Everything a user can see today is written down                                   |
| 4   | The URL map, and the type that closes one direction                                     | agent   | A settings page cannot exist without a documentation page                         |
| 5   | Wire the Help button                                                                    | agent   | Help opens the documentation for what is on screen                                |
| 6   | `HelpTip` carries a link, on three rows                                                 | agent   | A row that can be misunderstood offers depth without a second line                |
| 7   | The machine-readable surface: the sitemap, `robots.txt` and the two `llms` files        | agent   | A crawler and an agent both find the whole documentation from the site root       |
| 8   | `app.schema.json` at its `$id`                                                          | agent   | The URL every scaffolded manifest points at returns a schema                      |
| 9   | The pages other plans decide                                                            | blocked | Each surface gets its page once its wording is frozen                             |
| 10  | The pages that make claims                                                              | blocked | Install, privacy, troubleshooting, and what Hearthscale is, on three platforms    |
| 11  | The build-time link check                                                               | agent   | A shipped link cannot point at a page, an anchor or a twin that does not exist    |
| 12  | Publish, and verify on the real host                                                    | blocked | Every URL the client ships resolves on `hearthscale.com`                          |

### 12 — The installer and onboarding

| #   | Slice                         | Tag         | Goal                                                                                                                                               |
| --- | ----------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The design pass, both lists   | needs Simon | Both step lists exist on paper, in Simon's own hand — the client's with the host of each step named, and the Server download's two steps beside it |
| 2   | The flow, built in both hosts | blocked     | The installer's window and the client's first window draw the same steps, and the last one leaves the user in a chat with Ash                      |

---

## Approved

Every question the twelve plans could not answer is answered: Q01 to Q102 on
2026-09-05 and Q103 to Q131 on 2026-09-06, each with its full text, reasoning and
consequences in [`OPEN-QUESTIONS.md`](OPEN-QUESTIONS.md), and each stated as a
dated decision inside the plan that owns it. Simon approved the plan on
2026-09-06 and asked for no further questions, and **coding has not started**: he
reads the whole plan first. Every plan's "Open questions for Simon" section reads
None, and the one slice still tagged `[needs Simon]` is **12-1**, his own design
pass over the two onboarding step lists — design work, not an unanswered
question. A gap found from here on is closed by the owning plan's own best
recommendation, written into that plan as a dated decision and recorded in
`OPEN-QUESTIONS.md` under "Answered by recommendation after approval
(2026-09-06)".

**One decision after the approval is Simon's own.** On 2026-09-06 he asked for
the Server window inside the combined install, opened from the top bar next to
Help: one Server program in every install, the client starting it hidden with
`--no-tray` and showing it with `--show`, one tray, and the incoming-connection
question answered by that program's popup on every machine with a screen and in
`hearthd`'s terminal on a headless box. It is recorded as **Q132** under "Decided
by Simon after approval (2026-09-06)", and plans 01, 03, 05, 08, 09 and 10 each
state it dated.

## What is blocked on the outside world

| What is missing                                                                                                                                                                                                                                                                     | Who obtains it                     | What waits                                                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An **Apple Developer ID**. §14 records an identity expiring 2027-02-01 whose private key cannot be reissued; enrolment is not instant                                                                                                                                               | Simon                              | 10-11 alone. macOS is packaged, built and enumerated on the runner in 10-10 without it                                                                  |
| An **Azure Trusted Signing** account in Simon's own name ($9.99/month)                                                                                                                                                                                                              | Simon                              | 10-7, and the elevated Windows sandbox step through it. Unsigned means the installer cannot elevate and the quiet tier is struck from launch in writing |
| A **public releases repository** — `T-R3x3r/hearthscale-releases` — and its PAT secret                                                                                                                                                                                              | Simon                              | 10-8; the feed's name is baked into every shipped `app-update.yml`, and the installer reads `latest.yml` from it                                        |
| A **Google OAuth client** with the local redirect URI registered, and an external consent screen Google has verified                                                                                                                                                                | Simon, in the Google Cloud console | 03-2b for local verification, 03-7 for the live origin                                                                                                  |
| A **connector GitHub App**, registered with the device flow enabled **and with the repository, issue and pull-request permissions the GitHub MCP server's tools need** — the App's own permissions and the repositories the user picks are the only bound on what a token may write | Simon                              | 07-5, 07-12                                                                                                                                             |
| A **registry GitHub App** and the **`hearthscale/registry`** repository, with the App's private key in that repository's secrets, and the **`apps.hearthscale.com`** CNAME with the Pages custom-domain setting                                                                     | Simon                              | Nothing since 2026-09-19: plan 13 builds none of the three                                                                                              |
| A **GitHub OAuth client** for sign-in on the apex, its id and secret in the api's environment                                                                                                                                                                                       | Simon                              | The live sign-in of 13-5; the submission and the ownership check are verified with a seeded session                                                     |
| A **`GITHUB_TOKEN`** in the api's environment for the release watch                                                                                                                                                                                                                 | Simon                              | 13-6's cadence on the live api; the unauthenticated limit suffices for verification                                                                     |
| The **Hearthscale GitHub App** (`Contents: read`, installable by anyone) and the **`hearthscale/verify`** repository with the App's private key and the api's verify secret                                                                                                         | Simon                              | 13-8                                                                                                                                                    |
| The **merge to `main`**, and the first deploy from the merged tree                                                                                                                                                                                                                  | Simon                              | 10-9's live cutover, 03-7, 11-12                                                                                                                        |
| A **working API key** for one OpenAI-compatible endpoint                                                                                                                                                                                                                            | Simon                              | 02-6                                                                                                                                                    |
| **Ollama and LM Studio (0.4.0 or later)** installed and running, each with a model                                                                                                                                                                                                  | Simon's machine                    | 02-4                                                                                                                                                    |
| The **`codex` CLI** installed and signed in through `codex login`                                                                                                                                                                                                                   | Simon's machine                    | 02-7, 02-8                                                                                                                                              |
| A **second machine or a GPU box**                                                                                                                                                                                                                                                   | Simon                              | Cross-machine verification of the remote engine; 03-6 verifies by dialling this machine's own `hearthd`                                                 |

**No slice waits on a Mac or on a Linux machine any more.** Both platforms are
written from Windows and checked as far as this machine reaches — WSL2 for the
Linux fence and the pty, a Hyper-V Ubuntu 24.04 guest for the daemon, the engine,
the AppImage's first run and the freedesktop icon set, and a GitHub Actions
`macos-15` runner for the macOS build, `codesign`, `notarytool` and `spctl`. What
Simon runs afterwards is named inside each Verified paragraph and holds nothing.

Three slices are blocked inside the repository rather than outside it, and all
three wait on other work here: 11-9 and 11-10 wait on the surfaces plans 02, 03,
05, 06, 07, 08, 09, 10 and 12 freeze, and 12-2 waits on 12-1, Simon's design
pass.

## Cross-plan conflicts, settled

Each of these was a place two plans said different things, and each is now one
statement in the plan that owns it, recorded so that nobody re-opens it. Every
one is settled; the last two to close — what asks a person to approve an incoming
engine, and what the Hearthscale Server download's installer looks like — were
answered on 2026-09-06 and are the first two entries below.

- **A knock is a durable question on `hearthd`'s local plane, and two surfaces
  answer it** (Q130, 2026-09-06). An ungranted iroh peer that dials is refused at
  once with `not_approved` and its knock is recorded in `knocks.json` beside
  `grants.json`, where it stays until a person answers: it never expires, and
  nothing is granted automatically. `GET /local/knocks` lists what is pending,
  `POST /local/knocks/:endpointId` carries the one answer that writes the standing
  grant or records the refusal, and a loopback-only `GET /local/events` carries
  the `peer/knock` frame — not `GET /control/events`, because a granted peer must
  not learn who else is asking for the machine. The 120-second in-process consent
  hold goes, with `ConsentTx` and `ConsentRequest`. **The client's approval card
  goes** (Q132, 2026-09-06): every install that carries an engine carries the
  Server app, so on every machine with a screen the question is that app's popup,
  and the desktop client draws no approval card. Plan 01 owns the record, the
  routes and the frame; plan 03 owns the words on the "has not approved" row;
  and plan 10 states that no download
  ships without either the Server window or, on the deferred headless install,
  `hearthd`'s terminal — an interactive prompt where a TTY is attached, otherwise
  `hearthd grant <endpointId>`.
- **Both Windows downloads run the one bootstrapper** (Q131, 2026-09-06). The
  Hearthscale Server download is 10-6's program built a second time from the one
  crate, reading `server.yml` instead of `latest.yml` and running the Tauri
  bundler's NSIS package instead of `electron-builder`'s, over a list of two steps
  and no third: where it installs, and one line naming what the machine lends and
  what can reach it. It has no account step, no model step, no app step and no
  permission level, and it exits into the dashboard. One product installed twice
  on one machine has one look. macOS and Linux keep the DMG and the AppImage. Plan
  10 slice 13 builds it and slice 7 signs both installer binaries; plan 12 owns
  the words of both step lists.
- **`contributes.corePanels` survives, and plan 06 makes it the switch** (Q128,
  2026-09-06). Plan 04's manifest pruning deletes `contributes.toolViews`,
  `contributes.commands` and `contributes.main.icon` only; 04-7 drops the one
  clause that would have deleted the field, and Ash's `app.json` keeps its
  `corePanels` line. 06-2 deletes the hard-coded Browser and Files rows and draws
  one row per entry, 06-3 and 06-6 add `'diff'` and `'terminal'`, and `'preview'`
  is deleted from the union because an artifact preview is a tab kind an artifact
  card's click opens and never a launcher row. `docs/archive/PLATFORM.md` §7.2's
  `corePanels` row is plan 06's to supersede, alone.
- **One client-facing download route, and it is the platform's** (Q129,
  2026-09-06). `POST /inference/models/pull` joins the relays plan 01 already
  owns; its body names a merged-catalogue row, it relays to `hearthd`'s
  `POST /local/models/pull` on the loopback local plane with the install's bearer
  token, and it answers the catalogue row. Progress has one channel, the
  `model/residency` frame with `receivedBytes` and `totalBytes`, so a pull from
  the client and a pull from the dashboard are one job reported one way. A row
  that is not this device's is refused with `model_unavailable` naming the
  machine that holds the engine. 01-5 builds it; the enable card's **Download**
  (plans 07 and 08) and onboarding's model step (plan 12) press it; plan 02's
  registry passes it through for the device engine and writes no download path of
  its own; the dashboard calls the local plane directly. One client function in
  `apps/desktop/.../api.ts`, added by 08-8, is the only place the client names
  the path.
- **The provider id is one path segment.** Plan 02 splits `<providerId>/<modelId>`
  on the first slash, so this machine's engine is `hearthd` and a paired remote is
  `hearthd-<endpointId8>`. Plans 01 and 03 write it that way. With `AppModel`
  deleted, the reserved `app:<id>/<model>` namespace has no producer and goes
  with it.
- **An app declares a requirement, never a model.** `AppManifest.agent.model`
  carries the kind, the capabilities and an optional compatible list; plan 01
  supplies the catalogue it is matched against, plan 02 owns the matching, the
  automatic pick and the per-app override, plan 04 declares Ash's, and plan 08
  draws the one Model row. `AppModel`, `AppProvider`, `AppManifest.models`,
  `AppManifest.providers` and `ctx.models` are all deleted, not deferred.
- **The dashboard is one renderer with two hosts, and the second host is the
  Tauri shell** (Q127, 2026-09-06). `apps/inference/shell/ui` holds no Tauri
  import and reaches the daemon over HTTP on `127.0.0.1:7283`, so one build runs
  under either host: a window of the installed client in the client download, and
  the Tauri 2 application at `apps/inference/shell` in Hearthscale Server, which
  links `hearthd` as a library, owns the tray and keeps serving when its window
  closes. The shell gains a custom title bar, our own caption buttons and the
  client's glass so the two windows read as one product; the appearance it draws
  them in is the machine-shared file it already loads. The client download is the
  only place an Electron runtime is installed, and one Tauri toolchain serves the
  shell and the Q122 bootstrapper. Plan 01 owns the shell; plans 03, 10 and 12
  follow it.
- **The session-less `GET /skill` listing is 04-5's.** One route, `session`
  optional, one accessor, one place a collision is reported. 08-7 is `[agent]`
  and reads it.
- **`installBundledApps` installs the browser and the `schedules` plugin, and
  nothing else may join them.** Plans 04, 06, 07 and 12 all say so in those
  words: being first-party is not a reason to be bundled, being part of the
  platform is.
- **Ash's plugin is a marketplace entry, not a client folder.** Ash publishes
  one plugin of its own — the artifacts plugin — from its own repository under
  the account that owns the registry, it is its own seeded registry row, and
  Ash's manifest `recommends` it, so installing Ash offers it in the same step.
  It installs on its own and attaches to any app. The registry seed is therefore
  three rows: the GitHub connector, Ash, and the artifacts plugin.
- **GitHub is one connector, served whole.** There is no pull-request plugin, no
  pull-request panel and no second GitHub row anywhere (Q126, 2026-09-06). The
  seeded `github` MCP connector reaches the all-toolsets endpoint with one header,
  `X-MCP-Lockdown: true`, which removes no tool; the write tools arrive
  `mutating` from the server's own `readOnlyHint` and meet the permission level
  like any other mutating call; and a user narrows the set per tool on the
  connector page, where each tool's cost is printed beside it. Plans 04, 06, 07
  and 12 all say so.
- **A requirement nothing on this machine meets answers with the gap and the rows
  that would fill it.** Plan 01's `resolve()` returns `no_match` with the missing
  capability in words and the catalogue rows that meet it; plan 02 carries the
  pair on `GET /inference/models`, one entry per installed app; plans 07 and 08
  draw the same rows on the enable card, with a **Download** each. Enabling
  without accepting an offer is allowed, and the first turn that needs the
  capability is refused by name. **The offers are catalogue rows, never a
  hard-coded download path**, so a first-party hosted row occupies the same place
  in the same shape the day pricing is decided — which is one Deferred row in
  each of plans 01, 02, 07 and 08 and no surface built now.
- **An absent parameter count is read by where the card runs.** On a
  `location: 'cloud'` card the silence is the vendor's, and `delegate` and every
  other strength-gated capability are admitted; on a card that runs on a machine
  it is a gap and the tool is withheld, which is safe because a GGUF always states
  its own size. `admitTools` takes the row's `params` and one boolean for whether
  the row is hosted, and that is the only place any gate reads `location` — only
  ever to widen. The maintained model table leaves the closed vendors `null` and
  carries no class mark of ours.
- **An app brings its own mark as a file it ships.** `AppManifest.icon` names
  `icon.svg` or `icon.png`, the client draws it wherever the app appears, and the
  `app` or `plugin` role mark stands only where a manifest names none. An app
  still **names** a transcript mark from plan 09's closed list and never draws
  one; `setChatIconSet` and a theme's `chat/` folder are the user's seam alone.
- **The composer picker is 05-9**, and it is `[agent]`: three marks, three words,
  Manual in the dim ink, Auto in the text ink and Skip all in the accent.
- **The engine set lives inside the app bundle** at `resources/inference/engines/`,
  with the CUDA and ROCm packs in the data root. Plans 01 and 10 agree, and both
  downloads carry it, so a first run fetches no engine.
- **The launch build dials over iroh and accepts nothing.** `@number0/iroh`, its
  N-API binary and `iroh-endpoint.cjs` are in the payload with an explicit
  `workerPath`; the accept listener is deferred.
- **The first deploy replaces Hearthscale's own tables and nothing else.** Every
  Hearthscale table is schema-qualified into the Postgres schema `hearthscale`,
  so the cutover is `DROP SCHEMA "hearthscale" CASCADE;` and the co-tenant's
  tables are out of reach by construction. Plan 03 owns the object list and the
  reason; plan 10's cutover runs it, after a dump and a rehearsal.
- **The Windows installer is a Tauri bootstrapper, and it is a third workspace
  root.** `apps/installer` gets its own Cargo workspace, with `CARGO_TARGET_DIR`
  outside the repository by the same house rule as `apps/inference`, and
  `apps/installer/ui` joins `pnpm-workspace.yaml` as its only pnpm member. 10-6
  opens on the `+crt-static` single-file experiment, which is the one thing that
  can send the build to the named second choice, and only one shape is ever
  built.
- **One step list, two entry points.** On Windows the bootstrapper draws the first
  steps while the payload arrives and the client continues at the first step whose
  live state is not yet true; on macOS and Linux the DMG and the AppImage keep
  their convention and the client draws the same steps from the first one. No
  step's copy branches on the host. Plan 12 owns the list; plan 10 hands nothing
  across the boundary but one launch argument that is a hint for the window.
- **Runtime discovery lives in `hearthp`** and plan 01 slice 8 is cut, the
  settings page is called Providers and plan 02 owns its shape, onboarding is
  plan 12, and the transcript's marks are Remix line variants in their own
  authorable table.

## What the older documents say that the plans supersede

One line per statement that becomes false, with the plan whose build makes it
so. No amendment text is proposed anywhere, and no decision number is allocated
in either document. Both documents moved under `docs/archive/` on 2026-09-06, so
this list is a **record** of what a reader must not carry forward, and no slice
carries an editing chore for it.

### `docs/archive/PLATFORM.md`

| Section                                               | The statement that becomes false                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Plan                       |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| §1 (:32-33)                                           | "They do not pick models, quantizations or context sizes; they install one app and it works"                                                                                                                                                                                                                                                                                                                                                                                                                          | 01, 02                     |
| §1 (:84)                                              | The disclosure ladder's "An app-declared cloud provider: opt-in, marked in the model list and on every turn"                                                                                                                                                                                                                                                                                                                                                                                                          | 02                         |
| §1                                                    | "the two things we host — the device directory and the hash-pinned OAuth client document"                                                                                                                                                                                                                                                                                                                                                                                                                             | 07                         |
| §1                                                    | "Internal — do not communicate publicly, like the store and the platform ambition, until the SDK is published on purpose"                                                                                                                                                                                                                                                                                                                                                                                             | 07                         |
| §1 (:44)                                              | "Three programs, two downloads, and a headless install"                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 10                         |
| §2 rule 2 (:107-108)                                  | "unless a durable grant the user created covers it or the user has set the skip"                                                                                                                                                                                                                                                                                                                                                                                                                                      | 05                         |
| §2, the noun budget (:151)                            | "The noun budget is eleven" — Skip leaves it, and Provider joins as a twelfth                                                                                                                                                                                                                                                                                                                                                                                                                                         | 05, 02                     |
| §2 rule 13 (:142-146)                                 | "Four consumers render outside the Electron client: the installer, the api-served approval page, the server app's dashboard and `apps/landing`" — only one quarter becomes false: the landing's documentation pages render in Node at build time rather than in a browser. **The other three stand**: the custom installer is a `packages/ui` consumer, so that clause is restored rather than superseded, and the server app's dashboard is the Tauri shell, which is exactly a consumer outside the Electron client | 11                         |
| §2 rule 14 (:147-149)                                 | "`hearthp` binds no iroh listener before Slice 6, and none before a written threat model"                                                                                                                                                                                                                                                                                                                                                                                                                             | 03                         |
| §3 (:296, :355-356)                                   | "grants folders, binds connectors, sets the skip", and the authority log's "skip set"                                                                                                                                                                                                                                                                                                                                                                                                                                 | 05                         |
| §3.3 (:207-209)                                       | "On a local install the desktop client probes `hearthp.json`; … the installed `hearthp` is spawned and owned"                                                                                                                                                                                                                                                                                                                                                                                                         | 10                         |
| §3.3 (:215-216)                                       | The tray labels "Quit Hearthscale (platform)" and "Quit Hearthscale (inference)"                                                                                                                                                                                                                                                                                                                                                                                                                                      | 10                         |
| §3.3 (:227-230)                                       | "The desktop client updates the daemon it supervises. A headless install updates with `hearthscale update`"                                                                                                                                                                                                                                                                                                                                                                                                           | 10                         |
| §3.5 (:252-260, :266-268)                             | The three program folders, `--uninstall` as the uninstaller, per-program shortcuts, and "the three offerings are compositions assembled at release" — there are two. **Two clauses stand and are restored**: the family installer drawn from `packages/ui`, and the payload streamed with our own progress UI. The family reaches both Windows downloads (Q131): the client's and Hearthscale Server's, over one bootstrapper and two step lists                                                                      | 10                         |
| §3.5 (:271-276)                                       | The first-run bullet's ordered step list, and "The installer ends in first-run onboarding"                                                                                                                                                                                                                                                                                                                                                                                                                            | 12                         |
| §4.3 (:334, :336)                                     | "'connector' // subject: a connector id, with the slot"; the eight-capability list and `panel.place`'s subject                                                                                                                                                                                                                                                                                                                                                                                                        | 05, 06                     |
| §4.3                                                  | `POST /grant` taking a path and writing its own label                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 06                         |
| §4.4 (:364-399)                                       | The whole two-state-with-one-skip model: the opening, the ladder's step 6, the deny-list bullet, the skip paragraph and the record sentence                                                                                                                                                                                                                                                                                                                                                                           | 05                         |
| §4.5 (:429-432)                                       | The ask kinds, which name four that are never raised and omit `connector.use` and `terminal`; and the stale unattended sentence                                                                                                                                                                                                                                                                                                                                                                                       | 05, 06                     |
| §5.2 (:547)                                           | `consent.by: 'user' \| 'grant' \| 'skip' \| 'manifest'`; and the `assistant` and `compaction` entries carrying no `usage` and no `inference`                                                                                                                                                                                                                                                                                                                                                                          | 05, 02                     |
| §5.6 (:650-653)                                       | Artifacts going only to the session's `files/` and named only in the `tool_result` entry                                                                                                                                                                                                                                                                                                                                                                                                                              | 04                         |
| §6.3 (:756, :768, :769, :773)                         | The route table as the whole surface; the Inference row's three routes — `usage` is deleted because `/control/usage` never existed, `models` returns the merged catalogue, and `POST /inference/models/pull` joins the row as the one client-facing download route; the Account group as exactly four routes; "About 55 routes"                                                                                                                                                                                       | 01, 02, 03, 04, 06         |
| §6.3 (:793) and §12 (:896)                            | `GET /app/:id/ui/*` serving "`ui.js`, `ui.css`, `icon.svg` and `assets/**`", and the app folder listing's "`icon.svg` optional" — a manifest may name `icon.png` instead, and the route serves it                                                                                                                                                                                                                                                                                                                     | 08                         |
| §6.4 (:816)                                           | `model/residency` listed as a server-scope event with no `PlatformEvent` member behind it                                                                                                                                                                                                                                                                                                                                                                                                                             | 01                         |
| §7 (:882, :1854)                                      | "The second consumer is `examples/coding-app`: a coding app with a diff panel" — the diff panel is host-drawn                                                                                                                                                                                                                                                                                                                                                                                                         | 06                         |
| §7 (:1088, :1098) and §8 (:1588-1596, :1590)          | `a.tools.connector(slot, { include, max })`, which exists in no SDK; and the app-side narrowing order in the tool budget                                                                                                                                                                                                                                                                                                                                                                                              | 04, 07                     |
| §7.1 (:910-911)                                       | "installation and `hearthscale dev` are the only writers"                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 07                         |
| §7.2 (:923, :925, :927, :929, :943)                   | `icon` as a field that is merely "shown", and `contributes.main.icon` beside it; the `agent` row's `{ name, description? }`; `contributes.corePanels` as `('browser' \| 'files' \| 'preview')[]` — **plan 06 alone** supersedes that row, by deleting `'preview'` and adding `'diff'` and `'terminal'`; the `models`, `providers` manifest row; `schedules[].session` as two values                                                                                                                                   | 02, 04, 06, 07             |
| §7.3 (:1059)                                          | "Depth is capped at 1 and fan-out is small"                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 04                         |
| §7.6                                                  | `hearthscale pack` writing a per-file `sha256.json`                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 07                         |
| §7.9 (:1382)                                          | "Chat \| first-party app, shipped enabled; `bundled/chat`"; and the Scheduler row's authoring surface                                                                                                                                                                                                                                                                                                                                                                                                                 | 04, 07                     |
| §7.11 (:1502)                                         | A plugin "has no window of its own, never appears in the sidebar"; and "The first read of an authenticated origin asks once per origin"                                                                                                                                                                                                                                                                                                                                                                               | 05, 06                     |
| §8 (:1540, :1552, :1600, :1606-1610, :1616)           | "it asks unless the skip is set"; the two cards that survive the skip; the identity ladder without the device grant; "An inward tools-only MCP tier stays shelved"; "defaults live in an editable file"                                                                                                                                                                                                                                                                                                               | 02, 05, 07                 |
| §9 (:1621, :1699-1706)                                | "static binaries bundled so no apt install is asked of the user"; "unless the skip is set, which the settings page says beside the switch"; `sandbox: 'own'` stated without a level                                                                                                                                                                                                                                                                                                                                   | 05, 06                     |
| §10 (:1717, :1721, :1742, :1756, :1765, :1767, :1775) | "Apps reach models through `ctx.models` and nothing else"; one `InferenceProvider` per client; the effective context value as one number; app-declared cloud providers and their keys; the stable session key; "The core names a role and never an engine"; "Voice is a v0.5 capability"                                                                                                                                                                                                                              | 01, 02                     |
| §10                                                   | It says nothing about where the residency plan's memory arithmetic comes from, and it does not split `hearthd`'s HTTP surface into a contract plane and a local plane                                                                                                                                                                                                                                                                                                                                                 | 01                         |
| §11 (:1785, :1790-1792, :1812-1814, :1819-1822)       | "the download endpoints"; the Account card's two states; "The linking client moves from `hearthd/link.rs` into `hearthp`"; "It has never run against the deployed api"                                                                                                                                                                                                                                                                                                                                                | 03, 10                     |
| §12 (:1848, :1849, :1857, :1890, :1909, :2069)        | The `api/` tree line; `landing/` as the marketing site alone; `docs/` as two files; `bundled/chat`; the tree naming no `.github/`, no `Dockerfile`, no `tools/release/` and no `apps/installer`; "The trademark check … is due before `@hearthscale/app` is published"                                                                                                                                                                                                                                                | 04, 07, 10, 11             |
| §13 (:1953-1955, :1973-1993, :2029)                   | "the sandbox, Windows only"; the account routes as not built; the iroh surfaces as turned off; `<data>/inference.json`; `sessions.spawn` and `find` as unimplemented; "the skip in `trust.json`"; the inference plane's build record                                                                                                                                                                                                                                                                                  | 01, 03, 04, 05, 06, 07, 10 |
| §14 (:2171, :2174, :2183, :2191, :2198)               | The trademark check as open; "Reference machines and tier-bundle contents; the router taxonomy"; "The server app's UI stack (Tauri today)", which closes as **Tauri, decided** (2026-09-06) — plan 01 owns that line and no other plan claims it; "The Windows code-signing certificate"; "The domain: registry lock and CAA". §14's "design pass for the installer and the onboarding flow" is **not** superseded — it is open work, and 12-1 is where Simon does it                                                 | 01, 02, 03, 07, 10         |
| §15                                                   | Not amended, and stated because of it: §15 records nothing about the SPA fallback, `express.static` or the landing's serving path, so the 404 rule and the one-client-side-route rule are stated in plan 11 instead                                                                                                                                                                                                                                                                                                   | 11                         |
| §16 (:2151)                                           | "send mail → a card, unless the skip is set"                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | 05                         |
| §17 (:2323-2326)                                      | "Not adopted: approvals are two-state with one skip"; the scheduler as core-only; the per-file `sha256.json`                                                                                                                                                                                                                                                                                                                                                                                                          | 05, 07                     |

### `docs/archive/DESKTOP.md`

| Where              | The statement that becomes false                                                                                                                                                                   | Plan           |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| :24-28, :325       | "the sections **Settings**, **Apps** and **Plugins**"; the Settings run ending at Schedules                                                                                                        | 08             |
| :31-33             | "a connector's own page is `Settings / Connectors / <id>`" as the one two-level trail                                                                                                              | 08             |
| :114-124 (D11)     | "A manifest may name `recommends` — a hint the page offers, carrying no behaviour"; "that click is the consent, so there is no bind card"; "revoking its permissions leaves its attachments alone" | 05, 07         |
| :131 (D12)         | "The global skip toggle stays above the groups; each app's skip is in its group"                                                                                                                   | 05             |
| :139-146 (D14)     | The colourway folder's three required files; "Full themes … are undecided and stay in SOMEDAY.md"                                                                                                  | 09             |
| :152               | "`localStorage` holds only one window's view state" — the right panel's tabs per session join it                                                                                                   | 06             |
| :163-167 (D17)     | The composer `+` menu's two paths to a file; the microphone button                                                                                                                                 | 01, 04         |
| :169-171 (D18)     | Revoke "drops connector bindings as well as grants and roots"                                                                                                                                      | 07             |
| :245               | "The `Providers` page stays read-only"                                                                                                                                                             | 02, 03, 08     |
| :270, :287-295     | The drop-in icon role list of 60 names, ending at "globe"                                                                                                                                          | 06, 08, 09, 10 |
| :306 (Slice 6)     | "A theme brings its icons and fonts by dropping such folders in on install"                                                                                                                        | 09             |
| :312-313 (Slice 2) | "The three General rows … stay as `comingSoon` rows with no state and no write"                                                                                                                    | 10             |
| :374-390, :451     | The Permissions page's "three without a minting path"; the global skip toggle; the per-app skip toggle and the folding sub-lists                                                                   | 04, 05, 06     |
| :493-494           | "there is no gold focus ring in the shell", and its pointer at `theme.css:575-578`, which is now the spinner keyframes                                                                             | 09             |
| :571-572           | "A full theme editor over the whole palette is part of the undecided theme system"                                                                                                                 | 09             |
| :614-616           | "The transcript's marks come from Lucide (ISC) through `ChatIcon` … 16 px at a 1.8 stroke"                                                                                                         | 04, 09         |
| :972-973, :976     | The not-built rows for full themes and a theme editor, and project memory                                                                                                                          | 03, 09         |

### `docs/SOMEDAY.md`

| Entry                                                | What changes                                                                                                                                                                                            | Plan |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| An automatic approval classifier (:25-30)            | Both halves are false: approvals are not two-state with one skip, and the classifier ships as the Auto level                                                                                            | 05   |
| Apps callable over MCP — the inbound server (:85-93) | Its trigger's store half has fired; it stays deferred on the stability decision alone                                                                                                                   | 07   |
| Themes (:112-125)                                    | Its trigger has fired, and five statements inside it are false                                                                                                                                          | 09   |
| The store (:157-163)                                 | Submission by pull request, automated checks and human review — none of the four survives                                                                                                               | 07   |
| The landing site's outstanding work (:165-167)       | Only the dead link is discharged, in 11-1. The real copy is not written by any plan: it grows into a whole-site redesign Simon does after the build, and self-hosted fonts and the `www` redirect stand | 11   |
| Detecting and tunnelling existing runtimes (:183)    | Detection ships in 02-4; tunnelling was never the design                                                                                                                                                | 02   |
| Release engineering (:188-190)                       | CI is built as two workflows and payload hosting is the public releases repository. The family installer's design pass is **not** deferred: it is 10-6's program and 12-1's design                      | 10   |
| Inference                                            | "Owned by the inference project when it resumes" is false, and MLX's trigger gains a sharper test with a named reference set                                                                            | 01   |

### `AGENTS.md`

- Line 112: "`landing/` hearthscale.com — the marketing site." The landing
  also carries the user documentation, its markdown sources and twins,
  `llms.txt`, `llms-full.txt` and `app.schema.json` — **11**
- "There are **no CI workflows**." Two exist after plan 10: `release.yml` builds,
  signs and publishes releases, and `deploy.yml` deploys the api and the site.
  Neither runs tests — **10**
- Lines 147-149: "**Two workspaces.** pnpm covers `apps/*`,
  `apps/inference/shell/ui`, `packages/*` and `tools/*`. `apps/inference` is a
  **separate Cargo workspace**." There are **three**: 10-6 adds `apps/installer`
  as its own Cargo workspace and `apps/installer/ui` to `pnpm-workspace.yaml`, and
  amends these lines in the same slice — **10**
- The icon rule names one table and says a mark is "never drawn by hand". There
  are **two** tables, both Remix-backed and separately authorable, and the rule
  gains **two named exceptions**: the four caption and window rectangles in
  `shell-icons.tsx`, which must stroke a whole device pixel, and the landing's
  own 20×20 stroked `icons.tsx` — **09**
- The "three documents are canon" rule, and with it the sentence that the
  pre-launch plan only proposes until a slice writes its changes back. Under Q98
  the plans stand on their own, allocate no decision number, and each ends in a
  list of what it supersedes, so nothing is written back into any older document
  and the old rule would have left `docs/launch/` never decided. It was rewritten
  on 2026-09-06 with the archive: `AGENTS.md:15-22` and its Conventions bullet
  (`:210-217`), and `CLAUDE.md:56-62`, now name `docs/launch/` as the plan of
  record and say that a decision in no plan is not decided — **Q98 and Q121,
  executed**

## Deferred

The union of the plans' deferred items, with the trigger that brings each back.
Nothing here is scheduled; an item cannot be both in a build order and deferred.

### 01 — inference

| Item                                                                                                              | Trigger                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Voice dictation, and the transcription engine it needs                                                            | Simon asking for voice. The design is written; the engine choice is a listening test on twenty of his own recordings, and the winner is one row in `engines.json`, one line in the extension rule and one role        |
| Speech output and hands-free conversation                                                                         | Dictation shipped, and a hardware tier that answers inside the conversational budget. Kokoro-82M on sherpa-onnx is the pair, and a semantic turn detector a third resident model                                      |
| MLX on Apple silicon                                                                                              | A measured win over llama.cpp's Metal backend on a Mac in the reference set, prefill included; a Rust binding over `mlx-c` is the only acceptable route                                                               |
| macOS x64 and Linux arm64                                                                                         | A user who asks on hardware we can verify on                                                                                                                                                                          |
| Speculative decoding and RoPE overrides                                                                           | A bundle model with MTP heads, or a measured 1.5× on the reference machine                                                                                                                                            |
| Video generation                                                                                                  | A reference machine that renders five seconds in under two minutes, plus a queued job surface                                                                                                                         |
| Multiple loaded instances of one model                                                                            | Two consumers needing different load configs for the same weights                                                                                                                                                     |
| Embeddings as a capability, and `POST /v1/embeddings`                                                             | The first memory work                                                                                                                                                                                                 |
| A Hearthscale cloud row among the enable card's candidates, for the machine that cannot run the capability itself | Pricing decided, and plan 03's account able to mint a key. The candidates are catalogue rows already, so a hosted row costs one more row in the merged catalogue and no new surface; the endpoint itself is plan 02's |
| A datacenter engine (vLLM, SGLang)                                                                                | The enterprise GPU-server shape, a different product                                                                                                                                                                  |
| `model.yaml` adoption                                                                                             | The LM Studio catalogue becoming worth consuming, and the spec leaving Draft                                                                                                                                          |
| Per-app _load settings_ for a model                                                                               | Two apps that disagree about how one model is loaded. Which model an app uses is decided and not deferred: the app declares a requirement, the resolver picks a row, and the app's settings page holds the choice     |
| Parakeet for transcription                                                                                        | A decision that CC-BY-4.0 attribution in an about screen is acceptable                                                                                                                                                |
| A global voice keyboard                                                                                           | A decision that Hearthscale wants a surface outside its own window                                                                                                                                                    |
| Serving the engine on the local network                                                                           | **Never**, as an open bind; the remote path is iroh with pairing                                                                                                                                                      |

### 02 — cloud and the picker

| Item                                                                | Trigger                                                                                                                                                                                              |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The Claude subscription as a provider                               | Simon accepts Anthropic's Commercial Terms of Service — a signature, not an engineering step                                                                                                         |
| A first-party Hearthscale cloud endpoint                            | Pricing decided, and plan 03's account able to mint a key. The enable card is where it would be offered: an app whose requirement no row meets already draws the candidate rows the matcher returned |
| Per-model options (reasoning effort, service tier, thinking budget) | A user asks for a reasoning level, or a shipped default is visibly wrong                                                                                                                             |
| Refreshing the maintained model table from a URL                    | The table visibly going stale between releases — and it means phoning home                                                                                                                           |
| Multiple accounts per subscription provider                         | A user with two accounts asks, accepting that we then own a credential directory                                                                                                                     |
| Non-chat model kinds beyond image                                   | The first app that declares the kind                                                                                                                                                                 |
| Anthropic as a plain API key                                        | A user with an Anthropic key and no subscription asks; OpenAI's own API is already an `openai-compatible` record                                                                                     |
| Load settings for a runtime that is not ours                        | A user asks Hearthscale to set a context length or an offload on their own Ollama or LM Studio install, accepting that 02-4's read-only reading ends there                                           |
| The router as an app                                                | An author who wants to classify turns differently than the core's role defaults do. `sessions.spawn` is not the trigger — 04-8 ships it                                                              |

### 03 — account and pairing

| Item                                                          | Trigger                                                                         |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Apple and email sign-in                                       | Post-launch, when Simon wants them                                              |
| Paid plans, entitlements, seats and billing                   | Pricing and the legal terms being decided                                       |
| Signed directory reads                                        | A leaked device token, or the first hardening pass on the api                   |
| Linked-device expiry, and pruning a row from another computer | A user reporting a device list they cannot explain                              |
| `hearthd`'s secrets in the OS keychain                        | A hardening pass that also answers what a `hearthd` with no Secret Service does |
| Our own iroh relays and DNS origin                            | The privacy statement being written, or a relay rate limit reached              |
| Pairing a second desktop as a remote surface                  | A second machine that must drive this platform                                  |
| The directory offering a pairing ticket                       | Remote surfaces shipping                                                        |
| `GET /surface/pair` and the surface list                      | The remote-surface plan                                                         |
| An operator console over other people's accounts              | A support case that cannot be answered without it                               |
| Cross-machine verification of the remote engine               | A second machine or a GPU box                                                   |
| Persisting a link in flight across a restart                  | A second api replica, or a deploy that interrupts real users                    |
| An account avatar or an account page                          | A decision that the product needs more than a name                              |

### 04 — Ash and the harness

| Item                                                | Trigger                                                                                                                                                                                           |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An artifact calling the model                       | A log record shaped like a turn to put the call in, and an artifact that cannot work without asking                                                                                               |
| `render_chart` as a validated tool                  | Fenced specs failing often enough to annoy                                                                                                                                                        |
| A named harness-level enum                          | The measured numbers stop explaining a dropped connector to the person reading them                                                                                                               |
| A smaller tool set for a cloud model                | The first report that a cloud turn read a file the person did not expect                                                                                                                          |
| `@` outside the workspace, and `@` on folders       | The same file asked for from outside three times in a week                                                                                                                                        |
| Built-in slash commands (`/model`, `/plan`)         | A second thing worth a command                                                                                                                                                                    |
| Permanent nesting of child sessions                 | A person loses a live child when its parent is not the selected row                                                                                                                               |
| A settings control over the artifact budget         | A person who needs a ceiling other than the shipped one. 04-7 enforces both ceilings                                                                                                              |
| `ctx.files.read`                                    | Typed in the SDK, built by no host, needed by nothing here. `ctx.models` is not deferred beside it: it is deleted, because an app declares a requirement and never reaches a model outside a turn |
| Removing `packages/harness` and `packages/protocol` | Housekeeping in whichever slice next touches `packages/`                                                                                                                                          |

### 05 — permissions

| Item                                                 | Trigger                                                                                                        |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| A per-session permission level                       | A task that needs a different level for one conversation, often enough to be named                             |
| Durable grants for sandbox path approvals            | A user at Manual approving the same path on more than a few days                                               |
| A judge rule table as wide as Bionic's               | A measured share of commands reaching the reviewer large enough to make a turn feel slow                       |
| A per-tool "always allow"                            | A shipped app tool declared `outbound` that asks on every call                                                 |
| A better browser-profile measurement than `httpOnly` | A site Simon is signed into that the agent reads without ever having asked                                     |
| Whether a listing may draw thumbnails                | A user who asks to see pictures in a file listing, at which point the listing needs a read decision of its own |
| A level shown per turn in the transcript             | A user asking "why did that run without asking?"                                                               |

### 06 — workspace surfaces

| Item                                                                                                                                               | Trigger                                                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Syntax highlighting in the diff                                                                                                                    | The transcript's fences get an engine; both land together                                                                                                                     |
| Split view, word wrap, ignore-whitespace, word-level highlighting                                                                                  | A review too long to read unified                                                                                                                                             |
| A code editor in the panel                                                                                                                         | **Never** by this plan; revisit only if a user must fix a line by hand mid-review                                                                                             |
| Diffing a session workspace that is not a repository, and inline per-call diffs                                                                    | The core recording before-and-after for `edit` and `write`                                                                                                                    |
| A pull-request surface of any kind: the panel, the plugin that would draw it, its agent tools, PR writes, and hosts other than GitHub              | A user asks to review pull requests inside the product. GitHub is served meanwhile by plan 07's seeded `github` MCP connector, which a user enables with everything it offers |
| `contributes.settings`: the typed field union, its renderer in the canon slot between About and Permissions, and a route that writes an app secret | The first app that declares the field — canon's own trigger, and no app any plan builds declares it                                                                           |
| Terminal splits, several terminals per tab, labels from the subprocess                                                                             | Two or more terminals open at once as normal use                                                                                                                              |
| A terminal that survives a platform restart                                                                                                        | The platform running as its own program                                                                                                                                       |
| A workspace file index for `@file` candidates                                                                                                      | A directory walk making the completion menu lag a keystroke                                                                                                                   |
| An app feeding the core diff panel: the third `open` form `{ patch }`, a second `DiffSource` member naming an app call, and the calling-app stamp  | An app that holds a patch a user wants to read; one narrow verb beats a general one, so an app opening arbitrary panels stays out with it                                     |
| Sandboxing the terminal                                                                                                                            | A fence that can start the machine's own shell on **all three** platforms; Windows cannot today                                                                               |
| Two surfaces on one terminal                                                                                                                       | A second paired surface, and a user who asks                                                                                                                                  |
| A surface listing running terminals                                                                                                                | A surface that draws the list; the route arrives with it                                                                                                                      |

### 07 — marketplace and connectors

| Item                                                                                             | Trigger                                                                                                        |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Slack as a shipped default                                                                       | A Slack Marketplace listing, a confidential client, a hosted token exchange and a fixed scope subset           |
| A Hearthscale-hosted model row on the enable card, for a machine that meets no local requirement | Pricing decided; the card already draws whatever rows the matcher offers, so a hosted row needs no new surface |
| The hosted Client ID Metadata Document                                                           | The first connector whose server advertises `client_id_metadata_document_supported`                            |
| A bundled stdio MCP server, and Node on the connector PATH                                       | A connector worth having that has no remote endpoint                                                           |
| Extra registry URLs                                                                              | Someone outside Hearthscale wanting a catalogue of their own                                                   |
| Signing the registry file or any artifact                                                        | The catalogue moving off an origin we control                                                                  |
| Download counts, "popular", "trending"                                                           | **Never**, while "No telemetry, ever" stands                                                                   |
| Ratings and reviews                                                                              | **Never** at this scale — they need identity, moderation and abuse handling                                    |
| Paid apps, a `price` field, an install-time licence gate                                         | Pricing decided                                                                                                |
| A remote kill switch for a de-listed app                                                         | A policy incident a warning line cannot answer                                                                 |
| `hearthscale publish`                                                                            | The first author who reports that attaching the zip by hand was the step they got wrong                        |
| `find_tools` deferred loading                                                                    | A curated local model that searches tools well                                                                 |
| A connector directory from `registry.modelcontextprotocol.io`                                    | More entries than one person can curate                                                                        |
| Non-time triggers (file watchers, webhooks)                                                      | An app that needs one                                                                                          |
| Authoring a schedule in settings                                                                 | **Never** — the user lists and revokes, never authors                                                          |
| A per-entry version history in the registry                                                      | A supported major older than the current one                                                                   |
| A progress bar in `packages/ui`                                                                  | A second surface that needs one                                                                                |
| Dynamic client registration verified against a real server                                       | A public MCP server that advertises `registration_endpoint`                                                    |
| A code scan and an OSV check on submissions                                                      | A bundle rule that allows an import beyond `@hearthscale/app` and Node core                                    |
| A review queue, a reviewed badge, any turnaround promise                                         | A person to staff it                                                                                           |
| Namespacing an app id by its publisher                                                           | A squatted id that matters                                                                                     |
| A crawler over a GitHub topic, or any GitHub API call from a user's machine                      | **Never**; Search caps at 1,000 results and sees no private repository                                         |

_2026-09-19:_ the rows on download counts, paid apps, the code scan and the
review queue are restated in plan 13's own Deferred table, which wins.

### 13 — the marketplace

| Item                                                         | Trigger                                                               |
| ------------------------------------------------------------ | --------------------------------------------------------------------- |
| Hearthscale gating a paid app's run; any price on a listing  | Pricing decided                                                       |
| A webhook in place of the five-minute poll                   | The poll's cadence binding                                            |
| An upload endpoint for a publisher with no GitHub repository | A publisher who asks                                                  |
| Sorting by GitHub's download count                           | The catalogue outgrowing name order; GitHub's asset carries the count |
| Ratings and reviews                                          | **Never** at this scale                                               |
| A reviewed badge, a review queue, a turnaround               | A person to staff it                                                  |
| An OSV check of a verified-source entry's lockfile           | The first verified-source entry                                       |
| A per-entry version history                                  | A supported major older than the current one                          |
| Transfer of an entry; contributors on a listing              | The first request                                                     |
| A remote kill switch                                         | A policy incident the "No longer listed" line cannot answer           |
| Namespacing an id by its publisher                           | A squatted id that matters                                            |
| Editorial collections beyond `featured`                      | The catalogue holding more than one screen                            |

### 08 — settings and polish

| Item                                                                          | Trigger                                                                                                                                                                                              |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chip metrics in `em`                                                          | The shell's type scale becomes tokens                                                                                                                                                                |
| `@file` tagging inside the prompt text                                        | Plan 04 decides a composer trigger menu                                                                                                                                                              |
| Drag a file onto the composer                                                 | Simon asks, or the files panel gains a drag source                                                                                                                                                   |
| Pasting a picture into the composer                                           | The first time an image lands in the clipboard and the composer ignores it                                                                                                                           |
| A draft and its attachment list surviving a restart                           | The first time a lost draft costs real work                                                                                                                                                          |
| A picture for an attachment on Linux                                          | A Linux user asks, and the freedesktop thumbnail cache proves worth reading                                                                                                                          |
| Removing the duplicated `236`/`60` widths                                     | The sidebar width changes                                                                                                                                                                            |
| Lifting the 2 s connector poll out of the per-app page                        | Whichever plan owns the client's idle budget                                                                                                                                                         |
| Making the General page's remaining two rows do something                     | A plan claims Launch at startup and Start minimized                                                                                                                                                  |
| Group labels in the collapsed rail                                            | **Nothing** — a 60 px rail cannot carry a word                                                                                                                                                       |
| Splitting `plugin`/`connectors` off `PlugGlyph`, and `app` off `PackageGlyph` | The marketplace fills with apps carrying their own icons, so the role mark becomes the exception and a second mark reads right beside it                                                             |
| An account surface in the client                                              | Plan 12 designs the account step; if a page follows it joins General                                                                                                                                 |
| Offering a hosted Hearthscale model where the machine can run none            | Pricing decided — the same trigger plan 02's Deferred carries. The offers are the rows the matching answers, so a hosted row joins them as data and the surface that would carry it is already built |

### 09 — design system and themes

| Item                                                                      | Trigger                                                                        |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Theme-declared settings                                                   | A theme wants two variants and would otherwise ship twice                      |
| A snippets folder and a fourth cascade layer                              | A user asks to change one thing and a whole theme is the wrong unit            |
| A theme gallery, submission and in-app install                            | A theme written outside the project exists                                     |
| A theme's CSS reaching an app realm                                       | The first app with its own main view ships                                     |
| An app supplying a transcript mark as a drawing rather than naming a role | The transcript is rendered in a document that does not hold the platform token |
| `preview.png` gallery images                                              | The gallery                                                                    |
| Merging the `.hs-app` and `.hs-shell` vocabularies                        | A landing design pass, which no plan in this set owns                          |
| Icon size and stroke tokens                                               | An icon set whose marks read wrong at 16 px                                    |
| Contrast and density controls                                             | The accessibility pass                                                         |
| Interface size as a token scale instead of page zoom                      | A realm that must not scale with the shell                                     |
| An in-app theme editor                                                    | **Never** — a theme is a folder a person writes                                |
| Restyling the landing through a theme                                     | A landing design pass                                                          |

Density is decided against as a token group rather than deferred: the resting
padding, gap, height and min-height of a themed `hs-*` class move out of the
style prop in 09-4, and a theme reaches them through the class.

### 10 — distribution and performance

| Item                                                                                                             | Trigger                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A second release channel (Nightly)                                                                               | Someone other than Simon running pre-release builds                                                                                                                                                                         |
| macOS x64 and Linux arm64                                                                                        | A user on either, and an engine table row for it                                                                                                                                                                            |
| `deb`, `rpm`, `flatpak` and `snap` Linux targets                                                                 | A distribution relationship worth the packaging it costs                                                                                                                                                                    |
| The headless install and `hearthscale update`                                                                    | A machine with no screen that must serve                                                                                                                                                                                    |
| Splitting `hearthp` into its own process                                                                         | The headless install, or a platform crash that takes the window with it                                                                                                                                                     |
| The iroh accept listener, §6.5 pairing and paired remote surfaces                                                | Plan 03's successor and a second machine. The dial half ships: `@number0/iroh`, its N-API binary and `iroh-endpoint.cjs` are in the payload                                                                                 |
| An in-app updater for Hearthscale Server — Tauri's own, with the second signing key and second manifest it needs | A server on a machine its user does not sit at, which needs pairing first. `electron-updater` does not reach a Tauri program; until then, running the current installer over it is the update, and `/docs/install/` says so |
| Evicting an idle app-host fork                                                                                   | Scenario 6 pricing a host high enough that three idle apps matter                                                                                                                                                           |
| Release notes rendered in the app                                                                                | A release whose changes someone other than Simon must read                                                                                                                                                                  |
| Staged rollouts                                                                                                  | More installs than can be watched by hand                                                                                                                                                                                   |
| A resource panel; a Rust `sysinfo` sampler                                                                       | A support question `hearthscale doctor` cannot answer                                                                                                                                                                       |
| React Compiler; transcript virtualisation; `content-visibility`                                                  | Slice 1 and 3 numbers naming renderer CPU or Blink memory as the limit                                                                                                                                                      |
| Realms at `sandbox: true`                                                                                        | A per-realm floor high enough to pay for losing ESM preloads                                                                                                                                                                |
| The browser panel on `WebContentsView`                                                                           | Electron announcing a removal date for `<webview>`                                                                                                                                                                          |
| Discarding idle browser tabs                                                                                     | Scenario 3 showing tab count as the dominant term                                                                                                                                                                           |
| The installer running a second time as a repair path                                                             | A repair that reinstalling the package over the top cannot serve. It is a first-install program, run once per machine                                                                                                       |
| A crash reporter                                                                                                 | **Never** — no telemetry and no crash reporter                                                                                                                                                                              |

### 11 — documentation

| Item                                                                                                                                            | Trigger                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The site's copy pass — the hero, the steps, the FAQ, the Pricing section, the footer's contact line, and the Docs entry in the marketing header | The build is done and Simon redesigns the site, in design and in content. The documentation tree and the download URL are what the origin owes the launch; the marketing words are not |
| Search across the documentation, and a Pagefind index                                                                                           | About thirty pages                                                                                                                                                                     |
| A help popover and a `help.open` keybinding                                                                                                     | The same thirty pages                                                                                                                                                                  |
| A "Copy Markdown" button                                                                                                                        | The deferred search lands, which is the page's first script anyway                                                                                                                     |
| An offline copy of the documentation                                                                                                            | The installer exists and a support answer needs a page the reader could not reach                                                                                                      |
| An in-app markdown viewer                                                                                                                       | The offline copy lands                                                                                                                                                                 |
| A markdown twin for anything outside `/docs/`                                                                                                   | **Never** for `/legal/` — legal copy publishes in one representation only                                                                                                              |
| A `?` on `connectors`/`install`                                                                                                                 | **Never** in its present shape — the row has no label                                                                                                                                  |
| A `?` on a section heading                                                                                                                      | **Never**, while section headings carry no marks                                                                                                                                       |
| Documentation versioning                                                                                                                        | Two supported client majors at once                                                                                                                                                    |
| A second language                                                                                                                               | A market decision; the URL shape is reserved now                                                                                                                                       |
| Developer documentation and `docs.hearthscale.com`                                                                                              | The SDK is published on purpose                                                                                                                                                        |
| A public documentation repository and community contributions                                                                                   | The repository becomes public                                                                                                                                                          |
| Screenshots and recordings                                                                                                                      | The UI stops moving                                                                                                                                                                    |
| A "Report a problem" route inside the client                                                                                                    | The feedback entry gets its server, its public list and its moderation answer                                                                                                          |
| Legal copy under `/legal/`                                                                                                                      | Simon writes it; the namespace is reserved now                                                                                                                                         |
| A roadmap page                                                                                                                                  | The site redesign has a roadmap worth reading; it returns as a marketing page with content in it, not as chrome                                                                        |
| Analytics of any kind                                                                                                                           | **Never**, unless a decision reverses "no telemetry, ever"                                                                                                                             |

### 12 — onboarding

| Item                                                           | Trigger                                                                                                                                                                                                                               |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A product tour — coach marks, tooltips over a live UI, a video | A first-run drop-off Simon can see: a user who finishes the flow and sends no message                                                                                                                                                 |
| A downloader `.app` on macOS                                   | A macOS install the client's first window cannot explain. It would draw the first steps the way the Windows bootstrapper does, and double the Developer ID signing, notarisation and stapling surface for an install that is one drag |
| Importing non-credential data from another AI app              | A documented, supported export from a product a real user is leaving. Credentials are never imported                                                                                                                                  |
| Restoring a profile from another machine                       | The export and import of a data root existing                                                                                                                                                                                         |
| Any measurement of the flow                                    | **None.** A funnel would be the first telemetry in the product                                                                                                                                                                        |
| A per-app first-run flow                                       | A shipped app whose enable card cannot state what it needs — at which point the card is what is wrong                                                                                                                                 |
