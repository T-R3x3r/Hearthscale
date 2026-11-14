---
title: Host slots
description: Place Hearthscale's chat, composer, approval cards, terminal and web page inside your view.
---

Reserve slots to place Hearthscale's components inside your view. Your app
controls the surrounding layout; Hearthscale draws and operates the slots.

| Slot       | What Hearthscale draws                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------- |
| `chat`     | The transcript and the composer of a conversation with the app's agent.                                    |
| `composer` | The composer alone, for a view that shows the conversation its own way, or not at all.                     |
| `cards`    | The app's requests alone, for a view that has no composer.                                                 |
| `terminal` | The user's live shell, in a folder the user gave the app.                                                  |
| `web`      | The web page of the view's tab, on the app's browser storage. See [Web pages](/docs/developers/views/web). |
| `model`    | Hearthscale's model picker for one kind of model your app runs.                                            |

## Reserve a slot

```javascript
const call = (method, params = {}) => app.request({ method, params }, McpUiMessageResultSchema);

await call('hearthscale/ui/slots', {
  slots: [
    { id: 'chat', kind: 'chat', session: null, insets: { left: 280, top: 0, right: 0, bottom: 0 } },
  ],
});
```

Each call replaces the whole list; an empty list removes all slots. IDs must
be unique, with at most one `web` slot. No `uses` entry is required.

`insets` are distances from the view's edges in CSS pixels. Negative values
become zero. Slots resize with the tile; update the list only when your
layout changes, such as collapsing a sidebar.

If your layout moves with a transition, pass `animate: true` with the new
list. The slots then glide to their new places over `--dur-slow` with
`--ease-out`, so give your own transition the same two tokens. Without
`animate`, the slots move at once.

Minimum sizes:

- `chat`, `composer`, `cards`, `terminal`: 280 pixels wide.
- `chat`, `terminal`: 200 pixels high.
- `composer`, `cards`: 200 pixels between the view's top and the slot's bottom.

Smaller slots hide until enough space returns. Web slots have no minimum.
Only surfaces in their own rail or tab placement can reserve slots. Result
views, moved result views, modals and quick-action views cannot.

## Show a conversation (`chat`) {#chat}

```javascript
let session; // none named: a rail tab's chat shows the tab's conversation

function placeChat() {
  return call('hearthscale/ui/slots', {
    slots: [
      { id: 'chat', kind: 'chat', session, insets: { left: 0, top: 48, right: 0, bottom: 0 } },
    ],
  });
}

app.fallbackNotificationHandler = async ({ method, params }) => {
  if (method === 'hearthscale/ui/slot-session' && params.id === 'chat') {
    session = params.session;
    await placeChat();
  }
};
```

A chat slot includes the transcript, composer and approval cards. Your app
must declare an `agent`. Set `session` to one of its conversation IDs, or
`null` for a new conversation. Missing or other apps' conversations leave it empty.
Leave `session` out to show the tab's conversation in a rail tab's first chat
slot, or a new one in any other slot.

The first message creates the conversation, in `project` if supplied.
`hearthscale/ui/slot-session` reports `{ id, session }`. Update the slot and
save the ID in widget state. The same notification reports forks, helpers
and conversations started by view messages.

In a rail tab, the first chat slot and the tab show one conversation. A
`session` the slot names, or `null`, becomes the tab's. A conversation the
user opens in the tab moves the slot, and your view hears it through
`slot-session`. Selecting a conversation in the slot also updates the tab.

Views receive no slot keystrokes. Declare `sessions` to list or read
conversations through the [bridge](/docs/developers/reference/bridge#sessions).
Use [`ui/message` with `send: false`](/docs/developers/views/context#messages)
to fill the composer.

## Show a composer (`composer`) {#composer}

Use a composer slot when your view renders its own transcript. Its `session`
and `slot-session` behavior match chat slots. Read entries with
`hearthscale/sessions/entries` if needed.

The composer grows upward from the slot's bottom. `hearthscale/ui/slot-size`
reports `{ id, height }` initially and on changes, so your view can make room.

`hearthscale/ui/focus-slot` with `{ id }` focuses a chat or composer slot
following a click or key press in your view.

## Hide the model picker {#model-picker}

The composer of a chat or composer slot shows your app's model picker: your
agent's model first, then the other kinds of model your manifest declares.
Beside it, the [thinking level](/docs/developers/apps/agent#reasoning) shows
for a model with two or more levels. If your app's models are chosen only on
the app's page in **Settings → Apps**, set
`modelPicker: false` on the slot:

```javascript
await call('hearthscale/ui/slots', {
  slots: [
    {
      id: 'chat',
      kind: 'chat',
      session,
      modelPicker: false,
      insets: { left: 0, top: 0, right: 0, bottom: 0 },
    },
  ],
});
```

The composer then draws no model picker. The thinking level and the
composer's other controls keep their places. Leave `modelPicker` out to show
the picker. Only `chat` and `composer` slots take it.

## Search in one place {#search-place}

When the [file index](/docs/developers/apps/search) holds places, and the
conversation's agent lists `file_search`, the attach menu (**+**) of a chat
or composer slot lists them under **Search in**, after **All places**. Choosing a place keeps your agent's
[`file_search`](/docs/developers/apps/search#file-search) to it for that
conversation, and the composer shows the chip **Search in:** with the
place's name. Removing the chip, or choosing **All places**, searches every
place again. A folder that none of the conversation's roots holds is
attached to the conversation read-only when the user chooses it.

Like the model and the thinking level, the place is a setting of the
conversation, in the `place` field of its `session.settings` entries. Only
the window sets it: a view cannot set it through
`hearthscale/sessions/update`. When the place leaves the index, the
platform appends a `session.settings` entry with `place: null`, and the
conversation searches every place.

## Show approval cards (`cards`) {#cards}

Use a cards slot for requests when your view has no composer. It grows upward
and reports `slot-size` like a composer. Requests appear in this order:

1. On visible composers showing the request's conversation.
2. In the app's visible view, preferring the focused tile: `cards`, then the
   first `composer`, then the first `chat` slot.
3. Over the app's tile, dimming it.
4. Over the workspace.

Cards ignore clicks for half a second after appearing or moving. Views cannot
cover or click them.

## Open the user's shell (`terminal`) {#terminal}

```javascript
await call('hearthscale/ui/slots', {
  slots: [
    {
      id: 'shell',
      kind: 'terminal',
      cwd: mount.path,
      insets: { left: 0, top: 0, right: 0, bottom: 0 },
    },
  ],
});
```

`cwd` must be inside a folder granted to the app; otherwise the slot stays
empty. The shell runs with the user's access. Keystrokes go directly to it;
views and agents cannot read or write the terminal. No approval or `uses`
entry is needed.

Use an ID of 1–64 letters, digits, `-` or `_`. Reusing it reconnects to the
same shell after a view reload. Closing the tab, tile or window, or removing
the app, ends the shell. After it exits, **Restart** opens one in the same folder.

To control a shell from view code, declare `terminals` and use the
[terminal API](/docs/developers/reference/bridge#terminals). Opening and each
submitted line follow the app's level: Supervised asks, Auto reviews, Full
access and Bypass allow. A folder grant permits opening without a check;
apps with no agent require one. Input is buffered until a complete line is approved.

## Let the user choose a model (`model`) {#model}

```javascript
await call('hearthscale/ui/slots', {
  slots: [
    {
      id: 'pictures',
      kind: 'model',
      model: 'image',
      insets: { left: 16, top: 12, right: 0, bottom: 0 },
    },
  ],
});
```

`model` names a kind your manifest declares in `models`, or your agent's kind.
Hearthscale draws a picker in the slot's top left: your app's model of that
kind with its publisher's picture, and on a press the models it may run, the
ones a Server can download or install for it, the memory each takes and a
download's progress. A pick sets your app's model of that kind, the choice
your app's page in **Settings → Apps** shows, and the slot follows that choice
wherever it changes. The last row, **Get more models**, opens the Server
window's Explore page at the [`discover`](/docs/developers/apps/models#discover)
task of the kind's own word, or `text` for `chat`; a kind no task lists, such
as `upscale`, has no such row. To open Explore from your own control,
such as a button beside a list of LoRA adapters, call
[`hearthscale/ui/open-explore`](/docs/developers/reference/bridge#ui) with
`{ kind }` when the user clicks it. A model slot takes at least 120 pixels across
and 24 down. Read the choice with `hearthscale/models/list` or
`ctx.models.effective`, and follow it with
[`hearthscale/models/chosen`](/docs/developers/apps/models#chosen).

## Show the tab's web page (`web`) {#web}

Load the page with `hearthscale/web/navigate`. Views control it through
`hearthscale/web/*`; tools use surface commands. See [Web pages](/docs/developers/views/web).

## Draw over a slot {#cover}

Hearthscale draws the chat, the composer, the model picker and the web page
above your view, so a menu, a dialog or a tooltip that your view opens near
them would go under them. While it is open, call `hearthscale/ui/cover` with
`{ covered: true }`, and with `{ covered: false }` when it closes:

```javascript
function setPopup(open) {
  void call('hearthscale/ui/cover', { covered: open });
}
```

While your view covers them, these parts lie under your view. They show
through wherever your view draws nothing, but they take no clicks, so cover
them only while the menu or tooltip is open. The terminal and approval cards
always stay above your view. A reload starts uncovered.

## Float your own controls over the chat {#holes}

To draw a small bar of your own over the chat, such as the controls of a
folded sidebar, give the chat slot `holes`: up to four rectangles, in your
view's CSS pixels from its top left corner. In a hole, your view shows
through the chat and takes the clicks:

```javascript
await call('hearthscale/ui/slots', {
  slots: [
    {
      id: 'chat',
      kind: 'chat',
      session,
      insets: { left: 0, top: 0, right: 0, bottom: 0 },
      holes: [{ left: 8, top: 8, width: 120, height: 40 }],
    },
  ],
});
```

A hole stops at the top of the composer, so the composer and the approval
cards on it always show. Only a `chat` slot keeps holes.

## Reserve slots again after a reload {#when-the-view-loads-again}

Slots belong to the current document. Reserve them on every load and restore
conversation IDs from [widget state](/docs/developers/views/display#state).
Terminal slots reconnect by ID while their shell remains open.
