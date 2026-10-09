---
title: Check a theme
description: Look at every surface in eight looks, the way Hearthscale checks its own themes, and know what to look for.
---

A theme reaches every part of the window, including parts you will not see while you write it: a dialog, a full menu, a sheet inside an app's view. Hearthscale checks its own themes on a matrix of looks, every surface in each, and you can check yours the same way.

## The matrix {#matrix}

Look at each surface in eight looks: both schemes, your theme and the built-in one, and two colourways.

| Theme       | Colourway | Dark | Light |
| ----------- | --------- | ---- | ----- |
| Yours       | Ember     | 1    | 2     |
| Yours       | Ocean     | 3    | 4     |
| Hearthscale | Ember     | 5    | 6     |
| Hearthscale | Ocean     | 7    | 8     |

Ember and Ocean ship with Hearthscale; choose them in **Settings → Appearance**. The built-in theme beside yours shows what your theme changed and what it should have left alone. If your folder brings its own colourway, look at it as a ninth and tenth look, and at your colourway over the built-in shape.

[Write the theme in the development desktop](/docs/developers/themes#develop), so a fix shows the moment you save it. To keep the development desktop away from your own conversations, start it with `HEARTHSCALE_DATA_ROOT` naming a folder of its own, as [Set up your environment](/docs/developers/start/setup) describes; then link an app or two, such as [your first app](/docs/developers/start/first-app), so its views are there to look at.

## The surfaces {#surfaces}

Visit each of these in every look:

- **The frame**: the rail with an app's tooltip, the ladder opened, a tile with several tabs and the card that shows when you hover a tab, the tile menu, and four tiles side by side.
- **A conversation**: a long answer with a table and code, a call opened in the transcript, the composer with an attached file, the model, level and attach menus, and the `@` and `/` lists.
- **Approvals**: a request docked on the composer, and one floating over a tile.
- **Settings**: every page, Appearance scrolled to the end, and a search.
- **Help, the Marketplace and Account**.
- **Apps' views**: a sidebar with a selected row, a row's menu, a sheet or a dialog inside a view, and the Browser's address field over a web page. The web page itself keeps its own look.

## What to look for {#look}

- **Text on every plate.** A selected row, a menu item under the pointer, the accent button and a selected chip each put text on a fill. Check each against the [contrast target](#text), in both schemes.
- **Edges in light mode.** Menus, cards and the composer need a visible edge or shadow against a white page.
- **Density.** Nothing overlaps and no text is cut, in a narrow tile as well: split a tile until it is as small as it gets.
- **Frosted glass inside views.** Open a menu inside an app's view. If the rows under it show through, see [Corner shape and blur](/docs/developers/themes/shape#corner-shape).
- **States.** Keyboard focus, hover, pressed, disabled, an error message and an empty list.
- **Motion.** Open and close tabs and tiles, and drag a tab. Then turn on your computer's reduced-motion setting: every change must become a cut.
- **The frame's colours.** With your colourway, the window's background and its caption buttons match the page from the first frame.

A sheet that Hearthscale refuses shows its reason on its tile in Appearance; see [What the lint refuses](/docs/developers/themes/classes#lint). Before you publish, run `hearthscale pack` on your folder, which runs the lint the Marketplace's scan runs.

## Text on every plate {#text}

Body text keeps a contrast of at least 4.5 to 1 against the plate under it, in both schemes, with your colourway and with every colourway that ships with Hearthscale. Body text is the text a person reads: an answer with its links and their own message in a conversation, the composer's text, the labels of settings rows, menu items, the rows of lists and sidebars, a selected row and the row under the pointer included, the documentation's body, the text in a field, and text on the accent fill, such as the accent button and a selected chip.

Dim text, a placeholder and the label of a disabled control may sit below the target; read them all the same.

The plate is everything the window paints under the text, composed over the window's background, `--bg`: a panel, a glass or translucent fill, a hover plate, a selection. Each fill that carries text has its own ink, such as `--selection-ink` on `--selection` and `--accent-ink` on the accent; [The text tokens](/docs/developers/themes/tokens#text) names them all.

### Read a ratio {#ratio}

The development desktop gives you the developer tools of Chromium, which measure contrast for you. Start it with a debugging port, as [Debug a view](/docs/developers/start/workflow#views) describes, open `chrome://inspect` in Chrome or Edge, and choose **inspect** under the window.

1. Choose the element picker, then point at the text. Over a solid plate, such as a card or the composer, the tooltip's **Contrast** line gives the ratio, with a check mark once the text meets the AA level, which for text of body size is 4.5 to 1.
2. Over glass, a fade or a gradient, the developer tools cannot compose the plate and the tooltip shows no ratio. Select the text's element, and in **Styles** choose the swatch beside its `color`. Open the colour picker's contrast details and pick the background with their eyedropper, on the plate right beside the text. The picker shows the ratio and draws the line where the colour reaches 4.5 to 1, so you can see how far a token has to move.
3. To read a row under the pointer or a focused control, select its element and force the state with **:hov** in **Styles**. The tooltip and the colour picker follow the forced state.

Over a gradient, such as the accent button, the plate changes from one edge of the text to the other: pick the darkest point under the text for dark ink, and the lightest for light ink.

When a ratio is too low, change a token value in your `theme.css`, `light.css` or `dark.css`, never a class rule, and move it only as far as reaches the target, so the look stays.
