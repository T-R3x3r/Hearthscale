---
title: Store data and run the backend
description: Choose where your app keeps its data, start the backend quickly and stop it cleanly.
---

Choose storage by data ownership and sensitivity. App data is shared with
views; credentials stay in the system keychain.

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

The store holds JSON; missing keys return `null`. Backend and view writes
are serialized. Every write reads and writes the whole store again, so keep
settings and small state in it, not many records. Avoid duplicating platform
data such as conversations.

Views use `hearthscale/store/get`, `set` and `delete` with the same namespace.
Shared keys must be 1–128 ASCII letters, digits, `_`, `.`, `:` or `-`.
View writes have a 2 MiB serialized request limit, including the value wrapper.
Oversized writes store nothing.

Use [browser storage](/docs/developers/views/display#storage) for local view
data and [widget state](/docs/developers/views/display#state) for a tab's position.

## Store secrets

Declare `secrets` for `ctx.secrets.get`, `set` and `delete`:

```javascript
await ctx.secrets.set('API_KEY', key);
```

Missing names return `null`. Secrets survive uninstall until the user deletes
the app's **Left behind** data in Permissions. Never copy secrets into the
manifest, store, events, results or logs. Use [OAuth](/docs/developers/apps/sign-in)
for service sign-ins and automatic token refresh.

## Store pictures and documents as assets {#keep-blobs-as-assets}

`ctx.assets.put(bytes, mediaType, name?)` returns an ID; `get(id)` retrieves it.
`import(path, mediaType)` copies from a mount, and `ctx.fs.export(asset, path)`
writes to a read-write mount. Import/export require `roots`; exporting inside
a tool also requires `mutating`.

Returned assets belong to the calling conversation and appear in its transcript.
Save user-facing files in a folder the user granted.

## Keep files in the app's data folder {#data}

Every backend has a read-write `data` mount for indexes, caches and app files.
`ctx.fs` requires `roots`; programs require `exec` and a mutating tool when
called from one. Bundled servers see this folder as `/home`.

Do not edit its `store.json`; use `ctx.store`. Invalid JSON breaks store calls.
The folder survives uninstall until retained data is deleted.

## Work with files the user granted {#files-the-person-granted}

Use `ctx.fs` with `{ root: mount.handle, path }`. Writes need read-write
mounts and mutating tools. See [Files and folders](/docs/developers/apps/roots).

## Send data to the views {#talk-to-the-views}

Views call backend tools through `tools/call`; use `visibility: ["app"]` for
UI-only operations. The store is shared by both sides.

Declare `events` to emit changes with `ctx.events.emit`. Views receive
`hearthscale/events/event`, except durable events with a session, which become
conversation entries instead.

## Start the backend quickly {#start-promptly}

`activate(ctx)` has five seconds. Save the context, read state and return.
Put work requiring user input in tools.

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

Backends start on demand and stop after a minute without active calls.
Service backends start on enablement and daemon startup. Keep persistent
state in storage; see [Services](/docs/developers/apps/environment#services).

## Stop cleanly {#stop-cleanly}

`ctx.signal` aborts before `deactivate()`, which has two seconds to stop timers,
close connections and cancel requests. Stops occur on disablement, updates,
removal, mount changes, idle timeout, activation failure and daemon shutdown.
Each tool also has a separate `run.signal` for stopping its call.
