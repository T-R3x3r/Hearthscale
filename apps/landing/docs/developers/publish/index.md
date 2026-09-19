---
title: Publish to the Marketplace
description: The whole path from a folder on your machine to a listing people install, in three steps, and what happens on every release after.
---

Publishing is open to everyone and nobody reads a queue: a public GitHub repository you own becomes a listing, every release of it becomes a version, and a scan of the built code decides within minutes. What people install is the release's own asset, from your repository, checked against the hash the scan recorded.

## Before you start {#before}

- A package with a manifest that passes `hearthscale pack`. An app or a plugin holds `app.json`, a theme holds `manifest.json`; [packaging](/docs/developers/publish/packaging) lists the fields a listing needs beyond what a dev-linked app needs, `categories`, `payment` and `license`.
- A GitHub account that owns the repository, or is a public member of the organisation that does.
- A Hearthscale account, logged in at [hearthscale.com/account](/account) with GitHub connected. Sign in with GitHub and the connection is made; sign in another way and **Publishing** offers **Connect GitHub**.

## Three steps {#steps}

::::steps
:::step
**Put the repository on GitHub, public.** It holds the source or only the build, and beside the package: a `README.md`, a `LICENSE` file GitHub recognises, `icon.svg` or `icon.png`, and optionally a `screenshots/` folder with up to five pictures. A private source repository is fine — see [verified source](/docs/developers/publish/verified-source) — but the repository the release lives in must be public, because the client downloads the release's own asset.
:::
:::step
**Publish a release.** Run `hearthscale pack` in the package's folder; it writes one `<id>-<version>.zip` beside it and prints the release tag. Create a GitHub release whose **tag is the manifest's version**, with that zip attached. A repository that holds an app and the plugins it ships attaches one zip per package to the one release; [packaging](/docs/developers/publish/packaging#several) covers that layout.
:::
:::step
**List it once.** Open **Publishing** under your account, read the [developer policies](/docs/developers/publish/policies), and submit the repository's address. Hearthscale checks that your GitHub login owns it, reads the latest release, scans every zip on it, and lists each package the scan passes. The listing is live on [hearthscale.com/marketplace](/marketplace) and in every client's Marketplace at once.
:::
::::

From then on, **a release is a version**. Hearthscale reads every listed repository's latest release every five minutes, and **Check for new releases** on the dashboard reads it at once. A draft or a pre-release is left alone. A zip on a later release whose id is not listed yet becomes a new listing under the same repository, so a plugin added to an app's repository needs no second submission.

## What a listing shows {#listing}

Everything on the listing comes from the repository at the release tag, so a change to any of it is a release:

| On the listing         | From                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------- |
| The logo               | `icon.svg` or `icon.png`, named by the manifest's `icon`; a theme's sits beside its manifest |
| Name, description      | The manifest                                                                             |
| Categories, payment    | The manifest's `categories` and `payment`                                                |
| Screenshots            | `screenshots/`, up to five, in name order                                                |
| The body               | `README.md`, rendered as GitHub renders it                                               |
| What it asks for       | The consent facts derived from the manifest, the same ones the installer re-derives      |
| Provenance             | Your GitHub login, the repository, the licence GitHub recognises, the version            |
| The safety line        | The scan date and **Nobody has read the source**, or **Build verified from** your source |

## The scan {#scan}

Every release is read as the built code the machine will run. Nothing you wrote is executed. The findings are grouped by section and rated: an **error** withholds the version and leaves the listed one standing, a **warning** is shown and lets it through.

| Section      | What is checked                                                                                                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The archive  | One zip per package on the release; under 64 MB unpacked and 2000 entries; no path that reaches outside; `app.json` or `manifest.json` at the root.                                                 |
| The manifest | Parsed by the same validator the client runs; `version` equal to the tag; `description`, `categories`, `payment` and `license` present; a LICENSE file GitHub recognises in the repository.         |
| The imports  | `backend.js` requires only `@hearthscale/app` and Node's own modules; `ui.js` imports nothing outside the archive.                                                                                  |
| The code     | No `eval`, no `new Function`, no `vm`, no computed `require` or `import`; no text assembled from character codes or hidden behind escapes; no decoded text run. Minified is fine, concealed is not. |
| The network  | Every host the code names as an address is listed in `disclosures.network`; one it does not list is an error, and a disclosed host the code never names is a warning.                               |
| The pictures | The icon under 256 KB; up to five files in `screenshots/` as PNG, JPEG or WebP under 2 MB each; a README.                                                                                           |
| A theme      | The manifest, only the files a theme holds, and every sheet through the same lint the client applies.                                                                                               |

A release with an error is named on the dashboard, and by mail where Hearthscale can send it. Fix the repository and publish a new release; the next check lists it.

## The dashboard {#dashboard}

**Publishing**, under your account, lists your entries. An entry's page shows the listed version, the dates, how many releases were scanned, the latest scan with every finding, and:

- **Check for new releases** — reads the repository's latest release now.
- **Request review** — scans the current release again.
- **Verified source** — names the repository your source lives in; see [verified source](/docs/developers/publish/verified-source).
- **Archive** — takes the entry out of the catalogue; **Put it back** lists it again. What people installed keeps working.

Nothing on a listing is edited here.

## What people get {#install}

Installing from the store enables the app at once: the page showed every consent fact before the press, so no card asks again. An update whose facts did not widen applies itself; one that asks for more stops the app until the person accepts the difference. So a new version that adds a disclosure, a tool or a capability is a version people will see a card for, and one that does not is silent. A theme is replaced silently, since it has nothing to consent to.

::::cards{cols="3"}
:::card{title="Packaging" href="/docs/developers/publish/packaging" icon="terminal-line"}
What `hearthscale pack` writes, the fields a listing needs, several packages in one repository.
:::
:::card{title="Verified source" href="/docs/developers/publish/verified-source" icon="shield-check-line"}
The optional mark for a build that matches its source.
:::
:::card{title="Developer policies" href="/docs/developers/publish/policies" icon="file-text-line"}
What a listing may and may not do.
:::
::::
