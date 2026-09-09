---
title: Panels
description: The dock beside the conversation — the browser, the files tree, the diff viewer and the terminal — and the sidebar on the other side.
section: Everyday use
order: 40
---

A panel is a tab in the dock on the right of the window. Each conversation has
its own dock: the tabs you open, their order and their width are remembered
and come back the next time you open that conversation, and the next time you
start Hearthscale.

## Opening one {#dock}

The button right of the model chip opens and closes the dock; its shortcut is
`Ctrl+.` (`⌃.` on macOS). With nothing open yet, the dock shows the launcher —
one row per panel the app offers, with the shortcut beside it where the panel
has one. An app that offers none says so: "This app offers no panels."

The core panels are **Browser**, **Files**, **Diff** and **Terminal**. An app
may add panels of its own, and an app may place one of its panels inside
another app; a placement is a permission, listed and revocable under
**Panels** on the app's settings page.

In the tab strip, `+` returns to the launcher, the arrows button widens the
dock to the whole window, and `×` closes a tab. A dot on a tab means the agent
is driving it. Drag the edge of the dock to resize it.

## The sidebar {#sidebar}

The sidebar on the left holds the apps, their projects and their
conversations, and the **Plugin Marketplace** button at the foot. `Ctrl+B`
(`⌃B`) collapses it to a rail of app marks and opens it again.

## Browser {#browser}

The browser panel is a real Chromium tab inside the window. `Ctrl+T` (`⌃T`)
opens a new one.

The address bar rests as the site's name and becomes a field when you point at
it or click it. Enter goes there; a word with no dot in it becomes a Google
search; Escape restores what was there. The mark left of the address opens the
site information, which says whether the connection is encrypted.

The `⋯` menu holds **Find in page**, **Print…**, a zoom control, **Open in
your browser** and **New tab**. **Open in your browser** hands the current
page to the browser you normally use.

The agent drives this panel through the browser plugin: it reads the page as a
list of numbered elements and acts on them in front of you, signed in as you,
in the tab you are watching. Where a page needs a person — a login wall, a
challenge — it hands the tab back and asks you to finish.

## Files {#files}

`Ctrl+P` (`⌃P`) opens the files panel: a preview on the left and the tree of
the conversation's workspace on the right. The path across the top is
clickable segment by segment, and clicking past the end of it lets you type a
path.

Above a shown file are two buttons: **Add to chat**, which attaches it to the
composer, and **Open with the system app**, which hands it to the program your
computer uses for that kind of file. Right-clicking a file in the tree offers
**Add to chat** too.

PDFs, images, audio, video and HTML are shown as themselves; everything else
that is text is shown as text; anything else names its kind and its size and
offers to open it in the system app.

A file Hearthscale may not read says why rather than failing quietly — "This
path holds credentials or another program's secrets." or "This file is outside
every folder you have granted." — and points at the card in the conversation
that would grant it.

## Diff {#diff}

The diff panel reads the changes in a git repository you have already granted:
the working tree, what is staged, or the difference against another branch.
The toolbar picks the repository and the scope, and a turn that changed files
inside one of those repositories opens the panel on exactly that turn's files
when you click its summary line.

Files are shown one under the other, with the old and the new line numbers,
`+N −M` per file, sticky headers, and collapsible files. The bands between
hunks say how many unmodified lines they hide and open in place when you click
them. Selecting lines offers **Comment**: the comment becomes a chip on the
composer and rides your next message, quoting the lines it was made on.

What git does not report, the panel does not show. A file that was created and
never added to the repository is in none of the three scopes, because it is in
none of git's own answers.

Empty states say what to do: "No repository here yet. Attach a folder that is
a git repository to read its changes." and "Nothing has changed here yet." A
patch too large to read is shown as far as the viewer goes, and says how many
files that is.

**`git` is yours, exactly as it is in any coding tool.** Hearthscale does not
ship it, install it, or wrap an installer around it. A computer with no `git`
on its PATH gets one named error in the panel — `git is not on this computer’s
PATH. Install git to read a repository.` — and installing git is your step,
not something the product does for you.

## Terminal {#terminal}

The terminal panel is your own shell, in the window. Open it from the launcher
or with `` Ctrl+` `` (`` ⌃` ``); pressing the shortcut again returns to the
terminal the conversation already has rather than starting a second one.

The first time an app opens a terminal in a folder, Hearthscale asks, and the
card is plain about what it is granting:

> A terminal here runs your own shell with your full permissions, outside any
> sandbox. It starts in this folder and can move anywhere on this computer.

That is one card per app and folder, ever. After it, nothing about the
terminal asks and nothing about it is reviewed: what you type is yours.
Granted folders are listed under **Terminals** on the
[Permissions](/docs/permissions/) page and can be revoked there.

The shell is `powershell.exe` on Windows and your `$SHELL` on macOS and Linux.
The tab is named after the shell and the folder it is in, so you can see which
is which. On Windows this is worth knowing: the agent's own commands run under
Git Bash, while this panel is PowerShell, so a command the model wrote is not
always a command you can paste here unchanged.

Copy is `Ctrl+Shift+C` and paste is `Ctrl+V`, because `Ctrl+C` is always the
shell's interrupt. The right-click menu holds **Copy**, **Paste** and **Send
selection to the composer**; the last one puts the selected lines on the
composer as a chip, and they ride your next message. A link a program printed
opens in the browser you normally use, not in the browser panel.

Closing the tab ends the shell. A shell that ended on its own says so — "This
shell exited (code 1)." — and offers **Restart**; a shell that was still
running when Hearthscale last closed says that instead.
