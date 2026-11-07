---
title: Marketplace
description: Find and install apps, connectors and themes, review their access, and manage updates.
---

Choose **Marketplace**, the last button on the rail, to open it in the active tile. You can also browse the [Marketplace website](/marketplace). Both show the same catalogue; the website opens listings in the desktop app for installation.

## Find an app, a connector or a theme {#catalogue}

Choose a kind at the top of the Marketplace, or **All** to see every kind:

| Kind       | What it provides                                                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Apps       | Apps with screens of their own, such as Ash or the Browser, and headless apps, which offer tools and skills to your other apps without a screen. |
| Connectors | An MCP server that links your apps to an outside service.                                                                                        |
| Themes     | Shapes, colours, icons or fonts for Hearthscale.                                                                                                 |

Filter apps and connectors by category, or search the whole catalogue by name and description. Sort the list by name, by **Newest** or by **Recently updated**.

## Review a listing {#listing}

Each listing shows the publisher, version, price, size, licence, number of downloads, rating, screenshots and README. The number of downloads counts every download of the package from its publisher's GitHub releases. The rating is the mean of the stars that signed-in readers gave on the website, with the number of ratings. A listing that nobody has rated shows no rating. Prices are marked **Free**, **Optional payment** or **Paid**, with details in the README. Hearthscale's first-party apps are free: Ash, Browser, Files, Diff, Terminal, Schedules and Artifacts.

For an app or a connector, read **Access and requirements** before you install it. It lists what the package may do, such as "Reads files", "Connects to api.example.com" or "Browses the web as you", using the same wording as the app's settings page. It also names the accounts, devices and sensors the package uses and what starts it, such as "Uses the Mail server accounts you connect to it" or "Starts when you press keys you choose in any program". This list comes from the package's manifest, the file that describes its contents and requested access. Hearthscale checks that the downloaded package declares the same access. A theme lists what it **Supplies** instead: its shape, its light or dark colours, its icons or its font.

The listing also names its repository and licence. Every package downloads from its publisher's GitHub releases.

## Rate a listing {#rate}

On the [Marketplace website](/marketplace), open the listing and choose a star under **Your rating**: one star is the lowest rating, five the highest. If you are not signed in, choose **Sign in to rate** first. Choose your star again to remove your rating. You can rate a listing once, and a new choice replaces your rating. A publisher cannot rate their own listings.

Listings show only the mean and the number of ratings, never who rated them.

## Install a package {#install}

Choose **Install** in Hearthscale. On the website, choose **Open in Hearthscale** first.

For an app or connector:

1. Review the confirmation, which lists what the package may do.
2. Choose **Install** to download, check, install and enable it. The button shows each step, such as **Downloading…** and **Checking…**, then **Installed**.
3. Choose **Installed** to open the package's settings.

An app with a screen gets a button on the rail. A headless app has no rail button and is attached to every app with an agent. You can switch it off for an individual app in that app's settings ([Apps](/docs/app/use/apps)).

Installing a connector on its own does not attach it to any app. Choose which apps may use it in **Settings → Connectors**. If it needs a sign-in, its page shows **Sign in** ([Connectors](/docs/app/extend/connectors#sign-in)).

For a theme, choose **Install**, then **Apply**. This applies its appearance just as selecting it in **Settings → Appearance** does, and the button changes to **Applied**. Installed themes also appear in **Settings → Appearance**.

Hearthscale never replaces a theme of your own. If its folder has the same name as a catalogue theme, the Marketplace asks you to rename your folder first.

An app may include other apps or connectors in the installation. The confirmation shows a switch for each at the top, on by default, followed by the access requested by the app and each package you keep selected. The button counts the selected packages, for example **Install 2**. Packages you already have are reused, and an included connector is attached to the app.

An agent may suggest an app from the catalogue. A bar above the composer says that the app is not installed, with **Install** and **Not now**. **Install** installs the app without enabling it and opens the app's settings page, so you see what it may do before you enable it.

A package made for another version of Hearthscale cannot be installed, and its button says why: **Needs a newer Hearthscale** or **Built for an older Hearthscale**.

You need an internet connection to refresh the catalogue or install packages. Offline, you can browse the last fetched catalogue. If there is no saved catalogue, the Marketplace asks you to connect.

## Get updates {#updates}

Opening the Marketplace refreshes the catalogue. While you have packages installed from it, Hearthscale also checks it when it starts and every six hours after that.

App updates install automatically. If the listed version differs from your installed copy, the listing offers **Update to** followed by the version.

If an update requests more access, the app stops and a notification appears. Click it to open the app's settings, where "This app asks for more than you approved:" lists the additional access, such as "Connects to api.github.com". Choose **Accept and enable** to approve it.

Theme updates apply without confirmation. Connector updates install automatically too, unless the new version asks for more access, such as another address or another place to sign in: then its page in **Settings → Connectors** offers **Update**, and nothing changes until you choose it. A connector you disconnected stays disconnected after an update.

If a publisher archives a listing or Hearthscale removes it, your installed copy keeps working. Its settings page shows **No longer listed in the Marketplace**.

## Scanned and verified packages {#asserts}

Each published package is scanned before it is listed. The installer checks that its download matches the scanned package's hash.

Listings show one of these labels, with **Build of** and a date:

- **Scanned**: an automated scan checked the built package.
- **Verified**: a separate build from the linked source matched the release.

Hover over **?** for an explanation. Neither label is a security endorsement.

Read the requested access and the publisher's information before installing. See [the publishing guide](/docs/developers/publish#scan) for what the scan checks.

Building an app, a connector or a theme? Follow [Publish to the Marketplace](/docs/developers/publish).
