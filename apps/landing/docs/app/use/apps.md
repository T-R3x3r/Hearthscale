---
title: Apps
description: Install and set up apps, choose the keys that start them, use their screens in a conversation, and work with another device in a room.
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

1. Open the app's [Marketplace listing](/docs/marketplace) and review the access.
2. Choose **Install** and confirm to install and enable it.

An app installed from an agent's suggestion still needs enabling. Review
**Access** in its settings and choose **Enable**. An update that requests
more access needs **Accept and enable**.

If a required model is missing, the app's **Model** section offers a suitable
download or explains what provider it needs. Developers can also
[link an app from a folder](/docs/developers/start/first-app).

## Choose a speech model {#speech-models}

An app that uses speech has **Languages** and **Speech model** rows under **Models**
on the app's page.

1. In **Languages**, choose the languages you speak.
2. Open **Speech model**. The menu lists models for those languages, with up to three
   more to download, recommended models first. Each row shows the accuracy and how long
   30 seconds of speech took on reference hardware. A letter grades the errors: A
   under 5%, B under 10%, C under 20%, D under 30%, and F above that.
3. Choose a model, or choose **Download**. With more than one Server, then choose
   **This device**, or **Ask** with the Server's name.

**Get more models** opens [Explore](/docs/server/models/explore) in the Server window,
with speech models for your languages. **Test** records from the microphone set for
the app and shows the text the model wrote. A NeMo-Speech.cpp or transcribe.cpp model
on this device also has [**Hardware** and **Unload the model**](/docs/server/models/settings#audio) rows.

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

Screens reach only approved network addresses. They use the microphone, the
camera, your location, the clipboard or a device only when the app named it
when you enabled the app. Any context they add appears as a
[composer chip](/docs/app/use/composer#app-context). They cannot cover
approval requests or read keystrokes in your own terminal.

## Change an app's settings {#configure}

Open **Settings → Apps** or **App settings** from the rail menu. Depending on
the app, the page includes models, permissions, sign-ins, triggers, rooms,
connectors, headless apps, file readers and conversation storage.
**Environment** shows the space the app uses for data and files. Changes
save automatically.

:::figure{caption="The top of Ash's settings page: its model, and its information with the list of what Ash may do."}
![Ash's settings page in a Settings tab, with Disable at the top, the Chat model row, and the Information section with the state, the type, the version and the Access list of what Ash may do.](/docs/images/app-settings-page-light.jpg)
:::

- **Show introduction** reopens first-start cards.
- Connector switches stop an app using a connector without detaching it.
- **Disable** stops the app and removes the app's tools and skills from other apps.
  **Enable** starts it again.
- **Remove** uninstalls the package and revokes access. Conversations remain;
  other retained data appears under
  [Left behind](/docs/app/settings/permissions#left-behind).
- A development app shows **Linked from** and **Unlink** instead of Remove.

## What starts an app {#triggers}

An app can start when something happens: you press the app's hotkey in any
program, a time set in the app comes, files change in a folder the app can reach,
another program starts or uses your microphone or camera, you connect a
device, this device changes state, such as when it locks or sleeps, or
another app reports an event. The app's listing names each one. **Triggers** on
the app's settings page lists them with **Active** or **Not active**. Move the
pointer onto the question mark to see why one is not active.

To change a hotkey, click its keys beside **Keys for** and the hotkey's
name, or under the app's name in **Settings → Keybindings**, then press the new keys. They need at least one of Ctrl, Alt, Shift
or the Windows key. While you record, no app's hotkey fires.
**Escape** or a click elsewhere cancels. **Reset** returns to the keys the
app came with. A hotkey that shows **Not set** works once you set its keys.
If another app holds the same keys, the question mark names it. If the keys cannot
be used, the row says why.

On Windows, a hotkey can also be:

- One key: press and release a left or right Ctrl, Alt, Shift or Windows key, Caps
  Lock, Num Lock, Scroll Lock, Pause, Menu, Insert or a function key.
- Modifiers alone: hold them together and release them, such as left Ctrl and left Alt.
- A mouse button: press the middle or a side button, with or without modifiers.

## Notifications and the tray {#tray}

Click an app's notification to open the place in the app, or the
conversation, that it names. On Windows, a notification can carry
up to two buttons, which open a web page or tell the app what you chose.

An app can add items to the menu of the Hearthscale icon in the tray, each
with the app's name first. An item can start the app, or open a small panel
of the app at the tray icon. Notes and panels that an app shows over your
other programs are listed in [Sensors and actions](/docs/app/settings/sensors).

## Headless apps {#headless}

Enabling a headless app attaches it to all apps with agents. To stop one app
using it, turn it off under **Headless apps** on that app's settings page.
The headless app shows the same switches under **Attached to**.

## Work with another device in a room {#rooms}

An app can share messages with the same app on another device:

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
