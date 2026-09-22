---
title: Build your first app
description: Create a two-file app with a greeting tool and try it in a conversation.
---

This guide builds **Hello Hearthscale**, an app with one tool. Hearthscale supplies its conversation, model picker and approval cards, so you do not need to build a frontend.

You need the development desktop running and the `hearthscale` command from [Set up your environment](/docs/developers/start/setup), and a chat model that takes tool definitions. **Qwen3 4B** from Hearthscale Server works well.

## Create the app folder

Create a folder named `hello-hearthscale` anywhere outside Hearthscale's own data folder. It needs two files:

```text
hello-hearthscale/
  app.json
  backend.js
```

## Declare the app

Save this as `app.json`:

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

The `model` block describes what the agent needs from a model, not a model the person must buy or download. The tool changes nothing and sends nothing out, so it needs no network or file access, and it runs without asking.

## Register the tool and agent

Save this as `backend.js`. The backend is CommonJS; the app host supplies `@hearthscale/app` at runtime, so there is nothing to install.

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

The manifest declares the tool's name and effects. Registration adds its argument schema and the code that runs. Do not run `backend.js` with Node yourself: it expects the app host.

## Link it to the desktop

In the app folder, run:

```sh
hearthscale dev .
```

The command copies the folder to a build folder in your temp directory and asks before it links that build into the running desktop. Type `y`:

```text
link C:\Users\you\AppData\Local\Temp\hearthscale-build-6ba4c09a
into http://127.0.0.1:59912? [y/N] y
linked hello-hearthscale from C:\Users\you\hello-hearthscale
watching for changes — Ctrl+C stops
```

A linked app is enabled at once. You are its author, so no enable card appears and you do not need to switch it on in Settings. Leave the command running: it rebuilds and links again whenever you save.

## Try it

**Hello** now appears in the sidebar. Hover over it, choose **+** to start a conversation, and pick a model that takes tool definitions. Send:

> Use the greet tool to greet Morgan.

The transcript shows the tool call. Open it to see the arguments and the result, **Hello, Morgan!**

:::figure{caption="The tool call, opened: the arguments the model sent and what the tool returned."}
![The Hello conversation: the request, Used 1 tool, the Greet call with arguments name Morgan and result Hello, Morgan!, and the reply.](/docs/images/dev-first-app.jpg)
:::

## Change it

Change the text the tool returns and save `backend.js`. The terminal prints `rebuilding` and then `linked` again. Your next message runs the new code.

**Ctrl+C** stops watching. The app stays linked until the desktop restarts; run `hearthscale dev .` again after a restart.

## If it does not work

| What you see                                              | What to do                                                                                                         |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `dev-link refused: the daemon was not started with --dev` | The command reached an installed Hearthscale. Quit it, including its tray icon, and start the development desktop. |
| `scratch daemon on …`, then `dev-link refused`            | No desktop was running. Start the development desktop first, then run the command again.                           |
| An error about `app.json`, and the command stops          | Fix the manifest field it names and run the command again.                                                         |
| The turn fails with `failed to start: …`                  | `activate` threw. The message names the error; `hearthscale logs hello-hearthscale` shows the log.                 |
| The reply never calls the tool                            | Choose a larger model that takes tool definitions.                                                                 |

Next: [develop and debug](/docs/developers/start/workflow), [the manifest](/docs/developers/apps/manifest), or [turn this into a plugin](/docs/developers/extensions/plugins).
