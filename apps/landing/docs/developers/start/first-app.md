---
title: Build your first app
description: Create an app with a view in the rail, the chat Hearthscale draws in it, and one tool.
---

Build **Hello Hearthscale**: an app with a rail button, a view, an assistant and a greeting tool. Hearthscale draws the chat inside space reserved by your view.

First, [set up your environment](/docs/developers/start/setup). Hearthscale must run on a daemon you started with `hearthscale serve --dev`. Choose a chat model with tool calling, such as **Qwen3 4B** from Hearthscale Server.

## Create the app folder

Create `hello-hearthscale` outside Hearthscale's data folder:

```text
hello-hearthscale/
  app.json
  backend.js
  views/
    hello.js
```

## Write the manifest {#declare-the-app}

Save as `app.json`:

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

- `agent` defines the assistant, its model requirements and tools.
- `tools` declares `greet` and its input schema. With `mutating` and `outbound` false, it runs without approval.
- `surfaces` adds the view to the rail.
- `uses` allows the view to read the app's sessions.
- `environment` declares where the app runs.

See [the manifest reference](/docs/developers/apps/manifest) for all fields.

## Write the tool's function {#write-the-tools-body}

Save as `backend.js`. Each declared tool has an exported function:

```javascript title="backend.js"
export default {
  tools: {
    greet(input) {
      return 'Hello, ' + input.name + '!';
    },
  },
};
```

Hearthscale runs this file in its JavaScript engine. You don't start it yourself.

## Write the view

Save as `views/hello.js`:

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

let session;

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

Hearthscale loads the module in a sandboxed frame and supplies the MCP Apps library and [UI kit](/docs/developers/views/kit).

- `hearthscale/ui/slots` reserves space for the chat. With no `session`, it shows the tab's conversation; `session: null`, as the button sets it, starts a new one. `hearthscale/ui/slot-session` supplies the ID the chat shows, and a new conversation's after its first message.
- `hearthscale/sessions/list` reads this app's conversations, allowed by `uses: ["sessions"]`.
- The `hs-*` classes, Remix Icon and colour token follow the user's theme.

This view uses the kit's classes directly. For a larger view, write it in React with the kit's components, such as buttons, dialogs, menus, pickers and lists, and bundle it. See [Use React components](/docs/developers/views/kit#draw-with-react).

## Link the app to the desktop {#link-it-to-the-desktop}

From your app folder:

```sh
hearthscale dev .
```

Choose **Link it** on the **Link an app in development?** card in Hearthscale's window, or type `y` in the terminal. The first answer counts. Linking enables the app immediately. Leave the command running to rebuild on saves.

## Try the app {#try-it}

Click **Hello** in the rail, choose a model with tool calling and send:

> Use the greet tool to greet Morgan.

Open the tool call to see its arguments and **Hello, Morgan!** result.

:::figure{caption="The view's bar, the chat Hearthscale draws in the view's slot, and the tool call, opened."}
![The Hello view in a tile: the bar with 1 conversation and New conversation, the request, the Greet call opened with its result Hello, Morgan!, and the reply.](/docs/images/dev-first-app.jpg)
:::

## Change the code {#change-it}

Edit `backend.js` and save. The next message runs the new code. For view changes, close and reopen the tab.

**Ctrl+C** stops watching but leaves the app linked. A daemon started with `--dev` restores the link after restarting. Run `hearthscale dev .` to resume watching.

## If the app does not work {#if-it-does-not-work}

| What you see                                               | What to do                                                                                                                                             |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `no daemon is running on …`                                | Run `hearthscale serve --dev`, check that your shell uses the same `HEARTHSCALE_DATA_ROOT`, and run the command again.                                 |
| `the daemon was not started with --dev`                    | The command reached the daemon Hearthscale started. Quit Hearthscale from its tray icon and [start the daemon](/docs/developers/start/setup#start-it). |
| An error about `app.json`, and the command stops           | Fix the manifest field it names and run the command again.                                                                                             |
| The view stays empty                                       | The view's module failed. [Debug the view](/docs/developers/start/workflow#views) to read its error.                                                   |
| The view shows no count                                    | `uses` does not name `sessions`, so the extension call is refused.                                                                                     |
| The tool call fails with `Hello Hearthscale did not start` | The backend failed to activate, or a tool's function is missing. `hearthscale logs hello-hearthscale` shows the log.                                   |
| The reply never calls the tool                             | Choose a larger model that supports tool calling.                                                                                                      |

Next: [Develop and debug](/docs/developers/start/workflow) or [Build a view](/docs/developers/views).
