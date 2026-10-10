---
title: Permissions and approvals
description: Choose how much an app's agent may do without asking, and what it may reach.
---

Open **Settings → Permissions** to see the fence that holds the agent's commands, the permission level every app follows, the network of app screens, the access each app has, the file readers, and what removed apps left behind.

:::figure{caption="The fence and its checks, the global permission level, and the access of each app."}
![The Permissions page in a Settings tab with The fence section and its three checks, the Permission level row set to Supervised, Keep app views offline, the Grant access button and the access grouped by app.](/docs/images/permissions-page-light.jpg)
:::

## Choose a permission level {#level}

Every app with an agent runs at a permission level. The level decides what its agent does without asking you. Everything an agent calls in a conversation runs at the level of that conversation's app, also a tool that comes from another app, a headless app or a connector.

| Level                  | What the agent does                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supervised             | Works without asking inside what you gave it: it reads the folders it reaches, changes files where it may write, runs commands inside the fence, and uses the tools you allowed always. Before anything else, it asks you ([Answer a request](/docs/app/use/composer#requests)).                                                                                                                                                                           |
| Auto                   | Never asks. It works without a review inside what you gave it, as at **Supervised**. What **Supervised** would ask you about goes to a [review](#review) instead; what fails the review is refused, and the agent gets the reason.                                                                                                                                                                                                                         |
| Full access            | Never asks and reviews nothing: it allows what **Supervised** would ask you about. Where the fence is enforced, commands run inside it: they reach any address, this computer and your local network included, and what the fence kept a command from is allowed for the conversation's later commands. Where no fence is enforced, a command runs with your own access. The [limits that remain](#floor) hold for the file tools and for fenced commands. |
| Bypass all permissions | No sandbox, no checks and no limits. See [Bypass all permissions](#bypass).                                                                                                                                                                                                                                                                                                                                                                                |

Each level allows at least what the level before it allows, and a permission you gave with a lasting answer holds at every level.

A fresh install uses **Supervised**. The level on this page is the global one, which every app follows until it has a level of its own. You set an app's own level in three places:

- On the app's settings page, under **Permissions**: **Follow the global level**, one of the three levels, or **Bypass all permissions**.
- On this page, under **Access**: open the app's group and use the menu in its **Permission level** row, which offers **Follow the global level** and the three levels.
- With the switch in the composer ([The permission level](/docs/app/use/composer#level)), which offers the three levels. It sets the level of the conversation's app, so it applies to every conversation of that app.

:::figure{caption="The level menu on an app's settings page: follow the global level, one of the three levels, or Bypass all permissions."}
![The Permission level menu open on Ash's settings page, listing Follow the global level, Supervised, Auto and Full access with a line on each, and Bypass all permissions last in the error colour.](/docs/images/permission-levels-light.jpg)
:::

**Auto** needs a model for its reviews, the [Utility model](/docs/app/extend/models#defaults). While no Utility model is available, **Auto** shows as unavailable, with the reason.

These are the things **Supervised** asks you about. **Auto** sends the same things to the review; **Full access** allows them:

- A file or folder outside the folders it reaches: **Open a file outside Ash’s reach?** or **Open a folder outside Ash’s reach?**
- A change to a file where it may not write: **Change a file?**
- A command when no fence is enforced, a command that wants to reach a new address, or a command the fence stopped: **Run a command?**, **The sandbox holds a command**, **The sandbox stopped a command**.
- A tool that changes something or sends data out, also one of another app or a connector: **Let Ash use** and the tool's name, such as **Let Ash use Search the web?**
- An app's screen that opens your own shell, or types a line into it: **Use your own shell?**

When a command wants to reach an address it may not reach yet, the fence holds the connection and asks while the command runs: **The sandbox holds a command**. **Allow** lets the command go on to that address, and the conversation's later commands reach it too, also one on this computer or your local network. The review at **Auto** gives the same while the command waits.

**Allow** on **The sandbox stopped a command** lets the conversation's later commands write the path it names, or create it if it does not exist yet, and reach an address the command tried after the agent stopped waiting for it. The review at **Auto** and **Full access** give the same, and the agent runs the command again. A command the fence kept from reading a file asks nothing: the agent is told to read that file with its file tools.

A lasting answer on a request, such as **Always allow** a tool, becomes a permission. The agent does not ask again for what it covers, at any level.

Some cards are not permission requests: you act on them yourself, such as a sign-in to a service, the folder an app asks you to pick, or the invitation you paste to [join a room](/docs/app/use/apps#rooms). They show at every level.

A click of yours inside an app's own screen is your act too: the app's tools that only its screens may use, such as Schedules' **Run now**, run at every level within what the app was agreed to do. Any other tool your click calls, also in a screen inside a conversation, runs at **Auto** and **Full access** with no review, and **Supervised** asks you.

## Bypass all permissions {#bypass}

**Bypass all permissions** removes every protection for one app. Its agent runs every command, and its backend every program, with no sandbox and with your own access. They can read, change and delete any of your files, your browser profiles and saved passwords, and Hearthscale's own settings and permissions. A web page, a file or a message the agent reads can tell it to do harm, and nothing stops it.

:::callout{type="warn" title="Use it only with an app and a model you trust"}
Nothing asks, nothing is reviewed, and the [limits that remain](#floor) at every other level are gone. A mistake of the model, or an instruction hidden in something it reads, runs with everything you can do on this computer.
:::

You choose it only for one app, never as the global level. On the app's settings page, open **Permission level**, choose **Bypass all permissions**, read the warning, and confirm with **Bypass all permissions**. The app's group under **Access** on this page and the composer never offer it; they show an app at this level with the warning mark, and choosing another level there lowers it at once. The [`hearthscale level`](/docs/developers/reference/cli#level) command prints the same warning, and sets the level when you run it again with `--confirm`.

:::figure{caption="The warning you read before an app goes to Bypass all permissions."}
![The dialog "Bypass all permissions for Ash?" over Ash's settings page, with the warning text and the Cancel and Bypass all permissions buttons.](/docs/images/bypass-warning-light.jpg)
:::

While an app is at this level, the composer's switch shows the level in the error colour. To leave it, choose any other level in the composer, on the app's settings page or in its group on this page. The change applies at once.

## Understand Auto review {#review}

At **Auto**, what **Supervised** would ask you about goes to a review by the Utility model instead: a file outside the folders the app reaches, a change where it may not write, a path or an address the fence kept a command from, a tool that changes something or sends data out, and an app screen's use of your own shell. What runs without a card at **Supervised** runs without a review here, such as a command inside the fence or a tool that only reads. When no fence is enforced, a command that reads the keychain, reaches Hearthscale or runs `hearthscale` is refused at once. Any other command first meets a quick built-in check, which lets common harmless commands run at once, and every other command goes to the review.

- A low risk runs, unless you said in the conversation that you do not want it.
- A high risk runs only when your latest message asks for it. Reaching an address on this computer or your local network counts as a high risk, as does reading or sending out credentials. An act that starts in an app's screen has no message to point to, so a high risk there does not run.
- An action the review finds too destructive never runs.

A refused action does not stop the conversation. The agent gets the reason, and the transcript marks the step "Refused by the review". When no review could be made, the action is refused too, with the advice to choose another Utility model in **Settings → Providers** or to switch the app to **Supervised**. A failed review is never an approval.

When the fence keeps a command from a path or an address, the review decides whether the conversation's later commands may reach it, and the agent runs the command again.

Give the agent a clear task and the folders it needs. When a review refuses an action, read its reason before you change the request or the access.

## Manage access {#access}

The access each app has is grouped by app on this page. Remove a permission when the app no longer needs it.

To give access yourself, choose **Grant access**, then **File** or **Folder**, and pick it. Choose the apps that may use it and **Read only** or **Read and write**, then **Grant access**.

An app's settings page shows the same permissions for that app, with **Revoke every permission of this app**. The app asks again when it next needs something.

Access to files and folders, to websites, to the tools of a connector or another app, to your terminal, and to start conversations in another app are separate permissions, each under its own heading in an app's group. Giving one does not give the others. **Filter access** finds a permission by its name.

### Sign-ins {#sign-ins}

An app that works with an online account of yours, such as a calendar, asks you to sign in to that service. The card names the service and what the app asks for there, at every permission level. **Sign in** opens your browser at the service; for some services the card shows a code to enter at the service's address instead, and stays open as long as that code is valid. The app's settings page lists the services it is signed in to under **Sign-ins**. **Sign out** asks the service to end the app's access, when the service offers that, and Hearthscale forgets the access either way. If the service does not confirm it, the page says so: the service may then still hold the access, and you end it in that service's own account settings. A service that offers no such step is not told; end the access there in the same way. When you delete what a removed app left behind, Hearthscale first signs it out of each service in the same way, and **Left behind** says so when a service does not confirm it.

## Check the fence {#sandbox}

The fence is Hearthscale's sandbox for the agent's commands. A command inside the fence cannot read your keychain or reach Hearthscale itself. **The fence** section says whether it is enforced on this computer, "Enforced through" and how, or "Not enforced" and why, and shows three checks it runs once per start:

| Check               | What it shows                                                |
| ------------------- | ------------------------------------------------------------ |
| Reads the keychain  | **Blocked** when a fenced command cannot read your keychain. |
| Reaches Hearthscale | **Blocked** when a fenced command cannot reach Hearthscale.  |
| Starts an app       | **Works** when a program can still start inside the fence.   |

A check that fails reads **Not blocked** or **Fails** instead. On Windows, the fence needs a one-time setup: while it is not enforced, **Set up (administrator)** runs it after one administrator prompt. Restart Hearthscale to apply it.

On Windows, a command writes only the folders it works in: the workspace, the project folder, the folders you attached and the app's own data. It reaches nothing else in your home folder; the agent reads files there with its file tools. Outside your home folder, a command can read the folders Windows opens to every user, such as `C:\temp` or the folders of a second drive, and write the few that an installer opened to everyone. The fence gives these folders to one sandbox account and keeps them until you remove the conversation or the app that got them, so a command of one app can reach a folder that a command of another app was given. Windows sets the permission on every file of a folder the first time it is given, which takes a few seconds for a project; that starts when you attach the folder or file the conversation in a project, and later commands start at once.

A fenced command reaches only the addresses allowed for it: at **Supervised** the ones you allow on **The sandbox holds a command** or **The sandbox stopped a command**, at **Auto** the ones the review allows, and at **Full access** every address, this computer's own services and your local network included. No fenced command reaches Hearthscale itself, at any level below **Bypass all permissions**. What was allowed stays allowed for the conversation's later commands when you change the level. A lower level applies at once to the new connections of a command that still runs: when you leave **Full access**, it opens new connections only to the addresses allowed for it, and a connection it opened before stays open until it ends.

Read that status rather than assuming a command is fenced. A request for a command that no fence holds says so: "No sandbox holds this command: it runs with your own access."

The [Terminal app](/docs/app/use/coding#terminal) is your own shell and runs outside the fence.

## Limits that remain {#floor}

At every level below **Bypass all permissions**, three limits hold for the agent's file tools and for every command and program inside the fence: nothing writes into Hearthscale's own state in its data folder, nothing reads a folder that holds credentials or a browser profile, and nothing reaches Hearthscale itself. The agent's workspace is inside Hearthscale's data folder too, and it is written as usual; a fenced command also reaches its app's own data folder, which the file tools do not. The transcript marks a refused step "Refused: this is never allowed", and a command that tried to reach Hearthscale says so in its output.

Where no fence is enforced, a command runs with your own access, and these limits do not hold for it: **Supervised** asks before it runs, **Auto** refuses a command that reads the keychain or reaches Hearthscale and checks the rest as [Understand Auto review](#review) describes, and **Full access** runs it.

A permission level also does not replace enabling an app, approving a computer that shares its models, or the other separate prompts you meet when you set up those connections.

## App screens and the network {#views}

An app's own screens, in its tabs and in conversations, reach only the internet addresses the app declares; you saw them on its card when you enabled it. An app that declares none keeps its screens offline. **Keep app views offline** takes every address away from every app's screens at once, until you switch it off. It does not change the pages you open in the [Browser](/docs/app/use/browser).

## File readers {#readers}

Some apps can read file formats that the agents cannot read on their own. **File readers** lists them, one row per app and file extension. Its switch lets that reader serve every app, or only the app that brings it.

## Left behind {#left-behind}

When you remove an app, the access you gave it goes at once. Its data folder, what its pages keep in Hearthscale (site data, cookies and saved passwords), the secrets and sign-ins it kept in the system keychain, its own level, the models you chose for it and the record of what you approved stay behind, in case you install it again. **Left behind** lists each removed app with what it left, and **Delete** removes all of it for good, after you confirm.

## Work that runs on its own

An app that starts a conversation on its own, such as one that runs a task on a schedule, runs it at the permission level of the app the conversation belongs to. When the run needs your answer and no window is open, it waits until one is. Give the app the access it needs before you rely on such a run.
