---
title: Conversations and projects
description: Find conversations in Ash's sidebar, keep them in projects, and edit, regenerate or fork them.
---

Each conversation belongs to an app. Start one for a new task; continue it
when earlier messages matter. Ash lists its conversations and projects in a
sidebar. Other apps can organize theirs differently.

:::figure{caption="Ash's sidebar: a project with its conversations, two helpers under the conversation that started them, and the conversations outside projects."}
![Ash's tile with its sidebar showing the projects Trip to Lisbon and Balcony garden, the open project's conversations with two helper rows under one of them, and the conversations below.](/docs/images/ash-sidebar-light.jpg)
:::

## Ash's sidebar {#sidebar}

Use **Hide sidebar** at the top right of the sidebar. Folded, the sidebar
leaves a small bar at the top left of the conversation with **New
conversation**, **Search conversations** and **Show sidebar**. In narrow
tiles, the sidebar opens over the conversation.

To find a conversation, choose **Search conversations** and type. The search
opens in a panel over the middle of the tile and lists the conversations
whose title or first message holds the words; choose one to open it.
**Escape** closes the search.

Status icons mark running replies, requests waiting for you and unread
answers. Hover over a conversation for its pin button and **⋯** menu.

## Start a conversation {#start}

Choose **New conversation** at the top of the sidebar. It enters the
sidebar after your first message and gets a title after the first exchange.
Use **⋯ → Rename** to change it; **Enter** saves and **Escape** cancels.

## Keep related work in a project {#projects}

1. Choose **New project** at the top of the sidebar.
2. Enter a name and press **Enter**.
3. Open the project and start a conversation. Its **+** adds another.

Each project has a folder where its agent works and **@** searches. Its
`AGENTS.md` and the project's **⋯ → Instructions** apply to its conversations.
**Open folder** shows the folder in your file manager. **Delete project**
keeps both the folder and conversations; the conversations move outside projects.

For instructions shared by every agent, put Markdown files in the `prompt`
folder of Hearthscale's [data folder](/docs/app/settings/troubleshooting#data).
They are read in name order each turn. See [Memory](/docs/app/settings/memory)
for notes shared within projects or across conversations.

## Move conversations by dragging {#drag}

Drag conversations onto a project, between conversations outside projects
to remove them from a project, or between conversations to reorder them. Pinned items stay first.
Hold over a closed project to open it; **Escape** cancels a drag.

## Select several conversations {#select}

**Shift-click** selects a range. **Ctrl-click** (**⌘-click** on macOS) toggles
one item. Use the selection bar to move, archive or delete them. **Escape**
clears the selection.

## Helper conversations {#helpers}

Helpers appear below their parent conversation. Click one to read its work.
Their questions and requests appear on the parent's composer. Stopping the
parent's reply stops its helpers. See
[Background work](/docs/app/use/composer#helpers).

## Pin, archive or delete a conversation {#keep}

- **Pin** keeps it at the top.
- **Archive** hides it. Restore it under **Archived conversations** in the
  app's settings.
- **Delete** permanently removes the conversation and its stored contents.

The app's settings also offers deletion of all its conversations.

## Edit a message or try another reply {#branches}

After a reply finishes, hover over your message for **Edit** or **Regenerate**.
Both create another version from that point. Arrows beneath the message switch
versions; later exchanges remain available in their original version.

:::callout{type="info" title="A branch does not undo actions"}
Switching versions does not undo file changes, commands or other completed actions.
:::

## Fork a conversation {#fork}

**Fork from here** on a finished answer creates a conversation with history
through that answer. **⋯ → Fork** copies the visible branch; `/fork` uses its
last answer. The original stays unchanged, and the copy links back to it.

## Move through a long conversation {#navigate}

After three messages, markers on the left let you preview or jump to each
exchange. **Scroll to end** returns to the newest message.

## Import conversations from ChatGPT or Claude {#import}

Ask ChatGPT or Claude for a data export of your account, then choose
**Settings → General → Import conversations** and pick the app that keeps
them, such as Ash. Select the ZIP file of the export, or the
`conversations.json` inside it.

Each conversation keeps its title and the text of its messages. For a
ChatGPT conversation with edited messages, only the branch you saw last
comes in. Pictures, files and tool results stay behind; a message with a
picture keeps its words. Continue an imported conversation as any other:
the agent reads its earlier messages.

The import reads a `conversations.json` of up to 512 MB. In a ZIP, it reads
that file alone, so the pictures and recordings beside it do not count.
