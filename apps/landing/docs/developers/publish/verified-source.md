---
title: Verified source
description: Link a source repository and check that its build matches your release.
---

Build verification compares a package built from your source with the published release. A match marks the listing's build as **Verified**. Verification is available for every package kind and checks build output without reviewing the source code.

The build runs on GitHub's runners. Your source repository can be private, but the repository that hosts the release must be public.

## Link the source {#link}

::::steps
:::step

### Install the GitHub App

Install the [Hearthscale GitHub App](https://github.com/apps/hearthscale) on the repository that holds your source. It asks only for read access to the repository's contents and metadata. You can remove its access later.
:::
:::step

### Add the repository

Under **Publishing**, open the listing's **Verified source** section. Enter the repository as `owner/name` and choose **Link it**.

Verification starts for the listed version, and new listed releases are checked automatically. **Unlink** stops the checks and removes the **Verified** mark from the listing.
:::
::::

## What the build checks {#run}

The runner:

1. Checks out the release tag from the source repository, and finds the folder whose manifest names the listing's id.
2. Installs dependencies without lifecycle scripts in the package folder, or the repository root if only that has a `package.json`. It uses `pnpm-lock.yaml` or `package-lock.json` when present, otherwise `npm install`.
3. Builds the package as `hearthscale pack` does.
4. Compares every file with the release asset. Line endings are normalized first, so a checkout with CRLF matches one with LF.

A match shows **Verified** on the listing's **Build of** tile, whose label includes the date. The listing identifies the source repository, or says it is private, and gives the verification date.

A mismatch or an unreadable source repository adds a warning under **The source** in the scan results, without blocking the listing. For a mismatch, the warning names up to five differing files. While a run is in progress, choose **Read the outcome** on the dashboard to fetch its result. When the verifier itself changes, every listed version that did not verify is checked again.

## If the build does not match {#mismatch}

Check that:

- The source repository has the same tag as the release.
- The tagged files match the working copy you packaged.
- The dependencies match the committed lockfile.
- You built with the `hearthscale pack` of a current Hearthscale.
- The Hearthscale GitHub App can read the repository.

Package the tagged source with the matching toolchain, then publish the corrected release. A successful comparison verifies the build's origin; it does not establish that the package is safe.
