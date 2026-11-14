---
title: Publish to the Marketplace
description: Package an app, publish a GitHub release and submit the repository.
---

Publish packages through a public GitHub repository. Hearthscale scans the
latest release and lists packages that pass. Users download from GitHub;
Hearthscale checks each package's recorded size and hash before installation.

## Before you start {#before}

You need:

- A package that passes [packaging](/docs/developers/publish/packaging).
- A public GitHub repository owned by you or an organisation you're a public member of.
- A Hearthscale account with GitHub connected under **Publishing → Connect GitHub**.

Source may stay private; the release repository must be public.
See [Verified source](/docs/developers/publish/verified-source) to link a separate source repository.

Apps and connectors must target the current app API major. Listings for an
older major are withheld until updated. The latest scan shows a notice;
no email is sent for this.

## Publish your first version {#steps}

::::steps
:::step

### Prepare the repository

Commit the package, README, icon and optional screenshots beside the manifest.
Keep a GitHub-recognised LICENSE at the repository root. See
[listing files](/docs/developers/publish/packaging#pictures).
:::
:::step

### Create a release

Sign in with the [GitHub CLI](https://cli.github.com/), commit your changes,
and run this from the package folder:

```sh
hearthscale publish
```

The command packages the app, pushes the branch to `origin`, tags the commit
with the manifest's version, pushes the tag and creates a release with the
zip attached. An existing tag stops publication; raise the manifest version.

Archives are written beside the package folder. Add `*.zip` to `.gitignore`
if that location is inside the repository.

To release manually, run `hearthscale pack` and attach `<id>-<version>.zip`.
The tag must match the version exactly: `1.2.0`, without a `v`. Only the latest
release is scanned; drafts and pre-releases are excluded. Repositories with
[several packages](/docs/developers/publish/packaging#several) attach one zip per package.
:::
:::step

### Submit the repository

Under **Publishing** in your [account](/account), enter `owner/name` or the
GitHub URL, accept the [developer policies](/docs/developers/publish/policies)
and choose **List it**.

Hearthscale checks ownership and scans the release. Passing packages are
listed. A readable manifest that fails scanning appears as **Not listed yet**;
publish a corrected release.

Package IDs belong permanently to one repository, even after removal or
account deletion. Another repository cannot reuse them.
:::
::::

:::figure{caption="Publishing, in your account: the repository form, and your listings with their state and version."}
![The Publishing page: a Repository field with the developer policies checkbox and List it, and Your entries listing Scratch board, Listed, version 1.0.0, app.](/docs/images/dev-publishing.jpg)
:::

## Publish an update

Create a release with a new version. Hearthscale checks every five minutes;
**Check for new releases** checks immediately.

Submit each repository once. Later releases can add packages. Omitted
packages keep their listed versions.

## Require a newer Hearthscale {#hearthscale}

When a release uses something a newer Hearthscale added, set
[`hearthscale`](/docs/developers/apps/manifest#hearthscale) in its manifest
to that version, such as `0.4.0`. Users of an older Hearthscale keep the
newest earlier release that their version runs, and get the new one once
they update Hearthscale. Hearthscale 0.3 and earlier get only releases
that do not set `hearthscale`.

Keep your earlier releases and their zips on GitHub: users of an older
Hearthscale download them from there.

## Change the listing {#listing}

Listing content comes from the release tag. Publish a release to change it.

| Listing content                                                   | Source                                                                                                |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Name, description, version and payment kind                       | The package's manifest                                                                                |
| Categories                                                        | The package's manifest                                                                                |
| Sample prompts under **Try asking**                               | The manifest's `examples`                                                                             |
| Icon, screenshots, cover and the text under **About**             | The icon, `screenshots/`, the cover and `README.md` beside the manifest                               |
| **Access and requirements**                                       | What the app asks for in the manifest: the facts `hearthscale pack` prints                            |
| **Also installed**                                                | The manifest's `recommends`                                                                           |
| Publisher, repository and licence                                 | GitHub: the account that owns the repository, and the licence GitHub reports                          |
| The **Build of** tile, with its date: **Scanned** or **Verified** | The scan of the listed version and its [build verification](/docs/developers/publish/verified-source) |
| **Downloads**                                                     | GitHub's count of downloads of the package's zips over every release, read once an hour               |
| The rating, out of five stars                                     | The ratings of signed-in readers of the listing's page; you cannot rate your own listing              |

## Read the scan results {#scan}

Scans inspect packages without running them. Errors block publication;
warnings do not. Failed updates leave the listed version available.

The scan checks:

- Archive size, entry count, declared sizes and paths. Paths must stay inside
  the archive and be unique regardless of case.
- Manifest fields, release tag, listing files and repository licence.
- External imports: backends may import `@hearthscale/app`; views,
  `@modelcontextprotocol/ext-apps`; bundled servers, only their
  [allowed Node APIs](/docs/developers/apps/mcp#bundled). Connector servers may
  also import the MCP SDK and `zod`.
- Runtime-built backend code, including `eval`, `new Function`, dynamic
  imports, `vm` and computed `require`. Views and bundled servers are governed
  by their runtime restrictions instead.
- Concealed code in backends, views and bundled server entries.
- Loaded or contacted addresses against `environment.network`. Wildcards
  exclude the bare domain; a declared port covers only that port. Plain-text
  addresses pass. Unused declared hosts produce warnings.
- Theme files and stylesheet rules.

Scans exceeding half the server's available memory are rejected. Reduce
large embedded data or bundles if this happens.

`hearthscale pack` checks manifests, referenced files, backend builds, archive
limits, bundled Node imports and theme stylesheets. The full scan runs only
on Marketplace releases. See [packaging limits](/docs/developers/publish/packaging)
and [code policies](/docs/developers/publish/policies).

Findings appear in the dashboard; failed listings also trigger an email.
Failures are not automatically rescanned. Publish a corrected release, or
choose **Scan again** after fixing something outside it, such as the repository licence.

## Use the dashboard {#dashboard}

Open a listing under **Publishing** to see its state, version and latest scan.

| Control                | Use it to                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------- |
| Check for new releases | Read the repository's latest release at once.                                       |
| Scan again             | Scan the release of the latest scan again.                                          |
| Verified source        | Link a source repository for build verification of the package, or unlink it.       |
| Archive                | Take the listing out of the Marketplace.                                            |
| Put it back            | List an archived listing again, or withhold it if it is built for an earlier major. |

Archiving removes the listing; installed copies keep working.

## How users install and update {#install}

Users review requested access before installation. Apps and connectors start
enabled; themes wait for the user to apply them. Users can choose which
`recommends` packages to install. Recommended connectors attach to the app.

Apps update at startup, every six hours and when the Marketplace opens,
to the newest release the user's Hearthscale runs. Failures retry on the
next catalogue read. Updating stops running turns;
the next call uses the new version.

- More access: the app stops until the user accepts it in the app's settings.
- Less access: the update applies immediately.
- Themes update at startup and every six hours without asking.
- Connectors update the same way when the new version asks for nothing more.
  One that asks for more waits until the user chooses **Update** in its
  settings. A connector the user disconnected stays disconnected.
