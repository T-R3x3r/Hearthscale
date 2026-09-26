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

`entry` is a JavaScript module under `views/`; `sizes` lists where the view may be shown: `inline` under the tool call, `panel` in the sidebar, `fullscreen` over the conversation's window. `title` names the view's sidebar tab and its full-screen bar. A tool names the view that renders its result with `view`; the tool's body can also answer `{ content, view }` to name it per call. A package with views needs an `environment`.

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

The tool's `json` parts arrive as `structuredContent.items`; its text and assets as `content`.

## Wear the host's look

The view's document carries the person's scheme, theme, colourway and font from its first paint, and follows each change they make. Write the page with the `hs-*` classes and the design tokens, such as `var(--text)` and `var(--win)`, and it matches the window around it in light and dark mode.

The host context carries the same look in the MCP Apps form: `theme` is `light` or `dark`, `styles.variables` holds the standard variables, such as `--color-background-primary` and `--color-text-primary`, and `styles.css.fonts` holds the font faces. A view written for any MCP Apps host matches when it applies them:

```javascript
import {
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

const wear = (context) => {
  if (context.theme) applyDocumentTheme(context.theme);
  if (context.styles?.variables) applyHostStyleVariables(context.styles.variables);
  if (context.styles?.css?.fonts) applyHostFonts(context.styles.css.fonts);
};
app.onhostcontextchanged = wear;
await app.connect(new PostMessageTransport(window.parent, window.parent));
wear(app.getHostContext() ?? {});
```

A view that sets its own colours keeps them in both schemes, and may be unreadable in one of them.

## Placements

The host context names the view's own placement in `displayMode` (`inline`, `pip` for the sidebar, or `fullscreen`) and the placements it declares in `availableDisplayModes`. `requestDisplayMode` opens a second copy of the view in the placement it asks for; the copy that asked stays where it is and answers with its own placement. Show a control only in the placement it belongs to, such as an "Open in the sidebar" button only while `displayMode` is `inline`, and draw again in `onhostcontextchanged`.

Inline, the frame takes the height the view's document asks for, so a short result shows whole with no scroll bar.

## What a view may do

| The view asks        | What happens                                                                                                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sendMessage`        | Text lands in the conversation's composer for the person to send; nothing is sent by itself.                                                                                                                                         |
| `callServerTool`     | Runs one of the view's app's offered tools, with the host app as the caller and the view on the chain. A tool that changes something or reaches out runs only from a click inside the view, and asks under Supervised like any tool. |
| `readResource`       | Reads an asset the conversation references, by its `hearthscale-asset://<id>` address.                                                                                                                                               |
| `openLink`           | Opens an `https:` address in the person's browser.                                                                                                                                                                                   |
| `requestDisplayMode` | Asks for the sidebar or full screen; a placement the view declares opens a copy of the view there.                                                                                                                                   |

A view holds no token and no session: it cannot list conversations, read the transcript, reach the network or touch another app. Its frame has no `allow-same-origin`, and its document loads only from the daemon.

## Where it shows

In a `chat` app, and in the standard chat an `own` app mounts, a view renders inline under the tool call, sized to what it asks for. A copy opens in the sidebar's panel, as a tab named by the view's `title`, or over the conversation's window with a bar naming it and a close button, when the view asks for that placement. Reopening a conversation shows the view again from the recorded result, without running the tool again. A view whose entry cannot load shows the reason, and the result stays readable as text.
