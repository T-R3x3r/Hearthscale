---
title: Build a plugin
description: Publish tools that another Hearthscale app can use.
---

A plugin uses the same folder and backend as an app. What makes it a plugin is its manifest: it publishes a connector and has neither an agent nor a main view.

Use this for a reusable capability such as a document converter, a local index or a service integration. The app that attaches the connector supplies the conversation and the model.

## Turn the greeting example into a plugin

Start from the [first app](/docs/developers/start/first-app), in a folder named `greeting-tools`. Use this manifest:

```json title="app.json"
{
  "id": "greeting-tools",
  "name": "Greeting tools",
  "version": "0.1.0",
  "api": 1,
  "description": "Greeting tools for other apps.",
  "disclosures": {
    "network": [],
    "pathsOutsideDataRoot": []
  },
  "publishes": { "connector": "greeting-tools" },
  "tools": [
    {
      "name": "greet",
      "title": "Greet",
      "description": "Compose a greeting for a name.",
      "mutating": false,
      "outbound": false
    }
  ]
}
```

Keep the tool registration in `backend.js` and remove the `ctx.agent` call:

```javascript title="backend.js"
'use strict';

const { defineApp, tool, p } = require('@hearthscale/app');

module.exports = defineApp({
  async activate(ctx) {
    await ctx.tools.register(
      tool({
        name: 'greet',
        title: 'Greet',
        description: 'Compose a greeting for a name.',
        mutating: false,
        outbound: false,
        parameters: p.object({ name: p.string('The name to greet.') }, ['name']),
        execute(args) {
          return 'Hello, ' + args.name + '!';
        },
      }),
    );
  },
});
```

The declared tools become the connector's tools. Other apps see each one under the connector's name, here `greeting-tools_greet`.

## Link it

In the plugin folder, run `hearthscale dev .` and type `y`. The plugin is enabled at once. It does not appear in the sidebar: find it under **Plugins** in Settings, and its connector under **Settings → Connectors**.

:::figure{caption="A published connector: the plugin that runs it, its tools and the apps that use it."}
![Settings, Connectors, greeting-tools: connected, published by the Greeting tools plugin, one accepted tool, used by Ash, with the greet tool listed.](/docs/images/dev-plugin-connector.jpg)
:::

## Attach it to an app

Open the settings page of the app that should use the tools, such as Ash, and choose **Attach a connector** under **Connectors**. Attaching is the person's own act, so it asks nothing.

:::figure{caption="Connectors attached to an app, each with its own switch."}
![The Connectors section of an app's settings: artifacts, schedules and greeting-tools, each with Detach and a switch.](/docs/images/dev-attach-connector.jpg)
:::

In a conversation of that app, ask it to use the greeting tool. The first call asks the person once whether the app may use the connector; the yes covers all its tools from then on.

## Lifecycle and permissions

Disabling the plugin stops its backend and takes the connector away from every app. An app that attaches the connector gets its tools only; it never gains the plugin's `ctx`.

Connector access is granted per app. Keep tool inputs, outputs and effects explicit, including any network requests the plugin makes, and declare those hosts in `disclosures.network`.

An app with its own agent or main view may also publish a connector. It stays an app, with one more capability; Schedules is an example.
