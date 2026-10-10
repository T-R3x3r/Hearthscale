---
title: Package an app
description: Build release archives and prepare the files your listing needs.
---

`hearthscale pack` builds the release archive the Marketplace downloads. It checks the manifest, builds the package the way `hearthscale dev` does, checks the Node modules each bundled MCP server imports and the names it takes from them, and prints the tag and the consent facts the listing will show. It needs no running daemon. Run the `hearthscale` command [you set up](/docs/developers/start/setup#add-the-hearthscale-command); the bundler travels beside the program, so the command of an installed Hearthscale packs as well.

## Package an app {#app}

```sh
hearthscale pack path/to/my-app
```

The command writes `<id>-<version>.zip` beside the package folder, with the manifest at the archive root:

```text
packed 2 files into C:\Users\you\greeting-tools-0.1.0.zip
release tag: 0.1.0
facts the listing publishes:
  capability:tool:greet
  environment:process
  tool:greet
```

The zip holds only what [the build makes](/docs/developers/start/workflow#what-the-link-does): the manifest, the backend bundled with its dependencies into one `backend.js`, the icons, `prompt/`, `skills/`, `assets/`, `views/`, the view files the manifest names, and each bundled MCP server's entry: the whole folder that holds it, or the file alone when it sits beside the manifest, with the `package.json` nearest above it. The same command packs an app, a headless app and a connector, and the scan names the kind it finds.

`pack` stops, and writes no zip, when the manifest does not parse, a file it names is missing, the backend does not build, or a bundled MCP server imports a Node module Hearthscale does not give it, or a name that module does not export:

```text
C:\Users\you\trail-tools does not pack:
  server.mjs: a bundled MCP server cannot load node:child_process
```

A Marketplace listing needs more of the manifest than a local app. Add these fields:

```json title="Listing fields in app.json"
{
  "icon": "icon.svg",
  "license": "MIT",
  "categories": ["utilities"],
  "payment": "free"
}
```

This is a fragment, not a complete manifest. `pack` accepts a manifest without them; the scan does not. The listing shows the licence GitHub reports for the repository; the manifest's `license` must still be there. `author` is optional: the catalogue entry carries it, or the repository owner's name without it, and the Marketplace page names the publisher, the GitHub account that owns the repository.

Use one to three categories: `chat`, `writing`, `coding`, `research`, `notes`, `productivity`, `communication`, `data`, `finance`, `design`, `audio`, `video`, `games`, `education`, `health`, `lifestyle`, `automation` or `utilities`.

| Payment kind | Meaning                                            |
| ------------ | -------------------------------------------------- |
| `free`       | No payment requirement.                            |
| `optional`   | Some functionality requires payment or an account. |
| `paid`       | Full functionality requires payment.               |

Explain the requirements in your README. The Marketplace shows the payment kind as **Free**, **Optional payment** or **Paid**, never an amount.

Declare network hosts in `environment.network`. The scan compares every address your code loads or sends to, including the code you bundled, with these hosts.

## Package several apps {#several}

For a repository without a manifest at its root, run:

```sh
hearthscale pack .
```

The command packs every direct child folder that holds a manifest, and every child of a folder that holds none, such as the folders under `tools/` and `connectors/` below. It writes one zip per package into the folder you passed.

```text
my-repository/
  LICENSE
  notes/
    app.json
    backend.js
    icon.svg
    README.md
    views/
      notes.js
  tools/
    note-tools/
      app.json
      backend.js
      icon.svg
      README.md
  connectors/
    note-search/
      app.json
      server.mjs
      icon.svg
      README.md
```

For this repository, the command prints:

```text
packed 3 files into C:\Users\you\my-repository\note-search-1.0.0.zip
release tag: 1.0.0
facts the listing publishes:
  environment:process
packed 4 files into C:\Users\you\my-repository\notes-1.0.0.zip
release tag: 1.0.0
facts the listing publishes:
  environment:process
  tool:count
packed 3 files into C:\Users\you\my-repository\note-tools-1.0.0.zip
release tag: 1.0.0
facts the listing publishes:
  capability:tool:summarize
  environment:process
  tool:summarize
```

All packages must declare the same version, because they share one release whose tag is that version; `pack` stops before it writes anything when they do not. Each package gets its own listing and can be installed on its own. If the repository root holds a manifest itself, the command packs only the root package. Hidden folders and `node_modules` are passed over.

A connector packs like any app: its zip holds its manifest, its icons and its server's entry. See [Build a connector](/docs/developers/extensions/connectors).

## Package a theme {#theme}

```sh
hearthscale pack path/to/soft-corners
```

A theme has `manifest.json` and no `app.json`:

```json title="manifest.json"
{
  "id": "soft-corners",
  "name": "Soft corners",
  "version": "1.0.0",
  "description": "Rounder controls, the same colours.",
  "author": "Your name",
  "payment": "free"
}
```

The id matches the installed folder's name. `author` and `payment` are optional for a local theme; a listing needs `payment`. The archive holds the manifest, any `theme.css`, `light.css` and `dark.css`, and any `icons/` and `fonts/` folders; `pack` leaves every other file out, and the scan refuses an archive that holds one. A listed theme provides at least one stylesheet, `icons/` or `fonts/`.

The stylesheets must pass the theme lint, which ignores letter case: no `@import`, no remote `url()` or quoted address, no `!important`, braces that balance, and in `light.css` and `dark.css` a `--bg` and a `--capt` that are plain colours. `pack` prints each problem with its file and line and writes no zip:

```text
the theme does not pass the lint:
  theme.css:1: @import — a theme reads nothing off the network
  theme.css:2: a remote url() — a theme reads nothing off the network
  theme.css:2: !important — it would outrank the colourway above it
```

For a theme, `pack` prints the zip and the release tag; a theme has no consent facts.

See [Make a theme](/docs/developers/themes) for what the files hold, and [Check a theme](/docs/developers/themes/check) before you publish it.

## Prepare the listing files {#pictures}

Commit these files beside the package's manifest. The listing reads them from the repository at the release tag; they are not release attachments.

| File           | Requirement                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| The icon       | Up to 256 KiB. An app's icon must be in the zip and in the repository; a theme's is `icon.svg` or `icon.png`, in the repository only. |
| `README.md`    | Required. Describe the package, its setup and any payment or account needs.                                                           |
| `screenshots/` | PNG, JPEG or WebP files, up to 2 MiB each. The first ten by file name are shown; a larger file is skipped with a warning.             |
| `LICENSE`      | At the repository root, so GitHub can identify it.                                                                                    |

Name screenshots in the order you want them seen, with leading zeros: `01.png`, `02.png`. The first becomes the listing's preview picture, on its tile in the Marketplace and when the page is shared. Show the product clearly, without credentials or private work.

The README is shown under **About** as Markdown without HTML. Relative links and pictures point into the repository at the release tag. Give each code block a language after its opening fence, so the page colours it as code.

## Check the release archive

Keep each zip within 64 MiB, packed and unpacked, with at most 2000 entries, every path inside the archive and named once even where case is ignored, and `app.json` or a theme's `manifest.json` at its root. `hearthscale pack` lays the zip out that way and refuses a package past the size or the number of entries, which an app that carries large assets, such as models or fonts, can reach.

Attach one `<id>-<version>.zip` per package to the release, with the name `pack` gives it: the Marketplace finds each package of a release by the id its zip's name starts with. Never replace an attached zip: publish a new version instead.

Next: [publish the release](/docs/developers/publish#steps).
