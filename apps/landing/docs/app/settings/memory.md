---
title: Memory
description: What an app remembers between conversations, and how to read, edit or switch it off.
---

An app whose agent keeps notes writes them into a memory store: one store per project, and a user-wide store outside any project that you fill yourself. Open **Settings → Memory** to see every store and its files.

## What a store holds

A store is a folder of Markdown files. `index.md` carries one line per fact; every other file holds one fact in full. At the start of a conversation the agent reads the index, marked as notes to weigh and check rather than instructions, and opens a fact's file only when its line matters.

## Edit, delete and undo

Every file can be opened and edited on the page, or deleted. Each change keeps the previous version, so **Undo last change** puts the earlier text back.

## Your user-wide notes

The notes outside any project are yours to write. Switch an app on under **Your user-wide notes** to let its agent read them in conversations that are not filed in a project. The agent never writes there.

## Switch memory off {#memory-switch}

The switch at the top turns memory off for every agent: no store is read, and an attempt to write one is refused with the reason. The files stay where they are for when you switch it on again.
