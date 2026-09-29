---
title: Build a plugin
description: Offer tools, views, skills and panels to other apps.
---

A plugin uses the same folder and backend as an app. What makes it a plugin is its manifest: it has no `contributes.main`, so no window of its own, and it offers what it has under `capabilities`. The app whose agent calls it supplies the conversation and the model.

Use this for a reusable capability such as a document converter, a local index or a service integration.

## Turn the greeting example into a plugin

Start from the [first app](/docs/developers/start/first-app), in a folder named `greeting-tools`. Use this manifest:

```json title="app.json"
{
  "id": "greeting-tools",
  "name": "Greeting tools",
  "version": "0.1.0",
  "api": 4,
  "description": "Greeting tools for other apps.",
  "environment": { "kind": "process" },
  "tools": [
    {
      "name": "greet",
      "title": "Greet",
      "description": "Composes a greeting for a name.",
      "input": {
        "type": "object",
        "properties": { "name": { "type": "string", "description": "The name to greet." } },
        "required": ["name"]
      },
      "mutating": false,
      "outbound": false
    }
  ],
  "capabilities": { "tools": ["greet"] }
}
```

Keep `backend.js` as it was. The offered tool reaches other apps as `greeting-tools_greet`.

## Link it

In the plugin folder, run `hearthscale dev .` and answer the card. The plugin is enabled at once. It does not appear in the sidebar: find it under **Settings → Plugins**, where its page lists what it offers and the apps it is attached to.

:::figure{caption="A plugin's settings page: what it offers to other apps, and the apps it is attached to."}
![Settings, Plugins, Greeting tools: enabled, linked from a development build, agreed to offer its tool Greet to other apps, and attached to Ash and Hello Hearthscale.](/docs/images/dev-plugin-connector.jpg)
:::

## Call it from an app

An enabled plugin is attached to every app with an agent, and an app with an agent that is enabled later is attached to every enabled plugin. The person switches one attachment off under **Plugins** on the app's settings page. An attached app whose agent names `tool_search` and `tool_call` reaches the plugin; a call from an app it is not attached to is refused, in words the agent can pass on. In an Ash conversation, ask:

> Use tool_search to find a tool that composes a greeting, then call it through tool_call to greet Morgan.

Ash searches the bus, which answers the tool's definition, and calls `greeting-tools_greet`. The transcript shows the call under Ash's own tools; the plugin's backend runs it in its own environment.

:::figure{caption="Ash calling a plugin's offered tool."}
![An Ash conversation: the request, a search for a tool that composes a greeting, the Greet call of Greeting tools, then the reply Hello, Morgan!](/docs/images/dev-attach-connector.jpg)
:::

## Offer a panel

A plugin with a page (`ui.js`) may declare panels under `contributes.panels`. They show in the panel launcher of each app the plugin is attached to, under **From other apps**, with the panel's `icon` or the plugin's. The same switch that holds the tools back takes the panels out of that app's launcher.

## Lifecycle and consent

Disabling the plugin stops its offers at once: `tool_search` still lists its tools, marked "(not enabled)", and a call to one is refused in words the agent can pass on. An app that calls an offered tool gets the tool's answer only; it never gains the plugin's context, store or mounts.

A call runs under the calling app's permission level: a mutating or outbound tool asks under Supervised. Keep tool inputs, outputs and effects explicit, including any network requests the plugin makes, and declare those hosts in `environment.network`.

An app with a main view of its own may offer tools too. It stays an app, with one more capability; the person sees the offers on its settings page.
