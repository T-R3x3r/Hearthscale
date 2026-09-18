---
title: Build a plugin
description: Publish tools that another Hearthscale app can use.
---

A plugin uses the app folder and backend contract. What makes it a plugin is its manifest: it publishes a connector and has neither an agent nor a main view.

Use this for a reusable capability such as a document converter, a local index or a service integration. The app that attaches the connector supplies the conversation and model.

## Turn the greeting example into a plugin

Start with the [first app's backend](/docs/developers/first-app). Keep the tool registration and remove the **ctx.agent** call. Use this manifest in a folder named **greeting-tools**:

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

The resulting **backend.js** is complete:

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

## Link and enable it

With the desktop running, use the source development command from the repository root:

```sh
pnpm --filter hearthp cli dev "/absolute/path/to/greeting-tools"
```

Confirm the development link. Open the plugin under **Settings → Plugins** and enable it. It will not add a conversation list to the sidebar.

## Attach the connector

Open Ash's settings and attach **greeting-tools** under Connectors. Review the required access and accepted tools. In Ash, ask it to use the greeting tool.

Use **Settings → Connectors → greeting-tools** to inspect the tools and the apps using them. A connector that exists but is not attached is unavailable to that app.

:::figure{caption="Published connectors appear here. Schedules is an example of an app that also shares tools."}
![A built-in published connector’s detail page listing its accepted tools and consuming app.](/docs/images/connector-tools.jpg)
:::

## Lifecycle and permissions

Disabling the plugin stops its backend and makes the published connector unavailable. Other apps do not gain the plugin's entire SDK context by attaching its tools.

Connector access is authorized per app. Keep tool inputs, outputs and effects explicit, including any network requests made by the plugin.

An app with its own agent or main view may also publish a connector; it remains an app with an additional capability.
