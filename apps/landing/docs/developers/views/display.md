---
title: View placement
description: Place a view in a tab, below a tool result, in a modal, over other programs or at the tray icon, and save its state.
---

Views can fill tabs, appear below tool results, open in modals, show over
other programs or open at the tray icon. Host context reports
`displayMode: "inline"` below results, `"fullscreen"` in tabs and modals, and
`"pip"` over other programs and at the tray icon. Here, fullscreen means the
tile.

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
it. The view fills the tile on a transparent layer above the dimmed tile, so a
press outside your dialog lands in your view. Draw the dialog with `Modal` from
the UI kit, which closes on its close button, on Escape and on a press outside
the card:

```tsx
<Modal title="Delete a note" scrim={false} onClose={() => void call('hearthscale/ui/close-modal', {})}>
```

The view ends with the modal, so stop what it started before you close it.

A new modal replaces the tab's existing one.

Modals have no slots or widget state. Approval cards always appear above them.

## Show a view over other programs {#overlay}

Declare the surface with `overlay` placement and `desktop.overlay` in `uses`,
then show it from the backend:

```json title="app.json"
"uses": ["desktop.overlay"],
"surfaces": [
  { "id": "timer", "kind": "view", "title": "Timer", "entry": "views/timer.js", "placements": ["overlay"] }
]
```

```javascript
const id = await ctx.overlay.view('timer', {
  anchor: { at: 'screen', place: 'top-right', margin: 16 },
  clickThrough: true,
  input: { minutes: 25 },
});
ctx.overlay.on('closed', ({ overlay, reason }) => ctx.log('info', `${overlay}: ${reason}`));
// later
await ctx.overlay.close(id);
```

The view shows in a window of its own, on top of every other window. That
window never takes the focus, so the user keeps typing where they were, and
the view receives no keys. With `clickThrough: true`, presses go through it to
the program below; with `false`, the view takes them.

| `anchor`                              | Where the view shows                                                                                                             |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `{ at: 'pointer' }`                   | Beside the pointer, where it is when the view shows.                                                                             |
| `{ at: 'screen', place, margin? }`    | At `top`, `bottom`, `left`, `right` or a corner such as `top-right` of the screen the pointer is on, `margin` points in from it. |
| `{ at: 'rect', x, y, width, height }` | Filling that rectangle, in screen points.                                                                                        |

The view opens with `input` as its tool input, `{}` when absent, and the
surface's `tool` is called with it. Each call shows a new instance, up to 8
per app at once. Every view stays inside its screen's work area, from 48 to
720 points on each side, and shows once it reports its size with
`ui/notifications/size-changed`. A view at the pointer or a screen place
takes that size: keep `autoResize` on for its height, and send your own size
with `app.sendSizeChanged({ width, height })` for a width other than the 360
points it starts at. A view filling a rectangle takes the rectangle's size. A
view that reports an empty size hides until it reports another, and one that
reports no size within 10 seconds closes. A view counts as in use only while it
shows: one that shows nothing puts no dot on the tray icon, and stays out of the
user's **Settings → Sensors**.

The view is framed and held to its policy as in a tab: the same hosts, the
same permissions and the same bridge. It has no slots, modal or web page,
keeps no state (`hearthscale/ui/set-widget-state` is refused), and opens no
device: every `device.*` permission is refused there. It draws its own box on a clear window, in the user's theme. It closes
when your backend calls `close`, when it calls `app.requestTeardown()`, when
the user stops all sensors and actions, when your backend stops, and when the
Hearthscale window loads again or attaches to the platform again. An open
view keeps the backend up, also while it shows nothing. `on('closed')` hears every close your backend did
not ask for, with the reason.

The view hides while Hearthscale shows the user a request, a sheet that asks
them something, such as a confirmation or an app's enable card, or a system
dialog, so it never covers one, and it does not show over a game in exclusive
full screen.

## Open a view at the tray icon {#popover}

Declare a view surface with `popover` placement. The tray icon's menu lists
it as `<app name>: <title>`; choosing the entry opens the view at the icon, in
the macOS menu bar or by the Windows taskbar. A popover takes the focus, and
closes when it loses it, on Escape, or when it calls `app.requestTeardown()`.
It takes the size it reports and has what a view over other programs has,
opens with `{}` as its tool input, and closes when Hearthscale shows a
request, a sheet that asks the user something or a system dialog.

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

All views of an app share the app's origin's `localStorage` and IndexedDB on this
device. Other apps cannot read them. Storage survives reloads, restarts
and removal until the user deletes the app's remaining data in Permissions.
Use the [app store](/docs/developers/apps/storage) for data needed by the
backend or another device.
