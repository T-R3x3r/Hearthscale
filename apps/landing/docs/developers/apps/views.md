---
title: Views
description: Render a tool's result as a small interactive page inside any app's conversation.
---

A view renders a tool's result interactively: a message list, a chart, a picker, inline under the tool call in whichever app's conversation called the tool, in the right panel, or over the conversation. Views follow the [MCP Apps](https://modelcontextprotocol.io/) specification and its `@modelcontextprotocol/ext-apps` library, adapted to the capability bus: the view calls its own app's offered tools, and the tools its app keeps for its own views.

Ordinary results need no view: text, structured results and assets show in the transcript on their own, and a result stays readable there whether or not its view loads.

## Declare a view

```json title="app.json"
"capabilities": {
  "views": [{ "id": "message-list", "title": "Messages", "entry": "views/message-list.js", "sizes": ["inline", "fullscreen"] }]
},
"tools": [
  { "name": "search", "…": "…", "view": "message-list" }
]
```

`entry` is a JavaScript module under `views/`; `sizes` lists where the view may show: `inline` under the tool call, and `fullscreen`, which lets it move into a tab of its own or a modal over its tile. The view always renders inline under the tool call first, under a bar that names your app; when the view declares `fullscreen`, the bar's presses move it into a tab or a modal and back. `title` names the view's frame, and its tab until the view names the tab with `hearthscale/ui/set-tab`. A tool names the view that renders its results with `view`. A body that answers `{ content, view }` names that same view; an answer that names another view shows none. A package with views needs an `environment`.

## Write the entry

The entry runs in a sandboxed frame on an origin of its own, with the design system's stylesheet and the MCP Apps library available by import:

```javascript title="views/message-list.js"
import { App, PostMessageTransport } from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'message-list', version: '1.0.0' }, {});

app.ontoolresult = (result) => {
  const hits = result.structuredContent?.hits ?? [];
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

The tool's [structured result](/docs/developers/apps/tools#answer-a-useful-result) arrives as `structuredContent`; its text and assets as `content`.

## Wear the host's look

Hearthscale builds the view's document around your entry: `<html class="hs-shell hs-view">` with the design system's stylesheet, and the person's scheme, theme, colourway and font from its first paint. It follows each change they make. A view gets the theme in one of two ways.

With the design system: write the page with the `hs-*` classes and the design tokens, such as `var(--text)` and `var(--win)`, and it matches the window around it in light and dark mode. The class names are listed in `packages/ui/CLASSES.md` of your checkout.

With the MCP Apps standard: the host context carries the same look in the SDK's form: `theme` is `light` or `dark`, `styles.variables` holds the standard variables, such as `--color-background-primary` and `--color-text-primary`, and `styles.css.fonts` holds the font faces. A view written for any MCP Apps host matches when it applies them:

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

## Display modes

The host context names the view's own mode in `displayMode`: `inline` under its tool call, or `fullscreen` in a tab or a modal. `availableDisplayModes` lists `inline`, and `fullscreen` when `sizes` declares it. `requestDisplayMode` with `fullscreen` moves this same view into a tab beside the chat, and `inline` brings it back under its call; the view keeps its document and its state through each move. Under the call and in a modal, the host's bar offers the person these moves, so a view draws no button of its own there; in a tab, closing the tab brings the view back, and a view may offer its own way back while `displayMode` is `fullscreen`. Draw again in `onhostcontextchanged`.

Inline, the frame starts 240 pixels high and then takes the height the view's document asks for, from 48 to 720 pixels, so a short result shows whole with no scroll bar.

## What a view may do

| The view asks        | What happens                                                                                                                                                                                                                                                                                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sendMessage`        | Text lands in the conversation's composer for the person to send; nothing is sent by itself.                                                                                                                                                                                                                                                           |
| `callServerTool`     | Runs one of the view's app's offered tools, or one its manifest declares with `"visibility": ["app"]`, which no agent sees, with the host app as the caller and the view on the chain. A tool that changes something or reaches out runs only from a click inside the view; a view that fills its tab runs an `app` tool on that click at every level. |
| `readResource`       | Reads an asset the conversation references, by its `hearthscale-asset://<id>` address.                                                                                                                                                                                                                                                                 |
| `openLink`           | Opens an `https:` address in the person's browser.                                                                                                                                                                                                                                                                                                     |
| `requestDisplayMode` | Asks for the right panel or full screen; a mode the view declares opens a copy of the view there.                                                                                                                                                                                                                                                      |

A view holds no token and no session: it cannot list conversations, read the transcript, reach the network or touch another app. Its frame has no `allow-same-origin`, and its document loads only from the daemon. A view whose app declares `camera` or `microphone` in `permissions` runs on an origin of its app's own, because the browser engine opens no device for an opaque origin; that origin is shared by the app's views and no other app.

## A click that changes something

A click inside the view is the person's own act once the turn that drew the view has ended. Then at **Full access** and **Auto** the tool it calls runs; at **Supervised** the person is asked with a card. The card names the act by the tool's `title` from the manifest, and quotes the label your view sends with the call, so name the control the person pressed:

```javascript
await app.callServerTool({
  name: 'send',
  arguments: { to: 'Morgan', text: 'Thanks!' },
  _meta: { 'hearthscale/label': 'Send thanks' },
});
```

The card then shows "The button said: Send thanks". The label is your view's own words, so the card never shows it as the act itself.

While the turn that drew the view still runs, a click is decided like any call of that turn: at **Auto** a tool that changes something goes to the review, and at **Supervised** the card shows no label. See [the permission levels](/docs/developers/apps/permissions#levels).

## Where it shows

In a `chat` app, and in the standard chat an `own` app mounts, a view renders inline under the tool call, sized to what it asks for, from 48 to 720 pixels high. A copy opens as a tab of the right panel, named by the view's `title`, or over the conversation's window with a bar naming it and a close button, when the view asks for that mode. Reopening a conversation shows the view again from the recorded result, without running the tool again. A view whose entry cannot load shows the reason, and the result stays readable as text.
