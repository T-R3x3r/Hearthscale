---
title: Publish to the Marketplace
description: Package an app, publish a GitHub release and submit its repository.
---

Publish your app, headless app, connector or theme from a public GitHub repository. Hearthscale scans each release's packages and lists the ones that pass. Later releases update the same listings.

Users download the package from your repository. Hearthscale records each package's size and hash, then checks both on the user's computer before installation.

## Before you start {#before}

You need:

- A working package that passes [packaging](/docs/developers/publish/packaging), with the fields and files a listing needs.
- A public GitHub repository owned by you or an organisation you're a public member of.
- A Hearthscale account with GitHub connected. If you signed in another way, open **Publishing** in your [account](/account) and choose **Connect GitHub**.

Your source can be private, but the repository that hosts the release must be public. To link a separate source repository, see [Verified source](/docs/developers/publish/verified-source).

Apps, headless apps and connectors are listed for the app API major version in their manifests. When that major version increases, Hearthscale withholds listings built for an earlier major until you publish a release for the current one. A notice appears in the listing's latest scan; no email is sent.

## Publish your first version {#steps}

::::steps
:::step

### Prepare the repository

Commit the package and its listing files beside the manifest: a README, the icon and optional screenshots. Keep a LICENSE file that GitHub recognises at the repository root. [Packaging](/docs/developers/publish/packaging#pictures) explains where each file goes.
:::
:::step

### Create a release

You need the [GitHub CLI](https://cli.github.com/) signed in to your account and a clean working tree. Commit your changes, then run this in the package folder:

```sh
hearthscale publish
```

If the tag already exists in your repository, the command stops with `the tag <version> exists; raise the version in the manifest`.

The command packages the app, pushes the current branch to `origin`, tags the commit with the manifest's version, and pushes the tag. It then creates the GitHub release with the zip attached and prints the release URL.

The command writes the zip beside the package folder. For a package at the repository root, that's outside the repository. For a package in a subfolder, or a folder of several packages, it's inside. Add `*.zip` to `.gitignore` so generated archives don't count as uncommitted changes on your next release.

To make the release by hand, run `hearthscale pack` and attach the `<id>-<version>.zip` it writes to a GitHub release. The tag must be the manifest's exact version: for version `1.2.0` the tag is `1.2.0`, without a `v`. Hearthscale reads only the repository's latest release, so it never lists drafts or pre-releases.

A repository with several packages attaches one zip per package. See [Package several apps](/docs/developers/publish/packaging#several).
:::
:::step

### Submit the repository

Open **Publishing** in your account. Enter the repository as `owner/name` or as its GitHub address, confirm that you have read the [developer policies](/docs/developers/publish/policies), and choose **List it**.

Hearthscale checks repository ownership and scans the latest release's packages. Packages that pass appear in the Marketplace, and the form shows the findings for each zip. If the scan could read a package's manifest but the package failed, it remains under your entries as **Not listed yet**. Publish a corrected release to list it.

Each package ID belongs to one repository. Hearthscale rejects a package whose ID is already listed by another repository. The ID remains reserved after removal, even if the publisher deletes their account.
:::
::::

:::figure{caption="Publishing, in your account: the repository form, and your listings with their state and version."}
![The Publishing page: a Repository field with the developer policies checkbox and List it, and Your entries listing Scratch board, Listed, version 1.0.0, app.](/docs/images/dev-publishing.jpg)
:::

## Publish an update

Create another release with a new version. Hearthscale checks submitted repositories every five minutes. To check at once, choose **Check for new releases** on the listing.

You submit a repository only once. A later release can add another package, such as a headless app, which gets its own listing from the same repository. A package a release leaves out keeps its listed version.

## Change the listing {#listing}

Hearthscale reads the listing's content from the repository at the release tag. To change the listing, publish a release.

| Listing content                                                   | Source                                                                                                |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Name, description, version and payment kind                       | The package's manifest                                                                                |
| Categories                                                        | The package's manifest                                                                                |
| Sample prompts under **Try asking**                               | The manifest's `examples`                                                                             |
| Icon, screenshots and the text under **About**                    | The icon, `screenshots/` and `README.md` beside the manifest                                          |
| **Access and requirements**                                       | What the app asks for in its manifest: the facts `hearthscale pack` prints                            |
| **Also installed**                                                | The manifest's `recommends`                                                                           |
| Publisher, repository and licence                                 | GitHub: the account that owns the repository, and the licence GitHub reports                          |
| The **Build of** tile, with its date: **Scanned** or **Verified** | The scan of the listed version and its [build verification](/docs/developers/publish/verified-source) |

## Read the scan results {#scan}

The scan inspects the built package without running it. An **error** blocks that version from the Marketplace. A **warning** appears in the results but doesn't block publication. If an update fails, the previously listed version stays available.

The scan checks:

- The archive's size, entry count and paths. Paths must stay inside the archive and be unique even when case is ignored. The scan reads entries the same way the installer unpacks them and rejects entries whose actual size differs from their declared size.
- The manifest at the archive root: its fields, the listing fields, the release tag and the repository's licence.
- What each module imports:
  - A backend imports only `@hearthscale/app`, never a Node built-in or a second file.
  - A view imports only `@modelcontextprotocol/ext-apps`.
  - A bundled MCP server's entry imports only [the Node modules Hearthscale gives it](/docs/developers/apps/mcp#bundled) and the names they hold, never `child_process`, `net` or `http`, with the MCP SDK and `zod` bundled in.
  - A connector's server can import the MCP SDK and `zod` as they are.
- Code built at run time in a backend, such as `eval`, `new Function`, `import()`, the `vm` module or a `require` of a computed name. A view and a bundled MCP server can hold such code, because the view's policy and the server's environment limit what it does.
- Concealed code, in the backend, each view and each bundled server's entry.
- The addresses the code loads or sends to, against the hosts in `environment.network`. The scan uses the rules Hearthscale applies when the code runs: `*.example.com` does not cover `example.com`, and a host with a port covers only that port. An address that is only text, such as a link in an error message, passes. A declared host that no code names is a warning.
- The icon, README and screenshots.
- A theme's files and stylesheet rules.

The scan can use half the memory available to the Marketplace server. If it needs more, for example because a bundle contains megabytes of embedded data, it rejects the package and asks you to reduce the bundle size.

See [packaging](/docs/developers/publish/packaging) for the limits and [developer policies](/docs/developers/publish/policies) for the code rules. The full scan runs only on Marketplace releases. Locally, `hearthscale pack` checks the manifest, referenced files, backend build, archive limits, bundled MCP servers' Node imports and imported names, and theme stylesheets. The dashboard shows the latest scan's findings, and you receive an email when a version fails to list.

Failed versions aren't scanned again automatically. Publish a corrected release, or choose **Scan again** if you fixed something outside the release, such as the repository's licence.

## Use the dashboard {#dashboard}

Open a listing under **Publishing** to see its state, its listed version and its latest scan.

| Control                | Use it to                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------- |
| Check for new releases | Read the repository's latest release at once.                                       |
| Scan again             | Scan the release of the latest scan again.                                          |
| Verified source        | Link a source repository for build verification of the package, or unlink it.       |
| Archive                | Take the listing out of the Marketplace.                                            |
| Put it back            | List an archived listing again, or withhold it if it is built for an earlier major. |

Installed copies keep working after you archive a listing.

## How users install and update {#install}

Users see the package's requested access in the Marketplace and again when confirming installation.

- Apps and headless apps are enabled during installation.
- Connectors are installed switched on.
- Themes are installed for the user to apply.

During installation, users get a switch for each package in `recommends` that isn't already installed. A recommended connector is attached to the app it comes with.

Installed apps and headless apps update when Hearthscale reads the catalogue and finds a new version. This happens at startup, every six hours, and when the user opens the Marketplace. Failed updates are retried on the next read. An update stops the app's running turns; the next call uses the new version.

- An update that asks for more access stops the app until the user accepts the change on the app's settings page.
- An update that asks for less applies at once.
- A theme updates without asking, when the desktop starts and every six hours.
- A connector keeps the version it was installed at. When the Marketplace lists another version, the connector's settings page shows **Re-install**.
