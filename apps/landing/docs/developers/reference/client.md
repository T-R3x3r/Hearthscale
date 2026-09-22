---
title: Interface API
description: The AppClient an app's ui.js receives.
---

The default export of `ui.js` receives an `AppClient`. It is the page's only way to reach its backend, its data and Hearthscale's window. The type is exported by `@hearthscale/app`; its source is `packages/app-sdk/src/client.ts`.

```typescript
import type { AppClient } from '@hearthscale/app';

export default function activate(client: AppClient) {
  client.view((element) => {
    element.textContent = 'Hello from ' + client.app.name;
  });
}
```

## Surfaces

| Member                                     | What it does                                                                                                                         |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `client.app`                               | `{ id, name, version }`.                                                                                                             |
| `client.view(renderer)`                    | Draws the `own` main view. Answers a function that unregisters it.                                                                   |
| `client.panel(id, renderer)`               | Draws a panel declared in `contributes.panels`.                                                                                      |
| `client.slot(listener)`                    | Hears the current slot at once, and again when it changes without a new surface: a panel opening beside the main view sets `beside`. |
| `client.panels.open({ id, key?, title? })` | Opens a panel as a tab in the app's window. A `many` panel opens once per key; an open key is focused.                               |
| `client.panels.close({ id, key? })`        | Closes it.                                                                                                                           |

A renderer is `(element, slot) => cleanup`. `slot` is `{ kind: 'main' | 'panel', id?, key?, beside? }`. The cleanup function runs before the web view draws another surface.

## Backend and data

| Member                                       | What it does                                                                                        |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `client.call(name, body?)`                   | Calls the backend's `ctx.call` handler and answers its value. Rejects with its error message.       |
| `client.events(type, listener)`              | Hears the backend's `ctx.events.emit` events of a type, or all with `'*'`. Answers a stop function. |
| `client.session(id).entries()`               | The entries of one of the app's own conversations.                                                  |
| `client.storage.remote.get(key)`             | A value from the app's store, shared with `ctx.store`. `null` when it was never set.                |
| `client.storage.remote.set(key, value)`      | Stores it.                                                                                          |
| `client.storage.get(key)`, `set(key, value)` | This web view's own storage, not shared with the backend. Synchronous.                              |

## Leaving the page

| Member                     | What it does                                                |
| -------------------------- | ----------------------------------------------------------- |
| `client.open({ url })`     | Opens an `http` or `https` address in the person's browser. |
| `client.open({ session })` | Opens a conversation in Hearthscale.                        |

The page cannot navigate away or open windows of its own. See [what a page may load](/docs/developers/apps/ui#what-a-page-may-load).
