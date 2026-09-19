---
title: Packaging
description: What hearthscale pack writes for an app and for a theme, the manifest fields a listing needs, and the pictures and text that live beside the release.
---

`hearthscale pack` turns a folder into the one zip a release carries. It runs on your machine, and it parses the manifest with the same validator the client and the scan use, so a broken manifest stops here.

## An app or a plugin {#app}

```sh
hearthscale pack path/to/my-app
```

The folder is built — `backend.ts` and `ui.tsx` are bundled where they exist, plain files are copied — and written into `my-app-1.2.0.zip` beside the folder, with the files at the root of the archive. The command prints the release tag it expects, which is the manifest's `version`, and the list of consent facts the listing will show, so you read what the page will say before anything is published.

Two manifest fields a listing needs beyond what a dev-linked app needs:

```json title="app.json"
{
  "id": "notes",
  "name": "Notes",
  "version": "1.2.0",
  "api": 1,
  "description": "Keeps a daily note and answers questions about it.",
  "icon": "icon.svg",
  "license": "MIT",
  "categories": ["notes", "writing"],
  "payment": "free",
  "disclosures": { "network": ["api.example.com"], "pathsOutsideDataRoot": [] }
}
```

- `categories` — one to three of `chat`, `writing`, `coding`, `research`, `notes`, `productivity`, `communication`, `data`, `finance`, `design`, `audio`, `video`, `games`, `education`, `health`, `lifestyle`, `automation`, `utilities`.
- `payment` — `free`, `optional` where something behind a payment or an account is, or `paid` where the whole of it is. The store prints the word and never a price; what a paid app gates, and how, is the app's own.

The scan compares every host the code names with `disclosures.network`, so name each one there. `*.example.com` covers a host and its subdomains.

## Several packages in one repository {#several}

An app that ships plugins keeps them in the same repository: the app at the root or in a folder, each plugin in a folder of its own, under `plugins/` or beside the app. Run the command at the repository root and it packs every folder holding a manifest, one zip each, all written into that root:

```sh
hearthscale pack .
```

Attach every zip to the one release. Its tag is the version every package carries, so the packages of one repository share a version and the command refuses folders that disagree. Each package becomes its own listing, installed and updated on its own, and the app names the plugins it wants beside it in `recommends`. Each folder holds its own icon, README and `screenshots/`; the repository's LICENSE covers them all.

## A theme {#theme}

```sh
hearthscale pack path/to/my-theme
```

A folder holding a theme's `manifest.json` and no `app.json` packs as a theme: the manifest, whichever of `theme.css`, `light.css` and `dark.css` exist, and `icons/` and `fonts/`, after every sheet passes the lint the client applies. The theme manifest names the same things a listing needs:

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

`id` is the folder's name under the client's themes folder. See [Make a theme](/docs/app/extend/themes) for the sheets.

## Beside the release {#pictures}

The listing draws from the repository at the release tag, so these files sit in the repository, not only in the archive:

| File                     | Used for                                                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `icon.svg` or `icon.png` | The logo, in full colour, under 256 KB. An app names it in the manifest's `icon`; a theme keeps it at the repository root. |
| `screenshots/`           | Up to five pictures as PNG, JPEG or WebP under 2 MB each, shown in name order.                                             |
| `README.md`              | The listing's body, rendered as it is on GitHub; relative pictures in it are read from the repository.                     |
| `LICENSE`                | The licence, printed by its name as GitHub recognises it, and never matched against a list.                                |

The release carries the one zip and nothing else needs attaching.
