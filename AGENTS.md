# Working in this repo

For humans and coding agents. Read this before making changes. `CLAUDE.md`
is a copy of this file.

## Where you are

Hearthscale is local AI for people who know nothing about AI: three programs
— the Electron desktop client, the `hearthp` platform daemon that hosts apps
and keeps every conversation, and the `hearthd` inference Server — in two
downloads, any of which may run on a different machine. `main` carries the
product. [`docs/BACKLOG.md`](docs/BACKLOG.md) is the one list of what is not
built, and the only planning document.

Two workflows: `.github/workflows/deploy.yml` ships the site and the api only
when it is dispatched by hand — a push to `main` deploys nothing — and
`.github/workflows/release.yml` builds and publishes a release when a
`v*.*.*` tag is pushed. **Neither runs tests.** Nothing is checked
automatically; run the commands below yourself.

## Code principles

These are hard rules. They bind architecture, not just style.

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
must fail visibly. From the public launch on, required fields are never added
to existing messages; before it, both sides change in the same commit and the
major stays. Do not add capability negotiation or optional-field gates to
accommodate a peer nobody is running.

### 4. Tests live only in `integration-tests/`, and only when asked

Do not write unit or browser tests, and do not add test runners. The one
exception is `integration-tests/`: add a test there only when a person
explicitly asks for it. Never change a test to make a failing run pass; a
failing test points at the code. When the behaviour a test checks changes on
purpose, change the test with it. Verification is still done by hand, on the
real machine, through the real UI. Tools a person runs (`hearthscale fsck`,
the release scripts under `tools/`) are not tests.

### 5. And the rest

- Choose the simplest implementation that fully meets the current requirement.
  Avoid speculative abstraction, configuration, and indirection.
- Grow the system in layers. Start from the smallest version that works end to
  end, then add each capability on top of a product that already works. Never
  trade a working product for unfinished complexity.
- Keep components modular and concerns clearly separated; reuse a function
  that exists before writing a second one.
- Lean on the dependencies already in the project before writing your own
  implementation or adding a package. Do not assume a library lacks a
  capability without checking its documentation and types.
- Prefer an established, well-maintained library when it reduces overall
  complexity. Do not reimplement common functionality without a clear reason.
- Make architectural decisions for the long term. Do not accept a stopgap that
  only works for now and is meant to be replaced later. Do not defer a
  foundational seam behind a trigger; build it properly the first time.

## What is decided

Respect these. Do not re-open them; do not invent the rest.

1. **Name** — **Hearthscale**, everywhere a user or a developer can see it.
   Only the two daemon binaries keep the `hearth` stem (`hearthd`, `hearthp`).
   Environment variables are `HEARTHSCALE_*`.
2. **Design** — every surface renders from [`packages/ui`](packages/ui/src),
   whose vocabulary is defined in [`.design-sync/`](.design-sync/). **Every UI
   element starts from that package**; add reusable product UI there, never
   as a one-off in an app. The brand assets are in `web/brand/`. **Every
   interface and transcript icon comes from Remix Icon**
   (https://remixicon.com/, Apache-2.0) through two role tables,
   `packages/ui/src/shell-icons.tsx` for the interface and
   `packages/ui/src/chat-icons.tsx` for the transcript's tool marks, where
   each glyph names its icon by its remixicon.com name; a new mark is picked
   there and named, never drawn by hand. Two exceptions: the four caption and
   window rectangles in `shell-icons.tsx`, which must stroke a whole device
   pixel, and the vendor brand marks of `BrandMark` (LobeHub and Simple
   Icons).
3. **Inference and action are separate concerns**: providing a model never
   makes a device's filesystem, processes or credentials remotely
   controllable.
4. **Runtimes are curated.** One runtime family per major model type, shipped
   in `apps/inference/engine-set.json`; a new kind of runtime comes with a
   release. A fork of a family is a source of builds for that family, added
   by repository on the family's Runtime card. Nothing in code names a
   specific fork or model.
5. **Permission levels never ask at Auto or Full access, and only grow.**
   What runs inside what the person gave runs at every level. What needs a
   yes is the same at every level: Supervised raises a card, Auto sends it to
   a review and refuses what fails it, and Full access allows it. Auto and
   Full access never allow less than Supervised, and a lasting grant holds at
   every level. A handoff that only the person can do (a sign-in, a folder
   pick) is not a permission request and shows at every level. The level of
   a call is the level of the conversation's app. A fourth level, Bypass all
   permissions, is chosen only on an app's settings page after a warning:
   the agent runs with no sandbox, no checks and no floor.
6. **Pricing, as the site states it**: Hearthscale and Ash are free; a
   Supporter plan at 5 USD a month; a licence for organisations at 20 USD per
   user a month or 200 USD per user a year. Cloud models and every other paid
   service are undecided, and nothing invents a price for them.

**Everything else is open and must not be assumed.** If a task needs a choice
in an open area, surface it for a human decision instead of guessing.

## Layout

```
apps/
  desktop/     The Electron client. It attaches to a running platform through
               the discovery file, otherwise starts it as a child process.
               One realm (a `<webview>` guest) per app draws that app's UI.
  hearthp/     The `hearthp` daemon and the `hearthscale` CLI, one bundle
               with one entry: `serve` runs the daemon, and every other
               command is a client of it except `sandbox`, `fsck`, `logs`,
               `pack` and `publish`, which run alone.
  inference/   The Rust inference Server — its own Cargo workspace.
    hearthd/     The daemon: engines, models, plans, iroh, the contract.
    shell/       The Tauri shell (tray, dashboard); shell/ui is the pnpm member.
  installer/   The Windows bootstrapper — its own Cargo workspace; `ui` is
               the pnpm member.
  srt-win/     The Windows sandbox helper — its own Cargo workspace. It runs
               each fenced process as a sandbox account; `hearthp`'s build
               copies it beside the bundle.
  api/         Express — the cloud service: sign-in and the account, the
               device directory and link approval, the Marketplace's
               registry, scan, verified builds and catalogue, the enterprise
               and feedback inboxes, and the site from `FRONTEND_DIST` with
               the store's pages rendered live.
  landing/     hearthscale.com and the documentation under `landing/docs/`
               (a root folder per documentation, `meta.json` the order),
               prerendered to HTML with Markdown twins.
packages/
  ui/          @hearthscale/ui — the design system: theme + components.
  contract/    The shared contracts: inference, the session API, the app
               manifest, the Marketplace's entries.
  client/      @hearthscale/client — the typed client of the session API
               for the desktop, the CLI and any surface.
  db/          The Drizzle/Postgres layer behind apps/api.
  app/         @hearthscale/app — the types an app's backend and page import.
tools/         Person-run scripts: release/ (the version stamp, the resources
               link and staging, the catalogue staging, the Windows package,
               the mock update server, a local release rehearsal) and
               mock-engine.mjs (a stand-in OpenAI-compatible endpoint for the
               compaction failure paths).
docs/          BACKLOG.md, the one list of what is not built.
integration-tests/  The integration tests of the daemon and the desktop client
               (rule 4), run against the built programs.
web/brand/     Brand assets and the scripts that regenerate them.
infra/caddy/   The public router container for the site and the api.
.design-sync/  The design system's vocabulary and conventions.
```

Each app and package keeps a short README of what it holds and the traps that
have already cost a day. A stale note is worse than none.

## Commands

**Four workspaces.** pnpm covers `apps/*`, `apps/inference/shell/ui`,
`apps/installer/ui` and `packages/*`. `apps/inference`, `apps/installer`
and `apps/srt-win` are **separate Cargo workspaces** that no pnpm command
touches.

```
pnpm install
pnpm typecheck · pnpm lint · pnpm build · pnpm format
pnpm --filter @hearthscale/desktop dev      # the Electron app
pnpm --filter hearthp cli serve             # the platform daemon in a terminal
pnpm --filter hearthp cli logs              # the `hearthscale` CLI; `logs` follows the daemon's log
```

For the Rust side, **always redirect the Cargo target directory** — the repo
lives in Dropbox, and Dropbox's file locks break builds in place:

```
cd apps/inference
CARGO_TARGET_DIR="$LOCALAPPDATA/hearthscale-target" cargo check --workspace
cd apps/installer
CARGO_TARGET_DIR="$LOCALAPPDATA/hearthscale-installer-target" cargo check
cd apps/srt-win
CARGO_TARGET_DIR="$LOCALAPPDATA/hearthscale-srtwin-target" cargo build --release
```

On Windows the fence needs the sandbox helper: build it before
`pnpm --filter hearthp build`, which copies it beside the bundle.

The integration tests run from their own folder, against those builds: see
`integration-tests/README.md`.

The daemon runs inside the Server shell, so a daemon change needs a release
build of `hearthscale-server` copied into `apps/desktop/resources/inference`
before the dev desktop shows it (`tools/release/stage-resources.mjs`).

The installer's window can be worked on without installing anything: its
`preview` feature rehearses every step on a clock, and the window loads the
page from Vite so edits hot-reload. `pnpm --filter @hearthscale/installer-ui dev`
first, then in `apps/installer`:

```
TAURI_CONFIG='{"build":{"devUrl":"http://localhost:5173"}}' \
CARGO_TARGET_DIR="$LOCALAPPDATA/hearthscale-installer-target" cargo run --features preview
```

## Conventions

- **`packages/contract` is hand-mirrored in Rust.** The TypeScript shapes in
  `packages/contract/src/` have their counterpart in
  `apps/inference/hearthd/src/contract.rs`. Change both sides in the same
  commit, or they drift silently.
- **Brand changes go through `web/brand/`**: everything visual is regenerable
  from `web/brand/mark.svg` plus the two gradient stops.
- **Write in the design system.** If a component does not exist in
  `packages/ui`, add it there rather than inlining styles in an app. The
  `hs-*` class names in `packages/ui/CLASSES.md` are public API that themes
  select on; renaming one is a break.
- **Something not built goes into `docs/BACKLOG.md`**, one line, standalone.
  Nothing else in `docs/` is created.
