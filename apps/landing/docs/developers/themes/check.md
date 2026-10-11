---
title: Check a theme
description: Look at every surface in eight combinations of theme, colourway and scheme, as Hearthscale checks its themes, and know what to look for.
---

A theme reaches every part of the window, including parts you may not see while you write it: a dialog, a full menu, a sheet inside an app view. Hearthscale's themes are checked on every surface in a set of combinations, and you can check yours the same way.

## Combinations to check {#matrix}

Look at each surface in eight combinations: both schemes, your theme and the built-in one, and two colourways.

| Theme       | Colourway | Dark | Light |
| ----------- | --------- | ---- | ----- |
| Yours       | Ember     | 1    | 2     |
| Yours       | Ocean     | 3    | 4     |
| Hearthscale | Ember     | 5    | 6     |
| Hearthscale | Ocean     | 7    | 8     |

Ember and Ocean ship with Hearthscale; choose them in **Settings → Appearance**. The built-in theme next to yours shows what your theme changed, and what it should have left alone. If your folder includes a colourway, look at it as a ninth and tenth combination, and look at your colourway with the built-in shape.

[Work in the development desktop](/docs/developers/themes#develop), so a fix shows as soon as you save it. To keep the development desktop away from your conversations, start it with `HEARTHSCALE_DATA_ROOT` set to a separate folder, as [Set up your environment](/docs/developers/start/setup) describes. Then link an app or two, such as [your first app](/docs/developers/start/first-app), so you have app views to look at.

## Surfaces to check {#surfaces}

Open each of these in every combination:

- **The frame**: the rail with an app's tooltip, the system button with its buttons unfolded (the ladder), a tile with several tabs and the card that shows when you hover a tab, the tile menu, and four tiles side by side.
- **A conversation**: a long answer with a table and code, a tool call opened in the transcript, the composer with an attached file, the model, level and attach menus, and the `@` and `/` lists.
- **Approvals**: a request on the composer, and one floating over a tile.
- **Settings**: every page, Appearance scrolled to the end, and a search.
- **Help, the Marketplace and Account**.
- **App views**: a sidebar with a selected row, a row's menu, a sheet or a dialog inside a view, and the Browser's address field over a web page. The web page itself is not themed.

## What to look for {#look}

- **Text on every background.** A selected row, a menu item under the pointer, the accent button and a selected chip each put text on a fill. Check each against the [contrast target](#text), in both schemes.
- **Edges in light mode.** Menus, cards and the composer need a visible edge or shadow on a white page.
- **Density.** Nothing overlaps and no text is cut off, also in a narrow tile. Split a tile until it is as small as it gets.
- **Frosted glass inside views.** Open a menu inside an app view. If the rows under it show through, see [Continuous corners and blur](/docs/developers/themes/shape#corner-shape).
- **States.** Keyboard focus, hover, pressed, disabled, an error message and an empty list.
- **Motion.** Open and close tabs and tiles, and drag a tab. Then turn on your computer's reduced-motion setting: every change must become a cut.
- **The window frame's colours.** With your colourway, the window's background and its caption buttons match the page from the first frame.

If Hearthscale rejects a stylesheet, its tile in Appearance shows the reason; see [What the lint rejects](/docs/developers/themes/classes#lint). Before you publish, run `hearthscale pack` on your folder. It runs the same lint as the Marketplace scan.

## Check text contrast {#text}

Body text needs a contrast of at least 4.5 to 1 against the background under it. This applies in both schemes, with your colourway, and with every colourway that ships with Hearthscale. Body text is the text a user reads:

- an answer with its links, and the user's messages in a conversation
- the composer's text
- the labels of settings rows, and menu items
- the rows of lists and sidebars, a selected row and the row under the pointer included
- the body of the documentation
- the text in a field
- text on the accent fill, such as the accent button and a selected chip

Dim text, a placeholder and the label of a disabled control can be below the target. Check that they are still readable.

The background under the text is everything the window paints there, on top of the window's background, `--bg`: a panel, a glass or translucent fill, a hover background, a selection. Each fill that holds text has a matching ink, such as `--selection-ink` on `--selection` and `--accent-ink` on the accent. [Text colour tokens](/docs/developers/themes/tokens#text) lists them all.

### Measure a contrast ratio {#ratio}

The development desktop has the Chromium developer tools, which measure contrast for you. Start it with a debugging port, as [Debug a view](/docs/developers/start/workflow#views) describes. Open `chrome://inspect` in Chrome or Edge, and choose **inspect** under the window.

1. Choose the element picker, then point at the text. Over a solid background, such as a card or the composer, the **Contrast** line of the tooltip shows the ratio. A check mark shows once the text meets the AA level, which for text of body size is 4.5 to 1.
2. Over glass, a fade or a gradient, the developer tools cannot compose the background, and the tooltip shows no ratio. Select the text's element, and in **Styles** choose the swatch next to its `color`. Open the contrast details of the colour picker, and pick the background with their eyedropper, right next to the text. The picker shows the ratio and draws the line where the colour reaches 4.5 to 1, so you can see how far a token has to move.
3. To measure a row under the pointer or a focused control, select its element and force the state with **:hov** in **Styles**. The tooltip and the colour picker follow the forced state.

Over a gradient, such as the accent button, the background changes from one edge of the text to the other. Pick the darkest point under the text for dark ink, and the lightest point for light ink.

If a ratio is too low, change a token value in your `theme.css`, `light.css` or `dark.css`, never a class rule. Move it only as far as it takes to reach the target, so the look stays the same.
