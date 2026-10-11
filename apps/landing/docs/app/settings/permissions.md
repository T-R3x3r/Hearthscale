---
title: Permissions and approvals
description: Choose what apps can access and when their agents need approval.
---

Open **Settings → Permissions** to manage app access and permission levels. This page also shows the sandbox status, network access for app screens, file readers, and data left by removed apps.

:::figure{caption="The fence and its checks, the global permission level, and the access of each app."}
![The Permissions page in a Settings tab with The fence section and its three checks, the Permission level row set to Supervised, Keep app views offline, the Grant access button and the access grouped by app.](/docs/images/permissions-page-light.jpg)
:::

## Choose a permission level {#level}

Each app's permission level determines what its agent can do without asking you. Every tool call in a conversation uses that app's level, including calls to tools from another app, a headless app or a connector.

| Level                  | What the agent does                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supervised             | Reads folders it can access, changes files where it has write access, runs commands inside the sandbox, and uses tools you always allow. Other actions need your approval ([Answer a request](/docs/app/use/composer#requests)).                                                                                                                                                                                     |
| Auto                   | Uses the same access as **Supervised** without a review. Actions that would need your approval go to a [review](#review) instead. If the review refuses an action, the agent receives the reason. Auto never asks for approval.                                                                                                                                                                                      |
| Full access            | Allows actions that **Supervised** would ask about, without a review. Commands still run inside the sandbox where it is enforced. They can reach any address, including this computer and your local network; blocked paths become available to later commands in the conversation. Without a sandbox, commands run with your own access. The [remaining limits](#floor) apply to file tools and sandboxed commands. |
| Bypass all permissions | No sandbox, no checks and no limits. See [Bypass all permissions](#bypass).                                                                                                                                                                                                                                                                                                                                          |

Each level allows at least what the previous level allows. Permissions you grant with a lasting answer apply at every level.

A fresh install uses **Supervised**. Apps follow the global level on this page unless you set a level for an individual app. You can do that in three places:

- On the app's settings page, under **Permissions**: **Follow the global level**, one of the three levels, or **Bypass all permissions**.
- On this page, under **Access**: open the app's group and use the menu in its **Permission level** row, which offers **Follow the global level** and the three levels.
- With the switch in the composer ([The permission level](/docs/app/use/composer#level)), which offers the three levels. It sets the level of the conversation's app, so it applies to every conversation of that app.

:::figure{caption="The level menu on an app's settings page: follow the global level, one of the three levels, or Bypass all permissions."}
![The Permission level menu open on Ash's settings page, listing Follow the global level, Supervised, Auto and Full access with a line on each, and Bypass all permissions last in the error colour.](/docs/images/permission-levels-light.jpg)
:::

**Auto** uses the [Utility model](/docs/app/extend/models#defaults) to review actions. If no Utility model is available, **Auto** is unavailable and shows the reason.

These actions need approval at **Supervised**, a review at **Auto**, and neither at **Full access**:

- Opening a file or folder outside the app's accessible folders: **Open a file outside Ash’s reach?** or **Open a folder outside Ash’s reach?**
- Changing a file without write access: **Change a file?**
- Running a command without a sandbox, connecting to a new address, or retrying a command the sandbox blocked: **Run a command?**, **The sandbox holds a command**, **The sandbox stopped a command**.
- Using a tool that changes something or sends data out, including tools from another app or connector: **Let Ash use** and the tool's name, such as **Let Ash use Search the web?**
- Opening your own shell or typing a line into it from an app's screen: **Use your own shell?**

When a command tries to reach an address it cannot access yet, the sandbox holds the connection while the command runs. At **Supervised**, the card **The sandbox holds a command** asks for approval. **Allow** lets the connection continue and gives later commands in the conversation access to that address, including addresses on this computer or your local network. At **Auto**, the review decides while the command waits.

On **The sandbox stopped a command**, **Allow** gives later commands in the conversation permission to write to the named path, or create it if it does not exist. It also allows an address the command tried after the agent stopped waiting for it. An approval at **Auto** or **Full access** gives the same access, and the agent runs the command again. If the sandbox blocked a file read, it raises no request: the agent is told to use its file tools instead.

A lasting answer, such as **Always allow** for a tool, saves a permission. The agent does not ask again for actions that permission covers, at any level.

Cards that need you to complete a step appear at every level. These include signing in to a service, choosing a folder, or pasting an invitation to [join a room](/docs/app/use/apps#rooms). They are separate from permission requests.

When you click a control in an app's screen, tools reserved for that app's screens, such as Schedules' **Run now**, run at every level within the app's approved access. Other tools called by your click run without a review at **Auto** and **Full access**, and ask you at **Supervised**. This also applies to app screens inside conversations.

## Bypass all permissions {#bypass}

**Bypass all permissions** removes every protection for one app. Its agent's commands and its backend's programs run without a sandbox, with your own access. They can read, change and delete any of your files, your browser profiles and saved passwords, and Hearthscale's own settings and permissions. A web page, a file or a message the agent reads can tell it to do harm, and nothing stops it.

:::callout{type="warn" title="Use it only with an app and a model you trust"}
No action needs approval or review, and the [remaining limits](#floor) are removed. A model mistake or a hidden instruction can trigger an action with your full access to this computer.
:::

You can set this level for an individual app, but not globally:

1. Open the app's settings page.
2. Under **Permission level**, choose **Bypass all permissions**.
3. Read the warning and confirm with **Bypass all permissions**.

The composer and the app's group under **Access** show a warning mark at this level, but cannot enable it. Choosing another level there lowers it immediately. The [`hearthscale level`](/docs/developers/reference/cli#level) command prints the same warning; run it again with `--confirm` to set the level.

:::figure{caption="The warning you read before an app goes to Bypass all permissions."}
![The dialog "Bypass all permissions for Ash?" over Ash's settings page, with the warning text and the Cancel and Bypass all permissions buttons.](/docs/images/bypass-warning-light.jpg)
:::

While an app is at this level, the composer's switch shows the level in the error colour. To leave it, choose any other level in the composer, on the app's settings page or in its group on this page. The change applies immediately.

## Understand Auto review {#review}

At **Auto**, the Utility model reviews actions that would need approval at **Supervised**: opening files outside the app's accessible folders, changing files without write access, accessing a path or address blocked by the sandbox, using tools that change something or send data out, and using your own shell from an app screen.

Actions allowed without a card at **Supervised** run without a review, such as commands inside the sandbox or tools that only read.

Without an enforced sandbox, commands that read the keychain, reach Hearthscale or run `hearthscale` are refused immediately. Other commands first pass through a built-in check. Common harmless commands run immediately; the rest go to the Utility model for review.

- Low-risk actions run unless you refused them in the conversation.
- High-risk actions run only when your latest message asks for them. Connecting to this computer or your local network, reading credentials and sending credentials count as high risk. An action started from an app screen has no message to authorize it, so a high-risk action there is refused.
- An action the review finds too destructive never runs.

A refusal does not stop the conversation. The agent receives the reason, and the transcript marks the step "Refused by the review". If the review cannot complete, the action is also refused. Choose another Utility model in **Settings → Providers**, or switch the app to **Supervised**. A failed review never counts as approval.

If the sandbox blocks a path or address, the review decides whether later commands in the conversation may access it. After approval, the agent runs the command again.

Give the agent a clear task and the folders it needs. When a review refuses an action, read its reason before you change the request or the access.

## Manage access {#access}

Permissions are grouped by app on this page. Remove a permission when the app no longer needs it.

1. Choose **Grant access**, then **File** or **Folder**.
2. Select the file or folder.
3. Choose which apps may use it, and **Read only** or **Read and write**.
4. Choose **Grant access**.

An app's settings page shows the same permissions for that app, with **Revoke every permission of this app**. The app asks again when it next needs something.

Files and folders, websites, tools from connectors or other apps, your terminal, and starting conversations in another app each have separate permissions. Each appears under its own heading in the app's group. Granting one does not grant the others. **Filter access** finds a permission by its name.

### Sign-ins {#sign-ins}

An app that uses an online account, such as your calendar, asks you to sign in to that service. At every permission level, the card names the service and the access the app requests. **Sign in** opens the service in your browser. Some services instead show a code and an address where you enter it; the card stays open while the code is valid.

The app's settings page lists connected services under **Sign-ins**. **Sign out** asks the service to revoke access, if it supports revocation, and removes the saved access from Hearthscale either way. If the service does not confirm revocation, the page says so. Revoke any remaining access in the service's own account settings. If the service does not support revocation, Hearthscale sends no request; remove access in that service's settings yourself.

Deleting data left by a removed app signs it out of each service in the same way. **Left behind** reports any service that does not confirm revocation.

## Check the sandbox {#sandbox}

Hearthscale calls its command sandbox the fence. A command inside it cannot read your keychain or reach Hearthscale itself. Under **The fence**, the status shows "Enforced through" with the method, or "Not enforced" with the reason. Three checks run once each time Hearthscale starts:

| Check               | What it shows                                                |
| ------------------- | ------------------------------------------------------------ |
| Reads the keychain  | **Blocked** when a fenced command cannot read your keychain. |
| Reaches Hearthscale | **Blocked** when a fenced command cannot reach Hearthscale.  |
| Starts an app       | **Works** when a program can still start inside the fence.   |

A check that fails reads **Not blocked** or **Fails** instead. On Windows, the fence needs a one-time setup: while it is not enforced, **Set up (administrator)** runs it after one administrator prompt. Restart Hearthscale to apply it.

On Windows, a command writes only the folders it works in: the workspace, the project folder, the folders you attached and the app's own data. It reaches nothing else in your home folder; the agent reads files there with its file tools. Outside your home folder, a command can read the folders Windows opens to every user, such as `C:\temp` or the folders of a second drive, and write the few that an installer opened to everyone.

The sandbox uses one account for these folder grants. Grants remain until you remove the conversation or app that received them, so one app's command can access a folder granted to another app's command.

Windows sets permissions on every file when a folder is first granted. This takes a few seconds for a project and starts when you attach the folder or move the conversation into a project. Later commands start immediately.

Network access for a sandboxed command depends on its level:

- **Supervised**: addresses you approve on **The sandbox holds a command** or **The sandbox stopped a command**.
- **Auto**: addresses the review approves.
- **Full access**: every address, including this computer's services and your local network.

Below **Bypass all permissions**, sandboxed commands can never reach Hearthscale itself. Approved addresses remain available to later commands in the conversation after a level change. Lowering the level immediately affects new connections from a running command: after leaving **Full access**, it can open connections only to approved addresses. Existing connections stay open until they end.

Check the status to confirm whether commands are sandboxed. A request for an unsandboxed command says: "No sandbox holds this command: it runs with your own access."

The [Terminal app](/docs/app/use/coding#terminal) is your own shell and runs outside the fence.

## Limits that remain {#floor}

Below **Bypass all permissions**, file tools and sandboxed commands and programs cannot:

- Write to Hearthscale's own state in its data folder.
- Read folders containing credentials or browser profiles.
- Connect to Hearthscale itself.

The agent can still write to its workspace, even though it is inside Hearthscale's data folder. A sandboxed command can also access its app's own data folder; file tools cannot. The transcript marks a refused step "Refused: this is never allowed". A command that tried to reach Hearthscale reports that in its output.

Where no fence is enforced, a command runs with your own access, and these limits do not hold for it: **Supervised** asks before it runs, **Auto** refuses a command that reads the keychain or reaches Hearthscale and checks the rest as [Understand Auto review](#review) describes, and **Full access** runs it.

A permission level also does not replace enabling an app, approving a computer that shares its models, or the other separate prompts you meet when you set up those connections.

## App screens and the network {#views}

An app's screens, in tabs and conversations, can connect only to the addresses it declares. These appear on the card when you enable the app. If it declares no addresses, its screens stay offline.

**Keep app views offline** blocks network access for every app's screens until you turn it off. It does not affect pages you open in the [Browser](/docs/app/use/browser).

## File readers {#readers}

Some apps can read file formats that the agents cannot read on their own. **File readers** lists them, one row per app and file extension. Use its switch to make the reader available to every app, or only to the app that provides it.

## Left behind {#left-behind}

Removing an app revokes its access immediately. Hearthscale keeps the following in case you reinstall it:

- Its data folder.
- Site data, cookies and saved passwords from its pages.
- Secrets and sign-ins stored in the system keychain.
- Its permission level and model choices.
- The record of what you approved.

**Left behind** lists this data for each removed app. Choose **Delete** and confirm to remove it permanently.

## Automated tasks {#work-that-runs-on-its-own}

When an app starts a conversation automatically, such as for a scheduled task, the conversation uses its app's permission level. If it needs your answer while no window is open, it waits until you open one. Give the app the access it needs before relying on automated tasks.
