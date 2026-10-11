---
title: View placement
description: Place a view in a tab, below a tool result or in a modal, and save its state.
---

Views can fill tabs, appear below tool results or open in modals. Host context
reports `displayMode: "inline"` below results and `"fullscreen"` in tabs and
modals. Here, fullscreen means the tile.

## Show a view in a tab {#views-in-tabs}

Declare `rail` or `tab` placement. These surfaces can reserve
[slots](/docs/developers/views/slots) and host [web pages](/docs/developers/views/web).
Result views opened by quick actions cannot do either.

At startup, the view receives `{}` or its [opened file](/docs/developers/apps/files)
as tool input. A declared surface `tool` is called with that input. It must
be read-only and make no outbound calls; startup has no user activation.

### Set the tab's title and icon {#tab}

```javascript
await call('hearthscale/ui/set-tab', {
  title: 'Weekly report',
  icon: 'data:image/svg+xml;base64,…',
});
```

Limits are 200 UTF-16 code units for `title` and 65,536 for a `data:image/…`
icon. Omitted fields stay unchanged; `null` restores the surface's title or
icon. Values persist across restarts. Result views can name their future tab.

## Show a tool result in a view {#result}

Declare an `inline` surface and name it in the tool's `view`:

```json title="app.json"
"surfaces": [
  { "id": "message-list", "kind": "view", "title": "Messages", "entry": "views/message-list.js", "placements": ["inline", "modal"] }
],
"tools": [
  { "name": "search", "…": "…", "view": "message-list" }
]
```

The tool's returned `{ content, view }` must name the same view. MCP tools use
`_meta.ui.resourceUri` for `ui://` views. Plain text and assets need no view
and stay readable if a view fails to load.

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

Result frames start at 240 pixels high and follow requested height within
48–720 pixels. `_meta.ui.prefersBorder: false` removes the plate and border
from a `ui://` view. Reopening a conversation restores its recorded result
without rerunning the tool.

### Move a result's view into a tab or a modal {#move-it-into-a-tab-or-a-modal}

Add `modal`, `tab` or `rail` placement to offer **Open in a tab** and **Open
over the chat**. The same frame moves, keeping its document and state.
**Back to the chat**, Escape in a modal, or closing the tab returns it inline.
Moved result views have no slots or web page.

`ui/request-display-mode` requests `fullscreen` for a tab or `inline` to
return. Unsupported requests return the current mode. Read available modes
from host context and handle changes in `onhostcontextchanged`.

`ui://` views offer both modes unless their
`_meta['openai/ui'].availableDisplayModes` restricts them. Surfaces placed
only `inline` and `modal` keep an app [headless](/docs/developers/extensions/headless).

## Open a modal {#modal}

Declare the target surface with `modal` placement, then call on a user click:

```javascript
await call('hearthscale/ui/open-modal', { surface: 'delete', input: { note: id } });
```

The view receives `input` (default `{}`), and its surface tool is called with
it. Draw the dialog yourself on the transparent layer above the dimmed tile.
A new modal replaces the tab's existing one.

Call `hearthscale/ui/close-modal` to close it, or let the user press Escape.
Modals have no slots or widget state. Approval cards always appear above them.

## Save a view's state {#state}

Visible tabs and tabs used by a running turn stay loaded. Background tabs
unload after 30 minutes or when they exceed a quarter of free memory plus
memory already occupied by background tabs. The oldest hidden tab unloads
first. Selecting a tab reloads it; restarts reload all tabs.

Save enough state to restore the view:

```javascript
await call('hearthscale/ui/set-widget-state', { state: { session, scroll: list.scrollTop } });
const kept = app.getHostContext()?.['hearthscale/widgetState'];
```

Serialized state is limited to 65,536 UTF-16 code units and never sent to a
model. `hearthscale/widgetState` contains the value saved before this document
loaded, or `null`; later saves do not update that context value. Tab state
belongs to the tab; result-view state belongs to its conversation.

### Use browser storage {#storage}

```javascript
localStorage.setItem('lastFilter', 'open');
```

All views of an app share its origin's `localStorage` and IndexedDB on this
computer. Other apps cannot read them. Storage survives reloads, restarts
and removal until the user deletes the app's remaining data in Permissions.
Use the [app store](/docs/developers/apps/storage) for data needed by the
backend or another computer.
