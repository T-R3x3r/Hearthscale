---
title: Package an app
description: Build release archives and prepare the files your listing needs.
---

Use `hearthscale pack` to build a release archive for the Marketplace. The command checks your manifest, builds the package as `hearthscale dev` does, and checks each bundled MCP server's Node imports and imported names. It prints the release tag and requested access for the listing. You don't need a running daemon.

Run the `hearthscale` command [you set up](/docs/developers/start/setup#add-the-hearthscale-command). The bundler ships alongside the executable, so you can also package apps with an installed copy of Hearthscale.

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

The printed facts describe your app's requested access. They appear under **Access and requirements** in the listing and **Would allow** on the enable card.

The zip holds only what [`hearthscale dev` builds](/docs/developers/start/workflow#what-the-link-does):

- the manifest,
- the backend, bundled with its dependencies into one `backend.js`,
- the icons, `prompt/`, `skills/`, `assets/`, `views/` and the view files that the manifest names,
- each bundled MCP server's entry with the whole folder that holds it, or the file alone when it sits beside the manifest, and the `package.json` nearest above it.

The same command packs an app, a headless app and a connector, and the scan names the kind it finds.

`pack` stops and writes no zip when:

- the manifest does not parse,
- a file it names is missing,
- the backend does not build,
- a bundled MCP server imports a Node module Hearthscale does not give it, or a name the module does not export.

```text
C:\Users\you\trail-tools does not pack:
  server.mjs: a bundled MCP server cannot load node:child_process
```

### Add the listing fields

A Marketplace listing requires fields that are optional for a local app. Add these to your manifest:

```json title="Listing fields in app.json"
{
  "icon": "icon.svg",
  "license": "MIT",
  "categories": ["utilities"],
  "payment": "free"
}
```

This is a fragment, not a complete manifest. `pack` accepts a manifest without these fields, but the scan does not.

- `license`: the listing shows the licence GitHub reports for the repository, but the manifest's `license` must still be there.
- `author`: optional. The catalogue uses this value, or the repository owner's GitHub login when it is omitted. The Marketplace page names the publisher: the GitHub account that owns the repository.
- `categories`: one to three of `chat`, `writing`, `coding`, `research`, `notes`, `productivity`, `communication`, `data`, `finance`, `design`, `audio`, `video`, `games`, `education`, `health`, `lifestyle`, `automation` or `utilities`.
- `payment`: one of the kinds below.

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

The command packages each direct child folder that contains a manifest. If a child folder has no manifest, it checks that folder's children too, such as the packages under `tools/` and `connectors/` below. It writes one zip per package into the folder you passed.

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

All packages must declare the same version, because they share one release whose tag is that version. If they do not, `pack` stops before it writes anything. Each package gets its own listing and can be installed on its own.

If the repository root holds a manifest, the command packs only the root package. It skips hidden folders and `node_modules`.

A connector packs like any app: its zip holds its manifest, its icons and its server's entry. See [Build a connector](/docs/developers/extensions/connectors).

## Package a theme {#theme}

```sh
hearthscale pack path/to/soft-corners
```

A theme has a `manifest.json` and no `app.json`:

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

The id matches the name of the installed folder. `author` and `payment` are optional for a local theme, and a listing needs `payment`.

The archive holds the manifest, any `theme.css`, `light.css` and `dark.css`, and any `icons/` and `fonts/` folders. `pack` leaves every other file out, and the scan refuses an archive that holds one. A listed theme provides at least one stylesheet, `icons/` or `fonts/`.

The stylesheets must pass the theme lint:

- no `@import`,
- no remote `url()` or quoted address,
- no `!important`,
- braces that balance,
- in `light.css` and `dark.css`, any declared `--bg` or `--capt` must be a plain colour: hex, `rgb()` or `rgba()`. These declarations are optional; the last declaration of each is checked.

The lint ignores letter case in the first three rules. `pack` prints each problem with its file and line, and writes no zip:

```text
the theme does not pass the lint:
  theme.css:1: @import — a theme reads nothing off the network
  theme.css:2: a remote url() — a theme reads nothing off the network
  theme.css:2: !important — it would outrank the colourway above it
```

For a theme, `pack` prints the zip and the release tag. A theme asks for no access, so `pack` prints no facts.

See [Make a theme](/docs/developers/themes) for what the files hold, and [Check a theme](/docs/developers/themes/check) before you publish it.

## Prepare the listing files {#pictures}

Commit these files beside the package's manifest. Hearthscale reads them from the repository at the release tag. They are not release attachments.

| File           | Requirement                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| The icon       | Up to 256 KiB. An app's icon must be in the zip and in the repository. A theme's is `icon.svg` or `icon.png`, in the repository only. |
| `README.md`    | Required. Describe the package, its setup and any payment or account needs.                                                           |
| `screenshots/` | PNG, JPEG or WebP files, up to 2 MiB each. The first ten by file name are shown. Larger files are skipped with a warning.             |
| `LICENSE`      | At the repository root, so GitHub can identify it.                                                                                    |

Name screenshots in the order you want them seen, with leading zeros: `01.png`, `02.png`. The first one is the listing's preview picture, on its tile in the Marketplace and when someone shares the page. Show the product clearly, without credentials or private work.

The listing renders the README under **About**, as Markdown without HTML. Relative links and images point into the repository at the release tag. Add a language after each code block's opening fence to enable syntax highlighting.

## Check the release archive

Each zip must:

- be 64 MiB or less, packed and unpacked,
- hold 2000 entries or fewer,
- keep every path inside the archive, each named once, also when case is ignored,
- have `app.json`, or a theme's `manifest.json`, at its root.

`hearthscale pack` creates this archive layout and checks the unpacked size and entry count. Check the completed zip against the packed size limit too. Large assets, such as models or fonts, can cause an app to reach these limits.

Attach one `<id>-<version>.zip` per package to the release, with the name `pack` gives it. The Marketplace finds each package of a release by the id at the start of its zip's name. Never replace an attached zip: publish a new version instead.

Next: [publish the release](/docs/developers/publish#steps).
