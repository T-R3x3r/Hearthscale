---
title: Tokens
description: Every token a theme or a colourway may set, with its default and its light value, generated from Hearthscale's own style sheet.
---

Every length, colour, shadow, blur and duration in Hearthscale is a token: a CSS custom property set on `.hs-shell`, the root of the window and of every view that an app packages. Hearthscale's own rules read these tokens, so when your theme sets one, every part that reads it follows, inside the views of apps as well.

```css title="theme.css"
.hs-shell {
  --r: 8px;
  --space: 3.5px;
  --fs-body: 12px;
}
```

Set tokens first. Select a [class](/docs/developers/themes/classes) only for what no token reaches, or to set one family of parts apart.

## Who may set a token {#who}

- **A theme**, in `theme.css`, may set every token except two kinds. Hearthscale writes some as it runs, such as `--gs` for the person's glass opacity and `--chat-size` for their chat text size. Others are built from `--gs`, such as `--glass`, `--pane` and `--tipbg`: set their inputs instead, `--glassrgb` and `--glassa` for `--glass`, `--panergb` for `--pane`, and `--tiprgb` and `--tipa` for `--tipbg`.
- **A colourway**, in `light.css` and `dark.css`, sets colours only, some of them with their own transparency, and the accent's gradients. How opaque the glass is, the shadows, the grain and the layout of the background belong to the theme, so your theme's glass and depth stay when a person wears another colourway with it. See [Colourways, light and dark](/docs/developers/themes/colourways).

A token you set on `.hs-shell` holds in both schemes. To give a token one value in light mode and another in dark mode, see [Light and dark in a theme](/docs/developers/themes/colourways#schemes).

## The text tokens {#text}

`--text`, `--mut` and `--dim` colour text on the window's surfaces, and `--link` colours a link in that text, which a light scheme darkens from the accent where the accent reads too faintly. Each fill that carries text has its own ink: `--selection-ink` on `--selection`, `--accent-ink` on the accent, `--bubut` on `--bubu`, `--bad-ink` on `--bad`, `--scrim-ink` on a scrim, and `--market-hero-ink` on the picture of a Marketplace kind or category, which `--market-hero-brightness` can dim. Body text in `--text`, `--mut`, `--link` or an ink keeps a contrast of at least 4.5 to 1 against the plate under it; `--dim` is for text that may sit below that. [Text on every plate](/docs/developers/themes/check#text) says which text that is and how to read a ratio.

## Every token {#all}

This table is written from Hearthscale's own style sheet at each build, and this page shows it as it is written. Your checkout holds the same table in `packages/ui/TOKENS.md`, and every value whole, where the table cuts one short with `…`, in `packages/ui/src/theme.css`. The UI kit, `@hearthscale/app-ui`, ships the table as `dist/TOKENS.md`. A value that reads `var(--space)` is a count of the spacing unit; see [Density](/docs/developers/themes/shape#density). [Shape, density and motion](/docs/developers/themes/shape) and [Colourways, light and dark](/docs/developers/themes/colourways#names) say what the tokens whose names say little are for.

::include{file="packages/ui/TOKENS.md" section="Every token"}

## Corners by role {#corners}

::include{file="packages/ui/TOKENS.md" section="Corners by role"}
