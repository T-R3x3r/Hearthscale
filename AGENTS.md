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
   (https://remixicon.com/, Apache-2.0, pinned at 4.8.0: later releases
   carry another licence, so an update waits for a person's licence check)
   through two role tables,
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
6. **Pricing, as the site states it**: Hearthscale and its first-party apps
   (Ash, Browser, Files, Diff, Terminal, Schedules and Artifacts) are free; a
   Supporter plan at 5 USD a month; a licence for organisations at 20 USD per
   user a month or 200 USD per user a year. Cloud models and every other paid
   service are undecided, and nothing invents a price for them.

Items 7 to 15 decide the rework: apps in tiles, on a Rust platform. The code
does not follow them yet, and `docs/BACKLOG.md` lists the work. Build toward
them, and do not extend what they replace.

7. **One package type: the app.** Every package is an app. An app may hold
   surfaces, tools, an agent, skills and MCP servers; one with no surface in
   the rail or a tab is a headless app with no rail icon, and the views it
   draws under its tool results do not change that. "Plugin" is not a word
   of the product, the docs or the CLI. A connector, a package that holds
   nothing but MCP servers, keeps its name and stays a separate listing
   kind. A package's kind comes from what it contains; themes keep their own
   files.
8. **Apps own their UI**, as ChatGPT apps do. Hearthscale gives an app a
   frame, a bridge (MCP Apps, with OpenAI's `openai/*` extension keys
   wherever OpenAI has one and `hearthscale/*` keys only where it has none,
   with no alias; `uses` gates the extensions that reach the platform, as
   it gates a backend's namespaces) and a UI kit, and the app fills its
   panel with its own views, or with web pages at origins it declares.
   There is no privileged app page.
   This repository holds no UI of a particular app: Ash's sessions and
   projects sidebar and its toggle are authored in the Ash repository, and
   Browser, Files, Diff, Terminal and Schedules ship their UI in their own
   packages. The UI kit is part of the app SDK, not of the core, and gives
   every app the whole Remix Icon set by remixicon.com names; the shell
   keeps the two role tables of item 2 for its own icons.
9. **The frame: a rail and one to four tiles.** A narrow rail of app icons
   sits at the window's left edge, and the workspace beside it holds one to
   four tiles, never a fifth. Each tile is a lane above a panel. The lane
   holds only controls of the tile itself: its tabs, or a breadcrumb for a
   lone tab, the plus, Maximize, Split and the tile menu. A control that
   acts on what an app shows belongs to the app, inside its panel. The
   shell sets no rule about an app's sidebar: it has no sidebar button,
   toggle slot, shortcut or manifest field. Settings, Help and docs, the
   Marketplace and Account open as tabs in a tile.
10. **A view's network and context are declared and visible.** A view
    reaches the network only at hosts its app's manifest declares, each a
    consent fact on the enable card, and with none it is offline. What a
    view adds to a model's context shows as a removable chip above the
    composer, for on-device and remote models alike; a view adds no context
    the person cannot see. A view's policy allows `'wasm-unsafe-eval'` and
    `worker-src blob:`, never `'unsafe-eval'`.
11. **The chat, the composer, the approval cards and the live terminal are
    the shell's.** The shell draws them, and an app's page places them
    through slots anchored by `insets`; there is no `chat` surface kind.
    Every approval card draws above every app frame; no app draws or covers
    one. A tool has no `destructive` flag: what needs a yes follows item 5.
    The live terminal is the person's own shell: the Terminal app places a
    `terminal` slot, and the person's keystrokes reach the shell without
    passing through app code. This is the one part of the Terminal app's
    UI that this repository holds.
12. **The platform moves to Rust.** `hearthp` is rewritten in Rust in a new
    Cargo workspace, `apps/platform`, and replaces the TypeScript daemon in
    one cutover, with no shims. The agent harness is a standalone crate
    that sees the platform only through port traits, and it stays the one
    path of every tool call, the consent check included. The Rust types,
    with `serde` and `schemars`, are the source of the contract: one command
    turns them into JSON Schema and then into TypeScript with
    json-schema-to-typescript, and that output replaces the hand-written
    TypeScript contract at the cutover. App backends, bundled MCP servers
    and `exec` programs run in V8 isolates (`deno_core`) inside one fenced
    worker process, never in the daemon, and cannot use Node built-ins,
    except one confined set the platform gives a bundled MCP server, so a
    server built for ChatGPT runs unchanged: `process` stdio and env,
    `Buffer`, `path`, `os.homedir`, hashes, and files only in its own
    package and data folder. The
    desktop client stays Electron and TypeScript. Until the cutover, the
    TypeScript daemon gains no capability beyond the app-model work of the
    rework: the manifest and package kinds, the workspace,
    views, MCP apps, app settings, mentions, file opens, deep links and
    import. Every other new platform capability is built in Rust only.
13. **The current look stays, and themes act through tokens.** The rework
    moves parts into the new frame and does not restyle them: two classes
    merge only where they already look the same, and every search, filter
    and address field uses the `SettingsSearch` recipe. Every rounded box
    takes one corner radius from one token, which a theme may split by
    role; circles and pills are shapes, and the switch keeps its own
    design. Themes and colourways act only through tokens and the public
    `hs-*` classes, so no component hardcodes a radius, colour, alpha,
    blur, size or duration. What carries over unchanged is most of the
    design: the window's caption controls (on Windows the system's overlay
    with the symbols the page draws, so their custom colours, hover plates
    and Snap Layouts hit testing stay; on macOS the traffic lights), the
    glass frame and its background colours, the fonts, the logo and the
    brand identity, the icons, the themes and colourways, and every
    component of `packages/ui`. Only the layout of the parts changes, and
    nothing that works is rewritten. The code as it stands is the reference
    for how anything looks and behaves; a sketch of the new layout says only
    where parts go, and where the two differ the code is right.
14. **No subtexts in new UI.** New UI has no subtexts, eyebrow texts or
    explanatory sentences under an action, a heading or a menu row: a label
    names the action, and a reason, where one is needed, goes in a tooltip.
    The ones that exist stay until a person decides on each.
15. **The Browser's extensions are curated.** The Browser loads a curated
    set of unpacked extensions again at each start and promises no
    store-wide support and no password managers; it adds no
    `electron-chrome-extensions`. There is no embedded second Chromium, and
    Chrome import reads an export file.

**Everything else is open and must not be assumed.** If a task needs a choice
in an open area, surface it for a human decision instead of guessing.

## Layout

```
apps/
  desktop/     The Electron client. It attaches to a running platform through
               the discovery file, otherwise starts it as a child process.
               The rail and the tiles frame the apps, whose views and web
               pages one stable surface layer places over their tabs.
  hearthp/     The TypeScript `hearthp` daemon and the `hearthscale` CLI,
               one bundle with one entry: `serve` runs the daemon, and every
               other command is a client of it except `sandbox`, `fsck`,
               `logs`, `pack`, `publish` and `import`, which run alone.
  inference/   The Rust inference Server — its own Cargo workspace.
    hearthd/     The daemon: engines, models, plans, iroh, the contract.
    shell/       The Tauri shell (tray, dashboard); shell/ui is the pnpm member.
  platform/    The Rust platform daemon, `hearthp`, and its crates — its own
               Cargo workspace. The integration tests run it when
               `HEARTHSCALE_HEARTHP` names its build; `scripts/` turn the
               contract crate's types into JSON Schema and TypeScript.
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
  app-ui/      @hearthscale/app-ui — the UI kit of the app SDK: the tokens and
               `hs-*` classes a view may use, the Remix Icon font and React
               parts, built from `packages/ui`; the view host serves the
               same build.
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

**Five workspaces.** pnpm covers `apps/*`, `apps/inference/shell/ui`,
`apps/installer/ui` and `packages/*`. `apps/inference`, `apps/installer`,
`apps/platform` and `apps/srt-win` are **separate Cargo workspaces** that no
pnpm command touches.

```
pnpm install
pnpm typecheck · pnpm lint · pnpm build · pnpm format
pnpm --filter @hearthscale/desktop dev      # the Electron app
pnpm --filter hearthp cli serve             # the platform daemon in a terminal
pnpm --filter hearthp cli logs              # the `hearthscale` CLI; `logs` follows the daemon's log
```

For the Rust side, each Cargo workspace builds into its own `target/`, where
the release scripts look for the programs they ship:

```
cd apps/inference && cargo check --workspace
cd apps/installer && cargo check
cd apps/platform && cargo build --release
cd apps/srt-win && cargo build --release
```

The contract pipeline, from the Rust types to JSON Schema and TypeScript,
with the check against `packages/contract`:
`cd apps/platform/scripts && npm install && npm run contract`.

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
TAURI_CONFIG='{"build":{"devUrl":"http://localhost:5173"}}' cargo run --features preview
```

## Conventions

- **`packages/contract` has two Rust counterparts.** Its inference half is
  mirrored by hand in `apps/inference/hearthd/src/contract.rs` and the
  Server modules the package's README names: change both sides in the same
  commit, or they drift silently. The platform types ported so far live in
  the `contract` crate of `apps/platform`; after a change to either side,
  `npm run contract` in `apps/platform/scripts` prints every difference.
- **Brand changes go through `web/brand/`**: everything visual is regenerable
  from `web/brand/mark.svg` plus the two gradient stops.
- **Write in the design system.** If a component does not exist in
  `packages/ui`, add it there rather than inlining styles in an app. The
  `hs-*` class names in `packages/ui/CLASSES.md` are public API that themes
  select on; renaming one is a break.
- **Something not built goes into `docs/BACKLOG.md`**, one line, standalone.
  Nothing else in `docs/` is created.
