---
title: Apps
description: Install and set up apps, use their screens in a conversation, and work with another computer in a room.
---

Apps provide screens, agents, tools, skills or connections to services. Ash,
Browser, Files, Diff, Terminal, Schedules and Artifacts are free first-party apps.

## Kinds of apps {#kinds}

- Apps with a **rail button** open in tabs.
- **Headless apps**, such as Artifacts, provide tools, skills or inline screens
  to other apps without a rail button.
- **Connectors** provide an external service through an MCP server.

The Marketplace groups headless apps under **Apps**, alongside **Connectors**
and **Themes**.

## Install and enable an app {#enable}

1. Open its [Marketplace listing](/docs/marketplace) and review the access.
2. Choose **Install** and confirm to install and enable it.

An app installed from an agent's suggestion still needs enabling. Review
**Would allow** in its settings and choose **Enable**. An update that requests
more access needs **Accept and enable**.

If a required model is missing, the app's **Model** section offers a suitable
download or explains what provider it needs. Developers can also
[link an app from a folder](/docs/developers/start/first-app).

## Open an app's menu on the rail {#rail-menu}

Right-click its rail button for **App settings** and any quick actions. Quick
actions run immediately; a returned screen opens in the active tile.

:::figure{caption="The menu of the Schedules button on the rail."}
![The rail with the menu of the Schedules button open beside it, holding App settings.](/docs/images/rail-menu-light.jpg)
:::

## App screens in a conversation {#views}

A tool result can include an app screen. Its bar names the app and, where
supported, offers **Open in a tab** and **Open over the chat**. Choose **Back
to the chat**, close the tab, or press **Escape** from the overlay to return
it. The screen keeps its state.

Screens reach only approved network addresses. Any context they add appears
as a [composer chip](/docs/app/use/composer#app-context). They cannot cover
approval requests or read keystrokes in your own terminal.

## Change an app's settings {#configure}

Open **Settings → Apps** or **App settings** from the rail menu. Depending on
the app, its page includes models, permissions, sign-ins, rooms, connectors,
headless apps, file readers and conversation storage. Changes save automatically.

:::figure{caption="The top of Ash's settings page: its model, and its information with the list of what you agreed Ash may do."}
![Ash's settings page in a Settings tab, with Disable at the top, the Chat model row, and the Information section with the state, the kind, the version and the list of what you agreed Ash may do.](/docs/images/app-settings-page-light.jpg)
:::

- **Show introduction** reopens first-start cards.
- Connector switches stop an app using a connector without detaching it.
- **Disable** stops the app and removes its tools and skills from other apps.
  **Enable** starts it again.
- **Remove** uninstalls the package and revokes access. Conversations remain;
  other retained data appears under
  [Left behind](/docs/app/settings/permissions#left-behind).
- A development app shows **Linked from** and **Unlink** instead of Remove.

## Headless apps {#headless}

Enabling a headless app attaches it to all apps with agents. To stop one app
using it, turn it off under **Headless apps** on that app's settings page.
The headless app shows the same switches under **Attached to**.

## Work with another computer in a room {#rooms}

An app can share its own messages with the same app on another computer:

1. Open a room inside the app and copy its `hearthscale://join` link.
2. Send the link to the other person.
3. They open it and choose **Join** in Hearthscale's confirmation.

Joining always needs confirmation. The ticket goes to Hearthscale, not the
app. A room grants no access to files, models or other apps.

Manage rooms in the app's settings. **End room** closes a room you host for
everyone; **Leave** disconnects you from one you joined. Joined rooms reconnect
after a lost connection or restart. Hosted rooms end when you quit Hearthscale.

## Build your own app {#build-your-own}

Start with [Build your first app](/docs/developers/start/first-app), or
[Build a headless app](/docs/developers/extensions/headless) to offer tools
to other apps.
