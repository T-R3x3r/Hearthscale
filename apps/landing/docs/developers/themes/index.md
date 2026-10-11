---
title: Make a theme
description: Change the corners, spacing, type, glass, motion, colours, icons and fonts of Hearthscale with a folder of stylesheets.
---

A theme changes how Hearthscale looks: corners, spacing, type, glass, shadows, motion, the colours of light and dark mode, and optionally icons and fonts. A theme is a folder with a manifest and CSS files. It runs no code.

A theme works through **tokens** and the public `hs-*` class names. Tokens are the CSS custom properties that Hearthscale reads for every length, colour and duration. App views read the same tokens and classes, so your theme applies to them too; see [Themes in app views](/docs/developers/themes/classes#views). Start with tokens: one value, such as the corner radius or the spacing unit, changes every part that reads it.

## Files in a theme folder {#folder}

```text
soft-corners/
  manifest.json
  theme.css
  light.css
  dark.css
  icons/
  fonts/
```

Only `manifest.json` is required. Each other file adds the folder to a list in **Settings → Appearance**:

| File                    | What it holds                                                                       | Appearance lists the folder as |
| ----------------------- | ----------------------------------------------------------------------------------- | ------------------------------ |
| `theme.css`             | Shape, spacing, type, glass, depth and motion: tokens, and rules on public classes. | A theme                        |
| `light.css`, `dark.css` | The colours of each scheme. Provide both.                                           | A colourway                    |
| `icons/`                | An icon set: one SVG for each role it replaces.                                     | An icon set                    |
| `fonts/`                | A font: the interface and code font stacks, and any font files.                     | A font                         |

The four parts are independent. A user can combine your theme's shape with another colourway, or your colourway with the built-in shape. When a user chooses your folder under **Theme**, Hearthscale applies everything in the folder at once, and the built-in colourway, icons and font for anything the folder lacks. The user can then change each part separately.

## Write the manifest {#manifest}

```json title="manifest.json"
{
  "id": "soft-corners",
  "name": "Soft corners",
  "version": "1.0.0",
  "description": "Rounder corners, the same colours.",
  "author": "Your name"
}
```

- `id`, `name`, `version` and `description` are required, and none of them can be empty.
- The `id` is lowercase kebab-case, such as `soft-corners`.
- Hearthscale shows the `version` as you write it. A release tag must match it.
- `author` is optional. If you give it, it cannot be empty.
- A Marketplace listing also needs `payment`: `free`, `optional` or `paid`. See [Package a theme](/docs/developers/publish/packaging#theme).

The manifest takes no other fields. If it has a field that Hearthscale does not know, Hearthscale rejects the manifest and names the field.

## Work on a theme in the development desktop {#develop}

The development desktop reads your theme from its folder and applies each save at once, with no restart. Set it up as [Set up your environment](/docs/developers/start/setup) describes, then:

::::steps
:::step

### Create the folder {#make-the-folder}

Write the manifest above and a first `theme.css`:

```css title="theme.css"
.hs-shell {
  --r: 18px;
}
```

`--r` is the corner radius of every rounded box in the window.
:::
:::step

### Start the development desktop with your theme {#start-the-development-desktop-on-it}

Set `HEARTHSCALE_DEV_THEME` to your folder:

```sh tab="macOS and Linux"
HEARTHSCALE_DEV_THEME="$HOME/themes/soft-corners" pnpm --filter @hearthscale/desktop dev
```

```powershell tab="Windows"
$env:HEARTHSCALE_DEV_THEME = "$HOME\themes\soft-corners"
pnpm --filter @hearthscale/desktop dev
```

The folder can have any name, such as the name of your repository. Hearthscale identifies the folder by the `id` in its manifest, and lists it before an installed theme with the same `id`.
:::
:::step

### Choose your theme {#wear-it}

Open **Settings → Appearance** and choose your theme. Hearthscale saves the choice, so the theme is still applied at the next start.
:::
:::step

### Edit and save

Save any file in the folder: a stylesheet, the manifest, an icon or a font. The development desktop reads the folder again and applies the change in place. The window, every tab and every app view change together, and nothing reloads.
:::
::::

:::callout{type="info" title="Development builds only"}
The installed Hearthscale ignores `HEARTHSCALE_DEV_THEME`. Your choice in Appearance is saved in a preference that every Hearthscale on the computer shares. If an installed Hearthscale starts without your folder, it finds no theme with that `id` and goes back to the built-in look.
:::

If a stylesheet fails the [lint](/docs/developers/themes/classes#lint), Hearthscale applies no stylesheet from that folder. The folder's tile on the Appearance page shows the file, the line and the reason. The save that fixes the problem applies the theme again. If the folder has no manifest that Hearthscale can read, the terminal where you started the development desktop prints why.

## Add icons and fonts {#sets}

An icon set is an `icons/` folder that holds:

- a `manifest.json` with the name of the set: `{ "name": "Soft corners" }`
- one monochrome SVG for each role it replaces, named `<role>.svg`, such as `search.svg` or `gear.svg`

Hearthscale draws each icon as a mask in the colour of the text around it, so draw it in one colour on a transparent background. A role you leave out keeps the built-in icon. The icons of tool calls in the transcript are a second set of roles, in `icons/chat/`. Your checkout lists every role in two tables: `packages/ui/src/shell-icons.tsx` for the interface and `packages/ui/src/chat-icons.tsx` for the transcript. [Cupertino's icons](https://github.com/T-R3x3r/hearthscale-cupertino/tree/main/icons) are a set to start from.

An icon set changes only the icons of Hearthscale's interface. App views draw their icons from the Remix Icon font, which an icon set does not replace.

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

| Field   | What it holds                                                                                                                            |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `name`  | The name of the font. Required.                                                                                                          |
| `app`   | The interface font stack. Required.                                                                                                      |
| `mono`  | The code font stack. Optional.                                                                                                           |
| `faces` | The font files next to the manifest, in `woff2`, `woff`, `ttf` or `otf`, each with its `file`, `family`, `weight` and `style`. Optional. |

A face's `weight` is `400` and its `style` is `normal` unless you set them. A font that only names stacks, as Cupertino's does, needs no files. The font applies to the window and to app views. Ship only fonts whose licence allows it.

An icon set or a font does not have to be part of a theme. Under **Settings → Appearance → Interface**, the **Icons folder** and **Fonts folder** buttons open two folders. Put a folder with the same content as `icons/` or `fonts/`, its manifest included, into one of them. It then shows in the **Icon set** or **Font** list, under the name in its manifest.

## Use images and fonts in a stylesheet {#files-in-css}

Hearthscale reads a stylesheet as text and puts it into the window, so a relative `url()` in your CSS does not point into your folder:

- Bring fonts in through `fonts/`.
- Write a small image into the stylesheet as a `data:` URL.
- In an SVG, write the quotes around its `xmlns` address as `%27`, as in `xmlns=%27http://www.w3.org/2000/svg%27`. The lint reads a quoted `http:` address as a remote one and rejects the stylesheet.

## Install a theme {#install}

To use your theme in an installed Hearthscale, choose **Themes folder** in **Settings → Appearance** and put your folder there. Name the folder after the `id` in its manifest: Hearthscale ignores a folder there whose name is not its `id`. The themes folder is in the folder that all Hearthscale programs on the computer share:

| System  | Themes folder                                             |
| ------- | --------------------------------------------------------- |
| Windows | `%LOCALAPPDATA%\Hearthscale\shared\themes`                |
| macOS   | `~/Library/Application Support/Hearthscale/shared/themes` |
| Linux   | `~/.local/share/hearthscale/shared/themes`                |

Changes to the stylesheets of the active theme apply at once here too. After you change its icons or fonts, choose the theme again.

To share your theme, [package it](/docs/developers/publish/packaging#theme) and [publish it to the Marketplace](/docs/developers/publish). A user who installs it from the Marketplace gets it in the same themes folder. They apply it with **Apply** on its Marketplace page, or by choosing it in Appearance. Hearthscale looks for a new version when the desktop starts and every six hours, and replaces the theme without asking.

The Marketplace never replaces a folder of the same name that the user created. Remove your development copy from the themes folder before you install your published theme.

## Next steps

::::cards
:::card{title="Token reference" href="/docs/developers/themes/tokens" icon="code-s-slash-line"}
Every token, its default, its light value and who can set it.
:::
:::card{title="Shape, density and motion" href="/docs/developers/themes/shape" icon="expand-up-down-line"}
Corners, the spacing unit, type, glass and motion.
:::
:::card{title="Make a colourway" href="/docs/developers/themes/colourways" icon="lightbulb-line"}
Colours for light and dark mode that work with any theme.
:::
:::card{title="Classes and layers" href="/docs/developers/themes/classes" icon="file-text-line"}
The public classes, the cascade layers and what the lint rejects.
:::
:::card{title="Check a theme" href="/docs/developers/themes/check" icon="check-line"}
Every surface in eight combinations, as Hearthscale checks its themes.
:::
:::card{title="Examples" href="/docs/developers/themes/examples" icon="book-open-line"}
Compact and Cupertino, line by line.
:::
::::
