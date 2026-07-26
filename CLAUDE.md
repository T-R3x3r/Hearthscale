# CLAUDE.md

See [`AGENTS.md`](AGENTS.md) for how to work in this repo.

Key point: most of the product is now **decided and built**, not open. The name,
the design guidelines (`docs/BRAND.md`), the naming rationale (`docs/NAMING.md`),
the product scope (`docs/PRODUCT.md`), and the hosting and stack architecture
(`docs/ARCHITECTURE.md`, decided 2026-07-25) are all settled — follow them rather
than re-deciding. **Pricing and legal are the open areas** and must not be
assumed; the mockup's numbers are invented placeholders.

**Two workspaces, not one.** pnpm covers `apps/` and `packages/`; `client/` is a
**separate Cargo workspace** that no `pnpm` command builds or tests — use `cargo`
there. `web/` at the repo root is brand assets and the original mockup, not the
shipped site; that's `apps/web`.
