---
title: Welcome to Hearthscale
description: Local AI for people who know nothing about AI. You install one app; it runs a model on your own computer, keeps every conversation there, and works offline wherever the task allows.
---

![Hearthscale, with a conversation open](/shots/chat.png)

Hearthscale is local AI for people who know nothing about AI. You do not pick
models, quantizations or context sizes. You install one app and it works. The
promise is the best experience your own hardware can give, fully private, and
offline wherever the task allows.

::::cards{cols="4"}
:::card{title="Install" href="/docs/app/start/install" icon="download-2-line"}
Windows and Linux, the first run, and where everything is written.
:::
:::card{title="Conversations" href="/docs/app/use/conversations" icon="chat-3-line"}
Sessions, the composer, and what a turn shows while it works.
:::
:::card{title="Apps" href="/docs/app/use/apps" icon="apps-2-line"}
What an app is, what it can ask for, and where it runs.
:::
:::card{title="Permissions" href="/docs/app/settings/permissions" icon="shield-check-line"}
Cards, levels and the sandbox on each platform.
:::
::::

## What runs on your computer

Everything. The model runs on your own machine, every conversation is kept
there, and nothing you write is sent anywhere unless a task needs a page or a
service on the network. The client shows you what it is doing while it
works, and asks before it changes anything that is yours.

Around the chat sits a platform of apps. An app is a separate program inside
Hearthscale, with its own sessions, its own tools and its own panels, bound to
the others only by the runtime and the design system. Ash, the chat app, is
one of them.

:::callout{type="idea" title="Nothing to configure"}
A first run looks at the machine, downloads the set of models it can carry,
and starts working. [Models](/docs/app/extend/models) is where the choices
live if you want them.
:::

## Where to start

These pages describe the client as it ships. Each one is also available as
plain markdown at its own address with `.md` appended, for example
[/docs/app/settings/keyboard.md](/docs/app/settings/keyboard.md).

Start here:

- [Install](/docs/app/start/install): how Hearthscale installs on each platform, and the versioned package for a machine that cannot run the installer.
- [Account](/docs/app/start/account): what an account is for, what nothing needs one for, and how a second computer is linked.
- [Conversations](/docs/app/use/conversations): the session, the composer, and everything a turn shows.

Then, when you want more:

- [Marketplace](/docs/marketplace): apps, connectors and themes, and what an install grants.
- [Hearthscale Server](/docs/server): one machine serving every computer you own.
- [Command line](/docs/cli): the `hearthscale` command that ships with the app.
