---
title: Shape, density and motion
description: Set the corners, the spacing unit, the type, the glass and shadows, and the motion of Hearthscale.
---

Your `theme.css` sets the shape of Hearthscale: corners, density, type, glass and shadows, and motion. Each has a few tokens that every part reads, so a few values change the whole window. The [token table](/docs/developers/themes/tokens#all) lists every token with its default.

## Set the corner radius {#corners}

`--r` is the corner radius of every rounded box, 12px by default. Each kind of box reads it through a role token:

| Token      | Rounds                                                                  |
| ---------- | ----------------------------------------------------------------------- |
| `--r-ctl`  | Controls: buttons, inputs, rows, the rail's plates, menu items.         |
| `--r-card` | Cards, menus, tooltips, code blocks and pictures.                       |
| `--r-tile` | Tiles and panels, dialogs and sheets, the composer and its drawers.     |
| `--r-sm`   | Boxes under 26px tall, such as a key or inline code: half of `--r-ctl`. |

The three roles default to `var(--r)`, so one value rounds the whole window. You can also give each role a separate value:

```css title="theme.css"
.hs-shell {
  --r: 12px;
  --r-ctl: 6px;
  --r-card: 10px;
}
```

Some boxes are shapes, not rounded boxes:

- Tags, badges and avatars are pills (`--r-pill`).
- Dots and round buttons are circles (`--r-round`).
- An app's icon has a corner that scales with the icon (`--r-icon`).
- The switch has separate corner tokens, `--switch-radius` and `--switch-thumb-radius`.

[Corners by role](/docs/developers/themes/tokens#corners) lists the classes that read each corner token.

## Set the density {#density}

```css title="theme.css"
.hs-shell {
  --space: 3.5px;
}
```

`--space` is the unit of every length in the window, 4px by default. Every inset, gap, offset, line height and part size is a multiple of it, written `calc(var(--space) * n)`. So are the size tokens: the rows, the controls, the rail, the tabs and the gaps between tiles. A new unit changes the density of the whole app. Everything keeps its proportions, so nothing overlaps.

To resize one family of parts without the rest, set the token that sizes it. The **Note** column of the token table gives each value at the default unit:

| Token                                                                   | Sizes                                                                                                  |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `--h-ctl`, `--h-ctl-md`, `--h-ctl-lg`                                   | The height of buttons, fields and selects.                                                             |
| `--pad-row-y`, `--pad-row-x`, `--pad-card`, `--pad-ctl`, `--gap-stack`  | The padding of rows, cards and controls, and the gaps.                                                 |
| `--session-row-height`, `--subagent-row-height`, `--project-row-height` | The rows of a conversation list, such as Ash's sidebar.                                                |
| `--w-rail`, `--icon-ctl-rail`                                           | The rail at the window's left edge, and the square plates of its app icons.                            |
| `--h-tab`, `--gap-tile`, `--edge`                                       | A tile's tabs, the gap between tiles, and the edge between the window's sides, the rail and the tiles. |
| `--h-lane-low`                                                          | The row of tabs over a tile that is not at the top of the window.                                      |
| `--content-width`, `--w-sidebar`                                        | The column of the chat and Settings, and the navigation of Settings and Help.                          |

A unit such as 3.5px puts some lengths between two pixels. If a list must land on whole pixels, set its tokens to whole values, as [Compact](/docs/developers/themes/examples#compact) does for the rows of a conversation list.

These lengths do not use the unit:

- hairlines and borders (`--bw`)
- the switch
- the top row of a tile, which is as tall as the system's window buttons
- pictures shown at their natural size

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

When you scale the type, scale every size with it, also the sizes used in only one place. Otherwise a title can end up smaller than the text under it.

The chat text size comes from the user's **Chat text size** setting, `--chat-size`, so do not set it. To ship a font with your theme, put it in [`fonts/`](/docs/developers/themes#sets). Do not set `--font-app` to a font the user may not have.

## Set the glass and shadows {#glass}

The window is glass over a tinted background with a few soft colour blobs, a gloss and a fine grain. These tokens shape it:

| Token                                                                                              | Sets                                                                                                                                              |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--glassa`, `--tipa`                                                                               | How opaque the window's glass is, and the glass of tooltips, menus, sheets and dialogs. The user's **Glass opacity** setting scales both.         |
| `--blur-surface`, `--blur-overlay`, `--blur-sheet`, `--blur-tip`                                   | The `backdrop-filter` of surfaces such as the composer and menus, of overlays such as dialogs and sheets, of the window's glass, and of tooltips. |
| `--fadeL`, `--gloss`, `--grain`                                                                    | The background blobs, the gloss over the window, and the grain. `none` and `0` turn them off.                                                     |
| `--shadow-pop`, `--shadow-float`, `--shadow-modal`, `--shadow-drag`, `--shadow-raise`, `--wshadow` | The shadows of menus, floating cards, dialogs, a dragged part, a raised control and the window.                                                   |
| `--bw`, `--ring`, `--focus`, `--gloss-edge`                                                        | The border width, the inset ring of a card or a field, the ring of a focused control, and the light along the top edge of a surface.              |

`--gloss-edge` is a single shadow layer, and rules combine it with other shadows. To turn it off, set it to `0 0 transparent`, not `none`.

Some of these tokens are built from colours that belong to the [colourway](/docs/developers/themes/colourways): the colours of the blobs, the light of the gloss and the tint of the window's shadow. A colourway changes those colours but not their shape. The shadows of menus, cards, dialogs and dragged parts belong only to your theme, colour included. If one colour does not suit both schemes, give them a value per scheme, as [Cupertino](/docs/developers/themes/examples#cupertino) does.

## Set the motion {#motion}

Every small change in Hearthscale moves quickly, on one decelerating curve, `--ease-out`. This includes a hover background, a tooltip or a menu that fades in, and a field's placeholder that moves aside. The hover background of `hs-hovbox` and `hs-hovbox-ink`, used for the buttons in a lane and the rows of a menu, fades in on `--dur` and goes at once. So when the pointer moves quickly down a list, no row stays highlighted.

These changes are cuts, with no motion:

- a menu that closes
- a tile that closes, swaps, maximizes or restores
- content that appears

| Token                     | Times                                                                                                                                         |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `--dur`                   | A hover, a fade, a menu coming in, and a move inside a strip or the rail, such as the card that glides from tab to tab, or the switch. 150ms. |
| `--dur-slow`              | A tile or a tab that opens, a meter that fills, the chevron of a work block. 230ms.                                                           |
| `--dur-stagger`           | The delay between the buttons of the ladder as they rise. The ladder is the column of buttons that unfolds above the rail's system button.    |
| `--dur-scroll`            | The time a label that is too long for its place takes to scroll by one pixel.                                                                 |
| `--ease-out`              | The curve of every move.                                                                                                                      |
| `--tab-grow-hover`        | How much wider a hovered tab grows, as a factor.                                                                                              |
| `--press`, `--press-fade` | What the icon inside a pressed button does: a transform, and its opacity. `none` and `1` by default.                                          |
| `--hov-lift`              | What a hovered button, row or chip does: a transform. `none` by default.                                                                      |

Looping animations, such as the spinning mark of a working conversation, have separate periods: `--dur-spin`, `--dur-shine` and `--dur-flash`. They stop when the computer asks for reduced motion, whatever period your theme gives them.

When the computer asks for reduced motion, Hearthscale sets the duration of every move to `0s`: `--dur`, `--dur-slow`, `--dur-stagger` and `--dur-scroll`. Every change is then a cut. A token you set on `.hs-shell` overrides that. So if your theme sets any of these four tokens, set them again for reduced motion, and only those. `--press` and `--hov-lift` are not moves. You can choose to turn them off there too, as Cupertino does with its press:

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

A theme can give its corners a CSS [`corner-shape`](https://developer.mozilla.org/docs/Web/CSS/corner-shape), such as `superellipse(1.1)` for the continuous corners of macOS. Hearthscale leaves the corner shape to your theme, with one limit. In the browser engine that Hearthscale runs on, backdrop blur stops working inside an app view when the view's frame, `.hs-surface`, has a superellipse corner. Menus and sheets inside the view then lose their frosted glass and show the rows under them.

If you shape every corner, give `.hs-surface` a round one:

```css title="theme.css"
.hs-shell,
.hs-shell * {
  corner-shape: superellipse(1.1);
}

.hs-surface {
  corner-shape: round;
}
```

To check, open a menu inside an app view, such as a row's menu in Ash, and make sure it is still frosted.
