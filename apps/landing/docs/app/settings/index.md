---
title: Settings
description: Find the settings for models, apps, appearance, access and updates.
---

Open **System → Settings** near the bottom of the rail, or press **Ctrl+,**. Settings opens in the active tile and returns to the page you last used.

Choose a page from the column on the left, or type a setting's name in **Search settings** above it. When you're done, close the tab or press **Ctrl+W**.

:::figure{caption="Settings in a tab beside Ash's conversation, with the pages on the left and the General page on the right."}
![A tile with Ash's conversation and Settings in its strip, showing the column of pages with General, Appearance and Keybindings, the Platform pages and the Apps, and the General page with its Startup, Updates and Web sections.](/docs/images/settings-light.jpg)
:::

| Page                                          | What you can change                                                                                                    |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| General                                       | Opening at sign-in, starting the Server, the first-run steps, updates, web links, the apps files open in and services. |
| [Appearance](/docs/app/settings/appearance)   | Light or dark mode, themes, colours, fonts and sizing.                                                                 |
| [Keybindings](/docs/app/settings/keyboard)    | The keys for tiles and tabs, a new browser tab and Settings.                                                           |
| [Providers](/docs/app/extend/models)          | Where models come from, and the default models.                                                                        |
| [Permissions](/docs/app/settings/permissions) | The sandbox, permission levels and each app's access.                                                                  |
| [Connectors](/docs/app/extend/connectors)     | Installed tool servers, their tools and the apps that use them.                                                        |
| [Memory](/docs/app/settings/memory)           | The notes agents keep between conversations.                                                                           |
| [Skills](/docs/app/extend/skills)             | The instructions available from your folders and apps.                                                                 |
| [Privacy](/docs/app/settings/privacy)         | Whether this computer shares performance reports, and each report it sends.                                            |

In a tile narrower than 640 pixels, the column shows only the pages' icons and no search field. Point at an icon to see its name. In a wider tile, the command **Toggle settings navigation** collapses or expands the column after you assign it a shortcut ([Keyboard shortcuts](/docs/app/settings/keyboard)).

## App settings {#apps}

Each installed app has a page under **Apps**. The page contains:

- The app's models and its settings.
- Its permissions and connectors.
- The headless apps it uses, and what it offers other apps.
- Its archived conversations.
- The button that removes the app.

To open the same page from the rail, right-click the app's button and choose **App settings**. See [Apps](/docs/app/use/apps#configure).

## Open Hearthscale when you sign in {#launch}

**Launch at startup** opens Hearthscale when you sign in to your computer. A copy built from source does not open at sign-in.

**Start minimized** opens Hearthscale in the tray without a window. You can change it only while **Launch at startup** is on. To show the window, choose **Open Hearthscale** in the tray menu, or start Hearthscale again.

## Start the Server with Hearthscale {#server-startup}

**Start Server automatically** starts the local [Hearthscale Server](/docs/server) with Hearthscale, and starts it again after it shuts down. Switch it off when you start the Server yourself.

## Updates {#updates}

While **Check for updates automatically** is on, Hearthscale checks for a new version 15 seconds after it starts and every six hours after that. **Check now** under **General → Updates** checks immediately. The line under the version says when Hearthscale last checked. In **Version … is available** and **Version … is ready to install**, click the version number to open its release notes.

Update checks and downloads run in the background without interrupting your work:

1. Hearthscale finds a newer version. A small dot appears on the **System** button near the bottom of the rail. Open the menu to find **Update** at the top. Its tooltip shows the version. **General** says that the version is available, with **Download**.
2. Hearthscale downloads it in the background. While **Check for updates automatically** is on, the download starts when no reply is running and your computer has been idle for ten minutes. **Update** or **Download** starts it immediately. During the download, the button fills up, and its tooltip shows the progress, for example "Downloading 40 %".
3. The update is ready. The button becomes a restart arrow with the tooltip **Restart to install** and the version. **General** says that the version is ready to install, with **Restart**.

A ready update installs in one of three ways:

- **When you quit.** Choose **Quit Hearthscale** from the Hearthscale icon in the system tray or menu bar. The update installs silently as Hearthscale closes, and you have the new version at the next start. Closing the window does not quit: Hearthscale keeps running in the tray.
- **At the next start.** If Hearthscale ended without a quit, for example when you signed out, it crashed or the power failed, the update installs when Hearthscale starts again, before its window opens. This works only while the update server still offers that version.
- **Now.** Choose **Restart to install** or **Restart**. A sheet says that running replies finish first, for up to 30 seconds, and that scheduled tasks do not run during the restart. The release notes, if the release has them, are below. Choose **Restart**. The sheet counts the replies that are still finishing, then Hearthscale closes, installs the update and starts again.

A copy of Hearthscale that was not installed, such as one built from source, does not update, and says so under the version. If a check or a download fails, the reason shows under the version. **Check now** tries again.

## Show the first-run steps again {#reopen-setup}

In **General**, choose **Show** beside **Show onboarding**. The steps check this computer's current state, so a step you completed may look different from a new install.

## Where web links open {#web}

**Open web links in** sets where a web address opens when you click it in a reply or an app, or type it in a new tab. Choose a browser app, such as the [Browser](/docs/app/use/browser), or **System browser**.

If you haven't chosen a default and have one browser app, links open there. With two or more browser apps and no default, links open in the system browser.

## Apps that open your files {#files}

The **Files** section appears after you choose an app for a file type. It has one row per file type, such as **Open .pdf files in**. You make that choice in the menu that asks where a file opens ([Open a file](/docs/app/use/files#open)).

To change it, pick another app, or **System app** for a document, image, audio file or video. Pick **Choose each time** to have the menu ask again.

## Apps that run in the background

**Services** lists the apps that start with Hearthscale and run without a window, and whether each one is running now.

For a problem with a model or a connection, start with [Troubleshooting](/docs/app/settings/troubleshooting).
