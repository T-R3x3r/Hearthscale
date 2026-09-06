# Codebase digest — the design system and appearance mechanics

Repo: `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale`, branch `feat/greenfield`.
All paths below are repo-relative unless written in full. Line numbers are from the
working tree at commit `f7fbde2` (2026-09-05).

---

## 1. What canon binds here

`AGENTS.md:189-196` (decided list, item 3):

> **Design** — every surface renders from `packages/ui`, whose vocabulary is defined
> in `.design-sync/`. **Every UI element starts from that package.** Add reusable
> product UI there, never as a one-off in an app. The brand assets are in
> `web/brand/`. **Every icon comes from Remix Icon — https://remixicon.com/**
> (Apache-2.0) — through `packages/ui/src/shell-icons.tsx`, where each glyph names
> its icon by its remixicon.com name; a new mark is picked there and named, never
> drawn by hand.

`docs/archive/DESKTOP.md:139-148` (**D14. Appearance**), the decision that bounds every
theming question:

> Scheme is System, Light or Dark and always applies. A **colourway** is a recolour:
> a folder `<shared>/themes/<name>/` with `manifest.json { name }`, `light.css` and
> `dark.css`, each assigning tokens only; the built-in look is the Hearthscale
> colourway and a few bundled colourways ship read-only with the app. The pinned
> `base` of the earlier theme format is gone. Full themes — the kind that changes
> radius, shadows, icons, glass, everything — are undecided and stay in `SOMEDAY.md`;
> the page carries no control for them. Glass opacity is one token and one slider.
> Typography is the interface size and the chat text size. Contrast, accent picking
> and density are not built.

`docs/archive/DESKTOP.md:571-572`: "a colourway only recolours: no radius, no spacing, no
layout. A full theme editor over the whole palette is part of the undecided theme
system."

`docs/SOMEDAY.md:112-125` (**Themes**, deferred): Obsidian-level, a folder with
`manifest.json` + one `theme.css`, no code; "~150 tokens for a credible rebrand
(Hearthscale has 55 today; Obsidian documents 639 and its most-installed theme sets
409)"; `hs-*` class names as versioned API; "an explicit `@layer` cascade (base →
components → theme → snippets) and no `!important` in themes"; a snippets folder;
hot reload; theme settings declared in the manifest; vendored fonts. _Trigger:_ "the
app contract shipping — the class names must be documented before it".

So: **the colourway system is decided and shipped; the full theme system is not
decided and is explicitly deferred.** A launch plan may not assume radius/shadow/
icon/font theming beyond what is described below.

---

## 2. Two token scopes, and only one of them drives the desktop

`packages/ui/src/theme.css` (1110 lines) holds everything. Two disjoint scopes:

### 2.1 `.hs-app` — the product scope (`theme.css:57-126`)

25 declared custom properties. Rendered by `ThemeRoot`. Used by `apps/landing` and
by the product components in `packages/ui/src/*.tsx` (Button, Card, Composer,
Modal, Sheet, Menu, Notice, …). The desktop shell renders inside it but reads almost
nothing from it.

| Group | Tokens (line) |
|---|---|
| Runtime inputs | `--gs` (glass factor, `:59`), `--chat-size` (`:60`) |
| Surfaces | `--bg` `--side` `--panel` `--panel2` `--line` `--line2` `--hover` `--bubble` (`:62-69`) |
| Text | `--fg` `--fg2` `--fg3` (`:72-74`) |
| Accent | `--gold` `#ff9d2e` `--gold2` `#ffd074` `--goldink` `--grad` (`:79-83`) |
| Danger | `--danger` `--danger-soft` (`:84-85`) |
| Depth/shape | `--shadow` `--r` 8px `--r-lg` 12px `--r-sm` 6px (`:87-90`) |
| Chat type | `--fs-chat` 14.5px `--lh-chat` 1.75 (`:93-94`) |

Dark block `theme.css:101-116` overrides 12 of them (surfaces, text, `--shadow`).
The accent, radii and chat type are scheme-invariant.

Fonts live in the Tailwind `@theme` block (`theme.css:49-55`): `--font-app` (native
UI stack), `--font-mono` (JetBrains Mono), `--font-brand` (the wordmark's face,
used only by `packages/ui/src/Logo.tsx:80,125`).

### 2.2 `.hs-shell` — the desktop frame scope (`theme.css:128-251`, light at `:253-347`)

45 declared properties. This is what the shipped desktop actually wears. Dark is the
base block; light is `.hs-shell[data-theme='light'], [data-theme='light'] .hs-shell`.

| Group | Tokens |
|---|---|
| Sheet | `--bg`, `--fadeL` (six radial colour blobs, `:130-172`), `--glassrgb`/`--glassa`/`--glass` (`:173-179`), `--gloss` `--glossline` (`:190-198`), `--grain` (`:238`), `--barbg` (`:247`) |
| Inner window | `--win` `--winb` `--wino` (`:182`) `--wshadow` `--line` `--card` `--cardb` `--sline` |
| Floating film | `--panergb` / `--pane` (`:183-186`) |
| Ink | `--text` `--mut` `--dim` `--capt` |
| States | `--hov` `--act` `--btnhov` `--scroll` `--scrollhov` |
| Accent | `--accent`, `--accent-grad`, `--accent-grad-off`, `--accent-ink`, `--accent-shadow`, `--glimmer` |
| Status | `--bad` `--ok` `--warn` |
| Bubbles | `--bubu`/`--bubut` (user), `--buba`/`--bubat` (assistant) |
| Popups | `--tiprgb`/`--tipa`/`--tipbg`, `--tipline` |

Three tokens are **computed**, not literal, and they are where the glass slider
lands (`theme.css:175-179, 182-186, 231-235`):

```css
--glass: rgb(var(--glassrgb) / calc(var(--glassa) * (1 + min(0, var(--gs)) * 0.6)
         + max(0, var(--gs)) * (1 - var(--glassa))));
--wino: calc(1 + min(0, var(--gs)) * 0.6);
--pane: rgb(var(--panergb) / calc(0.13 * (1 + min(0, var(--gs)) * 0.6)
        + max(0, var(--gs)) * 0.3));
--tipbg: rgb(var(--tiprgb) / calc(var(--tipa) * (1 + min(0,var(--gs))*0.6)
         + max(0,var(--gs)) * (1 - var(--tipa))));
```

**Eight of the 45 shell tokens are never overridden in the light block**:
`--accent-grad`, `--accent-grad-off`, `--accent-ink`, `--accent-shadow`, `--grain`,
and the three derived ones (`--glass`, `--tipbg`, `--wino`, which correctly inherit
the formula). The first four are deliberate per `colourway.ts:131` ("Identical in
both schemes, as the bundled colourways are") but they are also the four the
generator half-writes — see §7 and Findings F1.

**There is no radius token, no generic shadow token, no spacing token and no type
scale in the `.hs-shell` scope.** `--wshadow` (inner window) and `--accent-shadow`
(the one accent button) are the only shadow tokens; every other shadow, every
corner radius, every blur and every font size in the desktop is a literal.

### 2.3 Class rules in `theme.css` that hard-code appearance

The comment at `theme.css:315-317` claims: "Shell structural rules — hover surfaces,
popups, animation grammar. All token-driven; nothing here names a literal color."
That is true for `:349-510` and false further down:

- `.hs-tog[data-on='true']` (`:741-747`) — `border-color: rgba(255,255,255,0.22)`,
  `box-shadow: inset 0 1.5px 0 rgba(255,255,255,0.5), 0 2px 8px rgba(240,138,18,0.28)`.
  That last value is the **Hearthscale orange glow, hard-coded**.
- `.hs-tog[data-on='true'] i` (`:759-765`) — `background: #241505` (the built-in
  `--accent-ink` inlined) plus `inset 0 1px 0 rgba(255,255,255,0.25)`.
- `.hs-range::-webkit-slider-thumb` (`:775-784`) — `box-shadow: 0 1px 3px rgba(0,0,0,0.3)`.
- Fixed geometry: `.hs-tog` 40×23 / radius 6 / `backdrop-filter: blur(14px) saturate(1.35)`
  (`:719-737`); `.hs-tog i` 19×19 radius 4; `.hs-range` 180×4 radius 2; thumb 14×14.
- `.hs-work` radius 6 (`:500-503`); `.hs-side` width 236px / 60px collapsed
  (`:415-421`); `.hs-sessrow[data-ins]::before` 2px insertion line (`:654-668`).
- Scrollbars: `.hs-shell .hs-scroll::-webkit-scrollbar` 11px, thumb radius 9,
  3px transparent border (`:393-414`); `.hs-app ::-webkit-scrollbar` 10px, radius 6
  (`:845-856`). Comment at `:117-121` of `conventions.md` records why
  `scrollbar-width`/`scrollbar-color` must never be set.
- Masks and fades: `.hs-stitle` 62px/13px, hover 84px/24px (`:443-451`);
  `.hs-tabscroll[data-fade=…]` 22px/12px (`:684-700`); `.hs-shimmer-hi` 72px band
  (`:536-569`).
- Motion grammar, all literal: `0.1s`–`0.2s` with `cubic-bezier(0.4,0,0.2,1)` for
  width/rows, `ease`/`linear` elsewhere; `hsPop` (5px), `hsPopX` (7px), `hsSpin`
  0.9s, `hsSweep` 2.2s, `hsFlash` 1.2s. One reduced-motion guard, `:590-594`,
  covering only `.hs-shimmer-hi`.
- Prose: `.chat-markdown` (`:878-967`, the `.hs-app` product prose) and `.hs-md`
  (`:985-1110`, the shell prose). Both carry literal font sizes (20/17.5/16/15px,
  13.5px tables, 12.5px code), literal radii (6, 8) and literal margins.

---

## 3. `ThemeRoot` — the only injection point

`packages/ui/src/ThemeRoot.tsx` (69 lines).

```ts
export interface ThemeRootProps {
  children?: ReactNode;
  theme?: 'system' | 'light' | 'dark';
  palettes?: { light?: string; dark?: string };   // :12
  className?: string;
  style?: CSSProperties;
}
```

- `systemTheme()` (`:17-20`) reads `prefers-color-scheme`; the effect at `:47-57`
  subscribes to the media query when `theme === 'system'`.
- Renders `<div className="hs-app" data-theme={resolved}>` (`:60-64`).
- `palettes[resolved]` is injected as a **raw `<style>` element inside the root**
  (`:65`) — after the base sheet, so equal-specificity rules win. That single line is
  the entire colourway mechanism.

There is no `themeCss`/`themeBase` prop any more (NOTES.md still records them from
the 2026-08-17 sync). There is no `@layer` — the SOMEDAY theme plan wants one.

---

## 4. Icons

### 4.1 The shell vocabulary — `packages/ui/src/shell-icons.tsx` (372 lines)

- `remix(role, name, defaultSize = 16)` (`:81-93`) looks the path up in
  `REMIX` and throws at module load if the name is absent.
- `glyph(role, d)` (`:96-106`) draws one of the shell's own 20-unit paths.
- **56 `remix()` calls + 4 `glyph()` calls = 60 roles.** The four hand-drawn ones are
  `side-wide`, `side-narrow`, `panel-closed`, `panel-open` (`:139-148`).
- `PROJECT` (`:224-229`) is four Remix folders behind `ProjectGlyph({open, empty})`
  (`:233-247`) — the empty state draws the outline folder.
- Not roles, on purpose (`:10-11`): `SessionStatusGlyph` (`:252-284`, three
  cross-fading circles that read `var(--capt)`, `var(--mut)`, `var(--text)`),
  `WinMinGlyph`/`WinMaxGlyph`/`WinRestoreGlyph`/`WinCloseGlyph` (`:297-346`, stroked
  by `captionStroke()` at `:291-294` — one whole device pixel, ×1.3 for the cross),
  and `TurnMark` (`:353-371`, the five gradient bars, stop colours `#ffd77e`→`#ef8409`
  hard-coded).

`packages/ui/src/remix-paths.ts` is generated: 53 unique Remix names (60 roles reuse
some paths). `packages/ui/scripts/remix-icons.mjs` scans `shell-icons.tsx` for
`remix('role', 'name'` with a regex (`:25`), reads each SVG out of
`node_modules/remixicon/icons`, and throws if a name does not exist. It runs first in
`pnpm --filter @hearthscale/ui build`.

### 4.2 The drop-in icon-set mechanism (`shell-icons.tsx:21-78`)

A tiny external store, no context:

```ts
export type IconSvgs = Record<string, string>;       // role → data: URL
let active: IconSvgs | null = null;
export function setIconSet(set: IconSvgs | null): void   // :35
function useIconSet() { return useSyncExternalStore(subscribe, () => active); }
```

`Masked` (`:47-72`) draws the drop-in SVG as a CSS mask with
`background: currentColor`, so any monochrome SVG inherits the ink. Each generated
glyph calls `useMasked(role, …)` first and falls through to the built-in path when
the active set has no entry for that role — so a partial set is legal and covers only
what it names.

### 4.3 `packages/ui/src/ui-icons.tsx` (69 lines) — marks by role

`UiIconName` is a 14-member union (`general`, `appearance`, `keybindings`,
`providers`, `connectors`, `permissions`, `schedules`, `about`, `archive`,
`sessions`, `publishes`, `app`, `plugin`, `marketplace`) mapped to shell glyphs at
`:40-55`. `UiIcon({name, size = 14, style})` is the only way the interface names a
topic (`DESKTOP.md:268-271`). Note the aliasing: `publishes`/`connectors`/`plugin`
all resolve to `PlugGlyph`; `app`/`providers` both to `PackageGlyph`.

### 4.4 Three icon sources that are *not* Remix and *not* themeable

1. `packages/ui/src/chat-icons.tsx` (68 lines) — **Lucide** (`lucide-react`, ISC),
   20 marks at 16px / 1.8 stroke, exported as `ChatIcon`. Used by `ChatView.tsx`
   (`:1205, 1818, 1948, 2002`) for every tool line, the live status line and the
   "Worked" summary. It has no role names and `setIconSet` cannot touch it.
   `conventions.md:54-63` and `NOTES.md:131-132` note it as "a separate vocabulary".
2. `apps/desktop/src/renderer/src/siteIcons.tsx` (65 lines) — the site's own
   favicon, fetched by the main process and cached; falls back to a passed node.
   Styled with `borderRadius: 3` and `filter: drop-shadow(0 0 1px var(--glimmer))`
   (`:60`).
3. `apps/desktop/src/renderer/src/fileIcons.tsx` (133 lines) — the OS's file and
   folder icons, keyed by extension (files) or path (folders).

`packages/ui/src/icons.tsx` (350 lines, 30 exports) is the older **product** icon
set — 20×20 stroked, used by `apps/landing` and the `.hs-app` components. It is a
third vocabulary, orthogonal to both of the above.

---

## 5. Fonts

- `theme.css:14-40` — **four vendored JetBrains Mono woff2 faces** (400/500/600/700)
  from `packages/ui/src/fonts/`, copied into `dist/` by
  `packages/ui/scripts/vendor-fonts.mjs` in the build. The comment at `:11-13` says
  "The client never fetches chrome from a third party." There is no Google Fonts
  `@import` any more.
- `--font-app` is the native stack; `--font-mono` JetBrains Mono; `--font-brand` a
  separate copy of the native stack so the wordmark never follows the interface font
  (`DESKTOP.md:306-307`).
- Drop-in fonts: `apps/desktop/src/shared/interface.ts:98-138` `loadFontSet(dirs, folder)`
  reads `manifest.json` with `{ name, app, mono?, faces: [{ family, file, weight, style }] }`,
  base64-encodes each face into a data URL (`FONT_MIME` at `:78-83` accepts
  woff2/woff/ttf/otf), and returns `FontSetData`.
- `apps/desktop/src/renderer/src/main.tsx:10-17` turns the faces into `@font-face`
  text and injects it inside `ThemeRoot` (`:42`), then sets `--font-app` and
  `--font-mono` inline on the root (`:37-38`).
- One font ships: `apps/desktop/resources/fonts/System/manifest.json`, `faces: []`,
  just two stacks (`system-ui, …` and `ui-monospace, …`).

---

## 6. The appearance preference and how it reaches pixels

### 6.1 Shape — `apps/desktop/src/shared/palette.ts` (75 lines, pure, no fs)

```ts
export interface Appearance {
  scheme: 'system' | 'light' | 'dark';
  light: string | null;   // colourway folder for the light scheme
  dark: string | null;    // …and for the dark scheme, chosen independently
  glass: number;          // percent
  uiSize: number;         // percent of designed size
  chatSize: number;       // px
  icons: string | null;   // folder under <shared>/icons
  font: string | null;    // folder under <shared>/fonts
}
export interface Colourway { folder: string; name: string; light: string; dark: string }
export const GLASS   = { min: 40,  max: 100, default: 70 };   // :38
export const UI_SIZE = { min: 80,  max: 130, default: 100 };  // :39
export const CHAT_SIZE = { min: 12, max: 19, default: 15 };   // :40
export const BUILT_IN = { dark: {bg,win,winb,text,mut,capt,accent}, light: {…} }; // :44-63
export function themeColor(css: string, token: string): string | undefined;       // :70-75
```

`themeColor` is a regex over a colourway stylesheet — it finds only plain
`#hex`/`rgb()`/`rgba()` literals, last-assignment-wins; a token built from a `var()`
chain yields `undefined` (`:65-69`). Three consumers depend on it: the window frame
colour, the caption-button overlay, and the Appearance page's preview tiles.

### 6.2 Files — `apps/desktop/src/shared/appearance.ts` (108 lines)

`readAppearance(sharedDir, dataDir)` (`:40-57`) merges
`<shared>/appearance.json` under `<dataDir>/appearance.json` (per-app override),
clamps the three numbers, and coerces the rest. A colourway is
`<dir>/<folder>/{manifest.json, light.css, dark.css}` — `readColourway` (`:59-73`)
returns null if any is missing; `loadColourway` (`:77-87`) warns once and returns
null ("the app must always open, on the built-in look at worst").
`listColourways(dirs)` (`:91-107`) merges directories, first wins.

### 6.3 Directories — `apps/desktop/src/preload/index.ts:29-37, 151-199`

```
themesDir = <shared>/themes ; themeDirs = [themesDir, $HEARTHSCALE_BUNDLED_THEMES_DIR]
iconsDir  = <shared>/icons  ; (no bundled icons dir)
fontsDir  = <shared>/fonts  ; fontDirs  = [fontsDir,  $HEARTHSCALE_BUNDLED_FONTS_DIR]
```

`apps/desktop/src/main/index.ts:147-149` sets those two env vars to
`resources/themes` and `resources/fonts`. Bundled today: three colourways
(`ember`, `moss`, `ocean`) and one font (`System`).

The preload surface: `appearance`, `colourways.{light,dark}`, `loadColourway`,
`listColourways`, `userColourways` (`<shared>/themes` only — this is what makes a
bundled colourway un-deletable), `themesDir`/`iconsDir`/`fontsDir`, `listIconSets`,
`loadIconSet`, `listFontSets`, `loadFontSet`, `saveColourway(name, lightAccent,
darkAccent)`, `deleteColourway`, `previewColourwayCss`, `setAppearance` (writes the
shared JSON then `ipcRenderer.send('hs:appearance')`), `setZoom` →
`webFrame.setZoomFactor`.

### 6.4 Live application — `apps/desktop/src/renderer/src/appearance.tsx` (76 lines)

A module-level store read through `useSyncExternalStore`:

- `useAppearance(): LiveAppearance` — `{ prefs, light, dark, icons, font }`.
- `previewColourway(draft)` (`:54-61`) — applies a draft in place, writes nothing.
- `applyAppearance(patch)` (`:65-76`) — persists, reloads colourway/icons/font,
  notifies. **No window reload anywhere.**

`apps/desktop/src/renderer/src/main.tsx` is the whole wiring:

```tsx
useEffect(() => { window.hearthscale.setZoom(prefs.uiSize / 100); }, [prefs.uiSize]);   // :21-23
useEffect(() => setIconSet(icons?.icons ?? null), [icons]);                              // :24
const glassFactor = (prefs.glass - GLASS.default) / (GLASS.max - GLASS.default);         // :27
<ThemeRoot theme={prefs.scheme}
  palettes={{ light: light.light, dark: dark.dark }}
  style={{ height:'100vh', '--gs': String(glassFactor), '--chat-size': `${prefs.chatSize}px`,
           '--font-app': font.app, '--font-mono': font.mono }}>
```

Note the asymmetry: `uiSize` is Chromium **page zoom**, not a token; `chatSize` is a
token but is only read at `ChatView.tsx:1869`.

### 6.5 The frame — `apps/desktop/src/main/index.ts:151-176`

`frameColors()` re-reads the preference, resolves `system` through
`nativeTheme.shouldUseDarkColors`, loads the scheme's colourway and pulls `bg` and
`capt` with `themeColor`, falling back to `BUILT_IN[scheme]`. It also sets
`nativeTheme.themeSource` "because Chromium shades the hover plates from its own
colour provider, so its theme has to agree with the colourway or a plate lands
invisible." A colourway therefore reaches exactly two literals outside CSS.

---

## 7. The colourway generator — `apps/desktop/src/shared/colourway.ts` (241 lines)

The premise (`:1-8`): "the three bundled colourways are the same palette with the hue
rotated: every token sits at a fixed lightness with a saturation that is a fixed
share of the accent's, so a seed plus that ladder reproduces one."

- `LADDER` (`:23-48`) — ten steps per scheme, each `{ l, s }`, `s` being a **share of
  the seed's saturation**. Light `bg` `l:94 s:0.47` … `capt` `l:73 s:0.27`; dark
  `bg` `l:3.5 s:0.5` … `capt` `l:27 s:0.24`.
- `parseHex` / `rgb` / `hex` / `triplet` / `rgba` (`:50-102`) — plain HSL maths.
- `blobs(seed, scheme)` (`:105-128`) — **four** radial layers (the built-in look has
  six), at `2% 0%`, `9% 50%`, `62% 0%`, `2% 102%`; dark multiplies every alpha by 0.32.
- `accentGradient(seed, muted)` (`:132-142`) — the five-stop radial, `muted` scaling
  saturation by 0.55 for the disabled face.
- `sheet(seed, scheme, name)` (`:144-208`) — emits **35 declarations** onto the
  selector `.hs-app[data-theme] .hs-shell` (`:204`).
- `generateColourway(name, lightAccent, darkAccent)` (`:218-228`) returns
  `{ manifest, light, dark }`.
- `validColourwayName` (`:232-240`) — trimmed, 1–40 chars, no trailing dot, no
  `<>:"/\|?*`, no control characters (the name *is* the folder name).

**What the generator does not write** (present on `.hs-shell` but absent from every
generated sheet): `--accent-ink`, `--ok`, `--warn`, `--bad`, `--grain` in light,
`--fadeL`'s 5th and 6th blob. `--accent-ink` is the important one — see F1.

**The three bundled colourways are not generator output.** `colourway.ts:1-8` states
the premise as fact, but `apps/desktop/resources/themes/{ember,moss,ocean}` each
carry **six** blob layers (the generator emits four) and 36 declarations with three
different token sets:

| | `--accent-ink` | `--bad` | `--grain` (dark) | `--wshadow` (dark) |
|---|---|---|---|---|
| `ember` | no | yes | yes | yes |
| `moss` | yes | no | no | no |
| `ocean` | yes | no | no | no |
| generated | **no** | no | yes | yes |

So a colourway made in the app is structurally a different artefact from the three
that ship beside it — a visibly sparser blob field, and one token short of the two
best bundled examples.

---

## 8. The Appearance page — `apps/desktop/src/renderer/src/shell/settings/pages/Appearance.tsx` (949 lines)

Sections, in order:

1. **Colour scheme** (`:653-682`) — three `Tile`s. Each draws `ShellPreview`, a
   hand-built portrait of the real window from seven palette literals (`:49-189`);
   the System tile draws both halves with `clipPath: inset(0 50% 0 0)` / `inset(0 0 0 50%)`.
2. **Colourways** (`:684-800`) — `ColourwayTile` per colourway (`:334-372`), each
   holding two `Orb`s (`:236-303`). An orb is
   `linear-gradient(135deg, accent 0%, win 52%, bg 100%)` with a highlight overlay and
   the scheme's Sun/Moon mark in the corner; selection is a 5px `--card` ring plus a
   7px `--accent` ring in `boxShadow`. Light and dark are picked **independently**
   (`applyAppearance({light: folder})` / `{dark: folder}`). A user colourway carries a
   `TrashGlyph` corner (`:709-748`); a bundled one does not (`mine = userColourways()`).
   Section action: a "Themes folder" `SettingsButton` opening `themesDir`.
3. **The maker** — the last tile is always `New colourway` with two `EmptyOrb`s
   (`:305-332`). `Draft = { name, light: Hsl|null, dark: Hsl|null, editing }` (`:551-556`).
   `setDraft` (`:594-602`) calls `previewColourwayCss` and `previewColourway`, so every
   nudge repaints the live shell without writing. The card (`:802-878`) holds a name
   field, Cancel/Save, and one `AccentPicker` (`:441-489`) = three `Strip`s
   (hue/saturation/lightness, `:375-439`, hand-rolled mousedown drag). A `mousedown`
   outside the three registered elements abandons the draft (`:610-620`). `saveDraft`
   (`:622-633`) writes the folder and immediately selects it for **both** schemes.
4. **Interface** (`:880-920`) — two `SettingsSelect` rows, `Icon set` and `Font`,
   each `Default` plus the folders found. Section actions open the icons and fonts
   folders.
5. **Glass** (`:922-946`) — one `<input type="range" className="hs-range">`,
   40–100 step 5.
6. **Typography** (`:948-...`) — two `Stepper`s (`:491-541`): interface size 80–130
   step 10, chat text 12–19 step 1.

Every row carries `data-row="…"` for the settings search index
(`shell/settings/search.ts`).

---

## 9. `.design-sync/` — what it is

Not a build step and not consumed by any app. It is the **contract with Claude's
design-system project** `c198c458-2e24-4b74-9e5d-c85efb63127c` (`NOTES.md:3`), driven
by the `DesignSync` MCP tool (methods `list_projects` / `list_files` / `get_file` /
`finalize_plan` / `write_files` / `delete_files`) and the vendored CLI in `.ds-sync/`
(`package-build.mjs`, `package-capture.mjs`, `package-validate.mjs`, `resync.mjs`;
git-ignored at `.gitignore:46`).

Four tracked pieces (139 files under git):

- **`conventions.md`** (159 lines) — the prose the design agent is given: the
  `ThemeRoot` rule, the `.hs-app` token table, the `.hs-shell` token table, the icon
  rule, and eight house rules (one gold thing per view; captions are mono; one
  remedy per blocked state; `comingSoon` rows dim to 45%; desktop dialog / phone
  sheet; **"Corners are small and constant. 6px for controls, 8px for rows, 10px for
  marks and openers, 12px for cards, windows and popups. Never a pill, never a radius
  scaled to the element."**; scrollbars are furniture; **"Class names are public
  API … a rename is a breaking change."**).
- **`config.json`** (233 lines) — `projectId`, `shape: "package"`,
  `buildCmd: "pnpm --filter @hearthscale/ui build"`, `cssEntry: "dist/ui.css"`,
  `provider.component: "ThemeRoot"`, a **169-entry `componentSrcMap`** (needed
  because the converter's fuzzy matcher only finds `<Name>.tsx`, and this library
  puts many components per file), 16 `overrides` (`cardMode: "column"` for wide
  transcript cards; `Modal`/`Sheet` get `cardMode: "single"` + a fixed viewport), and
  `readmeHeader: ".design-sync/conventions.md"`.
- **`previews/`** — 136 `.tsx` files, one per component. A preview is plain React
  importing from `@hearthscale/ui`, exporting one named function per *story*; shell
  previews wrap their stage in `<div className="hs-shell">` (e.g.
  `previews/GearGlyph.tsx:27,41,61` with stories `Sizes`, `Ink`, `OnGlass`). Layout
  glue must be inline styles, never utility classes, because Tailwind only scans
  `packages/ui/src/**/*.tsx` (`NOTES.md:43-45`).
- **`NOTES.md`** (217 lines) — the run log and the trap list.

The pipeline the CLI runs (per NOTES): build the package → build a bundle outside the
repo at `C:/Users/Bebob/hearthscale-ds-bundle` (Dropbox `EBUSY` otherwise) → diff
against the previous `_ds_sync.json` anchor → validate (render every preview
headless, Playwright chromium build 1217) → capture and grade cards → upload.
`--node-modules` must point at `apps/desktop/node_modules`.

### 9.1 What is stale in `.design-sync`

| Item | Evidence |
|---|---|
| **33 mapped components have no preview** (169 mapped, 136 previews) | `BrainGlyph, ChatGlyph, ClockGlyph, CodeGlyph, CursorGlyph, EyeGlyph, ForkGlyph, HammerGlyph, HelpIcon, HelpTip, ImageGlyph, InfoRow, LiveStatus, MSub, ModeChip, MoonGlyph, NavHeader, NavRow, ProjectGlyph, ScrollGlyph, SessionStatusGlyph, SettingsButton, SettingsSearch, SettingsSection, SettingsSelect, SettingsTitle, ShellConfirm, ShellTextSheet, StackedLockup, SunGlyph, TerminalGlyph, ToggleRow, UiIcon`. NOTES.md:215-217 admits only two of these (`HelpIcon`, `StackedLockup`). |
| **`ChatIcon` is exported but unmapped** | `packages/ui/src/index.ts:235`; absent from `componentSrcMap`. It lands in `general` with no doc — and it is the Lucide set, the one vocabulary that contradicts the Remix rule. |
| **Four Remix commits land after the last logged sync** | NOTES' last entry is "Re-sync 2026-09-04 — the shell's icons are Remix Icon" (`8c10846`). Since: `447eb31` (six marks re-picked), `daca7da` (`ProjectGlyph` gained `empty`, a props change to a mapped component), `a19b331` (title-bar mark sizes), `31bcc14/48c6806/a3dcc6d/f7fbde2` (the profile mark → `user-3-fill`, resized). Every affected card is stale. |
| **`conventions.md:49-50` names two classes that no longer exist** | "`hs-stream-tail` and `hs-caret` (the streaming caret)" — neither string appears anywhere under `packages/ui/src` or `apps/*/src`. `DESKTOP.md:649` ordered `.hs-caret` deleted. NOTES.md:147-150 says exactly why this matters: "a wrong name there makes the design agent emit vocabulary that resolves to nothing, and nothing downstream catches it." |
| **`conventions.md:104-105` — "Icons come from here only. 33 glyphs, one 20×20 stroked style."** | The shell set is 60 roles on a 24-unit viewBox, fill-first; `icons.tsx` is the 30-export 20×20 stroked product set; `chat-icons.tsx` is 20 Lucide marks. |
| **`conventions.md`'s shell token table omits 13 live tokens** | Missing: `--glassrgb`, `--glassa`, `--pane`, `--panergb`, `--wino`, `--accent-grad`, `--accent-grad-off`, `--accent-ink`, `--accent-shadow`, `--ok`, `--warn`, `--gs`, `--chat-size`. A theme author working from the table cannot restyle the accent button or the composer film. |
| **`NOTES.md:58-63` "Fonts" is inverted** | It says "The product ships no font files… JetBrains Mono is fetched at runtime from Google Fonts… `theme.css` carries the same `@import url(...)`". `theme.css:11-40` vendors four woff2 files and there is no `@import url`. `SOMEDAY.md:119-120` repeats the same stale claim. |
| **`NOTES.md:96-110` documents `ThemeRoot`'s `themeCss`/`themeBase`** | Both props are gone; the prop is `palettes`. |
| Not covered at all by any preview or note | the turn time line ("Working for" / "Worked for", `ChatView.tsx:1760-1780`), the `hs-work` disclosure row, the Appearance page's orbs/tiles/maker, the breadcrumb rows, favicons and OS file icons. These are app-side composition, which NOTES says stays app-side — but the launch plan should know the DS project shows none of them. |

---

## 10. Inline-style inventory — what a theme cannot reach

Counted over `apps/desktop/src/renderer/src/**/*.tsx` (26 files):

| File | `borderRadius` | `boxShadow` | blur | `border*` | `transition` |
|---|---:|---:|---:|---:|---:|
| `shell/ChatView.tsx` | 27 | 7 | 6 | 11 | 1 |
| `shell/settings/pages/Appearance.tsx` | 23 | 8 | 0 | 5 | 0 |
| `shell/RightPanel.tsx` | 18 | 1 | 4 | 10 | 0 |
| `shell/Sidebar.tsx` | 8 | 2 | 0 | 2 | 0 |
| `shell/Shell.tsx` | 7 | 2 | 2 | 2 | 0 |
| `shell/settings/SettingsView.tsx` | 4 | 0 | 0 | 1 | 0 |
| `shell/settings/pages/Connectors.tsx` | 3 | 0 | 0 | 2 | 0 |
| `shell/settings/SettingsNav.tsx` | 3 | 0 | 0 | 0 | 0 |
| `shell/settings/GrantGroups.tsx` | 3 | 0 | 0 | 1 | 0 |
| `shell/settings/pages/{Permissions,Keybindings,App}.tsx` | 2 each | 0/0/1 | 0 | 1 each | 0 |
| `siteIcons.tsx`, `shell/settings/ConnectorMark.tsx` | 1 each | 0/1 | 0 | 0 | 0 |
| **Total** | **104** | **~23** | **12** | **~37** | **2** |

**103 of the 104 radii are literals** (only one `var(--r*)` in the whole renderer,
and that is a stray). The distribution: `6` ×31, `8` ×26, `'50%'` ×11, `12` ×10,
`10` ×5, `7` ×3, `3` ×3, `1` ×3, `5`/`4`/`'10px 10px 2px 10px'` ×2 each, plus
computed ones. That matches the `conventions.md` rule (6 controls / 8 rows / 10 marks
/ 12 cards) exactly — the rule is real, it is simply not expressed as a token.

**Type is entirely literal**: 148 `fontSize:` occurrences in the renderer, **one** of
which reads a variable (`ChatView.tsx:1869`, `var(--chat-size)`). The scale in use is
12 (×39), 12.5 (×25), 13 (×20), 13.5 (×15), 11.5 (×12), 11 (×7), 10.5 (×5),
15.5/14.5/18/9.5/18.5/15/27/9.

**Blur is one repeated literal**: `blur(14px) saturate(1.35)` appears 12 times
(ChatView `:215-216, 1286-1287, 1366-1367`; RightPanel `:113-114, 343-344`;
`packages/ui/src/ShellMenu.tsx:76-77, 217-218`; `theme.css:729-730`), plus
`blur(36px) saturate(1.45)` for the sheet (`Shell.tsx:751-752`),
`blur(24px) saturate(1.4)` for the two shell overlays
(`ShellConfirm.tsx:52`, `ShellTextSheet.tsx:63`), and `blur(1px)` for a tip
(`ShellMenu.tsx:277-278`).

**Shadows** are mostly a two-part idiom that is half token, half literal, e.g.
`RightPanel.tsx:116` and `ShellMenu.tsx:79`:

```ts
boxShadow: 'inset 0 1px 0 var(--glossline),0 5px 16px rgba(0,0,0,.07)'
```

and `ChatView.tsx:1369`: `'inset 0 1px 0 var(--glossline),0 8px 28px rgba(0,0,0,.10)'`.
The inset glossline is themeable; the drop shadow is not. `Sidebar.tsx:1019`
(`'0 8px 24px rgba(0, 0, 0, 0.3)'`) is fully literal.

The frame itself (`Shell.tsx:735-777`) is four absolutely-positioned layers, all
token-driven except the noise: `var(--fadeL)`; `var(--glass)` + the 36px blur;
`var(--gloss)` + `inset 0 1px 0 var(--glossline)`; and a grain layer whose image is
the hard-coded `feTurbulence` data URL `GRAIN` (`Shell.tsx:93-94`,
`baseFrequency 0.85`, 2 octaves, tiled 140×140) at `opacity: var(--grain)`. The inner
window is `Shell.tsx:870-878`: `borderRadius: 12`,
`background: color-mix(in srgb, var(--win) calc(var(--wino)*100%), transparent)`,
`border: 1px solid var(--winb)`, `boxShadow: var(--wshadow)`.

In `packages/ui`, the split is cleaner in the **product** components — they use
Tailwind's arbitrary-property syntax against the tokens
(`rounded-(--r-sm)`, `rounded-(--r)`, `rounded-(--r-lg)` in `Button.tsx:67,97,98`,
`Card.tsx:29`, `CodeBlock.tsx:30`, `Composer.tsx:171,270,286,315,348`,
`Menu.tsx:22,52`, `ConversationRow.tsx:31`, `AgentErrorCard.tsx:35`,
`DecisionsCard.tsx:19`, `DownloadButton.tsx:26`) — with two literals,
`Composer.tsx:193` `rounded-[18px]` / `rounded-b-[18px]`. The **shell** primitives in
the same package do not: `ShellMenu.tsx` (6 radii, 3 shadows, 6 blurs),
`ShellTextSheet.tsx` (3/1/2), `ShellConfirm.tsx` (2/1/2), `settings.tsx` (5 radii).

**Conclusion for a theme system:** colour flows through tokens almost completely;
**radius, shadow, blur, type scale, spacing, row height and motion do not flow at
all** in the shell scope. A theme that changed radius today would have to be applied
by editing 104 inline numbers.

---

## 11. Findings

**F1 — every enabled toggle glows Hearthscale orange, whatever the colourway; and a
user-made colourway puts brown ink on its primary button.** Two independent causes:

- `theme.css:741-747` hard-codes `0 2px 8px rgba(240,138,18,0.28)` on
  `.hs-tog[data-on='true']`, and `:761` hard-codes `background: #241505` on the knob.
  Both ignore `--accent-shadow` and `--accent-ink`, which exist for exactly this.
  A green (`moss`) or blue (`ocean`) shell still has orange-glowing switches.
  The comment at `theme.css:315-317` ("nothing here names a literal color") is wrong.
- `--accent-ink` (`theme.css:224`, `#241505`) is the ink `ChatView.tsx:1497, 1516,
  1532, 2318` puts on the send/stop button. `colourway.ts`'s `sheet()` (`:162-201`)
  **never emits it**, so every colourway made with the in-app maker keeps the dark
  brown label on a hue-rotated button. `moss` and `ocean` set it by hand; `ember`
  does not.

**F2 — the reference community theme is in the deleted format and cannot load.**
`examples/theme-example/manifest.json` is `{ name, version, author, base: "dark" }`
with a single `theme.css`. `readColourway` (`shared/appearance.ts:59-73`) requires
`light.css` **and** `dark.css`, so dropping this folder into `<shared>/themes/` logs
`colourway "theme-example": no folder holds manifest.json, light.css and dark.css;
skipped` and nothing appears. `DESKTOP.md:143-144` says "The pinned `base` of the
earlier theme format is gone." Its display name (`Ember`) also collides with the
bundled `ember` colourway. `AGENTS.md:135-137` and `packages/ui/README.md:38` still
point at it.

**F3 — `packages/ui/README.md` documents the deleted theme format as "the theme
API".** Lines 27-46 describe `manifest.json { name, version, author, base }` +
`theme.css`, and `base` "pins `data-theme` on `.hs-app` while the theme is active".
None of that exists. This README is the file a community theme author reads first,
and `AGENTS.md:224-226` says "A stale note is worse than the path it describes."

**F4 — the drop-in icon set has no bundled directory, unlike fonts.**
`preload/index.ts:169-170` reads `listSets([iconsDir])` / `loadIconSet([iconsDir], …)`
— the user folder only — while fonts read `fontDirs`, which includes
`$HEARTHSCALE_BUNDLED_FONTS_DIR`. `main/index.ts:147-149` sets bundled themes and
fonts but no bundled icons. `DESKTOP.md:300-303` describes the asymmetry as intended
("and, for fonts, the one folder that ships with the app: **System**"), so this is a
seam, not a bug — but it means the product cannot ship an alternate icon set without
a code change, and a theme that brings icons must write into `<shared>/icons`.

**F5 — `.design-sync` is 33 previews and at least seven commits behind.** See the
table in §9.1. The two that will actively mislead a designer are the missing
`hs-stream-tail`/`hs-caret` classes in `conventions.md` and the "33 glyphs, one
20×20 stroked style" icon sentence.

**F6 — `NOTES.md` and `SOMEDAY.md` both claim JetBrains Mono is fetched from Google
Fonts.** It is vendored (`theme.css:11-40`, `packages/ui/src/fonts/*.woff2`,
`scripts/vendor-fonts.mjs`). `SOMEDAY.md:119-120` lists "vendored fonts (`theme.css`
still imports JetBrains Mono from Google Fonts)" as work the theme system must do —
that item is already done and should be struck.

**F7 — six `hs-*` classes are in use but absent from `packages/ui/CLASSES.md`**, the
file that calls itself "versioned API": `hs-crow`, `hs-fold`, `hs-orb`,
`hs-typing-dots`, `hs-unknown-part`, `hs-waytile` (`Shell.tsx:1075`,
`theme.css:452-474`, `Appearance.tsx:249,317,338`, `Message.tsx:49`,
`UnknownPart.tsx:25`, `Appearance.tsx:347`). `hs-crow` — the content row that holds
the transcript beside the panel — carries no CSS rule at all: it exists purely as a
theme hook and is the one such hook nobody has written down. Conversely `hs-blink` is
documented and appears only inside the vendored `hearth-face.js`. `SOMEDAY.md:115-117`
names undocumented class names as "the top maintenance cost in Obsidian".

**F8 — the icon rule has three documented exceptions and one undocumented one.**
Canon (`AGENTS.md:193-196`) says every icon is Remix. In fact: `chat-icons.tsx` is
Lucide (declared in `conventions.md`/`NOTES.md` as "a separate vocabulary", but
`lucide-react` is a runtime `dependency` of `packages/ui`, `package.json:38-40`);
`icons.tsx` is a hand-drawn 20×20 stroked product set; `siteIcons.tsx` draws remote
favicons; `fileIcons.tsx` draws OS shell icons. Only the first is written down as an
exception.

**F9 — `packages/ui/src/index.ts:2` still describes the deleted web app**: "the
components app.hearthscale.com is built from". `AGENTS.md:169` lists the same dead
host as a known-red item in the landing.

**F10 — the theme system's own numbers are already out of date.**
`SOMEDAY.md:113` says "Hearthscale has 55 today". Actual count: 25 on `.hs-app` +
45 on `.hs-shell` = **70** declared properties (before counting the light-scheme
overrides). The gap the entry describes to ~150 is smaller than written.

**F11 — `--grain` is never overridden in the light scheme.** `theme.css:238` sets
`0.016` on the base `.hs-shell` block; the light block (`:253-347`) does not restate
it, and `colourway.ts:200` emits `--grain` for dark only. Whether the light sheet is
meant to carry the dark sheet's noise is undecided in code and in canon.

**F12 — `themeColor` silently degrades for computed tokens.** `palette.ts:70-75`
matches only literal colours. A hand-authored colourway that writes
`--bg: color-mix(…)` or `--bg: rgb(var(--x))` gets `undefined`, and the window frame
and the Appearance previews fall back to the built-in colour while the shell itself
renders the new one — a visible mismatch with no warning. The generator never
produces such a value, so this only bites hand-authored colourways, which
`DESKTOP.md:569` explicitly says still work.

**F13 — two parallel chat-type systems, and "Chat text size" moves only part of
one.** The `.hs-app` scope has `--fs-chat: 14.5px` / `--lh-chat: 1.75`
(`theme.css:92-93`), read only by `.chat-markdown` (`:886-887`) — the product prose
used by the landing and `packages/ui`. The shell has `--chat-size: 15px`
(`theme.css:61`), set from the preference at `main.tsx:36` and read at exactly one
place, `ChatView.tsx:1869`, which also hard-codes `lineHeight: 1.65` beside it. The
`.hs-md` block (`theme.css:985-1110`) declares **no** `font-size` for the body, so
the body scales — but every nested size inside it is a literal that does not:
`h1` 20px, `h2` 17.5px, `h3` 16px, `h4-h6` 15px (`:1005-1027`), `code` 12.5px
(`:1055`), `table` 13.5px (`:1085`). At the 19px maximum, headings render *smaller*
than the body text they head. Nothing in canon says which of the two token pairs is
the real one.

---

## 12. The sanest token set for a full theme

Recommended, in the order the work would land. Every item composes with the existing
light/dark colourway picker (which only assigns colours) and with the separate icon
and font pickers (which are already independent axes).

**A. Shape — 5 tokens on `.hs-shell`, mirroring the existing rule verbatim.**
`conventions.md:113-115` already fixes the scale, so this is transcription, not
design: `--rad-ctl: 6px`, `--rad-row: 8px`, `--rad-mark: 10px`, `--rad-card: 12px`,
plus `--rad-round: 50%` for orbs/dots. 103 inline literals map onto these one-to-one
(31→ctl, 26→row, 5→mark, 10→card, 11→round; the ~10 stragglers at 1/3/4/5/7/14 are
the ones to reconcile while converting).

**B. Depth — 4 tokens.** `--shadow-pop` (`0 5px 16px rgba(0,0,0,.07)` — menus, tips),
`--shadow-float` (`0 8px 28px rgba(0,0,0,.10)` — the composer film),
`--shadow-modal` (`0 18px 48px rgba(0,0,0,.25)` — confirm/sheet), and the existing
`--wshadow`. Keep the `inset 0 1px 0 var(--glossline)` half as-is; it is already a
token. That removes every literal shadow except `Sidebar.tsx:1019`.

**C. Material — 2 tokens.** `--blur-surface: blur(14px) saturate(1.35)` and
`--blur-sheet: blur(36px) saturate(1.45)` (with `--blur-modal` if the 24px overlays
stay distinct). 12 + 1 + 2 call sites. Then move `GRAIN` out of `Shell.tsx:93` into a
`--grain-image` token so a theme can swap the texture (or set it to `none`) rather
than only dim it — that, plus the existing `--grain`, is the whole "background
texture" axis alongside `--bg`, `--fadeL`, `--gloss`.

**D. Type — 1 family + 6 sizes.** `--fs-xs: 10.5`, `--fs-sm: 11.5`, `--fs-cap: 12`,
`--fs-body: 12.5`, `--fs-row: 13.5`, `--fs-title: 15.5` covers 143 of the 148 inline
sizes. Keep `--chat-size` as the user-controlled outlier, and express `.hs-md`'s
nested sizes as `em` off it so headings, code and tables track the setting (F13).
Resolve the `--fs-chat`/`--lh-chat` versus `--chat-size` duplication in the same
pass. This is the single largest mechanical change and the one that makes `uiSize`
expressible as a token scale rather than Chromium page zoom (which today also scales
the webview guests).

**E. Ink and state — already complete.** No work: `--text/--mut/--dim/--capt`,
`--hov/--act/--btnhov`, `--scroll/--scrollhov`, `--glossline/--glimmer` cover every
hover treatment. The only fix needed is F1: emit `--accent-ink` from the generator
and make `.hs-tog` read `var(--accent-shadow)` and `var(--accent-ink)`.

**F. Motion — 3 tokens.** `--dur-fast: 0.12s`, `--dur: 0.15s`, `--dur-slow: 0.2s`
and one `--ease: cubic-bezier(0.4,0,0.2,1)`. Cheap, and it is what lets a theme (or
an accessibility setting) flatten animation without touching 40 rules.

**G. Icons and fonts stay separate axes, as built.** `setIconSet` already fronts all
60 roles with no cascade involvement, and fonts already ride `--font-app` /
`--font-mono` with `--font-brand` deliberately excluded. The two gaps to close before
calling the axis complete: give `chat-icons.tsx` role names inside the same store (or
port its 20 marks to Remix), and decide whether `--font-mono` should also cover
`.hs-md code` and the mono captions in previews (it already does in code).

**Sizing the result:** A + B + C + D + F = 21 new tokens on top of the 70 that exist,
i.e. **~91**, against the ~150 `SOMEDAY.md:113` estimates for "a credible rebrand".
The remainder in that estimate is per-component surface colour, which is precisely
what the `hs-*` class API (`CLASSES.md`) is for and what a theme's own stylesheet
supplies.

**Cascade note:** all of the above assume the SOMEDAY `@layer` decision
(`SOMEDAY.md:117-118`). Today the ordering is "the colourway `<style>` is injected
inside `ThemeRoot` after the base sheet" (`ThemeRoot.tsx:65`) and the generated
selector is `.hs-app[data-theme] .hs-shell` (`colourway.ts:204`) — one specificity
step above the base `.hs-shell`. A theme that also wants to restyle `.hs-button` will
need the layer, because component rules come from Tailwind's compiled output.

---

## 13. Questions the plan must answer

1. **Does the launch ship colourways only, or the full theme system?** `D14` says
   full themes are undecided and "the page carries no control for them"; `SOMEDAY.md`
   ties the theme trigger to "the app contract shipping". If launch includes a
   community theme story, D14 has to be reopened and dated.
2. **Is a theme allowed to change shape, depth, material and type at all?**
   `DESKTOP.md:571-572` says a colourway only recolours. Tokenising radius/shadow/
   blur/type (§12 A–D) is a prerequisite for any answer other than "no", and it is
   ~130 mechanical call-site edits across five files.
3. **Which of the three icon vocabularies survives?** Remix (60 roles, themeable),
   Lucide (20 transcript marks, not themeable, a runtime dependency), and the 30
   product icons in `icons.tsx` used only by the landing. Unifying on Remix removes a
   dependency and closes F8; keeping Lucide needs the exception written into
   `AGENTS.md`, which currently forbids it.
4. **Should an icon set ship in the box?** Fonts have `resources/fonts/System`; icons
   have no bundled directory at all (F4). If the answer is yes, `preload/index.ts:169`
   and `main/index.ts:149` both change.
5. **What happens to `examples/theme-example/`?** Delete it, or rewrite it as a
   `manifest.json`+`light.css`+`dark.css` colourway. Under principle 3 ("no
   backwards compatibility") it cannot stay as it is, and `packages/ui/README.md`
   §"The theme API" goes with it.
6. **Is `uiSize` page zoom or a type scale?** Chromium zoom also scales the browser
   guest and the app realms; a token scale would not. The two behave differently for
   an app that draws its own realm, and nothing in canon says which is intended.
7. **Does a theme carry its own settings?** `SOMEDAY.md:118-119` wants "theme
   settings declared in the manifest and rendered by the shell". Today `manifest.json`
   holds `{ name }` only. Anything more is a format change and a schema decision.
8. **Do colourways sync with the account, or stay machine-local?**
   `SOMEDAY.md:121-122` says "Themes are client-local files; only the selection
   follows the user" — but the accounts service is unbuilt on this branch
   (`AGENTS.md:108-111`), so "the selection follows the user" has no carrier yet.
9. **How does a theme reach an app realm?** `SOMEDAY.md:122-123` says "the shell
   pushes the theme string into every app realm". No such push exists: the platform
   serves `packages/ui` at `GET /ui/*` and nothing propagates `appearance.json` into
   a realm. The per-app `<dataDir>/appearance.json` override
   (`appearance.ts:40-44`) exists but nothing writes it.
10. **Is the light scheme meant to carry grain?** (F11) — and, more generally, which
    of the eight non-overridden shell tokens are deliberate cross-scheme constants
    versus omissions.
11. **Which chat-type pair is canonical — `--fs-chat`/`--lh-chat` or `--chat-size`
    plus an inline line-height?** (F13) And should "Chat text size" scale the whole
    assistant block (headings, code, tables) or only the body?
12. **Should the in-app maker produce the same artefact as a bundled colourway?**
    Today it emits four blob layers and 35 declarations; the three shipped ones are
    hand-authored with six layers, 36 declarations and three different token sets.
    Either the generator grows to match, or the bundled three are regenerated from
    their accents and the hand-authored versions deleted (principle 3 favours the
    second).
13. **Is `.design-sync` a launch deliverable or an internal tool?** It is 139 tracked
    files, one paid design-project seat and a vendored CLI, and it is currently 33
    previews and seven commits stale. If the public design surface at launch is the
    Claude design project, that gap is release-blocking; if it is
    `packages/ui/README.md` + `CLASSES.md`, then those two files (F3, F7) are.
