# Working in this repo

For humans and coding agents. Read this before making changes. `CLAUDE.md`
is a copy of this file.

## Where you are

Hearthscale is local AI for people who know nothing about AI: three programs
— the Electron desktop client, the `hearthp` platform daemon that hosts apps
and keeps every conversation, and the `hearthd` inference Server — in two
downloads, any of which may run on a different machine. `main` carries the
product. [`docs/BACKLOG.md`](docs/BACKLOG.md) is the one list of what is not
built; [`docs/payment/PLAN.md`](docs/payment/PLAN.md), the plan of the next
thing to build, is the one other planning document.
[`docs/HARDCODED.md`](docs/HARDCODED.md) lists what code still names that data
should hold.

Two workflows: `.github/workflows/deploy.yml` ships the site and the api when
it is dispatched by hand or a release calls it — a push to `main` deploys
nothing — and
`.github/workflows/release.yml` builds and publishes a release when a
`v*.*.*` tag is pushed, or when it is dispatched by hand with a version and
the share of installs its update reaches first. Its legs, Windows x64, Windows
on Arm and Linux, run at once, each on a self-hosted runner of its own on one
computer, which `tools/release/runner.ps1` installs, and each waits while its
runner is offline. **Neither workflow runs tests.** Nothing is
checked automatically but the Arm build's fence, on GitHub's Arm runner, which
stops a release; run the commands below yourself.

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

### 5. Build the general capability, not the point solution

When a feature needs something the platform lacks, add what serves every app
and every case of its kind, not the one case in front of you: a setting whose
values an app lists, not a microphone setting. Nothing in core names one app or
one model. The capability is no larger for being general; it is the same code,
shaped so the next app needs no core change.

### 6. And the rest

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
   (https://remixicon.com/, Apache-2.0, pinned at 4.8.0: later releases
   carry another licence, so an update waits for a person's licence check)
   through two role tables,
   `packages/ui/src/shell-icons.tsx` for the interface and
   `packages/ui/src/chat-icons.tsx` for the transcript's tool marks, where
   each glyph names its icon by its remixicon.com name; a new mark is picked
   there and named, never drawn by hand. Three exceptions: the four caption
   and window rectangles in `shell-icons.tsx`, which must stroke a whole
   device pixel; the two sidebar marks there, open wide and folded narrow,
   which the app kit also gives views (`hs-glyph-side-wide`,
   `hs-glyph-side-narrow`); and the vendor brand marks of `BrandMark`
   (LobeHub and Simple Icons).
3. **Inference and action are separate concerns**: providing a model never
   makes a device's filesystem, processes or credentials remotely
   controllable.
4. **Runtimes ship in `apps/inference/engine-set.json`**, and a new kind of
   runtime comes with a release. A fork of a runtime is a source of builds
   for it, added by repository on its Runtime card. Nothing in code names a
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
6. **Pricing, as the site states it**: Hearthscale and its first-party apps
   (Ash, Browser, Files, Diff, Terminal, Schedules and Artifacts) are free; a
   Supporter plan at 5 USD a month; a licence for organisations at 20 USD per
   user a month or 200 USD per user a year. Cloud models and every other paid
   service are undecided, and nothing invents a price for them.
7. **Apps.** Every package is an app; one with no surface in the rail or a
   tab is headless. "Plugin" is not a word of the product, and a connector,
   a package of MCP servers alone, keeps its name. Apps own their UI: the
   platform gives a frame, a bridge (MCP Apps, with OpenAI's `openai/*` keys
   wherever OpenAI has one and `hearthscale/*` keys only where it has none,
   no alias, gated by `uses`) and the UI kit. This repository holds no UI of
   a particular app. Models never run inside an app: an app names the models
   it needs, and the Server installs and runs them. The Server states what each
   model measured, and an app decides which models to recommend. An app package is at
   most 2 GB. No app signs anyone in or keeps a password: Hearthscale holds
   the person's accounts, on its own registrations with Google and
   Microsoft, and the person attaches each to the apps that use it; an
   app may add kinds of account.
8. **The frame** is a rail of app icons and one to four tiles. A tile's lane
   holds only controls of the tile itself, and the shell sets no rule about
   an app's sidebar.
9. **The shell owns the chat, the composer, the approval cards and the live
   terminal**; an app places them through slots. Every approval card draws
   above every app frame, and no tool has a `destructive` flag.
10. **A view** reaches only the hosts its app's manifest declares, shows what
    it adds to a model's context as a removable chip, and never gets
    `'unsafe-eval'`.
11. **The platform is Rust** (`apps/platform`). The harness is the one path
    of every tool call, the consent check included; the Rust types are the
    source of the contract; app code runs in V8 isolates in one fenced
    worker process, never in the daemon.
12. **The look is the code's, and themes act only through tokens** and the
    public `hs-*` classes: no component hardcodes a radius, colour, alpha,
    blur, size or duration, and a change of look is a person's decision.
    New UI has no subtexts: a label names the action, and a reason goes in a
    tooltip.

**Everything else is open and must not be assumed.** If a task needs a choice
in an open area, surface it for a human decision instead of guessing.

## Layout

```
apps/
  desktop/     The Electron client. It attaches to a running platform through
               the discovery file, otherwise starts it as a child process.
               The rail and the tiles frame the apps, whose views and web
               pages one stable surface layer places over their tabs.
  inference/   The Rust inference Server — its own Cargo workspace.
    hearthd/     The daemon: engines, models, plans, iroh, the contract.
    shell/       The Tauri shell (tray, dashboard); shell/ui is the pnpm member.
  platform/    The platform daemon `hearthp` and the `hearthscale` CLI, one
               Rust program with one entry, and its crates — its own Cargo
               workspace. `serve` runs the daemon, and every other command
               is a client of it except `sandbox`, `fsck`, `logs`, `pack`,
               `publish`, `import`, `backup`, `restore` and `pair` with an
               endpoint id, which run alone. `scripts/` turn the contract
               crate's types into the TypeScript of `packages/contract`.
  installer/   The Windows bootstrapper — its own Cargo workspace; `ui` is
               the pnpm member.
  helper/      The client's native helper `hearthscale-helper` — its own
               Cargo workspace. The client starts it and talks to it over
               stdio, one JSON object per line, for the system hooks of the
               apps' triggers (held hotkeys, programs, devices in use and
               devices connected) and for the keys, the pastes and the text
               around the cursor of the apps' actions.
  api/         Express — the cloud service: sign-in and the account, the
               device directory and link approval, the Marketplace's
               registry, scan, verified builds and catalogue, the enterprise
               and feedback inboxes, the usage events, the Servers'
               performance reports, the models recommended for each
               computer, the usage dashboard at the `admin.` host, the
               specimen of the typeface at the `font.` host, and the site
               from `FRONTEND_DIST` with the store's pages rendered live.
  landing/     hearthscale.com with its cookieless analytics, the account
               and device-link approval pages, the changelog under
               `landing/changelog/`, the blog under `landing/blog/` and the
               documentation under `landing/docs/` (a root folder per
               documentation, `meta.json` the order), prerendered to HTML with
               Markdown twins; and `font.html`, the specimen of the brush
               typeface Hearthscale Rebellion at font.hearthscale.com.
packages/
  ui/          @hearthscale/ui — the design system: theme + components.
  contract/    The shared contracts: inference, the session API, the app
               manifest, the Marketplace's entries, the usage events.
  client/      @hearthscale/client — the typed client of the session API
               for the desktop and any surface.
  db/          The Drizzle/Postgres layer behind apps/api.
  app/         @hearthscale/app — the types an app's backend and page import.
  app-ui/      @hearthscale/app-ui — the UI kit of the app SDK: the tokens and
               `hs-*` classes a view may use, the Remix Icon font and React
               parts, built from `packages/ui`; the view host serves the
               same build.
tools/         Person-run scripts: release/ (the version stamp, the resources
               staging, the Python every command finds, the catalogue
               staging, the Windows package, the mock update server, a
               local release rehearsal, the staged rollout, the check of the
               engine's time-zone data, the setup of the release runners),
               bench/ (the agent benchmark: an app's agent on a model of
               the person's Server, through real tasks graded by code),
               mock-engine.mjs (a stand-in OpenAI-compatible endpoint for the
               failure paths of compaction and of a stream cut short) and
               mock-posthog.mjs (a stand-in for PostHog's capture and query
               API, for local runs of the usage events, the website's
               analytics and the usage dashboard).
docs/          BACKLOG.md, the one list of what is not built,
               HARDCODED.md, what code still names that data should hold,
               and payment/PLAN.md, the plan of the payments.
integration-tests/  The integration tests of the daemon and the desktop client
               (rule 4), run against the built programs.
web/brand/     Brand assets and the scripts that regenerate them.
infra/caddy/   The public router container for the site and the api.
.design-sync/  The design system's vocabulary and conventions.
```

Each app and package keeps a short README of what it holds and the traps that
have already cost a day. A stale note is worse than none.

## Commands

**Five workspaces.** pnpm covers `apps/*`, `apps/inference/shell/ui`,
`apps/installer/ui` and `packages/*`. `apps/inference`, `apps/installer`,
`apps/platform` and `apps/helper` are **separate Cargo workspaces** that no
pnpm command touches.

```
pnpm install
pnpm typecheck · pnpm lint · pnpm build · pnpm format
pnpm --filter @hearthscale/desktop dev      # the Electron app; it builds and starts the platform
```

The platform daemon and the `hearthscale` CLI are one program, the release
build of `apps/platform`:

```
apps/platform/target/release/hearthp serve --dev   # the platform daemon in a terminal
apps/platform/target/release/hearthp logs          # any CLI command; `logs` follows the daemon's log
```

For the Rust side, each Cargo workspace builds into its own `target/`, where
the release scripts look for the programs they ship. The platform's build
script copies the app UI kit's build beside `hearthp`, so `pnpm build` runs
before it:

```
cd apps/inference && cargo check --workspace
cd apps/installer && cargo check
cd apps/platform && cargo build --release
cd apps/helper && cargo build --release
```

On Windows every fenced command runs through a shell made once:
`bash tools/release/shell/build-runtime.sh <out>` in MSYS2, then
`node tools/release/shell.mjs <out>`.

An app's commands find the Python that `node tools/release/python.mjs`
places beside the platform build, with uv and the packages of
`tools/release/python/requirements.txt`; run it once on Windows and Linux.

The dev client starts the helper from `apps/helper/target/release`, and its
`dev` script builds it.

The contract pipeline, from the Rust types to JSON Schema and TypeScript,
writes `packages/contract/src/platform.ts`,
`packages/contract/src/names.ts`,
`apps/landing/public/app.schema.json` and
`apps/api/src/routes/market.components.json`; `contract:check` finds a
stale one:
`cd apps/platform/scripts && npm install && npm run contract`.

The integration tests run from their own folder, against those builds: see
`integration-tests/README.md`.

The inference daemon runs inside the Server shell, so a change to it needs
a release build of `hearthscale-server` copied into
`apps/desktop/resources/inference` before the dev desktop shows it
(`tools/release/stage-resources.mjs`, which stages the platform and the
helper too).

The installer's window can be worked on without installing anything: its
`preview` feature rehearses every step on a clock, and the window loads the
page from Vite so edits hot-reload. `pnpm --filter @hearthscale/installer-ui dev`
first, then in `apps/installer`:

```
TAURI_CONFIG='{"build":{"devUrl":"http://localhost:5173"}}' cargo run --features preview
```

## Conventions

- **`packages/contract` has two Rust counterparts.** Its inference half is
  mirrored by hand in `apps/inference/hearthd/src/contract.rs` and the
  Server modules the package's README names: change both sides in the same
  commit, or they drift silently. Its platform types are generated from the
  `contract` crate of `apps/platform` into `src/platform.ts`, which is
  never edited by hand: after a change to the crate, run `npm run contract`
  in `apps/platform/scripts` and commit what it writes.
- **Brand changes go through `web/brand/`**: everything visual is regenerable
  from `web/brand/mark.svg` plus the two gradient stops.
- **Write in the design system.** If a component does not exist in
  `packages/ui`, add it there rather than inlining styles in an app. The
  `hs-*` class names in `packages/ui/CLASSES.md` are public API that themes
  select on; renaming one is a break.
- **Something not built goes into `docs/BACKLOG.md`**, one line, standalone,
  or, for the payments, into `docs/payment/PLAN.md`. A model, file,
  repository, maker or provider that code must name for now goes into
  `docs/HARDCODED.md`, with why it stays and what removes it. Nothing else in
  `docs/` is created.

## Releasing

A release ships everything at one version, from one commit: the client, the
platform, the Server, the api, the site and the npm packages.

1. **Write the notes.** Every release has an entry in the site's changelog,
   `apps/landing/changelog/<x.y.z>.md`, with `date` in the front matter. A big
   release adds a `headline`, and opens with a card for each big feature: `###
   Name`, a few sentences, a picture where one exists, no list. Below that, list
   everything else a person or a developer would notice, one line per change, with
   any new npm package or app version by name. The page folds a long list, so
   nothing needs leaving out. The readers are technical: name the command, the
   port, the flag and how a thing works. `## Copy` applies otherwise. `release.yml`
   stops without this file and uses the same text as the release's notes.
   Everything else for readers goes on the blog, `apps/landing/blog/`.
2. **Set the version.** Change `apps/desktop/package.json`, run
   `node tools/release/stamp-version.mjs`, and run
   `cargo update --workspace --offline` in `apps/inference`, `apps/installer`,
   `apps/platform` and `apps/helper`.
3. **Publish.** Commit to `main` and run
   `gh workflow run release.yml -f version=x.y.z -f share=100`. It publishes
   the release, then deploys the site and the api. A version such as
   `0.3.0-rc.1` is a rehearsal: it deploys nothing, reaches no normal user and
   reads the production api, so a rehearsal of api changes points its programs
   at another api with `HEARTHSCALE_API`. A change to `tools/release/shell/*`
   builds the shell's runtime again, and MSYS2's setup then ends every Git
   Bash process on the release runners' computer.
4. **npm.** The workflow's `npm` job publishes `@hearthscale/app` and
   `@hearthscale/app-ui` at the release's version once the release is public,
   and leaves a version npm already holds. A rehearsal goes out under the
   `next` tag, which no install takes unless it names it. The job signs in
   with npm's trusted publishing, the run's OIDC token in place of an npm
   token, so nothing needs a person and no npm secret exists. The one-time
   setup is in each package's settings on npmjs.com: a trusted publisher of
   GitHub Actions, user `T-R3x3r`, repository `Hearthscale`, workflow
   `release.yml`, no environment, with `npm publish` allowed. A new publisher
   expires when no publish uses it within two days, and a renamed workflow
   file or repository needs a new one.

## Copy

Every word a person reads, in the product, on the site, in the docs and in any
description, reads as Apple would write it: neutral, professional, concise.

- Speak to the reader and name things by their names: "Hold the key and
  speak", not "the app lets you dictate". An app is never the one who acts.
  A line that states what an app is allowed to do, in the Access list or a
  sensor row, may leave the app as its unspoken subject: "Uses your microphone".
- No "its" for Hearthscale, the Server or an app: "Quit Hearthscale from the
  tray icon", not "from its tray icon".
- A model is never the one who acts, and neither is Hearthscale: no "it fits",
  "this model runs", "picks the best model for your hardware". Write "This model
  is recommended for your language." A plain technical statement may name
  Hearthscale or the Server as its subject, as Apple writes "Safari blocks
  pop-ups": "Hearthscale checks for updates when it starts". A choice, a
  judgement or a sense is never theirs.
- Say "device" for anything Hearthscale runs on, in all text that applies to more
  than one system: "Link your devices", "On this device". Text only about Windows
  or Linux may say "computer", and text only about macOS says "Mac". A part of a
  device goes by its own name: "graphics card", "microphone".
- A LoRA adapter is "compatible with" a model. It does not "fit" one.
- Whole, plain sentences in proper English. They may be short, never clipped.
- No personified lines, filler, hype or AI slop. Read an untouched page first
  and match it.
