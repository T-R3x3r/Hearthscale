---
title: Store data and run the backend
description: Choose where your app keeps its data, start the backend quickly and stop it cleanly.
---

Use Hearthscale's storage APIs according to who owns the data and whether it contains secrets. The backend and views share app data, while credentials stay in the system keychain.

| Data                                | Where                                      | Needs in `uses`                    |
| ----------------------------------- | ------------------------------------------ | ---------------------------------- |
| Small app-wide values               | `ctx.store`                                | `store`                            |
| Passwords, keys and tokens          | `ctx.secrets`                              | `secrets`                          |
| Sign-ins to the user's accounts     | `ctx.oauth`                                | `oauth`                            |
| Pictures, documents and other blobs | `ctx.assets`                               | `roots` to import or export a file |
| Files the backend keeps for itself  | The app's data folder, the `data` mount    |                                    |
| Files the user works with           | A mount the user granted, through `ctx.fs` | `roots`                            |
| What a view keeps for its next load | `hearthscale/ui/set-widget-state`          |                                    |

## Store app-wide values {#store-app-state}

```json title="app.json"
"uses": ["store"]
```

```javascript
await ctx.store.set('preferredFormat', 'markdown');
const format = (await ctx.store.get('preferredFormat')) ?? 'plain';
await ctx.store.delete('preferredFormat');
```

`ctx.store` holds JSON values for the app. A key that was never set returns `null`. Hearthscale writes changes one after another, so it keeps every change that the backend and the views make at the same time. Do not keep a second copy of data that Hearthscale already keeps, such as conversations.

The app's views read and write the same values with `hearthscale/store/get`, `set` and `delete`, which `store` in `uses` also gives them.

- A view reaches only keys of 1 to 128 ASCII letters, digits, `_`, `.`, `:` and `-`. Use such keys for the values that both sides share. Any other key is refused with `the key is one to 128 plain characters`.
- One `set` from a view accepts at most 2 MiB for the serialized HTTP request body, including the `{ "value": … }` wrapper. A larger one stores nothing and is refused with an error such as `the value is not stored: one write takes at most 2.0 MiB as JSON, and this one takes 2.4 MiB`.

A view also has [browser storage](/docs/developers/views/display#storage), which your app's views share on this computer only. Keep a view's place, such as its scroll position or its open item, with [widget state](/docs/developers/views/display#state).

## Store secrets

Declare `secrets` in `uses`, then use `ctx.secrets.set(name, value)`, `ctx.secrets.get(name)` and `ctx.secrets.delete(name)`. Delete a secret, for example, when the user signs out.

```javascript
await ctx.secrets.set('API_KEY', key);
```

- The values are in the operating system's keychain.
- A name that was never set returns `null`.
- When the user removes your app, its secrets stay with its data, in case they install it again. They stay until the user deletes what the app left behind, under **Left behind** on the Permissions page of Settings.

Keep secret values out of the manifest, the store, events, tool results and the log. To sign the user in to a service with OAuth, use `ctx.oauth` instead, which keeps and refreshes the tokens for you; see [Sign in to a service](/docs/developers/apps/sign-in).

## Store pictures and documents as assets {#keep-blobs-as-assets}

- `ctx.assets.put(bytes, mediaType, name?)` stores bytes and returns an id.
- `ctx.assets.get(id)` reads them back.
- `ctx.assets.import(path, mediaType)` copies a file from a mount into the assets.
- `ctx.fs.export(asset, path)` writes an asset into a read-write mount. In a tool's function, the tool must be declared `mutating`.

`import` and `export` need `roots` in `uses`. When a tool runs in a conversation, assets returned in its result belong to that conversation and appear in the transcript. Put a file your app makes for the user into a mount they granted.

## Keep files in the app's data folder {#data}

Every backend has a read-write mount, `data`, on the app's folder in Hearthscale's data root. Keep files there that only the app needs, such as an index or a cache.

- With `roots` in `uses`, `ctx.fs` reads and writes it.
- A program the backend runs with `ctx.exec.run` runs in the mount you pass as its working folder, and can write `data` and every other read-write mount. `ctx.exec` needs `exec` in `uses`, and in a tool's function, the tool must be declared `mutating`.
- The app's bundled MCP servers see the folder as their home folder, `/home`.

The folder also holds `store.json`, where Hearthscale keeps `ctx.store`. Do not edit that file: if `store.json` does not parse, every store call fails. When the user removes your app, the folder stays with its secrets until they delete what the app left behind.

## Work with files the user granted {#files-the-person-granted}

With `roots` in `uses`, `ctx.fs.read`, `list`, `write` and `edit` work on paths inside a mount, `{ root: mount.handle, path }`. `write` and `edit` need a read-write mount. In a tool's function, the tool must be declared `mutating`. See [Access folders and files](/docs/developers/apps/roots).

## Send data to the views {#talk-to-the-views}

A view calls the backend through its tools. For anything the backend computes only for its views, declare a tool with `"visibility": ["app"]`, and the view calls it with `tools/call`; see [Call a tool](/docs/developers/views#tools).

With `events` in `uses`, the backend sends changes with `ctx.events.emit`, and each view of the app gets them as `hearthscale/events/event`. An event with `durable: true` and a `session` does not go to the views: Hearthscale adds it to that conversation as an entry instead.

The views and the backend also share the [store](#store-app-state).

## Start the backend quickly {#start-promptly}

`activate(ctx)` has 5 seconds. Keep the context, read the store and return. Put work that needs the user's answer in a tool's function, not in activation.

```javascript
let ctx;

module.exports = {
  async activate(context) {
    ctx = context;
    const index = await ctx.store.get('index');
    const entries = Array.isArray(index) ? index : [];
    await ctx.log('info', 'Loaded ' + entries.length + ' entries');
  },
  tools: {/* … */},
};
```

Hearthscale starts the backend the first time the app is needed. It stops the backend after a minute with no running call, and starts it again when it is next needed. Keep what must survive a stop in the store.

A backend whose `environment.lifetime` is `"service"` starts when the app is enabled and when Hearthscale starts, and keeps running. If it stops, for example after a crash or a change of its mounts, the next request starts it again. Hearthscale also starts enabled services when it reconciles app changes.

## Stop cleanly {#stop-cleanly}

Each time Hearthscale stops the backend, `ctx.signal` aborts, and then `deactivate()` runs if the app exports one. Hearthscale stops the backend:

- when the app is disabled, updated or removed;
- when a grant changes its mounts;
- when a backend without the `service` lifetime has been idle for a minute;
- when it fails to activate;
- when Hearthscale quits.

In `deactivate()`, stop timers, close connections and end network requests. It has two seconds before the backend ends.

Each tool call also has `run.signal`, which aborts when that call is stopped.
