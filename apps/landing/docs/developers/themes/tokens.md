---
title: Token reference
description: Every token a theme or a colourway can set, with its default and its light value, generated from Hearthscale's built-in stylesheet.
---

Every length, colour, shadow, blur and duration in Hearthscale is a token: a CSS custom property set on `.hs-shell`, the root of the window and of every app view. Hearthscale's built-in rules read these tokens. When your theme sets a token, every part that reads it changes, in app views too.

```css title="theme.css"
.hs-shell {
  --r: 8px;
  --space: 3.5px;
  --fs-body: 12px;
}
```

Set tokens first. Select a [class](/docs/developers/themes/classes) only for what no token reaches, or to change one family of parts without the rest.

## Who can set a token {#who}

- **A theme**, in `theme.css`, can set every token except two kinds:
  - Tokens that Hearthscale writes while it runs, such as `--gs` for the user's glass opacity and `--chat-size` for their chat text size.
  - Tokens built from `--gs`, such as `--glass`, `--pane` and `--tipbg`. Set their inputs instead: `--glassrgb` and `--glassa` for `--glass`, `--panergb` for `--pane`, and `--tiprgb` and `--tipa` for `--tipbg`.
- **A colourway**, in `light.css` and `dark.css`, sets colours only, some of them with transparency, and the accent's gradients. How opaque the glass is, the shadows, the grain and the layout of the background belong to the theme. So your theme's glass and depth stay when a user picks another colourway with it. See [Make a colourway](/docs/developers/themes/colourways).

A token you set on `.hs-shell` applies in both schemes. To give a token one value in light mode and another in dark mode, see [Set light and dark values in a theme](/docs/developers/themes/colourways#schemes).

## Text colour tokens {#text}

`--text`, `--mut` and `--dim` colour text on the window's surfaces. `--link` colours links in that text. A light scheme sets `--link` darker than the accent where the accent is too faint to read.

Each fill that holds text has a matching text colour, called an ink:

| Fill                                          | Ink                                                                  |
| --------------------------------------------- | -------------------------------------------------------------------- |
| `--selection`                                 | `--selection-ink`                                                    |
| The accent                                    | `--accent-ink`                                                       |
| `--bubu`                                      | `--bubut`                                                            |
| `--bad`                                       | `--bad-ink`                                                          |
| A scrim                                       | `--scrim-ink`                                                        |
| The picture of a Marketplace kind or category | `--market-hero-ink`. `--market-hero-brightness` can dim the picture. |

Body text in `--text`, `--mut`, `--link` or an ink needs a contrast of at least 4.5 to 1 against the background under it. `--dim` is for text that can be below that. [Check text contrast](/docs/developers/themes/check#text) lists which text that is and shows how to measure a ratio.

## All tokens {#all}

Each build of Hearthscale generates this table from the built-in stylesheet, and this page shows it unchanged. Your checkout has the same table in `packages/ui/TOKENS.md`. Where the table cuts a value short with `…`, `packages/ui/src/theme.css` has the whole value. The UI kit, `@hearthscale/app-ui`, ships the table as `dist/TOKENS.md`.

A value that reads `var(--space)` is a multiple of the spacing unit; see [Set the density](/docs/developers/themes/shape#density). [Shape, density and motion](/docs/developers/themes/shape) and [Tokens with unclear names](/docs/developers/themes/colourways#names) explain the less obvious tokens.

::include{file="packages/ui/TOKENS.md" section="Every token"}

## Corners by role {#corners}

::include{file="packages/ui/TOKENS.md" section="Corners by role"}
