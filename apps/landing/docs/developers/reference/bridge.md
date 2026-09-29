---
title: The realm bridge
description: The client an app's ui.js receives, and what a hosted view receives.
---

An app's page runs in its realm, a `<webview>` guest of the desktop window, and reaches Hearthscale through the client the default export of `ui.js` is called with. Every method is a message to the desktop, attributed to the guest and forwarded to the daemon on a token the page never sees. The type is `RealmClient`, exported by `@hearthscale/app`.

```typescript
import type { RealmClient } from '@hearthscale/app';

export default function activate(client: RealmClient) {
  client.view((element) => {
    element.textContent = 'Hello from ' + client.app.name;
  });
}
```

The realm builds the client from `window.hearthscale`, which the desktop puts into the page's document. That object also carries the calls of the [standard chat](/docs/developers/apps/ui#mount-the-standard-chat), which runs in the same document, and your page's code can reach all of it. The chat's calls read and post to your app's conversations, fork them, move their branch, and stop their programs and background commands. They read and write what the shell keeps for each chat, such as its draft, its shelf and its reading place, and they search the file names in your app's workspace or project folder. They also attach pictures and sounds, and open the file picker without the person's click. A web link opens only right after the person's own click or key press, as with `client.open({ url })`. What they send the daemon goes on the realm's token, which reaches only your app, and the chat's event stream also carries a few notices about the whole platform, such as a Marketplace install. Build on the client: the rest of `window.hearthscale` belongs to the standard chat and is not an API.

## Surfaces

| Member                                     | What it does                                                                                                                                                                                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `client.app`                               | `{ id, name, version }`.                                                                                                                                                                                                                                     |
| `client.view(renderer)`                    | Draws the `own` main view. Answers a function that unregisters it.                                                                                                                                                                                           |
| `client.panel(id, renderer)`               | Draws a panel declared in `contributes.panels`.                                                                                                                                                                                                              |
| `client.slot(listener)`                    | Hears the slot as it stands and each time the shell restates it.                                                                                                                                                                                             |
| `client.panels.open({ id, key?, title? })` | Opens a panel as a tab. A `many` panel opens once per key; an open key is focused.                                                                                                                                                                           |
| `client.panels.close({ id, key? })`        | Closes it.                                                                                                                                                                                                                                                   |
| `client.chat(element, options?)`           | Mounts the standard chat into an element; answers `{ open(session), dispose() }`. Options: `session`, `greeting`, `onSession`. It takes the files the person drops, pastes or picks; your page's code can reach the same calls, as the paragraph above says. |
| `client.asks.anchor(element)`              | Docks this app's cards on your own composer; answers a function that stops following it. The standard chat anchors itself.                                                                                                                                   |
| `client.asks.docked(listener)`             | Hears what waits on your anchored composer: `question`, `request` or `null`. Answers a function that stops listening.                                                                                                                                        |
| `client.asks.answer(text)`                 | Answers the docked question with the words the person typed in your composer.                                                                                                                                                                                |

A renderer is `(element, slot) => cleanup`. `slot` is `{ kind: 'main' | 'panel', id?, key?, session? }`; on the main view, `session` is the app's conversation selected in the sidebar, or `null`, and it opens in every mounted chat. The cleanup runs before the realm draws another surface.

## Backend and data

| Member                                                                                                | What it does                                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client.invoke(method, params?)`                                                                      | Calls a handler the backend exports under `invoke`. Rejects with its error message.                                                                                                                                                                                                   |
| `client.events(name, listener)`                                                                       | Hears the backend's `ctx.events.emit` events of a name, or all with `'*'`. Answers a stop function.                                                                                                                                                                                   |
| `client.sessions.list()`, `open(id)`, `create({ title?, message? })`, `send(id, text)`, `entries(id)` | This app's conversations.                                                                                                                                                                                                                                                             |
| `client.assets.get(id)`, `put(bytes, mediaType, name?)`, `release(id)`                                | Assets, on this app's own token.                                                                                                                                                                                                                                                      |
| `client.roots.list()`, `request(purpose, shape, mode)`                                                | The app's mounts; `request` opens the system's picker for a `folder` or a `file`, right after the person's own click or key press, and the pick becomes a `read` or `read-write` mount. `request` needs `roots` in `uses`. See [Ask from the page](/docs/developers/apps/roots#page). |
| `client.storage.remote.get(key)`, `set`                                                               | The app's store, shared with `ctx.store`.                                                                                                                                                                                                                                             |
| `client.models.complete(request, onDelta)`                                                            | One streaming completion; answers a function that cancels it.                                                                                                                                                                                                                         |
| `client.jobs.submit(kind, input)`, `get`, `cancel`, `watch(fn)`                                       | The app's jobs.                                                                                                                                                                                                                                                                       |
| `client.terminals.open`, `stream`, `write`, `resize`, `close`                                         | The person's own shell in a folder; the open and each line written follow the app's level. See [Open a terminal](/docs/developers/apps/ui#open-a-terminal).                                                                                                                           |

## Leaving the page

| Member                     | What it does                                                                                       |
| -------------------------- | -------------------------------------------------------------------------------------------------- |
| `client.open({ url })`     | Opens an `https` address in the person's browser, right after the person's own click or key press. |
| `client.open({ session })` | Opens a conversation of this app in the desktop, by its id; another app's is refused in words.     |

The page cannot navigate away or open windows of its own. See [what a page may load](/docs/developers/apps/ui#what-a-page-may-load).

## What a view receives

A [view](/docs/developers/apps/views) is not a realm: it runs in a sandboxed frame inside a host, with the MCP Apps `App` as its only bridge. Through it the view receives the tool's input and result, with the structured result as `structuredContent`, calls its own app's offered tools, reads the conversation's assets by `hearthscale-asset://<id>`, drafts a message into the composer, opens an `https` link, and asks for a display mode it declared. It holds no client and no token.
