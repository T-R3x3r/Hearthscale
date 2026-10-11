---
title: Apps
description: Install and set up apps, use their screens in a conversation, and work with another computer in a room.
---

An **app** is a package for a particular kind of work. It can include screens, an agent you talk to, tools and skills for agents, or connections to services. Ash is an app with an agent and its own sidebar. Files, Diff and Terminal have a screen and no agent. Schedules runs tasks in your other apps.

Each app draws its own screens in its tabs. Hearthscale itself draws the conversation, the composer, the [requests](/docs/app/use/composer#requests) that need your answer, and the rail and tiles around the apps. No app can cover a request, and no app sees what you type in your own [terminal](/docs/app/use/coding#terminal).

## Kinds of apps {#kinds}

- **An app with a rail button** opens in a tab. Ash, the Browser, Files, Diff, Terminal and Schedules have one.
- **A headless app** has no rail button or standalone screen. It provides tools, skills or small screens for your other apps. Artifacts is a headless app ([Headless apps](#headless)).
- **A connector** connects your apps to an outside service through an MCP server ([Connectors](/docs/app/extend/connectors)).

The Marketplace lists apps, headless apps included, under **Apps**, next to **Connectors** and **Themes**.

Hearthscale and its first-party apps are free: Ash, Browser, Files, Diff, Terminal, Schedules and Artifacts.

## Install and enable an app {#enable}

1. Open the app's listing in the [Marketplace](/docs/marketplace) and review its requested access.
2. Choose **Install**. The confirmation lists the same access.
3. Confirm to install and enable the app. If it has a screen on the rail, its button appears there.

An app you install from an agent's [suggestion](/docs/app/use/composer#suggestions) is not enabled yet. Its settings page and tab list its requested access under **Would allow**, with an **Enable** button that names the app. Check its network addresses, its file access and its tools before you enable it.

An app you disabled has **Enable** at the top of its settings page. If an update asks for more than you agreed to, the page has **Accept and enable** ([Get updates](/docs/marketplace#updates)).

If the app needs a model and none is suitable, its **Model** section explains why. If this computer's Server offers a suitable model that hasn't been downloaded, choose **Download**. Otherwise, connect a provider with a suitable model.

Developers can also link an app from a folder with [`hearthscale dev`](/docs/developers/start/first-app). Hearthscale asks **Link an app in development?** before linking. The linked app's settings page shows its folder under **Linked from**, with **Unlink** in place of **Remove**.

## Open an app's menu on the rail {#rail-menu}

Right-click an app's rail button. The menu lists the app's quick actions, if it has any, and **App settings**. A quick action runs as if you had clicked it in the app. If it returns a screen, that screen opens as a tab in the active tile. If the action fails, a notice explains why.

:::figure{caption="The menu of the Schedules button on the rail."}
![The rail with the menu of the Schedules button open beside it, holding App settings.](/docs/images/rail-menu-light.jpg)
:::

## App screens in a conversation {#views}

An agent can show you an app's screen under one of its steps, such as a page from [Artifacts](/docs/app/use/artifacts) or a form that a service needs. A bar above the screen names the app. If the app allows it, the bar has two buttons:

- **Open in a tab** moves the screen into a tab beside the conversation.
- **Open over the chat** enlarges it over the tile.

To put the screen back under its step, choose **Back to the chat** or press **Escape** while it is over the chat. In a tab, close the tab. The screen keeps its state through each move.

An app's screens can connect only to the internet addresses listed when you enabled it. **Keep app views offline** in [Permissions](/docs/app/settings/permissions#views) blocks those addresses too. Any context a screen adds to a conversation appears first as a [chip above the composer](/docs/app/use/composer#app-context).

## Change an app's settings {#configure}

Each app has a page in Settings, under **Apps**. Open it there, or choose **App settings** in the app's rail menu. The sections on the page depend on what the app has:

:::figure{caption="The top of Ash's settings page: its model, and its information with the list of what you agreed Ash may do."}
![Ash's settings page in a Settings tab, with Disable at the top, the Chat model row, and the Information section with the state, the kind, the version and the list of what you agreed Ash may do.](/docs/images/app-settings-page-light.jpg)
:::

| Section                         | What it contains                                                                                                                                   |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| The app's own settings          | Switches and fields the app offers, under the app's headings. Changes save automatically.                                                          |
| **Model or Models**             | The model for each kind of model the app uses.                                                                                                     |
| **Information**                 | State, kind and version, and what you agreed the app may do. **Show introduction** shows the app's first-start cards again.                        |
| **Permissions**                 | The app's [permission level](/docs/app/settings/permissions#level), the folders and files it may use, and **Revoke every permission of this app**. |
| **Sign-ins**                    | The services the app is signed in to, each with **Sign out**.                                                                                      |
| **Rooms**                       | The [rooms](#rooms) the app is in.                                                                                                                 |
| **Connectors**                  | The connectors attached to the app.                                                                                                                |
| **Headless apps**               | A switch for each [headless app](#headless) the app may use.                                                                                       |
| **File readers**                | The file formats the app can read for agents, and whether it reads them for every app or only for itself.                                          |
| **Conversations in other apps** | For an app that starts conversations, such as Schedules: the apps it may start them in.                                                            |
| **Environment**                 | The app's sandbox, the websites and folders it can access, how long it runs, and whether its backend is running.                                   |
| **Offered to other apps**       | The tools and skills the app gives to other apps' agents.                                                                                          |
| **Archived conversations**      | Each archived conversation, with **Restore** and **Delete**.                                                                                       |
| **Conversations**               | The storage its conversations use, and **Delete every conversation of this app**.                                                                  |

Attach only the connectors the app needs for its work. To stop an app from using an attached connector without detaching it, switch the connector off on the app's settings page or in the composer's **+** menu.

**Disable**, at the top, stops the app, and **Enable** starts it again. While the app is off, the tools and skills it offers are not available to other apps.

To uninstall an app, choose **Remove** followed by its name at the bottom of its settings page, then confirm. This deletes its package folder and revokes its access. Your conversations remain, and its data stays under [Left behind](/docs/app/settings/permissions#left-behind) until you delete it.

## Headless apps {#headless}

When you enable a headless app, Hearthscale attaches it to every app with an agent, so their agents can use its tools and skills. To stop one app from using a headless app's tools, open that app's settings page and switch the headless app off under **Headless apps**. The headless app's settings page shows the same switches under **Attached to**.

## Work with another computer in a room {#rooms}

Some apps let you work with someone using the same app on another computer. The shared connection is called a **room**:

1. Open a room from inside the app. The app shows a ticket: a `hearthscale://join` link.
2. Send the link to the other person.
3. The other person opens the link on their computer. Hearthscale opens the app and shows **Join a room with** followed by the app's name, with the ticket filled in. They choose **Join** or **Cancel**.

Hearthscale asks before a computer joins a room, at every permission level. The other person can also choose to join inside the app, and paste the ticket in the same dialog. The ticket goes only to Hearthscale, never to the app, so an app cannot choose a room for you.

A room shares only the app's messages between the computers in it. The other computer gets no access to your files, your models or your other apps.

The app's settings page lists its rooms under **Rooms**, such as "With 1 other computer". **End room** ends a room you opened, for everyone. **Leave** disconnects you from a room you joined.

A computer that joined a room stays in it until it leaves or the room ends. If its connection drops, or Hearthscale starts again on it, it joins the room again automatically. Until it is back, its row shows "Joining again". A room you opened ends when you quit Hearthscale.

## Build your own app {#build-your-own}

Start with [Build your first app](/docs/developers/start/first-app) for a complete local example. [Build a headless app](/docs/developers/extensions/headless) explains how to offer tools to your other apps.
