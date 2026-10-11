---
title: 'Examples: Compact and Cupertino'
description: Two themes explained line by line, one that sets a few tokens and one that changes the whole look.
---

Two themes show the range. Compact makes Hearthscale denser with a few tokens and no class rules. Cupertino gives Hearthscale the look of macOS with tokens, rules on public classes, a colourway for each scheme, an icon set and a font. Clone either one and start the [development desktop](/docs/developers/themes#develop) on its folder, to change it and see each save.

## Compact: tokens only {#compact}

[Compact](https://github.com/T-R3x3r/hearthscale-compact) is the reference theme: a `manifest.json` and this `theme.css`, nothing else.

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

- **`--r: 6px`** makes every corner smaller. The three corner roles default to `--r`, so this one value reaches controls, cards and tiles.
- **`--space: 3.5px`** is the whole density change. Every padding, gap and control height, the rail and the tabs are multiples of the unit. So they all shrink together, by an eighth, and keep their proportions.
- **The three row tokens** set one family apart. At a unit of 3.5px, a conversation row would be 25.375px tall. Whole pixels keep a long list on the pixel grid. The list's slots take these heights, and the rows inside follow them.
- **The type tokens** make the text smaller to match the density. The user's **Chat text size** setting still applies.

Compact sets no colour, so every colourway works with it. It sets no duration, so it needs no reduced-motion block. Because it has only `theme.css`, Appearance lists it as a theme and nowhere else.

## Cupertino: a complete theme {#cupertino}

[Cupertino](https://github.com/T-R3x3r/hearthscale-cupertino) changes the whole look and has everything a theme folder can hold:

```text
cupertino/
  manifest.json
  theme.css      shape, type, glass, depth and motion, and rules on public classes
  light.css      the light colourway: colours only
  dark.css       the dark colourway: colours only
  icons/         line icons for the interface roles it restyles, and the transcript's in chat/
  fonts/         a font stack, with no font files
```

### Cupertino's tokens {#tokens-first}

`theme.css` starts with tokens. It splits the corner into its roles, sets type sizes and the rows of a conversation list, and makes the glass more solid. It turns off the blobs, the gloss, the accent's sheen and the grain, and gives the moves longer durations on a springier curve:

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

This is a shortened copy: the theme sets 36 tokens here. `--selection: var(--accent)` fills a selected row with the accent of the active colourway, Cupertino's blue or another one.

### Shadows per scheme {#depth-per-scheme}

Cupertino builds its shadows differently in each scheme: a white inner bevel over a soft drop in light mode, and a white hairline over a black drop in dark mode. Each scheme's values sit under its `data-theme` selector. Here is one of the five shadows:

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

Every box gets the continuous corner of macOS, except the frame of an app view. That frame keeps a round corner, so menus and sheets inside views keep their frosted glass. See [Continuous corners and blur](/docs/developers/themes/shape#corner-shape).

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

Where no token reaches, Cupertino selects public classes, and its rules read their colours through tokens. A menu item under the pointer takes the selection fill, and its description takes the item's ink:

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

In light mode, an off switch draws its track from the text colour, not from `--act`, which some colourways set to white:

```css title="theme.css"
.hs-shell[data-theme='light'] :is(.hs-tog:not([data-on='true']), .hs-range) {
  background: color-mix(in srgb, var(--text) 9.4%, transparent);
}
```

### Motion and reduced motion

Because the theme sets `--dur` and `--dur-slow`, it repeats them for reduced motion, so a user who asks for no motion gets cuts. It also turns off its press, which shrinks the icon of a pressed button. `0ms` is the same as `0s`:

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

- `light.css` and `dark.css` set colours only. `--bg` and `--capt` are plain hex colours. Every blob's colour stop is `transparent`, so no blobs show, even under a theme that draws them.
- `icons/` holds a Remix Icon line SVG for each interface role and transcript role it restyles. The roles it leaves out keep Hearthscale's icons.
- `fonts/manifest.json` names a font stack: the system font on a Mac, SF Pro Text on another computer that has it, and the system's interface font everywhere else. It ships no font file, because Apple's fonts may not be redistributed.

A user who chooses Cupertino as a theme gets all of it. They can then keep its shape with another colourway, or use its colourway with another shape.
