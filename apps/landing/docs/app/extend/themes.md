---
title: Make a theme
description: Create a local theme with CSS, colours and optional assets.
---

A theme is a folder containing a **manifest.json** and CSS files. Start with a small change, then check it in both light and dark mode.

Install a theme from the [Marketplace](/docs/marketplace), then choose **Apply**. Marketplace themes receive automatic updates.

To install a local theme, open **Settings → Appearance → Themes folder** and put its extracted folder there.

## Create the folder {#folder}

```text
soft-corners/
  manifest.json
  theme.css
  light.css
  dark.css
```

Only the manifest is required, and its **id** is the folder's name. Include the files for the parts you want to provide.

```json title="manifest.json"
{
  "id": "soft-corners",
  "name": "Soft corners",
  "version": "1.0.0",
  "description": "Rounder corners, the same colours.",
  "author": "Your name"
}
```

To list the theme in the Marketplace, add a **payment** kind and see [packaging](/docs/developers/publish/packaging#theme).

## Change the shape {#tokens}

A **theme.css** file makes the folder available as a theme. Use published tokens for shapes, type, depth and motion.

```css title="theme.css"
.hs-shell {
  --r: 18px;
}
```

Select the theme in Appearance. This example makes every corner rounder and keeps the current colours. **--r** sets every corner at once, and **--r-ctl**, **--r-card** and **--r-tile** set the corners of controls, cards and tiles apart.

**--space** is the density of the whole app: every gap, padding and row height is a count of it. The default is 4px; a value such as 3.5px makes everything a little tighter.

## Add colourways {#colours}

Use **light.css** and **dark.css** for the two palettes. Colourway tiles can be chosen independently of the shape theme.

Use literal colour values for **--bg** and **--capt**: the native window frame and preview tiles read those values outside the normal CSS cascade.

The source checkout's **packages/ui/src/theme.css** contains the built-in palette. Start from a complete, readable palette when changing backgrounds and text together.

## Understand the layers {#layers}

Hearthscale orders its stylesheet layers as **hs.base**, **hs.theme**, **hs.colourway**, then **hs.guard**. Your theme sheet is placed in the theme layer; colourways can override its colours.

The guard layer preserves essential approval visibility and interaction. Themes are still code you choose to install, not a sandbox for arbitrary CSS.

## Use published classes {#classes}

The source checkout's **packages/ui/CLASSES.md** lists published **hs-** class names. Prefer tokens where a component exposes them. Do not depend on generated selectors or the DOM structure of a particular app's content.

## Keep the files local {#lint}

Hearthscale rejects **@import**, remote **url()** references, **!important** and unbalanced braces. A rejected theme remains listed with the reason so you can fix it.

Fonts and icon sets can be included in **fonts/** and **icons/** with their own manifests. Use the source checkout's existing sets as the format reference.

## Check the result {#limits}

Read a long conversation, open Settings and inspect an approval card in both schemes. Check keyboard focus, selected rows, disabled controls, error text and narrow tiles.

Changing a theme must not hide an approval's meaning or controls. Browser pages, document contents and native operating-system controls are separate surfaces.

Save edits to a selected stylesheet to see them reload. Reselect the theme after changing nested font or icon assets.
