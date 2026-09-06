# Themes: research digest

Date: 2026-09-05. Topic: a theme system for a desktop app whose look a dropped-in folder must restyle fully.

**Verified** means read from the source, the docs or the local code on this date. **Inferred** is marked as such.

## 1. Cupertino (aaaaalexis/obsidian-cupertino)

Verified from the GitHub API, `README.md`, `manifest.json`, `versions.json`, `src/theme.scss`, `src/app/root.scss`, `src/color-schemes/cupertino.scss`, `src/elements/baseline.scss`, `src/elements/cupertino.scss` and the compiled `theme.css`.

- Licence **MIT** (`LICENSE.txt`, and the API reports `spdx_id: MIT`). Values, selectors and structure can be copied; keep the copyright notice. 1,247 stars; last push 2026-07-31; "Best Theme, Obsidian Gems of the Year 2024".
- Files at the root: `manifest.json` (208 B), `theme.css` (322,626 B, compiled), `versions.json`, `cupertino.png` (the 512x288 gallery screenshot), `README.md`, `LICENSE.txt`, `src/`. No JavaScript. No `@font-face`. No remote asset.
- `manifest.json`: `{"name":"Cupertino","version":"3.2.12","minAppVersion":"1.13.4","author":"Alexis C","authorUrl":"https://github.com/aaaaalexis","fundingUrl":"https://www.buymeacoffee.com/sevenaxis"}`. `versions.json` maps theme version to minimum app version: `{"3.2.12":"1.13.4","3.2.1.0":"1.11.0","3.0.6":"1.8.0"}`.
- Source structure (`src/theme.scss`, 47 `@use` lines): `app/` (root, icons, tabs, sidedock, dialog, prompt, settings, status-bar, empty-state, mobile, core-plugins, community-plugins, style-settings), `editor/`, `layouts/` (classic, cupertino, macos, fusion), `elements/` (baseline, cupertino, cupertino-dialog, cupertino-settings, cupertino-prompt, cupertino-mobile, fluent, material, adwaita), `features/` (12 opt-in features), `color-schemes/` (adwaita, cupertino, material). One SCSS build produces the single `theme.css` Obsidian requires.
- **Adaptive mode.** The theme carries four element sets and picks one by platform body class: `body:is(.mod-macos, .adaptive-mode-off)` gets Cupertino, `.mod-windows` gets Fluent, `.mod-linux` gets Adwaita or Material. This is why the file is 322 KB: it is four themes in one.

### What Cupertino changes, and by which hooks

| Area | Hook (variable or selector) | Value (verified) |
| --- | --- | --- |
| Backgrounds | `--background-primary`, `--background-primary-alt`, `--background-secondary`, `--background-secondary-alt` on `body:is(.mod-macos,.adaptive-mode-off).theme-light:not(.is-mobile)` and `.theme-dark` | light `#fff`, then `color-mix(in srgb, var(--background-primary), black 3% / 5% / 8%)`; dark `#1e1e1e`, then `color-mix(... white 3% / 5% / 8%)` |
| Text | `--text-normal`, `--text-muted`, `--text-faint` | light `#262626 / #737373 / #bfbfbf`; dark `#dddddd / #9a9a9a / #565656` |
| Semantic colours | `--color-red-rgb` ... `--color-pink-rgb` (8 triplets per scheme) | Apple HIG system colours, e.g. blue `0, 136, 255` light, `0, 145, 255` dark |
| Hover fill | `--interactive-normal`, `--interactive-hover` | `hsl(0 0% 0% / 5%)` light, `hsl(0 0% 100% / 5%)` dark; mobile `rgba(118,118,128,12%)` / `rgba(120,120,120,20%)` |
| Border | `--background-modifier-border: rgba(var(--mono-rgb-100), 0.075)`, `--input-shadow: inset 0 0 0 var(--input-border-width) var(--background-modifier-border)` | borders drawn as inset rings, not `border` |
| Radius scale | `--radius-modifier: 1`; `--radius-s/m/l/xl: calc(8px/12px/20px/28px * var(--radius-modifier))`; `--input-radius: var(--radius-s)`; `--button-radius`; `--clickable-icon-radius: 100vh` (pill icon buttons); `--tag-radius: 8px`; `--checkbox-radius: 100px`; `--modal-radius: var(--radius-l)` | one variant block sets 16/16/24/32 |
| Corner shape | `--corner-shape: superellipse(1.1)`; `--search-input-corner-shape: var(--corner-shape)`; `.clickable-icon { corner-shape: round }` | the CSS `corner-shape` property (Chromium 139+; verify against the shipped Electron) |
| Shadow scale | `--shadow-s: rgba(0,0,0,.08) 0 12px 24px -4px, rgba(0,0,0,.04) 0 8px 16px -4px`; `--shadow-l: 0 14px 62px #00000040`; `--shadow-tactile: rgba(0,0,0,.04) 0 2px 8px -2px, rgba(var(--mono-rgb-100),.04) 0 2px 4px -2px`; `--shadow-xs`, `--shadow-base/edges/surface` per scheme | clickable icons get `box-shadow: var(--shadow-xs); background-color: var(--raised-background)` |
| Blur | `--blur-s/m/l: blur(2px/4px/8px) saturate(1.5) brightness(1.025)`; `--blur-background: rgba(255,255,255,.5)` light, `rgba(255,255,255,.075)` dark; `.is-translucent { --blur-*: none !important }` | blur is removed when the OS window is already translucent |
| Translucency | `--translucent-light-opacity: 0%`, `--translucent-dark-opacity: 0%`, `--workspace-background-translucent: rgb(from var(--background-secondary) r g b / var(--translucent-*-opacity))`, `--background-modifier-cover: rgba(0,0,0,.35)` | pairs with the "Pseudo Mica" plugin the README recommends |
| Fonts | `--font-interface-theme: "SF Pro"`, `--font-text-theme: "SF Pro"`, `--font-ui-modifier: 0px`, `--font-ui-smaller/small/medium/large: calc(12/13/15/20px + var(--font-ui-modifier))`, `--bold-modifier: 300` | SF Pro is named, never bundled (Apple's font licence forbids shipping it) |
| Icons | `--icon-size-modifier: 0px`, `--icon-xs/s/m/l/xl: calc(14/16/16/16/32px + modifier)`, `--icon-stroke-modifier: 1`, `--icon-*-stroke-width: calc(2.25/2/2/2/1.25px * modifier)`, `--icon-opacity: 1`; path surgery `.lucide-folder-closed path[d="M2 10h20"] { display: none }`; caption buttons replaced with `-webkit-mask-image: url("data:image/svg+xml,...")` | Obsidian icons are Lucide strokes, so stroke tokens exist |
| Hover/press | `.clickable-icon:active svg.svg-icon { scale: .75; opacity: .75 }`; tab icons `:hover { transform: translateY(1px) }`; nav buttons `translateX(-1px)`; `.status-bar:hover { box-shadow: var(--shadow-s) }` | motion is skipped under reduced motion and on mobile |
| Motion | `--anim-speed-modifier: 1`; `--anim-motion-baseline: cubic-bezier(0.32, 0.72, 0, 1)`; `--anim-duration-superfast/fast/moderate/slow: calc(80/160/320/480ms * modifier)`; `@keyframes workspaceLeafIn / menuIn / modalIn` | the Apple spring-like ease |
| Texture | none: no noise; gradients only (`.status-bar::before radial-gradient(...)`, callouts `linear-gradient(hsl(from var(--callout-color) h s l/0.1), ... 0.175)`) | an empty-state illustration is a masked data-URL SVG |
| Spacing/density | `--density-modifier: 1`, `--side-padding: 20px`, `--p-spacing: 1rem`, `--input-height: 24px` (48px mobile), `--toggle-width: 36px`, `--frame-right-space: 144px` on Windows/Linux | |
| Code | `--code-normal/comment/function/keyword/...` per scheme | |
| User settings | `/* @settings ... */` block for the Style Settings plugin: 13 `class-toggle` entries (tinted sidebar, hover ribbon, focus view, reduce motion, ...) and two `variable-number-slider` entries (`font-ui-modifier` -8..8, `icon-size-modifier` -4..4) | |

Conclusion: about 80 % of Cupertino's effect is token values. The remaining 20 % is selector work on Obsidian's class names (tabs, sidedock, dialogs, mobile) and icon path surgery. Cupertino also uses `!important` in places, against Obsidian's own guideline.

## 2. Obsidian's theme system

Verified from docs.obsidian.md (Build a theme, Theme guidelines, Submit your theme, Embed fonts and images, Manifest, CSS variables) and obsidian.md/help (Themes, CSS snippets).

- **Folder.** `<vault>/.obsidian/themes/<Name>/` with `manifest.json` and `theme.css`. The folder name must equal `manifest.name`. `manifest.json` changes need a restart; `theme.css` changes apply live in development.
- **Manifest** (shared with plugins): required `name`, `version` (semver), `minAppVersion`, `author`; optional `authorUrl`, `fundingUrl` (string or map). Plugins add `id`, `description`, `isDesktopOnly`.
- **Variables.** Documented under five groups: Foundations (Borders, Colors, Cursor, Icons, Layers, Radiuses, Spacing, Typography), Components (Button, Checkbox, Color input, Dialog, Dragging, Indentation guides, Modal, Multi-select, Navigation, Popover, Slider, Tabs, Text input, Toggle), Editor (Block ... Tag, 17 pages), Plugins (Canvas, File explorer, Graph, Search), Window (Divider, Ribbon, Scrollbar, Status bar, Window frame, Workspace). Radii default `--radius-s/m/l/xl: 4/8/12/16px`. Spacing `--size-2-1..3` (2/4/6px) and `--size-4-1..18` (4px grid to 72px). `--border-width: 1px`. Icons `--icon-xs/s/m/l/xl: 14/16/18/18/32px`, stroke `2/2/1.75/1.75/1.25px`, plus `--icon-color*`, `--icon-opacity*`, `--clickable-icon-radius`. Typography: three family tokens (`--font-interface-theme`, `--font-text-theme`, `--font-monospace-theme`), UI sizes `12/13/15/20px`, weights 100..900, `--line-height-normal: 1.5`, `--line-height-tight: 1.3`. Colours: `--color-base-00..100` neutral ladder, accent as `--accent-h/s/l` (258, 88%, 66%) with `--color-accent`, `--color-accent-1/2`, eight extended colours with `-rgb` twins, surfaces `--background-primary/-alt/secondary/-alt`, modifiers `--background-modifier-hover/active-hover/border/border-hover/border-focus/error/success/message/form-field`, `--interactive-normal/hover/accent/accent-hover`, text `--text-normal/muted/faint/on-accent/accent/error/...`. `docs/SOMEDAY.md` counts 639 documented variables.
- **Where a theme writes.** Tokens under `body`, `.theme-light`, `.theme-dark` (or `:root`). Guideline: prefer variables; keep selector specificity low because class names move between versions; no `!important` because it stops snippets from overriding; **no remote content** (offline and privacy), so fonts and images are base64 data URLs, with the warning that this makes the file large.
- **Snippets.** `.obsidian/snippets/*.css`, each toggled on its own in Settings, detected on save without restart. Snippets load after the theme, so a snippet wins at equal specificity; several snippets load in list order, which authors control with filename prefixes (`01-`, `02-`). Source: obsidian.md/help/snippets and forum thread "CSS style precedence" (forum.obsidian.md/t/css-style-precedence/108933).
- **Registry and installer.** A theme is a GitHub repo with `README.md`, `LICENSE`, `manifest.json`, a screenshot (512x288) and a GitHub release whose tag equals `manifest.version` and which attaches `manifest.json` and `theme.css` as assets. The author submits at community.obsidian.md; an automated review runs; the entry lands in `obsidianmd/obsidian-releases/community-css-themes.json` as `{"name":"Cupertino","author":"Alexis C","repo":"aaaaalexis/obsidian-cupertino","screenshot":"cupertino.png","modes":["dark","light"]}` (keys: `name, author, repo, screenshot, modes, legacy?`). The in-app browser downloads the two release assets into the theme folder ("Install and use"). Themes do not auto-update; the user presses "Check for updates".
- **Style Settings** (mgmeyers/obsidian-style-settings, **GPL-3.0**, so copy the idea, not the code): a YAML block in a CSS comment declares settings; types `heading`, `info-text`, `class-toggle`, `class-select`, `variable-text`, `variable-number`, `variable-number-slider`, `variable-select`, `variable-color`, `variable-themed-color` (separate light and dark defaults), `color-gradient`. The plugin writes the chosen values as body classes and inline custom properties.

## 3. Other restylable apps

| App | Format | Scope | Light/dark | User override | Preview | Source |
| --- | --- | --- | --- | --- | --- | --- |
| VS Code colour theme | JSON `{name, type: dark|light|hc-black|hc-light, colors{"editor.background":...}, tokenColors, semanticHighlighting, include}` registered by `contributes.themes[{label, uiTheme: vs|vs-dark|hc-black|hc-light, path}]` | colours only, hundreds of named keys | one theme per mode; VS Code can auto-switch two themes with the OS | `workbench.colorCustomizations` in settings, per theme or global | live switch while arrowing through the picker | code.visualstudio.com/api/extension-guides/color-theme |
| VS Code product icon theme | JSON `{fonts:[{id, src:[{path, format:"woff"}], weight, style}], iconDefinitions:{"<icon-id>":{fontCharacter:"\\43", fontId}}}` via `contributes.productIconThemes[{id, label, path}]` | UI icons only, from a fixed id list; **icon font, single colour, no SVG** | n/a | none | live switch | code.visualstudio.com/api/extension-guides/product-icon-theme |
| Zed | JSON `{$schema:"https://zed.dev/schema/themes/v0.2.0.json", name, author, themes:[{name, appearance: light|dark, style:{...}}]}`; 168 style keys: `border*`, `surface.background`, `elevated_surface.background`, `element.*` and `ghost_element.*` (background/hover/active/selected/disabled), `text.*`, `icon.*`, `status_bar.*`, `title_bar.*`, `tab.*`, `scrollbar.*`, `editor.*`, `terminal.*`, status colours with `.background`/`.border`, `players[]`, `syntax{}` (`font_style`, `font_weight`) | colours plus font style/weight; no radius or shadow | family holds several variants; `"theme": {"mode":"system","light":"One Light","dark":"One Dark"}` | `theme_overrides: {"One Dark": {"editor.background":"#333", "syntax": {...}}}` | theme changes live while moving in the selector | zed.dev/docs/themes, zed.dev/docs/extensions/themes |
| Warp | YAML `{name, accent, cursor?, background, foreground, details: darker|lighter, background_image?: {path, opacity 0-100}, terminal_colors: {normal{8}, bright{8}}}`; accent/background may be gradients (`left/right`, `top/bottom`) | colours and a background image | `details` marks the mode | none | preview tiles drawn from the YAML | docs.warp.dev/appearance/custom-themes |
| Raycast (Pro) | JSON with `name`, `version`, `appearance`, about a dozen colours (background, secondary background, text, selection, loader, red, orange, yellow, green, blue, purple, magenta); shared as `themes.ray.so?version=1&name=...&colors=%23..&appearance=dark` and "Add to Raycast" | colours, background may be a gradient | one theme per mode | Theme Studio edits a copy | Theme Studio live; gallery cards | manual.raycast.com/themes; catppuccin/raycast `raycast.tera` (key names beyond the manual's list are inferred) |
| Arc | in-app editor per Space: an accent colour or up to three colours as a gradient, an intensity (saturation) dial and a grain (noise) dial; the palette is exposed to pages as CSS custom properties | colour, gradient, noise | follows the OS | n/a | live | thesweetsetup.com/first-look-arc-browser, ginger.wtf/posts/creating-a-theme-using-arc |
| Zen browser "Mods" | folder `themes/<uuid>/` with `theme.json` `{id, name, description, homepage, style: <url to chrome.css>, readme, image, author, version, tags[], createdAt, updatedAt, preferences?: <url to preferences.json>}`, `chrome.css` (arbitrary Firefox userChrome CSS), `preferences.json` `[{property, label, type: checkbox|string|dropdown, defaultValue, options?, placeholder?, disabledOn?}]`; index `themes.json`; submission by GitHub issue template | anything CSS can reach | theme's own concern | preferences rendered by the browser | `image.png` in the store | github.com/zen-browser/theme-store (repo MIT; **the mods are CC BY-NC-SA 4.0**, so not for commercial reuse) |

Patterns that repeat: a manifest plus one style file; a fixed named key set (Zed 168, VS Code hundreds) or CSS variables (Obsidian 639); per-mode variants chosen by a `mode: system|light|dark` triple; user overrides layered on top of a theme instead of editing it; and previews drawn from the theme's own values or shown live.

## 4. Hearthscale today (verified in the repo)

- **Token stylesheet** `packages/ui/src/theme.css`: Tailwind v4 (`@import 'tailwindcss'`, `@theme` for `--font-app`, `--font-mono`, `--font-brand`). Two roots with **two token vocabularies**: `.hs-app` (25 tokens: `--bg --side --panel --panel2 --line --line2 --hover --bubble --fg --fg2 --fg3 --gold --gold2 --goldink --grad --danger --danger-soft --shadow --r --r-lg --r-sm --fs-chat --lh-chat --gs --chat-size`, light default, `[data-theme='dark']` override) and `.hs-shell` (45 tokens: `--bg --fadeL --glassrgb --glassa --glass --wino --panergb --pane --gloss --glossline --text --mut --dim --win --winb --line --card --cardb --hov --act --accent --bad --ok --warn --accent-grad --accent-grad-off --accent-ink --accent-shadow --bubu --bubut --buba --bubat --tiprgb --tipa --tipbg --tipline --grain --btnhov --capt --scroll --scrollhov --sline --glimmer --barbg --wshadow`, dark default, `.hs-shell[data-theme='light']` override). `--bg` and `--line` exist in both with different meanings. Shape tokens: only `--r/--r-lg/--r-sm` and `--shadow` on `.hs-app`; the shell has none. No `@layer` of its own; five rules use `!important` (`.hs-hovink:hover`, `.hs-boxsel`, `.hs-glassbtn:hover`, `.hs-mitem[data-sel]`, `.hs-tipwrap:hover > .hs-tip`).
- **Colourway** (`docs/archive/DESKTOP.md` D14, `apps/desktop/src/shared/appearance.ts`, `palette.ts`, `colourway.ts`): folder `<shared>/themes/<folder>/` with `manifest.json {"name"}`, `light.css`, `dark.css`, each `.hs-app[data-theme] .hs-shell { --token: value; ... }` and nothing else. Bundled read-only in `apps/desktop/resources/themes/{ember,moss,ocean}`; user folders win a name clash. `appearance.json` `{scheme: system|light|dark, light: folder|null, dark: folder|null, glass 40-100, uiSize 80-130, chatSize 12-19, icons: folder|null, font: folder|null}`, machine-wide under `<shared>` with a per-app override file. `ThemeRoot` injects the resolved scheme's sheet as a `<style>` after the base. The main process reads `--bg` and `--capt` **as literals** with a regex (`themeColor`) for the window frame; a `var()` or `color-mix()` value yields undefined and the built-in colour is used. A generator (`colourway.ts`) writes the same three files from one accent per scheme. App realms receive only `data-theme = 'dark'|'light'` (`realms.ts`, `preload/realm.ts`), not the colourway CSS.
- **Icon set** (`shared/interface.ts`, `shell-icons.tsx`): `<shared>/icons/<folder>/manifest.json {"name"}` plus `<role>.svg` per covered role (about 66 roles listed in DESKTOP.md); drawn as a `mask` in `currentColor`; a missing role keeps the built-in Remix glyph; `setIconSet` swaps live.
- **Font set**: `<shared>/fonts/<folder>/manifest.json {name, app, mono?, faces:[{family, file, weight, style}]}`; files become data URLs, `@font-face` rules are injected, `--font-app`/`--font-mono` are set inline on the root; bundled `System`.
- **Inline styles**: 646 `style={{` sites in `apps/desktop/src/renderer` and `packages/ui/src`. Literal recipes repeat: `backdropFilter: 'blur(14px) saturate(1.35)'` x7, `blur(24px) saturate(1.4)` x2, `blur(36px) saturate(1.45)`, `boxShadow: 'inset 0 1px 0 var(--glossline),0 5px 16px rgba(0,0,0,.07)'` x5, `'inset 0 0 0 1px var(--cardb)'` x4, `0 18px 48px rgba(0,0,0,.25)`, radii `'10px 10px 2px 10px'`, `'12px 12px 4px 12px'`, font weights 600/620/640, transitions 0.1s-0.24s. Inline styles beat any stylesheet rule that has no `!important`, so a theme selector cannot reach these values today.
- **Class API**: `packages/ui/CLASSES.md` names the `hs-*` classes as versioned API (rename is a break). `docs/SOMEDAY.md` "Themes" already decides the shape: manifest plus one `theme.css`, ~150 tokens, `@layer` cascade base -> components -> theme -> snippets, no `!important`, snippets folder, hot reload, settings in the manifest, theme string pushed into realms. Trigger: the app contract.

## 5. Proposed theme format for Hearthscale

### 5.1 Folder

```
<shared>/themes/<folder>/
  manifest.json      required
  theme.css          required for a theme; absent in a plain colourway
  light.css          optional; the theme's own colourway, same format as today
  dark.css           optional
  icons/             optional; exactly a drop-in icon set (manifest.json + <role>.svg)
  fonts/             optional; exactly a drop-in font set (manifest.json + files)
  preview.png        optional; 512x288
```

A colourway is a theme with no `theme.css`. The loader tells them apart by that one file, so the existing colourway folders stay valid. Install is one folder drop, the same as a colourway today (`fs.watch` on `<shared>/themes`, recursive, already the verification step in Slice 6).

```json
{
  "name": "Cupertino",
  "version": "1.0.0",
  "minAppVersion": "0.5.0",
  "author": "…",
  "authorUrl": "https://…",
  "modes": ["light", "dark"]
}
```

`name` is the display name; the folder name is the id (valid on Windows and POSIX, as `validColourwayName` already checks). `modes` says which schemes the theme's own `light.css`/`dark.css` cover; a scheme it leaves out wears the built-in colours under the theme's shape tokens.

### 5.2 Tokens that must exist (the shape vocabulary)

These sit beside the 45 shell colour tokens on `.hs-shell` and, where the product components need them, on `.hs-app`. Defaults are the values found inline today.

| Group | Tokens | Default |
| --- | --- | --- |
| Radius | `--r-xs --r-sm --r --r-lg --r-xl --r-pill` | 4, 6, 8, 12, 16px, 999px |
| Corner shape | `--corner` | `round` (Cupertino: `superellipse(1.1)`); applied as `corner-shape: var(--corner)` |
| Border | `--bw` (line width), `--focus` (focus ring shadow) | 1px; `0 0 0 2px var(--accent)` |
| Shadow | `--shadow-xs` (tactile inset ring), `--shadow-sm` (menu), `--shadow` (card), `--shadow-lg` (sheet/window, today `--wshadow`), `--glossline` (top highlight, exists) | the five literals listed in section 4 |
| Blur | `--blur-sm --blur --blur-lg` | `blur(14px) saturate(1.35)`, `blur(24px) saturate(1.4)`, `blur(36px) saturate(1.45)`; opacity stays on `--glassa`, `--tipa`, `--wino`, `--pane` |
| Texture | `--grain` (exists, noise opacity), `--bg-image` | 0.016 dark / 0 light; `none` |
| Hover/press | `--hov --act --btnhov` (exist), `--press` (transform on `:active`), `--hov-lift` (transform on hover) | `none`, `none` (Cupertino: `scale(.75)` on icon press) |
| Motion | `--dur-fast --dur --dur-slow --ease --ease-out` | 100ms, 160ms, 240ms, `cubic-bezier(0.4,0,0.2,1)`, `ease-out` |
| Density | `--row-h --pad --gap --density` | sidebar row height, common padding, gap, multiplier 1 |
| Type | `--fs-ui --fw-med --fw-semi --lh` | 13px, 500, 620, 1.35 |
| Icon | `--icon-size` | 16px; Remix glyphs are filled paths, so no stroke tokens; an icon set replaces the drawing |

About 35 new tokens; 70 + 35 is 105, on the way to the ~150 in SOMEDAY. The step that makes them real is mechanical: every literal radius, shadow, blur, transition and weight in the 646 inline sites becomes a `var()`. Grep finds them (section 4); `borderRadius: '50%'` on true circles stays.

### 5.3 Cascade

Declare the order once at the top of `theme.css`: `@layer hs.base, hs.components, hs.theme, hs.colourway, hs.snippets;` and move the base rules into `hs.base` and `hs.components`. Tailwind v4 keeps its own `theme, base, components, utilities` layers; later layers win, and an unlayered rule beats all layers. The injector wraps each author sheet: `<style>@layer hs.theme { …theme.css… }</style>`, `<style>@layer hs.colourway { …light.css… }</style>`, one `hs.snippets` block per enabled snippet file in filename order. Wrapping is valid CSS as long as the sheet has no `@import`. Then a theme wins regardless of specificity, a colourway wins over the theme's colours, a snippet wins over both, and nothing needs `!important`. Delete the five `!important` in the base: an `!important` in an early layer beats normal rules in a later one and would lock the theme out.

Selectors a theme writes for tokens: `.hs-shell { }`, `.hs-shell[data-theme='light'] { }`, `.hs-app { }`, `.hs-app[data-theme='dark'] { }`. The colourway selector `.hs-app[data-theme] .hs-shell` stays as it is.

### 5.4 Composition with the colourway, icon and font pickers

`appearance.json` gains `theme: folder|null`. `null` in `light`, `dark`, `icons` and `font` changes meaning from "built-in" to "the theme's default, else built-in". Resolution, in the preload:

```
theme      = prefs.theme ? loadTheme(dirs, prefs.theme) : null
light      = prefs.light ? loadColourway(dirs, prefs.light)
           : theme?.light ?? null              // theme's own light.css, else built-in
dark       = same with dark
icons      = prefs.icons ? loadIconSet([iconsDir], prefs.icons)
           : theme?.icons ?? null              // <theme>/icons/, else built-in
font       = prefs.font  ? loadFontSet(fontDirs, prefs.font)
           : theme?.font ?? null
```

The pickers show the theme's default as one extra entry, "Cupertino (theme)", after "Default" and before the drop-in folders; choosing it writes `null`. Picking a theme does not write `light/dark/icons/font`, so the user's earlier overrides survive a theme change; a "Reset to theme defaults" button writes the four nulls. This keeps the pickers, the storage and the loaders as they are and adds one field and one fallback each.

### 5.5 Load, hot reload, failure

States for the active theme: `none` -> `loading(folder)` -> `active(css, colourways, icons, font)`; `active` -> `reloading` on any change under the theme folder (`fs.watch`, debounced 100 ms) -> `active`; any read or parse failure -> `failed(reason)` shown once as a notice, with the built-in look painted (today's `loadColourway` warns and skips in the same way; this is ordinary error handling). Folder removed while active -> `prefs.theme = null`. The frame colour resolver keeps reading `--bg` and `--capt` literals from the colourway in effect (theme's or user's); document that these two tokens must be literal colours.

A load-time lint rejects a sheet that contains `@import`, `url(http`, `url(https`, `url(//` or `!important`, with the line number in the notice. The first three keep the client offline and private (Obsidian's rule); the last keeps snippets and colourways able to win.

### 5.6 CSS beyond tokens: allowed, with a boundary

Cupertino shows that a credible native look needs some selector work (pill icon buttons, pressed icon scale, a raised tab). Allow it, on the `hs-*` names in `CLASSES.md` only, which are already the versioned API. Risks and the answer to each:

1. Inline React styles win over any stylesheet. Answer: tokens first (5.2); a selector rule works only on properties that are not set inline, so document which are.
2. DOM structure between classes moves. Answer: the CLASSES.md rule already forbids depending on it; `minAppVersion` in the manifest; a break is recorded in the release notes.
3. A theme can hide or break UI (`display:none` on `.hs-rowact`). Answer: accept, as Obsidian does; the file is the user's; "Stop using this theme" is one click and the built-in look never depends on the theme.
4. `!important` locks the cascade. Answer: the lint in 5.5.
5. Themes in app realms: a realm today receives only `data-theme`. Pushing the theme string and colourway into realms (as SOMEDAY plans) puts author CSS into third-party documents; the lint in 5.5 is what makes that safe enough (no network fetch from CSS). Do it only for the product tokens and `hs-*` component classes that realms render.
6. Large files: Cupertino is 322 KB and base64 fonts add more; a `<style>` injection of that size is fine in Chromium.

### 5.7 Previews and thumbnails

Three layers, cheapest first:

1. **Drawn from tokens.** The scheme tiles already paint a mini shell from `--bg/--win/--text/--accent` literals (`Appearance.tsx paletteOf`). Extend the reader to `--r`, `--shadow`, `--corner`, `--grain` and draw the tile with the theme's radius and shadow; no author work, never stale.
2. **Live preview.** `previewColourway` already applies a draft in place; the same call with a theme's CSS on hover or keyboard focus over a tile previews the theme on the real shell, as Zed and Raycast do; leaving the tile restores the saved look.
3. **Author image.** `preview.png` 512x288 (Obsidian's size) overrides the drawn tile when present; needed only for a gallery.

### 5.8 Cupertino as a Hearthscale theme (sketch)

```css
/* theme.css */
.hs-shell {
  --r-sm: 8px; --r: 12px; --r-lg: 20px; --r-xl: 28px; --r-pill: 999px;
  --corner: superellipse(1.1);
  --bw: 1px;
  --shadow-xs: inset 0 0 0 1px rgba(0, 0, 0, 0.075);
  --shadow-sm: rgba(0, 0, 0, 0.08) 0 12px 24px -4px, rgba(0, 0, 0, 0.04) 0 8px 16px -4px;
  --shadow-lg: 0 14px 62px rgba(0, 0, 0, 0.25);
  --blur-sm: blur(2px) saturate(1.5) brightness(1.025);
  --blur: blur(4px) saturate(1.5) brightness(1.025);
  --blur-lg: blur(8px) saturate(1.5) brightness(1.025);
  --grain: 0;
  --press: scale(0.75);
  --dur-fast: 80ms; --dur: 160ms; --dur-slow: 320ms;
  --ease: cubic-bezier(0.32, 0.72, 0, 1);
}
.hs-utilbtn, .hs-glassbtn { border-radius: var(--r-pill); }
.hs-menu { animation-name: menuIn; }
@keyframes menuIn { from { opacity: 0; transform: translateY(-8px); } }
```

`light.css`/`dark.css` carry the HIG colours (light `--win #ffffff`, `--text #262626`, `--mut #737373`, `--dim #bfbfbf`, `--accent #0088ff`; dark `--win #1e1e1e`, `--text #dddddd`, `--mut #9a9a9a`, `--dim #565656`, `--accent #0091ff`), each a literal so the frame resolver reads them. `fonts/manifest.json` names the stack `"-apple-system, BlinkMacSystemFont, 'SF Pro', 'Segoe UI', system-ui, sans-serif"` with `faces: []`: SF Pro must not be bundled (Apple's licence), so on Windows it falls to Segoe UI, exactly as Cupertino behaves. `icons/` is optional; the built-in Remix set already has no strokes to retune.

## Recommendation for Hearthscale

- Make a theme the existing colourway folder plus one optional `theme.css`, optional `icons/` and `fonts/` subfolders, and a manifest with `name, version, minAppVersion, author, modes`. Detect a theme by the presence of `theme.css`; every current colourway stays valid. Install is a folder under `<shared>/themes`, the watcher already planned in Slice 6.
- Add the ~35 shape tokens in 5.2 and turn every literal radius, shadow, blur, transition and weight in the 646 inline sites into a `var()`. This is the work that makes tokens restyle the app; without it a `theme.css` changes little.
- Put the base into `@layer hs.base, hs.components` and wrap injected sheets as `hs.theme`, `hs.colourway`, `hs.snippets`; delete the five `!important` in the base; lint themes for `@import`, remote `url()` and `!important` at load.
- Compose by fallback: `theme` is one new field in `appearance.json`; `null` in `light/dark/icons/font` now means "the theme's default, else built-in"; pickers show the theme's default as one extra entry.
- Previews drawn from tokens first, live preview on hover second, an author `preview.png` third.
- Defer manifest-declared theme settings (the Style Settings idea) and a registry/installer until a second theme exists; Obsidian's `community-css-themes.json` plus GitHub release assets is the model to copy when the time comes.

## Open questions

1. Do the two token vocabularies (`.hs-app` with `--fg/--gold`, `.hs-shell` with `--text/--accent`, and `--bg`/`--line` meaning different things in each) merge before themes ship? A theme author must set both today.
2. Does a theme's CSS reach app realms (third-party documents), or only the shell? SOMEDAY says realms; the lint in 5.5 is the precondition.
3. May a theme change the hearth avatar colourways (SOMEDAY: "spec JSON only")? Cupertino-style themes will want the mark tinted.
4. Is `!important` in a theme rejected, stripped, or only warned about?
5. Is `corner-shape` (superellipse corners) a supported token, given it depends on the Chromium version Electron ships?
6. When a registry exists: who reviews, and is it GitHub-release based like Obsidian, or a Hearthscale-hosted index?
7. Are themes allowed to bundle fonts with restrictive licences (SF Pro cannot be bundled), and does the loader or the registry check that?
