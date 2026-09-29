---
title: Build your first app
description: Create a two-file app with a greeting tool and try it in a conversation.
---

This guide builds **Hello Hearthscale**, an app with one tool. Hearthscale supplies its conversation, model picker and approval cards, so you do not need to build a page.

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
  "api": 4,
  "description": "A small assistant with a greeting tool.",
  "environment": { "kind": "process" },
  "agent": {
    "name": "Hello",
    "model": { "kind": "chat", "tools": true },
    "tools": ["greet"]
  },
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
  "contributes": {
    "main": { "kind": "chat", "title": "Hello" }
  }
}
```

The `model` block describes what the agent needs from a model, not a model the person must buy or download. The tool's `input` is the JSON Schema the model sees. The tool changes nothing and sends nothing out, so it runs without asking. `environment` says the backend runs as a process of its own; `agent.tools` names the tools the agent gets, and an agent gets no tool it does not name.

## Write the tool's body

Save this as `backend.js`. The backend is a CommonJS module that exports one body per declared tool; the body receives the input the model sent and answers text.

```javascript title="backend.js"
'use strict';

module.exports = {
  tools: {
    greet(input) {
      return 'Hello, ' + input.name + '!';
    },
  },
};
```

The manifest declares the tool's name, schema and effects. The backend adds the code that runs. Do not run `backend.js` with Node yourself: it expects the app host.

## Link it to the desktop

In the app folder, run:

```sh
hearthscale dev .
```

The command builds the folder into your temp directory and asks before it links that build into the running daemon. The question shows in the desktop window as a card, and in the terminal when no window answers first. Type `y`:

```text
Link C:\Users\you\AppData\Local\Temp\hearthscale-dev-8b6e4b68 as an app on this daemon? [y/N] y
linked hello-hearthscale@0.1.0+0 from C:\Users\you\AppData\Local\Temp\hearthscale-dev-8b6e4b68
watching C:\Users\you\hello-hearthscale; press Ctrl-C to stop
hello-hearthscale: enabled
```

A linked app is enabled at once: you are its author, so no enable card appears and you do not need to switch it on in Settings. Leave the command running: it rebuilds and links again whenever you save.

## Try it

**Hello** now appears in the sidebar. Hover over it, choose **+** to start a conversation, and pick a model that takes tool definitions. Send:

> Use the greet tool to greet Morgan.

The transcript shows the tool call. Open it to see the arguments and the result, **Hello, Morgan!**

:::figure{caption="The tool call, opened: the arguments the model sent and what the tool returned."}
![The Hello conversation: the request, the Greet call with the argument name Morgan and the result Hello, Morgan!, and the reply.](/docs/images/dev-first-app.jpg)
:::

## Change it

Change the text the tool returns and save `backend.js`. The terminal prints `rebuilt` and the app's state. Your next message runs the new code.

**Ctrl+C** stops watching. The app stays linked, and a daemon started with `--dev` links it again after a restart; run `hearthscale dev .` again to rebuild it on every change.

## If it does not work

| What you see                                               | What to do                                                                                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `no daemon is running on …`                                | No desktop was running. Start the development desktop first, then run the command again.                           |
| A refusal that names development links                     | The command reached an installed Hearthscale. Quit it, including its tray icon, and start the development desktop. |
| An error about `app.json`, and the command stops           | Fix the manifest field it names and run the command again.                                                         |
| The tool call fails with `Hello Hearthscale did not start` | The backend failed to activate or a tool body is missing. `hearthscale logs hello-hearthscale` shows the log.      |
| The reply never calls the tool                             | Choose a larger model that takes tool definitions.                                                                 |

Next: [develop and debug](/docs/developers/start/workflow), [the manifest](/docs/developers/apps/manifest), or [offer the tool to other apps](/docs/developers/apps/capabilities).
