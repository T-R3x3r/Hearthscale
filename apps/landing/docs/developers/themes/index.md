---
title: Make a theme
description: Change the corners, spacing, type, glass, motion, colours, icons and fonts of Hearthscale with a folder of stylesheets.
---

Themes change Hearthscale through CSS tokens and public `hs-*` classes.
They contain no executable code. Packaged app views receive the same theme.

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

| File                    | What it holds                                                                       | Appearance lists the folder as |
| ----------------------- | ----------------------------------------------------------------------------------- | ------------------------------ |
| `theme.css`             | Shape, spacing, type, glass, depth and motion: tokens, and rules on public classes. | A theme                        |
| `light.css`, `dark.css` | The colours of each scheme. Provide both.                                           | A colourway                    |
| `icons/`                | An icon set: one SVG for each role it replaces.                                     | An icon set                    |
| `fonts/`                | A font: the interface and code font stacks, and any font files.                     | A font                         |

Only `manifest.json` is required. Shape, colourway, icons and fonts can be
chosen independently. Selecting a Theme applies all included parts and uses
built-in defaults for missing ones.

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

`id`, `name`, `version` and `description` must be nonempty. IDs use lowercase
kebab-case. Optional `author` must also be nonempty. Release tags must match
`version`; listings require `payment`: `free`, `optional` or `paid`.
Unknown fields are rejected. See [Packaging](/docs/developers/publish/packaging#theme).

## Develop a theme {#develop}

[Set up the development desktop](/docs/developers/start/setup), then:

::::steps
:::step

### Create the folder {#make-the-folder}

Add the manifest and a stylesheet:

```css title="theme.css"
.hs-shell {
  --r: 18px;
}
```

`--r` controls rounded boxes.
:::
:::step

### Start the development desktop with your theme {#start-the-development-desktop-on-it}

```sh tab="macOS and Linux"
HEARTHSCALE_DEV_THEME="$HOME/themes/soft-corners" pnpm --filter @hearthscale/desktop dev
```

```powershell tab="Windows"
$env:HEARTHSCALE_DEV_THEME = "$HOME\themes\soft-corners"
pnpm --filter @hearthscale/desktop dev
```

The manifest ID identifies the theme and overrides an installed theme with
that ID; the development folder can have any name.
:::
:::step

### Choose your theme {#wear-it}

Select it in **Settings → Appearance**. The choice persists across restarts.
:::
:::step

### Edit and save

Changes to CSS, manifests, icons and fonts apply throughout the window and
app views without reloading tabs.
:::
::::

Installed builds ignore `HEARTHSCALE_DEV_THEME`. Appearance preferences are
shared across builds; an unavailable theme returns to the built-in look.

Invalid CSS disables the folder's stylesheets. Appearance shows the file,
line and reason; fix and save. Unreadable manifests report in the terminal.

## Add icons and fonts {#sets}

An `icons/manifest.json` names the set: `{ "name": "Soft corners" }`.
Add monochrome `<role>.svg` masks on transparent backgrounds. Missing roles
keep built-in icons. Interface roles live in `packages/ui/src/shell-icons.tsx`;
transcript roles in `chat-icons.tsx` use `icons/chat/`.
See [Cupertino's set](https://github.com/T-R3x3r/hearthscale-cupertino/tree/main/icons).
App views' Remix Icon font is unchanged by icon sets.

For fonts, add `fonts/manifest.json`:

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

Faces default to weight 400 and style normal. Stack-only fonts need no files.
Fonts apply to the window and packaged views; include only redistributable files.

Standalone sets go in folders opened by **Appearance → Interface → Icons
folder** or **Fonts folder**, with the same manifests and contents.

## Use images and fonts in a stylesheet {#files-in-css}

Stylesheets are inserted into the window, so relative `url()` paths do not
resolve to the theme folder. Load fonts through `fonts/` and embed small
images as data URLs. In embedded SVG, encode quotes around `xmlns` as `%27`
so the validator does not treat the address as a remote URL.

## Install a theme {#install}

Open **Settings → Appearance → Themes folder** and copy the theme there.
The folder name must match its manifest ID.

| System  | Themes folder                                             |
| ------- | --------------------------------------------------------- |
| Windows | `%LOCALAPPDATA%\Hearthscale\shared\themes`                |
| macOS   | `~/Library/Application Support/Hearthscale/shared/themes` |
| Linux   | `~/.local/share/hearthscale/shared/themes`                |

On Linux, `XDG_DATA_HOME` replaces `~/.local/share` when set. CSS changes
apply immediately; reselect the theme after changing icons or fonts.

[Publish](/docs/developers/publish) to distribute through the Marketplace.
Users choose **Apply** or select it in Appearance. Updates are checked at
startup and every six hours. Marketplace installation never replaces a
user-created folder with the same name; remove your local copy first.

## Next steps

- [Tokens](/docs/developers/themes/tokens) and [shape](/docs/developers/themes/shape).
- [Colourways](/docs/developers/themes/colourways) and [class rules](/docs/developers/themes/classes).
- [Check a theme](/docs/developers/themes/check) and [examples](/docs/developers/themes/examples).
