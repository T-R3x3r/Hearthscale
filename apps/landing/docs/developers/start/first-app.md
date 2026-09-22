---
title: Build your first app
description: Create a two-file app with a greeting tool and a conversation UI.
---

This example adds **Hello Hearthscale**, an app with one tool. Hearthscale supplies its conversation, model picker and approval UI, so you do not need to build a frontend.

You need a Hearthscale source checkout with dependencies installed, its desktop app running, and a tool-capable chat model configured. Use the Node and pnpm versions expected by that checkout.

## Create the app folder

Create a folder named **hello-hearthscale** outside Hearthscale's runtime data directory. It needs two files:

```text
hello-hearthscale/
  app.json
  backend.js
```

## Declare the app

Save this as **app.json**. Its ID matches the folder name.

```json title="app.json"
{
  "id": "hello-hearthscale",
  "name": "Hello Hearthscale",
  "version": "0.1.0",
  "api": 1,
  "description": "A small assistant with a greeting tool.",
  "disclosures": {
    "network": [],
    "pathsOutsideDataRoot": []
  },
  "agent": {
    "name": "Hello",
    "model": { "kind": "chat", "tools": true, "vision": false }
  },
  "sessions": "many",
  "tools": [
    {
      "name": "greet",
      "title": "Greet",
      "description": "Compose a greeting for a name.",
      "mutating": false,
      "outbound": false
    }
  ],
  "contributes": {
    "main": { "title": "Hello", "kind": "core-session" }
  }
}
```

The model block describes capabilities, not a model the user must buy or download. This tool needs no network or file access.

## Register the tool and agent

Save this as **backend.js**. The backend is CommonJS; the app host supplies **@hearthscale/app** at runtime.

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

    await ctx.agent((agent) => {
      agent.prompt.layer(
        'role',
        'You are a friendly assistant. Use greet when asked to greet someone.',
        'static',
      );
      agent.tools.add('greet');
    });
  },
});
```

The manifest declares the tool's identity and effects. Registration adds its argument schema and implementation. **agent.tools.add** makes it available to this app's agent.

Do not run **backend.js** directly with Node: it expects the app host.

## Link it to your running desktop

From the Hearthscale repository root, run the source development command. Replace the example path with the app folder's actual absolute path; quote it if it contains spaces.

```sh title="From the Hearthscale repository"
pnpm --filter hearthp cli dev "/absolute/path/to/hello-hearthscale"
```

Read the target platform and folder printed by the command, then confirm the link. Leave the command running while developing; it watches the source and rebuilds on changes.

Keep the desktop running before starting this command. Without an existing platform, the command can create a scratch daemon whose app will not automatically appear in your desktop's platform.

## Enable and try it

Open **Settings → Apps → Hello Hearthscale**, enable the app and review its declared access. Choose a suitable model if prompted.

Open a new conversation in the app and send:

> Use the greet tool to greet Morgan.

The transcript should show the tool call and its result, **Hello, Morgan!**. Change the return text in **backend.js**, save, let the development command rebuild, then try a new turn.

Use **Ctrl+C** in the development terminal to stop watching. Disable the app in Settings when you finish working with it.

## If it does not appear

Check the terminal for a manifest or activation error. Confirm that the command linked to the platform used by the desktop. If the app appears but has no model, check **Settings → Providers** for an available tool-capable chat model.

Next: [manifest fields](/docs/developers/apps/manifest), [tool design](/docs/developers/apps/tools), or [turn this into a plugin](/docs/developers/extensions/plugins).
