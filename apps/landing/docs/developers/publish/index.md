---
title: Publish to the Marketplace
description: Package an app, publish a GitHub release and submit its repository.
---

Publish an app, a headless app, a connector or a theme from a public GitHub repository. Hearthscale scans each release's packages and lists the ones that pass. Later releases update the same listings.

The download comes from your repository. Hearthscale records each package's size and hash, and Hearthscale on the person's computer checks both before it installs anything.

## Before you start {#before}

You need:

- A working package that passes [packaging](/docs/developers/publish/packaging), with the fields and files a listing needs.
- A public GitHub repository you own, or one owned by an organisation you are a public member of.
- A Hearthscale account with GitHub connected. If you signed in another way, open **Publishing** under your [account](/account) and choose **Connect GitHub**.

Your source can be private, but the repository that hosts the release must be public. See [Verified source](/docs/developers/publish/verified-source) to link a separate source repository.

The listing of an app, a headless app or a connector is built for the app API major its manifest names. When that major rises, a listing built for the earlier major is withheld, with a notice in its latest scan and no email, until you publish a release built for the new one.

## Publish your first version {#steps}

::::steps
:::step

### Prepare the repository

Commit the package and its listing files: a README, the icon and optional screenshots, beside the manifest. Keep a LICENSE file that GitHub recognises at the repository root. [Packaging](/docs/developers/publish/packaging#pictures) explains where each file belongs.
:::
:::step

### Create a release

Commit your changes, then run `hearthscale publish` in the package folder. It packs the package, pushes the current branch to `origin`, tags the commit with the manifest's version, pushes the tag, and creates the GitHub release with the zip attached. It needs the [GitHub CLI](https://cli.github.com/), signed in to your account, and no uncommitted changes, and it stops when the tag exists already: raise the version in the manifest first.

The zip lands beside the package folder. For a package at the repository root, that is outside the repository; for a package in a subfolder, or for a folder of several packages, it is inside it. Add `*.zip` to `.gitignore`, so a zip inside the repository does not count as an uncommitted change next time.

To make the release by hand instead, run `hearthscale pack` and attach the resulting `<id>-<version>.zip` to a GitHub release. The tag must be the manifest's exact version: for version `1.2.0` the tag is `1.2.0`, without a `v`. Hearthscale reads only the repository's latest release, so drafts and pre-releases are never listed.

A repository with several packages attaches one zip per package. See [multiple packages](/docs/developers/publish/packaging#several).
:::
:::step

### Submit the repository

Open **Publishing** under your account. Enter the repository as `owner/name` or its GitHub address, confirm that you have read the [developer policies](/docs/developers/publish/policies), and choose **List it**.

Hearthscale checks that you own the repository and scans the latest release's packages. Packages that pass appear in the Marketplace. The form shows what the scan found in each zip. A package whose manifest the scan could read, but which did not pass, stays under your entries as **Not listed yet**, and a fixed release lists it.

Each package id belongs to one repository. A zip whose manifest names an id another repository listed is refused, and an id stays taken after its listing is removed, even when its publisher deletes their account.
:::
::::

:::figure{caption="Publishing, under your account: the repository form, and your listings with their state and version."}
![The Publishing page: a Repository field with the developer policies checkbox and List it, and Your entries listing Scratch board, Listed, version 1.0.0, app.](/docs/images/dev-publishing.jpg)
:::

## Publish an update

Create another release with a new version. Hearthscale checks submitted repositories every five minutes; choose **Check for new releases** on a listing to check at once.

You submit a repository only once. A later release can add another package, such as a headless app, and it gets a listing of its own from the same repository. A package the release leaves out keeps its listed version.

## Maintain the listing {#listing}

The listing reads its content from the repository at the release tag. Publish a release to change it.

| Listing content                                 | Source                                                                                                |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Name, description, version and payment kind     | The package's manifest                                                                                |
| Categories                                      | The package's manifest                                                                                |
| Sample prompts under **Try asking**             | The manifest's `examples`                                                                             |
| Icon, screenshots and the text under **About**  | The icon, `screenshots/` and `README.md` beside the manifest                                          |
| **Access and requirements**                     | The consent facts of the manifest, the lines `hearthscale pack` prints                                |
| **Also installed**                              | The manifest's `recommends`                                                                           |
| Publisher, repository and licence               | GitHub: the account that owns the repository, and the licence GitHub reports                          |
| The **Build** tile: **Scanned** or **Verified** | The scan of the listed version and its [build verification](/docs/developers/publish/verified-source) |

## Read the scan results {#scan}

The scan inspects the built package without running it. An **error** keeps that version off the Marketplace; a **warning** is shown but does not block it. When an update fails, the version listed before stays available.

The scan checks:

- The archive: its size, its number of entries, and paths that stay inside it, each named once even where case is ignored. It reads every entry as the installer unpacks it and refuses one whose bytes differ from the size it declares.
- The manifest at the archive root: its fields, the listing fields, the release tag and the repository's licence.
- What each module imports: a backend only `@hearthscale/app`, never a Node built-in or a second file, a view only `@modelcontextprotocol/ext-apps`, and a bundled MCP server's entry only [the Node modules Hearthscale gives it](/docs/developers/apps/mcp#bundled) and the names they hold, never `child_process`, `net` or `http`, with the MCP SDK and `zod` bundled in; a connector's server may import the MCP SDK and `zod` as they are.
- Code built at runtime in a backend, such as `eval`, `new Function`, `import()`, the `vm` module or a `require` of a computed name. A view and a bundled MCP server may hold it, because the view's policy and the server's environment bound what it does.
- Concealed code, in the backend, each view and each bundled server's entry.
- The addresses the code loads or sends to, against the hosts `environment.network` declares, by the rules Hearthscale applies when the code runs: `*.example.com` does not cover `example.com`, and a host with a port covers that port alone. An address that is only text, such as a link in an error message, passes. A declared host that no code names is a warning.
- The icon, README and screenshots.
- A theme's files and stylesheet rules.

The scan reads your code with half the memory of the Marketplace's server. A package whose code needs more, such as a bundle with megabytes of data written into it, is refused with a request to make its bundles smaller.

See [packaging](/docs/developers/publish/packaging) for the limits and [developer policies](/docs/developers/publish/policies) for the code rules. The scan runs only on the Marketplace, on the release; `hearthscale pack` checks the manifest, the files it names, the Node modules each bundled MCP server imports with the names it takes from them, and a theme's stylesheets, and not the rest. The dashboard shows the findings of the latest scan, and you get an email when a version is not listed.

A version that failed is not scanned again by itself. Publish a fixed release, or, when the fix was outside the release, such as the repository's licence, choose **Scan again**.

## Use the dashboard {#dashboard}

Open a listing under **Publishing** to see its state, its listed version and its latest scan.

| Control                | Use it to                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------- |
| Check for new releases | Read the repository's latest release at once.                                         |
| Scan again             | Scan the release of the latest scan again.                                            |
| Verified source        | Link a source repository for build verification of the package, or unlink it.         |
| Archive                | Take the listing out of the Marketplace.                                              |
| Put it back            | List an archived listing again, or withhold it when it is built for an earlier major. |

Archiving leaves installed copies working.

## Installation and updates {#install}

A person sees the requested access in the Marketplace before installing, and again when they confirm the install. An app or a headless app is enabled at install, a connector is added switched on, and a theme is installed for the person to apply. A listing's `recommends` are offered at install, one switch each for the ones not installed yet, and a recommended connector is attached to the app it comes with.

An installed app or headless app updates when Hearthscale on the person's computer reads the catalogue after the Marketplace lists a new version: when it starts, every six hours, and when the person opens the Marketplace. An update that fails is tried again at the next read. The turns the app is running stop, and the app runs the new version from its next call. An update that asks for more access stops the app until the person accepts the change on its settings page; one that asks for less applies at once. A theme updates without asking, when the desktop starts and every six hours. A connector keeps the version it was installed at, and its settings page offers **Re-install** when the Marketplace lists another one.
