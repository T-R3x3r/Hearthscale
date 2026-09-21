# Working in this repo

For humans and coding agents. Read this before making changes.

## Where you are

Branch **`main`** carries the product. It is the solo rebuild that ran on
`feat/greenfield` from 2026-08-16, fast-forwarded into `main` on 2026-09-14 with
the launch plan in `docs/launch/` partly built; nothing of the earlier product
remains. Work continues on `main`, and the slices `docs/launch/NOT-BUILT.md`
lists are built against the real host.

There are **two workflows**: `.github/workflows/deploy.yml`, which ships the
site and the api only when it is dispatched by hand — a push to `main` deploys
nothing — and `.github/workflows/release.yml`, which a `v*.*.*` tag runs to
build, sign and publish a release. **Both run no tests.** Nothing is checked
automatically — run the commands below yourself.

**The plan of record is [`docs/launch/`](docs/launch/).** Its `README.md` is the
build order, `01-…` to `13-…` are the category plans, `OPEN-QUESTIONS.md`
records every decision with its date, and `NOT-BUILT.md` is the register of what
was not built, not built as the plan wrote it, or not verified.
[`docs/SOMEDAY.md`](docs/SOMEDAY.md) holds
deferred ideas with the trigger that would move each into a plan.
[`docs/archive/`](docs/archive/) holds `PLATFORM.md` and `DESKTOP.md`, the plans
this one replaced on 2026-09-06; each launch plan ends with the list of their
statements it supersedes, and nothing in the archive binds a slice. A plan
decides by title inside its own file, and a decision that is in no plan is not decided. Nothing else in `docs/` exists. The
design vocabulary's source of truth is [`.design-sync/`](.design-sync/);
[`packages/ui`](packages/ui/src) implements it.

## Code principles

These are hard rules. They bind architecture, not just style. When a plan
conflicts with one of them, change the plan.

### 1. Comments describe the code, and nothing else

Every comment must stand alone. Never refer to the conversation, the request,
a review, or the change history — no "as discussed", "per the user", "new
behavior", "previously", "no longer", "used to", "for now". A reader who sees
only the file, with no knowledge of any chat, must fully understand the
comment.

Keep comments to an absolute minimum. A comment states a constraint the code
cannot show. It is never an excuse for a shortcut or a workaround.

### 2. No dead code

No unused exports, unreachable branches, orphaned files, commented-out blocks,
or code left stranded by another change. No stubs for capabilities nothing
calls. The codebase stays clean and well organized. If you change something,
remove what your change made pointless.

### 3. No backwards compatibility, no graceful fallbacks

Anything that no longer matches the main idea gets **deleted and replaced**.
No compatibility shims, no aliases kept so old callers keep compiling, no
migration code for old on-disk formats, no fallback branch that keeps an old
design alive, no invented default that hides a missing input.

Ordinary runtime error handling is not a fallback. Handling an unreachable
host or an unparseable file is correct; keeping a superseded design working
beside its replacement is not.

The `packages/contract` boundary follows this too. It is versioned and it
breaks **loudly**: a peer on an older major is told so in the handshake and
must fail visibly. Required fields are never added to existing messages. Do
not add capability negotiation or optional-field gates to accommodate a peer
nobody is running.

### 4. No programmatic tests

Do not write unit, integration, or browser tests for anything in this rebuild.
Verification is done by hand, on the real machine, through the real UI. The
vitest suites still present in `apps/api` and `packages/db` are frozen
pre-greenfield code — do not extend them, and do not add runners anywhere
else. Tools a person runs (`hearthscale fsck`, the release scripts under
`tools/release`) are not tests.

### 5. And the rest

- Choose the simplest implementation that fully meets the current requirement.
  Avoid speculative abstraction, configuration, and indirection.
- Grow the system in layers. Start from the smallest version that works end to
  end, then add each capability on top of a product that already works. Never
  trade a working product for unfinished complexity.
- Keep components modular and concerns clearly separated.
- Lean on the dependencies already in the project before writing your own
  implementation or adding a package. Do not assume a library lacks a
  capability without checking its documentation and types.
- Prefer an established, well-maintained library when it reduces overall
  complexity. Do not reimplement common functionality without a clear reason.
- Make architectural decisions for the long term. Do not accept a stopgap that
  only works for now and is meant to be replaced later. Do not defer a
  foundational seam behind a trigger; build it properly the first time.

## Layout

```
apps/
  desktop/     The Electron client. It attaches to a running platform through
               the discovery file, otherwise starts it in-process. One realm
               (WebContentsView) per app draws that app's UI.
  hearthp/     The `hearthscale` CLI: dev, pack, publish, doctor, logs, pair,
               unpair, account, connector login, sandbox, fsck.
  inference/   The Rust inference client — its own Cargo workspace.
    hearthd/     The daemon: engine supervision, models, iroh, the contract.
    shell/       The Tauri shell (tray, dashboard); shell/ui is the one pnpm member inside.
  installer/   The Windows bootstrapper — its own Cargo workspace. The Tauri
               window a user downloads: it reads the release manifest,
               downloads the package behind it, runs it silently and hands
               over to what it installed. `ui` is the one pnpm member inside.
  api/         Express — the cloud service: sign-in and the account (Better
               Auth, email codes, the social providers), the device directory
               and the link approval page, the Marketplace's registry, scan,
               verified builds and catalogue, the enterprise and feedback
               inboxes, and the site itself from `FRONTEND_DIST` with the
               store's pages rendered live. Deployed to Lightsail by
               `deploy.yml` when it is dispatched.
  landing/     hearthscale.com — the site: one React page on the design
               system, rendered to HTML at build time with its Markdown
               mirror, sitemap, robots and llms files beside it, and served
               by the api from `FRONTEND_DIST`; the Marketplace's pages are
               the api's, rendered on request from the catalogue. The
               documentation is the
               Markdown under `landing/docs/`: a root folder per
               documentation (`meta.json` with `root: true`), a file a page,
               a folder a group, `meta.json` the order (Fumadocs'
               conventions; the header of `landing/vite-docs.ts` spells them
               out), and the blocks a page may write are listed at the top
               of `packages/ui/src/docs/DocsMarkdown.tsx`. Icons are the
               names in `packages/ui/src/docs/icons.tsx`. Pages are dated
               from git by `landing/scripts/docs-dates.mjs`, which the site
               build runs first.
packages/
  ui/          @hearthscale/ui — the design system: theme + components. The
               platform serves its build into every app realm at GET /ui/*.
  contract/    The shared contracts: inference (generation, control), the
               session-API vocabulary (PLATFORM_API, principals, grants, asks,
               events), the app manifest, and the Marketplace's entries.
  agent/       @hearthscale/agent — the engine: the loop, the session store,
               compaction, the core tools. No listener, no consent decisions.
  platform/    @hearthscale/platform — identity, grants, the consent broker,
               the session API, the app supervisor and its forked host
               (host/app-host.cjs), the boot sequence (lock, keychain token,
               discovery file).
  app-sdk/     @hearthscale/app — the app contract: the published types plus
               the runtime the host serves (defineApp, tool, p) and
               app.schema.json.
  db/          The Drizzle/Postgres layer behind apps/api.
bundled/       First-party apps installed into <data>/apps at boot.
  browser/     The first-party browser app: publishes the `browser`
               connector other apps bind; its tools drive the shell's Chromium.
  schedules/   The Schedules app: its page (ui/, React on the design system,
               built to ui.js and ui.css) lists and writes every app's
               schedules under scheduler.all, and its published `schedules`
               connector is the tools an agent authors one with.
examples/
  coding-app/  The reference third-party app: own tools, per-session memory,
               and the core panels it places through contributes.corePanels.
               It draws no UI of its own.
tools/
  create-hearthscale-app/
               The scaffolder: the smallest app that runs.
  release/     Packaging and release: the version stamp, the catalogue
               staging, the resources staging, the Windows package, the mock
               update server. No engine is packaged: the daemon fetches the
               release's pinned builds on its first boot.
docs/          launch/ (the plan of record and its research), SOMEDAY.md, and archive/ (PLATFORM.md and DESKTOP.md, replaced 2026-09-06). Nothing else.
web/brand/     Brand assets: the mark, the icon set, and the scripts that regenerate them.
infra/caddy/   The public router container for the site and the api.
.github/workflows/
               deploy.yml — a manual dispatch ships the site and the api;
               release.yml — a `v*.*.*` tag publishes a signed release.
.design-sync/  The design system's vocabulary and conventions — the source of truth.
```

**Three workspaces.** pnpm covers `apps/*`, `apps/inference/shell/ui`,
`apps/installer/ui`, `bundled/*/ui`, `packages/*` and `tools/*`. `apps/inference` and
`apps/installer` are **separate Cargo workspaces** that no pnpm command builds
or tests.

```
pnpm install
pnpm typecheck · pnpm lint · pnpm build · pnpm format
pnpm --filter @hearthscale/desktop dev      # the Electron app
pnpm --filter @hearthscale/platform serve   # the platform dev runner (scratch root, token `dev`)
pnpm --filter hearthp cli doctor            # the `hearthscale` CLI against the running daemon
```

For the Rust side, **always redirect the Cargo target directory** — the repo
lives in Dropbox, and Dropbox's file locks break builds in place:

```
cd apps/inference
CARGO_TARGET_DIR="$LOCALAPPDATA/hearthscale-target" cargo check --workspace
cd apps/installer
CARGO_TARGET_DIR="$LOCALAPPDATA/hearthscale-installer-target" cargo check
```

The installer's window can be worked on without installing anything: its
`preview` feature rehearses every step on a clock, and the window loads the
page from Vite so edits hot-reload. `pnpm --filter @hearthscale/installer-ui dev`
first, then in `apps/installer`:

```
TAURI_CONFIG='{"build":{"devUrl":"http://localhost:5173"}}' \
CARGO_TARGET_DIR="$LOCALAPPDATA/hearthscale-installer-target" cargo run --features preview
```

### What is currently red

- `hearthscale://prompt?text=…` is registered by packaged builds of the
  client and answered by the running one; no installed build has been
  checked with it yet, and the documentation's other Open targets (ChatGPT,
  Claude, Cursor) are untested links.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check` and
  `cargo check --workspace` are clean.

## What is decided

**Respect these. Do not re-open them; do not invent the rest.**

1. **The plan** — [`docs/launch/`](docs/launch/), decided 2026-09-06.
   Three programs (the desktop client, the `hearthp` platform daemon, the
   `hearthd` inference daemon), two downloads; apps as separate programs inside
   the platform; one kind of paired surface with full authority; silent reads
   and consented mutations with one skip; an append-only session log; MCP
   connectors installed once and authorized per app; a sandbox on all three
   platforms; the Marketplace as a catalogue of the publishers' own GitHub
   releases. Each plan ends with the list of the archived plans' statements it
   supersedes.
2. **Name** — **Hearthscale**, everywhere a user or a developer can see it.
   Only the two daemon binaries keep the `hearth` stem (`hearthd`, `hearthp`).
   Environment variables are `HEARTHSCALE_*`.
3. **Design** — every surface renders from [`packages/ui`](packages/ui/src),
   whose vocabulary is defined in [`.design-sync/`](.design-sync/). **Every UI
   element starts from that package.** Add reusable product UI there, never as
   a one-off in an app. The brand assets are in `web/brand/`. **Every interface and transcript icon
   comes from Remix Icon — https://remixicon.com/** (Apache-2.0) — through two
   role tables, `packages/ui/src/shell-icons.tsx` for the interface and
   `packages/ui/src/chat-icons.tsx` for the transcript's tool marks, where each
   glyph names its icon by its remixicon.com name; a new mark is picked there
   and named, never drawn by hand. Two exceptions are named (plan 09): the four
   caption and window rectangles in `shell-icons.tsx`, which must stroke a whole
   device pixel, and the vendor brand marks of `BrandMark`, which uses LobeHub
   and Simple Icons (decided 2026-09-10).
4. **Inference and action are separate concerns**: providing a model never
   makes a device's filesystem, processes or credentials remotely
   controllable.
5. **Pricing, as the site states it** (`OPEN-QUESTIONS.md`, 2026-09-18):
   Hearthscale and Ash are free; a Supporter plan at 5 USD a month; a licence
   for organisations at 20 USD per user a month or 200 USD per user a year.
   Cloud models and every other paid service are undecided, and no plan
   invents a price for them.

**Everything else is open and must not be assumed.** If a task needs a choice
in an open area, surface it for a human decision instead of guessing.

Sections marked **Internal — do not communicate publicly** must not reach any
user-facing surface.

## Conventions

- **Decisions live in `docs/launch/`, stated by title and dated.** A decision
  goes into the plan that owns it, and `OPEN-QUESTIONS.md` records the answer
  that made it; nothing is written back into `docs/archive/`, ever. A deferred
  idea goes to `docs/SOMEDAY.md` with its trigger. When a slice finds its plan
  wrong, the plan is corrected in the same commit, dated, before the code
  lands; a slice never builds what its plan does not say. No other planning
  documents are created, and no decision number is allocated anywhere: a
  decision is named by its title and the plan that holds it.
- **Brand changes go through `web/brand/`**: everything visual is regenerable
  from `web/brand/mark.svg` plus the two gradient stops.
- **`packages/contract` is hand-mirrored in Rust.** The TypeScript shapes in
  `packages/contract/src/` have their counterpart in
  `apps/inference/hearthd/src/contract.rs`. Change both sides in the same
  commit, or they drift silently.
- **Write in the design system.** If a component does not exist in
  `packages/ui`, add it there rather than inlining styles in an app.
- **Each package keeps a short README** of what it holds today and the traps
  that have already cost a day. A stale note is worse than the path it
  describes.
