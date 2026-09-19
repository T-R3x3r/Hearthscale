---
title: Developer policies
description: What a listing may and may not do, what the scan enforces, what removal means, and what the store asserts about every entry.
---

These policies are published, and accepted once, on the form that lists a repository. The scan enforces what it can; the rest is what Hearthscale removes a listing for.

## Not allowed {#not-allowed}

- **Concealed code.** Minified is fine: whitespace removed, names shortened, files joined. Code assembled from character codes, hidden behind escapes, or decoded and run is not, and the scan refuses it.
- **Code that runs what it was not scanned with.** No `eval`, no functions built from strings, no module loaded by a computed name, no code fetched at run time.
- **An undisclosed host.** Every host the code reaches is listed in the manifest's `disclosures.network`, which the scan checks and the enable card shows.
- **Client-side telemetry.** An app sends nothing about its use to anyone. Server-side telemetry behind a disclosed host is a matter for the README and a privacy policy the README links.
- **Dynamic ads**, loaded over the network, and static ads outside the app's own interface.
- **Self-updating code**, and dependencies that update themselves. A new version is a new release.
- **A theme that loads from the network.** The lint refuses `@import` and remote `url()`.
- **Misuse of the Hearthscale name** in a way that suggests the listing is Hearthscale's own.

## Allowed with a disclosure {#allowed}

- **Closed source.** The scan reads the build, and the listing says so. A private source repository may be linked for the verified mark.
- **Payment or an account for full function**, stated as the manifest's `payment` kind and explained in the README.
- **Network use**, listed in the manifest and explained in the README where the reason is not obvious.
- **Files outside the app's data root**, listed in `disclosures.pathsOutsideDataRoot`.

## A licence {#licence}

The repository carries a `LICENSE` file GitHub recognises. Any licence: the store prints its name and never matches it against a list, ranks it or interprets it, and "Other" prints as readily as "MIT". Code taken from elsewhere keeps its own licence and its attribution.

## Removal {#removal}

Hearthscale removes a listing that turns out malicious, that repeatedly breaks these policies, or whose publisher does not answer about a problem. The entry leaves the catalogue and nobody can install it again from there; what people installed keeps working, and its settings page says it is no longer listed. There is no remote kill switch: software on a private machine is not switched off from outside.

A publisher takes a listing down with **Archive** on the dashboard, and puts it back the same way.

## What the store asserts {#asserts}

Two facts, both checkable: the asset's hash matches what was scanned, and the asset came from a release in the repository the entry names, published by an account that owns it. Where the publisher linked their source, a third: the build on GitHub's runner matched the asset. Nothing else is claimed. There is no reviewed badge, no rating, and no promise about what an app does beyond the facts on its page and the sandbox it runs in.
