# Hearthscale — brand & logo guidelines

Working guidelines, locked enough to build with, loose enough to revisit before
launch. If you change the mark or the colour, change it here first.

---

## 1. The mark

Five rounded vertical bars rising to a peak at the centre — a fireplace **grate**,
which is also a **signal / activity meter**. That double read (a hearth that is
also "live, online, transmitting") is the point. No flame, no literal fire.

- Source of truth: [`web/brand/mark.svg`](../web/brand/mark.svg) — monochrome, uses `currentColor`.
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

| Token | Hex | Use |
|---|---|---|
| **Gold** (gradient top) | `#ffd074` | Top stop of the mark gradient |
| **Molten** (gradient base) | `#ff9d2e` | Bottom stop; also the single flat brand colour, links, theme-color, buttons |

```
linearGradient, vertical:  #ffd074  →  #ff9d2e
```

Gradient direction is always **vertical**, top-to-bottom, mapped to the height of
the bars (not the canvas).

### Neutrals

| Token | Hex | Use |
|---|---|---|
| Ink | `#0c0b0a` | Page background (dark) |
| Hearth | `#141210` | Icon tile background, cards |
| Line | `#272320` | Borders, dividers |
| Bone | `#f2ede7` | Text on dark; the monochrome mark on dark |
| Ash | `#f6f2ec` | Light background |
| Ember-text | `#171310` | The monochrome mark on light |

### Monochrome

Whenever colour isn't available or appropriate (single-colour print, embossing,
laser etch, a partner's UI, favicons that must invert), use the flat monochrome
mark: **Bone `#f2ede7` on dark, Ember-text `#171310` on light.** Tile version:
[`icon-mono.svg`](../web/brand/icon-mono.svg).

### Backgrounds

- Preferred: the Molten Gold mark on **Ink** or **Hearth**.
- On light (**Ash**): the gold gradient still passes; if it feels weak, switch to
  the monochrome Ember-text mark.
- Never place the gradient mark on a mid-tone or coloured background where the
  gold loses contrast — go monochrome instead.

---

## 3. Typography

- **Display / wordmark / headings: Space Grotesk.** Chosen for its angular,
  engineered letterforms — it reads *designed*, not defaulted, and pairs naturally
  with a terminal. Wordmark weight **700**, letter-spacing **−0.02em**.
- **Technical / code / labels / metadata: JetBrains Mono.** Ports, section indices,
  platform lists, install commands, status text — all mono. Weight 500–600.
- **Body: Space Grotesk 400–500** (there is little long-form text; keep it cohesive).
- Do **not** fall back to Inter / system sans as a design choice — that flat,
  generic look is the "before" we moved away from.

### Wordmark

- **"Hearthscale"** — one word, capital H. Short form **"Hearth"** in running text
  is fine; the company/product name is always "Hearthscale".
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

All generated from the one tile design. Molten Gold bars on a Hearth (`#141210`)
rounded square (corner radius = 14/64 of the size ≈ 22%).

| File | Size | Where it's used |
|---|---|---|
| [`web/favicon.svg`](../web/favicon.svg) | vector | Primary favicon (modern browsers) |
| [`web/favicon.ico`](../web/favicon.ico) | 16–256 multi | Legacy favicon, Windows |
| `web/brand/icon-16 / 32 / 48 / 64 / 128 / 180 / 192 / 256 / 512 / 1024.png` | — | apple-touch (180), PWA/manifest (192, 512), general |
| [`web/site.webmanifest`](../web/site.webmanifest) | — | PWA install metadata, theme-color |
| `web/brand/icon-mono-16 / 32 / 512.png` | — | Monochrome fallback |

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

Icons are rasterized from SVG via the headless browser (no ImageMagick dependency);
`favicon.ico` is assembled with Pillow. The exact steps are in the repo history for
this doc — re-run them if the mark or gradient changes, and update the hexes above.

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
Type: Space Grotesk + JetBrains Mono. Direction: industrial/flat. Everything is
regenerable from `web/brand/mark.svg` and the two gradient stops, so a later change
is cheap. The full exploration that led here — alternate marks, colourways, type
studies, website directions — is archived under
[`legacy/design-explorations/`](../legacy/design-explorations/).
