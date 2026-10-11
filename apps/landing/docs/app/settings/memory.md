---
title: Agent memory
description: What an agent remembers between conversations, and how to read, change or switch it off.
---

Agent memory stores notes between conversations in a project. You can also turn on user-wide notes so an agent can keep notes across its conversations outside projects. Open **Settings → Memory** to see every set of notes and its files.

:::figure{caption="The Memory page with the switch for every agent, the switch for Ash's notes outside projects, and the notes of two projects."}
![The Memory page in a Settings tab with the switch Agents keep notes between conversations, the section Your user-wide notes with a switch for Ash, the set "Ash, Trip to Lisbon" with no notes yet, and the set "Ash, Balcony garden" listing index.md and project-balcony-garden-details.md, each with Edit and Delete.](/docs/images/memory-page-light.jpg)
:::

## How an agent keeps notes

In a conversation in a [project](/docs/app/use/conversations#projects), the agent keeps notes for that app and that project. It saves or forgets a fact with its note tool, and the conversation shows the step as "Saved a note" or "Forgot a note".

At the start of each conversation in the project, the agent reads its notes index. It checks these notes for relevance and accuracy rather than treating them as instructions, and opens a full note when it is relevant.

A conversation outside a project keeps no notes until you turn on its app's [user-wide notes](#your-user-wide-notes). If you ask such a conversation to remember something, the agent tells you where it can keep notes. It does not say that it saved the note.

## What is in a set of notes {#what-a-set-of-notes-holds}

Each set is a folder of Markdown files. `index.md` has one line per fact, and each other file holds one fact in full.

The Memory page names each set by its app and its project, for example "Ash, Garden planner". The set for conversations outside projects is "Ash, outside projects".

## Edit or delete a note {#edit-delete-and-undo}

Choose **Edit** on a file to read and change it, then choose **Save**. Hearthscale keeps the previous version at each change, so **Undo last change** on that file puts the earlier text back. **Delete** removes a file from the list after you confirm.

## Your user-wide notes

Under **Your user-wide notes**, each app whose agent keeps notes has a switch, such as **Ash reads your notes outside projects**. The switch is off after a new install.

When you switch it on, the agent also keeps notes in its conversations outside projects. They go into one set for that app, "Ash, outside projects", and the agent reads them at the start of each of those conversations.

You can write in that set yourself. While it holds no notes, choose **Write notes** in it and write one line per fact.

## Switch memory off {#memory-switch}

The switch at the top, **Agents keep notes between conversations**, turns memory off for every agent. Agents stop reading notes and lose access to the memory tool. Existing files stay in place so you can turn memory on again. Memory is on after a new install.
