---
title: Marketplace
description: Find extensions, review their access and keep them up to date.
---

Open **Marketplace** at the bottom of Hearthscale's sidebar, or browse the [Marketplace website](/marketplace). Both show the same catalogue. The website opens a listing in the desktop app when you want to install it.

## Find an extension {#catalogue}

Choose a kind at the top of the store:

| Kind      | Use it for                                                 |
| --------- | ---------------------------------------------------------- |
| App       | An assistant, workspace, main view or panels.              |
| Plugin    | Tools and panels for your apps, with no window of its own. |
| Connector | A service integration listed by Hearthscale.               |
| Theme     | Styles, colourways, icons or fonts.                        |

Filter apps and plugins by category, or search names and descriptions. Sort by name, newest listing or most recent release.

## Review a listing {#listing}

A listing shows its publisher, version, screenshots and README. **Free**, **Optional payment** or **Paid** describes its payment requirements; check the README for details.

For an app or plugin, read **Access and requirements** before installing. It says what the package may do, such as "Reads files" or "Can browse as you", in the same words as the app's settings page. This access comes from the manifest, and Hearthscale checks that the downloaded package declares the same access.

The listing also identifies its repository and licence. Apps, plugins and themes download from their publisher's GitHub releases.

## Install an extension {#install}

Choose **Install** in Hearthscale. On the website, choose **Open in Hearthscale** first.

For an app or plugin, Hearthscale asks first: the confirmation lists what the package may do, and choosing **Install** there installs and enables it. Hearthscale downloads and checks the package before installing it. Apps with a main view appear in the sidebar; plugins provide tools without adding a main view.

A connector may need you to sign in before it can be used. For a theme, choose **Apply** to use the appearance settings it provides. Installed themes also appear in **Settings → Appearance**. A theme or colourway of your own is never replaced: when its folder has the name of a theme in the catalogue, the Marketplace asks you to rename your folder first.

For a package that recommends other extensions, the same confirmation has one switch per recommendation, on by default, with what each one may do. An extension you already have is reused, and a recommended connector is attached to the new app.

An agent may suggest a listed extension it could use: a chip appears in the conversation, never a card. Accepting it installs the extension and shows its enable card, so you see what it may do before it runs.

An internet connection is required to browse and to install. Offline, Marketplace shows the catalogue it last fetched, or asks you to connect if it has never fetched one.

## Get updates {#updates}

Opening Marketplace refreshes the catalogue. While you have extensions installed from it, Hearthscale also checks it when it starts and every six hours after that.

Available updates install automatically. If an app update asks for more access, the app stops and its settings page shows what changed. Review and accept that access before enabling it again. Theme updates apply without an access request.

If a publisher archives a listing or Hearthscale removes it, your installed copy keeps working. Its settings page shows **No longer listed in the Marketplace**.

## Understand the scan {#asserts}

Each published package is scanned before it is listed. The installer checks that its download matches the scanned package's hash.

Under **Build of** and a date, a listing shows **Scanned** when the automated scan checked the built package, and **Verified** when a separate build from the linked source matched the release. Neither label is a security endorsement.

Read the requested access and the publisher's information before installing. See [the publishing guide](/docs/developers/publish#scan) for what the scan checks.

Building an extension? Follow [Publish to the Marketplace](/docs/developers/publish).
