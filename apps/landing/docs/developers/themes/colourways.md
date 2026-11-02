---
title: Make a colourway
description: Create a light and dark palette that works with any theme, and set theme tokens for each colour scheme.
---

Colourways provide `light.css` and `dark.css`. Users can choose one per scheme
and combine either with any theme.

## Write a colourway {#write}

Set colour tokens on `.hs-shell`:

```css title="dark.css"
.hs-shell {
  --bg: #10151b;
  --text: #e8edf2;
  --mut: #9aa6b2;
  --accent: #3fa7a0;
  --accent-ink: #04201e;
}
```

Use tokens marked **Colourway** in the [reference](/docs/developers/themes/tokens#all).
They include translucent colours and accent gradients. Glass opacity, shadows
other than window-shadow tint, grain and background layout belong to themes.
The validator does not enforce this separation.

Omitted tokens retain the theme or built-in value. Start with a complete
palette when changing backgrounds and text. `--link` follows `--accent` in
both schemes unless you set it.

:::callout{type="warn" title="Window frame colours"}
Set `--bg` and `--capt` in the colourway using hex, `rgb()` or `rgba()`.
The native frame cannot read variables, colour names or other colour functions.
Unsupported values are rejected with a file and line number.
:::

### Colour token reference {#names}

| Token                                | Colours                                                                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--win`, `--winb`                    | The solid surface of the window's panels, such as the chat and the terminal, and its border.                                                     |
| `--card`, `--cardb`                  | A card or a field on that surface, and its border.                                                                                               |
| `--line`, `--sline`                  | A divider, and a stronger line, such as the rule next to a quote.                                                                                |
| `--hov`, `--hov-page`, `--hov-plate` | The hover background on glass, on page content such as Settings, and on a settings card.                                                         |
| `--pressed`                          | The plate of a button or an icon button while the pointer presses it.                                                                            |
| `--act`, `--btnhov`                  | The background of a pressed or active control, and of a hovered button. `--act` is a translucent white in light mode.                            |
| `--plate`, `--plate-menu`            | The fill of a settings card and its rows, and of a menu, dialog, tooltip or tab hover card over the window.                                      |
| `--selection`, `--selection-ink`     | The fill and the ink of a selected row or menu item.                                                                                             |
| `--bubu`, `--bubut`                  | The bubble of a sent message, and its text.                                                                                                      |
| `--glimmer`, `--glossline`           | The light line along the top of a glass button and of the switch, and along the top edge of glass.                                               |
| `--mark-hi`, `--mark-lo`             | The two stops of the Hearthscale mark's gradient, so the mark takes the colourway's accent.                                                      |
| `--mark-grad`                        | The Hearthscale mark's fade from `--mark-hi` to `--mark-lo`. Use it for any gold fill that is not a call to action, such as the bars of a chart. |
| `--accent-grad`, `--accent-grad-off` | The accent as the fill of a call to action: the send button, a primary button and the update on the rail, and a send button that cannot send.    |
| `--barbg`                            | An address or search field while you type in it.                                                                                                 |

`--fade-1` through `--fade-6` contain blob colour stops; `transparent` hides
a blob. Complete default values are in the UI kit's `dist/ui.css`.

### Start from a generated palette {#start}

1. Open **Settings → Appearance → New colourway**.
2. Pick light and dark accents.
3. Name it and choose **Save colourway**.

Hearthscale writes a manifest and both stylesheets in the themes folder and
applies them. Copy the stylesheets to your theme and edit them. On Windows,
the built-in palettes are in `%LOCALAPPDATA%\Programs\Hearthscale\resources\themes`.

## Set theme tokens for each scheme {#schemes}

A `.hs-shell` declaration applies to both schemes. Override per scheme:

```css title="theme.css"
.hs-shell[data-theme='light'] {
  --shadow-pop: 0 0 1px rgba(0, 0, 0, 0.4), 0 8px 16px rgba(0, 0, 0, 0.2);
}

.hs-shell[data-theme='dark'] {
  --shadow-pop: 0 0 1px rgba(255, 255, 255, 0.3), 0 8px 16px rgba(0, 0, 0, 0.2);
}
```

`data-theme` is always `light` or `dark`, including when following the system.
It appears on the window and packaged view roots. Colourway declarations
override theme colours; omitted tokens retain the theme's values.

## Keep a theme readable in any colourway {#any}

Read colours through tokens in class rules. A fixed colour can disappear
against another palette. For example, a light-mode off-switch track can use
`color-mix(in srgb, var(--text) 9.4%, transparent)` instead of `--act`, which
may be translucent white.

[Check both schemes](/docs/developers/themes/check) with several palettes.
The Server reads installed or built-in colourways, never a development theme
folder, and does not use theme shapes.
