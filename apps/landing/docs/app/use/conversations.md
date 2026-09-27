---
title: Conversations, projects and the sidebar
description: Find your work in the sidebar, keep it in projects, and explore another version of a conversation.
---

A conversation keeps a task and its history together. Each one belongs to an app. Start a new conversation for a fresh task; continue an existing one when the earlier context matters.

The sidebar lists your apps. Click an app with an assistant to show its projects and conversations, and click it again to fold them away. Press **Ctrl+B** to shrink the sidebar to a row of app icons, and again to widen it.

:::figure{caption="The sidebar: an app with two projects, conversations inside the open one, and two helpers under the conversation that started them."}
![The sidebar with Ash open, a closed project showing its count, an open project with three conversations, one of them with two helper rows under it, and loose conversations below.](/docs/images/sidebar.jpg)
:::

## Start a conversation {#start}

Click **+** on an app's row. For an app with projects, **+** offers **New conversation** and **New project**. You can also click the app's name at the top of the conversation to start a new one.

The new conversation shows in the sidebar once you send its first message. After the first exchange, Hearthscale names it with the [utility model](/docs/app/extend/models#defaults). To choose your own title, open the conversation's **⋯** menu and select **Rename**, then press **Enter** to save or **Escape** to cancel.

## Read the sidebar {#sidebar}

A mark before each conversation shows its state: a reply is running, a request is waiting for your answer, or a reply arrived that you have not read yet.

Hover a conversation for its pin and its **⋯** menu: **Rename**, **Archive**, **Pin**, **Fork**, **Move to** a project, **Remove from project** and **Delete**. An app's own **⋯** menu opens **App settings** or takes back every permission you gave it with **Revoke permissions**. An app at [Bypass all permissions](/docs/app/settings/permissions#bypass) shows a warning mark on its row.

## Keep related work in a project {#projects}

In an app with projects, choose **+ → New project**, type its name and press **Enter**. Click a project to open it and start a new conversation in it; the empty conversation says "New conversation in" and the project's name. A closed project shows how many conversations it holds. The **+** on a project's row starts a conversation in that project.

Each project has a folder of its own, where the agent works and where **@** in the composer searches. The project's **⋯** menu holds:

- **Rename**.
- **Instructions**, which every conversation in the project reads before it starts. For example:

  > Write for readers who are new to the product. Use short paragraphs and include the next action they should take.

- **Open folder**, which opens the project's folder on your computer.
- **Delete project**. Its conversations stay and move to the list without a project, and its folder stays on your computer.

An agent that keeps notes keeps one set per project; see [Memory](/docs/app/settings/memory).

## Drag conversations {#drag}

Drag a conversation, or a selection of several, to file it:

- Drop it on a project to move it into that project. Hold it over a closed project for a moment, and the project opens.
- Drop it on the app's row to take it out of its project.
- Drop it between two conversations of the same list to change its place in the list.

Drag an app's row up or down to change the order of your apps. Press **Escape** during a drag to cancel it.

## Select several conversations {#select}

**Shift-click** selects a range of conversations of one app, and **Ctrl-click** (**⌘-click** on macOS) adds or removes one. A bar under the app's list shows how many are selected, with **Move to** in an app with projects, **Archive** and **Delete**. Press **Escape** to clear the selection.

## Helpers {#helpers}

An agent can hand part of a task to a helper. A helper is a conversation of its own: it shows in the sidebar under the conversation that started it, with the helper mark and its state, while that conversation or one of its helpers is open. Click a helper to read what it does. A request or a question a helper raises appears on the composer of the conversation that started it, and a banner there shows the helpers at work ([Work that goes on beside the reply](/docs/app/use/composer#helpers)). Stopping the conversation's reply stops its helpers too.

## Pin, archive or delete {#keep}

| Action  | What it does                                                                                           |
| ------- | ------------------------------------------------------------------------------------------------------ |
| Pin     | Keeps the conversation at the top of its list.                                                         |
| Archive | Takes it out of the sidebar. Restore it from the app's settings page under **Archived conversations**. |
| Delete  | Removes it for good, with everything it recorded, after you confirm.                                   |

An app's settings page can also delete every conversation of that app at once.

## Edit a message or try another reply {#branches}

Hover over one of your messages for **Edit** and **Regenerate**. They show once the reply has finished.

Editing or regenerating continues the conversation from that message with a new reply. The arrows above the message step between the versions, for example "2 / 3". When later exchanges would leave the view, Hearthscale asks first; they are not lost, and the arrows bring them back.

:::callout{type="info" title="A branch does not undo actions"}
An earlier message is a different point in the conversation's history. Files, commands and other actions that already finished are not undone when you switch branches.
:::

## Fork into a new conversation {#fork}

Hover over a reply and choose **Fork from here** to start a separate conversation with the history up to that reply. **Fork** in a conversation's **⋯** menu copies the whole conversation, and `/fork` in the composer forks from the last answer. The new conversation shows where it came from at its top. Use a fork to try another approach while you keep the original.

## Move through a long conversation {#navigate}

From the third message on, a mark for each of your messages runs down the right edge of the conversation. Hover the marks to preview an exchange, and click one to go there. When you have scrolled up, **Scroll to end** takes you back to the newest message.

Next: [Write a message](/docs/app/use/composer) or [Work with files](/docs/app/use/files).
