---
title: Themes
description: Writing a theme — the folder shape, the 42 tokens, the four cascade layers, the classes a theme may select on, what a theme cannot change, and the check that refuses a bad one.
section: Extending
order: 110
---

A theme is a folder a person writes. There is no editor for one inside
Hearthscale and there will not be: a theme is CSS, a manifest and, if it wants
them, drawings and font files. Choosing one is described on the
[Appearance](/docs/appearance/#theme) page; this page is for making one.

## The folder {#folder}

Drop a folder into the themes directory — the **Themes folder** button on the
Appearance page opens it — and it appears without a restart. Everything in it
is optional except the manifest.

```
<themes>/<folder>/
  manifest.json     { "name": "Cupertino", "author": "Alexis C" }   required
  theme.css         the shape sheet                optional
  light.css         the light colours              optional
  dark.css          the dark colours               optional
  icons/            manifest.json + <role>.svg     optional
  fonts/            manifest.json + face files     optional
  LICENSE.txt       the notice of what it ports    optional
```

The manifest is a `name` and an optional `author`, and nothing else — no
version, no minimum application version. **What a folder is, is read from the
files in it, not from a field:**

- a folder with `theme.css` appears in the **Theme** picker;
- a folder with `light.css` and `dark.css` appears in the **colourway** grid;
- a folder with `icons/` offers an entry in the **icon set** picker;
- a folder with `fonts/` offers an entry in the **font** picker.

A folder may do all four, and picking it in the Theme grid sets exactly the
axes it brings and leaves the others as they were.

While you are writing one, edits to the theme you are currently wearing are
picked up as you save, in about a tenth of a second. A folder arriving or
leaving the themes directory is noticed too. An edit inside a theme's `icons/`
or `fonts/` subfolder is read the next time that theme is selected.

Two things silently cost people an afternoon and are worth saying once. A
sheet saved as UTF-8 **with a byte order mark** loses its first selector, as
does an icon or font `manifest.json` saved the same way. And a token written
as an expression over another custom property names nothing that a preview
tile can resolve, so it draws as if the token were absent.

## The tokens {#tokens}

A theme writes custom properties on the shell, and there are **42** of them
beyond the colour set a colourway already owns:

| Group           | Count | What is in it                                                                |
| --------------- | ----- | ---------------------------------------------------------------------------- |
| Shape           | 6     | The radii — controls, rows, marks, cards, round, and the small one           |
| Border          | 1     | The hairline width. Set it to `0` for a theme with no hairlines              |
| Depth           | 6     | The shadows — pop, float, modal, drag — the focus-adjacent ring, and a raise |
| Material        | 5     | The four blur strengths and the grain image                                  |
| Type            | 16    | Twelve sizes, three weights, and the conversation's line height              |
| Motion          | 4     | Three durations and one easing curve                                         |
| Hover and press | 3     | The press transform, its fade, and the hover lift                            |
| Focus           | 1     | The keyboard focus ring                                                      |

They all land on the shell, except the conversation line height. A theme may
also scope any of them to the light scheme or the dark scheme separately.

There is no corner-shape token, no icon-size token, and no spacing, row-height
or density token — and there will not be one. A mark's size and a row's
rhythm are layout, and layout stays the product's. Density is reached, where a
theme should reach it at all, through the class rules below.

## The four layers {#layers}

Hearthscale declares its cascade layers in this order:

```css
@layer hs.base, hs.theme, hs.colourway, hs.guard;
```

A theme's `theme.css` is injected into `hs.theme`, and a colourway's sheet
into `hs.colourway`. So a theme beats the base look whatever its specificity,
and a colourway beats the theme's colours whatever its specificity — which is
why the two pickers compose without either knowing the other exists. `hs.guard`
is last and holds nothing but the pinned rules described below.

## The classes {#classes}

Beyond the tokens, a theme may select on the `hs-*` class names Hearthscale
publishes in its design system. Those names are versioned API, and a theme
that selects on one is not reaching into an implementation detail.

The limit to understand is this: **an inline style beats any stylesheet, so a
theme reaches a property through a token unless the resting value lives in the
class rule.** No selector, at any specificity, in any layer, beats a
non-important inline declaration. Every `hs-*` class a theme is expected to
restyle has its resting colour, background, radius, border, shadow and
geometry in the class rule for exactly this reason; an element that carries no
class keeps its value inline, and a theme reaches it through the token only.

## What a theme cannot change {#limits}

**The approval surfaces.** A theme is arbitrary CSS in the same window as
everything else, and a theme that hid a confirmation's text, or shrank a
Cancel button to nothing while leaving the confirming one, would make a person
approve something they cannot read. So the confirmation dialog, the permission
row and the switch inside one have their display, visibility, opacity, pointer
events, position, font size and colour pinned in `hs.guard`, which is declared
after the theme's layer. A colourway still recolours them, because the colours
are variables and variables inherit. A theme cannot unset them.

**The window caption glyphs**, beyond their colour. **The avatar rig.** The
application's icon, its name and the operating system's own menus, which
belong to the operating system rather than to a stylesheet. **The interface
size**, which is page zoom rather than a theme axis. And an app's own view: a
theme's CSS reaches the shell, and an app realm is told which scheme is in
force and nothing more.

## The check {#lint}

A theme must stay offline and must not break out of its layer, so every sheet
is read before it is applied, and a failure names the file and the line. A
sheet is refused when it holds:

- `@import`, or a `url()` pointing at `http`, `https` or `//` — the client
  reads nothing off the network, which is the whole promise;
- `!important`, which would beat the colourway layer above it;
- the approval-surface class names, named directly;
- unbalanced braces. A theme's sheet is wrapped in its layer by
  concatenation, so one stray closing brace would end the wrapper early and
  drop every rule after it out of any layer at all. The check counts braces
  outside strings and comments and refuses a sheet that does not end at depth
  zero, or that would reach depth zero before its end.

A colourway is checked too: a background or caption colour that is not a plain
colour is reported, because the window frame cannot read anything else.

A theme that fails is listed with its reason on its tile and cannot be picked.
A theme that fails while you are wearing it paints the built-in look and says
so on the page — the reason is never swallowed. A folder that failed the check
is not indexed by settings search either, so it cannot be reached by accident.

## An example {#example}

Hearthscale ships one theme beside the built-in look — Cupertino, by Alexis C,
under the MIT licence, with its notice in the folder beside the files it
covers. It is a complete example of all four axes at once: a shape sheet, a
light and a dark sheet, an icon set and a font set, the last of which names
the operating system's own faces and bundles none, because that typeface
cannot be redistributed.
