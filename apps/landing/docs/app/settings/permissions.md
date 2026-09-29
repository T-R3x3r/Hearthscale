---
title: Permissions and approvals
description: Choose how much an app's agent may do without asking, and what it may reach.
---

Open **Settings → Permissions** to see the fence that holds the agent's commands, the permission level every app follows, the access each app has, the file readers, and what removed apps left behind.

:::figure{caption="The fence and its checks, the global permission level, and the access of each app."}
![The Permissions page with The fence section and its three checks, the Permission level row set to Supervised, the Grant access button and the access grouped by app.](/docs/images/permissions-page.jpg)
:::

## Choose a permission level {#level}

Every app with an agent runs at a permission level. The level decides what its agent does without asking you. Everything an agent calls in a conversation runs at the level of that conversation's app, also a tool that comes from a plugin or a connector.

| Level                  | What the agent does                                                                                                                                                                                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supervised             | Works without asking inside what you gave it: it reads the folders it reaches, changes files where it may write, and runs commands inside the fence. Before anything else, it asks you ([Answer a request](/docs/app/use/composer#requests)).                                                     |
| Auto                   | Never asks. Commands, file changes and files outside the folders it reaches go through a review first, and so does a site the fence kept a command from; what fails the review is refused, and the agent gets the reason.                                                                         |
| Full access            | Never asks and reviews nothing. Commands still run inside the fence, which keeps them to their folders; they reach any site on the internet, but not this computer's own services or your local network unless you [allowed that address](#sandbox). The [limits that remain](#floor) still hold. |
| Bypass all permissions | No sandbox, no checks and no limits. See [Bypass all permissions](#bypass).                                                                                                                                                                                                                       |

A fresh install uses **Supervised**. The level on this page is the global one, which every app follows until it has a level of its own. You set an app's own level in three places:

- On the app's settings page, under **Permissions**: **Follow the global level**, one of the three levels, or **Bypass all permissions**.
- On this page, under **Access**: open the app's group and use the same menu in its **Permission level** row.
- With the switch in the composer ([The permission level](/docs/app/use/composer#level)), which offers the three levels. It sets the level of the conversation's app, so it applies to every conversation of that app.

:::figure{caption="The level menu on an app's settings page: follow the global level, one of the three levels, or Bypass all permissions."}
![The Permission level menu open on Ash's settings page, listing Follow the global level, Supervised, Auto and Full access with a line on each, and Bypass all permissions last in the error colour.](/docs/images/permission-levels.jpg)
:::

**Auto** needs a model for its reviews, the [Utility model](/docs/app/extend/models#defaults). While no Utility model is available, **Auto** shows as unavailable, with the reason.

At **Supervised**, these are the things an agent asks about:

- A file or folder outside the folders it reaches: **Open a folder outside Ash’s reach?**
- A change to a file where it may not write: **Change a file?**
- A command when no fence is enforced, or a command the fence stopped: **Run a command?**, **The sandbox stopped a command**.
- A tool of a plugin or a connector that changes something or reaches the network: **Let Ash use** and the tool's name.

**Allow** on **The sandbox stopped a command** lets the conversation's later commands write the path it names, or create it if it does not exist yet, and reach the host it names. A command the fence kept from reading a file asks nothing: the agent is told to read that file with its file tools.

A lasting answer on a request, such as **Always allow** a tool, becomes a permission. The agent does not ask again for what it covers.

## Bypass all permissions {#bypass}

**Bypass all permissions** removes every protection for one app. Its agent runs every command with no sandbox and with your own access. It can read, change and delete any of your files, your browser profiles and saved passwords, and Hearthscale's own settings and permissions. A web page, a file or a message it reads can tell it to do harm, and nothing stops it.

:::callout{type="warn" title="Use it only with an app and a model you trust"}
Nothing asks, nothing is reviewed, and the [limits that remain](#floor) at every other level are gone. A mistake of the model, or an instruction hidden in something it reads, runs with everything you can do on this computer.
:::

You choose it only for one app, never as the global level. On the app's settings page, or in the app's group under **Access** on this page, open **Permission level**, choose **Bypass all permissions**, read the warning, and confirm with **Bypass all permissions**. The composer never offers it. The [`hearthscale level`](/docs/developers/reference/cli#level) command sets it too, after the same warning.

:::figure{caption="The warning you read before an app goes to Bypass all permissions."}
![The dialog "Bypass all permissions for Ash?" over Ash's settings page, with the warning text and the Cancel and Bypass all permissions buttons.](/docs/images/bypass-warning.jpg)
:::

While an app is at this level, its row in the sidebar carries a warning mark, and the composer's switch shows the level in the error colour. To leave it, choose any other level in the composer, on the app's settings page or in its group on this page. The change applies at once.

## Understand Auto review {#review}

At **Auto**, a command first meets a quick built-in check, which lets common harmless commands run at once. Every other command, every file change, every file outside the folders the app reaches and every site the fence kept a command from goes to a review by the Utility model:

- A low risk runs, unless you said in the conversation that you do not want it.
- A high risk runs only when you asked for it in the conversation.
- An action the review finds too destructive never runs.

A refused action does not stop the conversation. The agent gets the reason, and the transcript marks the step "Refused by the review". When no review could be made, the action is refused too, with the advice to choose another Utility model in **Settings → Providers** or to switch the app to **Supervised**. A failed review is never an approval.

When the fence keeps a command from a site, the review decides whether the conversation's later commands may reach it, and the agent runs the command again.

Give the agent a clear task and the folders it needs. When a review refuses an action, read its reason before you change the request or the access.

## Manage access {#access}

The access each app has is grouped by app on this page. Remove a permission when the app no longer needs it.

To give access yourself, choose **Grant access**, then **File** or **Folder**, and pick it. Choose the apps that may use it and **Read only** or **Read and write**, then **Grant access**.

An app's settings page shows the same permissions for that app, with **Revoke every permission of this app**. **Revoke permissions** in the app's **⋯** menu in the sidebar does the same. The app asks again when it next needs something.

Access to files and folders, to the tools of a connector or another app, and to your terminal are separate permissions. Giving one does not give the others.

### Sign-ins {#sign-ins}

An app that works with an online account of yours, such as a calendar, asks you to sign in to that service. The card names the service and what the app asks for there, at every permission level. **Sign in** opens your browser at the service; for some services the card shows a code to enter at the service's address instead, and stays open as long as that code is valid. The app's settings page lists the services it is signed in to under **Sign-ins**. **Log out** asks the service to end the app's access, when the service offers that, and Hearthscale forgets the access either way. If the service does not confirm it, the page says so: the service may then still hold the access, and you end it in that service's own account settings. A service that offers no such step is not told; end the access there in the same way.

## Check the fence {#sandbox}

The fence is Hearthscale's sandbox for the agent's commands. A command inside the fence cannot read your keychain or reach Hearthscale itself. **The fence** section says whether it is enforced on this computer and shows three checks it runs once per start:

| Check               | What it shows                                                |
| ------------------- | ------------------------------------------------------------ |
| Reads the keychain  | **Blocked** when a fenced command cannot read your keychain. |
| Reaches Hearthscale | **Blocked** when a fenced command cannot reach Hearthscale.  |
| Starts an app       | **Works** when a program can still start inside the fence.   |

On Windows, the fence needs a one-time setup: while it is not enforced, **Set up (administrator)** runs it after one administrator prompt. Restart Hearthscale to apply it.

On Windows, a command reaches only the folders it works in: the workspace, the project folder, the folders you attached and the app's own data. It does not reach your home folder; the agent reads files there with its file tools. The fence gives these folders to one sandbox account and keeps them until you remove the conversation or the app that got them, so a command of one app can reach a folder that a command of another app was given. Windows sets the permission on every file of a folder the first time it is given, which takes a few seconds for a project; that starts when you attach the folder or file the conversation in a project, and later commands start at once.

A fenced command reaches only the sites allowed for it: at **Supervised** the ones you allow on **The sandbox stopped a command**, at **Auto** the ones the review allows, and at **Full access** any site on the internet. It reaches this computer's own services or your local network only when you allow that address at **Supervised**: the review at **Auto** never opens one. What you allowed on a card stays allowed for the conversation's later commands when you change the level.

Read that status rather than assuming a command is fenced. A request for a command that no fence holds says so: "No sandbox holds this command: it runs with your own access."

The [terminal panel](/docs/app/use/panels#terminal) is your own shell and runs outside the fence.

## Limits that remain {#floor}

At every level below **Bypass all permissions**, two limits hold: no agent writes into Hearthscale's own data folder, and nothing reads a folder that holds credentials or a browser profile. The transcript marks such a step "Refused: this is never allowed".

A permission level also does not replace enabling an app, approving a computer that shares its models, or the other separate prompts you meet when you set up those connections.

## File readers {#readers}

Some apps can read file formats that the agents cannot read on their own. **File readers** lists them, one row per app and file extension. Its switch lets that reader serve every app, or only the app that brings it.

## Left behind {#left-behind}

When you remove an app, its data folder, its permissions, the secrets and sign-ins it kept in the system keychain, its own level and the record of what you approved stay behind, in case you install it again. **Left behind** lists them, and **Delete** removes them for good.

## Work that runs on its own

An app that starts a conversation on its own, such as one that runs a task on a schedule, runs it at the permission level of the app the conversation belongs to. When the run needs your answer and no window is open, it waits until one is. Give the app the access it needs before you rely on such a run.
