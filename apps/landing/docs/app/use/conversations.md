---
title: Conversations and projects
description: Find conversations in Ash's sidebar, keep them in projects, and edit, regenerate or fork them.
---

A conversation keeps a task and its history together. Each conversation belongs to an app. Start a new conversation for a new task, or continue an existing one when the earlier messages matter.

Ash lists its conversations and projects in its own sidebar, on the left of its tile. Another app with an agent may show its conversations in a different way. The conversation, its composer and its requests work the same in every app.

:::figure{caption="Ash's sidebar: a project with its conversations, two helpers under the conversation that started them, and the conversations outside projects."}
![Ash's tile with its sidebar showing the projects Trip to Lisbon and Balcony garden, the open project's conversations with two helper rows under one of them, and the conversations below.](/docs/images/ash-sidebar-light.jpg)
:::

## Ash's sidebar {#sidebar}

At the top of the sidebar, you'll find Ash's name and **Hide sidebar**. Hover over this area to see the **+** button.

Hiding the sidebar leaves a narrow strip with **Show sidebar** and **+** for a new conversation. In a narrow tile, these buttons move to a bar above the conversation. **Show sidebar** then opens the sidebar over the tile; choosing a conversation closes it.

An icon before each conversation shows its status: a reply is running, a request is waiting for your answer, or a reply arrived that you have not read yet.

Hover over a conversation to see its pin button and **⋯** menu. The menu has **Rename**, **Archive**, **Pin** or **Unpin**, **Fork**, **Move to** and a project's name, **Remove from project**, and **Delete**. Pinned conversations keep their pin icon visible. **Delete** asks for confirmation in a dialog over Ash's tile. **Archive** takes effect immediately.

## Start a conversation {#start}

Click the **+** at the top of the sidebar and choose **New conversation**, or **New project** for a [project](#projects). The new conversation shows in the sidebar after you send its first message.

After the first exchange, Hearthscale names the conversation with the [utility model](/docs/app/extend/models#defaults). To give it your own title, choose **Rename** in its **⋯** menu. Press **Enter** to save or **Escape** to cancel.

The tile's lane shows the app and the conversation's title, for example "Ash / Dinner from what's in the fridge".

## Keep related work in a project {#projects}

1. Choose **+ → New project**.
2. Enter a name and press **Enter**.
3. Click the project to open it and start a conversation. The empty conversation shows **New conversation in** followed by the project's name.

A collapsed project shows its conversation count. Click **+** on the project's row to start another conversation there.

Each project has its own folder. The agent works there, and **@** in the composer searches there. If the folder contains an `AGENTS.md` file, its instructions apply to every conversation in the project.

The project's **⋯** menu has:

- **Rename**.
- **Instructions**: guidance every conversation in the project reads before it starts. Enter it in the **Instructions for** dialog named after the project, then choose **Save**. For example:

  > Write for readers who are new to the product. Use short paragraphs and include the next action they should take.

- **Open folder**: shows the project's folder in your file manager.
- **Delete project**: moves its conversations to the list outside projects and leaves the folder on your computer.

To give every agent the same instructions in every conversation, write them in a Markdown file in the `prompt` folder of Hearthscale's [data folder](/docs/app/settings/troubleshooting#data). Agents read every `.md` file there, in name order, at each turn.

An agent that keeps notes has a separate set for each project. For conversations outside projects, it uses your user-wide notes once you grant access to them. See [Memory](/docs/app/settings/memory).

## Move conversations by dragging {#drag}

Drag a conversation, or several selected conversations:

- Drop it on a project to move it into that project. Hold it over a closed project for a moment to open the project.
- Drop it on Ash's name at the top to take it out of its project.
- Drop it between two conversations to place it at that position in the list. Pinned conversations always stay at the top of their list.

Press **Escape** during a drag to cancel it.

## Select several conversations {#select}

**Shift-click** selects a range of conversations. **Ctrl-click** (**⌘-click** on macOS) adds or removes one.

A bar under the list shows how many are selected, with these actions:

- **Move to**, when you have projects: a project's name, or **No project**.
- **Archive**.
- **Delete**.

**Escape** clears the selection.

## Helper conversations {#helpers}

An agent can give part of a task to a helper. Each helper works in a separate conversation, listed below its parent in Ash's sidebar with a helper icon and status. Helpers appear while the parent conversation or one of its helpers is open. Click one to read its conversation.

A request or a question from a helper shows on the composer of the conversation that started it. A banner there shows the helpers at work ([Helpers, programs and background commands](/docs/app/use/composer#helpers)). When you stop the conversation's reply, its helpers stop too.

## Pin, archive or delete a conversation {#keep}

| Action      | What it does                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------ |
| **Pin**     | Keeps the conversation at the top of its list.                                                         |
| **Archive** | Removes it from the sidebar. Restore it from the app's settings page under **Archived conversations**. |
| **Delete**  | Removes it for good, with everything it recorded, after you confirm.                                   |

To delete every conversation of an app at once, use the app's settings page.

## Edit a message or try another reply {#branches}

Hover over one of your messages for **Copy**, **Edit** and **Regenerate**, or over a reply for **Copy**. **Edit** and **Regenerate** show after the reply has finished. While you edit, **Enter** sends the changed message, **Shift+Enter** adds a line, and **Escape** cancels.

**Edit** and **Regenerate** continue the conversation from that message with a new reply. The arrows under the message step between the versions, for example "2 / 3". If later exchanges would disappear from view, Hearthscale asks first. They are not lost: the arrows bring them back.

:::callout{type="info" title="A branch does not undo actions"}
An earlier message is a different point in the conversation's history. Files, commands and other actions that already finished are not undone when you switch branches.
:::

## Fork a conversation {#fork}

A fork is a new conversation that starts with the history of another one. Use a fork to try another approach and keep the original.

- Hover over the answer at the end of a finished reply and choose **Fork from here**. The fork has the history up to that answer.
- **Fork** in a conversation's **⋯** menu copies the currently visible version of the conversation.
- `/fork` in the composer forks from the last answer.

The top of the new conversation shows "Forked from" and the title of the original.

## Move through a long conversation {#navigate}

Once you have sent three messages, markers appear along the left edge of the conversation, one for each of your messages. Hover over a marker to preview the exchange, or click it to jump there. When you have scrolled up, **Scroll to end** takes you back to the newest message.

Next: [Write a message](/docs/app/use/composer) or [Tiles, tabs and the rail](/docs/app/use/workspace).
