---
title: Package an extension
description: Build release archives and prepare the files your listing needs.
---

Use **hearthscale pack** to create a release archive. The command validates the manifest and packages the files the installer expects.

From a source checkout, run **pnpm --filter hearthp cli pack** from the repository root in place of **hearthscale pack**.

## Package an app or plugin {#app}

```sh
hearthscale pack path/to/my-app
```

The command writes **<id>-<version>.zip** beside the package folder, with the manifest at the archive root. It prints the required release tag and the permissions the listing will show.

If present, **backend.ts** and **ui.tsx** are bundled. Otherwise, the command copies the built JavaScript files. Run a separate UI build first if your app uses one.

For a Marketplace listing, your app manifest needs a description, icon, licence, categories and payment kind. Add these fields to your existing manifest:

```json title="Listing fields in app.json"
{
  "description": "A small assistant with a greeting tool.",
  "icon": "icon.svg",
  "license": "MIT",
  "categories": ["utilities"],
  "payment": "free"
}
```

This is a fragment, not a complete app manifest. Start with [your first app](/docs/developers/first-app) for a runnable example. Choose the licence that applies to your extension.

Use one to three categories: **chat**, **writing**, **coding**, **research**, **notes**, **productivity**, **communication**, **data**, **finance**, **design**, **audio**, **video**, **games**, **education**, **health**, **lifestyle**, **automation** or **utilities**.

| Payment kind | Meaning                                            |
| ------------ | -------------------------------------------------- |
| free         | No payment requirement.                            |
| optional     | Some functionality requires payment or an account. |
| paid         | Full functionality requires payment.               |

Explain the requirements in your README. The Marketplace displays the payment kind, not a price.

Declare network hosts in **disclosures.network**. The scan compares addresses found in the code with these declarations. **\*.example.com** covers **example.com** and its subdomains.

## Package several extensions {#several}

For a repository without a manifest at its root, run:

```sh
hearthscale pack .
```

The command finds packages in direct child folders and in direct children of **plugins/**. It writes one zip per package into the folder you passed.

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

All packages must declare the same version. Attach their zips to one release whose tag exactly matches that version. Each package gets its own listing and can be installed separately.

If the repository root itself contains **app.json** or a theme's **manifest.json**, the command packs only that root package. Pack any companion folders separately.

Keep each package's icon, README and optional **screenshots/** beside its manifest. A repository-level LICENSE covers the listings. An app can name recommended companion extensions in **recommends**.

## Package a theme {#theme}

```sh
hearthscale pack path/to/soft-corners
```

A theme uses **manifest.json** and no **app.json**:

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

The ID matches the installed folder name. Theme manifests do not need app categories or an app licence field; the repository still needs a recognised LICENSE file.

The archive contains the manifest, any **theme.css**, **light.css** and **dark.css** files, and any **icons/** and **fonts/** folders. Stylesheets must pass the theme lint. A listed theme must provide at least one of these appearance options.

See [Make a theme](/docs/app/extend/themes) for the stylesheet format.

## Prepare the listing files {#pictures}

Commit these files beside the package's manifest. The listing reads them at the release tag.

| File         | Requirement                                                                                                                                                                |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Icon         | icon.svg, icon.png or a file under assets/, up to 256 KiB each. An app names its icon, or one per colour scheme, in the manifest; a theme uses icon.svg or icon.png.       |
| README.md    | Describe the extension, setup and any payment or account requirements. Give each code block a language after its opening fence, so the page and AI agents read it as code. |
| screenshots/ | PNG, JPEG or WebP images, up to 2 MiB each. The first ten files in name order are considered.                                                                              |
| LICENSE      | Keep this at the repository root so GitHub can identify it.                                                                                                                |

Oversized screenshots are skipped with a warning. Name the files in the order you want people to see them. Include clear product images without credentials or private work.

## Check the release archive

Keep each zip within 64 MiB, with no more than 64 MiB unpacked and 2,000 entries. Paths must stay inside the archive. Put **app.json** or **manifest.json** at its root.

The backend's external dependencies must be bundled, apart from **@hearthscale/app** and Node's own modules. The UI must not depend on packages outside the archive. The scan also checks [code and disclosure policies](/docs/developers/publish/policies).

Attach one **<id>-<version>.zip** per package to the release. Keep the listing images and README in the repository; they do not need separate release attachments.

Next: [publish the release](/docs/developers/publish#steps).
