---
title: Package an app
description: Build release archives and prepare the files your listing needs.
---

`hearthscale pack` validates a package, builds its backend and writes a release zip. It works without a daemon, using either an installed CLI or [your development build](/docs/developers/start/setup#add-the-hearthscale-command).

## Package an app {#app}

```sh
hearthscale pack path/to/my-app
```

The output is `<id>-<version>.zip` beside the package folder. It contains the same files as [`hearthscale dev`](/docs/developers/start/workflow#what-the-link-does): the manifest, bundled backend, declared views and icons, asset/prompt/skill folders, and bundled MCP servers with their containing folders and nearest `package.json`.

The command prints the release tag and requested access for the listing. Invalid manifests, missing files, backend build failures or unsupported Node imports stop packaging without writing a zip. The same command handles apps, headless apps and connectors.

### Add the listing fields

Add this fragment to your manifest:

```json title="Listing fields in app.json"
{
  "icon": "icon.svg",
  "license": "MIT",
  "categories": ["utilities"],
  "payment": "free"
}
```

`pack` accepts local packages without these fields; the Marketplace scan requires them.

- `license` is required, though the listing displays the licence GitHub detects.
- `author` is optional and defaults to the repository owner's login. The publisher is the GitHub account owning the repository.
- `categories` accepts one to three of `chat`, `writing`, `coding`, `research`, `notes`, `productivity`, `communication`, `data`, `finance`, `design`, `audio`, `video`, `games`, `education`, `health`, `lifestyle`, `automation` or `utilities`.
- `payment` uses one of these kinds:

| Payment kind | Meaning                                            |
| ------------ | -------------------------------------------------- |
| `free`       | No payment requirement.                            |
| `optional`   | Some functionality requires payment or an account. |
| `paid`       | Full functionality requires payment.               |

Explain payment and account requirements in the README. Listings show **Free**, **Optional payment** or **Paid**, without an amount.

Declare network hosts in `environment.network`. The scan checks addresses in your code and bundled dependencies against this list.

## Package several apps {#several}

```sh
hearthscale pack .
```

Without a root manifest, `pack` finds packages in child folders and, where a child has no manifest, its children. It skips hidden folders and `node_modules`, and writes each zip into the folder passed to the command.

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

All packages must have the same version for their shared release tag; a mismatch stops packaging before any zip is written. Each package gets its own listing. A root manifest makes `pack` package only the root.

## Package a theme {#theme}

```sh
hearthscale pack path/to/soft-corners
```

Themes use `manifest.json`, with no `app.json`:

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

The ID matches the installed folder name. `author` and `payment` are optional locally; listings require `payment`.

The zip contains only the manifest, `theme.css`, `light.css`, `dark.css`, `icons/` and `fonts/`, where present. A listed theme must supply at least one stylesheet, icons or fonts.

Stylesheets must pass [theme lint](/docs/developers/themes/classes#lint). In `light.css` and `dark.css`, any `--bg` or `--capt` declaration must use hex, `rgb()` or `rgba()`; the last declaration is checked. Errors include the file and line and prevent the zip from being written.

Themes request no access, so `pack` prints no access facts. [Check your theme](/docs/developers/themes/check) before publishing.

## Prepare the listing files {#pictures}

Commit these beside the manifest. The Marketplace reads them at the release tag, rather than from release attachments.

| File                                     | Requirement                                                                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| The icon                                 | Up to 256 KiB. An app's icon must be in the zip and in the repository. A theme's is `icon.svg` or `icon.png`, in the repository only. |
| `README.md`                              | Required. Describe the package, its setup and any payment or account needs.                                                           |
| `screenshots/`                           | PNG, JPEG or WebP files, up to 2 MiB each. The first ten by file name are shown. Larger files are skipped with a warning.             |
| `cover.webp`, `cover.png` or `cover.jpg` | Optional. 2400 by 1000 pixels, up to 2 MiB. Only a listing with a cover can be featured.                                              |
| `LICENSE`                                | At the repository root, so GitHub can identify it.                                                                                    |

Name screenshots in display order, such as `01.png`, `02.png`. The first is the listing and shared-link preview. Exclude credentials and private work.

README Markdown renders without HTML. Relative links and images resolve at the release tag. Add a language to code fences for highlighting.

### Add a cover {#cover}

Hearthscale features a few listings at the top of the Marketplace, on the website and in the app. A featured listing shows its cover, with its icon, name and description over the lower part. Only a listing with a cover can be featured.

1. Draw an illustration of what your package does, 2400 by 1000 pixels. Use a picture, not a screenshot.
2. Keep the lower left calm, because the icon, the name and the description sit there. A narrow screen shows only the middle, so keep the main subject there.
3. Save it as `cover.webp`, `cover.png` or `cover.jpg` beside the manifest, at most 2 MiB, and commit it.
4. Publish a release. The Marketplace reads the cover at the release tag, and the scan reports it.

## Check the release archive

Each zip must:

- be at most 2 GB (2,000,000,000 bytes) for an app, both packed and
  unpacked, and at most 64 MiB for a theme;
- contain at most 20,000 entries for an app, and at most 2000 for a theme;
- keep paths inside the archive, with case-insensitively unique names;
- have `app.json` or `manifest.json` at its root.

`pack` checks unpacked size and entry count. Check the completed zip's packed size too.

Attach one `<id>-<version>.zip` per package, keeping the generated name. Never replace an attached zip; publish a new version.

Next: [Publish the release](/docs/developers/publish#steps).
