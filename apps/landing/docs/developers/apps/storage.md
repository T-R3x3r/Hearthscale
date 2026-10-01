---
title: State and lifecycle
description: Keep app data in the right place, start promptly and stop cleanly.
---

An app keeps its data in places Hearthscale gives it. Each has one purpose; choose by who the data belongs to and how private it is.

| Data                                | Where                                        | Needs                              |
| ----------------------------------- | -------------------------------------------- | ---------------------------------- |
| Small app-wide values               | `ctx.store`                                  | `store`                            |
| Passwords, keys and tokens          | `ctx.secrets`                                | `secrets`                          |
| Sign-ins to the person's accounts   | `ctx.oauth`                                  | `oauth`                            |
| Pictures, documents and other blobs | `ctx.assets`                                 | `roots` to import or export a file |
| Files the backend keeps for itself  | The app's own folder, the `data` mount       |                                    |
| Files the person works with         | A mount the person granted, through `ctx.fs` | `roots`                            |
| What a page keeps between its loads | `client.storage.remote` in the page          |                                    |

## Store app state

With `store` in `uses`, `ctx.store` holds JSON values for the app:

```json title="app.json"
"uses": ["store"]
```

```javascript
await ctx.store.set('preferredFormat', 'markdown');
const format = (await ctx.store.get('preferredFormat')) ?? 'plain';
await ctx.store.delete('preferredFormat');
```

A key that was never set comes back as `null`. Avoid keeping a second copy of state the platform already owns, such as conversations.

The page reads the same store through `client.storage.remote.get(key)` and `set(key, value)`. The page reaches only keys of 1 to 128 letters, digits, `_`, `.`, `:` and `-`, so give such keys to the values both sides share. Keep nothing that must last in the page's own web storage, such as `localStorage`: the page's address changes each time Hearthscale starts, and that storage belongs to the address.

## Store secrets

Declare `secrets` and use `ctx.secrets.set(name, value)`, `ctx.secrets.get(name)` and `ctx.secrets.delete(name)`, for example when the person signs out. Values live in the operating system's keychain, and a name that was never set comes back as `null`. When the person removes your app, its secrets stay with its data, in case they install it again, until they delete what it left behind. Keep secret values out of the manifest, the store, events, tool results and the log. To sign the person in to a service with OAuth, use `ctx.oauth` instead, which keeps and refreshes the tokens for you; see [Sign in to a service](/docs/developers/apps/sign-in).

## Keep blobs as assets

`ctx.assets.put(bytes, mediaType, name?)` stores bytes and answers an id; `ctx.assets.get(id)` reads them back; `ctx.assets.import(path, mediaType)` copies a file out of a mount; `ctx.fs.export(asset, path)` writes one into a read-write mount. Both need `roots` in `uses`. An asset answered in a tool result belongs to that conversation and shows in the transcript. A file the app makes for the person goes into a mount they granted.

## The app's own folder {#data}

Every backend has a read-write mount `data` on the app's own folder in Hearthscale's data root. The backend runs in it: your code reads and writes it with Node's `fs`, by paths relative to its working folder, and the programs it runs with `ctx.exec.run` may write it; with `roots` in `uses`, `ctx.fs` works in it too. Keep files there that only the app needs, such as an index or a cache. The folder also holds `store.json`, where Hearthscale keeps `ctx.store`: leave that file to Hearthscale, since a `store.json` that does not parse makes every store call fail. When the person removes your app, the folder stays with its secrets until they delete what it left behind.

## Files the person granted

With `roots`, `ctx.fs.read`, `list`, `write` and `edit` work on paths inside a mount, `{ root: mount.handle, path }`. See [Roots](/docs/developers/apps/roots).

## Talk to the page

For anything the backend computes for its page, export `invoke` handlers and call them from the page with `client.invoke(method, params)`; with `events` in `uses`, push changes with `ctx.events.emit`. See [Build a page](/docs/developers/apps/ui#talk-to-the-backend).

## Start promptly

`activate(ctx)` has 5 seconds. Keep the context, read the store and return. Work that needs a person's answer belongs in a tool body or an `invoke` handler, not in activation.

```javascript
let ctx;

module.exports = {
  async activate(context) {
    ctx = context;
    const index = (await ctx.store.get('index')) ?? [];
    await ctx.log('info', 'Loaded ' + index.length + ' entries');
  },
  tools: {/* … */},
};
```

The backend starts the first time the app is needed, stops after a minute with no page open and no call in flight, and starts again on the next need. A backend whose `environment.lifetime` is `"service"` starts when the app is enabled and when Hearthscale starts, and keeps running. Keep what must survive in the store.

## Stop cleanly

Every time Hearthscale stops the backend, `ctx.signal` aborts, and then `deactivate()` runs if the app exports one: when the app is disabled, updated or removed, when a grant changes its mounts, when it has been idle for a minute, when it fails to activate, and when Hearthscale quits. Stop timers, close connections and end network requests there.

A tool call has its own `run.signal`, which aborts when that call is stopped.
