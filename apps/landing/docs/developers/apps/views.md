---
title: Views
description: Render a tool's result as a small interactive page inside any app's conversation.
---

A view renders a tool's result interactively: a message list, a chart, a picker, inline under the tool call in whichever app's conversation called the tool, or in the sidebar. Views follow the [MCP Apps](https://modelcontextprotocol.io/) specification and its `@modelcontextprotocol/ext-apps` library, adapted to the capability bus: the view calls its own app's offered tools, and nothing else.

Ordinary results need no view: text, JSON and assets show in the transcript on their own, and a result stays readable there whether or not its view loads.

## Declare a view

```json title="app.json"
"capabilities": {
  "views": [{ "id": "message-list", "title": "Messages", "entry": "views/message-list.js", "sizes": ["inline", "panel"] }]
},
"tools": [
  { "name": "search", "…": "…", "view": "message-list" }
]
```

`entry` is a JavaScript module under `views/`; `sizes` lists where the view may be shown: `inline` under the tool call, `panel` in the sidebar, `fullscreen` over the window. A tool names the view that renders its result with `view`; the tool's body can also answer `{ content, view }` to name it per call. A package with views needs an `environment`.

## Write the entry

The entry runs in a sandboxed frame on an origin of its own, with the design system's stylesheet and the MCP Apps library available by import:

```javascript title="views/message-list.js"
import { App, PostMessageTransport } from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'message-list', version: '1.0.0' }, {});

app.ontoolresult = (result) => {
  const hits = result.structuredContent?.items?.[0]?.hits ?? [];
  document.body.innerHTML = hits
    .map(
      (hit) =>
        `<div class="hs-setrow">${hit} <button class="hs-glassbtn" data-reply="${hit}">Reply</button></div>`,
    )
    .join('');
  for (const button of document.querySelectorAll('button[data-reply]')) {
    button.addEventListener('click', () =>
      app.sendMessage({
        role: 'user',
        content: [{ type: 'text', text: `Reply to "${button.dataset.reply}".` }],
      }),
    );
  }
};

await app.connect(new PostMessageTransport(window.parent, window.parent));
```

The tool's `json` parts arrive as `structuredContent.items`; its text and assets as `content`. Write the page with the `hs-*` classes so it wears the host's theme.

## What a view may do

| The view asks        | What happens                                                                                                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sendMessage`        | Text lands in the conversation's composer for the person to send; nothing is sent by itself.                                                                                                                                         |
| `callServerTool`     | Runs one of the view's app's offered tools, with the host app as the caller and the view on the chain. A tool that changes something or reaches out runs only from a click inside the view, and asks under Supervised like any tool. |
| `readResource`       | Reads an asset the conversation references, by its `hearthscale-asset://<id>` address.                                                                                                                                               |
| `openLink`           | Opens an `https:` address in the person's browser.                                                                                                                                                                                   |
| `requestDisplayMode` | Asks for the sidebar or full screen; the host grants a placement the view declares.                                                                                                                                                  |

A view holds no token and no session: it cannot list conversations, read the transcript, reach the network or touch another app. Its frame has no `allow-same-origin`, and its document loads only from the daemon.

## Where it shows

In a `chat` app, and in the standard chat an `own` app mounts, a view renders inline under the tool call, sized to what it asks for, and moves to the sidebar's panel when it asks for that placement. Reopening a conversation shows the view again from the recorded result, without running the tool again. A view whose entry cannot load shows the reason, and the result stays readable as text.
