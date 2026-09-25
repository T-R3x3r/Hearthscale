---
title: Build a plugin
description: Offer tools, views and skills that other apps' agents find and call.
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
  "api": 2,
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

In the plugin folder, run `hearthscale dev .` and answer the card. The plugin is enabled at once. It does not appear in the sidebar: find it under **Settings → Apps**, where its page lists what it offers.

:::figure{caption="A plugin's settings page: what it offers to other apps."}
![Settings, Apps, Greeting tools: enabled, offering the tool greet to other apps.](/docs/images/dev-plugin-connector.jpg)
:::

## Call it from an app

Any app whose agent names `tool_search`, `tool_describe` and `tool_call` reaches the plugin. In an Ash conversation, ask:

> Use tool_search to find a tool that composes a greeting, load it with tool_describe, then call it through tool_call to greet Morgan.

Ash searches the bus, loads the tool's schema, and calls `greeting-tools_greet`. The transcript shows the call under Ash's own tools; the plugin's backend runs it in its own environment.

:::figure{caption="Ash calling a plugin's offered tool."}
![An Ash conversation: tool_search, tool_describe, two searches of the workspace and greeting-tools_greet, then the reply Hello, Morgan!](/docs/images/dev-attach-connector.jpg)
:::

## Lifecycle and consent

Disabling the plugin takes its offers off the bus at once. An app that calls an offered tool gets the tool's answer only; it never gains the plugin's context, store or mounts.

A call runs under the calling app's permission level: a mutating or outbound tool asks under Supervised. Keep tool inputs, outputs and effects explicit, including any network requests the plugin makes, and declare those hosts in `environment.network`.

An app with a main view of its own may offer tools too. It stays an app, with one more capability; the person sees the offers on its settings page.
