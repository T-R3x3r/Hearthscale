---
title: Marketplace
description: Find apps, connectors and themes, review what they may do and keep them up to date.
---

Open the Marketplace with **Marketplace**, the last button on the rail. It opens as a tab in the tile you work in. You can also browse the [Marketplace website](/marketplace): both show the same catalogue, and the website opens a listing in the desktop app when you want to install it.

## Find an app, a connector or a theme {#catalogue}

Choose a kind at the top of the Marketplace, or **All** to see every kind:

| Kind       | What it holds                                                                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Apps       | Apps with screens of their own, such as Ash or the Browser, and headless apps, which offer tools and skills to your other apps without a screen. |
| Connectors | An MCP server that links your apps to an outside service.                                                                                        |
| Themes     | Shapes, colours, icons or fonts for Hearthscale.                                                                                                 |

Filter apps and connectors by category, or search the whole catalogue by name and description. Sort the list by name, by **Newest** or by **Recently updated**.

## Review a listing {#listing}

A listing shows its publisher, version, price, size, licence, screenshots and README. Its price is **Free**, **Optional payment** or **Paid**; the README gives the details. Hearthscale's own apps are free: Ash, Browser, Files, Diff, Terminal, Schedules and Artifacts.

For an app or a connector, read **Access and requirements** before you install it. It lists what the package may do, such as "Reads files", "Talks to the network: api.example.com" or "Can browse as you", in the same words as the app's settings page. This list comes from the package's manifest, and Hearthscale checks that the package it downloads declares the same access. A theme lists what it **Supplies** instead: its shape, its light or dark colours, its icons or its font.

The listing also names its repository and licence. Every package downloads from its publisher's GitHub releases.

## Install {#install}

Choose **Install** in Hearthscale. On the website, choose **Open in Hearthscale** first.

For an app or a connector, Hearthscale asks first: the confirmation lists what the package may do, and **Install** there installs it and enables it. Hearthscale downloads and checks the package before it installs it, and the button shows each step, such as **Downloading…** and **Checking…**, then **Installed**. On an installed listing, **Installed** opens the package's settings page. An app with a screen gets its own button on the rail. A headless app gets no button: it is attached to every app with an agent, and you can switch it off for one app on that app's settings page ([Apps](/docs/app/use/apps)).

A connector is not attached to any app when you install it: choose the apps that may use it on its page in **Settings → Connectors**. If it needs a sign-in, that page shows **Sign in** ([Connectors](/docs/app/extend/connectors#sign-in)).

For a theme, choose **Install**, then **Apply** to use its whole look, as selecting it in **Settings → Appearance** does; the button then says **Applied**. Installed themes also appear in **Settings → Appearance**. A theme of your own is never replaced: when its folder has the name of a theme in the catalogue, the Marketplace asks you to rename your folder first.

When an app installs other apps or connectors with it, the confirmation has a switch for each one at its top, on by default, and then lists what the app and each one you keep may do. Its button counts them, such as **Install 2**. A package you already have is reused, and a connector that comes with the app is attached to it.

An agent may suggest a listed app it could use. A bar above the composer says that the app is not installed, with **Install** and **Not now**. **Install** installs the app without enabling it and opens its settings page, so you see what it may do before you enable it.

A package made for another version of Hearthscale cannot be installed, and its button says why: **Needs a newer Hearthscale** or **Built for an older Hearthscale**.

You need an internet connection to browse and to install. Offline, the Marketplace shows the catalogue it last fetched, or asks you to connect if it has never fetched one.

## Get updates {#updates}

Opening the Marketplace refreshes the catalogue. While you have packages installed from it, Hearthscale also checks it when it starts and every six hours after that.

Updates of apps install automatically, and a listing whose newer version you do not have offers **Update to** and the version. If an update asks for more access, the app stops and a notification says so; click it to open the app's settings page. That page says "This app asks for more than you approved:", lists what it asks for, such as "Talks to the network: api.github.com", and offers **Accept and enable**. Theme updates apply without a question. When a listed connector changes, its page in **Settings → Connectors** says so and offers **Re-install**.

If a publisher archives a listing or Hearthscale removes it, your installed copy keeps working. Its settings page shows **No longer listed in the Marketplace**.

## Understand the scan {#asserts}

Each published package is scanned before it is listed. The installer checks that its download matches the scanned package's hash.

A listing shows **Scanned** when the automated scan checked the built package, and **Verified** when a separate build from the linked source matched the release, with **Build of** and the date under it; point at the **?** for what each means. Neither label is a security endorsement.

Read the requested access and the publisher's information before installing. See [the publishing guide](/docs/developers/publish#scan) for what the scan checks.

Building an app, a connector or a theme? Follow [Publish to the Marketplace](/docs/developers/publish).
