# Working in this repo

For humans and coding agents. Read this before making changes. It's short on
purpose.

## What this is

Hearthscale — "one click to bring your local AI online." The repo holds a
**locked brand identity**, a **live marketing site**, and the **MVP
implementation**: the wire protocol ([`packages/protocol`](packages/protocol/)),
the broker ([`apps/broker`](apps/broker/)), and a device emulator
([`packages/fake-device`](packages/fake-device/)). One pnpm workspace — the
former nested `mvp/` workspace was merged in on 2026-07-25.

The marketing site, the signed-in web app, and the broker are all deployed and
verified in production as of 2026-07-25. The desktop client (`client/`) does not
exist yet and is the only missing MVP component.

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

**Everything else is open and must not be assumed** — pricing and legal above
all. The mockup site contains placeholder copy and invented pricing; do **not**
treat anything in it as a product decision where it conflicts with
`docs/PRODUCT.md`. If a task requires choosing in an open area, surface it for a
human decision instead of guessing.

Known compromises in the MVP are catalogued with severity in
[`docs/mvp/SHORTCUTS.md`](docs/mvp/SHORTCUTS.md) — read it before treating any of
the product code as production-ready.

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

## Layout

See the repo layout table in [`README.md`](README.md).
