---
title: Make a colourway
description: Write the colours of light and dark mode so they work with any theme, and give your theme's tokens a separate value in each scheme.
---

A colourway is the palette of the window: `light.css` holds the colours of light mode and `dark.css` the colours of dark mode. Hearthscale uses one of the two at a time, for the scheme in effect, and a user can choose a different colourway for each scheme. A colourway works with any theme. A user can combine your colourway with Cupertino's shape, or Cupertino's colourway with yours.

## Write a colourway {#write}

Each stylesheet sets colour tokens on `.hs-shell`:

```css title="dark.css"
.hs-shell {
  --bg: #10151b;
  --text: #e8edf2;
  --mut: #9aa6b2;
  --accent: #3fa7a0;
  --accent-ink: #04201e;
}
```

A colourway sets colours only: the tokens marked yes in the **Colourway** column of the [token table](/docs/developers/themes/tokens#all). They are:

- the background and the colours of its blobs (`--bg`, `--fade-1` to `--fade-6`)
- the tints of the glass (`--glassrgb`, `--tiprgb`, `--panergb`)
- the surfaces and lines, the text and the states
- the accent, with its gradients, the colour of its glow, and its ink
- the chat's bubble and chips, the diff, the scrims and the gloss
- the tint of the window's shadow

Some of these colours are partly transparent, such as `--hov` or the colour stops of a blob, and the accent's two gradients are whole gradients. They still belong to the colourway. The theme owns how opaque the glass is, the shadows of menus, cards and dialogs, the grain, and where the blobs sit and how large they are. So a theme's depth stays the same whatever colourway a user picks.

Hearthscale does not reject a token that is not a colour in a colourway. But that token would override the shape of every theme used with the colourway, so set colours only.

A token you leave out keeps the value that the active theme gives it, or else the built-in value of that scheme. If you change the background and the text together, start from a whole palette, so no built-in colour stays on a background it was not chosen for. Set `--link` whenever you set `--accent`. In light mode the built-in `--link` is a fixed dark orange, so a colourway without it shows its links in that colour.

:::callout{type="warn" title="Plain colours for the window frame"}
Write `--bg` and `--capt` as plain colours: hex with three to eight digits, `rgb()` or `rgba()`. Do not use `var()`, `color-mix()`, `hsl()`, `oklch()` or a colour name. The window's frame paints `--bg` before any stylesheet applies, and the window's caption buttons draw their symbols in `--capt`. The frame reads the two only from the active colourway, so set them there and not in `theme.css`. Hearthscale rejects a colourway that writes either one another way, and its tile in Appearance shows the file and the line.
:::

### Tokens with unclear names {#names}

| Token                                | Colours                                                                                                                                                     |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--win`, `--winb`                    | The solid surface of the window's panels, such as the chat and the terminal, and its border.                                                                |
| `--card`, `--cardb`                  | A card or a field on that surface, and its border.                                                                                                          |
| `--line`, `--sline`                  | A divider, and a stronger line, such as the rule next to a quote.                                                                                           |
| `--hov`, `--hov-page`                | The hover background on glass, and on page content such as Settings.                                                                                        |
| `--act`, `--btnhov`                  | The background of a pressed or active control, and of a hovered button. `--act` is a translucent white in light mode.                                       |
| `--plate`, `--plate-menu`            | The fill of a settings card and its rows, and of a menu or dialog over the window.                                                                          |
| `--selection`, `--selection-ink`     | The fill and the ink of a selected row or menu item.                                                                                                        |
| `--bubu`, `--bubut`                  | The bubble of a sent message, and its text.                                                                                                                 |
| `--glimmer`, `--glossline`           | The light line along the top of a glass button and of the switch, and along the top edge of glass.                                                          |
| `--mark-hi`, `--mark-lo`             | The two stops of the Hearthscale mark's gradient, so the mark takes the colourway's accent.                                                                 |
| `--accent-grad`, `--accent-grad-off` | The accent as a fill, on the send button, a primary button and the **Update** button above the rail's system button, and on a send button that cannot send. |
| `--barbg`                            | An address or search field while you type in it.                                                                                                            |

Each of `--fade-1` to `--fade-6` holds the colour stops of one blob, from its centre out, such as `rgba(31, 111, 209, 0.3) 0%, rgba(31, 111, 209, 0.16) 40%, rgba(31, 111, 209, 0) 85%`. Write `transparent` for no blob. The token table cuts a long value short with `…`. Your checkout has every value whole in `packages/ui/src/theme.css`.

### Start from a generated palette {#start}

You do not have to write every colour by hand. Hearthscale can make a colourway from one accent per scheme:

1. In **Settings → Appearance**, find the **New colourway** tile at the end of the **Colourways** row.
2. Choose its light orb and pick an accent. Then choose its dark orb and pick an accent.
3. Enter a name and choose **Save colourway**.

Hearthscale writes a folder with a manifest, `light.css` and `dark.css` into the themes folder, with a whole palette made from the accents. It applies the new colourway in both schemes. Copy the two stylesheets into your folder and change what you want. The colourways that ship with Hearthscale are in your checkout under `apps/desktop/resources/themes`.

## Set light and dark values in a theme {#schemes}

A token that your `theme.css` sets on `.hs-shell` applies in both schemes, and overrides the built-in light value. To give a token a different value in each scheme, set it under each `data-theme`. For example, a shadow can be a soft drop in light mode and a hairline in dark mode:

```css title="theme.css"
.hs-shell[data-theme='light'] {
  --shadow-pop: 0 0 1px rgba(0, 0, 0, 0.4), 0 8px 16px rgba(0, 0, 0, 0.2);
}

.hs-shell[data-theme='dark'] {
  --shadow-pop: 0 0 1px rgba(255, 255, 255, 0.3), 0 8px 16px rgba(0, 0, 0, 0.2);
}
```

`data-theme` is always `light` or `dark`: the scheme in effect, also when the user follows the system setting. The root of the window and the root of every app view have this attribute, so the same rule reaches both. To see the other scheme, choose **Light** or **Dark** in **Settings → Appearance**.

A theme can also set colour tokens, as defaults. A colourway that sets the same token wins, because its layer comes later. A token the colourway leaves out keeps your theme's value. For example, Cupertino sets `--selection: var(--accent)`, and the colourways that ship with Hearthscale leave `--selection` out. So a selected row takes the accent of whichever of them is active.

## Keep a theme readable in any colourway {#any}

Users will combine your theme with colourways you have never seen. In your class rules, read every colour through a token, such as `var(--accent)`, `var(--text)` or `color-mix(in srgb, var(--text) 10%, transparent)`. Do not write a fixed colour into a class rule. Then each colourway recolours your whole theme.

Check what a token means before you rely on it. Cupertino's switch rule draws the track of an off switch in `--act`. That looks right with Cupertino's colourway. But in Hearthscale's palette and most colourways, `--act` is a translucent white in light mode, and the track disappears on a white page. So in light mode Cupertino draws the track from the text colour instead, with `color-mix(in srgb, var(--text) 9.4%, transparent)`, which shows on any light page.

[Check a theme](/docs/developers/themes/check) shows how to look at your theme in both schemes and with the colourways that ship with Hearthscale.

The Hearthscale Server window uses the colourway too. It reads the active colourway's `light.css` and `dark.css` from the themes folder, or from its copy of the colourways that ship with Hearthscale, never from a development folder. It does not use a theme's shape.
