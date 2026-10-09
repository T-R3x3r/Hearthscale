---
title: Settings
description: Find the controls for models, apps, appearance, access and updates.
---

Open Settings from the system button near the foot of the rail, or press **Ctrl+,**. Settings opens as a tab in the tile you work in, at the page you had open last, with its pages in a column on the left. Use the search field at the top of the column, **Search settings**, to find a setting by name. Close the tab, or press **Ctrl+W**, when you are done.

:::figure{caption="Settings in a tab beside Ash's conversation: the pages on the left, the General page on the right."}
![A tile with Ash's conversation and Settings in its strip, showing the column of pages with General, Appearance and Keybindings, the Platform pages and the Apps, and the General page with its Startup, Updates and Web sections.](/docs/images/settings-light.jpg)
:::

| Page                                          | What you can change                                                                                                    |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| General                                       | Opening at sign-in, starting the Server, the first-run steps, updates, web links, the apps files open in and services. |
| [Appearance](/docs/app/settings/appearance)   | Light or dark mode, themes, colours, fonts and sizing.                                                                 |
| [Keybindings](/docs/app/settings/keyboard)    | The keys for tiles and tabs, a new browser tab and Settings.                                                           |
| [Providers](/docs/app/extend/models)          | Where models come from, and the default models.                                                                        |
| [Permissions](/docs/app/settings/permissions) | The fence, the permission level and the access each app has.                                                           |
| [Connectors](/docs/app/extend/connectors)     | Installed tool servers, their tools and the apps that use them.                                                        |
| [Memory](/docs/app/settings/memory)           | The notes agents keep between conversations.                                                                           |
| [Skills](/docs/app/extend/skills)             | The instructions available from your folders and apps.                                                                 |
| [Privacy](/docs/app/settings/privacy)         | Whether this computer shares performance reports, and each report it sends.                                            |

In a tile narrower than 640 pixels, the column folds to the pages' icons, without the search field; point at an icon for its name. In a wider tile, the command **Toggle settings navigation** folds and opens the column once you give it a shortcut ([Keyboard shortcuts](/docs/app/settings/keyboard)).

## App pages {#apps}

Every installed app has a page under **Apps**. It holds the app's models, its own settings, its permissions and connectors, the headless apps it uses, what it offers other apps, its archived conversations, and the button that removes it. A right-click on an app's button on the rail, then **App settings**, opens the same page. See [Apps](/docs/app/use/apps#configure).

## Open Hearthscale when you sign in {#launch}

**Launch at startup** opens Hearthscale when you sign in to your computer; a copy built from source does not. With **Start minimized** on as well, which you can switch only while Launch at startup is on, it opens in the tray without a window; choose **Open Hearthscale** in the tray menu, or start Hearthscale again, to show it.

## Start the Server with Hearthscale {#server-startup}

**Start Server automatically** starts the local [Hearthscale Server](/docs/server) with Hearthscale and starts it again after it shuts down. Switch it off when you start the Server yourself.

## Updates {#updates}

Hearthscale looks for a new version 15 seconds after it starts and every six hours after that, while **Check for updates automatically** is on. **Check now** under **General → Updates** looks at once, and the line under the version says when it last looked. In **Version … is available** and **Version … is ready to install**, the version number opens its release notes.

You never have to wait for an update, and nothing interrupts your work:

1. **A newer version is found.** A small dot appears on the system button near the foot of the rail. Open the system button, and an **Update** button sits at the top, with the version in its tip. **General** says the version is available, with **Download**.
2. **It downloads in the background.** While **Check for updates automatically** is on, Hearthscale downloads it once no reply is running and your computer has been idle for ten minutes. **Update** or **Download** gets it at once. While it downloads, the button fills up, and its tip says how far it got, for example "Downloading 40 %".
3. **It is ready.** The button turns into a restart arrow, **Restart to install** and the version, and **General** says the version is ready to install, with **Restart**.

A ready update installs in one of three ways:

- **When you quit.** Choose **Quit Hearthscale** from its icon in the system tray or menu bar, and the update installs silently as Hearthscale closes. The next time you start Hearthscale, you have the new version. Closing the window does not quit; Hearthscale keeps running in the tray.
- **At the next start.** If Hearthscale ended without a quit, for example when you signed out, it crashed or the power failed, the update installs when Hearthscale next starts, before its window opens, as long as the update server still offers that version.
- **Now.** Choose **Restart to install** or **Restart**. A sheet says that running replies finish first, for up to 30 seconds, and that scheduled tasks do not run while Hearthscale restarts, with the release notes under it when the release has them. Choose **Restart**: the sheet counts the replies still finishing, then Hearthscale closes, installs the update and starts again.

A copy of Hearthscale that was not installed, such as one built from its source, does not update and says so under the version. When a check or a download fails, the reason shows under the version, and **Check now** tries again.

## Reopen setup

Choose **General → Show onboarding** to see the first-run steps again. They read this computer's current state, so steps you completed may look different from a fresh install.

## Web links {#web}

**Open web links in** chooses where a web address opens when you click it in a reply or an app, or type it in a new tab: in a browser app such as the [Browser](/docs/app/use/browser), or in your **System browser**. With one browser app installed and no choice made, links open there; with two or more and no choice made, they open in the system browser.

## Files {#files}

**Files** shows once you chose an app for a kind of file, and lists each such kind, such as **Open .pdf files in**. You make the choice in the menu that asks where a file opens ([Open a file](/docs/app/use/files#open)). Pick another app, or **System app** for a document, a picture, a sound or a video, to change it. Pick **Choose each time** to have the menu ask again.

## Apps that run in the background

**Services** lists the apps that run from the start, with no window, and whether each one is running now.

For a problem with a model or a connection, start with [Troubleshooting](/docs/app/settings/troubleshooting).
