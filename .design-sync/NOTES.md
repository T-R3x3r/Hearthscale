# design-sync notes — @hearthscale/ui → Hearthscale Design System

Project: https://claude.ai/design/p/c198c458-2e24-4b74-9e5d-c85efb63127c
(The "Hearthscale App Redesign" project `e3ac55af-…` is the original design
**study**, type `PROJECT_TYPE_PROJECT`. It can never be a design system — that
type is fixed at creation — so this sync has its own project.)

## Where the library came from

`packages/ui` was created for this sync (2026-07-31). It is an extraction of
the shipped markup in `apps/web/src/app/**`, not a reimplementation: every
component's classes and inline styles were lifted from the running app. Two
deliberate decouplings so the DS has no app dependencies:

- `GoldLink` takes `href` instead of react-router's `to`.
- `PageHeader` / `RelayIndicator` take a `relayStatus` prop instead of reading
  `useAppData()`.
- `CodeBlock` takes `code` + `language` props instead of being react-markdown's
  `pre` renderer.

One intentional drift: the app's header and modal-close buttons are 32px and
28px; `IconButton` normalises to 30px (`size="md"`). Everything else is
pixel-identical.

**`apps/web` does not consume `packages/ui` yet.** Until it does, a change to
one must be mirrored in the other or the DS drifts from the product.

## Repo-specific gotchas

- **Never build `ds-bundle/` inside the repo.** Dropbox holds file locks and
  `package-build.mjs` dies with `EBUSY: rmdir 'ds-bundle/components'`. Build to
  `C:/Users/Bebob/hearthscale-ds-bundle` (outside Dropbox, outside AppData —
  AppData reads on this machine go through a stale sandbox mirror). Pass that
  path to both `--out` and `finalize_plan`'s `localDir`.
- **Component grouping needs `componentSrcMap`.** Groups come from the JSDoc
  `@category` tag, which the converter only reads once a component is matched to
  a source file — and the fuzzy find only matches `<Name>.tsx`. This library
  puts several components per file (28 icons in `icons.tsx`), so every component
  is pinned explicitly in `config.json`. **Add a `componentSrcMap` entry and an
  `@category` tag whenever you add a component**, or it lands in `general`.
- **Preview layout glue must be inline styles, not utility classes.** Tailwind
  only scans `packages/ui/src/**/*.tsx`, so a class used solely in
  `.design-sync/previews/` is never compiled and renders as nothing.
- **Overlays need a containing block in their preview.** `Modal` and `Sheet`
  use `position: fixed`; without a wrapper carrying `transform: translateZ(0)`
  they escape the preview card (Modal clipped, Sheet entirely off-screen). Both
  previews wrap in a fixed-size stage — keep it.
- **Playwright:** the repo's cached chromium is build 1217, which is pinned by
  playwright 1.59.1. `.ds-sync` installs exactly that version; a newer one fails
  with "Executable doesn't exist".
- **pnpm:** `@parcel/watcher` (a `@tailwindcss/cli` optional dep) is set to
  `false` in `pnpm-workspace.yaml` `allowBuilds`. Without that entry every
  `pnpm run` in the workspace fails with `ERR_PNPM_IGNORED_BUILDS`.

## Fonts

The product ships no font files. `--font-app` is the native system stack, and
JetBrains Mono is fetched at runtime from Google Fonts — exactly as
`apps/web/index.html` loads it. `theme.css` carries the same `@import url(...)`,
which turns `[FONT_MISSING]` into the informational `[FONT_REMOTE]`. If a
sync ever prints `[FONT_MISSING]` again, that `@import` was dropped.

## Known render warns

None. The last full validate was clean: 62/62 previews render, zero warnings.

## Re-sync risks

- **Drift between `apps/web` and `packages/ui`** is the big one. Nothing
  enforces it: no test compares them, and the app still renders its own copies.
  A redesign of the app will silently leave this DS describing the old product.
- **`componentSrcMap` rots.** It names all 62 components explicitly. A rename in
  `packages/ui/src` that isn't mirrored there drops the component to `general`
  with no doc; a deletion leaves a dead entry.
- **The mono font is network-dependent.** If Google Fonts is unreachable where
  the design agent renders, every mono caption falls back to the system mono.
  Shipping the OFL woff2 under `cfg.extraFonts` would remove that dependency.
- **`conventions.md` names tokens, classes and components explicitly.** All of
  them verified against the build on 2026-07-31. Re-verify after any rename —
  a wrong name there makes the design agent emit vocabulary that resolves to
  nothing, and nothing downstream catches it.
- **`IconButton` has no 32px size.** If the app is ever refactored onto this
  library, the 2px difference in the page header and modal close is the one
  place pixels move.
