---
title: Permissions and approvals
description: Control what an app can read, change and connect to.
---

Open **Settings → Permissions** to see the sandbox status, permission level and access granted to apps. The level shown beside the composer applies to the app, including its other conversations.

:::figure{caption="Check the sandbox, choose a permission level and review access by app."}
![Permissions settings showing sandbox status, the Supervised level and access grouped by app.](/docs/images/permissions.jpg)
:::

## Choose a permission level {#level}

| Level       | How actions are handled                                                                                                                      |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Supervised  | Actions that need approval wait for your answer unless existing access or sandbox rules cover them.                                          |
| Auto        | Actions within the app's allowed scope can run. Commands and file access outside that scope are reviewed; a refused review stops the action. |
| Full access | Conversation actions run without approval cards or automatic review.                                                                         |

A fresh install uses **Supervised**. You can set a global level and override it for an individual app. Full access gives the agent broad authority; select it only when that matches the work you intend it to do.

Reading an ordinary file the app may already read does not need a new approval. A standing grant can also cover later actions without another card.

## Read an approval card {#cards}

The card identifies the app, action and resource involved. For an agent action, choose **Allow** to continue or **Not now** to refuse. Some cards also offer a lasting permission, such as allowing writes in a folder.

Check the actual path, command or destination. Descriptive text supplied by an app or connector is separate from the facts Hearthscale resolves for the action.

## Manage access {#access}

Find the app's grants on the Permissions page. Remove a grant when that app no longer needs it. Use **Grant access** to select a file or folder and choose which apps may read or write it.

Connector access, browser-profile access, terminal access and panel placement are separate permissions. Sharing one resource does not imply sharing the others.

## Check the sandbox {#sandbox}

The sandbox limits what an agent command can reach. Its card reports the protection available on this computer and any setup it needs. Read that status rather than assuming a command is isolated because a permission level is selected.

The implementation differs by operating system. A command shown as **unsandboxed** runs without that fence.

The [terminal panel](/docs/app/use/coding#terminal) is your own interactive shell and runs outside the agent sandbox.

## Understand Auto review {#review}

Auto reviews commands and file operations that require extra scrutiny. It can refuse an action and return a reason to the agent. A failed or unavailable review is not an approval.

Give the agent a clear task and the folders it needs. If a review refuses an action, inspect its reason before changing the request or access.

## Limits that remain {#floor}

A conversation's permission level does not replace app enablement, model-server pairing or the platform's protection of its own data. Read the separate prompts when setting up those connections.

## Work that runs on its own

An app that starts a conversation on its own, such as one that runs a task on a schedule, runs it under its permission level. If the run needs an approval and no window is open to answer it, the action waits until one is. Prepare the required access before relying on such a run.
