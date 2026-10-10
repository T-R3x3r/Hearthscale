---
title: Where a view shows
description: Views in tabs and under results, display modes, modals, the tab's name, and the state a view keeps.
---

A view shows in one of four places: filling its app's rail tab or a tab of a tile, under a tool result in a transcript, or in a modal over its tile. Where it is, the host context's `displayMode` tells it: `inline` under a result, and `fullscreen` in a tab or a modal, as a tab fills its tile the way a full screen fills a window.

## Views in tabs

A view surface placed in the `rail` or a `tab` fills its tab, wherever it opens from: the rail, the launcher, a link, a file or another view. Only such a view reserves [slots](/docs/developers/views/slots) and has a [web page](/docs/developers/views/web). Its host context says `displayMode: "fullscreen"` and offers no other mode. A result's view that a quick action opens in a tab fills it too, with neither.

When the view opens, Hearthscale gives it its tool input, `{}`, or a [file it opens](/docs/developers/apps/files). When the surface names a `tool`, Hearthscale calls it with that input as the view starts, and its result is the view's first tool result. That call comes with no click, so a tool that changes something or reaches out is refused then, and the view receives the refusal as an error result; give the surface a tool that only reads.

### Name the tab {#tab}

A tab is named by its surface's `title` and the app's icon, or the surface's `icon`. A view names its own tab with `hearthscale/ui/set-tab`:

```javascript
await call('hearthscale/ui/set-tab', {
  title: 'Weekly report',
  icon: 'data:image/svg+xml;base64,…',
});
```

`title` takes up to 200 characters, and `icon` a picture as a `data:image/…` address of up to 64 KiB. A field you leave out stays as it is, and `null` gives back the tab's own. The tab keeps its name through a restart. A result's view names the tab it moves into.

## Views under a result {#result}

A tool's result can render in a view under the call, in whichever app's conversation called the tool. Declare the view as a view [surface](/docs/developers/apps/surfaces) placed `inline`, and name it in the tool's `view`:

```json title="app.json"
"surfaces": [
  { "id": "message-list", "kind": "view", "title": "Messages", "entry": "views/message-list.js", "placements": ["inline", "modal"] }
],
"tools": [
  { "name": "search", "…": "…", "view": "message-list" }
]
```

`entry` is a module under `views/`, built as any view is. `inline` puts the view under the result, and `modal`, `tab` or `rail` beside it lets it move into a tab or over the chat. A view placed only `inline`, or also in a `modal`, keeps a [headless app](/docs/developers/extensions/headless) headless. A body that answers `{ content, view }` names that same view; an answer that names another view shows none. A tool of your MCP server names its `ui://` view in its own `_meta.ui.resourceUri`, as MCP Apps does. Ordinary results need no view: text, structured results and assets show in the transcript on their own, and a result stays readable there whether or not its view loads.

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

Under the call, the frame starts 240 pixels high and then takes the height the view's document asks for, from 48 to 720 pixels, so a short result shows whole with no scroll bar. A `ui://` view whose `_meta.ui.prefersBorder` is `false` draws with no plate and no ring. Reopening a conversation shows the view again from the recorded result, without running the tool again. A view whose entry cannot load shows the reason, and the result stays readable as text.

### Move it into a tab or a modal

Over a result's view, Hearthscale draws a bar with your app's mark and name. When the surface is placed in a `modal`, a `tab` or the `rail` beside `inline`, the bar offers **Open in a tab**, which moves the view into a tab beside the chat, and **Open over the chat**, which moves it into a modal over its tile; in the modal, **Back to the chat** and Escape bring it back. The view keeps its document and its state through each move, because the same frame moves.

The view can ask for the same moves with `ui/request-display-mode`, the library's `requestDisplayMode`: `fullscreen` moves it from under its result into a tab, and `inline` brings it back. A mode the view may not take answers the mode it is in. `availableDisplayModes` in the host context lists `inline`, and `fullscreen` when the surface has such a placement. A `ui://` view takes both, unless its resource's `_meta["openai/ui"].availableDisplayModes` names fewer. Draw again in `onhostcontextchanged`. The bar shows over a view in a modal and under a result; in a tab, closing the tab brings the view back, and a view may offer its own way back while `displayMode` is `fullscreen`.

## Modals {#modal}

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

`hearthscale/ui/open-modal` runs on a click inside the view. The tile dims under the modal, and the modal's view fills the tile on a clear plate and draws its own box. It receives `input` as its tool input, `{}` when you give none, and the surface's `tool` is called with it. One modal shows per tile: another replaces it. The modal's view closes itself with `hearthscale/ui/close-modal`, and Escape closes it too. Your app's requests draw above the modal. A modal's view reserves no slots and keeps no widget state.

## Keep a view's state {#state}

A view that is out of sight may be unloaded: Hearthscale keeps every tab in front live, keeps the others warm while they fit a quarter of the computer's free memory, and unloads a tab that has been out of sight for 30 minutes or that the memory needs, the one out of sight longest first. An unloaded tab loads again when it comes to the front of its tile, and every tab loads again after a restart.

To come back where it was, a view keeps a JSON value with `hearthscale/ui/set-widget-state`:

```javascript
await call('hearthscale/ui/set-widget-state', { state: { session, scroll: list.scrollTop } });
const kept = app.getHostContext()?.['hearthscale/widgetState'];
```

The value takes at most 64 KiB as JSON text, and never reaches a model. The host context gives it back as `hearthscale/widgetState` when the view loads again, or `null` before the first save; it is the value saved before this document loaded, and a later save does not change it. A tab's state goes with the tab, and a result view's state with its conversation.

### Browser storage {#storage}

A view runs on its app's origin, `hs-view://<app id>.view`, with the browser storage of that origin: `localStorage`, IndexedDB and the rest. Every view of your app shares it, in a tab, in a modal or under a result, and no other app reads it. It lasts through reloads, restarts and the removal of your app, so a new install finds it again, and goes when the person deletes what your app left behind, under **Settings → Permissions**. It lives in the desktop app of the computer the view runs on, so keep what your backend or another computer needs in the app's [store](/docs/developers/apps/storage) instead.

```javascript
localStorage.setItem('lastFilter', 'open');
```
