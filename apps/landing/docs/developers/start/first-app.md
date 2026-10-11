---
title: Build your first app
description: Create an app with a view in the rail, the chat Hearthscale draws in it, and one tool.
---

Build **Hello Hearthscale**, an app with a rail button, a view, an assistant and a greeting tool. Your view reserves space for the chat; Hearthscale draws the transcript, composer, model picker and approval cards there.

You need the development desktop running and the `hearthscale` command from [Set up your environment](/docs/developers/start/setup). You also need a chat model that supports tool calling. **Qwen3 4B** from Hearthscale Server works well.

## Create the app folder

Create a folder named `hello-hearthscale` anywhere outside Hearthscale's data folder. It holds three files:

```text
hello-hearthscale/
  app.json
  backend.js
  views/
    hello.js
```

## Write the manifest {#declare-the-app}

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

The manifest describes your app before any of its code runs:

- `agent` defines the assistant. Its `model` block describes the model's required features without requiring the user to buy or download a particular model. `tools` lists the tools the agent can call. Hearthscale also adds `finish` for a declared `result` in a conversation started by an app or parent agent, and `memory` when the agent has a memory root.
- `tools` declares the `greet` tool. Its `input` is the JSON Schema the model sees. `mutating` and `outbound` say that the tool changes nothing and sends nothing out, so it runs without asking.
- `surfaces` declares the view. The placement `rail` gives the app a rail button.
- `uses` declares the platform APIs your app calls. `sessions` lets the view read the app's conversations.
- `environment` says where the app's code runs. It is required for a backend, packaged views, web surfaces or bundled MCP servers, and must be omitted otherwise.

## Write the tool's function {#write-the-tools-body}

Save this as `backend.js`. It exports one function for each declared tool. This function receives the model's input and returns a greeting as text.

```javascript title="backend.js"
export default {
  tools: {
    greet(input) {
      return 'Hello, ' + input.name + '!';
    },
  },
};
```

The manifest declares the tool's name, schema and effects. The backend adds the code that runs. Hearthscale runs the backend in its built-in JavaScript engine, not in Node, so do not run it yourself.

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

The view is an ES module. Hearthscale loads it into a separate document, inside a sandboxed frame. The view talks to Hearthscale only through the [MCP Apps](https://modelcontextprotocol.io/) library, `@modelcontextprotocol/ext-apps`. Every view in your package can import this library with nothing to install.

- `hearthscale/ui/slots` reserves a rectangle of the view for a part Hearthscale draws. Here the `chat` slot fills the view below the 48-pixel bar. With `session` set to `null`, the slot shows a new conversation. When the first message creates the conversation, Hearthscale sends `hearthscale/ui/slot-session` to the view, and the view uses that session ID for later calls.
- `hearthscale/sessions/list` returns the app's conversations. It is an [extension](/docs/developers/reference/bridge), and this call is allowed because `uses` includes `sessions`.
- `hs-button`, `hs-icon`, `ri-add-line` and `var(--mut)` come from the [UI kit](/docs/developers/views/kit). Hearthscale loads the kit into every view of your package, so the bar follows the user's theme in light and dark mode.

## Link the app to the desktop {#link-it-to-the-desktop}

In the app folder, run:

```sh
hearthscale dev .
```

The command builds your app in the temporary directory. The first time you link that path, the desktop shows **Link an app in development?**. Choose **Link it**, or type `y` in the terminal if no window has answered first:

```text
Link C:\Users\you\AppData\Local\Temp\hearthscale-dev-8b6e4b68 as an app on this daemon? [y/N] y
linked hello-hearthscale@0.1.0+0 from C:\Users\you\AppData\Local\Temp\hearthscale-dev-8b6e4b68
watching C:\Users\you\hello-hearthscale; press Ctrl-C to stop
hello-hearthscale: enabled
```

Development links enable the app immediately, without a separate enable card or a switch in Settings. Leave the command running to rebuild the linked app each time you save.

## Try the app {#try-it}

Click **Hello** in the rail. The view opens in the focused tile, with the conversation count in its bar and the chat below it. In the composer, choose a model that supports tool calling and send:

> Use the greet tool to greet Morgan.

The transcript shows the tool call. Open the call to see the arguments and the result, **Hello, Morgan!**. The view's bar now reads **1 conversation**.

:::figure{caption="The view's bar, the chat Hearthscale draws in the view's slot, and the tool call, opened."}
![The Hello view in a tile: the bar with 1 conversation and New conversation, the request, the Greet call opened with its result Hello, Morgan!, and the reply.](/docs/images/dev-first-app.jpg)
:::

## Change the code {#change-it}

Change the text the tool returns, and save `backend.js`. The terminal prints `rebuilt` and the app's state. Your next message runs the new code. A change to the view loads when the view opens again: close its tab and click the rail button.

**Ctrl+C** stops watching. The app stays linked, and a daemon started with `--dev` links it again after a restart. Run `hearthscale dev .` again to resume rebuilding on changes.

## If the app does not work {#if-it-does-not-work}

| What you see                                               | What to do                                                                                                             |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `no daemon is running on …`                                | Start the development desktop, check that your shell uses the same `HEARTHSCALE_DATA_ROOT`, and run the command again. |
| `the daemon was not started with --dev`                    | The command reached an installed Hearthscale. Quit it, including its tray icon, and start the development desktop.     |
| An error about `app.json`, and the command stops           | Fix the manifest field it names and run the command again.                                                             |
| The view stays empty                                       | The view's module failed. [Debug the view](/docs/developers/start/workflow#views) to read its error.                   |
| The view shows no count                                    | `uses` does not name `sessions`, so the extension call is refused.                                                     |
| The tool call fails with `Hello Hearthscale did not start` | The backend failed to activate, or a tool's function is missing. `hearthscale logs hello-hearthscale` shows the log.   |
| The reply never calls the tool                             | Choose a larger model that supports tool calling.                                                                      |

Next: [develop and debug](/docs/developers/start/workflow), [the manifest](/docs/developers/apps/manifest), or [build views](/docs/developers/views).
