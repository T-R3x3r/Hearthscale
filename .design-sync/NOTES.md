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

Inter Variable and JetBrains Mono are vendored: their woff2 files sit in
`packages/ui/src/fonts/` and `theme.css` declares them with `@font-face`, so
the interface and the mono captions render the same with no network.
`--font-app` leads with Inter, and the desktop's font picker can replace it
with a drop-in folder under `<shared>/fonts/`.
`--font-brand` is the wordmark's face and follows neither. A sync that prints
`[FONT_MISSING]` means the `@font-face` block was dropped.

## Known render warns

None. The last full validate was clean: 193/193 previews render, zero warnings.

`[GRID_OVERFLOW]` is never recorded here: it is a presentation fact, not a
defect, and it is answered rather than accepted. A story wider than the
product card's ~304px cell either narrows its stage or takes
`cfg.overrides.<Name>.cardMode: "column"`; a story that positions content
outside its cell (`position: fixed`, a portal) takes `"single"` with a
`primaryStory`.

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
- **`componentSrcMap` rots.** It names every exported component explicitly — 149
  today. A rename in `packages/ui/src` that isn't mirrored there drops the
  component to `general` with no doc; a deletion leaves a dead entry. Add an
  entry AND an `@category` tag on the exported symbol itself with every new
  component (TimelineCollapse landed without the tag, and UnknownPart carried
  one that a file-level comment held out of reach; both fell into `general`
  until fixed).
- **`conventions.md` names tokens, classes and components explicitly.** All of
  them verified against the build on 2026-09-08. Re-verify after any rename —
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

## Re-sync 2026-09-08 — the vocabulary the theme system needs

`.design-sync/conventions.md` now carries the whole of what a theme rewrites:
the 42 shape, border, depth, material, type, motion, hover/press and focus
tokens with their built-in values; the four-layer cascade
(`hs.base` → `hs.theme` → `hs.colourway` → `hs.guard`); the radius role names;
the motion grammar; the rule that no inline `color`, `opacity`, `background`,
`border-radius`, `border`, `box-shadow`, `padding`, `gap`, `height` or
`min-height` may sit on an element carrying an `hs-*` class a base rule also
styles; the two icon vocabularies with their role lists (83 interface roles in
`shell-icons.tsx`, 20 transcript roles in `chat-icons.tsx`); and the boundary
that the house corner rule binds the built-in look and every new surface but
**not** a theme — the community Cupertino theme departs from it on purpose. Four sites
that keep a literal are named there with their reasons.

**`componentSrcMap` is complete against `packages/ui/src/index.ts`:** 193
components, 193 previews, no floor cards. `DescribedImage` and `UnknownPart`
were the two exported components never mapped; `StreamingIndicator`,
`SystemMessage` and `TypingDots` are gone with their components. `HelpIcon` and
`StackedLockup`, open since the 2026-08-17 pass, have authored previews at last.
43 previews were authored in this pass — 20 marks, the settings row vocabulary
(`NavHeader`, `NavRow`, `SettingsTitle`, `SettingsSection`, `SettingsSearch`,
`SettingsSelect`, `ToggleRow`, `InfoRow`, `ModeChip`, `SettingsButton`,
`HelpTip`), the two shell overlays, `MSub`, `UiIcon`, `HelpIcon`,
`StackedLockup`, `LiveStatus`, `ArtifactCard`, `Chart`, `Diagram`,
`DescribedImage` and `UnknownPart`.

**A file-level JSDoc does not carry `@category`.** `UnknownPart`'s block sat
above the `import`, so the tag reached nothing and the component landed in
`general`. The doc comment has to sit directly on the exported function.

**Run result.** Verdict v2 `ok: true`, anchor `ok`, all four stages green
(build → diff → validate → capture). 88 unchanged, 46 changed, 59 added,
3 removed; render check clean across 193 with zero warnings. Every component in
`pendingGrade` graded good, so the list is empty. `upload.any` is true: 114
components, 18 delete paths, plus the bundle, the styling and the sidecar.
That upload never ran: the remote anchor still described the 2026-08-30
bundle when the 2026-09-17 pass fetched it.

## Re-sync 2026-09-17 — the glass frame is the one palette

Two uploads in one pass. The first carried the 2026-09-08 backlog plus ten
new previews (the five `ModelBrowser` parts, `SelectionDialog`, four glyphs)
and deleted `StreamingIndicator`, `SystemMessage`, `TypingDots`. The second
followed the cleanup Simon asked for: only the desktop's glass design in the
design system.

What changed in the package (`393644e`, `4903926`, `516b7cc`):

- 61 components and glyphs no surface rendered were deleted: the
  pre-greenfield transcript cards, `Composer`, `Menu`, `Sheet`,
  `SegmentedControl`, `SettingRow`, `PageHeader`, `SidebarItem`,
  `ConversationRow`, `GoldLink`, `ListRow`, `StackedLockup`, `Avatar`,
  `SectionLabel`, `TurnMark` and three glyphs.
- `ThemeRoot` renders `.hs-shell`. The cream/navy/gold `.hs-app` palette and
  the block that mapped `--fg`, `--gold`, `--panel`, `--r-lg` … onto shell
  tokens are gone; every caller reads `--text`, `--accent`, `--win`,
  `--r-card` … directly. The landing site and the api link page changed look
  with it (the landing is due an overhaul). The desktop frame keeps its
  `data-collapsed` / `data-rdrag` / `data-sdrag` / `data-vswitch` states on
  `.hs-shell-frame`.
- `icons.tsx` (the hand-drawn 20-viewBox set) is gone; `ChevronUpGlyph`,
  `ShieldGlyph` and `MenuGlyph` were added for the roles it alone covered,
  and `StatusDot` has its own file.
- `conventions.md` was rewritten to lead with the shell scope; it no longer
  names the shader pictures (`@hearthscale/ui/shaders` is not in the bundle)
  or `ConnectorMark` (an `apps/desktop` component). Kept at ~21k characters so
  the README stays under the app's 32k prompt window.

The Claude Design project's own canvases and uploads from August
(`templates/explorations`, `templates/avatar`, `templates/thinking-indicator`,
`design_handoff_thinking_indicator`, `guidelines/redesign-handoff`,
`uploads/*`, 57 files) were deleted on Simon's decision; nothing of them is
in the repo.

**Run result.** Verdict v2 `ok: true`, anchor `ok`, 149 components, render
check 149/149 clean, all grades carried forward. Upload: 759 files written,
392 deleted, anchor last. The remote holds exactly the build plus the app's
own `_ds_manifest.json` and `_adherence.oxlintrc.json`.

Two things this pass could not do:

- The desktop window was not inspected after the palette merge (screen access
  was declined and the renderer needs Electron). The change is the mechanical
  rewrite the deleted remap block already performed, and the landing renders
  whole on it, but the first desktop launch after `4903926` deserves a look.
- The Server dashboard UI cannot be previewed standalone: `main.tsx` awaits
  the daemon's token before it mounts.

Recipe notes: the remote's `_ds_sync.json` comes back through `get_file` as
one JSON string — write it to `.design-sync/.cache/remote-sync.json` before
the driver run. `--entry` is cwd-relative: `packages/ui/dist/index.js`. The
`finalize_plan` delete list takes globs, so `components/**` and `_preview/**`
cover a long diff; `delete_files` still takes explicit paths, 250 per call.
