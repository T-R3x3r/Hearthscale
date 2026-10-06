---
title: Build your first app
description: Create an app with a view in the rail, the chat Hearthscale draws in it, and one tool.
---

This guide builds **Hello Hearthscale**: an app with a button in the rail, a view of its own, an assistant, and one tool the assistant calls. The view leaves room for the chat, and Hearthscale draws the transcript, the composer, the model picker and the approval cards there, so you write no chat of your own.

You need the development desktop running and the `hearthscale` command from [Set up your environment](/docs/developers/start/setup), and a chat model that takes tool definitions. **Qwen3 4B** from Hearthscale Server works well.

## Create the app folder

Create a folder named `hello-hearthscale` anywhere outside Hearthscale's own data folder. It holds three files:

```text
hello-hearthscale/
  app.json
  backend.js
  views/
    hello.js
```

## Declare the app

Save this as `app.json`:

```json title="app.json"
{
  "id": "hello-hearthscale",
  "name": "Hello Hearthscale",
  "version": "0.1.0",
  "api": 6,
  "description": "A small assistant with a greeting tool.",
  "environment": { "kind": "process" },
  "uses": ["sessions"],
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
  "surfaces": [
    {
      "id": "hello",
      "kind": "view",
      "title": "Hello",
      "entry": "views/hello.js",
      "placements": ["rail"]
    }
  ]
}
```

Each part declares one thing the app does, before any of its code runs:

- `agent` is the assistant. Its `model` block says what it needs from a model, not a model the person must buy or download, and `tools` names the tools it gets. An agent gets no tool it does not name.
- `tools` declares the `greet` tool: its `input` is the JSON Schema the model sees, and `mutating` and `outbound` say that it changes nothing and sends nothing out, so it runs without asking.
- `surfaces` declares the view. The placement `rail` gives the app its button in the rail.
- `uses` names the parts of the platform the app calls. `sessions` lets the view read the app's own conversations.
- `environment` says where the app's code runs. Every app with a backend or a view needs one.

## Write the tool's body

Save this as `backend.js`. It exports one body for each declared tool; a body receives the input the model sent and answers text.

```javascript title="backend.js"
export default {
  tools: {
    greet(input) {
      return 'Hello, ' + input.name + '!';
    },
  },
};
```

The manifest declares the tool's name, schema and effects, and the backend adds the code that runs. The backend runs in Hearthscale's own JavaScript engine, not in Node, so do not run it yourself.

## Write the view

Save this as `views/hello.js`:

```javascript title="views/hello.js"
import {
  App,
  McpUiMessageResultSchema,
  PostMessageTransport,
} from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Hello', version: '0.1.0' }, {}, { autoResize: false });
const call = (method, params = {}) => app.request({ method, params }, McpUiMessageResultSchema);

document.body.innerHTML = `
  <header class="hello-bar">
    <span class="hello-count"></span>
    <button class="hs-button" data-variant="secondary" data-size="sm">
      <i class="hs-icon ri-add-line"></i>New conversation
    </button>
  </header>`;
const style = document.createElement('style');
style.textContent = `
  .hello-bar { display: flex; align-items: center; justify-content: space-between;
    height: 48px; padding: 0 16px; color: var(--mut); }`;
document.head.append(style);

let session = null;

function placeChat() {
  return call('hearthscale/ui/slots', {
    slots: [
      { id: 'chat', kind: 'chat', session, insets: { left: 0, top: 48, right: 0, bottom: 0 } },
    ],
  });
}

async function showCount() {
  const { sessions } = await call('hearthscale/sessions/list');
  document.querySelector('.hello-count').textContent =
    sessions.length === 1 ? '1 conversation' : `${sessions.length} conversations`;
}

document.querySelector('button').addEventListener('click', () => {
  session = null;
  placeChat();
});

app.fallbackNotificationHandler = async ({ method, params }) => {
  if (method === 'hearthscale/ui/slot-session' && params.id === 'chat') {
    session = params.session;
    await placeChat();
  }
  if (method === 'hearthscale/sessions/changed' || method === 'hearthscale/sessions/deleted') {
    await showCount();
  }
};

await app.connect(new PostMessageTransport(window.parent, window.parent));
await placeChat();
await showCount();
```

The view is an ES module that Hearthscale loads into a document of its own, inside a sandboxed frame. It talks to Hearthscale only through the [MCP Apps](https://modelcontextprotocol.io/) library, `@modelcontextprotocol/ext-apps`, which every view can import with nothing to install:

- `hearthscale/ui/slots` reserves a rectangle of the view for a part Hearthscale draws. The `chat` slot here fills the view below the 48-pixel bar. With `session` set to `null` it shows a new conversation, and when the first message creates it, Hearthscale tells the view with `hearthscale/ui/slot-session`, so the view names that conversation from then on.
- `hearthscale/sessions/list` answers the app's own conversations. It is an [extension](/docs/developers/reference/bridge), and it answers only because `uses` names `sessions`.
- `hs-button`, `hs-icon`, `ri-add-line` and `var(--mut)` come from the [UI kit](/docs/developers/views/kit), which Hearthscale loads into every view, so the bar wears the person's theme in light and dark mode.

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

**Hello** now has a button in the rail. Press it: the view opens in the focused tile, with the count in its bar and the chat under it. Pick a model that takes tool definitions in the composer, and send:

> Use the greet tool to greet Morgan.

The transcript shows the tool call. Open it to see the arguments and the result, **Hello, Morgan!**, and the view's bar now reads **1 conversation**.

:::figure{caption="The view's bar, the chat Hearthscale draws in the view's slot, and the tool call, opened."}
![The Hello view in a tile: the bar with 1 conversation and New conversation, the request, the Greet call with the argument name Morgan and the result Hello, Morgan!, and the reply.](/docs/images/dev-first-app.jpg)
:::

## Change it

Change the text the tool returns and save `backend.js`. The terminal prints `rebuilt` and the app's state. Your next message runs the new code. A change to the view loads when the view opens again: close its tab and press the rail button.

**Ctrl+C** stops watching. The app stays linked, and a daemon started with `--dev` links it again after a restart; run `hearthscale dev .` again to rebuild it on every change.

## If it does not work

| What you see                                               | What to do                                                                                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `no daemon is running on …`                                | No desktop was running. Start the development desktop first, then run the command again.                           |
| A refusal that names development links                     | The command reached an installed Hearthscale. Quit it, including its tray icon, and start the development desktop. |
| An error about `app.json`, and the command stops           | Fix the manifest field it names and run the command again.                                                         |
| The view stays empty                                       | Open the view's developer tools from its tab menu and read the error, or check the import names.                   |
| The view shows no count                                    | `uses` does not name `sessions`, so the extension call is refused.                                                 |
| The tool call fails with `Hello Hearthscale did not start` | The backend failed to activate or a tool body is missing. `hearthscale logs hello-hearthscale` shows the log.      |
| The reply never calls the tool                             | Choose a larger model that takes tool definitions.                                                                 |

Next: [develop and debug](/docs/developers/start/workflow), [the manifest](/docs/developers/apps/manifest), or [build views](/docs/developers/views).
