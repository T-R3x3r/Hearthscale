---
title: Settings
description: Find the controls for models, apps, appearance, access and updates.
---

Open Settings with the gear in the title bar, or press **Ctrl+,**. Use the search field to find a setting by name, and **Back** to return to where you were.

| Page                                          | What you can change                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------------ |
| General                                       | Opening at sign-in, starting the Server, the first-run steps, updates and background apps. |
| [Appearance](/docs/app/settings/appearance)   | Light or dark mode, themes, colours, fonts and sizing.                                     |
| [Keybindings](/docs/app/settings/keyboard)    | The keys that open panels, the sidebar and Settings.                                       |
| [Providers](/docs/app/extend/models)          | Where models come from, and the default models.                                            |
| [Permissions](/docs/app/settings/permissions) | The fence, the permission level and the access each app has.                               |
| [Connectors](/docs/app/extend/connectors)     | Installed tool servers, their tools and the apps that use them.                            |
| [Memory](/docs/app/settings/memory)           | The notes agents keep between conversations.                                               |
| [Skills](/docs/app/extend/skills)             | The instructions available from your folders and apps.                                     |
| [Privacy](/docs/app/settings/privacy)         | Whether this computer shares performance reports, and each report it sends.                |

## App and plugin pages

Select an app under **Apps**, or a plugin under **Plugins**, to manage it. Its page can hold its models, its permissions, its connectors, its plugins or the apps a plugin is attached to, its archived conversations, and the button that removes it. See [Apps and plugins](/docs/app/use/apps).

## Open Hearthscale when you sign in {#launch}

**Launch at startup** opens Hearthscale when you sign in to your computer. With **Start minimized** on as well, it opens in the tray without a window; choose **Open Hearthscale** in the tray menu, or start Hearthscale again, to show it.

## Start the Server with Hearthscale {#server-startup}

**Start Server automatically** starts the local [Hearthscale Server](/docs/server) with Hearthscale and starts it again after it shuts down. Switch it off when you start the Server yourself.

## Updates {#updates}

Hearthscale looks for a new version 15 seconds after it starts and every six hours after that, while **Check for updates automatically** is on. **Check now** under **General → Updates** looks at once, and the line under the version says when it last looked. In **Version … is available** and **Version … is ready to install**, the version number opens its release notes.

You never have to wait for an update, and nothing interrupts your work:

1. **A new version is found.** A gold download mark appears in the title bar, and **General** says the version is available, with **Download**.
2. **It downloads in the background.** While **Check for updates automatically** is on, Hearthscale downloads it once no reply is running and your computer has been idle for ten minutes. Click the mark or **Download** to get it at once. While it downloads, the mark fills up as a ring.
3. **It is ready.** The mark turns into a restart arrow, "Restart to install" and the version, and **General** says the version is ready to install, with **Restart**.

A ready update installs in one of three ways:

- **When you quit.** Choose **Quit Hearthscale** from its icon in the system tray or menu bar, and the update installs silently as Hearthscale closes. The next time you start Hearthscale, you have the new version. Closing the window does not quit; Hearthscale keeps running in the tray.
- **At the next start.** If Hearthscale ended without a quit, for example when you signed out, it crashed or the power failed, the update installs when Hearthscale next starts, before its window opens.
- **Now.** Click the restart mark or **Restart**. A sheet says that running replies finish first, for up to 30 seconds, and that scheduled tasks do not run while Hearthscale restarts, with the release notes under it when the release has them. Choose **Restart**: the sheet counts the replies still finishing, then Hearthscale closes, installs the update and starts again.

:::figure{caption="The restart sheet before Hearthscale installs a downloaded update."}
![The sheet "Hearthscale restarts to install 0.1.1." over the window, with its text about running replies and scheduled turns, the Cancel and Restart buttons, and the gold restart mark in the title bar.](/docs/images/update-restart.jpg)
:::

A copy of Hearthscale that was not installed, such as one built from its source, does not update and says so under the version.

## Reopen setup

Choose **General → Show onboarding** to see the first-run steps again. They read this computer's current state, so steps you completed may look different from a fresh install.

## Apps that run in the background

**Services** lists the apps that run from the start, with no window, and whether each one is running now.

For a problem with a model or a connection, start with [Troubleshooting](/docs/app/settings/troubleshooting).
