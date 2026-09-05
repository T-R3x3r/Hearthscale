# External research — Cupertino's values, and the port plan 09 would have to make

**Topic:** `ext-cupertino-values`. Every concrete value in the Obsidian theme
**Cupertino** (`aaaaalexis/obsidian-cupertino`), the licence that governs copying them,
and the map from each value group onto the 39-token vocabulary that
`09-design-system-themes-appearance.md` §4 defines.
**Date:** 2026-09-05. **Method:** the theme's own source at version **3.2.12**
(commit `080cea8`, pushed 2026-07-31), read file by file — `manifest.json`,
`LICENSE.txt`, `src/theme.scss` and every file it `@use`s that the desktop Cupertino
look reaches, plus the compiled `theme.css` for counts. Local reads of
`packages/ui/src/theme.css`, `packages/ui/CLASSES.md`, `apps/desktop/src/shared/palette.ts`,
`apps/desktop/src/main/index.ts` and `.design-sync/conventions.md` for the Hearthscale
side.
**Verified vs inferred:** every value below is quoted from the named file and line in
the theme's source at that commit. Anything marked *(inferred)* is my reading, not the
source's words. Sibling digest: `ext-themes.md` §1, which established the manifest, the
file list and the adaptive-mode structure; this digest goes down to the numbers and
corrects §1 in two places (§4.4 and §3 below).

---

## 1. The decision this digest serves, and what it moves

On **2026-09-05** Simon decided that Hearthscale's proof theme **replicates Cupertino
and copies its values**. Plan 09 was written against the opposite answer, so three
things in it are superseded and one is confirmed:

| Plan 09 today | After the decision |
| --- | --- |
| "What we copy, and from whom" (`09:215`): from Cupertino we take **"the property list only"** and "author our own numbers, so no MIT notice needs to travel". | We take the numbers. **The MIT notice travels** — §2 below. The row is rewritten in the slice that lands the theme. |
| §11 (`09:764-817`): the proof theme is **Porcelain**, and "its values are ours". | The proof theme is a port. Its name is the last open part of Q78 — see the open questions. |
| Q78 (`09:1317-1325`, `OPEN-QUESTIONS.md:1321`): "How far does Porcelain go, and what is it called?", recommending a look "near enough to the ask's benchmark to prove the system **without copying anyone's values**". | Half answered. "How far" is fixed for values; **how far beyond values** — selector work, density, icons — is still a decision, and §6 below is the list it is made from. |
| §11: the theme is the completeness test — if it cannot express the look, the vocabulary is wrong and grows before launch. | **Unchanged, and now much sharper.** A port cannot quietly trim its ambition to fit the tokens. §6 counts fourteen places where it does not fit. |

The rename touches `09-design-system-themes-appearance.md:253, 273-274, 352-354, 455,
722, 764-817, 1006, 1170-1194, 1245, 1317-1325, 1541, 1566`,
`OPEN-QUESTIONS.md:1321-1334` and `README.md:331, 347, 568, 973`. That is a mechanical
pass inside the slice, not a change of its own.

---

## 2. Licence: MIT, and what copying requires

`LICENSE.txt` at the repository root is the unmodified MIT licence, `Copyright (c) 2025
aaaaalexis`. The GitHub API reports `spdx_id: MIT`. `manifest.json` names
`"author": "Alexis C"`, `"authorUrl": "https://github.com/aaaaalexis"`,
`"version": "3.2.12"`, `"minAppVersion": "1.13.4"`.

**Copying the values is permitted** — commercially, in a closed product, modified — with
one condition, which is the whole of the licence's obligation:

> "The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software."

A folder of ported CSS is a substantial portion of the work, so it **ships with
Cupertino's copyright line and the MIT permission text beside it**. The smallest form
that satisfies this is a `LICENSE.txt` inside the theme's own folder carrying the notice
verbatim, plus the author named in the theme's `manifest.json` — which the format
already has fields for (`09:253`; `ext-themes.md` §5.1 lists `author` and `authorUrl`).
No source disclosure, no share-alike, no in-application credit is required. MIT grants no
trademark rights, which bears on the **name**, not on the values.

**A gap this exposes.** `git ls-files` finds **no licence file of any kind** in this
repository. The four JetBrains Mono faces in `packages/ui/src/fonts/` ship under SIL OFL
1.1 and every Remix Icon glyph under Apache-2.0; both licences also require their notices
to travel, and neither notice is present. Copying Cupertino does not create that problem,
but it makes the first notice that *must* exist land in a repository with nowhere to put
it. Legal is an open area (`AGENTS.md`, "What is decided"), so this digest states the
obligation and does not invent the policy — see the open questions.

---

## 3. What to read: one element set out of four

Cupertino is four themes in one file. `src/theme.scss` `@use`s 47 partials, and the sets
under `src/elements/` are chosen by a platform body class: Cupertino for
`body:is(.mod-macos, .adaptive-mode-off)`, Fluent for `.mod-windows`, Adwaita or Material
for `.mod-linux`. The compiled `theme.css` is 322,772 bytes because of that.

**A Hearthscale port reads exactly one branch: `.adaptive-mode-off`** — the branch a
Cupertino user selects to wear the macOS look on every platform, which is the only thing
a Hearthscale theme called "Cupertino" can mean, because the Hearthscale shell has no OS
class on its root (`window.hearthscale.platform` is JavaScript only,
`TitleBar.tsx:129-130`; nothing writes it into the DOM). The files that branch needs:

```
src/app/root.scss                     the base tokens: motion, shadows, icons, corner shape
src/color-schemes/cupertino.scss      the light and dark colours
src/elements/baseline.scss            the radius ladder and the input ring
src/elements/cupertino.scss           the macOS element set: blur, shadows, controls
src/elements/cupertino-dialog.scss    menus, modals, notices, tooltips, drag ghost
src/elements/cupertino-settings.scss  the settings page
src/elements/cupertino-prompt.scss    the command palette
src/app/{icons,tabs,sidedock,dialog,prompt,settings,status-bar,empty-state}.scss
src/layouts/{cupertino,macos}.scss    the window, sidedock margins, unfocused dimming
src/editor/editor.scss                the prose tokens (tags, checkboxes, media)
src/app/style-settings.scss           the user knobs
```

`src/elements/{fluent,material,adwaita}.scss`, `src/color-schemes/{adwaita,material}.scss`,
`src/app/mobile.scss`, `src/elements/cupertino-mobile.scss`, `src/layouts/{classic,fusion}.scss`
and the twelve `src/features/*.scss` are **not** part of the port: three are other
platforms' looks, two are phone and tablet, and the features are opt-in extras behind
body classes Hearthscale has no equivalent of.

**No JavaScript, no remote asset.** `grep` finds zero `url(http…)` in the compiled
`theme.css`. There are two `@font-face` rules (`src/elements/material.scss:2-13`), both
`src: local(…)` only and both in the Android set — no font file is bundled or fetched.
This corrects `ext-themes.md` §1's "No `@font-face`": there are two, the substantive
claim holds, and both fall outside the port.

**177 `!important`** in `src/`, 178 in the compiled file. Cupertino uses them against
Obsidian's own guideline. A Hearthscale port cannot: plan 09 §6's load-time lint rejects
`!important` outright, and the four-layer cascade (`@layer hs.base, hs.theme, hs.colourway,
hs.guard`, `09:369`) makes them unnecessary. Every one of them exists to beat an Obsidian
rule the port does not have.

---

## 4. The values

### 4.1 Colour

Two blocks, both in `src/color-schemes/cupertino.scss`, scoped
`body:is(.mod-macos, .adaptive-mode-off).theme-{light,dark}:not(.is-mobile)`. The header
comment cites `https://developer.apple.com/design/human-interface-guidelines/color`.

**Light** (`:16-28`):

| Role | Value |
| --- | --- |
| `--background-primary` | `#fff` |
| `--background-primary-alt` | `color-mix(in srgb, var(--background-primary), black 3%)` |
| `--background-secondary` | `color-mix(in srgb, var(--background-primary), black 5%)` |
| `--background-secondary-alt` | `color-mix(in srgb, var(--background-primary), black 8%)` |
| `--interactive-normal`, `--interactive-hover` | `hsl(0 0% 0% / 5%)` — **both the same** |
| `--text-normal` / `--text-muted` / `--text-faint` | `#262626` / `#737373` / `#bfbfbf` (the comments give them as 85% / 55% / 25% black) |

**Dark** (`:53-65`):

| Role | Value |
| --- | --- |
| `--background-primary` | `#1e1e1e` |
| `--background-primary-alt`, `-secondary`, `-secondary-alt` | `color-mix(in srgb, var(--background-primary), white 3% / 5% / 8%)` |
| `--interactive-normal`, `--interactive-hover` | `hsl(0 0% 100% / 5%)` — both the same |
| `--text-normal` / `--text-muted` / `--text-faint` | `#dddddd` / `#9a9a9a` / `#565656` |

**The eight semantic colours**, the Apple system palette, as RGB triplets (`:6-14`
light, `:43-51` dark):

| | red | orange | yellow | green | cyan | blue | purple | pink |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| light | `255,56,60` | `255,141,40` | `255,204,0` | `52,199,89` | `0,192,232` | `0,136,255` | `203,48,224` | `255,45,85` |
| dark | `255,66,69` | `255,146,48` | `255,214,0` | `48,209,88` | `60,211,254` | `0,145,255` | `107,52,242` | `255,55,95` |

`src/app/root.scss:47-54` lifts each into `--color-red` … `--color-pink` as
`rgb(var(--color-*-rgb))`.

**Cupertino sets no accent.** There is no `--accent-h/s/l` and no `--color-accent`
anywhere in the source; every accented surface reads Obsidian's `--interactive-accent` /
`--color-accent`, which is **the user's own accent from Obsidian's settings**. The Apple
blue appears only as `--color-blue`. This is the most important structural fact for the
port: Cupertino is a shape-and-material theme that leaves colour identity to the user,
which is exactly the split plan 09 draws between a theme and a colourway (`09:246-321`).

Two more: `--background-modifier-cover: rgba(0, 0, 0, 0.35)` (`root.scss:56`, the modal
scrim) and a full One-Light / One-Dark code palette of ten tokens per scheme
(`root.scss:71-80` light — `--code-normal: #383a42`, `--code-keyword: #e45749`,
`--code-string: #0d97b3`; `:94-103` dark — `#abb2bf`, `#e16d76`, `#58b6c2`).

### 4.2 Radius, and the corner shape

The ladder is one multiplied scale (`src/elements/baseline.scss:4-17`):

```scss
--radius-modifier: 1;
--radius-s:  calc( 8px * var(--radius-modifier));
--radius-m:  calc(12px * var(--radius-modifier));
--radius-l:  calc(20px * var(--radius-modifier));
--radius-xl: calc(28px * var(--radius-modifier));
--input-radius: var(--radius-s) !important;
--search-input-radius: var(--input-radius) !important;
--clickable-icon-radius: var(--radius-s) !important;
--button-radius: calc(8px * var(--radius-modifier));
```

`src/elements/cupertino.scss:13-15` overrides two for the macOS set:
`--clickable-icon-radius: 100vh !important` (**pill** icon buttons) and
`--button-radius: var(--input-radius)` (8px).

Every radius in the port, by surface:

| Surface | Radius | Source |
| --- | --- | --- |
| controls, buttons, inputs, search inputs | `8px` (`--radius-s`) | `baseline.scss:6, 11-12, 17` |
| icon buttons | `100vh` — a pill | `elements/cupertino.scss:13` |
| search input in a side panel or the settings header | `100vh`, no border, on `--background-modifier-hover` | `elements/cupertino.scss:233-244` |
| tabs | `--radius-s`, with `--tab-curve: calc(var(--tab-radius) + 4px)` | `app/tabs.scss:5-7` |
| cards, notices, drag ghost, settings item groups | `--radius-m` (12px) | `elements/cupertino-dialog.scss:219, 276`, `app/settings.scss:4` |
| the window and the floating sidedock | `--radius-window: 8px` | `layouts/cupertino.scss:2`, `layouts/macos.scss:72` |
| modals, tooltips | `--radius-l` (20px) | `app/dialog.scss:179`, `elements/cupertino-dialog.scss:236` |
| the command palette | `--radius-xl` (28px) | `elements/cupertino-prompt.scss:49` |
| the settings sidebar plate | `max(calc(var(--modal-radius) - 8px), var(--radius-s))` | `layouts/macos.scss:99` |
| a menu item inside a menu | `calc(var(--menu-radius) - var(--menu-padding))`, `--menu-padding: 4px` | `app/dialog.scss:17, 37` |
| modal buttons, the status bar | `100vh` | `elements/cupertino-dialog.scss:170`, `app/status-bar.scss:37` |
| the settings nav icon plate | `6px` | `elements/cupertino-settings.scss:13` |
| tags | `--tag-radius: 8px` | `editor/editor.scss:38` |
| checkboxes | `--checkbox-radius: 100px` | `editor/editor.scss:32` |
| media | `--media-radius: var(--radius-s)` | `editor/editor.scss:30` |
| the vault profile row | `--vault-profile-radius: var(--radius-s)` | `app/sidedock.scss:11` |

**The corner shape.** `src/app/root.scss:23` sets `--corner-shape: superellipse(1.1)` on
`body, .theme-light, .theme-dark`. Obsidian's own stylesheet consumes it on most
surfaces; Cupertino applies it explicitly at nine more sites — blockquotes, callouts,
four editor surfaces, tables, the floating sidedock, a layout pane
(`editor/blockquote.scss:12`, `editor/callout.scss:10`, `editor/editor.scss:124, 127,
170, 250`, `editor/table.scss:36`, `layouts/macos.scss:71`, `layouts/fusion.scss:57`) and
passes it to the search input as `--search-input-corner-shape` (`baseline.scss:13`). One
surface opts **out**: `.clickable-icon { corner-shape: round }` (`baseline.scss:57`),
because a superellipse pill reads as a mistake.

`superellipse(1.1)` is the continuous corner — the squircle. It is the cheapest single
signal of the Apple look and it costs one declaration per surface.

### 4.3 Border: the hairline that is not a border

Cupertino does **not** thin the border width on desktop. `--border-width` keeps
Obsidian's `1px`; only the phone and tablet set drop it to `0.5px`
(`app/mobile.scss:29-30`, outside the port). The hairline effect comes from the colour,
and from drawing borders as shadows:

```scss
// src/elements/cupertino.scss:19-21
--background-modifier-border: rgba(var(--mono-rgb-100), 0.075);
--background-modifier-border-hover: var(--background-modifier-border);  // no hover change
--background-modifier-border-focus: hsla(var(--interactive-accent-hsl), 0.5);
```

```scss
// src/elements/baseline.scss:21-22 — the ring idiom
--input-shadow:       inset 0 0 0 var(--input-border-width) var(--background-modifier-border);
--input-shadow-hover: inset 0 0 0 var(--input-border-width) var(--background-modifier-border-hover);
```

…and the macOS set then **turns even that off**: `--input-shadow: none;
--input-shadow-hover: none` (`elements/cupertino.scss:6-7`). Inputs in the Cupertino look
have no outline at all; they are a 5%-black fill (`--background-modifier-form-field:
var(--interactive-normal)`, `baseline.scss:15`) on a white ground.

Two more hairlines: `--divider-color: color-mix(in srgb, var(--background-secondary),
black 7.5%)` light and `white 7.5%` dark (`elements/cupertino.scss:59, 73`), and
`--shadow-surface: 0 0 0 1px var(--background-modifier-hover)` (`layouts/macos.scss:3`) —
a hairline drawn as a **zero-blur spread shadow**, which is how the window edge is
painted without taking layout space. `--tab-outline-width: 0px` (`app/tabs.scss:9`),
raised back to `1px` for the macOS window (`layouts/macos.scss:4`).

### 4.4 Depth: three shadows, built from three parts

`src/app/root.scss:25-27` declares a base set:

```scss
--shadow-s: rgba(0,0,0,0.08) 0px 12px 24px -4px, rgba(0,0,0,0.04) 0px 8px 16px -4px;
--shadow-l: 0 14px 62px #00000040;
--shadow-tactile: rgba(0,0,0,0.04) 0px 2px 8px -2px, rgba(var(--mono-rgb-100),0.04) 0px 2px 4px -2px;
```

**`src/elements/cupertino.scss:58-85` then replaces `--shadow-s` and `--shadow-l`
entirely for the macOS set, per scheme, and adds `--shadow-xs`.** This corrects
`ext-themes.md` §1, whose shadow row quotes the `root.scss` values: those are the
*fallback* set the Fluent and Adwaita branches wear. The Cupertino values are these, and
each is composed from three named parts:

**Light** (`:58-70`):

```scss
--shadow-base:    inset 1px 1px 2px rgba(255,255,255,0.5),
                  inset -1px -1px 2px rgba(255,255,255,0.5),
                  inset 0 4px 16px rgba(255,255,255,0.025);
--shadow-edges:   0 0 1px rgba(0,0,0,0.4);
--shadow-surface: 0 0 1px rgba(0,0,0,0.4),
                  inset 0 0 1px 1px rgba(255,255,255,0.8),
                  0 4px 24px rgba(0,0,0,0.075);

--shadow-xs: var(--shadow-base), inset 0 -8px 48px rgba(0,0,0,0.02),
             0 0 8px rgba(0,0,0,0.025), 0 4px 24px rgba(0,0,0,0.075);
--shadow-s:  var(--shadow-base), inset 0 0 1px 1px white,
             var(--shadow-edges), 0 8px 16px rgba(0,0,0,0.2);
--shadow-l:  var(--shadow-edges), inset 0 0 1px 1px white,
             0 16px 64px rgba(0,0,0,0.15);
```

**Dark** (`:72-85`):

```scss
--shadow-base:    inset 1px 1.5px 1px -1px rgba(255,255,255,0.2),
                  inset -1px -1.5px 1px -1px rgba(255,255,255,0.15),
                  inset 0 4px 16px rgba(255,255,255,0.025);
--shadow-edges:   0 0 1px rgba(255,255,255,0.3);
--shadow-surface: 0 0 1px rgba(255,255,255,0.5), 0 0 1px rgba(0,0,0,0.4),
                  0 8px 16px rgba(0,0,0,0.2);

--shadow-xs: var(--shadow-base), 0 4px 8px rgba(0,0,0,0.1);
--shadow-s:  var(--shadow-edges), 0 0 1px rgba(255,255,255,0.5),
             0 0 1px rgba(0,0,0,0.4), 0 8px 16px rgba(0,0,0,0.2);
--shadow-l:  var(--shadow-edges), 0 0 1px rgba(255,255,255,0.5),
             0 0 1px rgba(0,0,0,0.7), 0 16px 64px rgba(0,0,0,0.3);
```

Read that carefully, because it is the mechanism behind the look. `--shadow-base` is not
a drop shadow at all: it is a **bevel** — a white inner top-left highlight and a white
inner bottom-right highlight, the way a physical key cap catches light. Every raised
object wears it, and the drop shadow is a separate, much softer layer. Light and dark are
not one shadow at two opacities; they are two different constructions.

**Where each lands:**

| Surface | Shadow |
| --- | --- |
| a hovered icon button, an active side tab, the mode-switcher button | `--shadow-xs` plus `background-color: var(--raised-background)` (`elements/cupertino.scss:103-109, 278, 354`) |
| the status bar on hover | `--shadow-s` (`app/status-bar.scss:61`) |
| the floating sidedock | `--shadow-s` (`layouts/cupertino.scss:21`) |
| a notice, the drag ghost | `--shadow-l` (`elements/cupertino-dialog.scss:244, 273`) |
| the window, the settings sidebar plate | `--shadow-surface`, plus `--shadow-sidedock-spread: -32px 0 0 32px var(--background-primary)` (`layouts/macos.scss:2-3, 74, 99-102`) |
| the toggle thumb, the slider thumb | `0 1px 4px rgba(0,0,0,0.075), 0 1px 16px rgba(0,0,0,0.1)` (`elements/cupertino.scss:133-135, 177-179`) |
| a pressed toggle or slider thumb | `inset ±1px ±1px 2px -2px rgba(var(--mono-rgb-100),1), var(--shadow-xs)` (`:139-142, 189-192`) |
| the settings nav icon plate | `inset ±0.5px ±0.5px 0.5px rgba(255,255,255,0.25), 0 0 2px rgba(0,0,0,0.25), 0 1px 4px rgba(0,0,0,0.15)` (`elements/cupertino-settings.scss:8-12`) |
| the tooltip | no box-shadow — `filter: drop-shadow(0 0 16px var(--background-modifier-box-shadow))` (`elements/cupertino-dialog.scss:233-235`) |

`--raised-background` is referenced six times and **defined nowhere in the theme**: it is
Obsidian's own token for the raised-plate fill. A port supplies its own.

### 4.5 Material: blur, translucency, texture

```scss
// src/elements/cupertino.scss:9-11
--blur-s: blur(2px) saturate(1.5) brightness(1.025);
--blur-m: blur(4px) saturate(1.5) brightness(1.025);
--blur-l: blur(8px) saturate(1.5) brightness(1.025);
```

Three blur radii — **2, 4, 8px** — with a constant `saturate(1.5) brightness(1.025)`.
That saturation-and-lift pair is the vibrancy recipe; the blur radius itself is tiny,
because the opacity does the work:

```scss
// src/elements/cupertino.scss:61, 75
--blur-background: rgba(255,255,255,0.5);    // light
--blur-background: rgba(255,255,255,0.075);  // dark
```

Applied per surface (`src/elements/cupertino-dialog.scss:1-25`):

| Surface | Filter | Background |
| --- | --- | --- |
| the command palette, modals | `var(--blur-l)` | `--modal-background: hsl(from var(--background-secondary) h s l / 75%)` |
| menus, suggestions, popovers | `var(--blur-m)` | `--menu-background: var(--blur-background)` |
| editor tooltips, notices | `var(--blur-s)` | `var(--blur-background)` |
| the floating sidedock | `var(--blur-m)` | `var(--modal-background)` (`layouts/cupertino.scss:23-24`) |

**Translucency is a state, not a value.** `--translucent-light-opacity: 0%` and
`--translucent-dark-opacity: 0%` (`root.scss:44-45`) drive
`--workspace-background-translucent: rgb(from var(--background-secondary) r g b /
var(--translucent-*-opacity))` (`root.scss:60, 83`). When the OS itself composites the
window — the `is-translucent` class the companion "Pseudo Mica" plugin sets — the theme
**removes all its own blur** so the two do not stack:

```scss
// src/app/root.scss:142-149
.is-translucent { --blur-s: none !important; --blur-m: none !important; --blur-l: none !important;
                  --divider-color: var(--background-modifier-border) !important;
                  --tab-outline-color: var(--background-modifier-border); }
```

…the modal falls back to an opaque `--background-primary`
(`elements/cupertino-dialog.scss:6-8`), and the sidedock goes to `rgba(from
var(--background-primary) r g b / 50%)` (`layouts/macos.scss:60-62`).

**Texture: none.** No noise, no grain, no image. The only gradients in the port's files
are the status bar's `radial-gradient(farthest-side at right bottom,
var(--background-primary), hsl(from var(--mono-0) h s l / 0))` (`app/status-bar.scss:19`),
the settings nav icon plate's two-stop `linear-gradient` in OKLCH
(`elements/cupertino-settings.scss:14-17`), and an optional 2% accent tint on the sidebar
behind a user toggle (`features/colorful-frame.scss:4, 7`). The empty state is a masked
data-URL SVG leaf drawn in `--background-modifier-hover` at 80px
(`app/empty-state.scss:16-18`).

### 4.6 Motion: one curve, four durations, five keyframes

```scss
// src/app/root.scss:29-34
--anim-speed-modifier: 1;
--anim-motion-baseline: cubic-bezier(0.32, 0.72, 0, 1);
--anim-duration-superfast: calc( 80ms * var(--anim-speed-modifier));
--anim-duration-fast:      calc(160ms * var(--anim-speed-modifier));
--anim-duration-moderate:  calc(320ms * var(--anim-speed-modifier));
--anim-duration-slow:      calc(480ms * var(--anim-speed-modifier));
```

`cubic-bezier(0.32, 0.72, 0, 1)` is the whole personality: it leaves fast and lands with
a long, flat settle — the spring-like ease Apple's transitions read as. **320ms is the
default**, not 160ms; nearly every `transition` in the source is
`var(--anim-duration-moderate) var(--anim-motion-baseline)`, applied to *all* properties
rather than a named list. `--anim-duration-fast` (160ms) is reserved for
`background-color`, so hover colour lands ahead of geometry (`elements/baseline.scss:46-49`,
`app/sidedock.scss:159-162`).

The keyframes, all `forwards`, all at `moderate` on the baseline curve:

| Name | From | Where |
| --- | --- | --- |
| `menuIn` | `opacity: 0; transform: translateY(-8px)` | menus and suggestions (`app/dialog.scss:2-7, 42`) — **switched off again in the Cupertino set** (`elements/cupertino-dialog.scss:32`), which shows menus with no motion at all |
| `modalIn` | `opacity: 0; transform: scale(0.975)` | modals and the palette (`app/dialog.scss:160-171`) |
| `modalInCupertino` | `opacity: 1; filter: none; transform: scale(0.99)` | the macOS set's own, opacity-free modal entry (`elements/cupertino-dialog.scss:152-161`) |
| `workspaceLeafIn` | `opacity: 0; transform: scale(0.95)` | a panel appearing (`app/sidedock.scss:22-27, 139`) |
| `bounceInScale` | `scale(1.15); opacity: 0` → 50% `scale(0.99)` | the command palette: it drops *in* from oversize and undershoots past its resting size (`elements/cupertino-prompt.scss:37-48`) |

Entry states also use `@starting-style`: icons appear from `filter: blur(4px); scale:
0.75; opacity: 0` (`app/icons.scss:35-39`), a notice slides in from `translateX(50%)`
with `blur(8px)` (`elements/cupertino-dialog.scss:246-252`) and leaves at `scale(1.1)
blur(8px)` (`:225-229`). Blur is used as a motion material, not only as a surface
material.

Reduced motion is a **user toggle, not a media query**: `body.reduce-motion {
--anim-speed-modifier: 0 !important }` (`root.scss:211-213`), which zeroes every duration
through the `calc()`.

### 4.7 Press and hover

The press behaviour is on the **glyph inside** the control, never on the control
(`src/app/icons.scss:30-57`, all under `body:not(.reduce-motion, .is-mobile)`):

```scss
.clickable-icon:not([aria-disabled="true"]):active svg.svg-icon { scale: 0.75; opacity: 0.75; }
.workspace-tab-header-tab-list .clickable-icon:is(:hover, .has-active-menu) svg.svg-icon { transform: translateY(1px); }
.view-header-nav-buttons .clickable-icon:first-child:hover svg.svg-icon { transform: translateX(-1px); }
.view-header-nav-buttons .clickable-icon:last-child:hover  svg.svg-icon { transform: translateX(1px); }
```

A press is **scale and opacity together** — 0.75 of each. The hover nudge is directional:
the back arrow leans left, the forward arrow leans right, the tab-list chevron leans
down. Every one is 1px.

Elsewhere: the sidebar toggle's inner bar grows to `width: 24%` on hover
(`app/sidedock.scss:32-34`); the slider thumb goes to `scale: 1.2` while held
(`elements/cupertino.scss:138`); the toggle thumb **widens** while held — the iOS squish
— by re-declaring its own geometry inside `:active` (`--toggle-thumb-width: 35.5px` from
`21px`, `--toggle-border-width: -2.5px`, `elements/cupertino.scss:181-194`); the vault
switcher hides itself when its row is not hovered, at `opacity: 0; filter: blur(4px);
transform: scale(0.95)` (`app/sidedock.scss:220-229`).

**The disappearing chrome** is the theme's signature, and it is pure selector work. The
status bar shrinks to a 4px pill at 20% black when it is not hovered, its contents at
`scale(0.9)`, `opacity: 0` and `blur(16px)`, and expands to a 40px pill with `--shadow-s`
and 8px padding on hover (`app/status-bar.scss:29-80`). Side-panel tabs collapse to a 4px
bar with icon and title at `opacity: 0` (`app/tabs.scss:338-350`). Panel action buttons
collapse to `width: 0` with `svg { width: 0; height: 0 }` until the header is hovered
(`app/sidedock.scss:164-194`). The editor title bar hides its own title until hover
(`editor/editor.scss:99-101`). When the window loses focus the ribbon, sidedock and
settings header drop to `opacity: 0.5` (`layouts/macos.scss:6-22`).

### 4.8 Type

```scss
// src/app/root.scss:4-13
--font-interface-theme: "SF Pro";
--font-text-theme: "SF Pro";
--font-ui-modifier: 0px;
--font-ui-smaller: calc(12px + var(--font-ui-modifier));
--font-ui-small:   calc(13px + var(--font-ui-modifier));
--font-ui-medium:  calc(15px + var(--font-ui-modifier));
--font-ui-large:   calc(20px + var(--font-ui-modifier));
--bold-modifier: 300;
```

**Four interface sizes: 12 / 13 / 15 / 20px**, each offset by a user modifier of −8…+8px.
`"SF Pro"` is **named, never bundled** — Apple's licence forbids redistribution, so on a
machine without it the stack falls through to Obsidian's default. `--bold-modifier: 300`
makes "bold" mean `calc(var(--font-weight) + 300)` rather than a fixed weight, so a user
who raises the base weight keeps the same contrast (`app/sidedock.scss:45-46`,
`app/settings.scss:182`).

13px (`--font-ui-small`) is the working size: menus, suggestions, settings nav items,
setting-group headings (`app/dialog.scss:45-49`, `app/settings.scss:3, 53`).

Prose (`src/editor/editor.scss:2-22`): `--line-height-normal: 1.6`, `--p-spacing:
1.75rem` — **overridden to `1rem` for the macOS set** (`elements/cupertino.scss:4`) —
`--heading-spacing: 2em`, `--list-spacing: 0.175em`, headings at `1.5 / 1.25 / 1.125 / 1
/ 1 / 0.875em`, `--file-margins: 32px 32px`, `--tag-padding-x: 8px`, `--tag-padding-y:
4px`, `--tag-weight: var(--font-medium)`, `--code-size: var(--font-smallest)`,
`--indentation-guide-width: 0px` and `--nav-indentation-guide-width: 0px`
(`app/sidedock.scss:3`) — no indent guides anywhere.

One typographic flourish: `font-feature-settings: "ss01" 1, "ss07" 1, "cv07" 1` on both
editor views, behind a user toggle (`editor/editor.scss:46-52`) — SF Pro's alternate
figures and letterforms.

### 4.9 Icons

```scss
// src/app/root.scss:15-16, 36-41, 107-111
--icon-size-modifier: 0px;   --icon-opacity: 1;
--icon-xs: calc(14px + var(--icon-size-modifier));
--icon-s:  calc(16px + …);  --icon-m: calc(16px + …);  --icon-l: calc(16px + …);
--icon-xl: calc(32px + …);
--icon-stroke-modifier: 1;
--icon-xs-stroke-width: calc(2.25px * var(--icon-stroke-modifier));
--icon-s-stroke-width:  calc(2px * …);  --icon-m-stroke-width: calc(2px * …);
--icon-l-stroke-width:  calc(2px * …);  --icon-xl-stroke-width: calc(1.25px * …);
```

Obsidian's icons are Lucide strokes, so the theme retunes stroke as well as size:
**flatter to 16px across xs–l** (Obsidian's own ladder is 14/16/18/18/32) and **heavier
strokes** (2.25px at 14px, 2px through the middle), so a small glyph reads as solid
rather than wiry. `--icon-opacity: 1` removes Obsidian's default dimming.

Three things beyond tokens. **Path surgery**: four Lucide glyphs are edited in place by
matching the `d` attribute — the folder's front lip and the arrows' shafts are hidden and
the arrowheads shifted 2px towards the centre, turning stroke arrows into chevrons
(`app/icons.scss:2-27`). **Masked replacements**: the window caption glyphs and the search
glyph are replaced by `-webkit-mask-image` data-URL SVGs of Apple's own shapes, with the
source glyph's `path, rect, circle` set to `visibility: hidden` (`app/root.scss:173-202`,
`elements/cupertino-prompt.scss:5-18`). **A frame allowance**: `--frame-right-space:
144px` on non-macOS (`app/root.scss:165`), so the caption cluster gets Apple-sized
targets.

### 4.10 Density and control geometry

This is where the native feel actually comes from, and it is all spacing:

| Token | Value | Source |
| --- | --- | --- |
| `--density-modifier` | `1` — multiplies almost every padding in the theme | `root.scss:43` |
| `--side-padding` | `20px` | `elements/cupertino.scss:2` |
| `--input-height` | `24px` (the baseline set says 32px) | `elements/cupertino.scss:16`, `baseline.scss:2` |
| `--header-height` | `48px`, `52px` on macOS | `app/tabs.scss:2, 19` |
| `--tab-action-width` | `32px`, `40px` in the Cupertino set | `app/tabs.scss:22`, `elements/cupertino.scss:98` |
| `--nav-item-padding` | `calc(8px * var(--density-modifier)) 16px … 32px` | `app/sidedock.scss:2` |
| `--nav-item-children-margin-start` | `calc(20px - var(--nav-indentation-guide-width) / 2)` | `app/sidedock.scss:4` |
| menu / suggestion item | `calc(4px * var(--density-modifier)) 12px`; separator `6px 8px`; suggestion `min-height: 32px` | `elements/cupertino-dialog.scss:38-47` |
| `--menu-padding` | `4px` | `app/dialog.scss:37` |
| ordinary button | `padding: 4px 12px` (the baseline set says `16px`) | `elements/cupertino.scss:88-90`, `baseline.scss:51-54` |
| icon button | `padding: 8px`, `min-width: var(--tab-action-width)` | `baseline.scss:56-60`, `elements/cupertino.scss:100-102` |
| modal button | `min-height: 32px`, `flex: 1`, pill | `elements/cupertino-dialog.scss:167-172` |
| notice | `calc(16px * var(--density-modifier)) var(--side-padding)` | `elements/cupertino-dialog.scss:220` |
| tooltip | `8px 16px`, ink `--text-muted`, `font-weight: var(--font-normal)` | `elements/cupertino-dialog.scss:231-240` |
| settings rows | `--setting-items-padding-x: var(--side-padding)`, `-y: calc(12px * var(--density-modifier))`, group radius `--radius-m` | `elements/cupertino-settings.scss:47-48`, `app/settings.scss:4` |
| settings nav item | `padding: 6px 8px`; the active row is `--interactive-accent` with `--text-on-accent` ink | `elements/cupertino-settings.scss:52-63` |
| toggle | `--toggle-width: 36px`, thumb `21 × 13px`, `--toggle-border-width: 1.5px` | `elements/cupertino.scss:148-155` |
| slider | track `6px`, thumb `20 × 16px`, `--slider-thumb-border-width: 0`, `--slider-thumb-y: -5px` | `elements/cupertino.scss:113-119` |
| the window | `margin: 8px` around the sidedock, `gap: 8px` between splits, `padding-bottom: 8px` on the root | `layouts/macos.scss:73`, `layouts/cupertino.scss:51-58, 74` |
| the palette | `--prompt-input-height: 56px` (64px baseline) | `elements/cupertino-prompt.scss:35`, `app/prompt.scss:2` |

A 24px input beside a 32px one is the difference between "an app" and "a Mac app". None
of it is expressible without spacing tokens.

### 4.11 Scrollbar, focus, frame, status bar

**Scrollbar.** One rule, behind a user class: `body.styled-scrollbars
div:not(:hover)::-webkit-scrollbar-thumb { background-color: transparent }`
(`app/root.scss:206-208`). The thumb is invisible until the pointer is over its
container — Obsidian supplies the geometry, Cupertino only takes the thumb away.

**Focus.** Cupertino adds **no focus ring**. It sets `--background-modifier-border-focus:
hsla(var(--interactive-accent-hsl), 0.5)` (`elements/cupertino.scss:21`) for Obsidian's
own use, and otherwise *removes* focus decoration: `select::focus-visible,
.combobox-button::focus-visible, .dropdown::focus-visible { box-shadow: none }` (`:210-214`)
and `.checkbox-container:focus-within { outline: none }` (`baseline.scss:67-69`).

**Frame.** `--titlebar-background: transparent` and `--titlebar-background-focused:
transparent` (`root.scss:18-19`), with an opaque `--background-secondary` restored only
for the frameless non-translucent case (`root.scss:158-160`); `body.titlebar-text-off
.titlebar-text { display: none }` (`:161-163`).

**Status bar.** Covered in §4.7 — a 4px pill that grows into a 40px floating pill on
hover, centred rather than right-aligned, `border-radius: 100vh`, with a radial gradient
bleeding out of the corner behind it (`app/status-bar.scss:29-95`).

### 4.12 The user knobs

`src/app/style-settings.scss:1-147` is a YAML block inside a CSS comment, read by the
Style Settings plugin (`mgmeyers/obsidian-style-settings`, **GPL-3.0** — the idea is
copyable, the code is not). Fifteen entries: thirteen `class-toggle`s (tinted sidebar,
dynamic colour, disable adaptive mode, disable centred tabs, hover ribbon, hover sidebar,
focus view, disable compact panel actions / sidebar tabs / status bar, disable media
zoom, active line, banner, block width, font variants, quick mode switcher, reduce
contrast change, reduce motion, standard font size, underlined links) and two
`variable-number-slider`s: `font-ui-modifier` (−8…8 px) and `icon-size-modifier` (−4…4 px).

Note what those two are: **the modifiers from §4.8 and §4.9 handed to the user.**
Cupertino's six multipliers — `--radius-modifier`, `--density-modifier`,
`--anim-speed-modifier`, `--font-ui-modifier`, `--icon-size-modifier`,
`--icon-stroke-modifier` — exist so a theme can be tuned along one axis without
re-authoring its values. That pattern is worth more than any single number in this
document.

---

## 5. The map: Cupertino → plan 09's tokens

Plan 09 §4 (`09:431-563`) defines 39 new properties on `.hs-shell`, beside the 70 that
exist today. Reading each Cupertino group against them:

| Cupertino group | Its values | Plan-09 token(s) | Fit |
| --- | --- | --- | --- |
| Backgrounds | `#fff` / 3% / 5% / 8%; `#1e1e1e` / +3% / +5% / +8% | colourway `--bg --win --side --panel --panel2 --card --barbg` | **Expand the `color-mix()`.** `palette.ts:70-75` matches `#hex` and `rgb()/rgba()` only, so `--bg` and `--capt` must be literals or the window frame silently keeps the built-in colour |
| Text ladder | `#262626 / #737373 / #bfbfbf`; `#dddddd / #9a9a9a / #565656` | `--text --mut --dim` | **1:1** |
| Interactive fill | `hsl(0 0% 0% / 5%)`, hover the same | `--hov --act --btnhov` (today `rgba(150,158,175,.13)` / `.19`) | Fits; note Cupertino sets hover **equal to** rest and gets hover feedback from depth instead |
| Semantic colours | 8 per scheme | `--bad --ok --warn` | **3 of 8** — §6.14 |
| Accent | none: the user's | `--accent --accent-grad --accent-ink --accent-shadow` | Fits the split exactly; the port leaves the colourway's accent alone |
| Scrim | `rgba(0,0,0,0.35)` | no token — the confirm scrim is inline | Needs a token or a class rule |
| Radius ladder | 8 / 12 / 20 / 28, plus `100vh` and 6px | `--r-ctl 6 · --r-row 8 · --r-mark 10 · --r-card 12 · --r-round 50% · --r-xs 3` | **No large step.** 20px (modal) and 28px (palette) both collapse into `--r-card` — §6.1 |
| Corner shape | `superellipse(1.1)`; `round` on icon buttons | **no token, by design** (`09:452-460`); the theme writes `corner-shape` on `hs-*` classes | Works where a class hook exists; plan 09 §5 already commits to adding hooks |
| Border colour | `rgba(mono,0.075)`, hover the same, divider `color-mix(…7.5%)` | colourway `--line --line2 --cardb --winb --sline --tipline` | Fits |
| Border width | Obsidian's `1px` kept; input rings switched **off** | `--bw: 1px` | Fits — the port sets rings off by not using `--ring` |
| Hairline as shadow | `--shadow-surface: 0 0 0 1px …` | `--ring: inset 0 0 0 1px var(--cardb)` | **Inset only.** An outset hairline has no token |
| Shadow scale | `--shadow-xs/s/l`, composed from `--shadow-base/edges/surface`, per scheme | `--shadow-pop · --shadow-float · --shadow-modal · --shadow-drag` | Each token holds a multi-layer list, so the *values* fit. The **hover bevel** and the **per-scheme split** do not — §6.2, §6.3 |
| Blur | 2 / 4 / 8px, all `saturate(1.5) brightness(1.025)` | `--blur-surface · --blur-overlay · --blur-sheet` (today 14 / 24 / 36px) | **3:3, exact** |
| Blur tint | `rgba(255,255,255,0.5)` / `0.075` | colourway `--glassrgb --glassa --tiprgb --tipa --panergb --pane` | Fits, in `light.css`/`dark.css` |
| Translucency state | `.is-translucent` kills every blur | nothing — `glass` 40–100 and `--gs` are a user dial, not a window state | **Cannot express** — §6.9 |
| Texture | none | `--grain: 0`, `--fadeL: none` | Fits |
| Motion curve | `cubic-bezier(0.32, 0.72, 0, 1)` | `--ease` | **1:1** |
| Durations | 80 / 160 / 320 / 480ms | `--dur-fast .1s · --dur .15s · --dur-slow .2s` | **3 of 4**, and every Hearthscale default is far shorter — §6.4 |
| Keyframes | five named, plus `@starting-style` | none; class rules under §5's boundary | Possible as selector work; `@starting-style` is not, where the base already sets a transition |
| Press | `scale(0.75)` **and** `opacity: 0.75`, on the glyph | `--press: none` | **Transform only, on the control** — §6.5 |
| Hover nudge | `translateY(1px)`, `translateX(∓1px)`, directional | `--hov-lift: none` | One value, no direction — §6.5 |
| Type sizes | 12 / 13 / 15 / 20, plus a modifier | 13 tokens, `--fs-pip`…`--fs-hero` | **Finer than Cupertino** — a many-to-few map, the easy direction |
| Weights | `--bold-modifier: 300` over a base | `--fw-med 500 · --fw-semi 600 · --fw-strong 620` | Three fixed weights express the result, not the mechanism |
| Font family | `"SF Pro"`, never bundled | the theme's `fonts/manifest.json` with `faces: []` | Fits — `09:812-814` already plans exactly this |
| Font features | `ss01 / ss07 / cv07` | none | Class rule only |
| Icon size | 14 / 16 / 16 / 16 / 32, plus a modifier | **none of the 39** | **Cannot express** — §6.6 |
| Icon stroke | 2.25 / 2 / 2 / 2 / 1.25 | none; Remix glyphs are filled paths | Not applicable, correctly |
| Icon surgery and masks | path hiding, `-webkit-mask-image` | the theme's `icons/` folder of `<role>.svg` | **Better** than Cupertino's approach for the 57 `remix()` roles; **no reach** to the four caption glyphs — §6.7 |
| Density | `--side-padding 20`, `--input-height 24`, menu rows `4px 12px`, `--header-height 48/52`, toggle and slider geometry | **none, by design** (`09:557-559`) | **Cannot express** — §6.8, the decision slice 10 exists to force |
| Multipliers | radius, density, motion, font size, icon size, icon stroke | none | **Cannot express** — §6.10 |
| Scrollbar | thumb transparent until hover | none; a `.hs-scroll` class rule | Selector work, departing from `conventions.md:116-120` |
| Focus | no ring; `--…border-focus` for the app's own use | none, and the shell has no ring to restyle | **Nothing to port onto** — §6.11 |
| Frame | transparent title bar, masked caption glyphs, `--frame-right-space: 144px` | `--capt` colours four hand-drawn glyph components | **Colour only** — §6.7 |
| Disappearing chrome | status bar, side tabs, panel actions, editor title, unfocused dimming | selector work on `hs-*` | Possible, and the largest single body of work — §6.12 |
| User knobs | fifteen Style Settings entries | none; theme settings are deferred | **Cannot express** — §6.13 |

---

## 6. What plan 09's token set cannot express

Fourteen findings, each with what a faithful port needs. Together they answer "how far
does the port go beyond tokens" — the half of Q78 the decision leaves open.

**6.1 There is no radius above 12px.** `--r-card` (12px) covers "cards, the inner window,
popups" (`09:439`). Cupertino runs 8 (window) → 12 (cards, notices) → 20 (modals,
tooltips) → 28 (the command palette), and the step from a card to a sheet is a large part
of why its dialogs read as iOS sheets. **Needs:** a seventh shape token — `--r-sheet`
(20px) — or the theme writing `border-radius` on the confirm, sheet and menu classes,
which works only once the resting radius has moved off the `style` prop, the same
dependency `09:800-805` names for `.hs-glassbtn`.

**6.2 Hover has no depth.** Cupertino's icon buttons do not change colour on hover; they
**rise**: `box-shadow: var(--shadow-xs); background-color: var(--raised-background)`
(`elements/cupertino.scss:103-109`). Plan 09 has `--hov`, `--act` and `--btnhov`, all
colours, and four shadows, all for floating surfaces. **Needs:** one depth token
(`--shadow-raise`, default `none`, applied on `:hover` of shell buttons and rows beside
the existing background change) and one fill token for the raised plate. Both inert until
a theme sets them — the same argument that justifies `--press` and `--hov-lift`.

**6.3 Depth is per-scheme, and the token set is not.** Cupertino's light shadows are
built from **white inner bevels**, its dark shadows from white hairlines and black drops.
They are not one construction at two opacities. Plan 09 §4 says all 39 land "on
`.hs-shell` only" (`09:557`) and puts colour in the colourway files — but a colourway the
user picks separately (`ocean` over the port) replaces colours and **not** shadows, so
the shadows must live in `theme.css` to survive. **Needs:** one sentence in `09:557`
saying `theme.css` may scope any of the 39 under `.hs-shell[data-theme='light']` and
`[data-theme='dark']`. The cascade already allows it; no sentence yet permits it. Without
it the port must choose between a shadow that survives a colourway swap and one that
suits its scheme.

**6.4 One duration is missing, and all three are half Cupertino's.** Hearthscale's
`--dur-fast/--dur/--dur-slow` are 0.1 / 0.15 / 0.2s; Cupertino's are 0.08 / 0.16 / 0.32 /
0.48s. The port simply writes the larger numbers — that is what a theme is for — but
there is no fourth slot for 480ms, which the notice and the reading-view cross-fade use
(`elements/cupertino-dialog.scss:222`, `elements/cupertino.scss:340`). **Needs:** a
fourth token, or the port folding 480ms into `--dur-slow` *(inferred: unnoticeable — both
users of 480ms are exit animations)*.

**6.5 Press is a transform; Cupertino's press is a transform and an opacity, on a
child.** `--press: scale(0.94)` in plan 09's sketch (`09:786`) applies to the control;
Cupertino applies `scale(0.75); opacity: 0.75` to the **glyph inside**, which is why its
buttons feel like they have a pressed core rather than a pressed shell. `--hov-lift` is
likewise one value where Cupertino's nudges are directional. **Needs:** the base CSS to
apply `--press` to `.hs-shell button svg` as well as to the button, plus a companion
token for the pressed opacity — or the port writes both as class rules and the two tokens
go unused, which would itself be a real result for slice 10 to record.

**6.6 There is no icon-size token.** `ext-themes.md` §5.2 proposed `--icon-size`; plan
09's 39 omit it, and `packages/ui/src/shell-icons.tsx:81` fixes `defaultSize = 16` inside
the `remix()` factory. Cupertino moves every icon size and hands the user a slider.
**Needs:** `--icon-size` (16px) read by `remix()`, or an explicit statement that a theme
changes icon *drawing* through `icons/` and never icon *size*.

**6.7 The four caption glyphs are outside every theme mechanism.**
`.design-sync/conventions.md:121-126` decides that the Windows overlay paints no symbols
and that `WinMinGlyph`, `WinMaxGlyph`, `WinRestoreGlyph` and `WinCloseGlyph`
(`packages/ui/src/shell-icons.tsx:297, 335`) are drawn by us on `--capt` → `--text`. They
are plain components, not `remix()` roles, so a theme's `icons/` folder cannot reach
them; only their colour is themeable. Cupertino replaces exactly these four with Apple's
shapes, and it is one of its most legible signals. **Needs:** the four promoted to icon
roles (`caption-min`, `caption-max`, `caption-restore`, `caption-close`) — four lines in
the role list, and the whole frame becomes themeable — or the port keeps Hearthscale's
caption glyphs and says so.

**6.8 Density is the whole finding.** Cupertino's 24px inputs, `4px 12px` menu rows, 20px
side padding, 36px toggle and 6px slider track are not decoration; they *are* the
platform look. Plan 09 ships no spacing, row-height or density token deliberately
(`09:557-559`), and slice 10 says the group `--row-h --pad --gap --ctl-h` lands if the
proof theme cannot do without it (`09:1178-1185`). **A port of Cupertino cannot do
without it.** The decision to copy the values has therefore already decided the deferred
group: it comes forward in slice 10, with today's literals as defaults. What is still
open is its size — four tokens, or the fuller set that control geometry needs (input
height, toggle, slider).

**6.9 The OS-translucency branch has no state to hang on.** `.is-translucent` tells
Cupertino the compositor is already blurring, so it removes its own blur. Hearthscale has
`glass` 40–100 and the derived `--gs`, a user preference, not a window state. **Needs:**
nothing at launch — Hearthscale composites its own glass on every platform — but the port
must not copy the branch, and plan 10's macOS slice should record it as a known
difference rather than discover it.

**6.10 There are no multipliers.** Cupertino's six `*-modifier` variables let one theme
be tuned along one axis without touching its values, and two are surfaced to the user.
Hearthscale's equivalents are `uiSize` (page zoom, `09:756-763`), `chatSize` and `glass`.
**Needs:** nothing for a faithful port — page zoom does what `--font-ui-modifier` does,
more completely — but a `--radius-modifier` inside the port's own `theme.css` is free and
makes its shape one number to tune. Copy it as an idea, not as a token in the shared
vocabulary.

**6.11 There is no focus ring to restyle.** `packages/ui/src/theme.css` has no
`:focus-visible` rule and no ring token; the only focus styling in the shell is
`.hs-url:focus-within` (`:795-798`). Cupertino's focus treatment is subtractive, so a
port has nothing to subtract — but the absence means **a keyboard user has no visible
focus anywhere in the shell**, which no plan in this set owns and which no theme can fix.
Recorded here because the port is the first thing to go looking for it.

**6.12 The disappearing chrome is selector work, and it is most of the theme.** The
status bar, the collapsing side tabs, the collapsing panel actions, the hidden editor
title and the unfocused dimming are none of them tokens, and all of them sit on Obsidian
class names. Plan 09 §5 permits selector work on the `hs-*` names in `CLASSES.md`, so it
is allowed; the question is how much of it the port does, and every one of these changes
*behaviour*, not appearance. **Needs:** a decision, not a token.

**6.13 A theme cannot declare its own settings.** Cupertino's fifteen knobs have no home:
plan 09's manifest carries `name`, `version`, `minAppVersion` and `author` and no
settings block, and `SOMEDAY.md`'s "settings in the manifest" is deferred. **Needs:**
nothing at launch. The port ships its choices already made.

**6.14 Three colour tokens do not hold eight.** `--bad`, `--ok` and `--warn` cannot carry
Apple's eight system colours. Nothing in the product needs orange, cyan, purple or pink
*(inferred: the transcript's tool lines and the grant rows use `--accent`, `--bad` and
`--ok`)*, so the port drops five values and loses nothing visible. Recorded so slice 10
does not treat it as a defect.

---

## Recommendation for Hearthscale

**1. Copy the values, and ship the notice.** MIT permits everything the decision needs.
The theme folder carries `LICENSE.txt` with `Copyright (c) 2025 aaaaalexis` and the MIT
permission text verbatim, and `manifest.json` carries `"author": "Alexis C"` and
`"authorUrl": "https://github.com/aaaaalexis"`. That is the whole obligation. Plan 09's
"What we copy" row (`09:215`) is rewritten in the same slice: from Cupertino we now take
the values, under MIT, with attribution.

**2. Name it Cupertino.** It is a port; a new name would hide where the look came from
while the values stay identical, which is worse for us and unfair upstream. The folder id
is `cupertino`, the display name is "Cupertino", and the Appearance tile names the author
under it. The concern that produced "Porcelain" — implying Apple's endorsement — is
answered better by an author line than by a euphemism, and the upstream theme has carried
the name publicly since 2024. Strike "Porcelain" at the sites listed in §1.

**3. Port one branch, and say so.** The port is `adaptive-mode-off` — the Cupertino
element set on every platform. Fluent, Adwaita, Material, mobile and the twelve opt-in
features are out of scope and out of the folder. That is about a fifth of the upstream
source and all of its identity.

**4. The density group comes forward in slice 10, not on a trigger.** §6.8 settles it:
`--input-height: 24px` and `4px 12px` menu rows cannot be written any other way, and
`AGENTS.md`'s "do not defer a foundational seam behind a trigger" applies. Slice 10 lands
`--row-h`, `--pad`, `--gap` and `--ctl-h` with today's literals as defaults, strikes the
Deferred row (`09:1566`) and records the control-geometry question — input height,
toggle, slider — as either three more tokens or class rules.

**5. Add three tokens beside the 39, all defaulting to nothing.** `--shadow-raise`
(§6.2), `--r-sheet` (§6.1) and a pressed-opacity companion to `--press` (§6.5). Each is
inert until a theme sets it, each is demanded by a real value in the port, and each is
cheaper than the class rule that would replace it.

**6. Let `theme.css` scope tokens by scheme** (§6.3). One sentence in `09:557`: a theme
may write any of the 39 under `.hs-shell[data-theme='light']` and `[data-theme='dark']`.
Without it the port's shadows are wrong in one scheme, or lost under a user's colourway.

**7. Promote the four caption glyphs to icon roles** (§6.7). Four names in the role list,
and the window frame becomes themeable — which is where a native-look theme is judged
first.

**8. Keep the split the port itself proves.** Cupertino sets no accent. Its shape, depth,
material and motion go in `theme.css`; its backgrounds, ink, semantic colours and glass
tints go in `light.css`/`dark.css`, with every `color-mix()` and `hsl(from …)` expanded
to a literal, because `apps/desktop/src/shared/palette.ts:70-75` reads `--bg` and
`--capt` with a regex that finds only `#hex` and `rgb()/rgba()`. Then `ember` worn over
Cupertino gives Cupertino's shape in Hearthscale's colours — the composition
`09:273-274` promises, and the sharpest possible demonstration that the two pickers are
independent.

**9. Do the chrome behaviour last, and only part of it.** Of §6.12's five behaviours, the
two that carry the look at the lowest risk are the **hover-raised icon button** and the
**status pill**; the collapsing side tabs and panel actions hide controls, which is a
usability decision rather than a theme decision. Port the raise, the press, and the menu
and sheet motion; leave the disappearing chrome alone unless Simon asks for it.

**10. Expect a small file.** The port is roughly 120 token declarations plus perhaps 40
class rules, against Cupertino's 322 KB — because four fifths of that file is other
platforms, and because Hearthscale's tokens already exist where Obsidian's had to be
reached through selectors. If the port needs more than a screenful of class rules beyond
the tokens, the vocabulary is wrong, and reading that is exactly what slice 10 is for.

---

## Open questions for Simon

1. **Is the theme called "Cupertino", and does its tile credit Alexis C?** The
   recommendation is yes to both. The alternative — a Hearthscale name over identical
   values — is legal under MIT but reads as passing a port off as our own work. What is
   *not* open: the MIT notice ships either way.

2. **Where do third-party licence notices live in this repository?** `git ls-files` finds
   no licence file of any kind today, and JetBrains Mono (SIL OFL 1.1) and Remix Icon
   (Apache-2.0) already require one. Copying Cupertino makes the question unavoidable but
   does not answer it, and legal is an open area. The two candidate shapes are a
   per-artefact `LICENSE.txt` beside each vendored thing, or one `licences/` folder plus
   an Acknowledgements surface in the About card.

3. **How far past the values does the port go?** §6.12 lists five behaviours that are
   pure selector work. The recommendation ports two (the hover raise, the status pill)
   and leaves three (collapsing side tabs, collapsing panel actions, hidden editor title)
   because they hide controls. A different answer changes slice 10's size more than any
   token does.

4. **Does the shell get a visible focus ring, and is that this plan's job?** §6.11: there
   is none today, a theme cannot add one to a base that has no rule, and no plan in
   `docs/launch/` owns it. If it is in scope it is one base rule plus a `--focus` token in
   slice 4, and the port then leaves it alone exactly as Cupertino does.

5. **Does the port keep 320ms as the default duration?** Every Hearthscale transition
   today is 0.1–0.24s; Cupertino's default is 0.32s and its slowest 0.48s. Wearing the
   theme will feel materially slower, which is the point of the curve and may still be
   wrong for a chat client where a menu opens on every turn. Decide it by looking, in
   slice 10.

6. **Does an icon set ship inside it?** `09:812` gives the proof theme an `icons/` folder
   of Remix **line** variants. Cupertino's icons are Lucide strokes retuned heavier; the
   nearest Hearthscale equivalent is the line set, and it is the single change that most
   alters the product's texture. Ship it inside the theme, or leave the fill-and-line set
   and let the theme be shape-and-material only?
