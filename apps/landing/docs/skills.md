---
title: Skills
description: What a skill is, where one comes from, how to add your own, and what the Skills page shows.
section: Extending
order: 90
---

A skill is a written instruction an agent can read when it needs it: how you
want a particular job done, in your words, in a file. It is not code and it is
not a tool. It is the thing you would otherwise have to explain again every
time.

Skills follow the published Agent Skills format: a folder with a `SKILL.md`
inside it, whose front matter carries a `name` and a `description`.

## How a skill reaches a model {#index}

Only the name and the description are put in front of the model, as a short
index at the top of the conversation, with a note saying where to read the
rest. The body of the skill arrives only when the model actually asks for it,
by reading the file — so a folder of long skills costs almost nothing until
one of them is needed.

Because reading is how a skill's body arrives, an app whose agent cannot read
files cannot use skills.

You can also point at one yourself: type `/` at the start of a line in the
composer, pick a skill, and Hearthscale writes `Use the <name> skill: ` for
you. That is a typing shortcut, not a second channel — the words go into your
message like any others.

## Where skills come from {#sources}

Two places:

- **Your own folder.** A `skills` folder in Hearthscale's data directory. Drop
  a skill folder in and it is found.
- **An app's folder.** An app may ship skills of its own, and they are
  available to that app.

Where two folders claim the same name, the first one found is kept and the
other is not used. Nothing is silently overwritten and nothing merges.

## The Skills page {#page}

**Settings → Skills** lists every skill on this computer. Each row shows its
name, its description, and where it came from — the app's id, or `user` for
one of yours. With none, the page reads "Nothing in your skills folder, and no
app ships one."

Opening a row gives its description and, under **Information**, a **Found in**
row reading "your own skills folder" or "the _&lt;app&gt;_ app's folder". Where two
folders claimed one name, a **Claimed twice** row names the other claimant and
says which copy is in use.

The page does not show a skill's body. A body is the model's to read, and no
surface here is given the handle it would read it with.
