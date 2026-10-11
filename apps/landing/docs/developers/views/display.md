---
title: Choose where a view shows
description: Show a view in a tab, under a tool result or in a modal, name its tab, and keep its state.
---

A view shows in one of four places: in its app's rail tab, in a tab of a tile, under a tool result in a conversation, or in a modal over its tile. The host context's `displayMode` tells the view where it is: `inline` under a result, and `fullscreen` in a tab or a modal. A tab fills its tile as a full screen fills a window.

## Show a view in a tab {#views-in-tabs}

A view surface placed in the `rail` or a `tab` fills its tab, wherever it opens from: the rail, the launcher, a link, a file or another view. Only such a view reserves [slots](/docs/developers/views/slots) and has a [web page](/docs/developers/views/web). Its host context says `displayMode: "fullscreen"` and offers no other mode. A result's view that a quick action opens in a tab also fills the tab, but it has no slots and no web page.

When the view opens, Hearthscale gives it its tool input: `{}`, or a [file it opens](/docs/developers/apps/files). If the surface names a `tool`, Hearthscale calls that tool with the input as the view starts, and the result is the view's first tool result. That call has no click, so Hearthscale refuses a tool that changes something or reaches out, and the view receives the refusal as an error result. Give the surface a tool that only reads.

### Set the tab's title and icon {#tab}

A tab shows its surface's `title` and the app's icon, or the surface's `icon`. A view sets its tab's title and icon with `hearthscale/ui/set-tab`:

```javascript
await call('hearthscale/ui/set-tab', {
  title: 'Weekly report',
  icon: 'data:image/svg+xml;base64,…',
});
```

`title` takes up to 200 characters. `icon` takes a picture as a `data:image/…` address of up to 64 KiB. A field you leave out stays as it is, and `null` restores the tab's default. The tab keeps its name through a restart. A result's view names the tab it moves into.

## Show a tool result in a view {#result}

A tool's result can show in a view under the call, in the conversation of whichever app called the tool. Declare the view as a view [surface](/docs/developers/apps/surfaces) placed `inline`, and name it in the tool's `view`:

```json title="app.json"
"surfaces": [
  { "id": "message-list", "kind": "view", "title": "Messages", "entry": "views/message-list.js", "placements": ["inline", "modal"] }
],
"tools": [
  { "name": "search", "…": "…", "view": "message-list" }
]
```

- `entry` is a module under `views/`, built like any view.
- `inline` puts the view under the result. Add `modal`, `tab` or `rail` to let it move into a tab or over the chat.
- A view placed only `inline`, or `inline` and `modal`, keeps a [headless app](/docs/developers/extensions/headless) headless.

A tool function that returns `{ content, view }` names that same view. If it names another view, no view shows. A tool of your MCP server names its `ui://` view in the tool's `_meta.ui.resourceUri`, as MCP Apps does.

Plain results need no view: text, structured results and assets show in the conversation without one. A result stays readable there whether its view loads or not.

:::figure{caption="A result's view under its call, with the bar that names its app and offers to move it."}
![A Board conversation: the request to search the notes for "plan", the result's view under the call with the rows Garden plan and Quarterly plan, the bar with the app's name and its two presses, and the reply that lists the two notes.](/docs/images/dev-view-result.jpg)
:::

```javascript title="views/message-list.js"
import { App, PostMessageTransport } from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Messages', version: '1.0.0' }, {});

app.ontoolresult = (result) => {
  const hits = result.structuredContent?.hits;
  const rows = (Array.isArray(hits) ? hits : []).map((hit) => {
    const row = document.createElement('div');
    row.className = 'hs-setrow';
    row.textContent = String(hit);
    return row;
  });
  document.body.replaceChildren(...rows);
};

await app.connect(new PostMessageTransport(window.parent, window.parent));
```

Under the call, the frame starts 240 pixels high. Then it takes the height the view's document asks for, from 48 to 720 pixels, so a short result shows whole with no scroll bar.

- If a `ui://` view's `_meta.ui.prefersBorder` is `false`, the view draws with no plate and no ring.
- When the user opens the conversation again, the view shows again from the recorded result. The tool does not run again.
- If the view's entry cannot load, the frame shows the reason, and the result stays readable as text.

### Move a result's view into a tab or a modal {#move-it-into-a-tab-or-a-modal}

Over a result's view, Hearthscale draws a bar with your app's mark and name. If the surface is also placed in a `modal`, a `tab` or the `rail`, the bar has two buttons:

- **Open in a tab** moves the view into a tab beside the chat.
- **Open over the chat** moves it into a modal over its tile.

In the modal, **Back to the chat** and Escape bring it back. The same frame moves each time, so the view keeps its document and its state.

The view can ask for the same moves with `ui/request-display-mode`, the library's `requestDisplayMode`. `fullscreen` moves the view from under its result into a tab, and `inline` brings it back. If the view asks for a mode it may not take, the request returns the mode the view is in.

`availableDisplayModes` in the host context lists `inline`, and also `fullscreen` if the surface has such a placement. A `ui://` view takes both, unless its resource's `_meta["openai/ui"].availableDisplayModes` names fewer. Draw again in `onhostcontextchanged`.

The bar shows over a view under a result and in a modal. In a tab, closing the tab brings the view back. While `displayMode` is `fullscreen`, a view may also draw a control that requests `inline` to go back.

## Open a modal {#modal}

A view in a tab or under a result can open another view of its app in a modal over its tile, for a sheet, a form or a confirmation. Place that view surface in `modal`:

```json title="app.json"
"surfaces": [
  { "id": "notes", "kind": "view", "title": "Notes", "entry": "views/notes.js", "placements": ["rail"] },
  { "id": "delete", "kind": "view", "title": "Delete a note", "entry": "views/delete.js", "placements": ["modal"] }
]
```

```javascript
await call('hearthscale/ui/open-modal', { surface: 'delete', input: { note: id } });
```

`hearthscale/ui/open-modal` runs on a click inside the view. If the surface is not placed in `modal`, it fails with `<app name> places no view "<surface>" in a modal`.

The tile dims under the modal. The modal's view fills the tile on a clear plate, so the view draws its box itself. It receives `input` as its tool input, or `{}` if you give none, and Hearthscale calls the surface's `tool` with that input.

A tab holds one modal at a time, and a new one replaces it. The modal's view closes itself with `hearthscale/ui/close-modal`. Escape closes it too. Your app's requests draw above the modal. A modal's view reserves no slots and keeps no widget state.

## Keep a view's state {#state}

Hearthscale may unload a view that is out of sight:

- It keeps every tab in front loaded, and every tab a running turn drives.
- It keeps the other tabs loaded while they fit in a quarter of the computer's free memory.
- It unloads a tab that has been out of sight for 30 minutes, or that the memory needs, the one out of sight longest first.

An unloaded tab loads again when it comes to the front of its tile. Every tab loads again after a restart.

To come back where it was, a view saves a JSON value with `hearthscale/ui/set-widget-state`:

```javascript
await call('hearthscale/ui/set-widget-state', { state: { session, scroll: list.scrollTop } });
const kept = app.getHostContext()?.['hearthscale/widgetState'];
```

The value takes at most 65,536 characters (64 Ki) as JSON text, and it never reaches a model. When the view loads again, the host context holds it as `hearthscale/widgetState`, or `null` before the first save. It is the value saved before this document loaded: a later save does not change it. A tab's state goes with the tab, and a result view's state goes with its conversation.

### Use browser storage {#storage}

```javascript
localStorage.setItem('lastFilter', 'open');
```

A view runs on its app's origin, `hs-view://<app id>.view`, with that origin's browser storage: `localStorage`, IndexedDB and the rest. Every view of your app shares it, in a tab, in a modal or under a result. No other app reads it.

The storage lasts through reloads, restarts and the removal of your app, so a new install finds it again. It goes when the user deletes what your app left behind, under **Settings → Permissions**. It lives in the desktop app of the computer the view runs on. Keep what your backend or another computer needs in the app's [store](/docs/developers/apps/storage) instead.
