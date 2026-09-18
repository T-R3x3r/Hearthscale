---
title: Apps
description: What an app is, how one is installed and enabled, the facts you agree to when you enable it, and what an app's own settings page holds.
---

An app is a separate program inside Hearthscale. It has its own folder, its
own conversations, its own tools, its own memory and skills, and its own
panels; it is bound to the other apps only by the runtime it sits in and the
design system it draws with. Ash, the chat app, is one of them, and it arrives
the way any other app does — from the [Marketplace](/docs/marketplace), down
the path every author uses.

A **plugin** is an app with no agent and no main view of its own: it publishes
tools for other apps to use rather than a place to talk. The browser is a
plugin. Plugins have their own group in settings and never appear in the
sidebar. They are described on the [Connectors](/docs/app/extend/connectors#plugins)
page.

## Installing one {#install}

Open the Marketplace — the button at the foot of the sidebar, or the
**Marketplace** row in settings — pick an entry and press Install. Nothing is
ever installed on your behalf: an update to an app you already have is offered
and waits for you, because a new version can ask for more than the old one
did.

Installing puts the app's folder in place. It does not switch the app on, and
it grants the app nothing. As the rule goes: a folder that appears is found,
not installed. The consent is the next step.

## Enabling one {#enable}

An app that is present but not enabled shows one thing on its settings page: a
list headed **Would allow**, and a button reading **Enable** with the app's
name. The list is the whole of what you are agreeing to, stated as facts the
core computed from the app's own manifest, one line each:

- `Talks to the network: <host>`
- `Reads files under: <path>`
- `Runs programs on this computer`
- `Keeps its own secrets in the system keychain`
- `Reads and continues its own sessions`
- `Runs on a schedule`, `Checks in on idle sessions`, `Sends notifications`
- `Attaches the <name> connector when it is installed`
- `Runs on <what kind of model it needs>`
- `Tool "<name>" changes things` or `sends data out`

Press Enable and the list is headed **Agreed to** from then on. Enabling mints
one read permission for each folder the app disclosed, records the facts you
agreed to word for word, and creates the app's own folder under your home
directory where the app keeps projects.

If a later version of the app asks for more than you agreed to, the app stops
and says so — "This app asks for more than you approved:" — with the new lines
listed and one button to accept them. It does not run in the meantime.

## Its introduction {#introduction}

An app may carry an introduction: a few cards that say what it is for, each
with a picture, a title, a line under it, and either a short list or something
to press — a model to download, for instance. They open once, on their own,
after you first enable the app, and again when a new version of the app brings
a new introduction. Closing the cards before the last one records nothing, so
they are offered again next time.

They are never in the way of anything: the cards are a window over the product,
**Back** and the dots walk through them, and the mark at the top right, Escape
and a click outside all close them. **Show introduction** on the app's own
settings page opens them again whenever you want, and that row is drawn only
for an app that has one.

## The app's settings page {#page}

Every installed app has a page of its own in settings, under **Apps** or
**Plugins**. It holds, in order:

- **Model** — which model this app's agent runs on. **Automatic** lets
  Hearthscale pick the best card on this machine that meets what the app asked
  for; see [Models](/docs/app/extend/models#requirement).
- **Information** — the description, the kind, the version, the state, which
  sandbox it runs in, and the disclosure list above.
- **Show introduction** — the app's own cards again, for an app that has
  them.
- **Permissions** — this app's [permission level](/docs/app/settings/permissions#level)
  and every folder, website, connector, terminal and panel it holds, each with
  **Revoke**.
- **Connectors** — which [connectors](/docs/app/extend/connectors) are attached, with
  **Detach** and a switch each, and the ones the app recommends.
- **Panels** — which other apps may show a panel inside this one.
- **Archive** — the conversations you archived, with **Restore** and
  **Delete**.
- **Conversations** — how many there are and how much disk they use.

## Projects and folders {#projects}

An app that declares projects gets a folder under your home directory named
after it, and each project inside it is a folder holding that project's
conversations. That is the folder the app works in by default; anything
outside it is a folder you granted, and you can see every one of them on the
[Permissions](/docs/app/settings/permissions) page.

## Disabling and removing {#remove}

The switch in the page header turns the app off without touching anything it
holds; it leaves the sidebar and its timers, if it keeps any, stop. Turning
the switch on again leads to the card that enables it, so what the app would
be allowed is read before it runs. **Revoke every permission of this app**
drops its grants and leaves the app in place; the
next connector call and the next folder it needs will ask again. **Delete
every session of this app** removes its conversations.

**Remove** deletes the app's folder. What it leaves behind is stated plainly:
"Its folder goes. Your conversations with it, what you allowed it and its own
data stay, and the next step offers to clear them." Those leftovers are then
listed under **Left behind** on the Permissions page, with one button to clear
each. An app that ships with Hearthscale has no Remove, because it would be
put back at the next start.
