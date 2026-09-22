---
title: Package an extension
description: Build release archives and prepare the files your listing needs.
---

`hearthscale pack` builds the release archive the Marketplace downloads. It checks the manifest, builds the package the way `hearthscale dev` does, and prints the tag and the permissions the listing will show. Run it from your checkout, as [set up](/docs/developers/start/setup#add-the-hearthscale-command).

## Package an app or plugin {#app}

```sh
hearthscale pack path/to/my-app
```

The command writes `<id>-<version>.zip` beside the package folder, with the manifest at the archive root:

```text
imports: @hearthscale/app
packed 2 files into C:\Users\you\greeting-tools-0.1.0.zip
release tag: 0.1.0
facts the listing publishes:
  publishes:greeting-tools
  tool:greet:::
```

The zip holds only what [the build copies](/docs/developers/start/workflow#what-the-link-does): the manifest, the backend and interface, `ui.css`, the icon, `skills/` and `assets/`. A `backend.ts` or `ui.tsx` is bundled with its dependencies. The backend may import only `@hearthscale/app` and Node's own modules from outside the zip, so write it as `backend.ts` if it uses npm packages. If your interface has its own build, run it first.

A Marketplace listing needs more of the manifest than a local app. Add these fields:

```json title="Listing fields in app.json"
{
  "description": "A small assistant with a greeting tool.",
  "icon": "icon.svg",
  "license": "MIT",
  "categories": ["utilities"],
  "payment": "free"
}
```

This is a fragment, not a complete manifest. `pack` accepts a manifest without them; the scan does not.

Use one to three categories: `chat`, `writing`, `coding`, `research`, `notes`, `productivity`, `communication`, `data`, `finance`, `design`, `audio`, `video`, `games`, `education`, `health`, `lifestyle`, `automation` or `utilities`.

| Payment kind | Meaning                                            |
| ------------ | -------------------------------------------------- |
| `free`       | No payment requirement.                            |
| `optional`   | Some functionality requires payment or an account. |
| `paid`       | Full functionality requires payment.               |

Explain the requirements in your README. The Marketplace shows the payment kind, never a price.

Declare network hosts in `disclosures.network`. The scan compares every web address in the code, including the code you bundled, with these hosts. `*.example.com` covers `example.com` and its subdomains.

## Package several extensions {#several}

For a repository without a manifest at its root, run:

```sh
hearthscale pack .
```

The command packs every direct child folder, and every direct child of `plugins/`, that holds a manifest. It writes one zip per package into the folder you passed.

```text
my-repository/
  LICENSE
  notes/
    app.json
    backend.js
    icon.svg
    README.md
  plugins/
    note-tools/
      app.json
      backend.js
      icon.svg
      README.md
```

All packages must declare the same version, because they share one release whose tag is that version. Each package gets its own listing and can be installed on its own. If the repository root holds a manifest itself, the command packs only the root package.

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

The ID matches the installed folder's name. The archive holds the manifest, any `theme.css`, `light.css` and `dark.css`, and any `icons/` and `fonts/` folders; nothing else is allowed. The stylesheets must pass the theme lint, and a listed theme must provide at least one of these. The installed `hearthscale` command can pack themes too.

See [Make a theme](/docs/app/extend/themes) for the stylesheet format.

## Prepare the listing files {#pictures}

Commit these files beside the package's manifest. The listing reads them from the repository at the release tag; they are not release attachments.

| File           | Requirement                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| The icon       | Up to 256 KiB. An app's icon must be in the zip and in the repository; a theme's is `icon.svg` or `icon.png`, in the repository only. |
| `README.md`    | Required. Describe the extension, its setup and any payment or account needs.                                                         |
| `screenshots/` | PNG, JPEG or WebP files, up to 2 MiB each. The first ten by file name are shown; a larger file is skipped with a warning.             |
| `LICENSE`      | At the repository root, so GitHub can identify it.                                                                                    |

Name screenshots in the order you want them seen, with leading zeros: `01.png`, `02.png`. The first becomes the listing's preview picture. Show the product clearly, without credentials or private work.

The README is shown as Markdown without HTML. Relative links and pictures point into the repository at the release tag. Give each code block a language after its opening fence, so the page and AI agents read it as code.

## Check the release archive

Keep each zip within 64 MiB, with no more than 64 MiB unpacked and 2,000 entries, every path inside the archive, and `app.json` or `manifest.json` at its root. Attach one `<id>-<version>.zip` per package to the release, and never replace an attached zip: publish a new version instead.

Next: [publish the release](/docs/developers/publish#steps).
