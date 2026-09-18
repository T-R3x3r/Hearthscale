---
title: Apps and plugins
description: Choose the tools, permissions and panels each app can use.
---

An app is a workspace for a particular kind of work. It can provide an assistant, a main view, panels, tools or a combination of these. Ash is an app; Schedules is an app with its own interface.

A plugin publishes tools for other apps through a connector. It does not need a conversation list or main view of its own.

## Enable an app {#enable}

An app installed from the [Marketplace](/docs/marketplace) is enabled at once: its page showed every network destination, file access and capability it asks for before you pressed Install. An app that arrives another way — a folder you put in place, or one linked with `hearthscale dev` — waits on its settings page with an enable switch, and the same information to review before you turn it on.

If the app needs a model, Hearthscale checks its model requirements. Connect a suitable provider if it cannot find one.

:::figure{caption="Each app has a settings page for its model, state and access."}
![Ash’s settings page with its model, version, enabled state and declared access.](/docs/images/app-settings.jpg)
:::

## Configure it

The app's settings are where you manage its model choice, permission level, connectors and panel placements. The sections available depend on what the app provides.

Attach only the connectors relevant to that app's work. You can switch an attached connector off in a conversation without removing it from the computer.

## Disable an app

Switch the app off in Settings to stop it. Its published connector and declared schedules become unavailable. Disabling is different from deleting its conversations or stored data.

Use **Archive** on the app's settings page to restore or delete archived conversations.

## Build your own

Start with [Build your first app](/docs/developers/first-app) for a complete local example. See [Plugins](/docs/developers/plugins) if you want to contribute tools to existing apps.
