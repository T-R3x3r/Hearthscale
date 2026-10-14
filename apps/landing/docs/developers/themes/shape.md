---
title: Shape, density and motion
description: Customize Hearthscale's corners, density, typography, glass, shadows and motion with theme tokens.
---

Set shared shape, spacing, typography and motion tokens in `theme.css`.
See the [token reference](/docs/developers/themes/tokens#all) for defaults.

## Set the corner radius {#corners}

`--r` defaults to 12px. Each role inherits it unless overridden:

| Token      | Rounds                                                                  |
| ---------- | ----------------------------------------------------------------------- |
| `--r-ctl`  | Controls: buttons, inputs, rows, the rail's plates, menu items.         |
| `--r-card` | Cards, menus, tooltips, code blocks and pictures.                       |
| `--r-tile` | Tiles and panels, dialogs and sheets, the composer and its drawers.     |
| `--r-sm`   | Boxes under 26px tall, such as a key or inline code: half of `--r-ctl`. |

```css title="theme.css"
.hs-shell {
  --r: 12px;
  --r-ctl: 6px;
  --r-card: 10px;
}
```

Pills use `--r-pill`, circles `--r-round`, app icons `--r-icon`, and switches
`--switch-radius` and `--switch-thumb-radius`.
See [Corners by role](/docs/developers/themes/tokens#corners).

## Set the density {#density}

```css title="theme.css"
.hs-shell {
  --space: 3.5px;
}
```

`--space` defaults to 4px. Insets, gaps and component sizes use multiples of
it. Typography and unitless line heights scale separately; check narrow layouts.
Override individual families when needed:

| Token                                                                   | Sizes                                                                                                                |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `--h-ctl`, `--h-ctl-md`, `--h-ctl-lg`                                   | The height of buttons, fields and selects.                                                                           |
| `--pad-row-y`, `--pad-row-x`, `--pad-card`, `--pad-ctl`, `--gap-stack`  | The padding of rows, cards and controls, and the gaps.                                                               |
| `--session-row-height`, `--subagent-row-height`, `--project-row-height` | The rows of a conversation list, such as Ash's sidebar.                                                              |
| `--w-rail`, `--icon-ctl-rail`                                           | The rail at the window's left edge, and the square plates of its app icons.                                          |
| `--fan-tuck`                                                            | How small the hidden buttons of a folded group are, as a share of a button's size.                                   |
| `--h-tab`, `--gap-tile`, `--edge`                                       | A tile's tabs, the gap between tiles, and the edge between the window's sides, the rail and the tiles.               |
| `--tab-text-min`, `--tab-fade`                                          | The least of a title a narrow tab shows before it shows only its icon, and how far a cut title fades out at its end. |
| `--h-lane-low`                                                          | The row of tabs over a tile that is not at the top of the window.                                                    |
| `--content-width`, `--w-sidebar`                                        | The column of the chat and Settings, and the navigation of Settings and Help.                                        |

Fractional units can create fractional row heights. Use whole-pixel overrides
for long lists, as [Compact](/docs/developers/themes/examples#compact) does.
Borders, switches, system-caption-height lanes and natural-size pictures do
not follow the spacing unit.

## Set fonts and type sizes {#type}

| Token                                                     | Sets                                                                       |
| --------------------------------------------------------- | -------------------------------------------------------------------------- |
| `--font-app`, `--font-mono`                               | The interface and code font stacks.                                        |
| `--fs-cap`, `--fs-sm`, `--fs-body`, `--fs-row`, `--fs-md` | Captions, small text, body text, rows and menus.                           |
| `--fs-dialog`, `--fs-lead`, `--fs-title`, `--fs-hero`     | Dialogs, lead lines, page titles and the largest title.                    |
| `--fw-med`, `--fw-semi`, `--fw-strong`                    | The three weights above regular.                                           |
| `--lh-body`, `--chat-lh`                                  | The line height of the interface and of the chat.                          |
| `--fs-mono`, `--fs-mono-xs`                               | Machine text in the interface, such as a path or a count.                  |
| `--fs-page`, `--fs-page-hero`                             | The heading at the top of a page, and its large centred form.              |
| `--fs-wordmark`, `--fs-walk-title`, `--fs-code`           | The wordmark, a walkthrough card's title, and the boxes of a sign-in code. |
| `--fs-docs-*`, `--fs-market-*`                            | The type of Help and of the Marketplace, which the website shares.         |

Scale related sizes together. Leave `--chat-size` to the user's setting.
Ship fonts through [fonts/](/docs/developers/themes#sets); do not assume a
custom font is installed.

## Set the glass and shadows {#glass}

| Token                                                                                              | Sets                                                                                                                                              |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--glassa`, `--tipa`                                                                               | How opaque the window's glass is, and the glass of tooltips, menus, sheets and dialogs. The user's **Glass opacity** setting scales both.         |
| `--blur-surface`, `--blur-overlay`, `--blur-sheet`, `--blur-tip`                                   | The `backdrop-filter` of surfaces such as the composer and menus, of overlays such as dialogs and sheets, of the window's glass, and of tooltips. |
| `--fadeL`, `--gloss`, `--grain`                                                                    | The background blobs, the gloss over the window, and the grain. `none` and `0` turn them off.                                                     |
| `--shadow-pop`, `--shadow-float`, `--shadow-modal`, `--shadow-drag`, `--shadow-raise`, `--wshadow` | The shadows of menus, floating cards, dialogs, a dragged part, a raised control and the window.                                                   |
| `--bw`, `--ring`, `--focus`, `--gloss-edge`                                                        | The border width, the inset ring of a card or a field, the ring of a focused control, and the light along the top edge of a surface.              |

`--gloss-edge` is one layer in combined shadows. Disable it with
`0 0 transparent`, not `none`.

Colourways own blob colours, gloss light and window-shadow tint. Themes own
their shapes and the complete shadows of menus, cards and dialogs.
Use [scheme-specific values](/docs/developers/themes/colourways#schemes) when needed.

## Set the motion {#motion}

Hover, tooltip and menu transitions use `--ease-out`. Hover backgrounds and
text enter over `--dur` and reset immediately on pointer exit. Menu closing,
tile layout changes and appearing content do not animate.

| Token                     | Times                                                                                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--dur`                   | A hover, a fade, a menu coming in, and a move inside a strip or the rail, such as the card that glides from tab to tab, or the switch. 150ms.                  |
| `--dur-slow`              | A tile or a tab that opens, a folded group of buttons that unfolds, a meter that fills, the chevron of a work block. 230ms.                                    |
| `--dur-stagger`           | The delay between the buttons of a folded group as they unfold, such as the tile controls at the end of a lane and the system buttons at the foot of the rail. |
| `--dur-scroll`            | The time a label that is too long for its place takes to scroll by one pixel.                                                                                  |
| `--ease-out`              | The easing curve for interface transitions and entry animations.                                                                                               |
| `--tab-grow-hover`        | How much wider a hovered tab grows, as a factor.                                                                                                               |
| `--press`, `--press-fade` | What the icon inside a pressed button does: a transform, and its opacity. `none` and `1` by default.                                                           |
| `--hov-lift`              | What a hovered button, row or chip does: a transform. `none` by default.                                                                                       |

Reduced motion disables spin, shine and search-result flashes. It also sets
`--dur`, `--dur-slow`, `--dur-stagger` and `--dur-scroll` to zero. If your theme
overrides these tokens, repeat those overrides as `0s` in a reduced-motion
rule. You can also disable `--press` and `--hov-lift` transforms:

```css title="theme.css"
.hs-shell {
  --dur: 160ms;
  --dur-slow: 320ms;
  --ease-out: cubic-bezier(0.32, 0.72, 0, 1);
}

@media (prefers-reduced-motion: reduce) {
  .hs-shell {
    --dur: 0s;
    --dur-slow: 0s;
  }
}
```

## Continuous corners and blur {#corner-shape}

`corner-shape` can create continuous corners, but a superellipse on
`.hs-surface` breaks backdrop blur inside app frames in Hearthscale's browser
engine. Keep that frame round:

```css title="theme.css"
.hs-shell,
.hs-shell * {
  corner-shape: superellipse(1.1);
}

.hs-surface {
  corner-shape: round;
}
```

Check a menu inside an app view to confirm its frosted background still works.
