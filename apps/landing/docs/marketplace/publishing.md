---
title: Publishing
description: List an app, a plugin or a theme in three steps, what the scan checks on every release, what the dashboard shows, and how a private source repository earns the verified mark.
---

Publishing is open to everyone and nobody reads a queue: a repository you own becomes an entry, every release of it becomes a version, and a scan of the built code decides within minutes.

## Three steps {#steps}

::::steps
:::step
**Put the repository on GitHub, public.** It holds the source or only the build, a `README.md`, a `LICENSE` file GitHub recognises, `icon.svg` or `icon.png` at the root, and optionally a `screenshots/` folder. A private source repository is fine — see [verified source](#verified) — but the repository the release lives in must be public, because the client downloads the release's own asset.
:::
:::step
**Publish a release.** Run `hearthscale pack` in the app or theme folder; it writes one `<id>-<version>.zip` and prints the release tag. Create a GitHub release whose **tag is the manifest's version**, with that zip attached — or one zip per package where the repository holds [several](/docs/marketplace/packaging#several). See [packaging](/docs/marketplace/packaging).
:::
:::step
**List it once.** Log in at [hearthscale.com/account](/account), connect GitHub under **Publishing**, and submit the repository's address. Hearthscale checks that the account owns the repository — as its owner, or as a public member of the organisation that does — reads the latest release, scans it, and lists it when the scan passes.
:::
::::

From then on, **a release is a version**. Hearthscale reads every listed repository's latest release every five minutes, and **Check for new releases** on the dashboard reads it at once. A draft or a pre-release is left alone.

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
- **Archive** — takes the entry out of the catalogue; **Put it back** lists it again. What people installed keeps working.

Nothing on a listing is edited here. The icon, the screenshots, the README, the categories and the payment kind all live in the repository, so a change is a release.

## Verified source {#verified}

By default a listing says **Nobody has read the source**, and that is true: the scan reads the build. A publisher who wants more installs the [Hearthscale App](https://github.com/apps/hearthscale) on the repository that holds the package's source, public or private, and names that repository under **Verified source** on the entry's dashboard. For every release from then on, a workflow on GitHub's own runner checks the tag out with a token the App mints, builds the package the way `hearthscale pack` does, and compares every file with the release's asset. A match earns the listing the line **Build verified from** that repository, or **from a private repository** where it is not public; a mismatch is a warning on the scan that withholds nothing. The source is read on GitHub's runner and never on Hearthscale's servers, and nobody at Hearthscale reads it.

The build on the runner installs the package's dependencies from its lockfile with no lifecycle script, then bundles with the same esbuild release the `hearthscale` command uses. A package built with another release of the command may differ by a byte and read as unverified; publish it again with the current command.
