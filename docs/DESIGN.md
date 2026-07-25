# Hearthscale — app-wide design defaults

Implementation guide for the marketing site, auth, onboarding and the web app.
Visual reference: the "Hearthscale Landing" and "Hearthscale Style Guide"
compositions in the Claude Design project, implemented 1:1 in
[`apps/web/src/App.tsx`](../apps/web/src/App.tsx) +
[`styles.css`](../apps/web/src/styles.css). Brand/mark rules live in
[`BRAND.md`](BRAND.md) — this file is the **surface** layer: the paper/industrial
direction chosen 2026-07-25 for `hearthscale.com` and `app.hearthscale.com`.

Direction in one line: **a printed spec sheet — cream paper, navy ink, one hot
orange, hard hairlines, zero radius, mono for anything technical.**

---

## 1. Tokens

```css
:root {
  /* surfaces */
  --paper: #f7efdf; /* page base */
  --paper-2: #fbf5e9; /* inputs, wells, screenshot mats */
  --ink: #0c162b; /* text, hairlines, inverted panels */
  --ink-soft: #4a5468; /* body copy, secondary text */
  --ink-25: rgba(12, 22, 43, 0.25); /* soft hairline */
  --ink-35: rgba(12, 22, 43, 0.35); /* inner frames, disabled border */

  /* accent — one, and only one */
  --ember: #e2551e; /* primary action, live status, accent fills */
  --rust: #b8641a; /* mono labels, captions, section indices */
  --gold: #ff9d2e; /* mark gradient base; accent text on ink */
  --gold-2: #ffd074; /* mark gradient top */
  --blueprint: #6596b7; /* technical hatch + annotation only */

  /* on-ink text (matches docs/BRAND.md) */
  --on-ink: #f7efdf;
  --on-ink-2: #94a1b8;
  --on-ink-3: #5e6b83;
  --line-ink: #2b3852; /* hairline inside ink panels */

  /* type */
  --font-display: 'Space Grotesk', system-ui, sans-serif;
  --font-mono: 'JetBrains Mono', ui-monospace, monospace;

  --radius: 0;
  --hairline: 1px solid var(--ink);
}
```

Rules:

- **Max two backgrounds per screen**: paper + at most one ink panel. Never a third tint.
- **Ember is a solid fill only** — never a wash, gradient, tint or glow.
- **Molten Gold gradient is the logo only.** Nothing else in the product is a gradient.
- No new colours. Semantic states reuse the palette: live/positive = ember,
  idle = ink-soft, destructive = ember on ink, informational = blueprint.

## 2. Type

| Role              | Font           | Size / weight / tracking                      |
| ----------------- | -------------- | --------------------------------------------- |
| Hero display      | Space Grotesk  | 60–72 / 700 / −0.03em / lh 1                  |
| Section heading   | Space Grotesk  | 38–44 / 700 / −0.03em / lh 1.04               |
| Card title        | Space Grotesk  | 17–19 / 700 / −0.01em                         |
| Body              | Space Grotesk  | 14–15 / 500 / lh 1.55, `--ink-soft`           |
| In-app body       | Space Grotesk  | 12.5–13 / 500 / lh 1.5                        |
| Mono label        | JetBrains Mono | 10 / 600 / 0.24–0.30em / UPPERCASE / `--rust` |
| Mono data         | JetBrains Mono | 11–13 / 500 / ink                             |
| Oversized numeral | Space Grotesk  | 46–150 / 700 / −0.05em / `--ember`            |

- Everything a machine produced or reads is mono: endpoints, ports, model names,
  file sizes, latencies, timestamps, keys, section indices (`§ 03 — PRIVACY`, `№ 01`).
- Headings left-aligned, tightly set, hard `<br>` line breaks are fine.
- Body measure ≤ ~70 characters; `text-wrap: pretty` on all paragraphs.
- Never Inter / system-sans as a design choice; never a third typeface.

## 3. Structure

- **Hairlines, not shadows.** Regions share 1px `--ink` edges. No `box-shadow`
  anywhere in the product (the landing hero's `0 0 0 1px` is a border, not a glow).
- **Radius 0** everywhere. Only exception: the app-icon tile (22%).
- Grid seams: `border-top` + `border-left` on the wrapper, `border-right` +
  `border-bottom` on each cell → every seam stays exactly 1px. Full-bleed grids
  take their outer left/right hairline from the sheet and only draw inner seams
  (`.grid-boxed` / `.grid-bleed` in `styles.css`).
- `gap: 0` for structural grids; use `gap` freely inside a cell for content rows.
- Section padding: marketing 44–58px vertical / 40–64px horizontal;
  in-app 20–24px. Content container 1200px, hard-edged, no drop shadow.
- Layout is flex/grid with `gap` — never margin-spaced inline siblings.

### The 1200px canvas

The landing composition is authored at exactly 1200px and its hero is an
absolutely-positioned canvas. It is implemented to render **1:1 at ≥1200px**.
Between 900 and 1200px the whole sheet is scaled proportionally (`zoom`, driven
by `useSheetZoom`) so no shape moves relative to another; below 900px the
structural grids reflow to one column and the hero's decorative layer (circles,
clipped triangle, ring pill, ticker rails, oversized numeral) is dropped.

## 4. Components

**Button** — no radius, mono caps, `letter-spacing:.1em`, min height 44px.

- Primary: `background:var(--ember); color:var(--paper); padding:14px 24px; font:700 12px var(--font-mono)`. Hover → `background:var(--ink)`.
- Secondary: `1px solid var(--ink)` on paper, hover inverts (ink fill, paper text).
- Text: ink label with a 1px ink underline, often with a `↓` / `→`.
- Disabled: `--ink-35` border and 35% ink text, no fill.
- One primary per view. Transitions ≤120ms, colour only — no transform, no scale.

**Field** — mono caps label above (10/600/.18em, `--ink-soft`), input on
`--paper-2` with a 1px ink border, `padding:13px 12px`, mono 13px value text.
Focus: border colour → `--ember`, no ring, no glow. Error: ember border +
mono caps message in ember beneath.

**Status** — square 8–9px dot (never a circle) + mono caps text.
Ember = online/live, `--ink-soft` = asleep/idle. Metrics ride an ink chip
(`background:var(--ink); color:var(--paper)`).

**Panel** — 1px ink border, optional header row (mono caps left, rust index
right) separated by a hairline. No elevation levels; nesting is expressed with
hairlines and `--paper-2`.

**Table / list** — hairline rows, mono caps header in `--ink-soft`, mono data
cells, 36–40px row height in-app. Row hover: `--paper-2`.

**Nav (marketing)** — 62px bar, hairline bottom, bottom-aligned lockup left;
right side: mono caps links, `LOG IN` as a bordered secondary, `DOWNLOAD` as the
ember primary.

**Hatch library** (backgrounds only, 1px lines every 5–7px):

```css
/* ember, warm/primary regions */
repeating-linear-gradient(90deg,  rgba(224,122,31,.22) 0 1px, transparent 1px 6px)
repeating-linear-gradient(45deg,  rgba(224,122,31,.12) 0 1px, transparent 1px 6px)
/* blueprint, technical regions */
repeating-linear-gradient(-45deg, rgba(101,150,183,.18) 0 1px, transparent 1px 6px)
/* on ink panels */
repeating-linear-gradient(45deg,  rgba(247,239,223,.07) 0 1px, transparent 1px 7px)
```

One hatch per region; never stacked under text below 13px; never in-app.

**Imagery** — screenshots in a hairline frame with a 14px paper mat, captioned
`FIG. N — …` in mono caps rust. No device bezels, no perspective, no shadows.
Placeholders: blueprint-striped `--paper-2` block with a bordered mono caps label
stating the subject and pixel size. Never hand-drawn SVG illustration, no icon
sets, no emoji.

## 5. Motion

Sparse and mechanical. Colour/opacity transitions ≤120ms `linear`. Content
appears, it doesn't fly in — no parallax, no scroll-triggered reveals, no
spring easing. Streaming text and a blinking 1px mono caret are the only
"alive" motions in-app.

## 6. Voice

Short declaratives, lowercase-free labels (mono is always caps), no exclamation
marks, no "unleash / supercharge / seamless". Say the mechanism: _"Prompts stay
on your machine."_ Privacy is stated as design, not as a feature. Numbers are
concrete (14 MB, 90 seconds) — flag placeholders in mono, as pricing does.

## 7. The dashboard exception

`app.hearthscale.com` (chat + settings) keeps the tokens, type pairing, 0
radius, hairlines and mono technical layer, and **drops** the marketing
theatrics: no hatching, no vertical ticker rails, no oversized numerals, no
decorative circles or clipped triangles.

- Chat/content surface: `--paper`, ink text. Sidebar / top chrome: `--ink` with
  `--on-ink` text and `--line-ink` hairlines.
- Density up: 12.5–13px body, 36–40px rows, 20–24px padding, 8px control gaps.
- Ember reserved for: send, live device status, and destructive confirmation.
- Message stream: no bubbles. Role labels in mono caps rust above each turn,
  turns separated by hairlines, full measure ≤ 72ch.
- Empty states: mono caps line + one secondary button. No illustrations.

## 8. Accessibility

Ink on paper ≈ 13:1; `--ink-soft` on paper ≈ 6.5:1 (body minimum — never lighter
for text). Paper on ember ≈ 4.6:1, so ember fills carry ≥12px bold mono only.
Rust mono labels are ≥10px/600 with wide tracking; never use rust for body copy.
Hit targets ≥44px on touch, ≥32px in-app pointer UI. Hatching stays under
`pointer-events:none` overlays and never behind small text. Visible focus =
2px ember outline offset 2px (keyboard only).
