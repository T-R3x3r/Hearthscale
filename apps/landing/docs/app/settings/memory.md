---
title: Memory
description: What an agent remembers between conversations, and how to read, edit or switch it off.
---

An agent that keeps notes remembers what it learns in a project for the next conversation in that project, and in its other conversations too once you give it your user-wide notes. Open **Settings → Memory** to see every set of notes and its files.

:::figure{caption="The Memory page: the switch for every agent, the apps that keep notes outside projects, and the notes of one project."}
![The Memory page in a Settings tab with the switch Agents keep notes between conversations, the section Your user-wide notes with a switch for Ash, the set "Ash, Trip to Lisbon" with no notes yet, and the set "Ash, Balcony garden" listing index.md and project-balcony-garden-details.md, each with Edit and Delete.](/docs/images/memory-page-light.jpg)
:::

## How an agent keeps notes

In a conversation filed in a [project](/docs/app/use/conversations#projects), the agent keeps notes for that app and that project. It saves a fact, or forgets one, with its note tool; the transcript shows the step as "Saved a note" or "Forgot a note". At the start of each conversation in the project, it reads the list of its notes, as notes to weigh and check rather than as instructions, and opens a note only when its line matters.

A conversation outside a project keeps no notes until you give its app your user-wide notes (see below). Ask such a conversation to remember something, and the agent tells you where it can keep notes instead of saying that it noted it.

## What a set of notes holds

Each set is a folder of Markdown files. `index.md` has one line per fact, and every other file holds one fact in full. The page names each set by its app and its project, for example "Ash, Garden planner", or "Ash, outside projects" for the notes of the conversations outside projects.

## Edit, delete and undo

Open any file with **Edit** to read and change it, then choose **Save**. Each change keeps the previous version, so **Undo last change** on that file puts the earlier text back. **Delete** removes a file after you confirm, and it leaves the list.

## Your user-wide notes

Under **Your user-wide notes**, each app with an agent that keeps notes has a switch, such as "Ash reads your notes outside projects". It is off after a fresh install. Switch it on, and the agent keeps notes in all its conversations outside projects too, in one set for that app, "Ash, outside projects", and reads them at the start of each of those conversations. You can write in that set yourself: before it holds a note, use **Write notes** in it, one line per fact.

## Switch memory off {#memory-switch}

The switch at the top, **Agents keep notes between conversations**, turns memory off for every agent: no notes are read, and agents have no memory tool to save one with. The files stay where they are for when you switch it on again. Memory is on after a fresh install.
