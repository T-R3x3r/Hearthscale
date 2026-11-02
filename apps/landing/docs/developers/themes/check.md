---
title: Check a theme
description: Check your theme across eight combinations of theme, colourway and scheme, including contrast, layout and motion.
---

Check your theme across schemes and colourways, including dialogs, menus and
app views. [Develop the theme](/docs/developers/themes#develop) in your
themes folder, and open an app to inspect its views.

## Combinations to check {#matrix}

| Theme       | Colourway | Dark | Light |
| ----------- | --------- | ---- | ----- |
| Yours       | Ember     | 1    | 2     |
| Yours       | Ocean     | 3    | 4     |
| Hearthscale | Ember     | 5    | 6     |
| Hearthscale | Ocean     | 7    | 8     |

These are eight combinations. If your theme includes a colourway, also check
it with your theme and the built-in shape in both schemes.

## Surfaces to check {#surfaces}

- Frame: rail, tooltips, system controls, tabs, previews, tile menu and four tiles.
- Conversation: tables, code, expanded tools, attachments, model/level menus,
  and `@` and `/` lists.
- Approvals: docked cards and floating requests.
- Settings: all pages, Appearance and search.
- Help, Marketplace and Account.
- App views: selected rows, menus, dialogs and browser controls.

## What to look for {#look}

Check text contrast, light-mode edges, clipped text in narrow tiles, focus,
hover, pressed, disabled, error and empty states. Menus inside app views must
retain blur; see [Continuous corners](/docs/developers/themes/shape#corner-shape).

Try tab and tile actions with reduced motion enabled. Check that native frame
and caption colours match from startup. Run `hearthscale pack` before publishing;
Appearance reports invalid CSS with its file and line.

## Check text contrast {#text}

Body text needs at least **4.5:1** contrast in both schemes. This includes
messages, links, composers, menus, list rows, documentation, fields and text
on accent fills. Dim text, placeholders and disabled labels can be below
that target but must remain readable.

Measure against the combined background, including glass, hover and selection
fills. Use matching [ink tokens](/docs/developers/themes/tokens#text), such as
`--selection-ink` on `--selection`.

### Measure a contrast ratio {#ratio}

[Enable desktop debugging](/docs/developers/start/workflow#views), open
`chrome://inspect` in Chrome or Edge and inspect the window.

1. Use the element picker on text. Solid backgrounds show a **Contrast** ratio.
2. For glass or gradients, open the text colour swatch in **Styles**, expand
   contrast details and sample the background beside the text with the eyedropper.
3. Use **:hov** to force hover or focus states and measure again.

For dark ink, check the gradient's darkest point; for light ink, its lightest.
Adjust the relevant token in `theme.css`, `light.css` or `dark.css` until it
meets the target.
