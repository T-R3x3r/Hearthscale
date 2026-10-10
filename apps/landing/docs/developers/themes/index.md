---
title: Make a theme
description: Change the corners, spacing, type, glass, motion, colours, icons and fonts of the whole Hearthscale window with a folder of style sheets.
---

A theme changes how the whole Hearthscale window looks: its corners, spacing, type, glass, shadows and motion, its colours in light and dark mode, and, if you want, its icons and fonts. A theme is a folder of CSS files and a manifest, with no code to run.

Your theme reaches every part through **tokens**, the CSS custom properties that Hearthscale reads for every length, colour and duration, and through the public `hs-*` class names. The views that apps package read the same tokens and classes, so they wear your theme too; see [Apps wear the theme](/docs/developers/themes/classes#views). Start with tokens: one value, such as the corner radius or the spacing unit, changes every part that reads it.

## The folder {#folder}

```text
soft-corners/
  manifest.json
  theme.css
  light.css
  dark.css
  icons/
  fonts/
```

Only `manifest.json` is required. The other files decide where your folder shows up in **Settings → Appearance**:

| File                    | What it holds                                                                           | Appearance offers the folder as |
| ----------------------- | --------------------------------------------------------------------------------------- | ------------------------------- |
| `theme.css`             | Shape, spacing, type, glass, depth and motion: tokens, and rules on the public classes. | A theme                         |
| `light.css`, `dark.css` | The colours of each scheme. Provide both.                                               | A colourway                     |
| `icons/`                | An icon set: one SVG for each role it replaces.                                         | An icon set                     |
| `fonts/`                | A font: the interface and code font stacks, and any font files.                         | A font                          |

The four are independent. A person can wear your theme's shape with another colourway, or your colourway with the built-in shape. When they choose your folder in the theme picker, Hearthscale wears everything the folder supplies at once, and the built-in colourway, icons and font where it supplies none, and each picker can then be changed on its own.

```json title="manifest.json"
{
  "id": "soft-corners",
  "name": "Soft corners",
  "version": "1.0.0",
  "description": "Rounder corners, the same colours.",
  "author": "Your name"
}
```

`id`, `name`, `version` and `description` are required, and none may be empty. The `id` is lowercase kebab-case, such as `soft-corners`. Hearthscale shows the `version` as you write it, and a release's tag must match it. `author` is optional, and not empty when you give it. A Marketplace listing also needs `payment`, which is `free`, `optional` or `paid`; see [Package a theme](/docs/developers/publish/packaging#theme). The manifest takes no other fields: Hearthscale refuses a manifest with a field it does not know, and names the field.

## Write it in the development desktop {#develop}

The development desktop reads your theme straight from its folder and applies every save at once, without a restart. Set it up as [Set up your environment](/docs/developers/start/setup) describes, then:

::::steps
:::step

### Make the folder

Write the manifest above and a first `theme.css`:

```css title="theme.css"
.hs-shell {
  --r: 18px;
}
```

`--r` is the corner of every rounded box in the window.
:::
:::step

### Start the development desktop on it

Name your folder in `HEARTHSCALE_DEV_THEME`:

```sh tab="macOS and Linux"
HEARTHSCALE_DEV_THEME="$HOME/themes/soft-corners" pnpm --filter @hearthscale/desktop dev
```

```powershell tab="Windows"
$env:HEARTHSCALE_DEV_THEME = "$HOME\themes\soft-corners"
pnpm --filter @hearthscale/desktop dev
```

The folder may have any name, such as the name of your repository: Hearthscale knows it by its manifest's `id`, and lists it ahead of an installed theme with the same `id`.
:::
:::step

### Wear it

Open **Settings → Appearance** and choose your theme. Hearthscale keeps the choice, so the next start wears it again.
:::
:::step

### Edit and save

Save any file in the folder: a style sheet, the manifest, an icon or a font. The development desktop reads the folder again and applies it in place. The window, every tab and every app's view change together, and nothing reloads.
:::
::::

:::callout{type="info" title="Only a development build"}
The installed Hearthscale ignores `HEARTHSCALE_DEV_THEME`. Your choice in Appearance is saved in the preference that every Hearthscale on the computer shares: an installed Hearthscale that starts without your folder finds no theme with that `id` and goes back to the built-in look.
:::

A style sheet that fails the [lint](/docs/developers/themes/classes#lint) is not worn, and neither are the other style sheets of its folder. Its tile on the Appearance page names the file, the line and the reason, and the save that fixes it wears the theme again. When the folder has no manifest that Hearthscale can read, the terminal where you started the development desktop says why.

## Icons and fonts {#sets}

An icon set is an `icons/` folder with a `manifest.json` that names it, `{ "name": "Soft corners" }`, and one monochrome SVG for each role it replaces, named `<role>.svg`, such as `search.svg` or `gear.svg`. Hearthscale draws each one as a mask in the colour of the text around it, so draw it in one colour on a transparent background. A role you leave out keeps the built-in mark. The marks of the transcript's tool calls are a second set of roles, in `icons/chat/`. Every mark names its role in the two role tables of your checkout, `packages/ui/src/shell-icons.tsx` for the interface and `packages/ui/src/chat-icons.tsx` for the transcript. [Cupertino's icons](https://github.com/T-R3x3r/hearthscale-cupertino/tree/main/icons) are a set to start from. An icon set changes the marks of Hearthscale's own interface; the views of apps draw their own icons from the Remix Icon font, which a set does not replace.

A font is a `fonts/` folder with a `manifest.json`:

```json title="fonts/manifest.json"
{
  "name": "Soft corners",
  "app": "\"Atkinson Hyperlegible\", system-ui, sans-serif",
  "mono": "ui-monospace, Menlo, Consolas, monospace",
  "faces": [
    { "family": "Atkinson Hyperlegible", "file": "atkinson-regular.woff2", "weight": 400 },
    { "family": "Atkinson Hyperlegible", "file": "atkinson-bold.woff2", "weight": 700 }
  ]
}
```

`name` and `app`, the interface font stack, are required. `mono`, the code font stack, is optional. `faces` names the font files beside the manifest, in `woff2`, `woff`, `ttf` or `otf`, with their `family`, `weight` and `style`; the weight is `400` and the style `normal` unless you say otherwise. A font that only names stacks, as Cupertino's does, needs no files. The font reaches the window and the views that apps package. Ship only fonts whose licence allows it.

A set does not have to come in a theme. **Settings → Appearance → Interface** has an **Icons folder** and a **Fonts folder** button. Put a folder that holds what `icons/` or `fonts/` holds, its manifest included, into one of the two, and it shows in the **Icon set** or **Font** list under its manifest's name.

Hearthscale reads a style sheet as text and puts it into the window, so a relative `url()` in your CSS does not point into your folder. Bring fonts through `fonts/`, and write a small picture into the sheet as a `data:` URL. In an SVG, write the quotes around its `xmlns` address as `%27`, as in `xmlns=%27http://www.w3.org/2000/svg%27`: the lint reads a quoted `http:` address as a remote one and refuses the sheet.

## Install it {#install}

To wear your theme in an installed Hearthscale, choose **Themes folder** in **Settings → Appearance** and put your folder there, named after its `id`: Hearthscale lists a folder in the themes folder only when its name is the `id` its manifest names. The themes folder is in the folder that every Hearthscale program on the computer shares:

| System  | Themes folder                                             |
| ------- | --------------------------------------------------------- |
| Windows | `%LOCALAPPDATA%\Hearthscale\shared\themes`                |
| macOS   | `~/Library/Application Support/Hearthscale/shared/themes` |
| Linux   | `~/.local/share/hearthscale/shared/themes`                |

A saved change to the sheets of the theme you wear there applies at once as well. After you change its icons or fonts, choose the theme again.

To share it, [package it](/docs/developers/publish/packaging#theme) and [publish it to the Marketplace](/docs/developers/publish). A person who installs it from the Marketplace gets it in the same themes folder, and wears it with **Apply** on its Marketplace page or by choosing it in Appearance. Each later version you publish replaces it without asking, when the desktop starts and every six hours. The Marketplace never replaces a folder of the person's own that has the same name, so remove your development copy from the themes folder before you install your published theme.

## Next steps

::::cards
:::card{title="Tokens" href="/docs/developers/themes/tokens" icon="code-s-slash-line"}
Every token, its default, its light value and who may set it.
:::
:::card{title="Shape, density and motion" href="/docs/developers/themes/shape" icon="expand-up-down-line"}
Corners, the spacing unit, type, glass and the moves.
:::
:::card{title="Colourways, light and dark" href="/docs/developers/themes/colourways" icon="lightbulb-line"}
Colours for each scheme that work over any theme.
:::
:::card{title="Classes and layers" href="/docs/developers/themes/classes" icon="file-text-line"}
The public classes, the cascade layers and what the lint refuses.
:::
:::card{title="Check a theme" href="/docs/developers/themes/check" icon="check-line"}
Every surface in eight looks, the way Hearthscale checks its own.
:::
:::card{title="Examples" href="/docs/developers/themes/examples" icon="book-open-line"}
Compact and Cupertino, line by line.
:::
::::
