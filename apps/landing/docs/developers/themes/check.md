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
- **Apps' views**: a sidebar with a selected row, a row's menu, a sheet or a dialog inside a view, and a web page in the Browser.

## What to look for {#look}

- **Text on every plate.** A selected row, a menu item under the pointer, the accent button and a selected chip each put text on a fill. Read every line of them, the dim ones included, in both schemes.
- **Edges in light mode.** Menus, cards and the composer need a visible edge or shadow against a white page.
- **Density.** Nothing overlaps and no text is cut, in a narrow tile as well: split a tile until it is as small as it gets.
- **Frosted glass inside views.** Open a menu inside an app's view. If the rows under it show through, see [Corner shape and blur](/docs/developers/themes/shape#corner-shape).
- **States.** Keyboard focus, hover, pressed, disabled, an error message and an empty list.
- **Motion.** Open and close tabs and tiles, and drag a tab. Then turn on your computer's reduced-motion setting: every change must become a cut.
- **The frame's colours.** With your colourway, the window's background and its caption buttons match the page from the first frame.

A sheet that Hearthscale refuses shows its reason on its tile in Appearance; see [What the lint refuses](/docs/developers/themes/classes#lint).
