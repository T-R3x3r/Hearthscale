# Hearthscale — brand & logo guidelines

Working guidelines, locked enough to build with, loose enough to revisit before
launch. If you change the mark or the colour, change it here first.

> **Surfaces moved to paper.** As of 2026-07-25 the site and web app render on
> cream paper with navy ink and an ember accent — see [`DESIGN.md`](DESIGN.md),
> which is the **surface** layer and supersedes the dark-page assumption in §2
> below. The mark, the Molten Gold gradient, the type pairing and the industrial
> art direction (§5) are unchanged and still live here.

---

## 1. The mark

Five rounded vertical bars rising to a peak at the centre — a fireplace **grate**,
which is also a **signal / activity meter**. That double read (a hearth that is
also "live, online, transmitting") is the point. No flame, no literal fire.

- Source of truth: [`web/brand/mark.svg`](../web/brand/mark.svg) — monochrome, uses `currentColor`.
- Gold rendition: [`web/brand/mark-gold.svg`](../web/brand/mark-gold.svg) — the same
  bars carrying the Molten Gold gradient on a transparent field, no tile. This is
  the app identity (executable, taskbar, tray) wherever the surface supports
  transparency; the tile below remains the padded squircle for icon grids.
- **Two crops.** The standalone mark and the wordmark lockup use the **tight crop**
  (`viewBox="9 14 46 36"`) so the bars fill their frame — the old `0 0 64 64` box floated
  the mark in padding and made it read small. The **rounded app-icon tile keeps the padded
  box on purpose** (icons need breathing room inside the squircle).
- Geometry (`stroke-width:6`, `stroke-linecap:round`), bottoms at y=46:

  ```
  M14 46V31   M23 46V24   M32 46V19   M41 46V24   M50 46V31
  ```

- The app-icon tile ([`icon.svg`](../web/brand/icon.svg)) insets the bars slightly
  (`stroke-width:5.5`, bars 18–46) so they sit comfortably inside the rounded square.

### Clear space & minimum size

- **Clear space:** keep a margin equal to the width of one bar-gap (≈9 units, ~14%
  of the mark) clear on all sides.
- **Minimum size:** 16px for the tile icon, 20px for the bare mark. Below that the
  bars merge — use the tile version, never the bare mark.
- Do **not** recolour individual bars, rotate, add a flame, outline, or add a drop
  shadow (the soft glow used on marketing pages is a background treatment, not part
  of the mark).

---

## 2. Colour

### Primary — Molten Gold

A vertical gradient, **bright gold at the top → molten orange at the base** (the
bars look lit from within, hottest at the tips).

| Token                      | Hex       | Use                                                                         |
| -------------------------- | --------- | --------------------------------------------------------------------------- |
| **Gold** (gradient top)    | `#ffd074` | Top stop of the mark gradient                                               |
| **Molten** (gradient base) | `#ff9d2e` | Bottom stop; also the single flat brand colour, links, theme-color, buttons |

```
linearGradient, vertical:  #ffd074  →  #ff9d2e
```

Gradient direction is always **vertical**, top-to-bottom, mapped to the height of
the bars (not the canvas).

### Neutrals

The neutrals are **navy**, not grey — a very dark blue that pushes the gold
forward. Gold is the only warm colour in the system; everything else is cool, so
the mark reads as fire against night.

| Token       | Hex       | Use                                                       |
| ----------- | --------- | --------------------------------------------------------- |
| Ink         | `#050a13` | Page background (dark)                                    |
| Navy        | `#0c162b` | Icon tile background, cards; the monochrome mark on light |
| Line        | `#1d2740` | Borders, dividers                                         |
| Line-bright | `#2b3852` | Buttons, input borders, stronger dividers                 |
| Bone        | `#eaeff7` | Text on dark; the monochrome mark on dark                 |
| Mist        | `#94a1b8` | Secondary text                                            |
| Slate       | `#5e6b83` | Tertiary text, mono labels, section indices               |
| Ash         | `#f2f5fa` | Light background                                          |

### The whole palette, copy-pasteable

Drop this into any Hearthscale surface — marketing site, web app, client
onboarding. **These are the values; don't re-pick them per project.**

```css
:root {
  /* brand — the only warm colour in the system */
  --gold: #ff9d2e; /* Molten. Flat brand colour: buttons, links, theme-color */
  --gold2: #ffd074; /* Gold. Gradient top stop, hover states */
  --goldink: #08101f; /* text on a gold fill */

  /* navy neutrals */
  --ink: #050a13; /* page background */
  --panel: #0c162b; /* cards, icon tile */
  --panel2: #122036; /* raised panel */
  --line: #1d2740; /* hairlines */
  --line2: #2b3852; /* buttons, input borders */

  /* text */
  --fg: #eaeff7; /* primary */
  --fg2: #94a1b8; /* secondary */
  --fg3: #5e6b83; /* mono labels, section indices */
}
```

Page background darkness was deliberately dialled in — `#050a13` sits dark enough
to read as near-black at a glance while still holding a blue cast across large
areas. `#08111f` was tried and read too blue. See
[`overview.html`](../web/brand/overview.html) §06 for the ladder if it needs
revisiting.

### Monochrome

Whenever colour isn't available or appropriate (single-colour print, embossing,
laser etch, a partner's UI, favicons that must invert), use the flat monochrome
mark: **Bone `#eaeff7` on dark, Navy `#0c162b` on light.** Tile version:
[`icon-mono.svg`](../web/brand/icon-mono.svg).

### Backgrounds

- Preferred: the Molten Gold mark on **Ink** or **Navy**.
- On light (**Ash**): the gold gradient still passes; if it feels weak, switch to
  the monochrome Navy mark.
- Never place the gradient mark on a mid-tone or coloured background where the
  gold loses contrast — go monochrome instead.

---

## 3. Typography

- **Display / wordmark / headings: Space Grotesk.** Chosen for its angular,
  engineered letterforms — it reads _designed_, not defaulted, and pairs naturally
  with a terminal. Wordmark weight **700**, letter-spacing **−0.02em**.
- **Technical / code / labels / metadata: JetBrains Mono.** Ports, section indices,
  platform lists, install commands, status text — all mono. Weight 500–600.
- **Body: Space Grotesk 400–500** (there is little long-form text; keep it cohesive).
- Do **not** fall back to Inter / system sans as a design choice — that flat,
  generic look is the "before" we moved away from.

### Wordmark

- **"Hearthscale"** — one word, capital H, everywhere a reader can see it.
  **No short form**: "Hearth" was dropped, including in running text. Internal
  identifiers keep the `hearth` stem but never surface
  ([`NAMING.md`](NAMING.md)).
- Stacked / caps treatment (hero, app splash, social avatar): all-caps
  **HEARTHSCALE**, weight 600, letter-spacing **0.34em**.

### Lockup

- **Tight-crop mark**, **bottom-aligned** with the wordmark — the base of the bars
  sits on the wordmark's baseline, one straight line (looks materially better than
  centre-aligned; "Hearthscale" has no descenders so the baseline is the bottom).
- **Horizontal lockup:** size the wordmark so its **cap height reaches roughly the
  second-tallest bar** of the mark (i.e. the wordmark is large, not dwarfed by the
  mark); gap ≈ 0.4× the mark width. Used in nav, footer, inline.
- **Stacked lockup:** mark on top, spaced caps below, centred. Used large.
- Reference: [`wordmark.svg`](../web/brand/wordmark.svg). The `<text>` is live Space
  Grotesk; **convert to outlines** before handing to any external vendor.

---

## 4. Icon & favicon set

**Two forms, on purpose:**

- **Favicon (browser tab): the standalone mark** — the Molten Gold bars only, on a
  **transparent** background, scaled to the **full width** of the square (bars touch
  the left/right edges), centred vertically. No tile. Generated by
  [`web/brand/generate-favicon.py`](../web/brand/generate-favicon.py) →
  `apps/web/public/favicon.svg` + `favicon.ico` + `favicon-16/32/48.png`.
- **App icon (downloadable apps, PWA, apple-touch): the tile** — the same bars on a
  Navy (`#0c162b`) rounded square (corner radius = 14/64 ≈ 22%). Icons need a solid
  fill and breathing room inside the squircle; the bare mark would sit on black on a
  dock or iOS home screen. Generated by
  [`web/brand/generate-icons.py`](../web/brand/generate-icons.py).

The app-icon set below is generated from the one tile design.

| File                                                                        | Size         | Where it's used                                                          |
| --------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------ |
| [`web/favicon.svg`](../web/favicon.svg)                                     | vector       | Primary favicon (modern browsers)                                        |
| [`web/favicon.ico`](../web/favicon.ico)                                     | 16–256 multi | Legacy favicon, Windows                                                  |
| `web/brand/icon-16 / 32 / 48 / 64 / 128 / 180 / 192 / 256 / 512 / 1024.png` | —            | apple-touch (180), PWA/manifest (192, 512), general                      |
| [`web/site.webmanifest`](../web/site.webmanifest)                           | —            | PWA install metadata, theme-color                                        |
| `web/brand/icon-mono-16 / 32 / 512.png`                                     | —            | Monochrome fallback                                                      |
| [`web/brand/overview.html`](../web/brand/overview.html) → `overview.png`    | 1400w        | **Asset sheet** — every mark, size, lockup and background in one picture |

Wired into `web/index.html` (`<link rel="icon">`, apple-touch, manifest,
`theme-color`).

### This is also the application icon

The same tile is the desktop-app icon for the downloadable `hearth` executables.
When packaging:

- **Windows** (`.ico`): `web/favicon.ico` already embeds 16/32/48/256 — use it, or
  regenerate from `icon-256.png`.
- **macOS** (`.icns`): build from `icon-1024.png` down through
  512/256/128/64/32/16 (`iconutil` on a macOS box, or `png2icns`).
- **Linux**: ship `icon-256.png` / `icon-512.png` per the `.desktop` spec.

`icon-1024.png` is the master; everything else can be re-derived from the SVG.

### Regenerating

The whole raster set is generated by
[`web/brand/generate-icons.py`](../web/brand/generate-icons.py) (Pillow only — no
ImageMagick, no browser):

```sh
python web/brand/generate-icons.py
```

It draws the tile from the geometry above at 8× and downsamples, so the PNGs are
exact and the corners are **genuinely transparent**. Change `docs/BRAND.md` first,
then `icon.svg`, then the constants at the top of the script, then re-run.

`social-preview.png` is separate: open
[`social-preview.html`](../web/brand/social-preview.html) at a 1280×640 viewport
and screenshot the `#card` element.

---

## 5. Art direction — industrial

The look across the site and product surfaces is **flat, angular, and structural**.

- **No gradient backgrounds, no glows, no soft drop shadows.** They read as generic
  "AI slop." Backgrounds are solid flat colour.
- **Visible structure.** Regions are separated by **hard 1px hairlines** (`--line`),
  not by floating cards with shadows. Think spec sheet / technical drawing.
- **Square.** Corner radius 0 (or ≤2px). The only rounded shape is the app-icon tile.
- **Molten Gold only as solid fills** — buttons, the COPY block, underlines, status
  dots, the mark. Never as a background wash or glow.
- **Mono carries the technical layer** — ports, section indices (`01 / HERO`),
  platform lists, endpoint strings — in JetBrains Mono, often uppercase with wide
  tracking.
- One hot accent on flat neutrals; high contrast; left-aligned, tightly-set headlines.

The live reference for this language is the site itself, [`web/index.html`](../web/index.html).
Note: the mark's own molten-gold gradient is the one sanctioned gradient (it's the
logo). Everything else is solid.

> **Product-surface carve-out (2026-07).** §5 and §6 govern the **marketing**
> surfaces. The product — app.hearthscale.com and the desktop client — follows
> the Claude Design study (`Hearthscale App.dc.html`; see
> [`DESIGN.md`](DESIGN.md) §7): rounded corners, soft menu shadows, the native
> UI font stack, and Molten Gold used as a gradient fill. The mark itself is
> still never recoloured or stretched.

## 6. Quick don't list

- ❌ a flame of any kind — the whole point was to avoid it
- ❌ gradient backgrounds / glows / soft shadows — flat and solid only (see §5)
- ❌ Inter / system-sans as a design choice — use Space Grotesk
- ❌ per-bar rainbow / multi-colour (explored and set aside; primary is Molten Gold)
- ❌ recolouring, rotating, or stretching the bars
- ❌ centre-aligned lockups — bottom-align the mark to the wordmark baseline
- ❌ the padded mark box in a lockup — use the tight crop
- ❌ the bare mark below 20px (use the tile)

## 7. Status

Chosen 2026-07-23 to unblock building. Mark: the grate (F), Molten Gold, tight crop.
Type: Space Grotesk + JetBrains Mono. Direction: industrial/flat.

**Updated 2026-07-24:** neutrals moved from warm grey to **navy** (§2). The mark,
gradient, type, and art direction are unchanged — only backgrounds and text
neutrals. Colour may get another pass before launch; the palette is a set of
tokens in one place, so it stays cheap to revisit.

Everything is
regenerable from `web/brand/mark.svg` and the two gradient stops, so a later change
is cheap. The full exploration that led here — alternate marks, colourways, type
studies, website directions — is preserved in git history.
