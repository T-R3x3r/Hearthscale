# CLAUDE.md

See [`AGENTS.md`](AGENTS.md) for the full guide: the layout, the commands and
the decided canon. The plan is [`docs/launch/`](docs/launch/). The
rules below are the ones that must never be missed.

## Code principles

**1. Comments describe the code, and nothing else.** Every comment must stand
alone. Never refer to the conversation, the request, a review, or the change
history — no "as discussed", "per the user", "new behavior", "previously", "no
longer", "for now". A reader who sees only the file, with no knowledge of any
chat, must fully understand the comment. Keep comments to an absolute minimum;
a comment states a constraint the code cannot show, and is never an excuse for
a shortcut or a workaround.

**2. No dead code.** No unused exports, unreachable branches, orphaned files,
commented-out blocks, or code left stranded by another change. No stubs for
capabilities nothing calls. If a change makes something pointless, delete it in
the same change.

**3. No backwards compatibility, no graceful fallbacks.** Anything that no
longer matches the main idea gets deleted and replaced. No compatibility shims,
no aliases kept so old callers keep compiling, no migration code for old
formats, no fallback branch keeping an old design alive, no invented default
hiding a missing input. Ordinary runtime error handling is not a fallback.

**4. No programmatic tests.** No unit, integration, or browser tests.
Verification is by hand, on the real machine, through the real UI. The vitest
suites in `apps/api` and `packages/db` are frozen pre-greenfield code — do not
extend them.

**5. Simplest wins.** Choose the simplest implementation that fully meets the
current requirement. No speculative abstraction. Grow the system in layers on
top of something that already works. Reach for the dependencies already in the
project before adding or writing your own.

## Context

Branch **`main`** carries the product: the solo rebuild that ran on
`feat/greenfield` from 2026-08-16, fast-forwarded into `main` on 2026-09-14 with
the launch plan in `docs/launch/` partly built. Nothing of the earlier product
remains. A push to `main` deploys nothing: the site and the api ship only when
`deploy.yml` is dispatched by hand, and a `v*.*.*` tag publishes a release.
Neither workflow runs tests, so nothing is checked automatically.

**Three workspaces.** pnpm covers `apps/*`, `apps/inference/shell/ui`,
`apps/installer/ui`, `bundled/*/ui`, `packages/*` and `tools/*`.
`apps/inference` and `apps/installer` are separate Cargo workspaces that no
pnpm command touches — use `cargo` there, and always set `CARGO_TARGET_DIR`
outside the repo, because Dropbox's file locks break builds in place.

`web/brand/` holds the brand assets; the shipped site is `apps/landing`. The
design vocabulary's source of truth is `.design-sync/`; `packages/ui`
implements it and is the only source of UI components. Every icon comes from
Remix Icon (https://remixicon.com/), named in `packages/ui/src/shell-icons.tsx`
or `chat-icons.tsx`, never drawn by hand; the two named exceptions are the four
caption rectangles and `BrandMark`'s vendor logos.

**The plan of record is `docs/launch/`**: its `README.md` is the build order,
`01-…` to `13-…` are the category plans, `OPEN-QUESTIONS.md` records every
decision with its date, and `NOT-BUILT.md` is the register of what was not
built, not built as the plan wrote it, or not verified.
`docs/SOMEDAY.md` holds deferred ideas with their
triggers. `docs/archive/` holds `PLATFORM.md` and `DESKTOP.md`, replaced on
2026-09-06; nothing in the archive binds a slice, and nothing is written back
into it. A decision that is in no plan is not decided. Nothing else in `docs/`
exists.

**Pricing** is decided as the site states it (`OPEN-QUESTIONS.md`,
2026-09-18: free, a 5 USD Supporter plan, a 20 USD / 200 USD licence for
organisations); cloud models and every other paid service stay undecided and
must not be assumed. There are no legal gates. Everything a launch plan
decides is settled — follow it rather than re-deciding.
