---
title: Apps and plugins
description: Choose the tools, permissions and panels each app can use.
---

An app is a workspace for a particular kind of work. It can provide an assistant, a main view, panels, tools or a combination of these. Ash is an app; an app from the Marketplace may draw a page of its own instead of a conversation.

A plugin offers tools, views, skills or panels to other apps. It has no conversation list or main view of its own, and it shows under **Plugins** in Settings.

## Enable an app {#enable}

Review the requested access on an app's [Marketplace](/docs/marketplace) page before choosing **Install**. Marketplace installation enables the app.

For an app added as a local folder or linked during development, open its settings page and use the enable switch. Review its network destinations, file access and capabilities before enabling it.

If the app needs a model, Hearthscale checks its model requirements. Connect a suitable provider if it cannot find one.

:::figure{caption="Each app has a settings page for its model, state and access."}
![Ash’s settings page with its model, version, enabled state and declared access.](/docs/images/app-settings.jpg)
:::

## Configure it

The app's settings are where you manage its model choice, permission level, connectors and plugins. The sections available depend on what the app provides.

Attach only the connectors relevant to that app's work. You can switch an attached connector off in a conversation without removing it from the computer.

A plugin is attached to every app with an assistant when you enable it. To keep a plugin away from one app, switch it off under **Plugins** on that app's settings page: its tools leave that app's assistant and its panels leave that app's panel launcher.

## Disable an app

Switch the app off in Settings to stop it. What it offered to other apps becomes unavailable at once. Disabling is different from deleting its conversations or stored data.

Use **Archive** on the app's settings page to restore or delete archived conversations.

## Build your own

Start with [Build your first app](/docs/developers/start/first-app) for a complete local example. See [Plugins](/docs/developers/extensions/plugins) if you want to offer tools to existing apps.
