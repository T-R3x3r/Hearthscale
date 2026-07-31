# Working in this repo

For humans and coding agents. Read this before making changes. It's short on
purpose.

## What this is

Hearthscale — "one click to bring your local AI online." The repo holds a
**locked brand identity**, a **live marketing site**, and the **MVP
implementation**: the wire protocol ([`packages/protocol`](packages/protocol/)),
the broker ([`apps/broker`](apps/broker/)), a device emulator
([`packages/fake-device`](packages/fake-device/)), and the desktop client's
daemon ([`client/core`](client/core/)).

**Two workspaces.** pnpm covers `apps/` and `packages/` (the former nested `mvp/`
workspace was merged in on 2026-07-25). `client/` is a **separate Cargo
workspace**: no `pnpm` command builds or tests it, and `pnpm test` passing tells
you nothing about the client. Use `cargo` in `client/`.

As of 2026-07-26 the whole demo loop works against production. A real Mac running
`client/core` pairs with `broker.hearthscale.com`, appears online in the web app,
and answers chats from a phone on cellular. The Tauri shell
([`client/app`](client/app/)) onboards and sits in the menu bar over the same
daemon. **What is missing is the packaging**: a built app ships with no inference
engine, and nothing is signed
([`docs/mvp/04-macos-client.md`](docs/mvp/04-macos-client.md),
[`SHORTCUTS.md`](docs/mvp/SHORTCUTS.md) §8.22).

## The one rule that matters

**These are decided. Respect them; don't invent the rest.**

1. **Name** — Hearthscale (short form "Hearth"). Don't rename anything.
2. **Design & brand** — two files, both canon:
   - [`docs/BRAND.md`](docs/BRAND.md) — the mark, the Molten Gold palette
     (`#ffd074` → `#ff9d2e`), Space Grotesk + JetBrains Mono, and the
     flat/industrial art direction (no gradient backgrounds, no glows, hard
     hairlines, square corners, gold only as solid fills).
   - [`docs/DESIGN.md`](docs/DESIGN.md) — the **surface** layer: the
     paper/industrial direction the site and app actually render in (cream
     paper, navy ink, one ember accent), plus tokens, components and the
     responsive rules. It is shipped code, not just a spec — the system lives
     in `apps/web/src/styles/design-system.css` and `apps/web/src/components/`.
     **Build new pages out of it** (`docs/DESIGN.md` §9); don't re-pick colours,
     type or spacing per page.
3. **Naming rationale** — [`docs/NAMING.md`](docs/NAMING.md).
4. **Product scope & MVP architecture** — [`docs/PRODUCT.md`](docs/PRODUCT.md):
   one-click zero-knowledge, own bundled engine, web-UI-only chat for the MVP,
   OpenAI-compatible API post-MVP. Implementation plans in
   [`docs/mvp/`](docs/mvp/00-overview.md).
5. **Hosting & product stack** ([`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md),
   decided 2026-07-25) — the whole MVP on one AWS Lightsail container service
   alongside the marketing site; the product UI folds into the existing Vite +
   React SPA (**not** Next.js); Better Auth with **Google only**; Postgres on
   PlanetScale.
6. **Desktop client** ([`docs/mvp/04-macos-client.md`](docs/mvp/04-macos-client.md),
   decided 2026-07-26) — the model catalog is **served by the API** at
   `GET /api/catalog` and cached on disk by the client (it was compiled in
   until later the same day; the client no longer ships a copy); the
   Rust and TypeScript protocol implementations are held together by the
   **fixture corpus** in `packages/protocol/fixtures/`; and close code **4401 is
   terminal** (a revoked client parks, it never reconnect-loops).
7. **Windows client** ([`docs/mvp/05-windows-client.md`](docs/mvp/05-windows-client.md),
   decided 2026-07-29) — the same `client/core` + `client/app` code ships both
   platforms (the shell was renamed from `client/macos`; Linux remains
   roadmap). Three bundled engine backends selected at runtime (CUDA 12.4 /
   Vulkan / CPU), all-or-nothing GPU offload, `LockFileEx` singleton, a
   kill-on-close job object around the engine, Credential Manager token
   storage, an unsigned per-user NSIS installer with the signing hook
   pre-wired, and **one `client-v*` tag releasing the DMG and the installer
   together**. Platform choices live behind `system_store()` /
   `system_probe()` and per-platform internals in `singleton`/`engine`;
   `client.yml`'s Linux and Windows matrix legs are what keep both honest.

**Everything else is open and must not be assumed** — pricing and legal above
all. The mockup site contains placeholder copy and invented pricing; do **not**
treat anything in it as a product decision where it conflicts with
`docs/PRODUCT.md`. If a task requires choosing in an open area, surface it for a
human decision instead of guessing.

Known compromises in the MVP are catalogued with severity in
[`docs/mvp/SHORTCUTS.md`](docs/mvp/SHORTCUTS.md) — read it before treating any of
the product code as production-ready. What is left to build, in order, is
[`docs/mvp/REMAINING.md`](docs/mvp/REMAINING.md).

## Conventions

- **Document decisions as Markdown in `docs/`.** When something moves from "open"
  to "decided", write it down there and update `README.md`'s decided/open list.
- **Brand changes go through `docs/BRAND.md` first**, then the assets. Everything
  visual is regenerable from `web/brand/mark.svg` plus the two gradient stops.
- **The website + web app** live in `apps/` — see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
  for the decided stack, conventions, and the DB/auth build plans. Follow it.
- **`web/` at the repo root is brand assets + the original mockup** (the source for
  `docs/BRAND.md`), not the shipped site — that's `apps/web`. Fonts load from a CDN
  today; self-host before any deployment.
- **The desktop client is Rust, in `client/`** — see
  [`client/core/README.md`](client/core/README.md). Run `cargo test` there; the
  pnpm suites never touch it. Two rules that are easy to break silently:
  - **After changing a Zod schema**, regenerate the fixtures
    (`UPDATE_FIXTURES=1 pnpm --filter @hearthscale/protocol test`) and re-run
    `cargo test`, or the two protocol implementations drift apart.
  - **Keep the core portable.** A macOS-only dependency belongs under
    `[target.'cfg(target_os = "macos")'.dependencies]`; the Linux CI job exists
    to catch the ones that don't.
- **CI is two workflows, and `deploy.yml` is gated on one of them.** `ci.yml`
  runs the pnpm suites — on pull requests, and on every push to `main` because
  `deploy.yml` calls it as its first job. Lightsail is only reached when that
  job goes green (`workflow_dispatch` with `skip_checks` is the one way past
  it). `client.yml` runs the Rust suites, only when `client/**` or
  `packages/protocol/**` changes.
  **Testing and shipping are separate decisions**: every push to `main` is
  tested, while `deploy.yml`'s `shippable` job decides whether the diff can
  change a container image at all. Its list mirrors `.dockerignore` — see
  [`docs/mvp/SHORTCUTS.md`](docs/mvp/SHORTCUTS.md) §6.14 before editing either.

## Layout

See the repo layout table in [`README.md`](README.md).
