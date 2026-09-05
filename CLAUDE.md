# CLAUDE.md

See [`AGENTS.md`](AGENTS.md) for the full guide: the layout, the commands and
the decided canon. The plan is [`docs/PLATFORM.md`](docs/PLATFORM.md). The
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

Branch **`feat/greenfield`** — a solo rebuild that **merges to `main` once the
launch plan in `docs/launch/` is built**, and not before. `main` still carries
the pre-greenfield product; none of it exists here. There are no CI workflows, so nothing is checked automatically.

**Two workspaces.** pnpm covers `apps/*`, `apps/inference/shell/ui` and
`packages/*`. `apps/inference` is a separate Cargo workspace that no pnpm
command touches — use `cargo` there, and always set
`CARGO_TARGET_DIR` outside the repo, because Dropbox's file locks break builds
in place.

`web/brand/` holds the brand assets; the shipped site is `apps/landing`. The
design vocabulary's source of truth is `.design-sync/`; `packages/ui`
implements it and is the only source of UI components. Every icon comes from
Remix Icon (https://remixicon.com/), named in `packages/ui/src/shell-icons.tsx`,
never drawn by hand.

**Three documents are canon**: `docs/PLATFORM.md` (the platform plan, dated
decisions, the build order, what is open), `docs/DESKTOP.md` (the desktop
client plan: the shell, its settings, sidebar and transcript, and the platform
pieces those need) and `docs/SOMEDAY.md` (deferred ideas with their triggers).
`docs/launch/` holds the pre-launch plan: its README is the build order, its
numbered files are the category plans, and `OPEN-QUESTIONS.md` is what the
user must still decide. It proposes; nothing in it is decided until a slice
lands and writes its canon changes into the three documents. Nothing else in
`docs/` exists. A decision that is in neither plan is not decided.

**Pricing and legal are the open areas** and must not be assumed. Everything
`PLATFORM.md` decides is settled — follow it rather than re-deciding.
