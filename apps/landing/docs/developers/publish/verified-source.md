---
title: Verified source
description: Link a source repository and check that its build matches your release.
---

Build verification compares a package built from your source with the published release. A match adds **Build verified from** to the listing. This is an automated build check, not a source-code review.

The build runs on GitHub's runners. Your source repository may be private; the repository hosting the downloadable release must be public.

## Link the source {#link}

::::steps
:::step

### Install the GitHub App

Install the [Hearthscale GitHub App](https://github.com/apps/hearthscale) on the repository containing your source. It needs read access to the repository's contents. You can remove its access later.
:::
:::step

### Add the repository

Open the listing's **Verified source** section under **Publishing**. Enter the repository as **owner/name**.

Verification starts for the listed version. New listed releases are checked automatically.
:::
::::

## What the build checks {#run}

The runner checks out the release tag from the source repository. It installs dependencies from the lockfile without lifecycle scripts, builds with the packaging workflow and compares the output with the release asset. Text-file line endings are normalized for comparison.

A match shows **Build verified from** the repository and a date. Private source is labelled **from a private repository**.

A mismatch or inaccessible repository adds a warning under **The source** in the scan results. It does not block the listing. Choose **Read the outcome** on the dashboard to refresh a pending result.

## If the build does not match {#mismatch}

Check that:

- The source repository has the same tag as the release.
- The tagged files match the working copy you packaged.
- Dependencies match the committed lockfile.
- You used the esbuild version supplied with the current packaging command.
- The Hearthscale GitHub App can read the repository.

Package the tagged source with the matching toolchain, then publish the corrected release. A successful comparison verifies the build's origin; it does not establish that the extension is safe.
