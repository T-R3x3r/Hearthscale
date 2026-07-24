# Working in this repo

For humans and coding agents. Read this before making changes. It's short on
purpose.

## What this is

Hearthscale — "one click to bring your local AI online." The repo holds a
**locked brand identity**, a **mockup marketing site**, and the **MVP
implementation** in [`mvp/`](mvp/).

## The one rule that matters

**Only four things are decided. Respect them; don't invent the rest.**

1. **Name** — Hearthscale (short form "Hearth"). Don't rename anything.
2. **Design & brand** — everything in [`docs/BRAND.md`](docs/BRAND.md) is canon:
   the mark, the Molten Gold palette (`#ffd074` → `#ff9d2e`), Space Grotesk +
   JetBrains Mono, and the flat/industrial art direction (no gradient backgrounds,
   no glows, hard hairlines, square corners, gold only as solid fills).
3. **Naming rationale** — [`docs/NAMING.md`](docs/NAMING.md).
4. **Product scope & MVP architecture** — [`docs/PRODUCT.md`](docs/PRODUCT.md):
   one-click zero-knowledge, own bundled engine, web-UI-only chat for the MVP,
   OpenAI-compatible API post-MVP. Implementation plans in
   [`mvp/docs/`](mvp/docs/00-overview.md).

**Everything else is open and must not be assumed** — pricing, hosting/infra
vendors, legal. The mockup site contains placeholder copy and invented pricing;
do **not** treat anything in it as a product decision where it conflicts with
`docs/PRODUCT.md`. If a task requires choosing in an open area, surface it for a
human decision instead of guessing.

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
