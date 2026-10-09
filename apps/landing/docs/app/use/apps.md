---
title: Apps
description: What an app brings, how it opens and works with your other apps, and where you manage its access.
---

An **app** is a package for one kind of work. It can bring its own screens, an agent you talk to, tools and skills for agents, and connections to services. Ash is an app with an agent and a sidebar of its own; Files, Diff and Terminal are apps with a screen and no agent; Schedules runs tasks in your other apps.

Every app draws its own screens in its tabs, as it wants them to look. Hearthscale draws what has to be trusted: the conversation and its composer, the [requests](/docs/app/use/composer#requests) that ask for your answer, and the frame around everything. No app can cover a request, and no app sees what you type into your own [terminal](/docs/app/use/coding#terminal).

## Kinds of apps {#kinds}

- **An app with a button on the rail** opens in a tab. Ash, the Browser, Files, Diff, Terminal and Schedules are such apps.
- **A headless app** has no button and no screen of its own. It offers tools, skills or small screens to your other apps; Artifacts is one ([Headless apps](#headless)).
- **A connector** links your apps to an outside service through an MCP server ([Connectors](/docs/app/extend/connectors)).

The Marketplace lists apps, headless apps included, under **Apps**, beside **Connectors** and **Themes**.

Hearthscale and its own apps are free: Ash, Browser, Files, Diff, Terminal, Schedules and Artifacts.

## Install and enable an app {#enable}

Open the app's listing in the [Marketplace](/docs/marketplace) and read what it may do before you choose **Install**. The confirmation lists the same facts, and installing from it enables the app; an app with a screen gets its button on the rail.

An app you install from an agent's [suggestion](/docs/app/use/composer#suggestions) is not enabled yet: its settings page and its own tab show what it would allow, under **Would allow**, with **Enable** and the app's name. Read its network addresses, its file access and its tools before you enable it. An app you disabled has **Enable** at the top of its settings page, and an app whose update asks for more than you agreed to has **Accept and enable** ([Get updates](/docs/marketplace#updates)).

If the app needs a model and none fits, its **Model** section says why. Where this computer's Server has a model that fits but has not downloaded it, the section offers it with **Download**; otherwise connect a suitable provider.

A developer can also link an app from a folder with [`hearthscale dev`](/docs/developers/start/first-app). Hearthscale asks first, "Link an app in development?", and the linked app's page shows **Linked from** and its folder, with **Unlink** in place of **Remove**.

## The menu of an app's button {#rail-menu}

Right-click an app's button on the rail. The menu lists the app's quick actions, if it has any, and **App settings**. A quick action runs as if you had pressed it in the app; when it has something to show, it opens as a tab of the tile you work in.

:::figure{caption="The menu of Schedules' button on the rail."}
![The rail with the menu of the Schedules button open beside it, holding App settings.](/docs/images/rail-menu-light.jpg)
:::

## An app's screens in a conversation {#views}

An agent can show you a screen of an app under one of its steps, such as a page from [Artifacts](/docs/app/use/artifacts) or a form a service needs. A bar above it names the app. Where the app allows it, **Open in a tab** moves the screen into a tab beside the conversation, and **Open over the chat** shows it large over the tile. Over the chat, **Back to the chat** or **Escape** puts it back under its step; in a tab, closing the tab does. The screen keeps its state through each move.

An app's screens reach only the internet addresses the app declared, which you saw when you enabled it, and **Keep app views offline** in [Permissions](/docs/app/settings/permissions#views) takes even those away. What a screen hands to a conversation shows as a [chip above the composer](/docs/app/use/composer#app-context) first.

## Configure an app {#configure}

Every app has a page in Settings, under **Apps**: open it there, or choose **App settings** in the menu of its rail button. The page holds what applies to that app, and its sections depend on what the app brings:

:::figure{caption="The top of Ash's settings page: its model, and its information with the list of what Ash was agreed to do."}
![Ash's settings page in a Settings tab, with Disable at the top, the Chat model row, and the Information section with the state, the kind, the version and the list of what Ash was agreed to do.](/docs/images/app-settings-page-light.jpg)
:::

| Section                     | What it holds                                                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| The app's own settings      | Switches and fields the app offers, under the headings the app gives them. A change saves at once.                                           |
| Model or Models             | The model for each kind of model the app uses.                                                                                               |
| Information                 | Its state, kind and version, and what it was agreed to do. **Show introduction** shows the cards an app brings for its first start again.    |
| Permissions                 | Its [permission level](/docs/app/settings/permissions#level), the folders and files it may use, and **Revoke every permission of this app**. |
| Sign-ins                    | The services it is signed in to, each with **Log out**.                                                                                      |
| Rooms                       | The [rooms](#rooms) it is in.                                                                                                                |
| Connectors                  | The connectors attached to it.                                                                                                               |
| Headless apps               | A switch for each [headless app](#headless) it may use.                                                                                      |
| File readers                | The file formats the app can read for agents, and whether it reads them for every app or only for itself.                                    |
| Conversations in other apps | For an app that starts conversations, such as Schedules: the apps it may start them in.                                                      |
| Environment                 | How it is kept apart, the websites and folders it reaches, how long it runs, and whether its backend is running.                             |
| Offered to other apps       | The tools and skills the app gives other apps' agents.                                                                                       |
| Archived conversations      | Each archived conversation, with **Restore** and **Delete**.                                                                                 |
| Conversations               | What its conversations take up, and **Delete every conversation of this app**.                                                               |

Attach only the connectors relevant to an app's work. You can switch an attached connector off for the app, on its settings page or in the composer's **+** menu, without detaching it.

At the top, **Disable** stops the app and **Enable** starts it again; what it offered to other apps is unavailable while it is off. At the foot, **Remove** and the app's name uninstalls it after you confirm. Its folder and the access you gave it go at once. Your conversations with it stay, and its own data stays under [Left behind](/docs/app/settings/permissions#left-behind) until you delete it.

## Headless apps {#headless}

A headless app is attached to every app with an agent as soon as you enable it, so their agents can use its tools and skills. To keep a headless app's tools away from one app, open that app's page and switch it off under **Headless apps**. The headless app's own page shows the same switches under **Attached to**.

## Rooms with other computers {#rooms}

Some apps let you work together with the same app on another computer, in a **room**. You open a room from inside the app; the app shows a ticket, a `hearthscale://join` link you send to the other person. When they open the link on their computer, Hearthscale opens the app and asks them, at every permission level, whether to join: "Join a room with" and the app's name, the ticket filled in, with **Join** and **Cancel**. They can also choose to join inside the app and paste the ticket in the same sheet. The ticket goes only to Hearthscale, never to the app, so an app cannot pick a room for you.

A room carries only the app's own messages between its copies; it gives the other computer no access to your files, your models or your other apps. The app's page lists its rooms under **Rooms**, such as "With 1 other computer", with **End room** for a room you opened, which ends it for everyone, and **Leave** for one you joined.

A computer that joined a room keeps its place until it leaves or the room ends. When its connection drops, or when Hearthscale starts again on it, it joins the room again on its own, and its row reads "Joining again" until it is back. A room you opened ends when you quit Hearthscale.

## Build your own

Start with [Build your first app](/docs/developers/start/first-app) for a complete local example. [Build a headless app](/docs/developers/extensions/headless) explains how to offer tools to your other apps.
