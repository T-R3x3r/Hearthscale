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

**Consumption status (2026-09-01):** `apps/landing` and `apps/desktop` import
`@hearthscale/ui`; the old web app is deleted. `packages/ui` is the sole source
of UI components for every surface (`docs/archive/PLATFORM.md` §2, rule 13), and this
folder is the source of truth for the design vocabulary the package implements.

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

## The avatar (2026-08-12)

`HearthAvatar` wraps the `<hearth-face>` custom element defined by
`packages/ui/src/hearth-face.js`. That file is **vendored byte-for-byte** from
the design projects' shared rig, where the Face Lab authors animations against
the identical script. Never edit it in the package — re-copy it from the design
project and re-run the build; `packages/ui/scripts/vendor-rig.mjs` copies it
into `dist/` after tsc, and `src/hearth-face.d.ts` is the module shim that lets
the side-effect import typecheck without `allowJs`.

Current copy (2026-08-13): from the landing project
(`4b3b1928-f2bc-42e6-a818-20d9e494aed5`, `hearth-face.js`). This revision
replaced the automatic backdrop detection and `eye-ink` attribute with overlay
eye rects driven by the `--hs-eye` CSS variable — the host paints the eyes by
setting that variable (the landing uses `#0d1219`); unset, the eyes are true
holes.

## Re-sync 2026-08-15 — the agent surface shipped

The pending backlog is cleared: all 83 components (the rewritten `Composer`,
the agent set, the five new icons, `HearthAvatar`, `HearthPulse`) are synced,
every one with an authored, graded preview — zero floor cards. All new
components have `componentSrcMap` entries and `@category` tags
(`TimelineCollapse`'s tag was added in `packages/ui/src/Timeline.tsx`).
Wide agent cards carry `cardMode: "column"` overrides in `config.json` —
keep that override when adding similar full-width transcript cards.

## Re-sync 2026-08-17 — the extension platform froze the theme API

29 components re-uploaded (the `hs-*` class-name freeze with
`data-variant`/`size`/`tone`/`state` hooks, `ThemeRoot`'s `themeCss`/
`themeBase`, `HearthPulse`'s `className`), plus styling (`--fs-chat`,
`--lh-chat`), bundle and aux. Render check 85/85 clean, nothing to grade.
Two rot cases fixed during the run: `HelpIcon` and `StackedLockup` were
missing from `componentSrcMap` (entries added), and `Lockup`'s doc block
— with its `@category Brand` tag — was attached to `StackedLockupProps`
in `Logo.tsx` instead of the `Lockup` function, dropping it to `general`
(doc moved onto the function; verify the card sits in brand after the
next sync too). `conventions.md` gained the chat-type tokens and the
stable-class-name rule. New in the project: `guidelines/redesign-handoff.md`
and its screenshots — the brief for the redesign pass.

## Re-sync 2026-08-26 — the shell primitives joined the library

The desktop shell's shared primitives moved from `apps/desktop/src/renderer/
src/shell/` into `packages/ui` and synced: `shell-icons.tsx` (the 45-glyph
solid-mark set plus `TurnMark`) and `ShellMenu.tsx` (`MenuSurface`, `MItem`,
`MDivider`, `MSection`, `Tip`, plus the non-component `anchorFrom`/
`MenuAnchor`). 51 new components uploaded with authored previews and grades;
136 total, render check clean. Shell previews wrap their stage in an
`.hs-shell` div for the token scope — the DS preview environment renders
them in the light colorway. The big shell surfaces (Shell, Sidebar,
TitleBar, ChatView, RightPanel, SettingsModal) stay app-side composition;
only the reusable vocabulary lives in the package.

## Re-sync 2026-09-04 — the shell's icons are Remix Icon

The hand-drawn solid-mark set in `shell-icons.tsx` was replaced by Remix
Icon (https://remixicon.com/, Apache-2.0), fill variants with line variants
for arrows, chevrons, folders and search; the four sidebar and panel
rectangles stayed. Each glyph names its Remix icon and
`scripts/remix-icons.mjs` writes the path table from the `remixicon`
package. The preview files describe their glyph as a Remix Icon. The
transcript's tool marks (`chat-icons.tsx`) are a separate vocabulary.

## Re-sync risks

- **Drift between the apps and `packages/ui`** is prevented only by code
  review: `apps/desktop` must never render its own copies of a pattern the
  package holds.
- **`componentSrcMap` rots.** It names all 83 components explicitly. A rename in
  `packages/ui/src` that isn't mirrored there drops the component to `general`
  with no doc; a deletion leaves a dead entry. Add an entry AND an `@category`
  tag with every new component (TimelineCollapse landed without the tag and
  fell into `general` until fixed).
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

## Re-sync 2026-08-30 — the shell's window frame and its prose

One new component, `WinRestoreGlyph` — the second face of the middle caption
button, shown while the window is maximized. Pinned in `componentSrcMap` and
given an authored preview with both stories (rest/hover, and the pair the
button swaps between).

`shell-icons.tsx` gained `captionStroke()`, which every `Win*Glyph` now strokes
with: a whole device pixel, as the system strokes its own. The close cross
takes it at 1.3, runs corner to corner of its box, and is drawn unsmoothed —
that copies the mark Electron paints over the hovered close button, and without
the copy the mark visibly thickens under the pointer. The multiplier is matched
to ink laid down, not to the width Electron asks for; its rasterizer puts down
about a third more than the number suggests.

`theme.css` changes worth knowing:

- `--capt` (caption symbol ink) and `--scroll` / `--scrollhov` are new tokens
  in both colorways. `--capt` is deliberately dimmer than `--mut`: it matches
  the help/profile/settings icons, which the window buttons sit beside.
- Scrollbars moved under `.hs-shell` so they outrank the legacy `.hs-app`
  rules, lost their stepper arrows, and dropped `scrollbar-width` /
  `scrollbar-color` entirely — setting either makes Chromium ignore every
  `::-webkit-scrollbar` rule.
- `.hs-md` is the markdown prose block for assistant replies (headings, lists
  with their markers restored past Tailwind's preflight, code, tables, quotes).
- `.hs-jump` fades and lifts instead of `display: none`; `.hs-stitle`'s fade is
  always on and widens on hover.

`conventions.md` gained the shell token table — the first time the `.hs-shell`
scope is written down for the design agent, and the list a community theme
overrides — plus four house rules: one kind of tooltip (never a `title`
attribute), the constant small corner radii, scrollbars as furniture, and the
caption symbols being the system's buttons with our marks.

The shell surfaces (TitleBar, Shell, ChatView, RightPanel, Sidebar,
SettingsModal) stay app-side composition, as before; only the vocabulary they
use lives here.

**Run result.** Verdict v2 `ok: true`, anchor `ok`, all four stages green
(build → diff → validate → capture). 136 unchanged, 0 changed, 1 added
(`WinRestoreGlyph`), 0 removed; render check clean across 137 with zero
warnings, so the "known render warns: none" line above still holds.
`pendingGrade` was `WinRestoreGlyph` alone — both its stories graded good.
Uploaded 15 files: the new component's four plus its preview, `WinCloseGlyph`
re-emitted for the new cross geometry, the bundle, `styles.css`, the README
and the sidecar. 137 components on the project now.

Two gotchas for the next run, both cost a failed attempt here:

- **`--node-modules` wants `apps/desktop/node_modules`.** pnpm leaves the repo
  root sparse (no `react` there), and `packages/ui/node_modules` has react but
  not the `@hearthscale/ui` self-link the d.ts reader opens. A consumer app's
  tree has both.
- **The previous bundle at `C:/Users/Bebob/hearthscale-ds-bundle` still held the
  last `_ds_sync.json`,** byte-identical to the remote's. Copy it aside before
  building — the build overwrites it — and pass the copy as `--remote`. That
  spares fetching the anchor through the agent's context, and without an anchor
  every component captures and re-grades.

**Still open:** `HelpIcon` and `StackedLockup` are in `componentSrcMap` with no
preview under `.design-sync/previews/` (137 mapped, 135 previews). They came in
with the 2026-08-17 pass and have carried floor cards since.
