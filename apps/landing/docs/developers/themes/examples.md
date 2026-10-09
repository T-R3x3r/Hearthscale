---
title: 'Examples: Compact and Cupertino'
description: Two themes, one that sets a few tokens and one that changes the whole look, read line by line.
---

Two themes show the range. Compact makes Hearthscale denser with a few tokens and no class rules. Cupertino gives it the look of macOS with tokens, rules on the public classes, a colourway for each scheme, an icon set and a font. Clone either one and start the [development desktop](/docs/developers/themes#develop) on its folder to change it and watch each save.

## Compact {#compact}

[Compact](https://github.com/T-R3x3r/hearthscale-compact) is the reference theme: a `manifest.json` and this `theme.css`, and nothing else.

```css title="theme.css"
/* Compact: a denser Hearthscale. It sets the shape, space and type tokens
   only, so the glass, depth, motion and every colourway stay as they are. */
.hs-shell {
  /* One smaller corner for every rounded box. */
  --r: 6px;

  /* The scale's unit. Every inset, gap, offset and part size of the shell
     is a count of it, the control heights and the frame included, so this
     one value tightens the whole app. */
  --space: 3.5px;

  /* The rows of a conversation list in whole pixels, which the unit
     alone would put between two. */
  --session-row-height: 25px;
  --subagent-row-height: 23px;
  --project-row-height: 27px;

  --lh-body: 1.4;
  --chat-lh: 1.5;

  --fs-cap: 11px;
  --fs-sm: 11.5px;
  --fs-body: 12px;
  --fs-row: 12.5px;
  --fs-md: 12.5px;
  --fs-dialog: 13px;
  --fs-lead: 14px;
  --fs-title: 16px;
  --fs-hero: 23px;
}
```

What each part does:

- **`--r: 6px`** rounds every box less. The three corner roles default to `--r`, so this one value reaches controls, cards and tiles alike.
- **`--space: 3.5px`** is the whole change of density. Every padding, gap, control height, the rail and the tabs are counts of the unit, so they shrink together, by an eighth, and keep their proportions.
- **The three row tokens** set one family apart. At the unit of 3.5px a conversation row would be 25.375px tall; whole pixels keep a long list on the pixel grid. The rows inside the slots follow their slots.
- **The type tokens** make the text smaller in step with the density. The person's chat text size stays their own.

Compact sets no colour, so every colourway works with it, and no duration, so it needs no reduced-motion block. Because it has only `theme.css`, Appearance offers it as a theme and nowhere else.

## Cupertino {#cupertino}

[Cupertino](https://github.com/T-R3x3r/hearthscale-cupertino) changes the whole look and brings everything a theme folder can hold:

```text
cupertino/
  manifest.json
  theme.css      shape, type, glass, depth and motion, and rules on public classes
  light.css      the light colourway: colours only
  dark.css       the dark colourway: colours only
  icons/         line icons for the interface roles it restyles, and the transcript's in chat/
  fonts/         a font stack, with no font files
```

### Tokens first

`theme.css` starts with tokens. It splits the corner into its roles, sets its own type sizes, sets the rows of a conversation list, makes the glass more solid and turns the blobs, the gloss, the accent's sheen and the grain off, and gives the moves a longer, springier curve:

```css title="theme.css"
.hs-shell {
  --r: 12px;
  --r-ctl: 6px;
  --r-card: 10px;
  --selection: var(--accent);
  --selection-ink: var(--accent-ink);
  --fs-body: 13px;
  --fs-title: 20px;
  --session-row-height: 30px;
  --fadeL: none;
  --gloss: none;
  --accent-sheen: none;
  --glassa: 0.75;
  --grain: 0;
  --blur-surface: blur(16px) saturate(1.5);
  --dur: 160ms;
  --dur-slow: 320ms;
  --ease-out: cubic-bezier(0.32, 0.72, 0, 1);
}
```

This is a shortened copy; the theme sets 36 tokens here. `--selection: var(--accent)` fills a selected row with the accent of whichever colourway the person wears, Cupertino's own blue or another.

### Depth per scheme

The shadows are built differently in each scheme: a white inner bevel over a soft drop in light mode, and a white hairline over a black drop in dark mode. Each sits under its own `data-theme`; here is one of the five shadows:

```css title="theme.css"
.hs-shell[data-theme='light'] {
  --shadow-pop:
    0 0 1px rgba(0, 0, 0, 0.4), inset 0 0 1px 1px #ffffff, 0 8px 16px rgba(0, 0, 0, 0.2);
}

.hs-shell[data-theme='dark'] {
  --shadow-pop:
    0 0 1px rgba(255, 255, 255, 0.3), 0 0 1px rgba(255, 255, 255, 0.5), 0 0 1px rgba(0, 0, 0, 0.4),
    0 8px 16px rgba(0, 0, 0, 0.2);
}
```

### Continuous corners

Every box takes the continuous corner of macOS, except the frame of an app's view, which keeps a round corner so that menus and sheets inside views keep their frosted glass. See [Corner shape and blur](/docs/developers/themes/shape#corner-shape).

```css title="theme.css"
.hs-shell,
.hs-shell * {
  corner-shape: superellipse(1.1);
}

/* A view's frame under a superellipse clip draws no backdrop blur. */
.hs-surface {
  corner-shape: round;
}
```

### Rules on public classes

Where no token reaches, Cupertino selects public classes, and the rules below read their colours through tokens. A menu item under the pointer takes the selection fill, and its description follows the item's ink:

```css title="theme.css"
.hs-menu .hs-mitem:not([data-disabled='true']):hover {
  background: var(--selection);
  color: var(--selection-ink);
}

.hs-menu .hs-mitem:hover :is(.hs-menu-sub, .hs-menu-chip),
.hs-mitem[data-sel='true'] :is(.hs-menu-sub, .hs-menu-chip) {
  color: inherit;
}
```

In light mode, an off switch draws its track from the ink rather than from `--act`, which some colourways set to white:

```css title="theme.css"
.hs-shell[data-theme='light'] :is(.hs-tog:not([data-on='true']), .hs-range) {
  background: color-mix(in srgb, var(--text) 9.4%, transparent);
}
```

### Motion and reduced motion

Because the theme sets `--dur` and `--dur-slow`, it repeats them for reduced motion, so a person who asks for no motion gets cuts. It also turns off its press, which shrinks a pressed mark; `0ms` is the same as `0s`:

```css title="theme.css"
@media (prefers-reduced-motion: reduce) {
  .hs-shell {
    --dur: 0ms;
    --dur-slow: 0ms;
    --press: none;
  }
}
```

### Colourways, icons and font

`light.css` and `dark.css` set colours only, with `--bg` and `--capt` as plain hex colours, and every blob's colour stop `transparent`, so no blobs show even under a theme that draws them. `icons/` holds a Remix Icon line SVG for each interface role and transcript role it restyles; the roles it leaves out keep Hearthscale's marks. `fonts/manifest.json` names a stack that starts with SF Pro where it is installed, and ships no font file, because Apple's fonts may not be redistributed.

A person who chooses Cupertino as a theme wears all of it. They can then keep its shape with another colourway, or wear its colourway over another shape.
