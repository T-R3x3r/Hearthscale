---
title: Colourways, light and dark
description: Write the colours of each scheme so they work over any theme, and give a theme's own tokens a value per scheme.
---

A colourway is the palette of the window: `light.css` holds the colours of light mode and `dark.css` the colours of dark mode. Hearthscale wears one of the two at a time, for the scheme in effect, and a person can choose a different colourway for each scheme. A colourway composes with any theme, so a person can wear yours over Cupertino's shape, or Cupertino's over yours.

## Write a colourway {#write}

Each sheet sets colour tokens on `.hs-shell`:

```css title="dark.css"
.hs-shell {
  --bg: #10151b;
  --text: #e8edf2;
  --mut: #9aa6b2;
  --accent: #3fa7a0;
  --accent-ink: #04201e;
}
```

A colourway sets colours only: the tokens whose **Colourway** column says yes in the [token table](/docs/developers/themes/tokens#all). They are the background and the colours of its blobs (`--bg`, `--fade-1` to `--fade-6`), the tints of the glass (`--glassrgb`, `--tiprgb`, `--panergb`), the surfaces and lines, the text, the states, the accent with its gradients, glow and ink, the chat's bubble and chips, the diff, the scrims, the gloss, and the tint of the window's shadow. Some of these colours carry their own transparency, such as `--hov` or a blob's colour stops, and the accent's two gradients are whole gradients: they are still the colourway's. How opaque the glass is, the shadows of menus, cards and dialogs, the grain, and where the blobs sit and how large they are belong to the theme, so a theme's depth stays whatever colourway a person wears.

Hearthscale does not refuse a token that is not a colour in a colourway, but it would override the shape of every theme worn with it: keep to colours.

A token you leave out keeps the value the worn theme gives it, or else the built-in value of that scheme. Start from a whole palette when you change the background and the text together, so that no built-in colour is left on a background it was not chosen for. Set `--link` whenever you set `--accent`: in light mode the built-in `--link` is a fixed dark orange, so a colourway that leaves it out shows its links in that colour.

:::callout{type="warn" title="Two colours must be plain"}
Write `--bg` and `--capt` as plain colours: in hex, with three to eight digits, or as `rgb()` or `rgba()`; never as `var()`, `color-mix()`, `hsl()`, `oklch()` or a colour name. The window's frame paints `--bg` before any style sheet applies, and the window's caption buttons draw their symbols in `--capt`. The frame reads the two only from the worn colourway, so set them there and not in `theme.css`. Hearthscale refuses a colourway that writes either one any other way: its tile in Appearance names the file and the line.
:::

### The colours whose names say little {#names}

| Token                                | Colours                                                                                                         |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `--win`, `--winb`                    | The solid surface of the window's panels, such as the chat and the terminal, and its border.                    |
| `--card`, `--cardb`                  | A card or a field on that surface, and its border.                                                              |
| `--line`, `--sline`                  | A divider, and a stronger line, such as the rule beside a quote.                                                |
| `--hov`, `--hov-page`                | The plate under the pointer on glass, and on a page's own content such as Settings.                             |
| `--act`, `--btnhov`                  | The plate of a pressed or active control, and of a hovered button. `--act` is white in light mode.              |
| `--plate`, `--plate-menu`            | The fill of a settings card and its rows, and of a menu or dialog over the window.                              |
| `--selection`, `--selection-ink`     | The fill and the ink of a selected row or menu item.                                                            |
| `--bubu`, `--bubut`                  | The bubble of a sent message, and its text.                                                                     |
| `--glimmer`, `--glossline`           | The light line along the top of a glass button and the switch, and along the top edge of glass.                 |
| `--mark-hi`, `--mark-lo`             | The two stops of the Hearthscale mark's gradient, so the mark takes the colourway's accent.                     |
| `--accent-grad`, `--accent-grad-off` | The accent as a fill, on the send button and a solid rung of the ladder, and on a send button that cannot send. |
| `--barbg`                            | An address or search field while you type in it.                                                                |

Each `--fade-1` to `--fade-6` is the colour stops of one blob, from its centre out, such as `rgba(31, 111, 209, 0.3) 0%, rgba(31, 111, 209, 0.16) 40%, rgba(31, 111, 209, 0) 85%`; write `transparent` for no blob. The token table cuts a long value short with `…`; your checkout holds every value whole in `packages/ui/src/theme.css`.

### Start from a palette {#start}

You do not have to write every colour by hand. In **Settings → Appearance**, the **New colourway** tile at the end of the **Colourways** row makes one from an accent per scheme: choose its light orb and its dark orb, pick an accent for each, name it, and choose **Save colourway**. Hearthscale writes a folder with a manifest, `light.css` and `dark.css` into the themes folder, with a whole palette derived from the accents, and wears it in both schemes. Copy the two sheets into your folder and change what you want. The colourways that ship with Hearthscale are in your checkout under `apps/desktop/resources/themes`.

## Light and dark in a theme {#schemes}

A token that your `theme.css` sets on `.hs-shell` holds in both schemes, and wins over the built-in light value. To give a token of your theme one value in each scheme, such as a shadow that is a soft drop in light mode and a hairline in dark mode, set it per scheme:

```css title="theme.css"
.hs-shell[data-theme='light'] {
  --shadow-pop: 0 0 1px rgba(0, 0, 0, 0.4), 0 8px 16px rgba(0, 0, 0, 0.2);
}

.hs-shell[data-theme='dark'] {
  --shadow-pop: 0 0 1px rgba(255, 255, 255, 0.3), 0 8px 16px rgba(0, 0, 0, 0.2);
}
```

`data-theme` is always `light` or `dark`: the scheme in effect, also when the person follows the system. The root of the window and the root of every app's view carry it, so the same rule reaches both. To see the other scheme, choose **Light** or **Dark** in **Settings → Appearance**.

A theme may also set colour tokens, as defaults: a colourway that sets the same token wins, because its layer comes later, and a token the colourway leaves out keeps your theme's value. Cupertino sets `--selection: var(--accent)`, and the colourways that ship with Hearthscale leave `--selection` out, so a selected row takes the accent of whichever of them is worn.

## Keep a theme readable in any colourway {#any}

Your theme will be worn with colourways you have never seen. Read every colour in your class rules through a token, such as `var(--accent)`, `var(--text)` or `color-mix(in srgb, var(--text) 10%, transparent)`, and write no colour of your own into a class rule. Then each colourway recolours your theme as a whole.

Check what a token means before you rely on it. Cupertino's own switch rule draws an off switch's track on `--act`. That looks right under Cupertino's colourway, but `--act` is white in light mode in Hearthscale's palette and in most colourways, and there the track disappears on a white page. So Cupertino draws the track in light mode from the ink instead, with `color-mix(in srgb, var(--text) 9.4%, transparent)`, which reads on any light page.

[Check a theme](/docs/developers/themes/check) shows how to look at your theme in both schemes and under the colourways that ship with Hearthscale.

The Hearthscale Server's window wears the colourway too: it reads the worn colourway's `light.css` and `dark.css` from the themes folder, never from a development folder, and does not wear a theme's shape.
