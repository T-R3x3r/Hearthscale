---
title: State and lifecycle
description: Keep app data in the right scope and finish activation promptly.
---

The app host calls **activate(ctx)** when it starts your backend. Use activation to register tools, handlers and the agent, then return. Activation has a five-second deadline.

## Defer work that may take time

Use **ctx.onReady** for startup work that needs I/O or a person's response. Use a tool call for work requested by a conversation.

```javascript
module.exports = defineApp({
  activate(ctx) {
    ctx.onReady(async () => {
      await ctx.log('info', 'App ready');
    });
  },
});
```

The example uses the same **defineApp** import as the first-app guide.

## Store app state

**ctx.store** holds JSON values for the app:

```javascript
await ctx.store.set('preferredFormat', 'markdown');
const format = await ctx.store.get('preferredFormat');
await ctx.store.delete('preferredFormat');
```

A missing key returns **undefined**. Choose defaults only where the app's data model defines them. Avoid storing a second copy of state the platform already owns.

## Store session state

For data that belongs to one conversation, declare **memory.session** and use the current run's session ID:

```javascript
await ctx.store.sessionSet(run.sessionId, 'outline', {
  title: 'Weekly summary',
  sections: ['Decisions', 'Next steps'],
});
const outline = await ctx.store.sessionGet(run.sessionId, 'outline');
```

Do not store a conversation's private working state in an app-wide key shared by unrelated sessions.

## Store secrets

Declare **secrets** and use **ctx.secrets.get(name)** and **ctx.secrets.set(name, value)**. Keep secret values out of manifest files, ordinary app storage, UI events and tool output.

## Connect the UI to state

The UI has local storage and **client.storage.remote**, which accesses the same core-owned app store as **ctx.store**. A missing remote value is returned as **null** to the page.

Use **ctx.call** for backend operations and **ctx.events.emit** for updates the UI should hear. Keep values JSON-shaped and clean up listeners when a view is disposed.

## Stop cleanly

Use **ctx.signal** to notice app shutdown and a tool's **run.signal** for cancellation of that call. Use returned disposers and **ctx.onDispose** to release subscriptions, timers and other resources your app owns.
