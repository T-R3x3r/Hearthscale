# 09 — Design system, themes and appearance

Date: 2026-09-05. Branch `feat/greenfield`, HEAD `f7fbde2`.
Owner to review and amend: Simon. No code is written here.

**Launch platform: Windows only.** `10-distribution-updates-performance.md` open
question 3 recommends it, macOS is that plan's Slice 9 and Linux is deferred there.
Every "verify" line below is by hand on Windows. The three checks that would read
differently on a Mac — the interface font's resolution (slice 12), `corner-shape`
support, and `fs.watch`'s recursive mode — are named as such and re-run when plan 10's
Slice 9 lands. If Simon answers that question "Windows and macOS", slice 12 gains a
second pass on the Mac and nothing else in this plan changes.

## The ask

> maybe find new default font too

> theme support, a benchmark for what is theme support for us would be if we can make something like https://github.com/aaaaalexis/obsidian-cupertino for hearthscale, which changes the look of the app into an apple product style. so changing backgrounds, drop shadows, corner radius, font, icons, and whatever else, hover details, textures of elements, like almost anything in theory, ohh and these should still be subject to the colorway picker we have for light and dark as well, so we can combine the two systems and also the separate font and icon picker.

> do a design-sync so the design system is in sync with all the various changes we have made!

---

## Where we stand

Drawn from `_research/codebase-design-system.md`, `_research/ext-themes.md`,
`_research/codebase-desktop-shell.md` and `_research/codebase-canon-digest.md`,
with the repository facts I re-verified today marked as such.

### What canon decides today

`docs/DESKTOP.md:139-148` (**D14. Appearance**) is the binding decision:

> Scheme is System, Light or Dark and always applies. A **colourway** is a recolour:
> a folder `<shared>/themes/<name>/` with `manifest.json { name }`, `light.css` and
> `dark.css`, each assigning tokens only; the built-in look is the Hearthscale
> colourway and a few bundled colourways ship read-only with the app. The pinned
> `base` of the earlier theme format is gone. Full themes — the kind that changes
> radius, shadows, icons, glass, everything — are undecided and stay in `SOMEDAY.md`;
> the page carries no control for them. Glass opacity is one token and one slider.
> Typography is the interface size and the chat text size. Contrast, accent picking
> and density are not built.

`docs/DESKTOP.md:571-572`: "a colourway only recolours: no radius, no spacing, no
layout." `docs/SOMEDAY.md:112-125` holds the deferred **Themes** entry with the
trigger "the app contract shipping — the class names must be documented before it".
Half that trigger has fired: `packages/ui/CLASSES.md` exists and Slice 3 shipped.

`AGENTS.md:189-196`: every surface renders from `packages/ui`; every icon comes from
Remix Icon through `packages/ui/src/shell-icons.tsx`, "never drawn by hand".
`PLATFORM.md` §12: "The avatar rig is vendored, and no theme, app or client patches
it; presets and colorways are spec JSON only."

**So the ask reopens a closed decision.** D14 says the page carries no theme control.
Every slice below that adds one is a dated amendment, written back into
`docs/DESKTOP.md` §1 per `AGENTS.md:210-215`.

### Tokens: two scopes, 70 declared properties

`packages/ui/src/theme.css` (1110 lines) holds both:

| Scope | Lines | Count | Who wears it |
| --- | --- | ---: | --- |
| `.hs-app` | 57-126 (light), 101-116 (dark) | 25 | `apps/landing` and the product components (Button, Card, Composer, Modal, Sheet, Menu) |
| `.hs-shell` | 128-251 (dark), 253-347 (light) | 45 | the whole desktop client |

I re-checked which of `packages/ui`'s exports the desktop imports: **77 names, and not
one of Button, Card, Composer, Modal, Sheet or Menu.** The desktop wears `.hs-shell`
and the shell primitives (`ShellMenu`, `settings.tsx`, `ShellConfirm`,
`ShellTextSheet`, the glyph sets); `.hs-app` is the landing's scope, plus the token
root the shell nests inside.

Three shell tokens are computed, and they are where the glass slider lands
(`theme.css:175-186, 231-235`): `--glass`, `--wino`, `--pane`, `--tipbg`, each a
`calc()` over `--gs`.

**There is no radius token, no generic shadow token, no blur token, no type scale and
no motion token in the `.hs-shell` scope.** `--wshadow` and `--accent-shadow` are the
only two shadows.

### What a theme cannot reach: the literals

Counted over `apps/desktop/src/renderer/src/**` plus `packages/ui/src/**` today:

| Property | Sites | Notes |
| --- | ---: | --- |
| `borderRadius` inline | 123 | 104 in the renderer, 19 in `packages/ui`; 121 in `.hs-shell` scope, 2 in `.hs-app` |
| `fontSize` inline | 181 | 148 in the renderer, 33 in `packages/ui`; 178 in `.hs-shell` scope, 3 in `.hs-app`. Exactly one reads a variable (`ChatView.tsx:1869`, `var(--chat-size)`) |
| `blur(...)` | 24 | `blur(14px) saturate(1.35)` ×12, `blur(36px) saturate(1.45)` ×1, `blur(24px) saturate(1.4)` ×2 |
| `boxShadow` inline | ~23 | mostly `inset 0 1px 0 var(--glossline),0 5px 16px rgba(0,0,0,.07)` — half token, half literal |
| `transition` inline | 14 | plus ~40 literal durations in `theme.css` |

The radius distribution matches `.design-sync/conventions.md:113-115` almost exactly —
6px ×35, 8px ×35, 10px ×5, 12px ×15, 50% ×12, 3px ×4 — so **the rule is real and simply
is not expressed as a token**. Twelve sites are outside it: 1px ×3, 2px ×1, 4px ×2,
5px ×2, 7px ×3 and 14px ×1.

`theme.css` carries **six `!important` declarations** (lines 362, 370, 383, 509, 609,
626 — verified today; the design-system digest says five). There is no `@layer` of
our own; `@import 'tailwindcss'` at line 9 brings Tailwind v4's four layers and our
rules sit unlayered above all of them.

### The appearance preference and its plumbing

`apps/desktop/src/shared/palette.ts:14-30`:

```ts
interface Appearance {
  scheme: 'system' | 'light' | 'dark';
  light: string | null;   // colourway folder for the light scheme
  dark:  string | null;   // …and for the dark scheme, chosen independently
  glass: number; uiSize: number; chatSize: number;
  icons: string | null;   // folder under <shared>/icons
  font:  string | null;   // folder under <shared>/fonts
}
```

`shared/appearance.ts:59-73` requires all three of `manifest.json`, `light.css`,
`dark.css`. `preload/index.ts:29-37` resolves `themesDir = <shared>/themes` with
`$HEARTHSCALE_BUNDLED_THEMES_DIR` behind it; `iconsDir` and `fontsDir` are the same
shape, but **icons have no bundled directory**. `ThemeRoot.tsx:65` injects the
resolved scheme's sheet as one raw `<style>` inside the root — that single line is
the whole colourway mechanism. `renderer/src/appearance.tsx` applies a change in
place; the comment is explicit: "switching anything never reloads the window."

`main/index.ts:151-176` lifts `--bg` and `--capt` out of the colourway with
`themeColor` (a regex over colour literals) for the window frame and
`nativeTheme.themeSource`. **There is no `fs.watch` on `<shared>/themes`** — verified
today; a dropped folder appears only when the Appearance page re-renders. And
**`<shared>/themes` may not exist at all**: `preload/index.ts:36` creates only
`iconsDir` and `fontsDir`, `saveColourway` (:180) creates the themes folder the first
time a colourway is saved, and the main process never creates it.

`shared/appearance.ts:40-57`'s `readAppearance(sharedDir, dataDir)` also merges a
per-app `<dataDir>/appearance.json` over the machine-wide file, and `main/index.ts:544`
watches both. Nothing in the repository writes the per-app file (F18).

### Fonts, as shipped

`theme.css:49-55` sets `--font-app: -apple-system, BlinkMacSystemFont, 'Helvetica
Neue', Helvetica, Arial, sans-serif`, `--font-mono: 'JetBrains Mono', …` and
`--font-brand` as a second copy of the same native stack. Four JetBrains Mono woff2
faces are vendored under `packages/ui/src/fonts/` (400/500/600/700) and copied into
`dist/` by `scripts/vendor-fonts.mjs`.

**On Windows that `--font-app` stack has no Apple entry, no `system-ui` and no Segoe
UI, so it resolves to Arial.** (Inferred from the stack and stock Windows font
availability; confirm by reading the computed font in the shell's devtools.) The one
bundled drop-in font set, `apps/desktop/resources/fonts/System/manifest.json`, leads
with `system-ui` — so choosing "System" in the font picker today actually *changes*
the face from Arial to Segoe UI. `packages/ui/src/Logo.tsx:80,125` set the wordmark
"Hearthscale" as live text in `--font-brand`, so **the brand lockup is Arial too**,
while `web/brand/wordmark.svg` sits unused.

### Icons: four vocabularies, one rule

- `shell-icons.tsx` — 56 `remix()` roles + 4 hand-drawn rectangles = **60 roles**,
  fronted by `setIconSet` so a drop-in SVG masks over any role.
- `ui-icons.tsx` — a 14-entry name→component table (`UiIcon`) over those roles, so a
  topic wears one mark everywhere. Its header comment says the transcript's tool marks
  are a separate vocabulary and are not in it.
- `chat-icons.tsx` — **20 Lucide marks** (`lucide-react`, ISC, a runtime dependency of
  `packages/ui`), used by `ChatView.tsx:1205, 1818, 1948, 2002` for every tool line
  and the live status. No role names; `setIconSet` cannot touch them. This contradicts
  `AGENTS.md:193-196`.
- `icons.tsx` — the 30-export 20×20 stroked product set, used by the landing only.

**Verified today: 17 of the 20 Lucide names already have a `remix()` role.** `back`
(`shell-icons.tsx:156`), `brain` (:194), `check` (:137), `chevron-down` (:131), `clock`
(:188), `code` (:204), `cursor` (:206, Lucide's `click`), `eye` (:190), `globe` (:222),
`hammer` (:202), `image` (:210), `keyboard` (:182), `pencil` (:123) and `edit` (:172)
(Lucide's `pen`), `scroll` (:208), `search` (:164), `terminal` (:192) and `close` (:220,
Lucide's `x`). Only **`camera`, `alert` and `wrench`** have no role. So retiring Lucide
adds three roles and re-points four call sites; it does not add twenty.

### Known defects this plan must close

| Id | Defect | Evidence |
| --- | --- | --- |
| F1 | Every enabled toggle glows Hearthscale orange whatever the colourway; a user-made colourway puts brown ink on its primary button | `theme.css:741-747` hard-codes `rgba(240,138,18,0.28)`; `:761` hard-codes `#241505`; `colourway.ts` `sheet()` never emits `--accent-ink` |
| F2 | The reference community theme is in the deleted format and cannot load | `examples/theme-example/manifest.json` is `{ name, version, author, base }` + one `theme.css`; `readColourway` demands `light.css` and `dark.css` |
| F3 | `packages/ui/README.md:20-46` documents the deleted theme API as current | verified today |
| F5 | `.design-sync` is 33 previews and seven commits stale | verified today: 169 mapped, 136 previews, the 33 named below |
| F6 | `NOTES.md:58-63` and `SOMEDAY.md:119-120` claim JetBrains Mono is fetched from Google Fonts | it is vendored |
| F7 | Six live `hs-*` classes are absent from `CLASSES.md` | `hs-crow`, `hs-fold`, `hs-orb`, `hs-typing-dots`, `hs-unknown-part`, `hs-waytile` — five are promoted; `hs-typing-dots` leaves with the dead component that owns it (F17) |
| F8 | The icon rule has one undocumented exception and one contradiction | Lucide in `chat-icons.tsx` |
| F9 | `packages/ui/src/index.ts:2` describes a deleted product | "the components app.hearthscale.com is built from" |
| F11 | `--grain` is never overridden in the light scheme | `theme.css:238` sets it once on the dark base |
| F13 | Two parallel chat-type systems, and "Chat text size" moves only the body | `--fs-chat`/`--lh-chat` on `.hs-app` versus `--chat-size` on `.hs-shell`; `.hs-md` nested sizes are literals |
| F14 | `.chat-markdown` (`theme.css:880-979` with its comment header) is rendered by nothing | verified today: `.design-sync/previews/ChatBubble.tsx:34`, `.design-sync/previews/StreamingIndicator.tsx:19`, a comment at `apps/landing/src/app/app.css:5`, a doc comment at `packages/ui/src/CodeBlock.tsx:15`, and `.design-sync/conventions.md:49` |
| F15 | `preload/index.ts:196` documents a field that does not exist | "`theme: null` selects the built-in look" — `Appearance` has no `theme` |
| F16 | The turn mark is Hearthscale orange under every colourway and every theme | `shell-icons.tsx:358-359` hard-codes the gradient stops `#ffd77e` and `#ef8409` |
| F17 | Three exported components are rendered by nothing | `TypingDots`, `SystemMessage` and `StreamingIndicator` (`Message.tsx:27,48,53`, exported at `index.ts:95`) appear only in `.design-sync/previews/`; `ChatBubble` beside them is live (`apps/landing/src/App.tsx:672`) |
| F18 | Nothing writes the per-app appearance override the reader merges | `shared/appearance.ts:43` merges `<dataDir>/appearance.json` and `main/index.ts:544` watches it; no code in the repository writes that file, and D15 decides client preferences are machine-wide |
| F19 | A `.hs-shell` class carries no radius of its own, so no stylesheet can restyle its corners | `.hs-glassbtn` (`theme.css:377`) sets no `border-radius`; 13 of its 15 call sites set `borderRadius: 8` inline, one sets 7 and one is round. `.hs-utilbtn` (`:385`) sets no radius and neither does its one call site, so it is reachable already |

Three digest findings this plan does not carry as defects: **F4** (icons have no
bundled directory) is answered by design in §7 — a theme's `icons/` folder is how an
alternate set ships; **F10** (the theme system's own numbers are stale) dies with the
`SOMEDAY.md` rewrite in Canon changes; **F12** (`themeColor` degrades silently on a
computed token) is answered in §6. The numbering has no silent holes.

`.design-sync/previews/` is missing all 33 of: `BrainGlyph, ChatGlyph, ClockGlyph,
CodeGlyph, CursorGlyph, EyeGlyph, ForkGlyph, HammerGlyph, HelpIcon, HelpTip,
ImageGlyph, InfoRow, LiveStatus, MSub, ModeChip, MoonGlyph, NavHeader, NavRow,
ProjectGlyph, ScrollGlyph, SessionStatusGlyph, SettingsButton, SettingsSearch,
SettingsSection, SettingsSelect, SettingsTitle, ShellConfirm, ShellTextSheet,
StackedLockup, SunGlyph, TerminalGlyph, ToggleRow, UiIcon`.

---

## What we copy, and from whom

| Source | Licence | What we copy | What we do not |
| --- | --- | --- | --- |
| `aaaaalexis/obsidian-cupertino` | MIT | **The property list only** — which visual properties a credible restyle must reach: radius scale, corner shape, shadow scale, blur scale, translucency, hover and press transforms, motion duration and easing, border width as an inset ring, type sizes with a modifier, icon treatment. Verified from the digest's reading of `src/theme.scss`, `src/elements/cupertino.scss` and the compiled `theme.css`. | Its values and its CSS. We author our own numbers, so no MIT notice needs to travel and no third party's design decisions enter our product. |
| Obsidian's theme system (docs.obsidian.md) | docs | The shape of the format: a folder, a manifest, one stylesheet, tokens under a root selector, live application without a restart. Two of its rules become ours verbatim in spirit: **no remote content in a theme** (offline and privacy) and **no `!important` in a theme** (it stops later layers winning). | The 639-variable surface, the GitHub-release installer, the community registry, and Style Settings (`mgmeyers/obsidian-style-settings`, **GPL-3.0** — the idea only, and deferred anyway). |
| VS Code colour themes | docs | One behaviour: the theme applies live while the pointer moves over the picker. | Its JSON key set and its `contributes.themes` extension shape. |
| Zed | docs | The confirmation that `mode: system \| light \| dark` with a separate theme per mode is the right split — which Hearthscale already has as scheme plus two colourways. | Its 168 flat style keys. |
| Remix Icon | Apache-2.0 | The three replacement transcript marks (`camera`, `alert`, `wrench`), picked by name on remixicon.com and written into `shell-icons.tsx`, exactly as canon already requires; the other 17 transcript names map onto roles that already exist. | Nothing drawn by hand. |
| The interface font candidates | SIL OFL 1.1 | One vendored woff2 (or variable woff2) plus its `OFL.txt`, beside the four JetBrains Mono faces. | Any commercial face; a licence purchase is a legal decision and legal is an open area. |

**Verified today, in this repository:** the 169/136 `componentSrcMap`-to-preview gap
and the exact 33 names; six `!important` in `theme.css` at lines 362, 370, 383, 509,
609 and 626, **each of them beating an inline React style, not a competing selector**;
`.chat-markdown` rendered by nothing; no `fs.watch` on the themes directory;
`<shared>/themes` is not created at startup (`preload/index.ts:36` creates only
`iconsDir` and `fontsDir`; `saveColourway` at :180 creates the themes folder lazily and
the main process never creates it at all); `corner-shape` is set nowhere in the
codebase; the desktop imports no `.hs-app` product component **except `Lockup`**
(`Logo.tsx`), which the title bar renders (`TitleBar.tsx:155, 159`); the strings
`corner-shape` and `superellipse` are present in the shipped `electron.exe` (43.4.0),
so the CSS `corner-shape` property is available to us — confirm with one
`CSS.supports('corner-shape', 'superellipse(1.1)')` in the shell's devtools on Windows
before Porcelain writes it, and again on macOS when plan 10's Slice 9 lands.

**Inferred, not verified:** that `--font-app` resolves to Arial on Windows; and that
regenerating `ember`, `moss` and `ocean` from their accents will move their pixels
slightly (the generator writes four blob layers and 35 declarations, the hand-authored
files six and 36).

---

## Design

### 1. A theme is the colourway folder with more files in it

One folder shape, one directory, one install gesture. Everything is optional except
the manifest.

```text
<shared>/themes/<folder>/
  manifest.json     { "name": "Porcelain" }        required
  theme.css         the shape sheet                optional
  light.css         the light colours              optional
  dark.css          the dark colours               optional
  icons/            manifest.json + <role>.svg     optional
  fonts/            manifest.json + face files     optional
```

**The manifest stays `{ name }` — the same one field a colourway has today.** No
`version`, no `minAppVersion`, no `author`. There is no registry to feed and no
compatibility gate to run, so any extra field would be a stub nothing calls
(principle 2). The kind of a folder is read from the files present, not from a
declared field:

- a folder with `theme.css` appears in the **Theme** picker;
- a folder with `light.css` and `dark.css` appears in the **colourway** grid;
- a folder with `icons/` offers an entry in the **icon-set** picker;
- a folder with `fonts/` offers an entry in the **font** picker.

A folder may do all four. That is the composition Simon asked for, and it costs
nothing: Porcelain's shape can be worn with Ember's colours, or the Hearthscale shape
with Porcelain's colours, because the four preference fields stay independent. §2 says
what picking a theme writes into them.

A folder the user dropped into `<shared>/themes` carries a remove control on its tile,
and a bundled one does not — the rule `DESKTOP.md:568-571` already sets for colourways,
now read once for every kind a folder can be.

**Deleted and replaced:** `readColourway`'s three-file requirement
(`shared/appearance.ts:59-73`), the `Colourway` interface in `palette.ts:28`, the
`colourways`, `listColourways`, `loadColourway`, `userColourways` and `deleteColourway`
members of the preload surface, and `examples/theme-example/` in its entirety.
`shared/appearance.ts` splits in two:

- **`shared/theme.ts`** — the folder readers. `readAppearance` does not live here.
- **`shared/preference.ts`** — `readAppearance(sharedDir)`, unchanged apart from two
  things: its coercion gains `theme: folder(merged.theme)`, and **the
  `<dataDir>/appearance.json` merge is deleted** (F18). Nothing writes that file,
  `D15` decides client preferences are machine-wide, and under the new format it would
  let one app's data directory silently set a theme for that app alone. Its
  `watchFile` at `main/index.ts:544` and the `dataDir` argument go with it.

`shared/theme.ts` holds one reader and one lister, with these signatures used
everywhere — the readers take the directory list plus a folder name, and return `null`
when no directory holds a readable folder of that name:

```ts
readTheme(dirs: string[], folder: string): ThemeData | null
listThemes(dirs: string[]): ThemeData[]
readIconSet(dirs: string[], folder: string): IconSetData | null
readFontSet(dirs: string[], folder: string): FontSetData | null

interface ThemeData {
  folder: string; name: string;
  user:  boolean;         // the folder sits under <shared>/themes, so it can be removed
  css:   string | null;   // theme.css
  light: string | null;   // light.css
  dark:  string | null;   // dark.css
  icons: IconSetData | null;
  font:  FontSetData | null;
  problems: string[];     // lint failures, each naming file and line
}
```

`interface.ts`'s `loadIconSet` and `loadFontSet` become `readIconSet` / `readFontSet`
on that signature, plus one inner reader that takes a resolved directory, so the same
inner reader serves `<shared>/icons/<name>/` and `<theme>/icons/`. No duplication, one
function each.

### 2. The preference gains one field, and no field changes meaning

```ts
interface Appearance {
  scheme: 'system' | 'light' | 'dark';
  theme:  string | null;   // NEW — the folder whose theme.css is worn
  light:  string | null;
  dark:   string | null;
  glass: number; uiSize: number; chatSize: number;
  icons:  string | null;
  font:   string | null;
}
```

Resolution, in the preload, in full — five independent reads, no chain, no second
meaning for `null`:

```
theme = prefs.theme ? readTheme(themeDirs, prefs.theme)     : null
light = prefs.light ? readTheme(themeDirs, prefs.light)?.light : null
dark  = prefs.dark  ? readTheme(themeDirs, prefs.dark)?.dark   : null
icons = prefs.icons ? readIconSet([iconsDir], prefs.icons)     : null
font  = prefs.font  ? readFontSet(fontDirs, prefs.font)        : null
```

`null` keeps the one meaning it has today: **the built-in look on that axis**. Each
reader returns `null` for a folder that was deleted, renamed or failed the lint — that
is §6's `failed(reason)` state reaching the renderer, and the renderer says so on the
tile rather than painting a substitute in silence.

**Picking a theme writes the axes the theme brings.** Selecting Porcelain writes
`theme: 'porcelain'` and, for each file the folder actually holds, `light: 'porcelain'`,
`dark: 'porcelain'`, `icons: 'porcelain'`, `font: 'porcelain'`. The axes it does not
bring are untouched. Nothing is inferred at read time: after the pick, every picker
shows the folder's own name as the selected entry, because that is what the preference
says, and moving one axis back is one gesture in that picker. The theme tile names what
it will set ("colours, icons") so the write is not a surprise.

This is why there is no second meaning for `null`, no head entry synthesised into three
pickers, and no "Use the theme's defaults" button: the values are real, so there is
nothing to reset to.

### 3. The cascade: four layers, and the six `!important` go

At the top of `theme.css`, after the Tailwind import:

```css
@layer hs.base, hs.theme, hs.colourway, hs.guard;
```

Tailwind v4 declares `theme, base, components, utilities` first, so the final order is
Tailwind's four then ours. Our rules move into `hs.base`, which keeps them where they
are today relative to Tailwind: a layer declared last beats every earlier layer, and
the relative order of Tailwind's four and ours is unchanged.

`ThemeRoot` gains one prop and wraps what it injects:

```tsx
<style>{`@layer hs.theme { ${themeCss} }`}</style>
<style>{`@layer hs.colourway { ${palettes[resolved]} }`}</style>
```

Then a theme wins over the base regardless of specificity, and a colourway wins over
the theme's colours regardless of specificity. That is why the two pickers compose
without either one needing to know about the other. `hs.guard` is the last layer and
holds the approval surfaces' pinned rules (§5, limit 2); nothing else goes in it.

**Two consequences the layers do not fix by themselves.**

**a. The unlayered app sheets.** `apps/landing/src/app/app.css` imports `theme.css` at
line 14 and then writes unlayered rules (`:20-34`); `apps/landing/src/site.css` does
the same under `.site`. Today those and `theme.css`'s rules are all unlayered, so
source order decides. Once `theme.css` sits in `hs.base`, an unlayered rule beats every
layer unconditionally — a silent cascade change to the shipped site. Both sheets are
therefore wrapped in a layer declared after `hs.colourway` in the same commit that
declares the layers, and the landing is looked at by hand in that slice. Naming them
here because no other plan owns the landing.

**b. `!important` cannot be deleted on its own.** Five of the six exist to beat an
**inline React style**, and no selector, at any specificity, beats a non-important
inline declaration. The sixth is simply redundant.

| Rule | Beats the inline style at |
| --- | --- |
| `.hs-hovink:hover { color: var(--text) }` (`theme.css:362`) | `color: 'var(--dim)'` or `'var(--mut)'` in the `style` prop of all 27 `hs-hovink` sites — `ChatView.tsx:1171, 1466, 1611`, and the class appears at `ChatView.tsx:1169, 1457, 1603, 1701, 1709, 1883, 1898, 2280`, `Sidebar.tsx:141, 613, 633, 795`, `GrantGroups.tsx:151`, `Appearance.tsx:312, 508, 727`, `Keybindings.tsx:107, 157, 196, 207`, `SettingsNav.tsx:96, 178`, `Shell.tsx:1483`, `settings.tsx:194, 374`, `ShellConfirm.tsx:20`, `ShellTextSheet.tsx:31` |
| `.hs-boxsel { color: var(--text) }` (`:370`) | `color: 'var(--dim)'` at `RightPanel.tsx:153` |
| `.hs-glassbtn:hover { background: var(--btnhov) }` (`:383`) | **nothing** — no `hs-glassbtn` site sets `background` inline, and `.hs-glassbtn:hover` at 0-2-0 already beats `.hs-glassbtn` at 0-1-0. This one is deleted on its own. |
| `.hs-work:hover span, .hs-work:hover svg { color: var(--text) }` (`:509`) | the inline `color: 'var(--dim)'` / `'var(--mut)'` on `.hs-work`'s children (`ChatView.tsx:1796, 1980`) |
| `.hs-mitem[data-sel='true'] { color: var(--text) }` (`:609`) | `color: 'var(--mut)'` at `ShellMenu.tsx:123` and `settings.tsx:48` |
| `.hs-tipwrap:hover > .hs-tip { opacity: 1 }` (`:626`) | `opacity: 0` at `ShellMenu.tsx:282` |

So the same change that deletes the `!important` **moves the resting declaration off
the `style` prop and onto the class rule**. `.hs-hovink` gains `color: var(--dim)`,
`.hs-mitem` gains `color: var(--mut)`, `.hs-boxsel`'s host gains its resting ink,
`.hs-work`'s children get their ink from `.hs-work`, `.hs-tip` gains `opacity: 0`, and
every call site drops that one property from its inline style. The hover rule then wins
by ordinary cascade, inside `hs.base`, with no `!important` and no specificity trick.
Deleting the `!important` without that move kills every hover ink change, every selected
menu row and every tooltip in the shell.

**c. The colourway selector.** The generated selector drops from
`.hs-app[data-theme] .hs-shell` (`colourway.ts:204`) to plain `.hs-shell`. The
`[data-theme]` half **is** doing work today: it makes the selector 0-3-0, which is what
puts it above the base light block `.hs-shell[data-theme='light'], [data-theme='light']
.hs-shell` (`theme.css:253`) at 0-2-0. A bare `.hs-shell` is 0-1-0 and would lose, so a
colourway would silently stop recolouring the light scheme. The layer takes that job
over. **The selector change therefore lands in the same commit as the layers (slice 7),
never before.**

### 4. The token set a theme writes: 39 new properties on `.hs-shell`

Every value below is the literal in use today. **The conversion moves no pixel except
at the 22 sites listed under "The reconciliations" at the end of this section**, which
are a separate slice with Simon's eye on them.

**Shape — 6.** Names encode the house rule in `conventions.md:113-115`, so a theme
author reads the token and knows what moves. Site counts are today's literal counts
across `apps/desktop/src/renderer/src/**` and the shell-scope files of
`packages/ui/src/**`.

| Token | Value | Replaces |
| --- | --- | --- |
| `--r-ctl` | 6px | 35 inline sites — buttons, chips, small controls |
| `--r-row` | 8px | 35 sites — rows, list items, bubbles |
| `--r-mark` | 10px | 5 sites — marks, openers, logo plates |
| `--r-card` | 12px | 15 sites — cards, the inner window, popups |
| `--r-round` | 50% | 12 sites — send button, orbs, status dots |
| `--r-xs` | 3px | 4 sites — favicons, insertion pips |

There is **no `--corner` token**. `corner-shape` is set nowhere in the codebase, so it
is one of the few properties a theme can already reach with an ordinary `hs-*`
selector; adding `corner-shape: var(--corner)` with the initial value `round` as its
default would put a no-op declaration on every shape-bearing surface so a theme could
write one variable instead of one rule. Porcelain writes `corner-shape` on the classes
itself. Where a surface has no class hook, the hook is added — which the theme needs in
any case, and which §5's inline rule already requires.

**Border — 1.** `--bw: 1px`, read by the ~37 inline `border` sites. A theme that wants
no hairlines sets it to 0.

**Depth — 5 new beside `--wshadow` and `--glossline`.**

| Token | Value | Where |
| --- | --- | --- |
| `--shadow-pop` | `0 5px 16px rgba(0,0,0,.07)` | menus, tips |
| `--shadow-float` | `0 8px 28px rgba(0,0,0,.10)` | the composer film |
| `--shadow-modal` | `0 18px 48px rgba(0,0,0,.25)` | confirm, sheet |
| `--shadow-drag` | `0 8px 24px rgba(0,0,0,.3)` | the drag ghost (`Sidebar.tsx:1019`) |
| `--ring` | `inset 0 0 0 1px var(--cardb)` | the inset ring idiom, 4 sites |

**Material — 4.**

| Token | Value | Where |
| --- | --- | --- |
| `--blur-surface` | `blur(14px) saturate(1.35)` | 12 sites |
| `--blur-overlay` | `blur(24px) saturate(1.4)` | 2 sites |
| `--blur-sheet` | `blur(36px) saturate(1.45)` | the frame |
| `--grain-image` | the `feTurbulence` data URL | moved out of `Shell.tsx:93-94` |

`--grain` (opacity) and `--fadeL` (six radial gradients) already exist and are the
rest of the texture axis. There is no separate `--bg-image`: `--fadeL` is the
background image, and a second one would be a token nothing calls.

**Type — 13 sizes, 3 weights, 1 line height.** Counted today, the shell's 178
`.hs-shell`-scope inline `fontSize` literals use **17 distinct sizes**, not nine. Four
fold into a neighbour (below); the other 13 each keep a token, so no other text
resizes:

| Token | px | Sites | Where |
| --- | ---: | ---: | --- |
| `--fs-pip` | 9.5 | 4 | the smallest badge captions |
| `--fs-mono-xs` | 10.5 | 10 | mono captions |
| `--fs-mono` | 11 | 9 | mono labels |
| `--fs-cap` | 11.5 | 13 | captions |
| `--fs-sm` | 12 | 46 | small interface text |
| `--fs-body` | 12.5 | 32 | body |
| `--fs-row` | 13 | 22 | list rows |
| `--fs-md` | 13.5 | 19 | menu items, section text |
| `--fs-prose` | 14.5 | 3 | the transcript's own prose |
| `--fs-lead` | 15.5 | 7 | leading text |
| `--fs-dialog` | 14 | 3 | confirm and sheet titles |
| `--fs-title` | 18 | 6 | page titles |
| `--fs-hero` | 27 | 1 | the empty-transcript hero |

Weights `--fw-med` 500, `--fw-semi` 600, `--fw-strong` 620. `--chat-lh: 1.65` replaces
the literal beside `var(--chat-size)` at `ChatView.tsx:1869`.

**Three sizes stay literal, with the reason.** `Logo.tsx:77` (24px) and `Logo.tsx:122`
(16.5px) are the wordmark's own tuned geometry — the file's comment already says "never
re-space it by eye" — so they are one artefact, not a type role, and they move with the
wordmark decision in slice 12, not with the type scale. `Typography.tsx:24` is
`MonoLabel`'s `size` **prop default**, not a literal in a `style` prop, and
`Typography.tsx` renders in `.hs-app` only.

**Motion — 4.** `--dur-fast` 0.1s, `--dur` 0.15s, `--dur-slow` 0.2s,
`--ease` `cubic-bezier(0.4,0,0.2,1)`. One `@media (prefers-reduced-motion: reduce)`
block sets the three durations to `0.01s` at the root and **deletes** the single
special case at `theme.css:590-594`.

**Hover and press — 2.** `--press: none` and `--hov-lift: none`, applied as a
`transform` on `:active` and `:hover` of shell buttons and rows. Both default to
`none`, so nothing changes until a theme sets them; the proof theme sets both, which
is what makes them real rather than speculative.

**The count.** Shape 6 + border 1 + depth 5 + material 4 + type 17 (13 sizes, 3
weights, `--chat-lh`) + motion 4 + hover/press 2 = **39 new theme tokens**. Slice 3
adds two more on the colour axis — `--mark-hi` and `--mark-lo`, which unfreeze the turn
mark's gradient (F16) — so beside the 70 that exist today the vocabulary is **111
properties**, against the ~150 `SOMEDAY.md:113` estimates for a credible rebrand, with
the remainder being per-component surface colour, which is what the `hs-*` class API
supplies. There is **no spacing, row-height or density token**; that is a deliberate
omission with a trigger, in Deferred and in slice 10.

**Scope.** All 39 land on `.hs-shell` only. `.hs-app` keeps `--r/--r-sm/--r-lg` and
`--shadow` as they are; its consumer is `apps/landing`, whose design pass no plan in
this set owns. A theme restyles the desktop client. That is what a theme is for.

**The type accounting.** 181 inline `fontSize` occurrences in all: 178 in `.hs-shell`
scope, of which 175 are numeric literals mapping onto the 13 tokens above (the counts
in the table sum to 175, folds included) and one already reads `var(--chat-size)`
(`ChatView.tsx:1869`); plus the three named above that stay literal. Of the 123 inline
`borderRadius` occurrences, 121 are `.hs-shell`-scope and convert; the two left alone
are `Message.tsx:15` (`'12px 12px 4px 12px'`, the landing's bubble tail) and
`icons.tsx:344` (`'50%'`), both `.hs-app` only.

**The reconciliations — 22 sites that do move.** Every one of these is a deliberate
change to a look Simon tuned by hand, so none of them belongs in an `[agent]` slice.
They are collected into slice 6a.

| Sites | Today | Becomes | Why |
| --- | --- | --- | --- |
| `ChatView.tsx:194, 1841, 2040` | `borderRadius: 1` | `--r-xs` (3px) | "corners are small and constant" names four roles; 1px is not one |
| `RightPanel.tsx:303` | `borderRadius: 2` | `--r-xs` (3px) | as above |
| `Appearance.tsx:130, 181` | `borderRadius: 4` | `--r-ctl` (6px) | as above |
| `RightPanel.tsx:1531`, `Appearance.tsx:143` | `borderRadius: 5` | `--r-ctl` (6px) | as above |
| `Appearance.tsx:515, 745`, `Sidebar.tsx:1016` | `borderRadius: 7` | `--r-row` (8px) | as above |
| `App.tsx:114` | `borderRadius: 14` on a 52px logo plate | `--r-card` (12px) | "never a radius scaled to the element" is already the rule |
| the two `fontWeight: 640` sites | 640 | `--fw-strong` 620 | one strong weight, not two |
| `ChatView.tsx` ×1 | `fontSize: 10` | `--fs-mono-xs` (10.5) | +0.5px, one site |
| `RightPanel.tsx` ×2, `settings.tsx` ×1 | `fontSize: 15` | `--fs-lead` (15.5) | +0.5px |
| `SettingsView.tsx` ×1, `Shell.tsx` ×1 | `fontSize: 18.5` | `--fs-title` (18) | −0.5px |
| `ChatView.tsx` ×1, `ShellMenu.tsx` ×1 | `fontSize: 9` | `--fs-pip` (9.5) | +0.5px |

### 5. Selector work beyond tokens, and its boundary

A theme's `theme.css` may also select on the `hs-*` class names in
`packages/ui/CLASSES.md` — pill buttons, a raised tab, a keyframe animation. Those
names are already versioned API. Three limits, each with its answer:

1. **Inline React styles beat any stylesheet, so a theme reaches a property only
   through a token — unless the resting value lives in the class rule.** No selector,
   at any specificity, in any layer, beats a non-important inline declaration. That is
   why §4 exists. But it also means the `hs-*` class API is not by itself a way to
   restyle a role: `.hs-glassbtn` carries no `border-radius` in `theme.css` (F19), and
   13 of its 15 call sites set `borderRadius: 8` inline (`ChatView.tsx:2280, 2298`,
   `RightPanel.tsx:586, 1608`, `SettingsNav.tsx:96, 178`, `Shell.tsx:1483`,
   `Sidebar.tsx:495, 974`, `settings.tsx:194, 374`, `ShellConfirm.tsx:20`,
   `ShellTextSheet.tsx:31`; the fourteenth, `Appearance.tsx:508`, sets 7 and the
   fifteenth, `ChatView.tsx:1273`, is the round jump button and also carries `hs-jump`).
   After slice 4 that inline value reads `var(--r-row)` — still inline, still beating
   any theme selector, so `.hs-glassbtn { border-radius: … }` in a theme would do
   nothing.

   **The rule this plan adopts:** for every `hs-*` class a theme is expected to
   restyle, the resting `color`, `opacity`, `background`, `border-radius`, `border` and
   `box-shadow` declarations **move out of the `style` prop into the class rule in
   `theme.css`**, and the call site drops that property. Slices 4, 6 and 7 do that as
   they convert; the same move is what lets the six `!important` go (§3b). An element
   with no class keeps its token inline, and a theme reaches it through the token only.
   Slice 13 writes the rule into `.design-sync/conventions.md`: **no inline `color`,
   `opacity`, `background`, `border-radius`, `border` or `box-shadow` on an element
   that carries an `hs-*` class a base rule also styles.**

2. **A theme must not be able to hide a consent surface.** Obsidian's "the file is the
   user's, so let it hide what it likes" does not carry here: the Hearthscale shell is
   also the approval surface for tool grants and destructive actions (`ShellConfirm`
   from `ChatView.tsx:1214`, `Shell.tsx:1281` and `Permissions.tsx:207`;
   `GrantGroups.tsx`), and a theme is arbitrary CSS in the same renderer, layered
   above the base. A theme that hid a confirm dialog's body text, or shrank "Cancel" to
   nothing while leaving the confirming action, would make a person approve something
   they cannot read.

   The answer is the fourth layer. `hs.guard` is declared last, after `hs.colourway`,
   and holds one rule per approval surface pinning the properties a person must be able
   to see: `display`, `visibility`, `opacity`, `pointer-events`, `position`,
   `font-size` and `color` on the confirm dialog's title, body and both buttons, and on
   a grant row and its switch. Those rules resolve through tokens, so a **colourway**
   still recolours them — a colourway assigns variables, and a variable is inherited,
   not overridden per rule. A **theme** cannot unset them, because `hs.guard` beats
   `hs.theme`. The lint (limit 3) also rejects a theme sheet that names those classes
   directly, so the common mistake is reported rather than merely overruled. This is a
   new decision, so it goes into D19.

3. **A theme must stay offline and must not break out of its layer.** A load-time lint
   rejects a sheet and names the file and line when it contains:
   - `@import`, `url(http`, `url(https`, `url(//` — the client stays offline and
     private, which is `PLATFORM.md` §1's promise;
   - `!important` — it would beat the colourway layer above it;
   - the approval-surface class names of limit 2;
   - **unbalanced braces.** The layer is applied by string concatenation
     (`@layer hs.theme { ${themeCss} }`), so one stray top-level `}` closes the wrapper
     early and every rule after it is parsed **unlayered** — and an unlayered rule beats
     every layer, including `hs.colourway`, destroying exactly the composition the ask
     asks for. The lint counts braces outside strings and comments and rejects any
     sheet that does not return to depth zero, or that would reach depth zero before its
     end.

A theme **may not** patch the avatar rig: `PLATFORM.md` §12 fixes that, and this plan
does not reopen it. A theme also does not change the app icon, the app name or the
native menus; those are the operating system's, not the stylesheet's.

### 6. Failure, hot reload and the window frame

States for the selected theme: `none` → `active` → `active` again on any change under
its folder → `failed(reason)` when a read, parse or lint fails. A failed theme is
listed with its reason on its tile and cannot be selected; a theme that fails while
selected paints the built-in look **and says so on the page** — the reason is never
swallowed. The reader it replaces, `loadColourway`, already warns and returns null on
the same principle ("the app must always open, on the built-in look at worst"), and
`readTheme` keeps it: this is ordinary error handling with a visible message, not a
fallback branch hiding a missing input.

**The folder exists before the watcher does.** `<shared>/themes` is not created at
startup today: `preload/index.ts:36` creates `iconsDir` and `fontsDir` only, and
`saveColourway` (:180) creates the themes folder lazily the first time a colourway is
made. On a profile where nobody has made one, the folder is absent and
`fs.watch(themesDir)` throws `ENOENT` at window creation. So **the main process calls
`mkdirSync(themesDir, { recursive: true })` before it starts the watcher**, and the
preload's `mkdirSync` list at :36 gains `themesDir` so the "Themes folder" button always
opens something.

**One watcher, in the main process.** `fs.watch(themesDir, { recursive: true })`,
debounced 100 ms, next to the existing `watchFile` on `<shared>/appearance.json`
(`main/index.ts:544-546`; the `<dataDir>` half of that loop goes, per §1). It re-runs
`recolorFrame()` and sends `hs:themes` to the renderer, which re-reads through the
preload and re-renders in place. That gives theme hot reload for an author and makes a
dropped folder appear without a restart, with one watcher rather than two. `recursive`
is supported on Windows and macOS; if Linux ever comes into scope, that is the one line
plan 10's Linux slice must revisit.

The frame keeps reading `--bg` and `--capt` as colour literals
(`palette.ts:70-75`). The lint reports a selected colourway whose `--bg` or `--capt`
is not a plain colour, so the mismatch F12 describes becomes a named problem instead
of a silent substitution. `palette.ts` gains `themeValue(css, token)` returning the
raw declaration text; `themeColor` becomes `themeValue` plus a colour check, and the
preview tiles read `--r-card`, `--shadow-modal` and `--grain` through it so a tile
shows the theme's shape, not only its colours.

### 7. Icons: one vocabulary, and Lucide goes

**Three new roles, not twenty.** 17 of the 20 Lucide names already have a `remix()`
role in `shell-icons.tsx` (the table in "Where we stand"). Only `camera`, `alert` and
`wrench` are new, so the role list goes from **60 to 63**. The other 17 transcript
names map onto roles that exist: `click`→`cursor`, `pen`→`pencil`, `x`→`close`, and
fourteen that match by name.

**Where the name→glyph lookup lives.** `ui-icons.tsx` already holds exactly this
pattern — a `Record<name, ComponentType<GlyphProps>>` behind one `UiIcon` component —
and its header comment currently ends "The chat transcript's tool marks are a separate
vocabulary and are not here." That sentence is the exception this slice removes: the
transcript's 20 names join that table, `UiIconName` grows by them, and `ChatView`'s
`ACTION_ICON` map (`ChatView.tsx:396`) and its four `ChatIcon` call sites (`:1205,
1818, 1948, 2002`) draw `UiIcon` instead. One table, one component, one vocabulary.

`chat-icons.tsx`, the `ChatIcon` and `ChatIconName` exports and the `lucide-react`
dependency of `packages/ui` are **deleted**. Consequences: one runtime dependency
fewer; every tool line becomes themeable through `setIconSet`; `AGENTS.md`'s icon rule
stops having an undeclared exception; the drop-in role list in `DESKTOP.md` Slice 2
grows from 60 to 63.

**No bundled icons directory is added.** A theme's `icons/` folder is how an
alternate icon set ships, which closes F4 by design rather than by adding a second
directory nobody else uses. The proof theme's icons are written from Remix line
variants by a build script reading a role→name map in the theme's source folder —
picked and named, never drawn.

### 8. The Appearance page

Section order becomes: **Colour scheme · Theme · Colourway · Interface · Glass ·
Typography**. Theme sits above Colourway because you choose a look, then recolour it.

The Theme section is a tile grid in the same visual language as the colourway grid: a
`Hearthscale` tile (the built-in look, `theme: null`) then one tile per theme folder,
then the existing **Themes folder** button, which is already there. Each tile draws
`ShellPreview` with that theme's radius, shadow and grain read from its own CSS, and
names underneath it the axes picking it will set ("shape, colours, icons"). Hovering or
keyboard-focusing a tile applies the theme live on the real shell and leaving restores
the saved look — the same `previewColourway` machinery, generalised to a whole draft.
There is no `preview.png`; a drawn tile can never be stale, and a gallery image is only
needed when a gallery exists.

**A theme the user dropped in carries a remove control; a bundled one does not** — the
same `TrashGlyph` a `ColourwayTile` already has, driven by `ThemeData.user`. The preload
surface therefore keeps a `userThemes`/`deleteTheme` pair, renamed from
`userColourways`/`deleteColourway`, and one folder that is both a theme and a colourway
has one remove control that removes the folder.

**No synthetic head entries and no reset button.** §2 writes real folder names into
`light`, `dark`, `icons` and `font` when a theme is picked, so every picker already
shows the theme's name as an ordinary selected entry. Each list therefore draws each
folder **once**, in its own body, selected when the preference names it — Porcelain is
one tile in the Theme grid and one tile in the colourway grid, and the two mean
different things, so neither is a duplicate of the other. `Default` keeps its place at
the head of the icon and font lists and means what it means today.

`settings/search.ts` needs both halves. Its `FIXED` array gains a `theme` row so the
search finds the section, and its colourway index (`:162, :175`) now walks `listThemes`
instead of `listColourways`/`loadColourway`: a folder is indexed under **every** kind
its files make it — a theme with `light.css`+`dark.css` appears as a Theme hit and as a
Colourway hit, a folder with neither appears as neither, and a folder whose lint failed
is not indexed at all. `data-row="theme"` anchors the Theme hit.

### 9. Chat type, resolved

`--fs-chat` and `--lh-chat` on `.hs-app`, and the whole `.chat-markdown` block with its
comment header — **`theme.css:880-979`**, not 885-967; the last three rules
(`.chat-markdown table` at 964-968, `th, td` at 970-975 and `th` at 977-979) are inside
it and a shorter range would strand them — are **deleted**. Nothing renders the class.
Its five references and what each becomes:

| Reference | Becomes |
| --- | --- |
| `.design-sync/previews/ChatBubble.tsx:34` (`className="chat-markdown"`) | the `className` is dropped. This preview is `.hs-app` scope; `.hs-md` is a `.hs-shell` class and does not belong in it |
| `.design-sync/previews/StreamingIndicator.tsx:19` | the whole preview goes, with its component (F17) |
| `apps/landing/src/app/app.css:5` (a comment) | the phrase "and chat-markdown treatments" is struck |
| `packages/ui/src/CodeBlock.tsx:15` (a doc comment naming "the `.chat-markdown` treatment") | the sentence keeps only what stays true: inline `code` spans are never a block |
| `.design-sync/conventions.md:49` | the sentence lists the helper classes that exist; `chat-markdown` leaves it in the same edit that removes `hs-stream-tail` and `hs-caret` |

`--chat-size` plus the new `--chat-lh` is the one chat-type pair. `.hs-md`'s nested
sizes — **`theme.css:1014-1025` (the four heading sizes), `:1065` (`code`) and `:1095`
(`table`)** — are re-expressed in `em` off the body, so "Chat text size" scales
headings, code and tables with the prose instead of leaving headings smaller than the
body at the 19px maximum.

### 10. Interface size stays page zoom

`uiSize` remains `webFrame.setZoomFactor`. Reason: zoom scales the app realms and the
browser guests with the shell, and a token scale would not; two scaling systems would
fight over the same slider. The type tokens exist for themes, not for the size
control. This closes the question the design-system digest raises without building a
second mechanism.

### 11. Porcelain: the proof

One bundled theme at `apps/desktop/resources/themes/porcelain/`, carrying
`theme.css`, `light.css`, `dark.css` and `icons/`. It is the completeness test — if
Porcelain cannot express the look with the 39 tokens plus `hs-*` selectors, the
vocabulary is wrong and grows before launch, exactly as `PLATFORM.md` §10 uses the
router app as its contract test.

What Porcelain sets, in outline:

```css
/* theme.css */
.hs-shell {
  --r-ctl: 8px; --r-row: 10px; --r-mark: 999px; --r-card: 20px;
  --bw: 1px;
  --ring: inset 0 0 0 1px rgba(0,0,0,.075);
  --shadow-pop:   0 12px 24px -4px rgba(0,0,0,.08), 0 8px 16px -4px rgba(0,0,0,.04);
  --shadow-float: 0 14px 40px rgba(0,0,0,.10);
  --shadow-modal: 0 14px 62px rgba(0,0,0,.25);
  --blur-surface: blur(4px) saturate(1.5) brightness(1.025);
  --blur-sheet:   blur(8px) saturate(1.5) brightness(1.025);
  --grain: 0;
  --press: scale(0.94); --hov-lift: translateY(-1px);
  --dur-fast: 80ms; --dur: 160ms; --dur-slow: 320ms;
  --ease: cubic-bezier(0.32, 0.72, 0, 1);
}
/* corner-shape has no token: the theme writes it on the classes. */
.hs-shell, .hs-menu, .hs-tip, .hs-card, .hs-glassbtn, .hs-utilbtn {
  corner-shape: superellipse(1.1);
}
.hs-utilbtn, .hs-glassbtn { border-radius: var(--r-mark); }
```

**That last rule only works because slice 4 moved the resting radius into the class
rule** (§5, limit 1). Until then `.hs-glassbtn`'s corners are set inline at 14 of its 15
call sites and no theme selector can reach them (F19). This is the clearest single
reason the inline-to-class move is not optional.

**Porcelain breaks a house rule on purpose, and that is allowed.**
`.design-sync/conventions.md:113-115` decides "Corners are small and constant… Never a
pill, never a radius scaled to the element", and `--r-mark: 999px` is a pill. The rule
binds the built-in look and every new surface the product adds; it does not bind a
theme, because departing from the house style is what a theme is for. Slice 13 writes
that boundary into `conventions.md` — otherwise the document says one thing and the
bundled theme does another.

`light.css` and `dark.css` carry a neutral system palette as plain literals so the
frame reader keeps working. `fonts/manifest.json` names the OS stack with
`faces: []` — no face is bundled, because the obvious Apple candidate cannot be
redistributed. `icons/` carries the Remix line variants of the 63 roles.

**Its values are ours.** We take the property list from obsidian-cupertino and write
our own numbers, so no third-party licence notice needs to travel with a file we ship.

### 12. Process boundaries

Nothing in this plan touches `hearthp` or `hearthd`. No route is added. Everything is
`packages/ui` (tokens, layers, glyphs, `ThemeRoot`), `apps/desktop/src/shared`
(`theme.ts`, `preference.ts`, `palette.ts`, `colourway.ts`, `interface.ts`),
`apps/desktop/src/preload/index.ts` (the five reads and the surface),
`apps/desktop/src/renderer` (the token conversion, `env.d.ts`, the settings search and
the Appearance page), `apps/desktop/src/main/index.ts` (the themes-folder creation, one
watcher, the frame reader) and — for the layer wrapping only —
`apps/landing/src/app/app.css` and `apps/landing/src/site.css`.

**A theme does not reach app realms at launch.** A realm receives `data-theme` only, as
today. Reason: injecting an author's CSS into a third-party document is a security and
stability surface that buys almost nothing at launch — the shipped chat app uses
`contributes.main.kind: 'core-session'`, so the shell draws its transcript and no
realm is on screen in the ordinary case. This is a deliberate narrowing of
`SOMEDAY.md`'s "the shell pushes the theme string into every app realm", written back
as a canon change with its own trigger.

### 13. What this plan provides, and what it assumes

**Provides to the other categories:**

- The 111-property token vocabulary and the `hs-*` class list every new surface must
  use instead of an inline literal, plus §5's rule that a resting declaration on a
  classed element lives in the class rule, never in the `style` prop.
- One icon vocabulary — 63 Remix roles in `shell-icons.tsx`, reached through one
  `UiIcon` table. Any plan that adds a mark picks it on remixicon.com, names it there,
  and adds it to the table; no plan adds a second icon library.
- The theme format `10-distribution-updates-performance.md` packages and a later
  marketplace would carry.
- The default interface font, which retires half of `SOMEDAY.md`'s "self-hosted fonts"
  item for the landing.
- A tokenised type scale and row vocabulary `08-settings-and-ui-polish.md` can build
  new pages against without inventing sizes.
- **`11-documentation.md` needs two things from this plan.** Its `/docs/appearance/`
  page (`11-documentation.md:430`) lists "Scheme, colourways, the maker, icon sets,
  fonts, glass, sizes" and must gain a **Theme** section; and it needs a new
  **"Write a theme"** page covering the folder shape, the 39 tokens, the four layers,
  the `hs-*` class API and the lint, because this plan invents a format a person is
  meant to author. Neither exists in that plan today.

**Assumes from the other categories:**

- **`10-distribution-updates-performance.md`** carries
  `apps/desktop/resources/themes/**` and `packages/ui/dist/fonts/**` into the installed
  artifact. Today `main/index.ts:147-149` resolves those with `../../resources`, which
  only works from a source checkout — that plan already records the same line at its
  `:42`. Its open question 3 (Windows only at launch) also fixes this plan's
  verification platform.
- **`11-documentation.md`** builds `.hs-doc` "modelled on the existing `.chat-markdown`
  block at `theme.css:885-980`" (`:185, :352-355`) — the block slice 1 deletes. Either
  that plan's `.hs-doc` slice lands before slice 1, or `.hs-doc` is authored from the
  pre-deletion text, which slice 1 therefore quotes into its commit message. Whichever
  Simon picks, `.hs-doc` is a `.hs-app`-scope class of its own and does not become
  `.hs-md`.
- No plan renames an `hs-*` class or a token without updating `CLASSES.md` and
  `.design-sync/config.json` in the same commit, which `DESKTOP.md` §2 already binds.
- **`08-settings-and-ui-polish.md`** keeps the Appearance page; the Theme section moves
  with the page and needs no change if the nav's groups are renamed.
- No plan writes a new inline radius, shadow, blur or font-size literal after slice 6,
  and no plan writes an inline `color`, `opacity`, `background`, `border-radius`,
  `border` or `box-shadow` on an element carrying an `hs-*` class a base rule styles.
- **No plan owns a landing design pass.** `apps/landing` is nobody's in this set. This
  plan touches it only to wrap its two stylesheets in a layer (§3a) and to strike one
  stale comment; everything else about the landing's look is out of scope for launch.

---

## Build order

### 1. Repair the written vocabulary — [agent]

**Goal.** Nothing in the repository describes a theme format, a class or a font
arrangement that does not exist.

**Changes.** `.design-sync/conventions.md`: delete `hs-stream-tail` and `hs-caret` and
`chat-markdown` from the helper-class sentence (lines 49-50), leaving `hs-gold-text`;
replace the icon sentence at 104-105 with the real vocabulary (Remix roles plus four
rectangles on a 24-unit box, fill-first; `icons.tsx` as the landing's 20×20 stroked
set); add the 13 shell tokens the table omits. `.design-sync/NOTES.md`: rewrite the
Fonts section (F6) and delete the `themeCss`/`themeBase` paragraph.
`packages/ui/README.md:20-46`: delete the whole "The theme API" section pending slice
8's replacement. `packages/ui/src/index.ts:2`: the package description names the
product it is for, not `app.hearthscale.com` (F9). `packages/ui/CLASSES.md`: add
`hs-crow`, `hs-fold`, `hs-orb`, `hs-unknown-part`, `hs-waytile` (F7 — **not**
`hs-typing-dots`; see below). Delete `examples/theme-example/` (F2) and the two
pointers at `AGENTS.md:135-137` and `packages/ui/README.md:38`.

**Delete `theme.css:880-979`** — `.chat-markdown` with its comment header (F14) — and
the `--fs-chat`/`--lh-chat` tokens, and correct its five references exactly as §9
tabulates: `previews/ChatBubble.tsx:34` drops the `className`, `app.css:5` and
`CodeBlock.tsx:15` lose the phrase, `conventions.md:49` loses the name, and
`previews/StreamingIndicator.tsx` goes with its component.

**Delete `TypingDots`, `SystemMessage` and `StreamingIndicator`** (F17): the three
components in `Message.tsx`, their exports at `index.ts:95`, their three
`componentSrcMap` entries in `.design-sync/config.json` and their three previews. They
are rendered by nothing — verified, their only consumers are `.design-sync/previews/`.
`ChatBubble` beside them stays: `apps/landing/src/App.tsx:672` renders it. This is why
`hs-typing-dots` is not promoted to `CLASSES.md`: the class exists only inside
`TypingDots`, so it leaves with it, and `previews/StreamingIndicator.tsx` — the one file
that still names the non-existent `hs-stream-tail` — leaves in the same edit rather than
being repaired.

Correct the `setAppearance` comment at `preload/index.ts:196` (F15). Strike
`SOMEDAY.md:119-120`'s Google Fonts claim (F6).

**Verified.** `grep -r "hs-stream-tail\|hs-caret\|chat-markdown\|theme-example\|TypingDots\|StreamingIndicator" .`
returns nothing outside `out/` and `dist/`. The shell builds and the transcript, landing
and settings look exactly as before.

### 2. One icon vocabulary — [needs Simon, after question 8]

**Goal.** Every mark a user sees comes from Remix Icon and can be replaced by an icon
set.

**Needs Simon because** two standing rules meet here: the transcript's tool marks were
kept apart from the drop-in icon sets on purpose, and the icon rule in `AGENTS.md` says
every icon comes from Remix Icon. Question 8 decides which rule the transcript follows;
the changes below are the "Remix" answer.

**Changes.** **Three** new `remix()` roles in `packages/ui/src/shell-icons.tsx` —
`camera`, `alert`, `wrench` — picked on remixicon.com; the other 17 transcript names
map onto roles that already exist (`click`→`cursor`, `pen`→`pencil`, `x`→`close`, and
fourteen matching by name). `ui-icons.tsx` gains those 20 names in its `UiIconName`
union and its `ICONS` table, and its header comment loses the sentence "The chat
transcript's tool marks are a separate vocabulary and are not here."
`ChatView.tsx:265, 331, 396, 406` retype `ChatIconName` to `UiIconName`, and
`ChatView.tsx:1205, 1818, 1948, 2002` draw `UiIcon`. **Deleted:**
`packages/ui/src/chat-icons.tsx`, its `index.ts` exports, and `lucide-react` from
`packages/ui/package.json`. `.design-sync/config.json` updated in the same commit;
`packages/ui` rebuilt.

**Verified.** Run a session that reads a file, edits one, runs a command, browses and
makes an image: every tool line carries its mark and the "Worked" summary is unchanged.
Drop a folder into `<shared>/icons` naming `wrench` and `terminal` and watch both tool
lines' marks change with no restart — one new role, one that was already there.

### 3. Colour completeness — [agent, after question 4]

**Goal.** A colourway recolours everything it is supposed to recolour (F1, F16).

**Changes.** `theme.css:741-747` and `:759-765` read `var(--accent-shadow)` and
`var(--accent-ink)`; the comment at `:315-317` that claims no literal colours becomes
true. `TurnMark` (`shell-icons.tsx:353-371`) stops hard-coding `#ffd77e` and `#ef8409`
and reads two new colourway tokens, `--mark-hi` and `--mark-lo`, defaulting to those
two values on the base — otherwise the turn-rail mark stays Hearthscale orange under
every colourway and every theme (F16). `shared/colourway.ts` `sheet()` emits
`--accent-ink`, `--ok`, `--warn`, `--bad`, `--mark-hi`, `--mark-lo`, a light-scheme
`--grain`, and six blob layers instead of four, so a made colourway is the same
artefact as a bundled one.

**After question 4** because the light-scheme `--grain` value is what that question
decides; an agent running this slice first has to invent the number.

**Verified.** Make a green colourway in the maker: every enabled toggle glows green,
the send button's label is legible, the status marks are the colourway's, the turn mark
at the end of a reply is green, and the background blob field matches `moss`.

### 4. Shape and depth tokens — [agent]

**Goal.** Radius, border width and shadow flow through variables, and a theme can reach
a classed surface's corners.

**Changes.** 12 tokens on `.hs-shell` — shape 6, `--bw`, depth 5 — and the **121
`.hs-shell`-scope inline `borderRadius` sites**, ~37 `border` sites and ~23 `boxShadow`
sites converted. The two `.hs-app`-scope sites (`Message.tsx:15`, `icons.tsx:344`) are
left alone.

Files, in full. Renderer: `ChatView.tsx`, `RightPanel.tsx`, `Shell.tsx`, `Sidebar.tsx`,
`siteIcons.tsx`, `settings/ConnectorMark.tsx`, `settings/GrantGroups.tsx`,
`settings/SettingsNav.tsx`, `settings/SettingsView.tsx`, `settings/pages/App.tsx`,
`settings/pages/Appearance.tsx`, `settings/pages/Connectors.tsx`,
`settings/pages/Keybindings.tsx`, `settings/pages/Permissions.tsx`. `packages/ui`,
shell scope only: `settings.tsx`, `ShellMenu.tsx`, `ShellConfirm.tsx`,
`ShellTextSheet.tsx`, `UnknownPart.tsx`. Plus the fixed geometry in `theme.css`
(`.hs-tog`, `.hs-range`, `.hs-work`, the scrollbars).

**And the inline-to-class move for radius** (§5, limit 1): `.hs-glassbtn` gains
`border-radius: var(--r-row)` in `theme.css`, and 13 of its 15 call sites drop
`borderRadius` from the `style` prop; `.hs-jump` takes `var(--r-round)` in its own rule
so `ChatView.tsx:1273` drops it too; `Appearance.tsx:508` keeps its inline `7` until
slice 6a reconciles it to `--r-row`, and drops it there. The same move is made for
every other `hs-*` class whose call sites agree on a radius. `.hs-utilbtn` needs no
move — it sets no radius anywhere and its one call site
(`TitleBar.tsx:41`) sets none either, so a theme can already give it one, provided the
theme also gives it a background, which the class has none of. Without this move a
theme cannot restyle a role's corners at all (F19), and Porcelain's own sketch does not
work.

**Verified.** In the shell's devtools, set `--r-card: 22px` and `--r-ctl: 2px` on
`.hs-shell`: every card, window, popup and control follows in one step, and nothing
keeps a square corner. Then, in an injected sheet, write
`.hs-glassbtn { border-radius: 999px }` and confirm every glass button becomes a pill —
the proof the resting radius left the `style` prop. Then confirm the app is
pixel-identical with the tokens at their defaults; the 12 radius reconciliations are
**not** in this slice.

### 5. Material and motion tokens — [agent, after question 4]

**Goal.** Blur, texture and animation flow through variables.

**Changes.** `--blur-surface`, `--blur-overlay`, `--blur-sheet` over the 15 sites;
`GRAIN` moves out of `Shell.tsx:93-94` into `--grain-image`; four motion tokens over
the ~40 literal durations in `theme.css` and the 14 inline transitions; one
reduced-motion block replacing the special case at `theme.css:590-594`.

**After question 4** because the light scheme's `--grain` value is set here as well as
in the generator.

**Verified.** Set `--grain-image: none` and `--blur-sheet: none` in devtools — the
frame loses its noise and its blur with no other change. Turn on the OS "reduce
motion" setting and confirm the sidebar, menus, sweep and spinner stop animating.

### 6. Type tokens — [agent, after question 6]

**Goal.** Every font size in the shell is a variable, and the chat size scales the whole
reply.

**Changes.** 13 size tokens, 3 weight tokens and `--chat-lh` on `.hs-shell`; the 175
`.hs-shell`-scope numeric `fontSize` literals converted; `.hs-md`'s nested sizes at
`theme.css:1014-1025, 1065, 1095` re-expressed in `em` (F13). The three literals §4
names stay: `Logo.tsx:77` and `:122` (the lockup's tuned geometry) and
`Typography.tsx:24` (a prop default in `.hs-app` scope).

Files, in full. Renderer: `AppMainView.tsx`, `ChatView.tsx`, `RightPanel.tsx`,
`Shell.tsx`, `Sidebar.tsx`, `settings/ArchiveSection.tsx`, `settings/ConnectorMark.tsx`,
`settings/Facts.tsx`, `settings/GrantGroups.tsx`, `settings/SettingsNav.tsx`,
`settings/SettingsView.tsx`, `settings/pages/App.tsx`, `settings/pages/Appearance.tsx`,
`settings/pages/Connectors.tsx`, `settings/pages/Keybindings.tsx`,
`settings/pages/Permissions.tsx`, `settings/pages/Schedules.tsx`. `packages/ui`, shell
scope only: `settings.tsx`, `ShellMenu.tsx`, `ShellConfirm.tsx`, `ShellTextSheet.tsx`,
`UnknownPart.tsx`, `LiveStatus.tsx`.

**After question 6** because whether the chat size scales the whole reply is what that
question decides, and it is the difference between re-expressing `.hs-md` in `em` and
lowering the size maximum.

**Verified.** Set the chat text size to 19: headings, code and tables grow with the
body instead of ending up smaller than it. Set `--fs-row: 16px` in devtools and watch
every list row and menu item follow. Confirm the app is otherwise pixel-identical; the
eight type reconciliations and the two weight reconciliations are **not** in this slice.

### 6a. The reconciliations — [needs Simon]

**Goal.** The stray radii, weights and type sizes come to the house roles, and Simon
sees each one.

**Changes.** Exactly the 22 sites in §4's reconciliation table, and nothing else. Each
one is a one-line edit from a literal to a token, and each moves the look: **twelve
radii** (eleven by 1-2px, plus the App page's 52px logo plate from 14px to 12px), **two
weights** from 640 to 620, and **eight type sites** by 0.5px each.

**Needs Simon because** the last five commits on this branch are one-notch adjustments
to a single mark. An agent slice cannot both change the look and verify that the look
did not change, which is what slices 4 and 6 claim. Splitting them out is what makes
"pixel-identical" a checkable statement in those two slices.

**Verified.** A before/after screenshot per site, at 100 % zoom, in both schemes. Simon
accepts or reverts each one; a reverted site keeps its literal and is recorded in
`conventions.md` as an exception with its reason, so slice 13 does not re-open it.

### 7. The cascade — [agent]

**Goal.** A theme wins without specificity tricks and without `!important`, and a
consent surface cannot be hidden.

**Changes.** `@layer hs.base, hs.theme, hs.colourway, hs.guard;` declared in
`theme.css`; the base rules moved into `hs.base`; the approval-surface rules of §5
limit 2 written into `hs.guard`. **`apps/landing/src/app/app.css:20-34` and
`apps/landing/src/site.css` are wrapped in a layer declared after `hs.colourway` in the
same commit** — today they are unlayered and decided by source order against
`theme.css`, and moving `theme.css` into a layer would silently hand them the whole
cascade (§3a).

The six `!important` deleted, and with them **the inline-to-class move of §3b**:
`.hs-hovink`, `.hs-boxsel`, `.hs-mitem`, `.hs-work`'s children and `.hs-tip` gain their
resting `color`/`opacity` in `theme.css`, and the call sites in `ChatView.tsx`,
`RightPanel.tsx`, `Sidebar.tsx`, `ShellMenu.tsx`, `settings.tsx`, `ShellConfirm.tsx`,
`ShellTextSheet.tsx`, `GrantGroups.tsx`, `Appearance.tsx`, `Keybindings.tsx`,
`SettingsNav.tsx` and `Shell.tsx` drop that one property. The `.hs-glassbtn:hover`
`!important` at `theme.css:383` is the one that goes on its own.

`ThemeRoot` gains a `themeCss` prop and wraps both injected sheets in their layers.
`colourway.ts`'s selector drops to `.hs-shell` **in this commit and no earlier** — the
`[data-theme]` half is carrying the specificity that beats the base light block until
the layers exist (§3c).

**Verified.** Inject `@layer hs.theme { .hs-shell { --r-card: 22px } }` by hand and
confirm it beats the base with a lower-specificity selector. Wear `ocean` in the light
scheme and confirm it still recolours — the specificity check for the selector drop.
Hover every kind of ink-changing control, open a menu and select a row, and hover a
tooltip: all three still work with the `!important` gone. Inject
`@layer hs.theme { .hs-confirm span { display: none } }` and confirm the confirm
dialog's text and both buttons stay visible. Open the landing and the roadmap page and
confirm their chrome is unchanged.

### 8. The theme format, its loader and its watcher — [agent]

**Goal.** A folder dropped into `<shared>/themes` becomes a wearable theme.

**Changes.** `shared/appearance.ts` splits into `shared/theme.ts` (`readTheme`,
`listThemes`, the lint) and `shared/preference.ts` (`readAppearance(sharedDir)`, its
coercion gaining `theme`, and **without** the `<dataDir>/appearance.json` merge — F18).
`main/index.ts:544` watches one file, not two, and calls
`mkdirSync(themesDir, { recursive: true })` before it starts the recursive watcher and
the `hs:themes` send. `preload/index.ts:36` adds `themesDir` to its `mkdirSync` list.
`interface.ts` becomes `readIconSet`/`readFontSet` on the §1 signature plus one inner
reader. `palette.ts` gains `themeValue`; `Appearance` gains `theme`.

The preload surface: `colourways`, `listColourways`, `loadColourway`, `userColourways`
and `deleteColourway` are replaced by `theme`, `listThemes`, `readTheme`, `userThemes`
and `deleteTheme`; `saveColourway` and `previewColourwayCss` keep their names, since the
maker still makes a colourway. **`apps/desktop/src/renderer/src/env.d.ts:33, 67-71, 89`
declares the new surface** and **`renderer/src/shell/settings/search.ts:162, 175` moves
to `listThemes`** with the indexing rule of §8 — without both, this slice does not
compile. `renderer/src/appearance.tsx` carries the theme through and generalises
`previewColourway` to `previewAppearance`. `packages/ui/README.md` gains the new "The
theme API" section describing the folder, the tokens, the four layers and the lint.

**Verified.** Start the app on a profile that has no `<shared>/themes` folder: it opens,
the folder now exists, and the "Themes folder" button opens it. Copy a folder holding
only `manifest.json` and a `theme.css` that sets `--r-card: 24px` into it while the app
runs: it appears in the list without a restart. Select it — corners change with no
window reload. Edit the file and save: the shell follows within a second. Add
`!important`: the theme is listed with the reason and cannot be selected. Paste a theme
with one stray closing brace: it is listed as failed and **no** rule of it applies
anywhere. Delete the folder while it is worn: the shell returns to the built-in look and
the preference clears. Search the settings for the folder's name and confirm it is found
once per kind its files make it.

### 9. The Appearance page's Theme section — [agent]

**Goal.** The four pickers compose on screen.

**Changes.** A Theme section between Colour scheme and Colourway, with tiles drawn
from each theme's own tokens, live preview on hover and keyboard focus, a failed-theme
state, and a remove control on a tile whose folder is under `<shared>/themes`. Picking a
tile writes the axes the theme brings (§2); the tile names them underneath it. The
colourway grid, the icon select and the font select **do not gain a synthetic head
entry** — they list the theme's folder once, in their body, selected when the preference
names it. `settings/search.ts`'s `FIXED` array gains the `theme` row and
`data-row="theme"` anchors it.

**Verified.** With the slice 8 test theme installed: pick it, then pick `ocean` for
dark and `ember` for light, then pick the System font. All four hold at once and
survive a restart; each picker shows a real named entry, and the theme's own folder
appears exactly once in each list. Hover another theme tile: the shell changes under the
pointer and returns when the pointer leaves. Drop a second folder in, remove it from its
tile, and confirm a bundled theme has no remove control.

### 10. Porcelain, the proof theme — [needs Simon, after question 3]

**Goal.** Prove the vocabulary against a look that is not ours.

**Changes.** `apps/desktop/resources/themes/porcelain/{manifest.json, theme.css,
light.css, dark.css, icons/}` plus the build script that writes its icons from named
Remix line variants. Any token the theme cannot express is added to `theme.css` in the
same slice and recorded.

**The density question is settled here.** §4 deliberately ships no spacing, row-height
or density token, so Porcelain must express its look with shape, depth, material, type
and motion alone. If it cannot — if a row height or a control size has to move — the
small group `--row-h`, `--pad`, `--gap`, `--ctl-h` lands in this slice with today's
literals as its defaults, and the Deferred row for it is struck. Recording which way it
went is part of the slice.

**Needs Simon because** the look, the name and how far the theme departs from the
house style are design judgements, and the answer decides whether the vocabulary is
finished.

**Verified.** Switch to Porcelain and use the product for a full session: send a
message, open the browser panel, open a menu, open settings, drag a session, open a
confirm dialog. Nothing looks half-restyled; no surface keeps a Hearthscale corner,
shadow, blur or mark by accident. Then wear `ocean` over it and confirm the colourway
still wins on colour while Porcelain still wins on shape.

### 11. Regenerate the bundled colourways — [needs Simon, after question 5]

**Goal.** One artefact, not two.

**Changes.** `ember`, `moss` and `ocean` regenerated from their accents through
`colourway.ts`; the hand-authored sheets deleted.

**Needs Simon because** the regenerated sheets will not be byte-identical and the
three colourways may shift slightly; accepting the shift is his eye, not an agent's.
Question 5 is that acceptance.

**Verified.** Wear each colourway in both schemes side by side with a screenshot of
the previous build.

### 12. The default interface font — [needs Simon, after questions 1 and 2]

**Goal.** The product has a face of its own, on every machine.

**Changes, in two steps.** First, drop one folder per candidate into
`<shared>/fonts/` (`manifest.json` naming the family plus its woff2 faces) so Simon
switches between them in the running product and compares on the real transcript, the
real sidebar and the real settings. Then vendor the winner into
`packages/ui/src/fonts/` beside JetBrains Mono, with its `OFL.txt`, name it in
`theme.css`'s `@theme` block as `--font-app`, and delete the trial folders.
`scripts/vendor-fonts.mjs` gains the file. The `--font-brand` decision rides along
(open question 2).

**Needs Simon because** it is a look, and because the current stack's resolution to
Arial on Windows must be seen before it is fixed. **After question 1**, and after
question 2 for the `--font-brand` half.

**Verified, per platform.** Windows, the launch platform: read the computed font in the
shell's devtools before and after — Arial before, the vendored face after. Confirm the
interface, the settings pages and the transcript all wear it, that the title-bar lockup
wears `--font-brand` and nothing else, that the mono captions and code blocks still wear
JetBrains Mono, and that picking the System font set returns Segoe UI while the lockup
does not move. macOS, when plan 10's Slice 9 lands: the same read shows SF
before and the vendored face after, and the lockup and the mono captions are looked at
again, because the current stack resolves to SF there and not to Arial — a face that
looks right beside Arial may not look right beside SF.

### 13. The design-sync pass — [agent]

**Goal.** The design system describes the product that exists.

**Changes.** `conventions.md` gains the 39 new tokens, the four-layer rule, the radius
role names, the motion grammar, §5's inline-declaration rule, and the sentence that the
corner rule at `:113-115` binds the built-in look and every new surface but **not** a
theme — departing from the house style is what a theme is for, which is why the bundled
Porcelain uses a pill. Any site slice 6a reverted is recorded there as a named
exception. `config.json` gains a `componentSrcMap` entry per new component; **`ChatIcon`
was never mapped, so nothing is removed for it** — do not touch `"NewChatIcon"` at
`config.json:99`, which is the landing's own live mark. The three entries that do go are
`StreamingIndicator`, `SystemMessage` and `TypingDots`, deleted with their components in
slice 1. Author the 33 missing previews. Then run the pipeline exactly as
`.design-sync/NOTES.md` records it:

1. `pnpm --filter @hearthscale/ui build`.
2. Copy the previous bundle's `_ds_sync.json` aside from
   `C:/Users/Bebob/hearthscale-ds-bundle` and pass the copy as `--remote`.
3. `node .ds-sync/resync.mjs --config .design-sync/config.json --node-modules
   apps/desktop/node_modules --out C:/Users/Bebob/hearthscale-ds-bundle --remote <copy>`
   — never build inside the repository; Dropbox's locks break it with `EBUSY`.
4. Check every `validate` warn line against the known list in `NOTES.md`; a warn that
   is not recorded there is new.
5. Grade every component in `pendingGrade`.
6. Upload through the `DesignSync` tool when `upload.any` is true, and write the
   re-sync entry into `NOTES.md`.

**Verified.** The verdict reports `ok: true` with all four stages green, the render
check clean, every mapped component carrying a preview (169 mapped today, less the three
deleted in slice 1, plus one per new component), and the design project shows the
current marks, the current tokens and no floor cards.

---

## Open questions for Simon

1. **Which face is the default interface font?**
   It sets the product's voice on every screen and it is the one thing a user notices
   before anything else. The candidates, all SIL OFL 1.1 and vendorable as one
   variable woff2:

   | Face | Why it fits | Risk |
   | --- | --- | --- |
   | **Inter** | drawn for interfaces at 11–14px, tabular figures, huge weight range | very common; reads as "a startup" |
   | **Geist Sans** | slightly warmer and more geometric than Inter, still neutral | newer, less proven at 11px |
   | **Public Sans** | plain, no connotation at all | plain to the point of dull |
   | **Instrument Sans** | compact, a little character in the terminals, good at 12–13px | narrower, less familiar |
   | **IBM Plex Sans** | warm, engineering feel | doubles up on the technical note JetBrains Mono already plays |
   | **Atkinson Hyperlegible Next** | legibility first, which matches "local AI for people who know nothing about AI" | idiosyncratic at UI sizes |

   **Recommended default: Inter Variable**, vendored, with JetBrains Mono unchanged as
   the mono face and the System drop-in kept so a user can return to the OS face.
   Slice 12 puts all six in the font picker so the choice is made by looking, not by
   reading this table. **If he decides otherwise** and wants a commercial face
   (Söhne, Untitled Sans and the like), the licence purchase is a legal decision and
   legal is an open area — the slice stops until it is answered.
   **Blocks:** slice 12.

2. **Which fixed face does the wordmark wear?**
   `Logo.tsx:122` sets "Hearthscale" as live text in `--font-brand`, which today is a
   copy of the native stack and resolves to Arial on Windows, so the brand lockup has no
   brand face of its own; `web/brand/wordmark.svg` exists and is unused.

   **What is not in question.** `docs/DESKTOP.md:306-308` decides: "The wordmark is set
   in `--font-brand`, the product's own face, and never follows the interface font." That
   line stands. Neither question 1, nor a drop-in font set, nor a theme ever moves the
   wordmark; `--font-brand` is named on its own and is never derived from `--font-app`.

   **Recommended: keep it as text and give `--font-brand` its own vendored face, chosen
   once as a brand decision**, at weight 600 with the existing `-0.015em` tracking, so
   the lockup keeps the geometry the design study tuned. The face may be the same family
   question 1 picks, but `--font-brand` names its file separately, so a later change to
   the interface face leaves the wordmark where it is. **If he decides otherwise** and
   wants a distinct display face, slice 12 gains a second vendored file with its own
   licence check; if he wants the SVG, `Logo.tsx` draws `wordmark.svg` and the lockup's
   tuned spacing is re-tuned once against the artwork. `DESKTOP.md:306-308` is unchanged
   on every path.
   **Blocks:** slice 12.

3. **How far does Porcelain go, and what is it called?**
   The theme is the completeness test, so its ambition sets the token budget. **The
   recommended default is a soft, roundish, grain-free look with pill icon buttons,
   superellipse corners and a spring easing — near enough to the ask's benchmark to
   prove the system, without copying anyone's values.** The name "Porcelain" avoids
   implying that Apple endorses it. **If he decides otherwise** and wants a more
   extreme theme (a flat, borderless, high-contrast one, say), slice 10 grows the
   token set — the density group most likely — and slices 4-7 may need a second pass.
   **Blocks:** slice 10.

4. **Does the light scheme carry grain?** (F11)
   `theme.css:238` sets `--grain: 0.016` on the dark base and the light block never
   restates it, so light inherits the dark sheet's noise and nobody has decided whether
   that is right. **Recommended: yes, at a lower value (0.010), stated explicitly in
   the light block**, so both schemes declare it and a theme sees one axis. **If he
   decides otherwise**, the light block sets `--grain: 0` and the generator emits it
   for both schemes.
   **Blocks:** slices 3 and 5, both of which write the number.

5. **May the three bundled colourways move?**
   Slice 11 regenerates `ember`, `moss` and `ocean` from their accents so that a
   colourway made in the app and one that ships with it are the same kind of artefact.
   The regenerated files will not be byte-identical. **Recommended: yes, regenerate**,
   because principle 3 says the mismatch is a second design kept alive. **If he decides
   otherwise**, `colourway.ts` grows until its output matches the hand-authored sheets
   exactly, which is more work for the same result.
   **Blocks:** slice 11.

6. **Does "Chat text size" scale the whole reply or only its body?** (F13)
   At the 19px maximum today, headings render smaller than the body they head.
   **Recommended: the whole reply — headings, code and tables in `em` off
   `--chat-size`.** **If he decides otherwise**, the nested sizes stay fixed and the
   maximum has to come down so headings never invert.
   **Blocks:** slice 6.

7. **Do the 22 reconciliations go through?**
   Slice 6a moves twelve radii, two weights and eight type sizes onto the house roles.
   Every one is a deliberate change to a look tuned by hand. **Recommended: yes, all 22
   — a rule with twenty-two exceptions is not a rule, and each change is at most 2px.**
   **If he rejects some**, those sites keep their literals and slice 13 records each as
   a named exception in `conventions.md`, so nothing re-opens it later.
   **Blocks:** slice 6a, and the "pixel-identical" claims of slices 4 and 6 depend on
   6a existing, not on its answer.

8. **Do the transcript's tool marks move to Remix, or stay Lucide?**
   `chat-icons.tsx` draws the 20 tool-line and status marks from `lucide-react`, 16px at
   a 1.8 stroke, and `DESKTOP.md:614` records that. `AGENTS.md`'s icon rule says every
   icon comes from Remix Icon, named in `shell-icons.tsx`. The two cannot both hold, and
   the transcript's marks were kept outside the drop-in icon sets deliberately, so this
   is a decision and not a defect.

   **Recommended: move them to Remix** — the changes in slice 2. Three new roles, one
   dependency fewer, one vocabulary, and a theme's icon set reaches the transcript. The
   stroke-drawn look of the tool lines changes to Remix's fill-and-line mix, which is
   what the rest of the interface already wears. **If he decides otherwise**, slice 2
   shrinks to writing the exception down: `AGENTS.md`'s icon rule gains "except the
   transcript's tool marks, which are Lucide through `ChatIcon` and outside every icon
   set", `DESKTOP.md:614` stands, `lucide-react` stays, and F8 closes by declaration.
   **Blocks:** slice 2.

---

## Canon changes

Every item below is written back into the named file, dated **2026-09-05**, per
`AGENTS.md:210-215`.

### `docs/DESKTOP.md` §1 — amend D14

Delete these two sentences from D14 (lines 143-146):

> The pinned `base` of the earlier theme format is gone. Full themes — the kind that
> changes radius, shadows, icons, glass, everything — are undecided and stay in
> `SOMEDAY.md`; the page carries no control for them.

Replace with:

> A **theme** is decided (D19). The Appearance page carries a Theme section above the
> colourway grid; the theme, the two colourways, the icon set and the font are four
> independent choices that compose.

Amend line 571-572 — "a colourway only recolours: no radius, no spacing, no layout. A
full theme editor over the whole palette is part of the undecided theme system" — to:

> A colourway only recolours; radius, depth, material, type and motion belong to the
> theme (D19). There is no in-app theme editor: a theme is a folder a person writes.

### `docs/DESKTOP.md` §1 — add D19

> **D19. A theme is a folder.** `<shared>/themes/<folder>/` with `manifest.json
> { name }` and any of `theme.css`, `light.css`, `dark.css`, `icons/`, `fonts/`. The
> files present decide what the folder offers: `theme.css` makes it a theme,
> `light.css` + `dark.css` make it a colourway, `icons/` and `fonts/` offer entries in
> those pickers. `appearance.json` carries `theme: string | null`, and `light`, `dark`,
> `icons` and `font` keep the one meaning they have: a folder name, or `null` for the
> built-in look on that axis. **Picking a theme writes the axes the theme brings**, so
> a theme's colours, icons and font are ordinary named selections afterwards, each
> changed back in one gesture; nothing is resolved implicitly at read time. A theme the
> user dropped in carries a remove control; a bundled one does not. A theme is a
> client-local file; only the selection follows the user, and only when an account
> exists.
>
> `theme.css` assigns the shell token set — 39 properties across shape, border, depth,
> material, type, motion and hover — and may select on the `hs-*` names in
> `packages/ui/CLASSES.md`. For every such class, the resting declaration lives in the
> class rule, never in a `style` prop, so a theme can reach it. A theme may not patch
> the avatar rig (`PLATFORM.md` §12), and it does not change the app icon, the app
> name or the native menus.
>
> The cascade is `@layer hs.base, hs.theme, hs.colourway, hs.guard`, so a colourway
> wins over a theme's colours without specificity tricks, and no `!important` exists
> anywhere in the base or in a theme. **`hs.guard` is last and holds the approval
> surfaces** — the confirm dialog and the grant rows — pinning `display`, `visibility`,
> `opacity`, `pointer-events`, `position`, `font-size` and `color` on their text and
> both buttons, so no theme can hide what a person is approving. Those rules resolve
> through tokens, so a colourway still recolours them.
>
> A theme is rejected, listed with the reason and not selectable when it carries
> `@import`, a remote `url()`, `!important`, an approval-surface class name, or
> unbalanced braces. The client creates and watches `<shared>/themes`, so a dropped
> folder appears and an edited theme reloads without a restart. A theme's CSS does not
> reach an app realm; a realm receives `data-theme` and nothing else. One theme ships in
> the box beside the bundled colourways.

### `docs/DESKTOP.md` §1 — amend D14's typography sentence

> Typography is the interface size and the chat text size.

gains:

> The interface size is Chromium page zoom, so it scales app realms and browser guests
> with the shell; the type tokens are the theme's, not the slider's. The chat text size
> scales the whole reply, headings, code and tables with it.

### `docs/DESKTOP.md` §4 — delete two rows

Delete the "Full themes (radius, shadows, icons, glass, everything) and a theme
editor" row (its trigger has fired, and the editor is decided against). Amend the
"Contrast, density, window materials" row: window materials are now the theme's
`--blur-*` and `--grain-*` tokens; contrast and density stay unbuilt with the trigger
"an accessibility pass".

### `docs/DESKTOP.md` Slice 2 — the icon role list and the transcript's marks

Grow the drop-in role list from the 60 names it enumerates to 63 with `camera`, `alert`
and `wrench`. Delete the sentence at `:270` — "The transcript's tool marks are not in
it" — because the transcript's 20 names join `ui-icons.tsx`'s table; one table serves
every mark the interface draws. Add: "`lucide-react` is not a dependency of any
package."

### `docs/DESKTOP.md` Slice 6 — how a theme's icons and fonts install

`DESKTOP.md:306` decides: "A theme brings its icons and fonts by dropping such folders
in on install" — that is, into `<shared>/icons` and `<shared>/fonts`. D19 replaces that
mechanism. Amend the sentence to:

> A theme's `icons/` and `fonts/` subfolders offer entries in those pickers directly; a
> standalone folder under `<shared>/icons` or `<shared>/fonts` still works and is how an
> icon set or a font ships on its own.

### `docs/DESKTOP.md` Slice 6 — the wordmark's face is not amended

`DESKTOP.md:306-308` decides: "The wordmark is set in `--font-brand`, the product's own
face, and never follows the interface font." Every answer to open question 2 keeps that
sentence: slice 12 gives `--font-brand` its own vendored file, named separately from
`--font-app`, and nothing in canon moves.

### `docs/DESKTOP.md` Slice 6 — the per-app appearance override goes

`shared/appearance.ts:43` merges `<dataDir>/appearance.json` over the machine-wide file
and `main/index.ts:544` watches it, but nothing in the repository writes it and D15
decides that client preferences are machine-wide. Under principle 2 it is dead, and
under the new format it would let one app's data directory set a theme for that app
alone. Slice 8 deletes the merge and the watch. Canon never decided the override, so
this is recorded as a note under D15 rather than an amendment to it: "There is no
per-app appearance override; `<shared>/appearance.json` is the only one."

### `docs/PLATFORM.md` §12 — amend the Design paragraph

After "This plan owns one thing there: the mechanical token-drift check in
`hearthscale doctor`", add:

> The theme API is two files: `packages/ui/CLASSES.md` (the `hs-*` names) and the
> token tables in `.design-sync/conventions.md`. The drift check reads both.

### `docs/SOMEDAY.md` — retire the **Themes** entry

Its trigger fired. Delete the whole entry and replace it with four smaller ones, each
with its own trigger:

- **Theme-declared settings.** A theme declares its own switches and sliders in the
  manifest and the shell renders them. _Trigger:_ a theme wants two variants and would
  otherwise ship twice.
- **A snippets folder.** `<shared>/snippets/*.css`, each toggled on its own, loaded in
  a fourth layer above the colourway. _Trigger:_ a user asks to change one thing and a
  whole theme is the wrong unit.
- **A theme gallery and in-app install.** A catalogue, a submission path and an
  installer. _Trigger:_ a theme written by somebody outside the project exists.
- **A theme inside an app realm.** _Trigger:_ the first app with its own main view
  ships, and the realm's CSS boundary has an answer.

Strike from the old entry, as already done: "vendored fonts (`theme.css` still imports
JetBrains Mono from Google Fonts)" (F6), and the whole "the theme system's own numbers"
passage (F10), which counted a token set this plan replaces. Keep "Avatar presets and
colorways as theme content, spec JSON only" unchanged — this plan does not fire it, and
D19 restates the prohibition.

**Two sentences of the old entry are decided, not deleted.** They must land somewhere or
they vanish silently:

- "Themes are client-local files; only the selection follows the user" — carried into
  D19 verbatim in substance, with "and only when an account exists" added, because
  `03-account-and-pairing.md` owns whether a selection syncs at all.
- "What a theme cannot change: the app icon, the app name, native menus" — carried into
  D19's boundary sentence beside the avatar-rig prohibition.

### `.design-sync/conventions.md` (the design vocabulary's source of truth)

Not canon in the `docs/` sense, but `CLAUDE.md` names it the source of truth for the
design vocabulary, so its house rules are stated here too. Slice 13 writes:

- The corner rule at `:113-115` — "Corners are small and constant… Never a pill, never a
  radius scaled to the element" — **binds the built-in look and every new surface the
  product adds. It does not bind a theme.** Departing from the house style is what a
  theme is for, which is why the bundled Porcelain uses a pill on its icon buttons.
- **No inline `color`, `opacity`, `background`, `border-radius`, `border` or
  `box-shadow` on an element that carries an `hs-*` class a base rule also styles.**
  The resting value lives in the class rule; otherwise no stylesheet, in any layer, can
  reach it.

### `AGENTS.md` (the guide, not canon)

- The icon rule loses its undeclared exception once `chat-icons.tsx` is gone; add
  "`packages/ui/src/icons.tsx` is the landing's own 20×20 stroked set and is not part
  of the shell vocabulary."
- Delete the pointer to `examples/theme-example/` at lines 135-137 and point at the
  bundled theme instead.

---

## Deferred

| Left out | Trigger that brings it back |
| --- | --- |
| Theme-declared settings (the Style Settings idea) | a theme wants two variants and would otherwise ship twice |
| A snippets folder and a fourth cascade layer | a user asks to change one thing and a whole theme is the wrong unit |
| A theme gallery, submission and in-app install | a theme written outside the project exists |
| A theme's CSS reaching an app realm | the first app with its own main view ships |
| `preview.png` gallery images | the gallery |
| **Spacing, row-height and density tokens for a theme** (`--row-h`, `--pad`, `--gap`, `--ctl-h`) — so the sidebar's 236/60px, `.hs-tog`'s 40×23, `.hs-range`'s 180×4 and the title masks stay fixed | slice 10: a theme that cannot express its look with shape, depth, material, type and motion alone. Porcelain is that test, and it must not need them |
| Merging the `.hs-app` and `.hs-shell` token vocabularies (`--bg` and `--line` mean different things in each) | a landing design pass, which no plan in this set owns; if the landing ships unchanged at launch, this never fires |
| Icon size and stroke tokens | an icon set whose marks read wrong at 16px |
| A focus-ring token and a keyboard-focus pass | the accessibility pass |
| Contrast and density **controls** (the user-facing sliders, distinct from the density tokens above) | the accessibility pass |
| Interface size as a token scale instead of page zoom | a realm that must not scale with the shell |
| An in-app theme editor | never, by D19 — a theme is a folder a person writes |
| Restyling the landing through a theme | a landing design pass, which no plan in this set owns; the theme tokens are shell-scoped |
| A second verification platform for the theme system | `10-distribution-updates-performance.md` Slice 9 — a Mac to verify on |
