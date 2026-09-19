---
title: Marketplace
description: What the Marketplace lists, how an install works in one press, how updates arrive, and what the store does and does not assert about a listing.
---

The Marketplace is where apps, plugins, connectors and themes come from. It is the same store on [hearthscale.com/marketplace](/marketplace) and behind the **Marketplace** button at the foot of the desktop client's sidebar; the site hands an install to the client, and the client installs.

## What it lists {#catalogue}

Four kinds, switched at the top of the store:

| Kind      | What it is                                                                                 |
| --------- | ------------------------------------------------------------------------------------------ |
| App       | A workspace with an assistant, a main view, panels or tools, such as Ash.                  |
| Plugin    | An app that publishes tools for other apps through a connector and has no view of its own. |
| Connector | A remote service the client signs in to, listed by Hearthscale itself.                     |
| Theme     | A folder of stylesheets, colourways, icons or fonts for the client's Appearance settings.  |

Apps and plugins carry one to three categories, which the chips under the kind switch filter by. The search field reads names and descriptions, and the sort orders by name, by newest listing, or by most recent release.

Every listing comes from its publisher's own GitHub repository: the icon, the screenshots and the README are the files there at the release, and the download is the release's own asset. The catalogue holds text and a hash, and no copies.

## A listing's page {#listing}

An entry's page shows the logo, the publisher, the version, the categories and the payment kind — **Free**, **Optional payment** or **Paid**, a disclosure and never a price — then the screenshots, the README, and for an app or a plugin **What it asks for**: one row per consent fact drawn from the manifest, before anything is downloaded. The installer re-derives the same facts from the archive and refuses one that disagrees, so the page and the machine cannot differ.

Under those stands the provenance line, made only of what the entry carries:

```
Published by jane · github.com/jane/hearthscale-notes · MIT · 1.2.0 · since 2026-08-20
```

and the safety line: the date the release was scanned and the words **Nobody has read the source**, or, where the publisher linked their source repository and the build on GitHub's runner matched the release, **Build verified from** that repository.

## Installing {#install}

Press **Install** in the client, or **Open in Hearthscale** on the site, which opens the same page in the client. Hearthscale downloads the asset, checks its size and hash against the catalogue, unpacks it aside, reads the manifest again, and puts the folder in place. **An app installed this way is enabled at once** and appears in the sidebar: the page showed every consent fact before the press, so no second card asks again. The four steps are shown as words, **Downloading…**, **Checking…**, **Unpacking…**, **Installed**.

A connector is switched on by Install and stays unauthorised until you sign in. A theme lands in your own themes folder; **Apply** on its page wears it on the axes it supplies, and the Appearance page lists it with **From the Marketplace** under its name.

Where an entry recommends others, they are listed under Install with **Clear** and **Keep** on each, and the kept ones install first.

A first run with no network browses the catalogue that ships inside Hearthscale and installs nothing from it: "Hearthscale needs a connection to install this".

## Updates {#updates}

Opening the Marketplace fetches a fresh catalogue. After that, Hearthscale re-checks every six hours while something you installed came from it, and never contacts the catalogue otherwise. A listed version that differs from the one on this computer is installed by itself. Where the new version asks for more than you agreed to, the app stops and its settings page shows the difference before it runs again; a theme has nothing to agree to and is replaced silently.

An entry its publisher archived or Hearthscale removed leaves the catalogue. What you installed keeps working, and the app's settings page says **No longer listed in the Marketplace**.

## What the store asserts {#asserts}

Two things, both checkable, and neither a promise of safety: the asset's hash matches what was scanned, and the asset came from a release in the repository the entry names, published by an account that owns it. What carries safety is what you can see: the facts on the page, re-derived by the installer; the sandbox every app runs in; and the scan of the built code every release goes through before it is listed, described under [publishing](/docs/developers/publish#scan). There is no reviewed badge, no rating and no review queue.

::::cards{cols="3"}
:::card{title="Publish to the Marketplace" href="/docs/developers/publish" icon="download-2-line"}
A repository once, then a release per version.
:::
:::card{title="Packaging" href="/docs/developers/publish/packaging" icon="terminal-line"}
What `hearthscale pack` writes, and the files beside it.
:::
:::card{title="Developer policies" href="/docs/developers/publish/policies" icon="shield-check-line"}
What a listing may and may not do.
:::
::::
