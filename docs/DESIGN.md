# Hearthscale — app-wide design defaults

Implementation guide for the marketing site, auth, onboarding and the web app.
Brand/mark rules live in [`BRAND.md`](BRAND.md) — this file is the **surface**
layer. Since 2026-08-13 every shipped surface renders on **one system**:

- **§7: the product system** (`hearthscale.com`, `app.` and
  `admin.hearthscale.com`, and the desktop client) — warm neutrals with a
  matching dark palette, 6–12px radii, shipped from
  [`packages/ui`](../packages/ui/src). The marketing landing was rebuilt on it
  from the "Hearthscale Landing" composition in the Claude Design project:
  [`App.tsx`](../apps/web/src/App.tsx) composes the package's components inside
  `<ThemeRoot theme="dark">`, with its chrome rules in
  [`site.css`](../apps/web/src/site.css). See §9 for building a marketing page.
- **§1–§6: the retired paper/industrial marketing direction** (chosen
  2026-07-25, replaced 2026-08-13). Its `design-system.css`/`landing.css`
  layer was deleted with the old landing page; the sections stay as the record
  of that system, not as instructions.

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
  (`.grid-boxed` / `.grid-bleed`).
- `gap: 0` for structural grids; use `gap` freely inside a cell for content rows.
- Section padding: marketing 44–58px vertical / 40–64px horizontal;
  in-app 20–24px. Content container 1200px, hard-edged, no drop shadow.
- Layout is flex/grid with `gap` — never margin-spaced inline siblings.

### The 1200px canvas

Compositions are authored at exactly 1200px; the landing hero is an
absolutely-positioned canvas on it. At ≥1024px the whole sheet is scaled
**uniformly** to the viewport width (`zoom`, driven by `useSheetScale`), so the
page is full-bleed and no shape moves relative to another. Below 1024px the
sheet stops scaling, the grids reflow to one column and art composed for the
canvas — the circles, clipped triangle, ring pill, ticker rails and oversized
numeral — is dropped rather than cropped. See §9.

Where the source composition renders `content-box`, the implementation carries
the **summed** border-box value (the hero disc is 622px, not its authored 560 +
62 padding) so the geometry matches the design exactly.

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
marks, no "unleash / supercharge / seamless". Say the mechanism honestly:
traffic is encrypted in transit and inference runs locally. Remote prompts pass
through the relay, so do not claim they never leave the user's machine. Use only
decided numbers and claims. Personal use is free; Pro and Enterprise are coming
soon. Do not invent paid prices: the Pro price and Enterprise per-seat rate are
still open.

## 7. The product surface

`app.hearthscale.com`, the desktop client, and the installers follow their own
design language, decided in the 2026-07 Claude Design study
(`Hearthscale App.dc.html`, mirrored on claude.ai/design): soft warm neutrals
with a matching dark palette (system-preference default), 6–12px radii, one
soft elevation shadow for menus and modals, the native UI font stack with
JetBrains Mono for the technical layer, and the Molten Gold gradient as the
one accent.

This section previously prescribed the marketing language (paper/ink, radius
0, no bubbles) for the app; the design study supersedes that for the product
surface. The marketing site keeps everything above unchanged.

### 7.1 `@hearthscale/ui` is the product design system

**The theme and the components both live in
[`packages/ui`](../packages/ui/src), and that package is authoritative.**
`apps/web/src/app/app.css` `@import`s
[`theme.css`](../packages/ui/src/theme.css) rather than restating it, and holds
only app-only presentation (the collapsing sidebar rail). A colour defined in
two places is a colour that eventually disagrees with itself.

Every shipped surface draws from this one system:

| Surface                                        | Where                                                  |
| ---------------------------------------------- | ------------------------------------------------------ |
| `hearthscale.com` — marketing                  | `packages/ui/src/theme.css` + `apps/web/src/site.css`  |
| `app.hearthscale.com`, `admin.hearthscale.com` | `packages/ui/src/theme.css`                            |

Everything is scoped under `.hs-app`, which `<ThemeRoot>` provides;
`data-theme` on that root selects the palette. The marketing pages pin
`theme="dark"`; the product follows the OS setting. Nothing leaks into a page
that does not opt in.

The package ships the components as well as the tokens — `Button`, `Card`,
`Composer`, `Menu`, `Message`, `Modal`, `Sheet`, `TextField`, `Toggle`,
`Typography`, `HearthPulse` and the rest (see
[`index.ts`](../packages/ui/src/index.ts)). **Build product UI out of these, and
add to the package rather than to `apps/web`** when something new is reusable:
the same components serve the app, the admin console, and — when an offline
shell arrives — the desktop client.

Two consequences worth knowing before editing it:

- `theme.css` carries `@source './**/*.tsx'`, which is load-bearing for
  _consumers_ as well as the package: apps that `@import` the file inherit the
  Tailwind scan, and that is what pulls the library components' utility classes
  into their build. Remove it and every consumer renders half-styled with no
  error anywhere.
- `client/app/ui/tokens.css` is a **vendored copy** for the desktop onboarding
  screens, which have no JS toolchain. It tracks this package by hand; when the
  palette moves, move it too.

## 8. Accessibility

Ink on paper ≈ 13:1; `--ink-soft` on paper ≈ 6.5:1 (body minimum — never lighter
for text). Paper on ember ≈ 4.6:1, so ember fills carry ≥12px bold mono only.
Rust mono labels are ≥10px/600 with wide tracking; never use rust for body copy.
Hit targets ≥44px on touch, ≥32px in-app pointer UI. Hatching stays under
`pointer-events:none` overlays and never behind small text. Visible focus =
2px ember outline offset 2px (keyboard only).

## 9. Implementation — building a marketing page

```
apps/web/src/
  site.css                    marketing chrome — link tinting, focus ring,
                              ::selection, and every responsive reflow rule
  components/SiteHeader.tsx   fixed bar + burger menu (mobile)
  components/SiteFooter.tsx   the closing band
  download.ts                 the Download buttons' session-aware destination
  App.tsx                     the landing page
  RoadmapPage.tsx             /roadmap
```

To add a page:

1. Wrap it in `<ThemeRoot theme="dark" className="site">` with a root div that
   reserves the fixed header's 68px (`paddingTop: 68`).
2. Mount `<SiteHeader />` and `<SiteFooter />`.
3. Compose `packages/ui` components and style layout glue inline with the
   theme's tokens (`var(--bg)`, `var(--fg2)`, `var(--r-lg)`, …).
4. Rules that need a pseudo-class, `::selection`, or a media query go in
   `site.css`, scoped under `.site`.

Two rules that are easy to get wrong:

- **Inline styles beat media queries.** Any `display` (or other property) that
  a breakpoint must override has to live in `site.css`, not in the component's
  inline style — that is why the app-mockup's reflowing parts carry
  class names.
- **The header height (68px) and the burger breakpoint (880px) each live in
  more than one place** — the pages' `paddingTop`, `.site-nav-inner`,
  `.site-menu`, and `scroll-margin-top` for the height; the `site.css`
  `max-width: 879px` blocks and `SiteHeader`'s `min-width: 880px` matcher for
  the breakpoint. Move one, move them all.
