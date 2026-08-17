# Redesign handoff — what the design side needs after the extension platform

The input package for the UI/design-system redesign in Claude Design. The
current system carries over as the base; this document lists what the
extension platform (docs/mvp/13, built 2026-08-17) added or froze, so the
redesign accounts for it and the result reimplements cleanly.

## The three frozen contracts

These are public API the moment community themes and plugins exist. The
redesign may change any of them — but deliberately, never by accident,
because every change here breaks third-party work.

1. **Stable class names.** Every component carries an `hs-*` class on its
   root, with `data-variant` / `data-size` / `data-tone` / `data-state`
   hooks. The full table is `packages/ui/README.md` — that file is the
   contract. A redesigned component keeps its name unless the rename is a
   recorded decision (then: README, `.design-sync/config.json`
   `componentSrcMap`, and `conventions.md` all update together).
2. **The token set.** Themes restyle the product by overriding the
   variables on `.hs-app` (`packages/ui/src/theme.css`). The redesign
   should *say everything it can in tokens* — every color, radius, shadow,
   and type value that two components share belongs in a token, because
   that is exactly the surface community themes can reach. Widening the set
   is welcome; narrowing it breaks themes.
3. **The theme mechanism.** A theme declares `base: light | dark` and
   overrides tokens at `.hs-app[data-theme]` specificity; its stylesheet
   loads after ours and wins ties. Both palettes ship from day one — a
   redesign that only works in dark is half a redesign. The reference theme
   is `docs/design/theme-example/`.

## New surfaces the old design never saw

Everything below exists today as minimal app-level composition (inline
styles over `packages/ui` primitives). The redesign should promote each to
a designed, named component so the apps and plugins consume one vocabulary:

- **The workspace rail** — the view switcher on the desktop app's left
  edge. Appears only when a second view registers (chat, settings, and
  every plugin view). Currently a bare icon column
  (`apps/desktop/src/renderer/src/workspace.tsx`).
- **The title strip** — the window has no OS title bar. A 32px strip at
  the top is the drag area; Windows draws the three native caption buttons
  over its right corner (colors follow the theme's `--bg`/`--fg2`). Rules:
  the strip is themeable app surface, interactive children must opt out of
  drag, the right corner stays clear (`env(titlebar-area-*)` gives the
  safe area), and future content (tabs, avatar, plugin status items) lives
  here. Currently an empty div in `main.tsx`.
- **The settings surface** — central, one per app: an Appearance section
  (scheme + theme pickers), the plugin catalog (name, version, description,
  toggle), and one tab per plugin. Currently
  `apps/desktop/src/renderer/src/settings.tsx`.
- **The plugin consent card** — shown before a plugin enables, built from
  its manifest disclosures: network endpoints, files outside the data
  root, model downloads *with sizes*, cloud providers. This is a trust
  surface; it deserves deliberate design, not a generic modal.
- **Download progress for plugin models** — after consent, a model
  downloads in the background (progress exists on the control API; no UI
  shows it yet in the desktop app).
- **The cloud badge** — models served through a provider carry
  `location: "cloud"` in the contract, and the product promise is that a
  cloud path is *never* visually silent. The redesign must define the one
  treatment every surface uses.
- **The shell dashboard's plugin panels** — the inference client renders
  plugin-registered panels under its own sections
  (`apps/inference/shell/ui/src/plugins.tsx`); the reference is the
  provider key panel in `docs/design/provider-example/`.

## Rules the redesign must design *for*

- **Plugins compose from the design system.** Third-party views are built
  from these components and must look native by construction. That pushes
  the system toward strong generic primitives (cards, panels, fields,
  section headers, empty states) over page-specific one-offs.
- **Nothing is forced** (13, decision 10). Rail, panels, and status items
  are offers; an immersive view owns the whole surface with no chrome. The
  system needs to look right both inside the shell and in a total-takeover
  view.
- **The avatar is API, not artwork to edit.** `HearthAvatar` is driven by
  JSON specs, presets, colorways, and `--hs-eye`; the rig
  (`hearth-face.js`) is vendored from the design project and is never
  hand-edited. New presets and colorways come from the Face Lab and arrive
  by re-vendoring.

## The package to hand over

1. **A fresh design-system sync** — the Claude Design DS project
   (`.design-sync/NOTES.md`, project `c198c458-…`) last synced 2026-08-15,
   before all of this. Sync first so the design side starts from the real
   83-component library, then add anything new.
2. **This document.**
3. **The contract files, verbatim:** `packages/ui/README.md`,
   `packages/ui/src/theme.css`, `docs/DESIGN.md`, `docs/BRAND.md`.
4. **The three reference extensions** (`docs/design/theme-example/`,
   `plugin-example/`, `provider-example/`) — the third-party artifacts the
   system must serve.
5. **Current-state screenshots** in `docs/design/redesign-handoff/` —
   settings, the consent card, a plugin's immersive-ish view, and the shell
   dashboard, all under the Ember theme (proof the token pipeline works,
   and the look to beat).

## What "easy reimplementation" means, concretely

Ask the design side to deliver in this shape, and the code lands almost
mechanically:

- **Token changes as a diff against `theme.css`** — values for both
  palettes, new tokens named in the existing style (`--bg`, `--fs-chat`).
- **Component specs keyed by `hs-*` name** — for each: which tokens it
  consumes, its variants as `data-*` values, and both palettes. Existing
  name = restyle in place; new name = new component (with an `@category`
  tag and a `componentSrcMap` entry, per `.design-sync/NOTES.md`).
- **The new surfaces as components, not pages** — WorkspaceRail,
  TitleStrip, SettingsSurface, PluginConsentCard, PluginPanel, CloudBadge,
  DownloadRow — so desktop, shell, and plugins consume the same pieces.
- **No absolute layouts, no new fonts, no bundled assets** — system stack
  plus runtime JetBrains Mono, as today (`.design-sync/NOTES.md`, Fonts).
