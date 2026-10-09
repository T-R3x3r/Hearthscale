---
title: Verified source
description: Link a source repository and check that its build matches your release.
---

Build verification compares a package built from your source with the published release. A match marks the listing's build as **Verified**. This is an automated build check, not a source-code review. It verifies every kind of package.

The build runs on GitHub's runners. Your source repository may be private; the repository hosting the downloadable release must be public.

## Link the source {#link}

::::steps
:::step

### Install the GitHub App

Install the [Hearthscale GitHub App](https://github.com/apps/hearthscale) on the repository containing your source. It asks for read access to the repository's contents and metadata, and nothing else. You can remove its access later.
:::
:::step

### Add the repository

Open the listing's **Verified source** section under **Publishing**. Enter the repository as **owner/name** and choose **Link it**.

Verification starts for the listed version. New listed releases are checked automatically. **Unlink** stops the checks and takes the **Verified** mark off the listing.
:::
::::

## What the build checks {#run}

The runner checks out the release tag from the source repository and finds the folder whose manifest names the listing's id. It installs dependencies without lifecycle scripts, from `pnpm-lock.yaml` or `package-lock.json` where the package folder or the repository root holds one, builds the package the way `hearthscale pack` does, and compares every file with the release asset. Line endings are normalized for the comparison, so a checkout with CRLF matches one with LF.

A match shows **Verified** on the listing's **Build** tile. The listing's information says the build was verified from the repository, or from a private repository, and on which date.

A mismatch, or a repository the App cannot read, adds a warning under **The source** in the scan results, naming up to five files that differ. It does not block the listing. While a run is under way, **Read the outcome** on the dashboard fetches its result.

## If the build does not match {#mismatch}

Check that:

- The source repository has the same tag as the release.
- The tagged files match the working copy you packaged.
- Dependencies match the committed lockfile.
- You built with the `hearthscale pack` of a current Hearthscale.
- The Hearthscale GitHub App can read the repository.

Package the tagged source with the matching toolchain, then publish the corrected release. A successful comparison verifies the build's origin; it does not establish that the package is safe.
