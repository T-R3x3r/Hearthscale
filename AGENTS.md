# Working in this repo

For humans and coding agents. Read this before making changes. It's short on
purpose.

## What this is

Hearthscale — "one click to bring your local AI online." Right now the repo holds
a **locked brand identity** and a **mockup marketing site**. The product itself
does not exist yet.

## The one rule that matters

**Only three things are decided. Respect them; don't invent the rest.**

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

**Everything else is open and must not be assumed** — product architecture, tech
stack, hosting, how inference is actually exposed, pricing, legal. The mockup site
contains placeholder copy and invented pricing; do **not** treat anything in it as a
product or architecture decision. If a task requires choosing in an open area,
surface it for a human decision instead of guessing.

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
