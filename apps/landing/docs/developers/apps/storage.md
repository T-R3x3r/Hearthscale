---
title: State and lifecycle
description: Keep app data in the right place, start promptly and stop cleanly.
---

An app keeps its data in places Hearthscale gives it. Each has one purpose; choose by who the data belongs to and how private it is.

| Data                               | Where                                   | Needs            |
| ---------------------------------- | --------------------------------------- | ---------------- |
| Small app-wide values              | `ctx.store`                             |                  |
| Values for one conversation        | `ctx.store.sessionGet` and `sessionSet` | `memory.session` |
| Passwords, keys and tokens         | `ctx.secrets`                           | `secrets`        |
| Files the app makes for itself     | The folder `ctx.app.dataDir`            |                  |
| Files the person works with        | A granted root                          | `roots`          |
| What a view shows while it is open | `client.storage` in the interface       |                  |

## Store app state

`ctx.store` holds JSON values for the app:

```javascript
await ctx.store.set('preferredFormat', 'markdown');
const format = (await ctx.store.get('preferredFormat')) ?? 'plain';
await ctx.store.delete('preferredFormat');
```

A key that was never set comes back as `null`. Avoid keeping a second copy of state the platform already owns, such as conversations or schedules.

## Store state for one conversation

For data that belongs to one conversation, declare `memory.session` and use the session ID of the current call:

```javascript
async execute(args, run) {
  await ctx.store.sessionSet(run.sessionId, 'outline', {
    title: 'Weekly summary',
    sections: ['Decisions', 'Next steps'],
  });
  const outline = await ctx.store.sessionGet(run.sessionId, 'outline');
  // …
}
```

Only the app's own conversations can be used. Do not keep one conversation's working state in an app-wide key that other conversations share.

## Store secrets

Declare `secrets` and use `ctx.secrets.set(name, value)` and `ctx.secrets.get(name)`. Values live in the operating system's keychain, and a name that was never set comes back as `undefined`. Keep secret values out of the manifest, the store, events, tool results and the log.

## Keep files

`ctx.app.dataDir` is the one folder the backend can write. Use it for caches, indexes and downloads the app makes for itself. Write files the person should see into a folder they granted, through a [root](/docs/developers/apps/permissions#ask-for-a-folder).

## Share state with the interface

The interface reads the same store through `client.storage.remote.get(key)` and `set(key, value)`. `client.storage.get` and `set` are local to the view and not shared with the backend; use them only for things like a scroll position.

For anything the backend computes, handle `client.call` with `ctx.call`, and push changes with `ctx.events.emit`. See [Build views and panels](/docs/developers/apps/ui#talk-to-the-backend).

## Start promptly

`activate(ctx)` has 5 seconds. Register tools, handlers and the agent there, then return. Start work that needs I/O or a person's answer in `ctx.onReady`, which runs after activation:

```javascript
module.exports = defineApp({
  async activate(ctx) {
    // Register tools and the agent here.
    ctx.onReady(async () => {
      const index = (await ctx.store.get('index')) ?? [];
      await ctx.log('info', 'Loaded ' + index.length + ' entries');
    });
  },
});
```

## Stop cleanly

When the app is disabled, updated or Hearthscale quits, the backend has 2 seconds. `ctx.signal` aborts, the handlers given to `ctx.onDispose` run, and then `deactivate()` if the app exports one. Stop timers, close files and end network requests there.

A tool call has its own `run.signal`, which aborts when that call is stopped.
