# Working in this repo

For humans and coding agents. Read this before making changes.

## Where you are

Branch **`feat/greenfield`** — a solo rebuild of the product, running since
2026-08-16. **This branch does not merge to `main` for the duration of the
trial.** `main` still carries the pre-greenfield product (the WebSocket broker,
the Rust `client/` workspace, the combined `apps/web`); none of that exists
here.

There are **no CI workflows**. All four were deleted on purpose
([`docs/mvp/09-repo-structure.md`](docs/mvp/09-repo-structure.md), decision 7)
and will be remade when there is something to release. Nothing is checked
automatically — run the commands below yourself.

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
else.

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
  only works for now and is meant to be replaced later.

## Layout

```
apps/
  desktop/     The Electron product app: harness host + the shell UI.
  inference/   The Rust inference client — its own Cargo workspace.
    hearthd/     The daemon: engine supervision, models, iroh, the contract.
    shell/       The Tauri tray shell.
    shell/ui/    The shell's webview frontend (the one pnpm member inside).
  api/         Express — accounts, auth, and the device-key directory.
  webapp/      app. + admin.hearthscale.com — the frozen demo chat.
  landing/     hearthscale.com — the marketing site.
  mobile/      A README. The stack is deferred.
packages/
  ui/          @hearthscale/ui — the design system: theme + components.
  contract/    The inference contract: generation, control, extension types.
  harness/     The TypeScript agent runtime consumed by apps/desktop.
  db/          The Drizzle/Postgres layer behind apps/api.
docs/          Canon and plans. docs/mvp/ holds the numbered decisions.
web/           Brand assets and the original mockup — not a shipped site.
infra/caddy/   The public router container.
```

**Two workspaces.** pnpm covers `apps/*`, `apps/inference/shell/ui`, and
`packages/*`. `apps/inference` is a **separate Cargo workspace** that no pnpm
command builds or tests.

```
pnpm install
pnpm typecheck · pnpm lint · pnpm build · pnpm format
pnpm --filter @hearthscale/desktop dev      # the Electron app
pnpm --filter @hearthscale/harness serve    # the harness dev runner
```

For the Rust side, **always redirect the Cargo target directory** — the repo
lives in Dropbox, and Dropbox's file locks break builds in place:

```
cd apps/inference
CARGO_TARGET_DIR="$LOCALAPPDATA/hearthscale-target" cargo check --workspace
```

### What is currently red

- `pnpm typecheck` fails in `apps/webapp` only. It imports the deleted
  `@hearthscale/protocol` and stays broken until it is rewired to
  `packages/contract` ([`10-inference-plane.md`](docs/mvp/10-inference-plane.md)).
  Everything else typechecks clean.
- `pnpm lint` and `pnpm format:check` both fail. The bulk of the lint output
  is Electron build output under `apps/desktop/out/`, which the eslint ignore
  list does not yet cover.
- `cargo check --workspace` in `apps/inference` is clean.

## What is decided

**Respect these. Do not re-open them; do not invent the rest.**

1. **Name** — **Hearthscale**, everywhere a user can see it. There is no short
   form. Internal identifiers keep the `hearth` stem and are not user-facing
   (`hearthd`, `HEARTH_*`). [`docs/NAMING.md`](docs/NAMING.md).
2. **Brand** — [`docs/BRAND.md`](docs/BRAND.md): the mark, the Molten Gold
   palette (`#ffd074` → `#ff9d2e`), Space Grotesk + JetBrains Mono, flat
   industrial art direction.
3. **Surface design** — [`docs/DESIGN.md`](docs/DESIGN.md) §7: every surface
   renders on one system, shipped from [`packages/ui`](packages/ui/src), which
   is authoritative for both the theme and the components. **Every UI element
   starts from that package.** Add reusable product UI there, never as a
   one-off in an app.
4. **Product scope** — [`docs/PRODUCT.md`](docs/PRODUCT.md).
5. **Product vision and build order** —
   [`08-product-vision.md`](docs/mvp/08-product-vision.md), decided
   2026-08-15. Local AI for people who know nothing about AI: no model
   picking, a router agent over a curated set of specialists, growing into a
   platform of hot-swappable harnesses. Transport is **iroh** — device
   keypairs, end-to-end encrypted QUIC, direct paths with relay only as
   fallback. The broker shrinks to a directory service.
6. **Repo structure and stack** —
   [`09-repo-structure.md`](docs/mvp/09-repo-structure.md), executed
   2026-08-15. The harness is TypeScript. The desktop app is Electron. The
   inference client stays Rust and keeps Tauri. OS-specific code lives under
   `apps/desktop/src/main/platform/{windows,macos,linux}/` behind one
   interface, and nothing outside it branches on the platform.
7. **The inference plane** —
   [`10-inference-plane.md`](docs/mvp/10-inference-plane.md), decided
   2026-08-16. The webapp goes dark to the server and becomes a second remote
   surface of the desktop harness over iroh; conversations never touch our
   database. One serving engine for v0: llama.cpp, supervised,
   process-per-model.
8. **Device linking** — [`11-device-linking.md`](docs/mvp/11-device-linking.md).
   **Installer** — [`12-installer.md`](docs/mvp/12-installer.md): one custom
   installer for the whole product family, rendered from `packages/ui`.
   **Extension platform** —
   [`13-extension-platform.md`](docs/mvp/13-extension-platform.md).
   **Chat runtime** — [`14-chat-runtime.md`](docs/mvp/14-chat-runtime.md):
   assistant-ui (`@assistant-ui/react`), used headless.
   **Files into context** —
   [`15-files-into-context.md`](docs/mvp/15-files-into-context.md): a file
   reaches the model as a path, and `read` is what opens it. PDF extraction is
   decided but waits on whether a plugin may contribute a format handler.
9. **Inference and action are separate concerns** —
   [`07-local-agent-rework.md`](docs/mvp/07-local-agent-rework.md). Providing a
   model must never make a device's filesystem, processes or credentials
   remotely controllable. Remote agency returns only under a grant created on
   the acting computer: **the wire can only narrow a grant, never widen one.**

**Evidence, not canon.** [`16-session-store.md`](docs/mvp/16-session-store.md)
records what the session store does today, the measured point at which one
JSON file per session stops working, and a recommended shape. It decides
nothing and amends nothing; it is input to the harness reorientation. Its
"Findings 4 and 5" list live defects that hold whatever the store becomes.

**Everything else is open and must not be assumed** — pricing and legal above
all. The mockup contains placeholder copy and invented prices. If a task needs
a choice in an open area, surface it for a human decision instead of guessing.

Sections in `docs/mvp/` marked **Internal — do not communicate publicly** must
not reach any user-facing surface.

## Documents that are out of date

Do not trust these on this branch:

- **`README.md`** — its roadmap, repo-layout table and status all describe the
  pre-greenfield product.
- **`docs/ARCHITECTURE.md`** — carries its own superseded banner; it is
  accurate for `main` only.
- **`docs/DEPLOY.md`**, **`docs/mvp/00-overview.md`**, **`REMAINING.md`**,
  **`SHORTCUTS.md`**, and `docs/mvp/01`–`07` — written for the broker-era
  product. `SHORTCUTS.md` is still useful as the record of what went wrong
  before, and §10's findings must not be reintroduced.
- **`Dockerfile`** and **`docker-compose.yml`** — they reference `apps/web`
  and `apps/broker`, which no longer exist.

## Conventions

- **Document decisions as Markdown in `docs/`.** When something moves from
  open to decided, write it down with the date. New decisions get a numbered
  file in `docs/mvp/`; a decision that amends an earlier one says so in both.
- **Brand changes go through `docs/BRAND.md` first**, then the assets.
  Everything visual is regenerable from `web/brand/mark.svg` plus the two
  gradient stops.
- **`packages/contract` is hand-mirrored in Rust.** The TypeScript shapes in
  `packages/contract/src/` have their counterpart in
  `apps/inference/hearthd/src/contract.rs`. Change both sides in the same
  commit, or they drift silently.
- **Write in the design system.** If a component does not exist in
  `packages/ui`, add it there rather than inlining styles in an app.
