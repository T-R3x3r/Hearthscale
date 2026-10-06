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

A colourway sets colours only: the tokens whose **Colourway** column says yes in the [token table](/docs/developers/themes/tokens#all). They are the background and its blobs' colour stops (`--bg`, `--fade-1` to `--fade-6`), the tints of the glass (`--glassrgb`, `--tiprgb`, `--panergb`), the surfaces and lines (`--win`, `--card`, `--line` and their borders), the text (`--text`, `--mut`, `--dim`), the states (`--hov`, `--act`, `--selection`, `--ok`, `--warn`, `--bad`), the accent and its gradients, glow and ink, the chat's bubble and chips, the diff, the scrims, and the colours inside the gloss and the window's shadow. How opaque the glass is, how far a shadow reaches and how the blobs are laid out belong to the theme, so a theme's depth stays whatever colourway a person wears.

A token you leave out keeps the built-in value of that scheme. Start from a whole palette when you change the background and the text together, so that no built-in colour is left on a background it was not chosen for.

:::callout{type="warn" title="Two colours must be plain"}
Write `--bg` and `--capt` as plain colours, in hex such as `#10151b` or as `rgb()` or `rgba()`, never as `var()`, `color-mix()`, `hsl()` or a colour name. The window's frame paints `--bg` before any style sheet applies, and the window's caption buttons draw their symbols in `--capt`. Hearthscale refuses a sheet that writes either one any other way and names the file and the line.
:::

### Start from a palette {#start}

You do not have to write sixty colours by hand. In **Settings → Appearance**, the empty tile in the colourway row makes one from an accent per scheme: name it, choose the two accents, and choose **Save colourway**. Hearthscale writes a folder with a manifest, `light.css` and `dark.css` into the themes folder, with every colour token derived from the accents. Copy the two sheets into your folder and change what you want. The colourways that ship with Hearthscale are in your checkout under `apps/desktop/resources/themes`.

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

The root of the window and the root of every app's view carry `data-theme`, so the same rule reaches both.

A theme may also set colour tokens, as defaults: a colourway the person wears sets them again, in a later layer, and wins. Cupertino sets `--selection: var(--accent)`, so a selected row takes the accent of whatever colourway is worn.

## Keep a theme readable in any colourway {#any}

Your theme will be worn with colourways you have never seen. Read every colour in your class rules through a token, such as `var(--accent)`, `var(--text)` or `color-mix(in srgb, var(--text) 10%, transparent)`, and write no colour of your own into a class rule. Then each colourway recolours your theme as a whole.

Check what a token means before you rely on it. Cupertino draws an off switch on `--act`, which looks right under its own colourway, but some colourways set `--act` to white in light mode, where the switch then disappears on a white page. Cupertino draws it in light mode from the ink instead, with `color-mix(in srgb, var(--text) 9.4%, transparent)`, which reads on any light page.

[Check a theme](/docs/developers/themes/check) shows how to look at your theme in both schemes and under the colourways that ship with Hearthscale.

The Hearthscale Server's window wears the colourway too, read from the themes folder; it does not wear a theme's shape.
