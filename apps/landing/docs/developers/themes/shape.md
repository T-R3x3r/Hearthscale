---
title: Shape, density and motion
description: Set the corners, the spacing unit, the type, the glass and depth, and the moves of the whole window.
---

The shape of Hearthscale lives in `theme.css`: the corners, the density, the type, the glass and the shadows, and the motion. Each has a few tokens that every part reads, so a handful of values gives the window a different feel. The [token table](/docs/developers/themes/tokens#all) lists every one with its default.

## Corners {#corners}

`--r` is the corner of every rounded box, 12px by default. Each box takes it through the role that says what the box is:

| Token      | Rounds                                                                  |
| ---------- | ----------------------------------------------------------------------- |
| `--r-ctl`  | Controls: buttons, inputs, rows, the rail's plates, menu items.         |
| `--r-card` | Cards, menus, tooltips, code blocks and pictures.                       |
| `--r-tile` | Tiles and panels, dialogs and sheets, the composer and its drawers.     |
| `--r-sm`   | Boxes under 26px tall, such as a key or inline code: half of `--r-ctl`. |

The three roles default to `var(--r)`, so one value rounds the whole window, and you can still give each role its own:

```css title="theme.css"
.hs-shell {
  --r: 12px;
  --r-ctl: 6px;
  --r-card: 10px;
}
```

Some boxes are shapes rather than rounded boxes: tags, badges and avatars are pills (`--r-pill`), dots and round buttons are circles (`--r-round`), and an app's icon has a corner that scales with it (`--r-icon`). The switch has corners of its own, `--switch-radius` and `--switch-thumb-radius`. [Corners by role](/docs/developers/themes/tokens#corners) lists the classes that read each corner token.

## Density {#density}

`--space` is the unit of every length in the window, 4px by default. Every inset, gap, offset, line height and part size is a count of it, written `calc(var(--space) * n)`, and so are the size tokens: the rows, the controls, the rail, the tabs and the gaps between tiles. Setting the unit changes the density of the whole app, and everything keeps its proportions, so nothing begins to overlap:

```css title="theme.css"
.hs-shell {
  --space: 3.5px;
}
```

To set one family apart, set the token that sizes it. The table's **Note** column gives what each one holds at the default unit:

| Token                                                                   | Sizes                                                                                                  |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `--h-ctl`, `--h-ctl-md`, `--h-ctl-lg`                                   | The height of buttons, fields and selects.                                                             |
| `--pad-row-y`, `--pad-row-x`, `--pad-card`, `--pad-ctl`, `--gap-stack`  | The padding of rows, cards and controls, and the gaps.                                                 |
| `--session-row-height`, `--subagent-row-height`, `--project-row-height` | The rows of a conversation list, such as Ash's sidebar.                                                |
| `--w-rail`, `--icon-ctl-rail`                                           | The rail at the window's left edge, and the square plates of its app icons.                            |
| `--h-tab`, `--gap-tile`, `--edge`                                       | A tile's tabs, the gap between tiles, and the edge between the window's sides, the rail and the tiles. |
| `--h-lane-low`                                                          | The row of tabs over a tile that is not at the window's top.                                           |
| `--content-width`, `--w-sidebar`                                        | The column of the chat and Settings, and the navigation of Settings and Help.                          |

A unit such as 3.5px puts some lengths between two pixels. Where a list should land on whole pixels, set its tokens to whole values, as [Compact](/docs/developers/themes/examples#compact) does for the rows of a conversation list.

A few lengths are not counted in the unit and stay as they are: hairlines and borders (`--bw`), the switch, the top row of a tile, which is as tall as the system's window buttons, and pictures drawn at their own size.

## Type {#type}

| Token                                                     | Sets                                                                       |
| --------------------------------------------------------- | -------------------------------------------------------------------------- |
| `--font-app`, `--font-mono`                               | The interface and code font stacks.                                        |
| `--fs-cap`, `--fs-sm`, `--fs-body`, `--fs-row`, `--fs-md` | Captions, small text, body text, rows and menus.                           |
| `--fs-dialog`, `--fs-lead`, `--fs-title`, `--fs-hero`     | Dialogs, lead lines, page titles and the largest title.                    |
| `--fw-med`, `--fw-semi`, `--fw-strong`                    | The three weights above regular.                                           |
| `--lh-body`, `--chat-lh`                                  | The line height of the interface and of the chat.                          |
| `--fs-mono`, `--fs-mono-xs`                               | Machine text in the interface, such as a path or a count.                  |
| `--fs-page`, `--fs-page-hero`                             | A page's own title, and its large centred form.                            |
| `--fs-wordmark`, `--fs-walk-title`, `--fs-code`           | The wordmark, a walkthrough card's title, and the boxes of a sign-in code. |
| `--fs-docs-*`, `--fs-market-*`                            | The type of Help and of the Marketplace, which the website shares.         |

When you scale the type, scale every size with it, the sizes of single places included, so that no title ends up smaller than the text under it.

The chat's text size is the person's own **Chat text size** setting, `--chat-size`, so leave it to them. To bring a font with your theme, put it in [`fonts/`](/docs/developers/themes#sets) rather than setting `--font-app` to a font the person may not have.

## Glass and depth {#glass}

The window is glass over a tinted background: a few soft colour blobs, a gloss, and a fine grain. These tokens shape it:

| Token                                                                                              | Sets                                                                                                                            |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `--glassa`, `--tipa`                                                                               | How opaque the glass of panels and of tooltips and menus is. The person's **Glass opacity** scales it.                          |
| `--blur-surface`, `--blur-overlay`, `--blur-sheet`, `--blur-tip`                                   | The `backdrop-filter` of panels, overlays, sheets and tooltips.                                                                 |
| `--fadeL`, `--gloss`, `--grain`                                                                    | The background blobs, the gloss over the frame, and the grain. `none` and `0` turn them off.                                    |
| `--shadow-pop`, `--shadow-float`, `--shadow-modal`, `--shadow-drag`, `--shadow-raise`, `--wshadow` | The shadows of menus, floating cards, dialogs, a dragged part, a raised control and the window.                                 |
| `--bw`, `--ring`, `--focus`, `--gloss-edge`                                                        | The border width, the inset ring of a card or a field, the ring of a focused control, and the light along a surface's top edge. |

`--gloss-edge` is one shadow layer that rules list beside others, so turn it off with `0 0 transparent`, never `none`.

Some of these tokens are built from colours that belong to the [colourway](/docs/developers/themes/colourways): the blobs' colours, the gloss's light and the tint of the window's shadow. A person's colourway recolours those without changing their shape. The shadows of menus, cards, dialogs and dragged parts are your theme's whole, colour included, so give them a value per scheme if one colour does not suit both, as [Cupertino](/docs/developers/themes/examples#cupertino) does.

## Motion {#motion}

Every small change in Hearthscale moves quickly: a hover's plate, a tip or a menu fading in, a field's placeholder making way. A menu that closes, a tile that closes or swaps, and content that appears are cuts. Every move runs on one decelerating curve, `--ease-out`.

| Token                     | Times                                                                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `--dur`                   | A hover, a fade, a menu coming in, and a move inside a strip or the rail: the card that glides from tab to tab, the switch. 150ms. |
| `--dur-slow`              | A tile or a tab that opens, a meter filling. 230ms.                                                                                |
| `--dur-stagger`           | The delay between the rungs of the ladder as they rise.                                                                            |
| `--dur-scroll`            | The time a label too long for its place takes to scroll by one pixel.                                                              |
| `--ease-out`              | The curve of every move.                                                                                                           |
| `--tab-grow-hover`        | How much wider a hovered tab grows, as a factor.                                                                                   |
| `--press`, `--press-fade` | What the mark inside a pressed button does: a transform, and its opacity. `none` and `1` by default.                               |
| `--hov-lift`              | What a hovered row or chip does: a transform. `none` by default.                                                                   |

The loops, such as the spinning mark of a working conversation, have periods of their own (`--dur-spin`, `--dur-shine`, `--dur-flash`). They stop when the computer asks for reduced motion, whatever period your theme gives them.

When the computer asks for reduced motion, Hearthscale sets the duration of every move to `0s`: `--dur`, `--dur-slow`, `--dur-stagger` and `--dur-scroll`. Every change is then a cut. A token you set on `.hs-shell` wins over that, so repeat each of these four that your theme sets, and only those, for reduced motion. `--press` and `--hov-lift` are not moves, and turning them off there is your choice, as Cupertino does with its press:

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

## Corner shape and blur {#corner-shape}

A theme may give its corners a CSS [`corner-shape`](https://developer.mozilla.org/docs/Web/CSS/corner-shape), such as the continuous corners of macOS, `superellipse(1.1)`. Hearthscale leaves the corner shape to your theme, with one limit you need to know: in the browser engine Hearthscale runs on, a backdrop blur stops working inside an app's view when the view's frame, `.hs-surface`, has a superellipse corner. Menus and sheets inside the view then lose their frosted glass and show the rows under them.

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

Open a menu inside an app's view, such as a row's menu in Ash, to check that it is still frosted.
