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

A listing is built for the app API major its manifest names. When that major rises, a listing built for the earlier major is withheld, with a notice in its latest scan and no email, until you publish a release built for the new one.

## Publish your first version {#steps}

::::steps
:::step

### Prepare the repository

Commit the package and its listing files: a README, the icon and optional screenshots, beside the manifest. Keep a LICENSE file that GitHub recognises at the repository root. [Packaging](/docs/developers/publish/packaging#pictures) explains where each file belongs.
:::
:::step

### Create a release

Commit your changes, then run `hearthscale publish` in the package folder. It packs the package, tags the commit with the manifest's version, pushes the branch and the tag, and creates the GitHub release with the zip attached. It needs the [GitHub CLI](https://cli.github.com/), signed in to your account, and no uncommitted changes. Add `*.zip` to `.gitignore`, so the zip it writes does not count as one next time.

To make the release by hand instead, run `hearthscale pack` and attach the resulting `<id>-<version>.zip` to a GitHub release. The tag must be the manifest's exact version: for version `1.2.0` the tag is `1.2.0`, without a `v`. Hearthscale reads only the repository's latest release, so drafts and pre-releases are never listed.

A repository with several packages attaches one zip per package. See [multiple packages](/docs/developers/publish/packaging#several).
:::
:::step

### Submit the repository

Open **Publishing** under your account. Enter the repository as `owner/name` or its GitHub address, confirm that you have read the [developer policies](/docs/developers/publish/policies), and choose **List it**.

Hearthscale checks that you own the repository and scans the latest release's packages. Packages that pass appear in the Marketplace.
:::
::::

:::figure{caption="Publishing, under your account: the repository form, and your listings with their state and version."}
![The Publishing page: a Repository field with the developer policies checkbox and List it, and Your entries listing Ash, Listed, version 5.10.1, app.](/docs/images/dev-publishing.jpg)
:::

## Publish an update

Create another release with a new version. Hearthscale checks listed repositories every five minutes; choose **Check for new releases** on a listing to check at once.

You submit a repository only once. A later release can add another package, such as a headless app, and it gets a listing of its own from the same repository. A package the release leaves out keeps its listed version.

## Maintain the listing {#listing}

The listing reads its content from the repository at the release tag. Publish a release to change it.

| Listing content                    | Source                                                       |
| ---------------------------------- | ------------------------------------------------------------ |
| Name, description and payment kind | The package's manifest                                       |
| Categories                         | The package's manifest                                       |
| Sample prompts under Try asking    | The manifest's `examples`                                    |
| Icon, screenshots and description  | The icon, `screenshots/` and `README.md` beside the manifest |
| Requested access                   | The permissions the manifest declares                        |
| Publisher, repository and licence  | GitHub                                                       |
| Scan and build checks              | The checks of the listed version                             |

## Read the scan results {#scan}

The scan inspects the built package without running it. An **error** keeps that version off the Marketplace; a **warning** is shown but does not block it. When an update fails, the version listed before stays available.

The scan checks:

- The archive's size, file count and paths, and the manifest at its root.
- The manifest's fields, the listing fields, the release tag and the repository's licence.
- What each module imports: a backend only `@hearthscale/app`, never a Node built-in or a second file, a view only `@modelcontextprotocol/ext-apps`, and a bundled MCP server's entry only [the Node modules Hearthscale gives it](/docs/developers/apps/mcp#bundled) and the names they hold, never `child_process`, `net` or `http`, with the MCP SDK and `zod` bundled in; a connector's server may import the MCP SDK and `zod` as they are.
- Code built at runtime in a backend, such as `eval`, `new Function` or `import()`. A view and a bundled MCP server may hold it, because the view's policy and the server's environment bound what it does.
- Concealed code, in every module.
- The addresses the code loads or sends to, against the hosts `environment.network` declares, by the rules Hearthscale applies when the code runs: `*.example.com` does not cover `example.com`, and a host with a port covers that port alone. An address that is only text, such as a link in an error message, passes. A declared host that no code names is a warning.
- The icon, README and screenshots.
- A theme's files and stylesheet rules.

See [packaging](/docs/developers/publish/packaging) for the limits and [developer policies](/docs/developers/publish/policies) for the code rules. The scan runs only on the Marketplace, on the release; `hearthscale pack` checks the manifest, the files it names and the Node modules each bundled MCP server imports with the names it takes from them, and not the rest. The dashboard shows the findings of the latest scan, and you get an email when a version is not listed.

A version that failed is not scanned again by itself. Publish a fixed release, or, when the fix was outside the release, such as the repository's licence, choose **Request review**.

## Use the dashboard {#dashboard}

Open a listing under **Publishing** to see its state, its listed version and its latest scan.

| Control                | Use it to                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------- |
| Check for new releases | Read the repository's latest release now.                                             |
| Request review         | Scan the release of the latest scan again.                                            |
| Verified source        | Link a source repository for build verification of the package.                       |
| Archive                | Take the listing out of the Marketplace.                                              |
| Put it back            | List an archived listing again, or withhold it when it is built for an earlier major. |

Archiving leaves installed copies working.

## Installation and updates {#install}

A person sees the requested access in the Marketplace before installing. An app is enabled at install. A listing's `recommends` are offered at install, one switch each, and a recommended connector is attached to the new app.

An installed app or headless app updates when Hearthscale on the person's computer reads the catalogue after the Marketplace lists a new version: when it starts, every six hours, and when the person opens the Marketplace. A turn the app is running stops, and the app restarts on the new version. An update that asks for more access stops the app until the person accepts the change. A theme updates without asking, when the desktop starts and every six hours. A connector keeps the version it was installed at.
