---
title: Conversations and projects
description: Find your work in Ash's sidebar, keep it in projects, and explore another version of a conversation.
---

A conversation keeps a task and its history together. Each one belongs to an app. Start a new conversation for a fresh task; continue an existing one when the earlier context matters.

Ash lists its conversations and projects in a sidebar of its own, on the left of its tile. Another app with an agent may show its conversations in its own way; the conversation itself, its composer and its requests work the same in every app.

:::figure{caption="Ash's sidebar: a project with its conversations, two helpers under the conversation that started them, and the conversations outside projects."}
![Ash's tile with its sidebar showing the projects Trip to Lisbon and Balcony garden, the open project's conversations with two helper rows under one of them, and the conversations below.](/docs/images/ash-sidebar-light.jpg)
:::

## Ash's sidebar {#sidebar}

The top of the sidebar shows Ash's name and the **Hide sidebar** button; point at it for the **+**. Hidden, the sidebar leaves a narrow strip beside the conversation, with **Show sidebar** and a **+** for a new conversation. In a narrow tile, the sidebar folds into a bar above the conversation with the same two buttons: **Show sidebar** opens the sidebar over the whole tile, and picking a conversation closes it again.

A mark before each conversation shows its state: a reply is running, a request is waiting for your answer, or a reply arrived that you have not read yet.

Hover a conversation for its pin and its **⋯** menu: **Rename**, **Archive**, **Pin** or **Unpin**, **Fork**, **Move to** and a project's name, **Remove from project** and **Delete**. A pinned conversation keeps its pin mark. Deleting asks first, in a sheet over Ash's tile; archiving does not.

## Start a conversation {#start}

Click the **+** at the top of the sidebar and choose **New conversation**, or **New project** for a [project](#projects). The new conversation shows in the sidebar once you send its first message. After the first exchange, Hearthscale names it with the [utility model](/docs/app/extend/models#defaults). To choose your own title, choose **Rename** in its **⋯** menu, then press **Enter** to save or **Escape** to cancel.

The tile's lane shows the app and the conversation's title, for example "Ash / Dinner from what's in the fridge".

## Keep related work in a project {#projects}

Choose **+ → New project**, type its name and press **Enter**. Click a project to open it and start a new conversation in it; the empty conversation says "New conversation in" and the project's name. A closed project shows how many conversations it holds. The **+** on a project's row starts a conversation in that project.

Each project has a folder of its own, where the agent works and where **@** in the composer searches. When that folder holds an `AGENTS.md` file, every conversation in the project reads it too. The project's **⋯** menu holds:

- **Rename**.
- **Instructions**, which every conversation in the project reads before it starts. Write them in the sheet "Instructions for" and the project's name, then choose **Save**. For example:

  > Write for readers who are new to the product. Use short paragraphs and include the next action they should take.

- **Open folder**, which shows the project's folder in your file manager.
- **Delete project**. Its conversations stay and move to the list without a project, and its folder stays on your computer.

To give every agent the same instructions in every conversation, write them in a Markdown file in the **prompt** folder of Hearthscale's [data folder](/docs/app/settings/troubleshooting#data). Agents read every `.md` file there, in name order, at each turn.

An agent that keeps notes keeps one set per project, and one for its other conversations once you give it your user-wide notes; see [Memory](/docs/app/settings/memory).

## Drag conversations {#drag}

Drag a conversation, or a selection of several, to file it:

- Drop it on a project to move it into that project. Hold it over a closed project for a moment, and the project opens.
- Drop it on Ash's name at the top to take it out of its project.
- Drop it between two conversations to put it in that list, at that place. Pinned conversations always stay at the top of their list.

Press **Escape** during a drag to cancel it.

## Select several conversations {#select}

**Shift-click** selects a range of conversations, and **Ctrl-click** (**⌘-click** on macOS) adds or removes one. A bar under the list shows how many are selected, with **Move to** when you have projects (a project's name, or **No project**), **Archive** and **Delete**. **Escape** clears the selection.

## Helpers {#helpers}

An agent can hand part of a task to a helper. A helper is a conversation of its own: it shows in Ash's sidebar under the conversation that started it, with the helper mark and its state, while that conversation or one of its helpers is open. Click a helper to read what it does. A request or a question a helper raises appears on the composer of the conversation that started it, and a banner there shows the helpers at work ([Work that goes on beside the reply](/docs/app/use/composer#helpers)). Stopping the conversation's reply stops its helpers too.

## Pin, archive or delete {#keep}

| Action  | What it does                                                                                           |
| ------- | ------------------------------------------------------------------------------------------------------ |
| Pin     | Keeps the conversation at the top of its list.                                                         |
| Archive | Takes it out of the sidebar. Restore it from the app's settings page under **Archived conversations**. |
| Delete  | Removes it for good, with everything it recorded, after you confirm.                                   |

An app's settings page can also delete every conversation of that app at once.

## Edit a message or try another reply {#branches}

Hover over one of your messages for **Copy**, **Edit** and **Regenerate**, and over a reply for **Copy**. Edit and Regenerate show once the reply has finished. While you edit, **Enter** sends the changed message, **Shift+Enter** adds a line and **Escape** cancels.

Editing or regenerating continues the conversation from that message with a new reply. The arrows under the message step between the versions, for example "2 / 3". When later exchanges would leave the view, Hearthscale asks first; they are not lost, and the arrows bring them back.

:::callout{type="info" title="A branch does not undo actions"}
An earlier message is a different point in the conversation's history. Files, commands and other actions that already finished are not undone when you switch branches.
:::

## Fork into a new conversation {#fork}

Hover over the answer at the end of a finished reply and choose **Fork from here** to start a separate conversation with the history up to that answer. **Fork** in a conversation's **⋯** menu copies the conversation as it shows on screen, with the versions you see, and `/fork` in the composer forks from the last answer. The new conversation shows where it came from at its top. Use a fork to try another approach while you keep the original.

## Move through a long conversation {#navigate}

From the third message on, a mark for each of your messages runs down the left edge of the conversation. Hover the marks to preview an exchange, and click one to go there. When you have scrolled up, **Scroll to end** takes you back to the newest message.

Next: [Write a message](/docs/app/use/composer) or [Tiles, tabs and the rail](/docs/app/use/workspace).
