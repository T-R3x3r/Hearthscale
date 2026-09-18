---
title: Conversations
description: Starting a conversation, projects, pins and the archive, the composer and what rides with a message, and how a reply is regenerated, edited or forked.
---

A conversation belongs to an app. The sidebar lists the apps you have
installed; each one opens to its own projects and its own conversations, and
nothing crosses between them. Everything below is written for the chat app,
because that is the app most people spend their time in, but the sidebar
behaves the same way for every app that holds conversations.

## Starting one {#start}

Press the `+` on an app's row in the sidebar. An app that has projects offers
**New session** and **New project** there; an app that has none starts the
conversation straight away. Clicking the app's name in the header above the
transcript starts one too.

Nothing is written to disk until you send the first message, so opening a new
conversation and changing your mind leaves nothing behind.

## Titles {#title}

A new conversation is called **New session** until the first exchange
finishes. The utility model then names it in two or
three words, at most 32 characters, once and never again. The utility model is
the one named under **Defaults** on the [Providers](/docs/app/extend/models#providers)
page.

To name it yourself, open the row's `⋯` menu and choose **Rename**. The title
becomes an editable field in place: Enter keeps the new name, Escape restores
the old one.

## Projects {#projects}

A project is a folder of conversations, with a folder on disk behind it and
instructions every conversation in it reads. Apps that declare projects get
them; apps that do not have a flat list.

- **New project** is on the app row's `+` menu. Type the name and press Enter.
- The project row's `⋯` menu holds **Rename**, **Instructions**, **Open
  folder** and **Delete project**.
- **Instructions** opens a sheet. What you write there is read at the start of
  every conversation in that project — "Every conversation in this project
  reads this before it starts."
- **Open folder** opens the project's folder in your computer's own file
  manager.

Drag a conversation onto a project to file it there, onto the app's own row to
take it out again, or between two rows to reorder it.

## Pins, the archive and deleting {#keep}

Hover a conversation to reveal the pin. A pinned conversation sits at the top
of the app's list. **Pin** and **Unpin** are also in the `⋯` menu.

**Archive** takes a conversation out of the sidebar without destroying it.
Archived conversations are listed on the app's own settings page, under
**Archive**, with **Restore** and **Delete** beside each one.

**Delete** is final. The confirmation says so: "It is gone for good, with
everything it did."

Select several rows at once — click, Shift-click to extend, Ctrl-click to add
one — and a bar appears under the app with **Move to**, **Archive** and
**Delete** for the whole selection. Escape clears the selection.

## The composer {#composer}

The composer is the box at the foot of the conversation. Enter sends,
Shift+Enter starts a new line.

- The `+` on the left attaches things: **Attach files**, **Attach external
  folder**, and a **Connectors** submenu listing the connectors this app has,
  each with a switch, plus **Manage connectors** which opens the app's own
  settings page. Attaching a folder outside what the app may already read
  raises a card first — see [Permissions](/docs/app/settings/permissions).
- The mark beside it is the [permission level](/docs/app/settings/permissions#level) of
  the app that owns the conversation. It always shows the level in force, and
  changing it there changes it everywhere.
- The ring on the right shows how full the context window is, and how much is
  left before the conversation is folded down into a summary.

Two characters open a menu while you type:

- `@` at the start of a word lists the files in the conversation's workspace
  and inserts the one you pick. Folders are shown for orientation and cannot
  be picked; a folder is attached with **Attach external folder**.
- `/` at the start of a line lists the [skills](/docs/app/extend/skills) the app holds
  and writes `Use the <name> skill: ` for you.

## What rides with a message {#attachments}

Anything attached shows as a chip above the text, with an `×` to drop it, and
is consumed by the message that sends it. Three kinds of chip exist:

- **Files**, from the `+` menu, from the [files panel](/docs/app/use/panels#files),
  from a file's right-click menu, or from an `@` mention.
- **Terminal selections**, sent from the
  [terminal panel](/docs/app/use/panels#terminal). The chip names the shell and the
  number of lines.
- **Review comments**, made by selecting lines in the
  [diff panel](/docs/app/use/panels#diff). The chip names the file and the range.

Pictures ride with the message as pictures. Where the model cannot see images,
Hearthscale describes each one with a model that can and sends the description
in its place, marked as a description in the transcript — so a reply about the
pixels themselves needs a model that sees images.

## Regenerate, edit and fork {#branches}

Hover your own message and four controls appear: the branch pager, **Copy**,
**Edit** and **Regenerate**. None of them is offered while a turn is running.

**Edit** turns the message back into a text box. **Regenerate** asks for
another reply to the same message. Both rewind the conversation to the point
just before that message and continue from there; where later exchanges exist,
Hearthscale says so before it does it, and the branch pager — `‹ 2 / 3 ›`
above the message — brings the other branches back at any time.

Hover a reply instead and **Fork from here** starts a new conversation holding
everything up to that reply. The new one opens with a line reading **Forked
from** and the title of the conversation it came from; where that conversation
was deleted, the line reads "a deleted session".
