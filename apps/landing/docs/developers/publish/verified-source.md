---
title: Verified source
description: The optional mark on a listing whose release was built from its source on GitHub's runner, and how a private source repository earns it.
---

By default a listing says **Nobody has read the source**, and that is true: the scan reads the build. A listing can carry more, **Build verified from** a repository, when the release provably came from that source. The check runs on GitHub's own runner, never on Hearthscale's servers, and nobody at Hearthscale reads the source.

## Link the source {#link}

::::steps
:::step
**Install the Hearthscale App** on the repository that holds the package's source: open [github.com/apps/hearthscale](https://github.com/apps/hearthscale), press Install, and pick that repository. The App reads the repository's contents and nothing else, and you can uninstall it at any time. The source may be private; only the repository the release lives in has to be public.
:::
:::step
**Name the repository** under **Verified source** on the entry's dashboard, as `owner/name`. A run starts for the listed version at once.
:::
::::

## What a run does {#run}

For the listed version, and for every release from then on, a workflow in Hearthscale's own repository checks the tag out of your source with a token the App mints, installs the package's dependencies from its lockfile with no lifecycle script, builds the package the way `hearthscale pack` does with the same esbuild release, and compares every file with the release's asset. Line endings are not compared, so a package packed on Windows verifies from a checkout on Linux.

A match earns the listing **Build verified from** your repository, or **from a private repository** where it is not public, with the date. A mismatch, or a source the App cannot reach, is a warning under **The source** on the version's scan, and it withholds nothing. The dashboard says while a run is in flight and offers **Read the outcome** to check now instead of at the next five-minute read.

## When it does not match {#mismatch}

The build on the runner is byte-for-byte. A release packed with another esbuild than the current `hearthscale` command bundles, with dependencies that differ from the lockfile, or from a working copy that differs from the tag, reads as unverified. Pack the tag's checkout with the current command and publish the release again.
