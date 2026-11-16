---
title: Settings
description: Find the settings for models, apps, appearance, access and updates.
---

Open **System → Settings** on the rail or press **Ctrl+,**. Choose a page or
use **Search settings**. **Ctrl+W** closes the tab.

:::figure{caption="Settings in a tab beside Ash's conversation, with the pages on the left and the General page on the right."}
![A tile with Ash's conversation and Settings in its strip, showing the column of pages with General, Appearance and Keybindings, the Platform pages and the Apps, and the General page with its Startup, Updates and Web sections.](/docs/images/settings-light.jpg)
:::

| Page                                          | Settings                                                          |
| --------------------------------------------- | ----------------------------------------------------------------- |
| General                                       | Startup, updates, onboarding, imports, default apps and services. |
| [Appearance](/docs/app/settings/appearance)   | Theme, colours, fonts and sizing.                                 |
| [Keybindings](/docs/app/settings/keyboard)    | Keyboard shortcuts.                                               |
| [Providers](/docs/app/extend/models)          | Providers and default models.                                     |
| [Model API](/docs/app/extend/coding-tools)    | Your models for Claude Code, Codex and other programs.            |
| [Permissions](/docs/app/settings/permissions) | Sandbox, permission levels and grants.                            |
| [Connectors](/docs/app/extend/connectors)     | Tool servers, accounts and the apps they attach to.               |
| [Memory](/docs/app/settings/memory)           | Notes kept between conversations.                                 |
| [File search](/docs/app/settings/file-search) | The folders, or the whole device, that agents search.             |
| [Skills](/docs/app/extend/skills)             | Available instructions.                                           |
| [Sensors](/docs/app/settings/sensors)         | What apps hear, see and type, the switch that stops it, the log.  |
| [Privacy](/docs/app/settings/privacy)         | Usage data sharing, and what is sent.                             |

## App settings {#apps}

Installed apps have pages under **Apps**. Right-click a rail button and choose
**App settings** to open one directly. See [App settings](/docs/app/use/apps#configure).

## Open Hearthscale when you sign in {#launch}

**Launch at startup** opens Hearthscale at sign-in. **Start minimized** starts
it in the tray; choose **Open Hearthscale** there to show the window.

## Start the Server with Hearthscale {#server-startup}

**Start Server automatically** starts the local Server with Hearthscale and
restarts it after shutdown. Turn it off if you manage the Server yourself.

## Updates {#updates}

With automatic checks enabled, Hearthscale checks when it starts and every
six hours. **Check now** checks immediately. Available versions appear
under **General → Updates** and on the rail's **System → Update** button.
Click the version number for release notes.

Automatic downloads wait until no reply is running and the device has been
idle for ten minutes. **Download** starts one immediately.

Once ready, an update installs when you quit from the tray. Closing the
window alone does not quit. You can also choose **Restart to install**;
running replies get up to 30 seconds to finish, and scheduled tasks pause
during the restart. The Debian package installs only when you choose
**Restart to install**, and Linux asks for your password. If you cancel,
Hearthscale starts again on the version it has.

After an unexpected exit, the update installs on the next start if that
version is still offered. A failed check or download shows a reason, and
**Check now** tries again.

**Release channel** chooses which versions arrive. **Stable** brings each
version once it is released to everyone. **Beta** also brings the versions
before that. Hearthscale checks at once when you change the channel. Back on **Stable**,
Hearthscale keeps the version it has until a newer stable one.

A new version can reach some devices before others; yours may see it a
few days later.

## Show the first-run steps again {#reopen-setup}

Choose **General → Show onboarding → Show** to reopen setup using the
device's current state.

After **Finish**, a tour lights the parts of the window one at a time: the
rail, the composer, the model, the permission level and the **System** button.
A part that is not on screen is passed over. **Next** and **Back**, or the
left and right arrow keys, move along it, and **Close**, **Done** on the last
part or Esc ends it. Choose
**General → Take the tour → Start** to take it again.

## Where web links open {#web}

**Open web links in** chooses a browser app or the system browser. Without
a choice, Hearthscale uses the only available browser app, or the system
browser when several are available.

## Apps that open your files {#files}

After you choose a default for a file type, it appears under **Files**.
Select another app, **System app** for supported media and documents, or
**Choose each time**. See [Open a file](/docs/app/use/files#open).

## Apps that run in the background

**Services** lists apps that start with Hearthscale without a window and
shows whether they are running.
