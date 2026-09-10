# 09 — Design system, themes and appearance

Date: 2026-09-05, revised 2026-09-06 when the last questions were answered.
Branch `feat/greenfield`, HEAD `0002c8d`. No code is written here.

**Launch platforms: Windows, macOS and Linux.** Every "verify" line below is written
for Windows, the machine the work is done on. Two of them read differently elsewhere —
the interface font's resolution and `corner-shape` support — and slice 14 re-runs those
on the other two platforms: Linux in an Ubuntu 24.04 guest on this machine, macOS on the
real machine when Simon has one in the room. **Every slice here is built now, on
Windows** (decided 2026-09-06); no slice waits on hardware. Nothing in the design is
platform-specific: §6's watcher uses no recursive mode, so the theme system behaves the
same on all three.

## The ask

> maybe find new default font too

> theme support, a benchmark for what is theme support for us would be if we can make something like https://github.com/aaaaalexis/obsidian-cupertino for hearthscale, which changes the look of the app into an apple product style. so changing backgrounds, drop shadows, corner radius, font, icons, and whatever else, hover details, textures of elements, like almost anything in theory, ohh and these should still be subject to the colorway picker we have for light and dark as well, so we can combine the two systems and also the separate font and icon picker.

> do a design-sync so the design system is in sync with all the various changes we have made!

---

## Where we stand

Drawn from `_research/codebase-design-system.md`, `_research/ext-themes.md`,
`_research/codebase-desktop-shell.md` and `_research/codebase-canon-digest.md`,
with the repository facts I re-verified today marked as such.

### What the older documents say, and what binds

`docs/archive/DESKTOP.md:139-148` (**D14. Appearance**) records the product as it is built
today:

> Scheme is System, Light or Dark and always applies. A **colourway** is a recolour:
> a folder `<shared>/themes/<name>/` with `manifest.json { name }`, `light.css` and
> `dark.css`, each assigning tokens only; the built-in look is the Hearthscale
> colourway and a few bundled colourways ship read-only with the app. The pinned
> `base` of the earlier theme format is gone. Full themes — the kind that changes
> radius, shadows, icons, glass, everything — are undecided and stay in `SOMEDAY.md`;
> the page carries no control for them. Glass opacity is one token and one slider.
> Typography is the interface size and the chat text size. Contrast, accent picking
> and density are not built.

`docs/archive/DESKTOP.md` and `docs/SOMEDAY.md` are older documents describing the product
before this plan. **This plan decides**; the last section lists the sentences in them
it makes false, and no slice here waits on an amendment to either.

Two rules do bind, because they say how the product is written rather than what it
decides: `AGENTS.md:189-196` — every surface renders from `packages/ui`, and every
icon comes from Remix Icon, "never drawn by hand"; and `docs/archive/PLATFORM.md` §12 — "The
avatar rig is vendored, and no theme, app or client patches it; presets and colorways
are spec JSON only."

### Tokens: two scopes, 70 declared properties

`packages/ui/src/theme.css` (1110 lines) holds both:

| Scope       | Lines                           | Count | Who wears it                                                                           |
| ----------- | ------------------------------- | ----: | -------------------------------------------------------------------------------------- |
| `.hs-app`   | 57-126 (light), 101-116 (dark)  |    25 | `apps/landing` and the product components (Button, Card, Composer, Modal, Sheet, Menu) |
| `.hs-shell` | 128-251 (dark), 253-347 (light) |    45 | the whole desktop client                                                               |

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

| Property              |                                                             Sites | Notes                                                                                                                                                      |
| --------------------- | ----------------------------------------------------------------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `borderRadius` inline |                                                               123 | 104 in the renderer, 19 in `packages/ui`; 121 in `.hs-shell` scope, 2 in `.hs-app`                                                                         |
| `fontSize` inline     |                                                               181 | 148 in the renderer, 33 in `packages/ui`; 178 in `.hs-shell` scope, 3 in `.hs-app`. Exactly one reads a variable (`ChatView.tsx:1869`, `var(--chat-size)`) |
| `blur(...)`           | 24 declarations in 12 sites, each written prefixed and unprefixed | `blur(14px) saturate(1.35)` ×8 sites, `blur(24px) saturate(1.4)` ×2, `blur(36px) saturate(1.45)` ×1, `blur(1px)` ×1                                        |
| `boxShadow` inline    |                                                                32 | 27 in `.hs-shell` scope, 5 in `.hs-app`; mostly `inset 0 1px 0 var(--glossline),0 5px 16px rgba(0,0,0,.07)` — half token, half literal                     |
| `transition` inline   |                                                                14 | plus ~40 literal durations in `theme.css`                                                                                                                  |

The radius distribution matches `.design-sync/conventions.md:113-115` almost exactly —
6px ×35, 8px ×35, 10px ×5, 12px ×15, 50% ×11, 3px ×4 — so **the rule is real and simply
is not expressed as a token**. Twelve sites are outside it: 1px ×3, 2px ×1, 4px ×2,
5px ×2, 7px ×3 and 14px ×1. Four more are not a plain literal at all: the user's prompt
bubble and its edit box (`ChatView.tsx:1651, 1668`) carry the compound tail
`'10px 10px 2px 10px'`, `Appearance.tsx:74` carries `borderRadius: height / 2` and
`ConnectorMark.tsx:23` carries `Math.round(size * 0.3)`.

`theme.css` carries **six `!important` declarations** (lines 362, 370, 383, 509, 609,
626 — verified today; the design-system digest says five). There is no `@layer` of
our own; `@import 'tailwindcss'` at line 9 brings Tailwind v4's four layers and our
rules sit unlayered above all of them.

### The appearance preference and its plumbing

`apps/desktop/src/shared/palette.ts:14-30`:

```ts
interface Appearance {
  scheme: 'system' | 'light' | 'dark';
  light: string | null; // colourway folder for the light scheme
  dark: string | null; // …and for the dark scheme, chosen independently
  glass: number;
  uiSize: number;
  chatSize: number;
  icons: string | null; // folder under <shared>/icons
  font: string | null; // folder under <shared>/fonts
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
with `system-ui` — so choosing "System" in the font picker today actually _changes_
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
  `AGENTS.md:189-196`.
- `icons.tsx` — the 35-export 20×20 stroked product set, used by the landing only.

**Verified today: every one of the 20 has a Remix line variant** in `remixicon@4.9.1`,
which `packages/ui/node_modules/remixicon/icons` holds — `arrow-left-line`,
`brain-line`, `camera-line`, `check-line`, `arrow-down-s-line`, `error-warning-line`,
`time-line`, `code-line`, `eye-line`, `global-line`, `hammer-line`, `image-line`,
`keyboard-line`, `cursor-line`, `scroll-to-bottom-line`, `search-line`, `edit-box-line`,
`terminal-line`, `tools-line`, `close-line` — so the transcript changes its source
without changing its weight.

`packages/ui/scripts/remix-icons.mjs:23-27` writes `remix-paths.ts` by scanning
**`shell-icons.tsx` alone** for `remix('role', 'name')`, so a second role table means
the script reads a second file.

### Known defects this plan must close

| Id  | Defect                                                                                                                           | Evidence                                                                                                                                                                                                                                               |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F1  | Every enabled toggle glows Hearthscale orange whatever the colourway; a user-made colourway puts brown ink on its primary button | `theme.css:741-747` hard-codes `rgba(240,138,18,0.28)`; `:761` hard-codes `#241505`; `colourway.ts` `sheet()` never emits `--accent-ink`                                                                                                               |
| F2  | The reference community theme is in the deleted format and cannot load                                                           | `examples/theme-example/manifest.json` is `{ name, version, author, base }` + one `theme.css`; `readColourway` demands `light.css` and `dark.css`                                                                                                      |
| F3  | `packages/ui/README.md:20-46` documents the deleted theme API as current                                                         | verified today                                                                                                                                                                                                                                         |
| F5  | `.design-sync` is 33 previews and seven commits stale                                                                            | verified today: 169 mapped, 136 previews, the 33 named below                                                                                                                                                                                           |
| F6  | `NOTES.md:58-63` and `docs/SOMEDAY.md:119-120` claim JetBrains Mono is fetched from Google Fonts                                 | it is vendored                                                                                                                                                                                                                                         |
| F7  | Six live `hs-*` classes are absent from `CLASSES.md`                                                                             | `hs-crow`, `hs-fold`, `hs-orb`, `hs-typing-dots`, `hs-unknown-part`, `hs-waytile` — five are promoted; `hs-typing-dots` leaves with the dead component that owns it (F17)                                                                              |
| F8  | The icon rule has one undocumented exception and one contradiction                                                               | Lucide in `chat-icons.tsx`                                                                                                                                                                                                                             |
| F9  | `packages/ui/src/index.ts:2` describes a deleted product                                                                         | "the components app.hearthscale.com is built from"                                                                                                                                                                                                     |
| F11 | `--grain` is never overridden in the light scheme                                                                                | `theme.css:238` sets it once on the dark base                                                                                                                                                                                                          |
| F13 | Two parallel chat-type systems on the same scope, and "Chat text size" moves only the body                                       | `--fs-chat`/`--lh-chat` styling a class nothing renders, against `--chat-size`, which `main.tsx:36` writes onto the token root and the shell inherits; `.hs-md` nested sizes are literals                                                              |
| F14 | `.chat-markdown` (`theme.css:880-979` with its comment header) is rendered by nothing                                            | verified today: `.design-sync/previews/ChatBubble.tsx:34`, `.design-sync/previews/StreamingIndicator.tsx:19`, a comment at `apps/landing/src/app/app.css:5`, a doc comment at `packages/ui/src/CodeBlock.tsx:15`, and `.design-sync/conventions.md:49` |
| F15 | `preload/index.ts:196` documents a field that does not exist                                                                     | "`theme: null` selects the built-in look" — `Appearance` has no `theme`                                                                                                                                                                                |
| F16 | The turn mark is Hearthscale orange under every colourway and every theme                                                        | `shell-icons.tsx:358-359` hard-codes the gradient stops `#ffd77e` and `#ef8409`                                                                                                                                                                        |
| F17 | Three exported components are rendered by nothing                                                                                | `TypingDots`, `SystemMessage` and `StreamingIndicator` (`Message.tsx:27,48,53`, exported at `index.ts:95`) appear only in `.design-sync/previews/`; `ChatBubble` beside them is live (`apps/landing/src/App.tsx:672`)                                  |
| F18 | Nothing writes the per-app appearance override the reader merges                                                                 | `shared/appearance.ts:43` merges `<dataDir>/appearance.json` and `main/index.ts:544` watches it; no code in the repository writes that file, and `docs/archive/DESKTOP.md`'s D15 decides client preferences are machine-wide                           |
| F19 | A `.hs-shell` class carries no radius of its own, so no stylesheet can restyle its corners                                       | `.hs-glassbtn` (`theme.css:377`) sets no `border-radius`; 13 of its 15 call sites set `borderRadius: 8` inline, one sets 7 and one is round. `.hs-utilbtn` (`:385`) sets no radius and neither does its one call site, so it is reachable already      |

Three digest findings this plan does not carry as defects: **F4** (icons have no
bundled directory) is answered by design in §7 — a theme's `icons/` folder is how an
alternate set ships; **F10** (the theme system's own numbers are stale) is one of the
`SOMEDAY.md` statements the last section supersedes; **F12** (`themeColor` degrades silently on a
computed token) is answered in §6. The numbering has no silent holes.

`.design-sync/previews/` is missing all 33 of: `BrainGlyph, ChatGlyph, ClockGlyph,
CodeGlyph, CursorGlyph, EyeGlyph, ForkGlyph, HammerGlyph, HelpIcon, HelpTip,
ImageGlyph, InfoRow, LiveStatus, MSub, ModeChip, MoonGlyph, NavHeader, NavRow,
ProjectGlyph, ScrollGlyph, SessionStatusGlyph, SettingsButton, SettingsSearch,
SettingsSection, SettingsSelect, SettingsTitle, ShellConfirm, ShellTextSheet,
StackedLockup, SunGlyph, TerminalGlyph, ToggleRow, UiIcon`.

---

## What we copy, and from whom

| Source                                     | Licence     | What we copy                                                                                                                                                                                                                                                                                                                                                                                                            | What we do not                                                                                                                                                                             |
| ------------------------------------------ | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `aaaaalexis/obsidian-cupertino` 3.2.12     | MIT         | **Its values** — the radius ladder, `superellipse(1.1)`, the three-part shadow construction, the 2/4/8px blur trio with `saturate(1.5) brightness(1.025)`, the `cubic-bezier(0.32,0.72,0,1)` curve with 80/160/320/480ms, the press and hover behaviour, the four type sizes and the control geometry. Read file by file in `_research/ext-cupertino-values.md` and written into our own token names by the port (§11). | Its CSS as text, its 177 `!important`, its three other platform element sets, its mobile and opt-in feature branches, and its user-knob block (Style Settings is GPL-3.0).                 |
| Obsidian's theme system (docs.obsidian.md) | docs        | The shape of the format: a folder, a manifest, one stylesheet, tokens under a root selector, live application without a restart. Two of its rules become ours verbatim in spirit: **no remote content in a theme** (offline and privacy) and **no `!important` in a theme** (it stops later layers winning).                                                                                                            | The 639-variable surface, the GitHub-release installer, the community registry, and Style Settings (`mgmeyers/obsidian-style-settings`, **GPL-3.0** — the idea only, and deferred anyway). |
| VS Code colour themes                      | docs        | One behaviour: the theme applies live while the pointer moves over the picker.                                                                                                                                                                                                                                                                                                                                          | Its JSON key set and its `contributes.themes` extension shape.                                                                                                                             |
| Zed                                        | docs        | The confirmation that `mode: system \| light \| dark` with a separate theme per mode is the right split — which Hearthscale already has as scheme plus two colourways.                                                                                                                                                                                                                                                  | Its 168 flat style keys.                                                                                                                                                                   |
| Remix Icon 4.9.1                           | Apache-2.0  | The 20 line variants the transcript's marks become and the 15 new interface roles (§7), each picked by name on remixicon.com and written into a role table, exactly as canon already requires.                                                                                                                                                                                                                          | Nothing drawn by hand.                                                                                                                                                                     |
| Inter                                      | SIL OFL 1.1 | One vendored variable woff2 as `--font-app`, plus its `OFL.txt`, beside the four JetBrains Mono faces.                                                                                                                                                                                                                                                                                                                  | Any commercial face.                                                                                                                                                                       |

**A notice travels beside the artefact it covers**, and nowhere else: `LICENSE.txt`
inside the ported theme's folder, `OFL.txt` beside the vendored faces, and the Remix
Icon attribution that `packages/ui/src/remix-paths.ts` already carries in its header.
No acknowledgements surface, no licence index, no review step.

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
before the port writes it, and again per platform in slice 14.

**Inferred, not verified:** that `--font-app` resolves to Arial on Windows; and that
regenerating `ember`, `moss` and `ocean` from their accents will move their pixels
slightly (the generator writes four blob layers and 35 declarations, the hand-authored
files six and 36).

---

## Installable Cupertino and complete styling - decided 2026-09-10

Cupertino is maintained in `T-R3x3r/hearthscale-cupertino`, a separate public
repository containing the same folder format community authors use. Hearthscale
ships a pinned, SHA-256-verified release of that repository, fetched when preparing
the desktop build. The client loads it through the ordinary theme reader and never
fetches theme assets at runtime. No Cupertino CSS, glyph generator or theme-name
conditional belongs in the product source. A person can also copy the release folder
into the user themes directory and select or remove it in Appearance.

The visual reference is Obsidian Cupertino's macOS element set, with compact rounded
text controls, softly rounded sidebar and content surfaces, blue selected navigation,
subtle shadows, clear focus feedback and light/dark materials. Circular icon buttons
and capsule switches have their own geometry; the mark radius must not turn text
buttons, pickers or chat bubbles into pills. Colourways continue to control the accent,
and the font and icon pickers remain independent.

Themeable component presentation belongs in `packages/ui` styles under `hs.base`,
with stable `hs-*` classes and state attributes. Inline styles are reserved for data
and measured layout (for example a dragged position or virtual-list spacer), or token
inputs; they must not block a theme from changing a component's appearance. Switch
track/thumb geometry, focus rings, selected foreground/background and the frame's
surfaces are explicit theme inputs. Virtual-list row measurements must follow the
rendered themed rows, so a density change cannot break scrolling.

Approval controls may be styled, including their switches, text, fill, corners and
shadows. The guard layer keeps their presence and operability; it does not prescribe
their cosmetic appearance. Native operating-system surfaces, embedded third-party
websites and the avatar rig are outside the CSS theme boundary. This supersedes the
blanket class-name ban and the pinned cosmetic declarations in section 5, and the bundled
source location and global pill radius in section 11.

App realms receive the validated theme stylesheet, selected colourway, font faces
and font choices, chat size, glass factor and interface zoom over the local Electron
handoff. The realm root carries the same `hs-shell` token scope. This supersedes section 12's
scheme-only handoff; apps use the same published classes and layers as the shell.
The generic product component tokens resolve from the shell palette when nested in
that scope, so cards and buttons cannot retain a different accent. Embedded documents
and websites keep their own styling.

Marketplace currently installs apps/plugins and connectors only. Theme marketplace
work is mapped in plan 07, **Theme catalogue and installation**; the integration is
not part of this styling slice. No unused registry fields or installer stubs are added.

### Implementation and verification - 2026-09-10

The published example is `T-R3x3r/hearthscale-cupertino`, release `v1.0.1`.
`tools/release/themes.json` pins its archive and SHA-256. Cold staging fetched
and verified the public release; subsequent desktop builds used the verified cache.
The product's vendored Cupertino folder and icon generator are deleted.

The shell's component presentation lives in `packages/ui/src/shell.css`, with
state hooks for selection, controls and dialogs. Shared buttons, switches, fields,
segments, cards and menus expose their presentation through classes too. Interface
glyphs accept class names in both the SVG and drop-in mask paths. The sidebar and
file tree measure their styled row slots. App stylesheets enter `hs.base`; a realm
wears the selected theme and colourway, and a separate preference sheet preserves
font, glass and text settings when app code replaces its own inline layout.
Realm view backgrounds are transparent; the CSS root paints its themed surface.

Manual verification used the real Windows Electron client with an isolated data
root. Installed the release archive through the user theme folder; inspected light
and dark Appearance, General, search fields, selected navigation, switches, menus,
chat composer, a user bubble and a confirmation dialog (cancelled). Selected the
built-in shape and then Cupertino again; mixed Cupertino with Ember's dark colours.
A live CSS edit changed session slots from 30px to 44px and visible rows from 28px
to 42px, then restored them. Installed/enabled Ash and Artifacts in the scratch
profile and opened the Artifact realm; inspected the theme sheet, selected accent,
font stack and glass setting, including a live switch to light mode.

`pnpm typecheck`, `pnpm lint`, and `pnpm build` passed. No programmatic tests were
written or run. Repository-wide `pnpm format:check` reports pre-existing formatting
issues outside this change (including launch research and the generated icon table).
Touched source files pass formatting checks.

macOS/Linux native rendering, a long-running conversation with live tool cards, and
large-list scrolling under several densities are not verified by this Windows pass.
The file-tree measurement is typechecked and built but still needs a large-folder
UI pass. Theme marketplace integration remains mapped rather than implemented.

## Design

### 1. A theme is the colourway folder with more files in it

One folder shape, one directory, one install gesture. Everything is optional except
the manifest.

```text
<shared>/themes/<folder>/
  manifest.json     { "name": "Cupertino", "author": "Alexis C" }   required
  theme.css         the shape sheet                optional
  light.css         the light colours              optional
  dark.css          the dark colours               optional
  icons/            manifest.json + <role>.svg     optional
                    and an optional chat/ of the transcript's roles
  fonts/            manifest.json + face files     optional
  LICENSE.txt       the notice of what it ports    optional
```

**The manifest is `{ name }` plus an optional `author`.** No `version`, no
`minAppVersion`: there is no registry to feed and no compatibility gate to run, so
either would be a stub nothing calls (principle 2). `author` is not a stub — the
bundled port sets it, the tile draws it under the name (§8), and a theme that carries
another author's values credits them (§11). The kind of a folder is read from the
files present, not from a declared field:

- a folder with `theme.css` appears in the **Theme** picker;
- a folder with `light.css` and `dark.css` appears in the **colourway** grid;
- a folder with `icons/` offers an entry in the **icon-set** picker;
- a folder with `fonts/` offers an entry in the **font** picker.

A folder may do all four. That is the composition Simon asked for, and it costs
nothing: Cupertino's shape can be worn with Ember's colours, or the Hearthscale shape
with Cupertino's colours, because the four preference fields stay independent. §2 says
what picking a theme writes into them.

A folder the user dropped into `<shared>/themes` carries a remove control on its tile,
and a bundled one does not — the behaviour the colourway grid already has
(`docs/archive/DESKTOP.md:568-571`), now read once for every kind a folder can be.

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
readIconSet(iconDirs: string[], themeDirs: string[], folder: string): IconSetData | null
readFontSet(fontDirs: string[], themeDirs: string[], folder: string): FontSetData | null

interface ThemeData {
  folder: string; name: string;
  author: string | null;  // drawn under the name on the tile when the manifest names one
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
on that signature, plus one inner reader that takes a resolved directory. A name
resolves in `<shared>/icons/<name>/` first and in `<themeDir>/<name>/icons/` second — so
a theme's set is picked by the theme's own folder name, which is exactly what §2 writes
— and the same inner reader serves both. Fonts follow the same two places. No
duplication, one function each.

### 2. The preference gains one field, and no field changes meaning

```ts
interface Appearance {
  scheme: 'system' | 'light' | 'dark';
  theme: string | null; // NEW — the folder whose theme.css is worn
  light: string | null;
  dark: string | null;
  glass: number;
  uiSize: number;
  chatSize: number;
  icons: string | null;
  font: string | null;
}
```

Resolution, in the preload, in full — five independent reads, no chain, no second
meaning for `null`:

```
theme = prefs.theme ? readTheme(themeDirs, prefs.theme)     : null
light = prefs.light ? readTheme(themeDirs, prefs.light)?.light : null
dark  = prefs.dark  ? readTheme(themeDirs, prefs.dark)?.dark   : null
icons = prefs.icons ? readIconSet(iconDirs, themeDirs, prefs.icons) : null
font  = prefs.font  ? readFontSet(fontDirs, themeDirs, prefs.font)  : null
```

`null` keeps the one meaning it has today: **the built-in look on that axis**. Each
reader returns `null` for a folder that was deleted, renamed or failed the lint — that
is §6's `failed(reason)` state reaching the renderer, and the renderer says so on the
tile rather than painting a substitute in silence.

**Picking a theme writes the axes the theme brings.** Selecting Cupertino writes
`theme: 'cupertino'` and, for each file the folder actually holds, `light: 'cupertino'`,
`dark: 'cupertino'`, `icons: 'cupertino'`, `font: 'cupertino'`. The axes it does not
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

| Rule                                                                      | Beats the inline style at                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.hs-hovink:hover { color: var(--text) }` (`theme.css:362`)               | `color: 'var(--dim)'` or `'var(--mut)'` in the `style` prop of all 27 `hs-hovink` sites — `ChatView.tsx:1171, 1466, 1611`, and the class appears at `ChatView.tsx:1169, 1457, 1603, 1701, 1709, 1883, 1898, 2280`, `Sidebar.tsx:141, 613, 633, 795`, `GrantGroups.tsx:151`, `Appearance.tsx:312, 508, 727`, `Keybindings.tsx:107, 157, 196, 207`, `SettingsNav.tsx:96, 178`, `Shell.tsx:1483`, `settings.tsx:194, 374`, `ShellConfirm.tsx:20`, `ShellTextSheet.tsx:31` |
| `.hs-boxsel { color: var(--text) }` (`:370`)                              | `color: 'var(--dim)'` at `RightPanel.tsx:153`                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `.hs-glassbtn:hover { background: var(--btnhov) }` (`:383`)               | **nothing** — no `hs-glassbtn` site sets `background` inline, and `.hs-glassbtn:hover` at 0-2-0 already beats `.hs-glassbtn` at 0-1-0. This one is deleted on its own.                                                                                                                                                                                                                                                                                                 |
| `.hs-work:hover span, .hs-work:hover svg { color: var(--text) }` (`:509`) | the inline `color: 'var(--dim)'` / `'var(--mut)'` on `.hs-work`'s children (`ChatView.tsx:1796, 1980`)                                                                                                                                                                                                                                                                                                                                                                 |
| `.hs-mitem[data-sel='true'] { color: var(--text) }` (`:609`)              | `color: 'var(--mut)'` at `ShellMenu.tsx:123` and `settings.tsx:48`                                                                                                                                                                                                                                                                                                                                                                                                     |
| `.hs-tipwrap:hover > .hs-tip { opacity: 1 }` (`:626`)                     | `opacity: 0` at `ShellMenu.tsx:282`                                                                                                                                                                                                                                                                                                                                                                                                                                    |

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

### 4. The token set a theme writes: 42 new properties on `.hs-shell`

Every value below is the literal in use today. **The conversion moves no pixel except
at the 22 sites listed under "The reconciliations" at the end of this section**, which
are a slice of their own so that the rest can claim to move nothing.

**Shape — 6.** Names encode the house rule in `conventions.md:113-115`, so a theme
author reads the token and knows what moves. Site counts are today's literal counts
across `apps/desktop/src/renderer/src/**` and the shell-scope files of
`packages/ui/src/**`.

| Token       | Value | Replaces                                         |
| ----------- | ----- | ------------------------------------------------ |
| `--r-ctl`   | 6px   | 35 inline sites — buttons, chips, small controls |
| `--r-row`   | 8px   | 35 sites — rows, list items, bubbles             |
| `--r-mark`  | 10px  | 5 sites — marks, openers, logo plates            |
| `--r-card`  | 12px  | 15 sites — cards, the inner window, popups       |
| `--r-round` | 50%   | 11 sites — send button, orbs, status dots        |
| `--r-xs`    | 3px   | 4 sites — favicons, insertion pips               |

There is **no `--corner` token**. `corner-shape` is set nowhere in the codebase, so it
is one of the few properties a theme can already reach with an ordinary `hs-*`
selector; adding `corner-shape: var(--corner)` with the initial value `round` as its
default would put a no-op declaration on every shape-bearing surface so a theme could
write one variable instead of one rule. The port writes `corner-shape` on the classes
itself. Where a surface has no class hook, the hook is added — which the theme needs in
any case, and which §5's inline rule already requires.

**Border — 1.** `--bw: 1px`, read by the ~37 inline `border` sites. A theme that wants
no hairlines sets it to 0.

**Depth — 6 new beside `--wshadow` and `--glossline`.**

| Token            | Value                          | Where                                                                                                                                |
| ---------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `--shadow-pop`   | `0 5px 16px rgba(0,0,0,.07)`   | menus, tips                                                                                                                          |
| `--shadow-float` | `0 8px 28px rgba(0,0,0,.10)`   | the composer film                                                                                                                    |
| `--shadow-modal` | `0 18px 48px rgba(0,0,0,.25)`  | confirm, sheet                                                                                                                       |
| `--shadow-drag`  | `0 8px 24px rgba(0,0,0,.3)`    | the drag ghost (`Sidebar.tsx:1019`)                                                                                                  |
| `--ring`         | `inset 0 0 0 1px var(--cardb)` | the inset ring idiom, 4 sites                                                                                                        |
| `--shadow-raise` | `none`                         | on `:hover` of shell buttons and rows, beside the background change: a look whose controls rise instead of tinting has no other hook |

**Material — 5.**

| Token            | Value                       | Where                                                                                                                                    |
| ---------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `--blur-surface` | `blur(14px) saturate(1.35)` | 8 sites                                                                                                                                  |
| `--blur-overlay` | `blur(24px) saturate(1.4)`  | 2 sites                                                                                                                                  |
| `--blur-sheet`   | `blur(36px) saturate(1.45)` | the frame                                                                                                                                |
| `--blur-tip`     | `blur(1px)`                 | the tooltip's veil (`ShellMenu.tsx:277-278`) — a theme that turns the glass off must reach every `backdrop-filter`, or one veil survives |
| `--grain-image`  | the `feTurbulence` data URL | moved out of `Shell.tsx:93-94`                                                                                                           |

`--grain` (opacity) and `--fadeL` (six radial gradients) already exist and are the
rest of the texture axis. There is no separate `--bg-image`: `--fadeL` is the
background image, and a second one would be a token nothing calls.

**Type — 12 sizes, 3 weights, 1 line height.** Counted today, the shell's 178
`.hs-shell`-scope inline `fontSize` literals use **17 distinct sizes**, not nine. Four
fold into a neighbour (below), one becomes the chat size (§9); the other 12 each keep a
token, so no other text resizes:

| Token          |   px | Sites | Where                       |
| -------------- | ---: | ----: | --------------------------- |
| `--fs-pip`     |  9.5 |     4 | the smallest badge captions |
| `--fs-mono-xs` | 10.5 |    10 | mono captions               |
| `--fs-mono`    |   11 |     9 | mono labels                 |
| `--fs-cap`     | 11.5 |    13 | captions                    |
| `--fs-sm`      |   12 |    46 | small interface text        |
| `--fs-body`    | 12.5 |    32 | body                        |
| `--fs-row`     |   13 |    22 | list rows                   |
| `--fs-md`      | 13.5 |    19 | menu items, section text    |
| `--fs-lead`    | 15.5 |     7 | leading text                |
| `--fs-dialog`  |   14 |     3 | confirm and sheet titles    |
| `--fs-title`   |   18 |     6 | page titles                 |
| `--fs-hero`    |   27 |     1 | the empty-transcript hero   |

Weights `--fw-med` 500, `--fw-semi` 600, `--fw-strong` 620. `--chat-lh: 1.65` replaces
the literal beside `var(--chat-size)` at `ChatView.tsx:1869`, and is declared beside
`--chat-size` on the `.hs-app` token root the shell nests inside (`theme.css:61`), so
the pair stays in one place.

**The three 14.5px sites take the chat size, not a token.** The composer
(`ChatView.tsx:1450`), the user's prompt bubble (`:1649`) and its edit box (`:1666`)
read `var(--chat-size)`, so the size control moves what the user writes as well as what
the model replies (§9). Their line heights are unitless (1.55, 1.5, 1.5) and already
scale with it, so they stay as they are.

**Three sizes stay literal, with the reason.** `Logo.tsx:77` (24px) and `Logo.tsx:122`
(16.5px) are the wordmark's own tuned geometry — the file's comment already says "never
re-space it by eye" — so they are one artefact, not a type role, and slice 12 leaves
them and the whole lockup where they are. `Typography.tsx:24` is
`MonoLabel`'s `size` **prop default**, not a literal in a `style` prop, and
`Typography.tsx` renders in `.hs-app` only.

**Motion — 4.** `--dur-fast` 0.1s, `--dur` 0.15s, `--dur-slow` 0.2s,
`--ease` `cubic-bezier(0.4,0,0.2,1)`. One `@media (prefers-reduced-motion: reduce)`
block sets the three durations to `0.01s` at the root and **deletes** the single
special case at `theme.css:590-594`.

**Hover and press — 3.** `--press: none` and `--press-fade: 1` on `:active`, applied
to the mark inside a shell button (its `svg` or its mask span), and `--hov-lift: none`
as a `transform` on `:hover` of buttons and rows. A press that shrinks and fades the
glyph rather than the plate is what makes a control feel like it has a pressed core;
all three default to inert, and the port sets all three, which is what makes them real
rather than speculative.

**Focus — 1.** `--focus: 0 0 0 2px var(--accent)`, with one base `:focus-visible` rule
carrying it over the shell's buttons, rows and inputs. **The shell gets a visible
keyboard focus ring** (decided 2026-09-06). Today `theme.css` declares no
`:focus-visible` rule and no ring token, and the only two rules that answer focus at all
are `.hs-url:focus-within` (`theme.css:795`) and a row-action reveal (`:436`), neither of
which marks the focused element — so a keyboard user has no visible focus anywhere, and
no theme can add one, because a theme overrides rules and there is no rule to override.
The token and the rule land in slice 4, which already touches every control they cover;
a theme then restyles the ring like any other token, and the port leaves it at the base
value (§11).

**The count.** Shape 6 + border 1 + depth 6 + material 5 + type 16 (12 sizes, 3
weights, `--chat-lh`) + motion 4 + hover/press 3 + focus 1 = **42 new theme tokens**.
Slice 3 adds two more on the colour axis — `--mark-hi` and `--mark-lo`, which unfreeze
the turn mark's gradient (F16) — so beside the 70 that exist today the vocabulary is
**114 properties**, against the ~150 `docs/SOMEDAY.md:113` estimates for a credible rebrand,
with the remainder being per-component surface colour, which is what the `hs-*` class
API supplies.

**Density - revised 2026-09-10.** Component class rules own spacing. Virtual
sidebar slots additionally expose positive role height tokens and are measured from
the styled DOM. File-tree virtualization measures its styled row too. This keeps
scroll offsets consistent with theme density instead of assuming fixed pixel rows.

**Scope.** All of them land on `.hs-shell` except `--chat-lh`, which sits beside its
partner. `.hs-app` keeps `--r/--r-sm/--r-lg` and
`--shadow` as they are; its consumer is `apps/landing`, whose design pass no plan in
this set owns. A theme restyles the desktop client. That is what a theme is for. A
theme may also scope any of them under `.hs-shell[data-theme='light']` and
`.hs-shell[data-theme='dark']`: a colourway replaces colours and not shadows, so a
depth construction that differs between the schemes — as the ported one does, white
inner bevels in light against white hairlines in dark — has to live in `theme.css` to
survive a colourway swap.

**The type accounting.** 181 inline `fontSize` occurrences in all, 178 of them in
`.hs-shell` scope: one already reads `var(--chat-size)` (`ChatView.tsx:1869`), three
more take it (§9), and the rest are numeric literals mapping onto the 12 tokens above,
whose site counts sum to 172 with the folds included, plus the two sites that are
computed rather than written. `Sidebar.tsx:205`'s `bold ? 12.5 : 12` becomes
`bold ? 'var(--fs-body)' : 'var(--fs-sm)'` in slice 6, because both roles already
exist. `ConnectorMark.tsx:27`'s `Math.round(size * 0.5)` stays computed and joins the
three literals that stay, with the same reason: it is derived from the mark's own box,
so it is geometry rather than a type role. 172 + 3 + 1 + 1 + 1 = 178. The three outside
that scope are the ones named above that stay literal. Of the 123 inline
`borderRadius` occurrences, 121 are `.hs-shell`-scope and convert; the two left alone
are `Message.tsx:15` (`'12px 12px 4px 12px'`, the landing's bubble tail) and
`icons.tsx:344` (`'50%'`), both `.hs-app` only.

Four of the 121 are not a plain literal. The user's prompt bubble and its edit box
(`ChatView.tsx:1651, 1668`) carry the compound tail `'10px 10px 2px 10px'`; it becomes
`var(--r-mark) var(--r-mark) var(--r-xs) var(--r-mark)`, which moves the tail from 2px
to 3px, so both join the reconciliations. `Appearance.tsx:74`'s `height / 2` draws the
miniature control inside a preview tile and `ConnectorMark.tsx:23`'s
`Math.round(size * 0.3)` scales a corner to its own box, which `conventions.md:113-115`
forbids: the preview pill stays computed, because a tile draws a picture of a control
and not a control, and `ConnectorMark` takes `--r-row` in slice 6a.

**The reconciliations — 26 sites that do move.** Every one is a deliberate change to a
look tuned by hand, so they are collected into slice 6a and kept out of the two slices
that claim to move no pixel. All 26 go through: a rule with twenty-six exceptions is not
a rule, and no change is larger than 2px.

| Sites                                                                              | Today                                   | Becomes                                                 | Why                                                               |
| ---------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------- |
| `ChatView.tsx:194, 1841, 2040`                                                     | `borderRadius: 1`                       | `--r-xs` (3px)                                          | "corners are small and constant" names four roles; 1px is not one |
| `RightPanel.tsx:303`                                                               | `borderRadius: 2`                       | `--r-xs` (3px)                                          | as above                                                          |
| `Appearance.tsx:130, 181`                                                          | `borderRadius: 4`                       | `--r-ctl` (6px)                                         | as above                                                          |
| `RightPanel.tsx:1531`, `Appearance.tsx:143`                                        | `borderRadius: 5`                       | `--r-ctl` (6px)                                         | as above                                                          |
| `Appearance.tsx:515, 745`, `Sidebar.tsx:1016`                                      | `borderRadius: 7`                       | `--r-row` (8px)                                         | as above                                                          |
| `App.tsx:114`                                                                      | `borderRadius: 14` on a 52px logo plate | `--r-card` (12px)                                       | "never a radius scaled to the element" is already the rule        |
| the three `fontWeight: 640` sites (`ChatView.tsx:1250`, `theme.css:1010`, `:1051`) | 640                                     | `--fw-strong` 620                                       | one strong weight, not two                                        |
| `ChatView.tsx:1651, 1668`                                                          | `'10px 10px 2px 10px'`                  | `var(--r-mark) var(--r-mark) var(--r-xs) var(--r-mark)` | the tail moves 2px to 3px; four roles, not five                   |
| `ConnectorMark.tsx:23`                                                             | `Math.round(size * 0.3)`                | `--r-row` (8px)                                         | "never a radius scaled to the element"                            |
| `ChatView.tsx` ×1                                                                  | `fontSize: 10`                          | `--fs-mono-xs` (10.5)                                   | +0.5px, one site                                                  |
| `RightPanel.tsx` ×2, `settings.tsx` ×1                                             | `fontSize: 15`                          | `--fs-lead` (15.5)                                      | +0.5px                                                            |
| `SettingsView.tsx` ×1, `Shell.tsx` ×1                                              | `fontSize: 18.5`                        | `--fs-title` (18)                                       | −0.5px                                                            |
| `ChatView.tsx` ×1, `ShellMenu.tsx` ×1                                              | `fontSize: 9`                           | `--fs-pip` (9.5)                                        | +0.5px                                                            |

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
   restyle, the resting `color`, `opacity`, `background`, `border-radius`, `border`,
   `box-shadow` and geometry (`padding`, `gap`, `height`, `min-height`) declarations
   **move out of the `style` prop into the class rule in `theme.css`**, and the call
   site drops that property. Slices 4, 6 and 7 do that as they convert; the same move is
   what lets the six `!important` go (§3b), and it is the whole of how a theme reaches
   density (§4). An element with no class keeps its token inline, and a theme reaches it
   through the token only. Slice 13 writes the rule into `.design-sync/conventions.md`:
   **no inline `color`, `opacity`, `background`, `border-radius`, `border`,
   `box-shadow`, `padding`, `gap`, `height` or `min-height` on an element that carries
   an `hs-*` class a base rule also styles.**

2. **Approval presentation - revised 2026-09-10.** Themes may style confirmation
   and permission surfaces directly. The guard pins `display`, `visibility`,
   `opacity`, `pointer-events`, and `position`; base rules own colour, type, geometry
   and spacing. Arbitrary CSS is trusted author code, not a security boundary. The
   guard preserves the product's ordinary operability conventions, not protection
   against every possible hostile selector or custom property.

3. **A theme must stay offline and must not break out of its layer.** A load-time lint
   rejects a sheet and names the file and line when it contains:
   - `@import`, `url(http`, `url(https`, `url(//` — the client stays offline and
     private, which is `docs/archive/PLATFORM.md` §1's promise;
   - `!important` — it would beat the colourway layer above it;
   - **unbalanced braces.** The layer is applied by string concatenation
     (`@layer hs.theme { ${themeCss} }`), so one stray top-level `}` closes the wrapper
     early and every rule after it is parsed **unlayered** — and an unlayered rule beats
     every layer, including `hs.colourway`, destroying exactly the composition the ask
     asks for. The lint counts braces outside strings and comments and rejects any
     sheet that does not return to depth zero, or that would reach depth zero before its
     end.

A theme **may not** patch the avatar rig: `docs/archive/PLATFORM.md` §12 fixes that, and this plan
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
`mkdirSync(themesDir, { recursive: true })` before it starts the watchers**, and the
preload's `mkdirSync` list at :36 gains `themesDir` so the "Themes folder" button always
opens something.

**Two shallow watchers, in the main process.** `fs.watch(themesDir)` sees folders
arrive and leave; a second `fs.watch` on the worn theme's own folder sees its files
edited and is re-pointed when the selection changes. Both are debounced 100 ms and sit
next to the existing `watchFile` on `<shared>/appearance.json` (`main/index.ts:544-546`;
the `<dataDir>` half of that loop goes, per §1). Each re-runs `recolorFrame()` and sends
`hs:themes` to the renderer, which re-reads through the preload and re-renders in place.
That gives theme hot reload for an author and makes a dropped folder appear without a
restart. **Neither uses `recursive`**, whose behaviour is the one thing in this design
that would differ per platform, and neither needs it: an edit inside a theme's `icons/`
or `fonts/` subfolder is read when the theme is next selected, which is the author's own
gesture.

The frame keeps reading `--bg` and `--capt` as colour literals
(`palette.ts:70-75`). The lint reports a selected colourway whose `--bg` or `--capt`
is not a plain colour, so the mismatch F12 describes becomes a named problem instead
of a silent substitution. `palette.ts` gains `themeValue(css, token)` returning the
raw declaration text; `themeColor` becomes `themeValue` plus a colour check, and the
preview tiles read `--r-card`, `--shadow-modal` and `--grain` through it so a tile
shows the theme's shape, not only its colours.

### 7. Icons: two vocabularies from one source, an app's own mark, and Lucide goes

**The transcript's tool marks come from Remix Icon, in the line variants, and they stay
their own vocabulary.** `chat-icons.tsx` keeps its 20 names and its own table;
`ui-icons.tsx` keeps the interface's roles and the sentence in its header that says the
two are separate. One source of glyph data, two role namespaces, three ways to author.

**The glyphs.** `chat-icons.tsx`'s 20 entries become roles over the same `REMIX` path
table `shell-icons.tsx` draws from, at the line names verified in "Where we stand", and
`packages/ui/scripts/remix-icons.mjs` scans `chat-icons.tsx` beside `shell-icons.tsx`.
`ChatIcon` and `ChatIconName` keep their names and their call sites
(`ChatView.tsx:1205, 1818, 1948, 2002`), so the transcript's code does not move. The
`lucide-react` dependency of `packages/ui` is **deleted**: one runtime dependency fewer,
and `AGENTS.md`'s icon rule stops having an undeclared exception (F8).

**Authored on their own.** `setChatIconSet` sits beside `setIconSet` and masks over the
chat roles alone. A drop-in icon-set folder — under `<shared>/icons` or inside a theme —
gains an optional `chat/` subfolder of `<role>.svg`, read by the same inner reader that
reads the folder's root, and `IconSetData` gains `chat`. A folder may carry only
`chat/`, only the interface roles, or both, so the two vocabularies are authored,
shipped and replaced independently while the Appearance page keeps **one** icon picker.

**An app names a mark; it never supplies one** (decided 2026-09-06, narrowing Q102: an
app authors the transcript's marks by naming roles, not by shipping drawings, because
app-authored markup must never enter the document that holds the platform token — the
naming half of the ask is built, the drawing half is not). `setChatIconSet` and the
`chat/` folder are the **user's** seam alone. An app reaches the transcript's vocabulary through
`AppToolDecl.icon` — a chat role name from a closed list published in
`packages/app-sdk/app.schema.json` and checked at install (`04-ash-agent-harness.md`
D-j) — and the transcript draws that role from the table this package ships. The reason
is the shell renderer: it holds the platform token and has no CSP, so app-authored markup
must never reach it, and a name resolves against a table we ship while a drawing does not.
An app's own tool therefore gets a mark nobody else could supply, and the drawing is
always ours.

**An app draws its own identity mark, at the size of the role mark it replaces**
(decided 2026-09-06). An app or plugin may ship `icon.svg` or `icon.png`; its manifest
names it (`packages/contract/src/app.ts:139`); the client draws it wherever that app
appears, and the `app` or `plugin` role mark stands only where a manifest names none.
This is a second seam and it does not contradict the paragraph above: an identity icon
is drawn as an **image** and never as markup — the `<img src={dataURL}>` treatment
`SiteIcon` already gives a site's favicon (`renderer/src/siteIcons.tsx:54-61`), which
runs no script and reaches no part of the shell's DOM — while a tool mark is a role name
resolved against a table we ship.

The sizes are the ones the role marks are drawn at today, verified in the renderer:

| Surface                | Size | Where the role mark is drawn today                    |
| ---------------------- | ---: | ----------------------------------------------------- |
| a settings nav row     |   14 | `appIcon(a, 14)` — `SettingsNav.tsx:159, 169`         |
| the collapsed nav rail |   16 | `appIcon(a, 16)` — `SettingsNav.tsx:89`               |
| a grant group's head   |   16 | in an 18px box — `GrantGroups.tsx:256`                |
| the app page's plate   |   34 | in the 52×52 plate — `settings/pages/App.tsx:121-125` |

**The rule, not the table, is what other plans read: an app's icon takes exactly the
size the role mark that would otherwise stand there takes, in a square box.** A
marketplace card (plan 07) and an enable card (plan 12) therefore size it from their own
mark, and no layout moves when an app brings a picture. It is drawn in its own colours
and never masked — an icon set replaces our roles, not an app's identity — with
`SiteIcon`'s `--r-xs` corners and its `drop-shadow(0 0 1px var(--glimmer))` hairline, so
a black icon stays visible on the dark scheme.

**Sixteen new interface roles**, each picked on remixicon.com and verified present in
`remixicon@4.9.1` on 2026-09-06, so this plan takes the drop-in role list from the
**60** `docs/archive/DESKTOP.md` names to **76**:

| Role                        | Remix name          | Drawn by                                                                                                                                                             |
| --------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `level-manual`              | `hand`              | the composer's permission-level picker, Manual, in the dim ink (plan 05)                                                                                             |
| `level-auto`                | `shield-check-fill` | the same picker: Auto, in the text ink (plan 05)                                                                                                                     |
| `level-skip`                | `shield-line`       | the same picker: Skip all, in the accent — an empty shield, because it stops nothing (plan 05)                                                                       |
| `integrations`              | `puzzle-fill`       | the settings nav (plan 08)                                                                                                                                           |
| `skills`                    | `receipt-fill`      | the settings nav (plan 08)                                                                                                                                           |
| `update`                    | `download-2-fill`   | the title bar when an update is ready, in the accent (plan 10)                                                                                                       |
| `progress-1` … `progress-8` | `progress-<n>-fill` | that same mark while the download runs — eight eighths, one role each, because a mask replaces one mark at a time and a set that names none keeps the built-in ring  |
| `restart`                   | `refresh-fill`      | the mark once the download is in place (plan 10) — the fill variant, so the three marks of one control share it with `download-2-fill` and `progress-<n>-fill`       |
| `server`                    | `cpu-line`          | the client's title bar, left of Help, opening the Hearthscale Server window (plan 08) — at the title bar's optical size beside Help 20, Profile 18.5 and Settings 18 |

Decided 2026-09-06: the title bar's mark is its own role rather than a second call site
of `laptop`, because a drop-in icon set that replaced one would replace both. 05-9 draws
the three `level-*` marks and adds none: the roles land here, in phase 1, so
`PermissionLevelControl` reads them from `shell-icons.tsx` and plan 05's slice re-runs no
script — decided 2026-09-06, because a role added twice is a role added by nobody in
particular. 01-7 draws the `server` mark and adds none, for the same reason.

**A plan may name a mark of its own, in its own slice.** These sixteen are the ones
whose surfaces this plan builds. Five more are named elsewhere and written the same way —
`shell-icons.tsx`, `remix-icons.mjs` re-run, `CLASSES.md` and `.design-sync/config.json`
updated in the same commit: the transcript's `table` = `table-fill`, `diagram` =
`flow-chart` and `chart` = `bar-chart-fill` (04-7), the Marketplace's `DownloadGlyph` =
`download-fill` (07-7) and the diff panel's `branch` = `git-branch-line` (06-1). None is
in this plan's sixteen because the slice that draws it adds it: 04-7 lands in phase 6,
07-7 in phase 8 and 06-1 in phase 9, after this plan's slice 2, and each re-runs
`remix-icons.mjs` in its own commit. **The shipped drop-in list is
therefore 81** — 60 today, this plan's sixteen, `table`, `diagram` and `chart` in 04-7,
`download-fill` in 07-7 and `branch` in 06-1 — and the list grows with every plan that
names a mark in its own slice.

**The caption glyphs stay outside every set.** `.design-sync/conventions.md:121-126`
requires `WinMinGlyph`, `WinMaxGlyph`, `WinRestoreGlyph` and `WinCloseGlyph` to "stroke
a whole device pixel, as the system does", with the close cross copying the mark Windows
paints over its own hovered button. A masked drop-in SVG can hold neither promise, so a
theme recolours them through `--capt` and reaches nothing else; on macOS the window
controls are the system's own and none of the four is drawn.

**A theme changes what a mark is, not how big it is.** `remix()` fixes
`defaultSize = 16` (`shell-icons.tsx:81`) and every other size comes from the call site.
There is no `--icon-size` token: a mark's size is layout, and layout is the product's.

**No bundled icons directory is added.** A theme's `icons/` folder is how an alternate
icon set ships, which closes F4 by design rather than by adding a second directory
nobody else uses. The bundled port's icons are written from named Remix line variants by
a build script reading a role→name map in the theme's source folder — picked and named,
never drawn.

### 8. The Appearance page

Section order becomes: **Colour scheme · Theme · Colourway · Interface · Glass ·
Typography**. Theme sits above Colourway because you choose a look, then recolour it.

The Theme section is a tile grid in the same visual language as the colourway grid: a
`Hearthscale` tile (the built-in look, `theme: null`) then one tile per theme folder,
then the existing **Themes folder** button, which is already there. Each tile draws
`ShellPreview` with that theme's radius, shadow and grain read from its own CSS, and
names underneath it the axes picking it will set ("shape, colours, icons") and the
manifest's `author` where there is one. Hovering or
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
folder **once**, in its own body, selected when the preference names it — Cupertino is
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

| Reference                                                                                  | Becomes                                                                                                                                   |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `.design-sync/previews/ChatBubble.tsx:34` (`className="chat-markdown"`)                    | the `className` is dropped. This preview is `.hs-app` scope; `.hs-md` is a `.hs-shell` class and does not belong in it                    |
| `.design-sync/previews/StreamingIndicator.tsx:19`                                          | the whole preview goes, with its component (F17)                                                                                          |
| `apps/landing/src/app/app.css:5` (a comment)                                               | the phrase "and chat-markdown treatments" is struck                                                                                       |
| `packages/ui/src/CodeBlock.tsx:15` (a doc comment naming "the `.chat-markdown` treatment") | the sentence keeps only what stays true: inline `code` spans are never a block                                                            |
| `.design-sync/conventions.md:49`                                                           | the sentence lists the helper classes that exist; `chat-markdown` leaves it in the same edit that removes `hs-stream-tail` and `hs-caret` |

`--chat-size` plus the new `--chat-lh` is the one chat-type pair, and it moves **the
whole reply and the user's own prompt**. `.hs-md`'s nested sizes — **`theme.css:1014-1025`
(the four heading sizes), `:1065` (`code`) and `:1095` (`table`)** — are re-expressed in
`em` off the body, so the control scales headings, code and tables with the prose
instead of leaving headings smaller than the body at the 19px maximum. The user's prompt
bubble (`ChatView.tsx:1649`), its edit box (`:1666`) and the composer (`:1450`) drop
their `fontSize: 14.5` for `var(--chat-size)`, so what a person types, what they sent
and what came back are one size. Nothing else in the shell follows the control:
`--fs-*` is the theme's, not the slider's.

### 10. Interface size stays page zoom

`uiSize` remains `webFrame.setZoomFactor`. Reason: zoom scales the app realms and the
browser guests with the shell, and a token scale would not; two scaling systems would
fight over the same slider. The type tokens exist for themes, not for the size
control. This closes the question the design-system digest raises without building a
second mechanism.

### 11. Cupertino: the proof, and a port

**Source and styling revised 2026-09-10.** The dated decision above replaces the
initial port below: source and release tooling live in the external theme repository,
the desktop pins its archive and checksum, and component-specific geometry replaces
the global pill radius. The following values record the initial 2026-09-06 port.

One bundled theme at `apps/desktop/resources/themes/cupertino/`, carrying
`manifest.json`, `LICENSE.txt`, `theme.css`, `light.css`, `dark.css`, `icons/` and
`fonts/`. It is a **port of `aaaaalexis/obsidian-cupertino` 3.2.12 under MIT**: its
values are that theme's, read file by file in `_research/ext-cupertino-values.md` and
written into our token names. It is also the completeness test — if the port cannot
express the look with the 42 tokens plus `hs-*` class rules, the vocabulary is wrong and
grows in slice 10, exactly as `docs/archive/PLATFORM.md` §10 uses the router app as its contract test.

**It is called Cupertino and it credits its author** (decided 2026-09-06). The folder id
is `cupertino`, the manifest is `{ "name": "Cupertino", "author": "Alexis C" }`, and
`LICENSE.txt` carries `Copyright (c) 2025 aaaaalexis` with the MIT permission text
verbatim — the whole of MIT's obligation. A Hearthscale name over another author's numbers would hide where the
look came from, which is worse for us and unfair upstream.

**One branch is ported.** Cupertino carries four platform element sets; the port reads
`adaptive-mode-off`, the macOS set worn everywhere, and leaves the Fluent, Adwaita,
Material, mobile and opt-in feature branches out of the folder. That is about a fifth of
the upstream source and all of its identity.

What it sets, in outline:

```css
/* theme.css */
.hs-shell {
  --r-ctl: 8px;
  --r-row: 8px;
  --r-mark: 100vh;
  --r-card: 12px;
  --bw: 1px;
  --ring: none; /* inputs carry no outline at all */
  --blur-surface: blur(4px) saturate(1.5) brightness(1.025);
  --blur-overlay: blur(8px) saturate(1.5) brightness(1.025);
  --blur-sheet: blur(8px) saturate(1.5) brightness(1.025);
  --grain: 0;
  --press: scale(0.75);
  --press-fade: 0.75;
  --hov-lift: none;
  --dur-fast: 80ms;
  --dur: 160ms;
  --dur-slow: 320ms;
  --ease: cubic-bezier(0.32, 0.72, 0, 1);
}
.hs-shell[data-theme='light'] {
  --shadow-raise:
    inset 1px 1px 2px rgba(255, 255, 255, 0.5), inset -1px -1px 2px rgba(255, 255, 255, 0.5),
    0 0 8px rgba(0, 0, 0, 0.025), 0 4px 24px rgba(0, 0, 0, 0.075);
  --shadow-pop: 0 0 1px rgba(0, 0, 0, 0.4), inset 0 0 1px 1px #fff, 0 8px 16px rgba(0, 0, 0, 0.2);
  --shadow-modal:
    0 0 1px rgba(0, 0, 0, 0.4), inset 0 0 1px 1px #fff, 0 16px 64px rgba(0, 0, 0, 0.15);
}
/* corner-shape has no token: the theme writes it on the classes. */
.hs-shell,
.hs-menu,
.hs-tip,
.hs-card {
  corner-shape: superellipse(1.1);
}
.hs-glassbtn,
.hs-utilbtn {
  border-radius: var(--r-mark);
  corner-shape: round;
}
.hs-mitem {
  padding: 4px 12px;
}
```

**Those last three rules only work because slice 4 moved the resting radius and geometry
into the class rule** (§5, limit 1). Until then `.hs-glassbtn`'s corners are set inline
at 14 of its 15 call sites and no theme selector can reach them (F19). This is the
clearest single reason the inline-to-class move is not optional, and it is also how the
port lands its density — 24px controls, `4px 12px` menu rows, 20px side padding —
without a density token (§4).

**Five departures, decided here so slice 10 does not re-argue them.** The port takes the
**hover raise** and the **press on the glyph**, and the menu and sheet motion, because
they are the look. It leaves the disappearing chrome — collapsing side tabs, collapsing
panel actions, a hidden title — because hiding a control is a usability decision and not
a theme's. It leaves the OS-translucency branch, because Hearthscale composites its own
glass on every platform. It drops five of Apple's eight system colours: `--bad`,
`--ok` and `--warn` carry what the product actually uses. And it leaves `--focus` at
the base value — Cupertino's own focus work is subtractive, so there is nothing to port
onto our ring (`_research/ext-cupertino-values.md` §6.11).

**It breaks a house rule on purpose, and that is allowed.**
`.design-sync/conventions.md:113-115` decides "Corners are small and constant… Never a
pill, never a radius scaled to the element", and `--r-mark: 100vh` is a pill. The rule
binds the built-in look and every new surface the product adds; it does not bind a
theme, because departing from the house style is what a theme is for. Slice 13 writes
that boundary into `conventions.md` — otherwise the document says one thing and the
bundled theme does another.

`light.css` and `dark.css` carry Cupertino's palette with every `color-mix()` and
`hsl(from …)` expanded to a literal, so the frame reader keeps working (§6).
`fonts/manifest.json` names the OS stack with `faces: []` — no face is bundled, because
SF Pro cannot be redistributed. `icons/` carries the Remix line variants of every
interface role the tree holds when the port lands and of the 20 chat roles, so the port changes the product's texture as
well as its shape.

### 12. Process boundaries

Nothing in this plan touches `hearthp` or `hearthd`. No route is added. Everything is
`packages/ui` (tokens, layers, the two glyph tables, `ThemeRoot`), `apps/desktop/src/shared`
(`theme.ts`, `preference.ts`, `palette.ts`, `colourway.ts`, `interface.ts`),
`apps/desktop/src/preload/index.ts` (the five reads and the surface),
`apps/desktop/src/renderer` (the token conversion, `env.d.ts`, the settings search and
the Appearance page), `apps/desktop/src/main/index.ts` (the themes-folder creation, the
two watchers, the frame reader) and — for the layer wrapping only —
`apps/landing/src/app/app.css` and `apps/landing/src/site.css`.

**App realms - revised 2026-09-10.** The desktop sends the effective scheme,
validated shape and colourway sheets, local font faces, glass factor, text size and
zoom through realm IPC. The preload applies them to the supplied root and updates
them without discarding the app DOM. The platform's realm CSP permits data font
faces; app stylesheets are loaded in `hs.base` so theme rules can override them. No network CSS is introduced. Product component tokens map to shell palette
roles in this scope so shared UI controls inherit the selected colours.

### 13. What this plan provides, and what it assumes

**Provides to the other categories:**

- The 114-property token vocabulary and the `hs-*` class list every new surface must
  use instead of an inline literal, plus §5's rule that a resting declaration on a
  classed element — colour, shape, depth **and geometry** — lives in the class rule,
  never in the `style` prop. `--focus` and its one `:focus-visible` rule are in that
  vocabulary, so no plan writes a focus treatment of its own.
- Two icon vocabularies from one source: 81 interface roles in `shell-icons.tsx`,
  sixteen of them this plan's, three 04-7's, one 07-7's and one 06-1's,
  reached through the `UiIcon` table, and the transcript's 20 chat roles in
  `chat-icons.tsx`. Both are Remix Icon; any plan that needs a mark picks it on
  remixicon.com, names it in the right table, and no plan adds a second icon library.
  The marks these plans asked for are named in §7: `level-manual`, `level-auto` and
  `level-skip` for plan 05's level picker, `integrations` and `skills` for plan 08's
  nav, `update`, `progress-1…8` and `restart` for plan 10's update control, and
  `server` for plan 08's title-bar button. A plan that needs one more names it in its
  own slice, as 04-7 does with `table`, `diagram` and `chart`, 07-7 with the
  Marketplace's `download-fill` and 06-1 with the diff panel's `branch`, which is
  why the shipped list is 81 rather than this plan's 76.
  01-7 and 05-9 draw marks this plan already lands and add none.
- The size rule for an app's own icon (§7): it takes the size of the role mark it
  replaces, in a square box, drawn as an image in its own colours. Plans 07, 08 and 12
  size it from the mark their own surface already draws.
- The user's chat-mark seam: `setChatIconSet` and the `chat/` folder shape (§7), and the
  closed list of transcript role names `04-ash-agent-harness.md`'s `AppToolDecl.icon`
  resolves against. An app names a role; it never supplies a drawing.
- The theme format `10-distribution-updates-performance.md` packages and a later
  marketplace would carry.
- The default interface font, which retires half of `SOMEDAY.md`'s "self-hosted fonts"
  item for the landing.
- A tokenised type scale and row vocabulary `08-settings-and-ui-polish.md` can build
  new pages against without inventing sizes.
- **`11-documentation.md` owes this plan one page.** `/docs/appearance/` already
  carries themes (`11-documentation.md:775`) and 11-9's table names this plan as its
  owner, so that half is done. What is missing is one page: **`/docs/themes/`, in the
  Extending section — the folder shape, the 42 tokens, the four layers, the `hs-*`
  class API and the lint** — owned by this plan and written when 11-9 lands, from the
  "The theme API" section slice 8 writes into `packages/ui/README.md`. Decided
  2026-09-06: a format a person authors gets a page of its own rather than a paragraph
  inside the appearance page, because the appearance page is written for a user
  choosing a theme and this one is written for a person making one.

**Assumes from the other categories:**

- **`10-distribution-updates-performance.md`** carries
  `apps/desktop/resources/themes/**` and `packages/ui/dist/fonts/**` into the installed
  artifact on all three platforms. Today `main/index.ts:147-149` resolves those with
  `../../resources`, which only works from a source checkout — that plan already records
  the same line at its `:42`. Its macOS and Linux packaging is what slice 14 reads
  against, built blind on Windows as this plan's own macOS half is.
- **`11-documentation.md`** builds `.hs-doc` "modelled on the existing `.chat-markdown`
  block at `theme.css:885-980`" (`11-documentation.md:305, :522`) — the block slice 1
  deletes. Slice 1
  quotes the block into its commit message, so `.hs-doc` is authored from that text
  whenever plan 11 reaches it and the order of the two slices stops mattering. `.hs-doc`
  is a `.hs-app`-scope class of its own and does not become `.hs-md`.
- No plan renames an `hs-*` class or a token without updating `CLASSES.md` and
  `.design-sync/config.json` in the same commit: the class names are versioned API and a
  rename is a break.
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

### 2. Two icon vocabularies, one source — [agent]

**Goal.** Every mark a user sees comes from Remix Icon; the interface's marks and the
transcript's marks are replaced independently, and an app names its own.

**Changes.** `packages/ui/src/chat-icons.tsx` keeps its 20 names, its `ChatIcon`
component and its four call sites (`ChatView.tsx:1205, 1818, 1948, 2002`), and draws
them from the `REMIX` path table at the 20 line names listed in "Where we stand", each
with a role and the same `Masked` treatment `shell-icons.tsx` uses. `setChatIconSet`
is exported beside `setIconSet`. `packages/ui/scripts/remix-icons.mjs` scans
`chat-icons.tsx` as well as `shell-icons.tsx` and is re-run. **Deleted:**
`lucide-react` from `packages/ui/package.json` and its imports.

`shell-icons.tsx` gains the **sixteen** new `remix()` roles of §7 — `level-manual`
(`hand`), `level-auto` (`shield-check-fill`), `level-skip` (`shield-line`),
`integrations`, `skills`, `update`, `progress-1` … `progress-8`, `restart`, `server`
(`cpu-line`) — so the
plans that draw them have their marks; `ui-icons.tsx` gains `integrations` and `skills`
in its `UiIconName` union and its `ICONS` table.

`apps/desktop/src/shared/interface.ts` reads an icon-set folder's optional `chat/`
subfolder with the same inner reader as its root and returns it as `IconSetData.chat`;
`preload/index.ts` and `renderer/src/appearance.tsx` carry it to `setChatIconSet`. The
20 chat role names are published in `packages/app-sdk/app.schema.json` in the same commit,
because `AppToolDecl.icon` is checked against them at install and an app names a role
rather than supplying a drawing. `.design-sync/config.json` updated in the same commit;
`packages/ui` rebuilt.

**Verified.** Run a session that reads a file, edits one, runs a command, browses and
makes an image: every tool line carries a Remix line mark and the "Worked" summary is
unchanged. Drop a folder into `<shared>/icons` holding only `chat/terminal.svg`: the
run lines change mark with no restart and every interface mark stays as it was. Add
`gear.svg` at the folder's root and watch the settings mark change too. Confirm
`lucide-react` is in no `package.json` and no lockfile entry of ours.

### 3. Colour completeness — [agent]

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

**The light scheme carries grain, at `--grain: 0.010`**, stated in the light block
rather than inherited from the dark base (F11), so both schemes declare it and a theme
sees one axis. The generator emits it too.

**Verified.** Make a green colourway in the maker: every enabled toggle glows green,
the send button's label is legible, the status marks are the colourway's, the turn mark
at the end of a reply is green, and the background blob field matches `moss`.

**Notes from the build (2026-09-06).**

- The comment heading the shell structural rules cannot claim "nothing here names a
  literal color" even after the accent hard-codes go, because the knob's gloss, the
  slider thumb's shadow and the shimmer mask still carry neutral black and white alphas
  that belong to the depth and material axes of slices 4 and 5; it therefore states the
  narrower truth, that no rule there names a hue.
- `.hs-tog[data-on='true']` carried a third literal, `border-color: rgba(255,255,255,.22)`,
  which is the ring `--accent-shadow` already draws; the border is set to `transparent`
  so the token supplies the whole edge, as it does on the send button.
- The status marks keep semantic hues — red, amber and green have to read as themselves
  whatever the accent is — so the generator writes them from a fixed hue and saturation
  at the scheme's lightness rather than from the seed.
- The "Inferred, not verified" line above, that the generator writes four blob layers and
  35 declarations against the hand-authored six and 36, is superseded here: the generator
  now writes six blob layers and 41 declarations per scheme, more than any bundled sheet
  declares, and slice 11 regenerates the three bundled colourways onto that set.
- No bundled colourway declares `--ok`, `--warn`, `--mark-hi` or `--mark-lo`, and only
  `ember` declares `--bad`, so the turn mark stays Hearthscale orange under `ember`,
  `moss` and `ocean` until slice 11 regenerates them; F16 closes for a made colourway
  here and for the bundled three there.

_Found while building, 2026-09-06:_ `TurnMark` is rendered by nothing in the
desktop — the transcript's rail draws its own marks — and appears only in its
`.design-sync` preview, so F16's fix is visible there and in any surface that
adopts the component, not at the end of a reply today.

### 4. Shape, depth and the class hooks — [agent]

**Goal.** Radius, border width and shadow flow through variables, a theme can reach
a classed surface's corners and its geometry, and a keyboard user can see where they are.

**Changes.** 14 tokens on `.hs-shell` — shape 6, `--bw`, depth 6, `--focus` — and the
**121 `.hs-shell`-scope inline `borderRadius` sites**, ~37 `border` sites and 27
`boxShadow` sites converted. The two `.hs-app`-scope sites (`Message.tsx:15`,
`icons.tsx:344`) are left alone.

**The focus ring** (§4): `--focus: 0 0 0 2px var(--accent)` and one base
`:focus-visible` rule in `theme.css` carrying it over the shell's buttons, rows and
inputs — the same elements this slice already walks — leaving `.hs-url:focus-within`
(`theme.css:795`) as the one surface that draws its own focus treatment.

Files, in full. Renderer: `ChatView.tsx`, `RightPanel.tsx`, `Shell.tsx`, `Sidebar.tsx`,
`siteIcons.tsx`, `settings/ConnectorMark.tsx`, `settings/GrantGroups.tsx`,
`settings/SettingsNav.tsx`, `settings/SettingsView.tsx`, `settings/pages/App.tsx`,
`settings/pages/Appearance.tsx`, `settings/pages/Connectors.tsx`,
`settings/pages/Keybindings.tsx`, `settings/pages/Permissions.tsx`. `packages/ui`,
shell scope only: `settings.tsx`, `ShellMenu.tsx`, `ShellConfirm.tsx`,
`ShellTextSheet.tsx`, `UnknownPart.tsx`. Plus the fixed geometry in `theme.css`
(`.hs-tog`, `.hs-range`, `.hs-work`, the scrollbars).

**And the inline-to-class move for radius and geometry** (§5, limit 1): `.hs-glassbtn` gains
`border-radius: var(--r-row)` in `theme.css`, and 13 of its 15 call sites drop
`borderRadius` from the `style` prop; `.hs-jump` takes `var(--r-round)` in its own rule
so `ChatView.tsx:1273` drops it too; `Appearance.tsx:508` keeps its inline `7` until
slice 6a reconciles it to `--r-row`, and drops it there. The same move is made for
every other `hs-*` class whose call sites agree on a radius. `.hs-utilbtn` needs no
move — it sets no radius anywhere and its one call site
(`TitleBar.tsx:41`) sets none either, so a theme can already give it one, provided the
theme also gives it a background, which the class has none of. The resting `padding`,
`gap`, `height` and `min-height` of the same classes move with the radius, in one edit
per class, which is how a theme reaches density (§4). Without this move a theme cannot
restyle a role's corners or its size at all (F19), and the port's own sketch does not
work.

**Verified.** In the shell's devtools, set `--r-card: 22px` and `--r-ctl: 2px` on
`.hs-shell`: every card, window, popup and control follows in one step, and nothing
keeps a square corner. Then, in an injected sheet, write
`.hs-glassbtn { border-radius: 999px }` and confirm every glass button becomes a pill,
and `.hs-mitem { padding: 4px 12px }` and confirm every menu row tightens — the proof
the resting radius and geometry left the `style` prop. Tab through the sidebar, the
composer, a menu and a settings page and confirm every stop draws the ring, that a
pointer click draws none, and that setting `--focus: none` in devtools removes it
everywhere. Then confirm the app is otherwise pixel-identical with the tokens at their
defaults; the 12 radius reconciliations are **not** in this slice.

**Notes from the build (2026-09-06).**

- `.hs-glassbtn` has 16 call sites, not 15, and the round jump button is
  `ChatView.tsx:1294`; `--ring` has six sites, not four (`ConnectorMark.tsx:25`,
  `App.tsx:96` and `Appearance.tsx:296, 321, 338, 419`).
- `.hs-mitem`'s three call sites split 6 / 6 / 8, and the 8 is the panel tab, which
  also carries `.hs-ptab`: the radius therefore lands on `.hs-mitem` as `--r-ctl` and on
  `.hs-ptab` as `--r-row`, whose rule follows it so it wins at equal specificity.
- The same three rows disagree on padding (`0 10px`, `7px 10px`, `0 5px 0 10px`), so
  `.hs-mitem`'s padding stays at the call site and the Verified step's
  `.hs-mitem { padding: 4px 12px }` check does not apply; the radius check on
  `.hs-glassbtn` carries the proof on its own.
- `.hs-url` is a wrapper span that never takes focus, so the ring goes to `.hs-in`
  (excluding `.hs-urlin`, the input inside the address field) and `.hs-ta`, and
  `.hs-url:focus-within` stays the address field's whole treatment.
- Shell buttons and rows are `span` and `div` with an `onClick` and no `tabindex`, so
  the ring is reachable today only at the `button`, `input`, `textarea` and `a` sites;
  making the rest focusable is a slice of its own.
- `--shadow-raise: none` cannot sit in a `box-shadow` list, so it is read by the three
  hover rules that cast no other shadow — `.hs-hovmut`, `.hs-work`, `.hs-tog` — and a
  glossed hover reaches a lift only by replacing the whole value.
- `.hs-md` is shell scope, so its radii and hairlines convert beside the four blocks
  named above; `.hs-doc` and the `.hs-app` scrollbars keep their literals.
- `PermissionCard.tsx` reads `--line2`, `--fg3`, `--panel` and `--r-lg` and renders only
  in its `.design-sync` preview, so it is `.hs-app` scope and its `1px` border stays a
  literal; `LiveStatus.tsx` and `shell-icons.tsx` carry no radius, border or shadow.
- Off the ladder and left literal: the scroll thumb's 9px radius and 3px border,
  `.hs-tog i`'s 4px, `.hs-range`'s 2px track and `.hs-sessrow[data-ins]::before`'s 1px.
  `.hs-range::-webkit-slider-thumb`'s `0 1px 3px rgba(0, 0, 0, 0.3)` is the one shadow
  with no token.
- The confirm and sheet dialogs carry no class — `.hs-confirm` sits on the backdrop — so
  their radius, border and shadow stay inline as tokens, and §5's guard layer needs a
  class on the dialog itself before it can pin one.

_Found while building, 2026-09-06:_ A text control matches `:focus-visible`
however focus arrived, so the composer's textarea drew the accent ring on every
click; the ring rule leaves `.hs-ta` out, since the caret already shows where
typing goes, and keeps the small `.hs-in` fields, where a ring on click is the
ordinary text-field look.

### 5. Material and motion tokens — [agent]

**Goal.** Blur, texture and animation flow through variables.

**Changes.** `--blur-surface`, `--blur-overlay`, `--blur-sheet` and `--blur-tip` over
the 12 sites, 24 declarations;
`GRAIN` moves out of `Shell.tsx:93-94` into `--grain-image`; four motion tokens over
the ~40 literal durations in `theme.css` and the 14 inline transitions; one
reduced-motion block replacing the special case at `theme.css:590-594`.

The light scheme's `--grain: 0.010` (slice 3) is written in `theme.css`'s light block
here as well as in the generator.

**Verified.** Set `--grain-image: none` and `--blur-sheet: none` in devtools — the
frame loses its noise and its blur with no other change. Turn on the OS "reduce
motion" setting and confirm the sidebar, menus, sweep and spinner stop animating.

**Notes from the build (2026-09-06).**

- The blur audit matches: 12 sites, 24 declarations, and every literal in the shell is
  one of the four token values — no site is left over.
- Four `theme.css` durations and one inline one are `0.12s`, and `shell-icons.tsx`'s is
  `0.14s`; each takes its nearest speed, `--dur-fast` and `--dur`.
- `shell-icons.tsx` carries `opacity 0.14s` on the session status glyph, not a
  `color 0.1s`; the `color 0.1s` literal is `.hs-utilbtn`'s, in `theme.css`.
- `hsSweep 2.2s`, `hsSpin 0.9s` and `hsFlash 1.2s` are outside the three speeds and keep
  their literals, so the reduced-motion block no longer stops the sweep or the spinner,
  and the Verified step's claim about those two does not hold.
- `--ease` replaces the easing word on transitions only: `hsPop` and `hsPopX` keep
  `ease-out`, because `--ease` is a different curve and the pops would change at the
  default.
- No mark in the shell is a mask span — every icon is an inline `svg` — so the press rule
  names `svg`, and it names the buttons, while rows take the hover lift alone.

_2026-09-06:_ The sweep, the spinner and the search flash keep their own
durations, so the reduced-motion block stops the three by name with
`animation: none` beside the three duration tokens it shortens.

### 6. Type tokens — [agent]

**Goal.** Every font size in the shell is a variable, and the chat size scales the whole
reply and the user's own prompt.

**Changes.** 12 size tokens, 3 weight tokens and `--chat-lh` on `.hs-shell`; the
`.hs-shell`-scope numeric `fontSize` literals converted; `.hs-md`'s nested sizes at
`theme.css:1014-1025, 1065, 1095` re-expressed in `em` (F13); and the three 14.5px
sites — the composer (`ChatView.tsx:1450`), the user's prompt bubble (`:1649`) and its
edit box (`:1666`) — reading `var(--chat-size)` (§9); `Sidebar.tsx:205`'s
`bold ? 12.5 : 12` becomes `bold ? 'var(--fs-body)' : 'var(--fs-sm)'`, and
`ConnectorMark.tsx:27`'s `Math.round(size * 0.5)` stays computed with the three literals
§4 names. Those three literals stay:
`Logo.tsx:77` and `:122` (the lockup's tuned geometry) and `Typography.tsx:24` (a prop
default in `.hs-app` scope).

Files, in full. Renderer: `AppMainView.tsx`, `ChatView.tsx`, `RightPanel.tsx`,
`Shell.tsx`, `Sidebar.tsx`, `settings/ArchiveSection.tsx`, `settings/ConnectorMark.tsx`,
`settings/Facts.tsx`, `settings/GrantGroups.tsx`, `settings/SettingsNav.tsx`,
`settings/SettingsView.tsx`, `settings/pages/App.tsx`, `settings/pages/Appearance.tsx`,
`settings/pages/Connectors.tsx`, `settings/pages/Keybindings.tsx`,
`settings/pages/Permissions.tsx`, `settings/pages/Schedules.tsx`. `packages/ui`, shell
scope only: `settings.tsx`, `ShellMenu.tsx`, `ShellConfirm.tsx`, `ShellTextSheet.tsx`,
`UnknownPart.tsx`, `LiveStatus.tsx`.

**Verified.** Set the chat text size to 19: headings, code and tables grow with the
body instead of ending up smaller than it, and the prompt bubble, its edit box and the
composer grow with them. Set it back to 12 and read the same four. Set `--fs-row: 16px`
in devtools and watch
every list row and menu item follow. Confirm the app is otherwise pixel-identical; the
eight type reconciliations and the three weight reconciliations are **not** in this
slice.

**Notes from the build (2026-09-06).**

- The `.hs-md` nested sizes are at `theme.css:1089-1102` (the four heading rules),
  `:1141` (`code`) and `:1171` (`table`), about 74 lines below the numbers above,
  because the `.chat-markdown` deletion and slices 4 and 5's tokens moved them.
- The `em` arithmetic off the 15px body: 20/15 = `1.3333em`, 17.5/15 = `1.1667em`,
  16/15 = `1.0667em`, 15/15 = `1em`, 12.5/15 = `0.8333em` and 13.5/15 = `0.9em`.
- `.hs-md` has a second call site, `AppMainView.tsx:34`, which sets no body size and so
  inherits the document's 16px, and the `em` ladder therefore scales that page's
  headings, code and tables by 16/15 while the transcript stays where it was.
- No `.hs-shell` rule in `theme.css` declares `font-weight: 600` or `500` — the only
  600 and 500 in the file are `@font-face` descriptors — so the stylesheet's one weight
  convert is `.hs-md th`'s 620, and `--fw-semi` and `--fw-med` are read from `style`
  props alone.
- `PermissionLevelControl.tsx` is shell scope and carries an 11.5px caption, so it joins
  the `packages/ui` list above.
- Left literal in `packages/ui`: `settings.tsx:89`'s 15px and `ShellMenu.tsx:239`'s 9px,
  both off the 12-size table and owed to 6a; `settings.tsx:99`'s `fontWeight: 400`,
  which resets an inherited weight rather than naming a role; and the line heights
  `ShellConfirm.tsx:62` (1.55), `ShellTextSheet.tsx:73, 98` (1.5) and
  `LiveStatus.tsx:46` (`'24px'`), none of which sits beside `var(--chat-size)`.

_2026-09-06:_ The markdown app view (`AppMainView.tsx`) is `.hs-md`'s second
call site and inherited the document's 16px, so it now reads `--chat-size` and
`--chat-lh` like the transcript: one body size under the `em` ladder, and the
chat size control moves an app's markdown page with the reply.

### 6a. The reconciliations — [agent]

**Goal.** The stray radii, weights and type sizes come to the house roles.

**Changes.** All 26 sites in §4's reconciliation table go through, and nothing else.
Each one is a one-line edit from a literal to a token, and each moves the look:
**fifteen radii** (eleven by 1-2px, the App page's 52px logo plate from 14px to 12px,
`ConnectorMark`'s computed corner to `--r-row`, and the two prompt-bubble tails from 2px
to 3px), **three weights** from 640 to 620, and **eight type sites** by 0.5px each. A
rule with twenty-six exceptions is not a rule, and no change here is larger than 2px.

**A slice of its own** because it changes the look, which is what slices 4 and 6 claim
not to: splitting them out is what makes "pixel-identical" a checkable statement there.

**Verified.** A before/after screenshot per site, at 100 % zoom, in both schemes, kept
with the slice. Any site Simon later returns to its literal is recorded in
`conventions.md` as a named exception with its reason, so slice 13 does not re-open it.

_Found while building, 2026-09-06:_ §4's table sends `Appearance.tsx:130, 181`
(`borderRadius: 4`) and `Appearance.tsx:143` (`borderRadius: 5`) to `--r-ctl`, but all
three draw the preview tile's miniature window, which §4 itself keeps computed and
literal because a tile draws a picture of a control and not a control, so they stay and
`RightPanel.tsx:1546` is the one `borderRadius: 5` that moves.

_Found while building, 2026-09-06:_ `theme.css` carries four `font-weight: 640`, not the
two the table counts — `.hs-doc`'s heading and `strong` rules are the other pair, and
they keep their literal, because `.hs-doc` is `.hs-app` scope.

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

**Notes from the build (2026-09-06).**

- The class sits at **28** sites, not 27 (`PermissionLevelControl.tsx` is the extra),
  and they rest on four inks, not two: `--text` at eight and `--bad` at three. A
  single resting colour on `.hs-hovink` would therefore repaint half of them, so the
  resting ink is named at the site by one of four new classes — `hs-inktext`,
  `hs-inkmut`, `hs-inkdim`, `hs-inkbad` — declared before every rule that changes
  ink, and `.hs-hovink` keeps only its hover. The two sites that inherit their ink
  (`ChatView.tsx`'s pager arrows, `Shell.tsx`'s dialog button) still inherit it.
- `.hs-mitem` does not gain `color: var(--mut)` either: its three call sites rest on
  three inks, and a colour on the class would tie with an ink class at 0-1-0.
- `.hs-work` gains `color: var(--dim)` and its marks, its chevron and its duration
  inherit it; the summary word and the error pair name theirs, and the hover rule
  still beats them at 0-1-1.
- Moving the `.hs-boxsel` hosts' and the menu rows' ink off the `style` prop lets
  `.hs-hovbox-ink:hover` reach them for the first time, so a session row, a project
  row, a panel button and a menu item now brighten on hover as their class says.
- No `.hs-tog` sits inside a `.hs-grantrow`, so `hs.guard` pins the bare `.hs-tog` —
  the name the theme lint of limit 3 already rejects — rather than a descendant rule
  that would match nothing.
- The confirm dialog's title, body and two buttons take their size and their ink from
  `hs.guard` itself, so no inline value shadows a pinned one; the parts are
  `hs-confirm-box`, `hs-confirm-title`, `hs-confirm-body`, `hs-confirm-cancel` and
  `hs-confirm-action`.
- `@font-face`, `@source` and `@theme` stay unlayered at the top of the file; the
  keyframes move into `hs.base` with the rules, which does not change how a named
  animation resolves.
- The bundled colourways keep `.hs-app[data-theme] .hs-shell` and still recolour the
  light scheme: inside `hs.colourway` the layer decides, and their selector outranks
  the base light block in any case.
- `apps/landing` declares `site` in `app/app.css` after the theme import, and
  `site.css` joins it; the built `assets/index-*.css` prints its layer statements in
  the order Tailwind's four, `hs.base`, `hs.theme`, `hs.colourway`, `hs.guard`,
  `site` — the order the plan asks for, and the one the script-less documentation
  pages get as well, because `app.css` carries the `site` block.

_2026-09-06:_ `ThemeRoot` gains no `themeCss` prop in this slice — nothing passes one
until the loader of slice 8, and an optional prop no caller sets is a stub — so only
the colourway sheet is wrapped, in `@layer hs.colourway`, and the theme sheet's
wrapper lands with the loader that fills it.

_2026-09-07:_ A destructive menu row (`ShellMenu.tsx`'s `danger`) takes `hs-hovbox`,
the plate without the ink change, so its mark and its word stay `--bad` under the
pointer, where `hs-hovbox-ink` would have brightened the mark alone; the label drops
the inline red it carried beside the row's, since it inherits the row's ink.

### 8. The theme format, its loader and its watchers — [agent]

**Goal.** A folder dropped into `<shared>/themes` becomes a wearable theme.

**Changes.** `shared/appearance.ts` splits into `shared/theme.ts` (`readTheme`,
`listThemes`, the lint) and `shared/preference.ts` (`readAppearance(sharedDir)`, its
coercion gaining `theme`, and **without** the `<dataDir>/appearance.json` merge — F18).
`main/index.ts:544` watches one file, not two, and calls
`mkdirSync(themesDir, { recursive: true })` before it starts the two shallow watchers of
§6 and the `hs:themes` send. `preload/index.ts:36` adds `themesDir` to its `mkdirSync` list.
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
whose background is `url(https://example.com/x.png)` and one that writes
`.hs-confirm span { display: none }`: both are listed with the file and the line and
neither can be selected. Paste a theme with one stray closing brace: it is listed as
failed and **no** rule of it applies anywhere. Then edit a colourway so `--bg` is a
`color-mix()` and confirm its tile names the problem and the window frame keeps the
built-in colour rather than substituting one in silence — F12 closed, and read as a
message rather than guessed at. Delete the folder while it is worn: the shell returns to the built-in look and
the preference clears. Search the settings for the folder's name and confirm it is found
once per kind its files make it.

_Found while building phase 10, 2026-09-08:_ on Windows, `fs.watch` on a directory
that is then removed repeats its removal event without end — 143,054 events in under
three seconds in an isolated run — so the two watchers each close themselves once the
directory they watch is gone, and the 100 ms debounce reports once per window rather
than restarting its timer on each event. A `clearTimeout` debounce is starved by that
storm: the deleted theme is never reported, and the preference never clears.
`<shared>/themes` is already created at startup, by the `mkdir` beside the data
directory in `main/index.ts`, so neither the `mkdirSync` this slice asks of the main
process nor the one it asks of the preload adds anything the folder does not already
have.

### 9. The Appearance page's Theme section — [agent]

**Goal.** The four pickers compose on screen.

**Changes.** A Theme section between Colour scheme and Colourway, with tiles drawn
from each theme's own tokens, live preview on hover and keyboard focus, a failed-theme
state, and a remove control on a tile whose folder is under `<shared>/themes`. Picking a
tile writes the axes the theme brings (§2); the tile names them underneath it, with the
manifest's `author` where there is one. The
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

_Found while building phase 10, 2026-09-08:_ a tile draws outside the sheet's own
cascade, so a token written as `calc(12px * var(--radius-modifier))` — Cupertino's idiom
— names nothing where the tile reads it; the page resolves a sheet's references to its
own tokens before it draws them. The icon and font pickers take a theme's set from
`listThemes`, because `listIconSets`/`listFontSets` walk the drop-in folders only. And
two readers still take a byte-order mark for content: `theme.ts`'s `readText`, so a
`theme.css` an outside editor saved as UTF-8 with a BOM loses its first selector in
silence, and `interface.ts`'s `manifestName`, so an icon set or font whose manifest
carries one is invisible to every picker — `theme.ts`'s `readJson` already strips one.

### 10. Cupertino, the ported theme — [agent]

**Goal.** Prove the vocabulary against a look that is not ours, by carrying a real one
across.

**Changes.** `apps/desktop/resources/themes/cupertino/{manifest.json, LICENSE.txt,
theme.css, light.css, dark.css, icons/, fonts/}` written from
`_research/ext-cupertino-values.md` as §11 sets out, plus the build script that writes
its icons from named Remix line variants. Any token the theme cannot express is added to
`theme.css` in the same slice and recorded; the port's own `--radius-modifier` idiom —
one number its radii are calculated from — stays inside its folder and does not enter
the shared vocabulary.

**Two readings are recorded as part of the slice**, because only wearing it answers
them: whether Cupertino's 320ms default reads as slow in a client where a menu opens
every turn, and whether anything in the look needed a class rule the `hs-*` API could
not supply. Both go into `conventions.md` with slice 13.

**Verified.** Switch to Cupertino and use the product for a full session: send a
message, open the browser panel, open a menu, open settings, drag a session, open a
confirm dialog. Nothing looks half-restyled; no surface keeps a Hearthscale corner,
shadow, blur or mark by accident. Then wear `ocean` over it and confirm the colourway
still wins on colour while Cupertino still wins on shape — the sharpest demonstration
that the two pickers are independent.

_Found while building phase 10, 2026-09-08 — the first reading:_ **320ms does not read as
slow, because the surface that opens every turn is not on that clock.** The set this ports
gives a menu no entry motion at all (`elements/cupertino-dialog.scss:32` switches `menuIn`
off), so the port drops the shell's `hsPop` from `.hs-menu` and a menu appears in place;
`--dur-slow` is then worn only by the right panel's width and the sheet's scale entry,
which travel far enough for the long settle to read as deliberate. Had the menu kept a
320ms fade the answer would have been the other one, so the number is not the finding —
which surfaces wear it is.

_Found while building phase 10, 2026-09-08 — the second reading:_ **the `hs-*` API could
not supply six things, and one class hook was added.** (1) `corner-shape` has no token and
most of the shell's radii are set at the call site, so no list of class names reaches them;
the port writes it on `.hs-shell *` and names the round marks back out. (2) `.hs-mitem`
still carried its resting `padding` and `gap` in the `style` prop, so §11's decided
`4px 12px` rule was inert — §5's inline-to-class move was done for it in this slice, in
`theme.css` and `ShellMenu.tsx`. (3) `.hs-glassbtn`'s `padding` and `height` are still
inline at every call site, so a button cannot take the port's `4px 12px` or its 24px
height; the same holds for `.hs-tip`'s `8px 16px` and every `.hs-setrow`, so the 20px side
padding lands on the diff panel's classes alone. (4) A drop-in set's mark is a masked
`span`, not an `svg`, so `theme.css`'s press rule reached nothing once the port wore its
own icons: the span gains **`hs-mask`**, the press rule reads `:is(svg, .hs-mask)`, and
`CLASSES.md` carries the row. (5) The toggle is pinned by `hs.guard` and the confirm box
cannot be named at all, so Cupertino's 36px toggle with its held squish is not portable
and a dialog's corner follows `--r-card`, which keeps §6.1's 20px sheet radius out of
reach — a limit of the approval-surface rule, not a defect. (6) No token was needed: the
42 plus the class API carried everything else.

### 11. Regenerate the bundled colourways — [agent]

**Goal.** One artefact, not two.

**Changes.** `ember`, `moss` and `ocean` regenerated from their accents through
`colourway.ts`; the hand-authored sheets deleted. The regenerated sheets are not
byte-identical and the three colourways may shift slightly; that is accepted, because
principle 3 says a generator kept in step with hand-authored files is a second design
kept alive.

**Verified.** Wear each colourway in both schemes side by side with a screenshot of
the previous build, and keep the pairs with the slice.

_Found while building phase 10, 2026-09-08:_ the generator's token set is a strict
superset of what the hand sheets held, so nothing is dropped and each sheet gains
five to seven properties: `--ok`, `--warn`, `--bad`, `--mark-hi`, `--mark-lo`,
`--grain`, `--accent-ink`, and `--wshadow` in `moss`/`ocean` dark. Through the
`hs.colourway` layer those beat `theme.css`, so a bundled colourway now recolours the
status marks — and, with them, the diff tints §4 mixes from `--ok` and `--bad` — where
before it left them at the built-in amber-and-green. Only `moss` dark moves its accent
(`#5fbf6b` → `#66c271`), from the generator's floor of 58% lightness in dark.

### 12. The default interface font — [agent]

**Goal.** The product has a face of its own, on every machine.

**Changes.** **Inter Variable** is vendored into `packages/ui/src/fonts/` beside
JetBrains Mono, with its `OFL.txt`, and named in `theme.css`'s `@theme` block as
`--font-app`; `scripts/vendor-fonts.mjs` gains the file. JetBrains Mono stays the mono
face and the bundled **System** font set stays, so a user can return to the OS face.

**`--font-brand` does not move.** It keeps the stack it declares today, named on its
own and never derived from `--font-app`, so the interface changes face and the wordmark
does not. On Windows that stack resolves to Arial, which is what the lockup wears today
and what it keeps until a brand face is chosen.

**Verified.** Read the computed font in the shell's devtools before and after — Arial
before, Inter after. Confirm the interface, the settings pages and the transcript all
wear it; that the title-bar lockup wears `--font-brand` and does not move; that the mono
captions and code blocks still wear JetBrains Mono; and that picking the System font set
returns Segoe UI while the lockup stays where it is.

_Found while building phase 10, 2026-09-08:_ four facts from the build.
`scripts/vendor-fonts.mjs` copies `src/fonts` whole, so it gained the file by itself and
only its doc comment moved — it carries the release pin and the sha256 instead. On this
Windows machine `CSS.getPlatformFontsForNode` names the pre-change face **Helvetica**,
not Arial: the native stack asks for Helvetica and Windows serves Arial's outlines under
that name, so the reading is "Helvetica" before and "Inter Variable" after, and the
lockup keeps reading "Helvetica". Only the upright variable file is vendored, as "What
we copy, and from whom" says, so markdown emphasis in the transcript is a slant Chrome
synthesises from it; `InterVariable-Italic.woff2` sits in the same rsms/inter release if
that ever reads wrong. And the landing self-hosts Inter with no work of its own — its
`app.css` imports `theme.css`, so vite bundles the woff2 — while
`apps/landing/index.html` still links Google Fonts for JetBrains Mono, which the
vendored faces already supply; that link is the half of `SOMEDAY.md`'s item that stands.

### 13. The design-sync pass — [agent]

**Goal.** The design system describes the product that exists.

**Changes.** `conventions.md` gains the 42 new tokens, the four-layer rule, the radius
role names, the motion grammar, §5's inline-declaration rule, the two icon vocabularies
and their role lists, and the sentence that the corner rule at `:113-115` binds the
built-in look and every new surface but **not** a theme — departing from the house style
is what a theme is for, which is why the bundled Cupertino uses a pill. Slice 10's two
readings and any site slice 6a returned to its literal are recorded there as named
exceptions. `config.json` gains a `componentSrcMap` entry per new component; **`ChatIcon`
was never mapped, so nothing is removed for it** — do not touch `"NewChatIcon"` at
`config.json:99`, which is the landing's own live mark. The three entries that do go are
`StreamingIndicator`, `SystemMessage` and `TypingDots`, deleted with their components in
slice 1. Author the 33 missing previews, and everything the phases before this slice
added: plan 06's diff colour tokens and its `branch` role (06-1), 07-7's
`download-fill`, 05-9's `PermissionLevelControl`, 08-2's `FileChip`, and this plan's
`server` role — each already carrying its own `CLASSES.md` row and `config.json` entry
from its own commit, so this slice checks them rather than writing them, and every one
gets a preview. Then run the pipeline exactly as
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
deleted in slice 1, plus one per new component — 06-1's `branch`, 07-7's
`download-fill`, 05-9's `PermissionLevelControl`, 08-2's `FileChip` and this plan's
`server` among them), and the design project shows the current marks, the current tokens
and no floor cards.

_Found while building phase 10, 2026-09-08:_ four corrections to this slice.
**The counts are 191 and 43, not 169 and 33.** `componentSrcMap` held 191 entries when
the slice opened — the three deleted in slice 1 were already gone — and 41 of them had no
preview; two exported components, `DescribedImage` and `UnknownPart`, had never been
mapped at all, so 43 previews were authored and the map ends at 193 entries against 193
previews. **`validate` has a fifth warn class the recipe does not name:**
`[GRID_OVERFLOW]`, which fired 26 times on the first run and is presentation rather than
defect — a story wider than the product card's ~304px cell, or one that positions content
outside it. It is answered, never recorded: narrow the stage, or take
`cardMode: "column"` (`"single"` with a `primaryStory` for a fixed or portalled story).
**A file-level JSDoc does not carry `@category`** — `UnknownPart`'s block sat above the
`import`, the tag reached nothing and the component landed in `general`; the comment has
to sit directly on the exported function. And **step 6 did not run**: the `DesignSync`
tool was not available to the pass, so the verdict's `upload.any` is true with 114
components and 18 delete paths, the bundle stands at
`C:/Users/Bebob/hearthscale-ds-bundle`, and the design project still shows the previous
sync until it is uploaded.

### 14. The other two platforms — [agent]

**Goal.** The theme system, the font and the corner shape read the same on macOS and
Linux as they do on Windows.

**Changes.** None expected. This slice is a reading, and anything it finds is fixed in
the slice that owns it.

**Verified now, on Linux.** In an Ubuntu 24.04 desktop guest under the Hyper-V that
Windows 11 Pro already provides — a real desktop session on `ext4`, which is what this
reading needs: `CSS.supports('corner-shape', 'superellipse(1.1)')` in the shell's
devtools, so the port's corners are known rather than assumed; the computed `--font-app`
is Inter and the computed `--font-brand` is the platform's own face; a folder dropped into
`<shared>/themes` appears without a restart and an edit to its `theme.css` reloads
within a second, on a filesystem that is neither NTFS nor Dropbox; and Cupertino is worn
for a full session with its glass, shadows and press behaviour read beside the Windows
screenshots.

**Verified now, for macOS, without a Mac.** Only the platform-independent half can be
read here, and it is read: the theme system takes no platform branch —
`shared/theme.ts`, `shared/preference.ts`, `packages/ui` and the Appearance page carry
no platform test, and their one platform-dependent value is `--font-brand`'s stack
(`theme.css:54`), which the font check above already reads; `fs.watch` is called without
`recursive`, the one option whose behaviour differs (§6); and `corner-shape` is a
property of the Chromium inside `electron` 43.4.0,
one engine on all three platforms, whose binary carries the strings `corner-shape` and
`superellipse`. The frame is the one part that does branch —
`main/index.ts:97, 192, 454, 537` and `TitleBar.tsx:129-130` — so the macOS reading is a
reading of the title bar and of nothing else.

**Simon reads the rest on the real machine later.** On the Mac: the same devtools
`CSS.supports` call, the computed `--font-app` and `--font-brand`, the two watchers on
APFS, Cupertino worn for a full session, and the title bar with the system's own window
controls in place of the four caption glyphs — `--capt` does nothing there, so the check
is that the bar still reads correctly. On a Linux machine of his own: Cupertino worn
once more outside the guest, where a compositor rather than a software renderer draws
the glass and the shadows. Anything that reads wrong is a fix in the slice that owns it,
not a re-run of this one.

_2026-09-09:_ The Linux reading ran under WSL2's Ubuntu 24.04 with WSLg, not in
a Hyper-V guest — Hyper-V is not installed on this machine and enabling it needs
an administrator and a reboot — through the AppImage plan 10 slice 12 builds,
driven over the client's own devtools port. The filesystem is `ext4` and neither
NTFS nor Dropbox, which is what this reading needed a guest for; what WSLg cannot
give is a compositor, since its GPU process does not start and everything is
drawn in software.

_2026-09-09:_ `CSS.supports('corner-shape', 'superellipse(1.1)')` is **true**, and
so is `CSS.supports('corner-shape: squircle')`, on Chromium 150 inside
`electron` 43.4.0. The corners are the same property on Linux as on Windows.

_2026-09-09:_ The computed `--font-app` is Inter: the stack's first family is
`'Inter Variable'` and `document.fonts.check('16px "Inter Variable"')` answers
true, off the vendored file in the packaged `resources/fonts`. The computed
`--font-brand` is the stack this plan keeps, and **no member of it is a Linux
face**: `-apple-system` and `BlinkMacSystemFont` are macOS names, and what
answers is fontconfig's substitution for Helvetica and Arial — DejaVu Sans on a
bare rootfs, Liberation Sans on a desktop that carries `fonts-liberation`, which
is metric-compatible with the Arial the lockup already wears on Windows. That is
this plan's own decision read on a third platform, so nothing is fixed.

_2026-09-09:_ Both watchers behave. A folder copied into `<shared>/themes`
reached the renderer 257 ms later and listed with no problems and no restart; an
edit to the worn theme's `theme.css` reached it 98 ms after the write. The
second watcher follows the **worn** theme alone — `watchWorn` watches
`join(themesDir, folder)` — so an edit inside a folder nobody wears is silent,
which is the design and not a miss.

_2026-09-09:_ Cupertino worn for the session reads as it does on Windows: the
same pill selection rings, the same tile shadows and section rules, the same
glass over the sidebar, and the press plate under **Themes folder**. The Linux
captures sit beside phase 10's Windows ones under
`hs-verify/slices/p12/10-12/`.

---

## Open questions for Simon

**None.** The focus ring and the ported theme's name were the two this plan carried, and
both are decided on 2026-09-06: the shell gets one `--focus` token and one base
`:focus-visible` rule in slice 4 (§4), and the bundled port keeps the name Cupertino and
credits its author on its tile (§11). The three level marks, an app's own icon and the
macOS and Linux reading are decided in §7 and slice 14 the same day. Every slice above is
tagged `[agent]`.

---

## What the older documents say that this plan supersedes

These sentences stand in the three older documents and this plan makes them false. They
are listed, not amended: the launch plan is approved and both documents are archived
under `docs/archive/`, dated 2026-09-06, while `docs/SOMEDAY.md` stays live.

**`docs/archive/DESKTOP.md:143-146` (§1, D14. Appearance).**

> Full themes — the kind that changes radius, shadows, icons, glass, everything — are
> undecided and stay in `SOMEDAY.md`; the page carries no control for them.

A theme is decided here (§1–§7), one ships in the box (§11), and the Appearance page
carries a Theme section above the colourway grid (§8).

**`docs/archive/DESKTOP.md:139-141` (§1, D14).** The folder is "`manifest.json { name }`,
`light.css` and `dark.css`", all three required. §1 makes every file optional but the
manifest, reads the kind of a folder from the files present, and gives the manifest an
optional `author`.

**`docs/archive/DESKTOP.md:571-572`.**

> A colourway only recolours: no radius, no spacing, no layout. A full theme editor over
> the whole palette is part of the undecided theme system.

The first sentence stands. The second is false twice: there is no in-app theme editor,
decided (§8), and radius, depth, material, type and motion are the theme's (§4).

**`docs/archive/DESKTOP.md:306` (Slice 6).** "A theme brings its icons and fonts by dropping such
folders in on install." A theme's `icons/` and `fonts/` subfolders are read where they
lie; nothing is copied into `<shared>/icons` or `<shared>/fonts` (§1).

**`docs/archive/DESKTOP.md:493-494` (Keybindings, the recorder).** "the shell's own focus
vocabulary, `theme.css:575-578`; there is no gold focus ring in the shell". Slice 4 gives
the shell a ring — one `--focus` token and one base `:focus-visible` rule (§4) — in the
colourway's accent, and the recorder's pill keeps the outline it draws itself. The
pointer is stale as well: `theme.css:575-578` is now the spinner keyframes.

**`docs/archive/DESKTOP.md:614`.** "The transcript's marks come from Lucide (ISC) through
`ChatIcon` in `packages/ui/src/chat-icons.tsx`, 16 px at a 1.8 stroke". They come from
Remix Icon's line variants through the same component, they are replaceable by a set,
and `lucide-react` is a dependency of no package (§7).

**`docs/archive/DESKTOP.md` Slice 2's drop-in role list of 60 names.** It is 76 — this
plan's fifteen and 07-7's one (§7). Its
neighbouring sentence at `:270` — "The transcript's tool marks are not in it" — stays
true: the two vocabularies remain separate, by decision rather than by accident.

**`docs/archive/DESKTOP.md:972-973` (§4, Not built).** The rows "Full themes (radius, shadows,
icons, glass, everything) and a theme editor" and "Contrast, density, window materials"
name what is built here: the theme, its `--blur-*` and `--grain*` materials, and the
decision against an editor. Contrast and density controls are the only part still unbuilt.

**`docs/SOMEDAY.md:112-125` (Themes).** Its trigger — "the app contract shipping — the
class names must be documented before it" — has fired: `packages/ui/CLASSES.md` exists
and Slice 3 shipped. Five statements inside it are false: "~150 tokens for a credible
rebrand (Hearthscale has 55 today)" — 70 are declared today and the vocabulary here is
113; "an explicit `@layer` cascade (base → components → theme → snippets)" — four
layers, and the last is `hs.guard` (§3); "theme settings declared in the manifest" and
"a snippets folder" — both deferred here, each with a trigger; "vendored fonts
(`theme.css` still imports JetBrains Mono from Google Fonts)" — the four faces are
already vendored under `packages/ui/src/fonts/` (F6); and "the shell pushes the theme
string into every app realm" — a realm receives `data-theme` and nothing else (§12).
Two of its sentences stay true and this plan keeps them: themes are client-local files
of which only the selection follows the user, and a theme cannot change the app icon,
the app name or the native menus.

**`docs/SOMEDAY.md`, Avatar presets and colorways.** Unchanged: §5 restates the
prohibition rather than firing it.

**`docs/archive/PLATFORM.md` — nothing.** §12's Design paragraph and its avatar-rig sentence
("no theme, app or client patches it; presets and colorways are spec JSON only",
`docs/archive/PLATFORM.md:1918`) stand as written.

Two documents outside the three change with the work rather than being superseded:
`.design-sync/conventions.md`, whose token tables, corner rule and inline-declaration
rule are slice 13's, and `AGENTS.md`, whose `examples/theme-example/` pointer goes in
slice 1 and whose icon rule loses its undeclared exception in slice 2.

---

## Deferred

| Left out                                                                                                     | Trigger that brings it back                                                                                       |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Theme-declared settings (the Style Settings idea)                                                            | a theme wants two variants and would otherwise ship twice                                                         |
| A snippets folder and a cascade layer of its own between `hs.colourway` and `hs.guard`                       | a user asks to change one thing and a whole theme is the wrong unit                                               |
| A theme gallery, submission and in-app install                                                               | a theme written outside the project exists                                                                        |
| A theme's CSS reaching an app realm                                                                          | the first app with its own main view ships                                                                        |
| An app supplying a transcript mark as a drawing rather than naming a role                                    | the transcript is rendered in a document that does not hold the platform token                                    |
| `preview.png` gallery images                                                                                 | the gallery                                                                                                       |
| Merging the `.hs-app` and `.hs-shell` token vocabularies (`--bg` and `--line` mean different things in each) | a landing design pass, which no plan in this set owns; if the landing ships unchanged at launch, this never fires |
| Icon size and stroke tokens                                                                                  | an icon set whose marks read wrong at 16px                                                                        |
| Contrast and density **controls** (the user-facing sliders)                                                  | the accessibility pass                                                                                            |
| Interface size as a token scale instead of page zoom                                                         | a realm that must not scale with the shell                                                                        |
| An in-app theme editor                                                                                       | never — a theme is a folder a person writes                                                                       |
| Restyling the landing through a theme                                                                        | a landing design pass, which no plan in this set owns; the theme tokens are shell-scoped                          |
