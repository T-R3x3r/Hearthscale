---
title: Themes
description: Writing a theme — the folder shape, the styling tokens, the four cascade layers, the classes a theme may select on, what a theme cannot change, and the check that refuses a bad one.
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

A theme writes custom properties on the shell, including these groups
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

Virtual sidebar rows have explicit height tokens: `--session-row-height`,
`--subagent-row-height`, `--project-row-height`, and `--selection-bar-height`.
Their styled slots are measured so scrolling follows the chosen density. Keep
each slot a positive, uniform height and avoid margins on the slot itself.

`--selection` and `--selection-ink` control selected rows. Switches expose
`--switch-radius`, `--switch-thumb-radius`, `--switch-thumb`, and
`--switch-thumb-on`. Other component geometry is styled through its classes.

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

**Native surfaces and content.** Operating system window controls, system
menus, the application's identity, and the avatar artwork belong to their own
renderers. A theme styles Hearthscale's UI, not websites opened in the browser
or the contents of a document. Interface size remains a user's page-zoom choice.

**Approval operability.** Confirmation and permission surfaces expose their
colours, typography, spacing, and shapes to themes. The final guard layer pins
presence and interaction properties. This does not sandbox arbitrary CSS;
install themes from authors you trust.

**Embedded apps.** App realms receive the selected theme, colourway, fonts,
glass setting, text size, and zoom. Apps build inside the supplied theme root
with the shared UI library, so those choices reach their controls too.

## The check {#lint}

A theme must stay offline and must not break out of its layer, so every sheet
is read before it is applied, and a failure names the file and the line. A
sheet is refused when it holds:

- `@import`, or a `url()` pointing at `http`, `https` or `//` — the client
  reads nothing off the network, which is the whole promise;
- `!important`, which would beat the colourway layer above it;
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

[Cupertino](https://github.com/T-R3x3r/hearthscale-cupertino) is the installable
example, inspired by Alexis C's MIT-licensed Obsidian Cupertino theme. Download
the release archive, extract its `cupertino` folder into the Themes folder,
and select it in Appearance. The desktop bundles a verified release of these
same files. User folders take precedence over bundled folders of the same name.

The repository contains CSS, light and dark colourways, Remix Icon sets,
font-stack manifests, licences, and scripts to regenerate icons and package a
release. Apple font files are not distributed; the stack uses installed faces.
There is no theme marketplace installation yet.
