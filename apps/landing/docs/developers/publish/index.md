---
title: Publish to the Marketplace
description: Package an extension, publish a GitHub release and submit its repository.
---

Publish an app, plugin or theme from a public GitHub repository. Hearthscale scans the release package and lists it when the scan passes. Future releases update the same listing.

The download comes from your repository. Hearthscale records the package's hash so the installer can check it.

## Before you start {#before}

You need:

- A working extension that passes [packaging](/docs/developers/publish/packaging), with the fields and files required for a listing.
- A public GitHub repository you own, or one owned by an organisation you publicly belong to.
- A Hearthscale account with GitHub connected. If you signed in another way, open **Publishing** under your [account](/account) and choose **Connect GitHub**.

Your source can be private, but the repository hosting the release must be public. See [Verified source](/docs/developers/publish/verified-source) to link a separate source repository.

## Publish your first version {#steps}

::::steps
:::step

### Prepare the repository

Commit the package and its listing files: a README, icon and optional screenshots. Keep a LICENSE file that GitHub recognises at the repository root. [Packaging](/docs/developers/publish/packaging#pictures) explains where each file belongs.
:::
:::step

### Create a release

Commit your changes, then run **hearthscale publish** in the package folder. It packs the package, tags the commit with the manifest's version, pushes the tag and creates the GitHub release with the zip attached. It needs the [GitHub CLI](https://cli.github.com/) signed in to your account.

To make the release by hand instead, run **hearthscale pack** and attach the resulting **<id>-<version>.zip** to a GitHub release. Use the manifest's exact version as the release tag. For version **1.2.0**, the tag is **1.2.0**, without a **v** prefix. Publish a regular release; drafts and pre-releases are not listed.

A repository with several packages attaches one zip per package. See [multiple packages](/docs/developers/publish/packaging#several).
:::
:::step

### Submit the repository

Open **Publishing** under your account. Read the [developer policies](/docs/developers/publish/policies), accept them and submit the repository's address.

Hearthscale checks ownership and scans the latest release's packages. Packages that pass appear in the Marketplace.
:::
::::

## Publish an update

Create another release with a new version. Hearthscale checks listed repositories every five minutes. Choose **Check for new releases** on the dashboard to check immediately.

You only submit the repository once. A later release can add another package, such as a plugin, and create its listing from the same repository.

## Maintain the listing {#listing}

The listing reads its content from the repository at the release tag. Publish a release to update it.

| Listing content                        | Source                                        |
| -------------------------------------- | --------------------------------------------- |
| Name, description and payment kind     | Package manifest                              |
| App and plugin categories              | Package manifest                              |
| Icon, screenshots and description body | Package folder's icon, screenshots and README |
| Requested access                       | Permissions derived from the app manifest     |
| Publisher, repository and licence      | GitHub repository                             |
| Scan and build verification status     | Checks for the listed version                 |

## Read the scan results {#scan}

The scan inspects the built package without running it. An **error** prevents that version from being listed. A **warning** is shown but does not block publication. If an update fails, the previously listed version remains available.

The scan checks:

- Archive size, file count, paths and the root manifest.
- Manifest fields, release version and repository licence.
- Backend and UI imports, concealed code and dynamic code execution.
- Network addresses found in the code against declared hosts.
- The icon, README and screenshots.
- Allowed theme files and stylesheet rules.

See [packaging requirements](/docs/developers/publish/packaging) for the limits. Fix errors and publish a new release. The dashboard keeps the findings; email notifications are also sent when available.

## Use the dashboard {#dashboard}

Open a listing under **Publishing** to see its listed version and scan history.

| Control                | Use it to                                                 |
| ---------------------- | --------------------------------------------------------- |
| Check for new releases | Check the repository's latest release now.                |
| Request review         | Repeat the scan for the release shown in the latest scan. |
| Verified source        | Link a source repository for build verification.          |
| Archive                | Remove the listing from the catalogue.                    |
| Put it back            | Restore an archived listing.                              |

Archiving leaves installed copies working. Edit listing content in the repository, then publish a release.

## Understand installation and updates {#install}

Marketplace installation enables an app after the person has seen its requested access. Updates with unchanged access apply automatically. An update that requests more access stops the app until the person accepts the change. Themes update without an access request.

Next: [package an extension](/docs/developers/publish/packaging), [verify its source](/docs/developers/publish/verified-source) or [read the developer policies](/docs/developers/publish/policies).
