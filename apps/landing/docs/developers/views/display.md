---
title: View placement
description: Place a view in a tab, below a tool result or in a modal, and save its state.
---

A view can appear in its app's rail tab, another tab in a tile, below a tool result, or in a modal over its tile. The host context reports `displayMode: "inline"` below a result and `"fullscreen"` in a tab or modal. Here, `fullscreen` means filling the tile.

## Show a view in a tab {#views-in-tabs}

A view surface with a `rail` or `tab` placement fills its tab, whether opened from the rail, launcher, a link, a file or another view. Only these views can reserve [slots](/docs/developers/views/slots) and have a [web page](/docs/developers/views/web). Its host context says `displayMode: "fullscreen"` and offers no other mode. A result's view that a quick action opens in a tab also fills the tab, but it has no slots and no web page.

When the view opens, Hearthscale gives it its tool input: `{}`, or a [file it opens](/docs/developers/apps/files). If the surface names a `tool`, Hearthscale calls that tool with the input as the view starts, and the result is the view's first tool result. This startup call has no user activation. If the tool is mutating or outbound, Hearthscale rejects it and sends the error result to the view. Use a read-only tool that makes no outbound calls.

### Set the tab's title and icon {#tab}

A tab shows its surface's `title` and the app's icon, or the surface's `icon`. A view sets its tab's title and icon with `hearthscale/ui/set-tab`:

```javascript
await call('hearthscale/ui/set-tab', {
  title: 'Weekly report',
  icon: 'data:image/svg+xml;base64,…',
});
```

`title` accepts up to 200 UTF-16 code units. `icon` accepts an image as a `data:image/…` URL of up to 65,536 UTF-16 code units. A field you leave out stays as it is, and `null` restores the tab's default. The title and icon persist through restarts. A view below a result can also name the tab it moves into.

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
![A Board conversation: the request to search the notes for "plan", the result's view under the call with the rows Garden plan and Quarterly plan, the bar with the app's name and its two buttons, and the reply that lists the two notes.](/docs/images/dev-view-result.jpg)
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

Below a tool call, the frame starts at 240 pixels high. It then follows the document's requested height, clamped to 48–720 pixels, so short results fit without a scrollbar.

- If a `ui://` view's `_meta.ui.prefersBorder` is `false`, the view draws with no plate and no ring.
- When the user opens the conversation again, the view shows again from the recorded result. The tool does not run again.
- If the view's entry cannot load, the frame shows the reason, and the result stays readable as text.

### Move a result's view into a tab or a modal {#move-it-into-a-tab-or-a-modal}

Over a result's view, Hearthscale draws a bar with your app's mark and name. If the surface is also placed in a `modal`, a `tab` or the `rail`, the bar has two buttons:

- **Open in a tab** moves the view into a tab beside the chat.
- **Open over the chat** moves it into a modal over its tile.

In the modal, **Back to the chat** and Escape bring it back. The same frame moves each time, so the view keeps its document and its state. In a tab, a result's view has no slots and no web page.

The view can ask for the same moves with `ui/request-display-mode`, the library's `requestDisplayMode`. `fullscreen` moves the view from under its result into a tab, and `inline` brings it back. If the requested mode isn't available, the request returns the current mode.

`availableDisplayModes` in the host context lists `inline`, and also `fullscreen` if the surface has such a placement. A `ui://` view takes both, unless its resource's `_meta["openai/ui"].availableDisplayModes` names fewer. Update your UI in `onhostcontextchanged`.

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

The tile dims under the modal. The modal view fills a transparent layer over the tile, so your view must draw the dialog itself. It receives `input` as its tool input, or `{}` if you give none, and Hearthscale calls the surface's `tool` with that input.

A tab holds one modal at a time, and a new one replaces it. The modal's view closes itself with `hearthscale/ui/close-modal`. Escape closes it too. Your app's approval cards appear above the modal. A modal's view reserves no slots and keeps no widget state.

## Save a view's state {#state}

Hearthscale may unload a view in a background tab:

- Visible tabs and tabs used by a running turn stay loaded.
- Background tabs stay loaded within a budget of one quarter of the sum of free memory and the memory those tabs already occupy.
- Tabs unload after 30 minutes in the background, or when they exceed that memory budget. The tab hidden longest unloads first.

An unloaded tab reloads when selected. All tabs reload after a restart.

To restore your view after a reload, save a JSON value with `hearthscale/ui/set-widget-state`:

```javascript
await call('hearthscale/ui/set-widget-state', { state: { session, scroll: list.scrollTop } });
const kept = app.getHostContext()?.['hearthscale/widgetState'];
```

The serialized JSON may contain at most 65,536 UTF-16 code units (`JSON.stringify(state).length`). It is never sent to a model. When the view loads again, the host context holds it as `hearthscale/widgetState`, or `null` before the first save. The host context contains the value saved before this document loaded; later saves don't update it. A tab's state belongs to that tab, and a result view's state belongs to its conversation.

### Use browser storage {#storage}

```javascript
localStorage.setItem('lastFilter', 'open');
```

A view runs on its app's origin, `hs-view://<app id>.view`, with that origin's browser storage: `localStorage`, IndexedDB and the rest. Every view of your app shares it, in a tab, in a modal or under a result. No other app reads it.

Browser storage persists through reloads, restarts and app removal, so reinstalling the app restores access to it. It is removed when the user deletes the app's remaining data, under **Settings → Permissions**. It lives in the desktop app of the computer the view runs on. Keep what your backend or another computer needs in the app's [store](/docs/developers/apps/storage) instead.
