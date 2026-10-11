---
title: Host slots
description: Place Hearthscale's chat, composer, approval cards, terminal and web page inside your view.
---

Hearthscale renders the chat, composer, approval cards and user's shell. To include one in a view that fills a tab, reserve a rectangular slot for it. Hearthscale renders the component over that area using its own appearance. Your view controls the surrounding layout, whether that's a sidebar, a header or no extra UI.

| Slot       | What Hearthscale draws                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------- |
| `chat`     | The transcript and the composer of a conversation with the app's agent.                                    |
| `composer` | The composer alone, for a view that shows the conversation its own way, or not at all.                     |
| `cards`    | The app's requests alone, for a view that has no composer.                                                 |
| `terminal` | The user's live shell, in a folder the user gave the app.                                                  |
| `web`      | The web page of the view's tab, on the app's browser storage. See [Web pages](/docs/developers/views/web). |

## Reserve a slot

```javascript
const call = (method, params = {}) => app.request({ method, params }, McpUiMessageResultSchema);

await call('hearthscale/ui/slots', {
  slots: [
    { id: 'chat', kind: 'chat', session: null, insets: { left: 280, top: 0, right: 0, bottom: 0 } },
  ],
});
```

A view surface in a tab may call `hearthscale/ui/slots` with no entry in `uses`. Each call replaces the complete slot list. Send an empty list to remove all slots.

A slot's `insets` are the distances, in the view's CSS pixels, from each edge of the view to the same edge of the slot. The slot above starts 280 pixels from the view's left edge, which leaves room for a sidebar, and reaches the other three edges. A distance below zero counts as zero.

Hearthscale uses these distances to resize the slot with its tile in the same frame. You don't need to update the slots when the user resizes the tile. Send a new list when your layout changes, such as when a sidebar collapses.

Give each slot an `id` that is unique among the view's slots. A view reserves at most one `web` slot.

Hearthscale draws a `chat`, `composer`, `cards` or `terminal` slot only when it is large enough:

- Each of them at least 280 pixels wide.
- A `chat` or `terminal` slot also at least 200 pixels high.
- A `composer` or `cards` slot with at least 200 pixels of the view above its bottom edge, the room it grows into.

A slot that becomes smaller than that goes, and comes back when there is room again. A `web` slot takes the page at any size.

Slots belong to the current document. Reserve them each time your view loads, as the [first app](/docs/developers/start/first-app) does.

Only a view surface in its app's rail tab or in a tab of its own reserves slots. A view under a tool result, a result's view moved into a tab, a view in a modal, and a view in a quick action's tab get the error `only a view that fills a tab reserves slots`.

## Show a conversation (`chat`) {#chat}

```javascript
let session = null;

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

A `chat` slot displays a conversation with your app's agent. It includes the transcript and composer, with the model picker, permission level, attachments, context chips from views in the window, and approval cards. Your app must declare an `agent`; otherwise Hearthscale rejects the first message.

`session` names the conversation to show, by its id. A slot that names a conversation of another app, or a conversation that is gone, stays empty.

With `session` set to `null`, the slot shows a new conversation. The user's first message creates it, in `project` if you name one of the app's projects. Hearthscale then sends `hearthscale/ui/slot-session` with the slot's `id` and the new conversation's id, and shows that conversation at once.

Hearthscale keeps displaying the new conversation while your slot declaration is unchanged, but only while the tab stays loaded. Update the slot with the new ID, as in the example, and save that ID with `hearthscale/ui/set-widget-state`. After a reload, the slot displays the conversation your view declares.

The same notification comes when the user opens a helper or a fork of the conversation in the slot, and when your view's message starts a new conversation.

In the app's rail tab, the view keeps that tab's conversation in its first `chat` slot. When the slot is first drawn, and each time the window opens another conversation of the app in that tab, Hearthscale moves the slot to it and tells your view with `slot-session`. When the window opens a new conversation there, for example with **Ask in** on a documentation page, `session` is `null`. Report the slot with `null` until the first message names the new conversation. When the user moves the slot to another conversation, the tab follows.

Your view never receives what the user types into the slot. To list the app's conversations, read their entries or start one, name `sessions` in `uses` and call the [`hearthscale/sessions/*` extensions](/docs/developers/reference/bridge#sessions). To put text into the slot's composer, send a message with `send: false`. See [Send a message](/docs/developers/views/context#messages).

## Show a composer (`composer`) {#composer}

A `composer` slot includes the model picker, permission level, attachments, chips and docked approval cards, without a transcript. Use it when your view renders the conversation itself, such as in a document editor with an agent.

A message sent there goes to the slot's conversation. With `session` set to `null`, the first message creates the conversation and your view gets `slot-session`, as with a chat. Hearthscale draws no transcript for a composer. To show the conversation, read its entries with `hearthscale/sessions/entries`.

The composer sits on the slot's bottom edge and grows upward as the user writes, past the slot's top edge if it needs to. Hearthscale sends your view its height with `hearthscale/ui/slot-size` (`{ id, height }`) when it is first drawn and at every change, so the view can make room for it.

`hearthscale/ui/focus-slot` (`{ id }`) moves the keyboard focus into the composer of a `chat` or `composer` slot. It works only right after the user's click or key press in your view. Otherwise it fails with `the focus moves right after a click or key press in the view`.

## Show approval cards (`cards`) {#cards}

A `cards` slot displays your app's requests when no visible conversation contains them: permission cards for view actions, sign-in requests, or questions from your backend. Use it in a view that has no composer. It sits on the slot's bottom edge like a composer, and your view gets its height with `hearthscale/ui/slot-size`.

Hearthscale places every request in this order:

1. On the composer of every tile in front that shows the request's conversation.
2. Else on your app's view, in the focused tile first: in its `cards` slot, else its first `composer` slot, else its first `chat` slot.
3. Else floating over the tile of your app's tab, which it dims. The other tiles stay clear.
4. Else floating over the whole workspace.

Cards ignore clicks for half a second after appearing or moving, to avoid accepting a click intended for your view. Every card appears above every view. Views cannot cover or click cards.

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

A `terminal` slot is the user's own shell, started in `cwd`. `cwd` is a folder inside one the user gave your app, such as a folder picked with `hearthscale/roots/request`.

The shell runs with the user's own access and receives their keystrokes directly. Your view cannot read or write to it, and agent tools cannot access it. Opening this slot requires no approval at any permission level and no entry in `uses`. If `cwd` is outside the app's granted folders, the slot stays empty.

The slot's `id` names the shell in its tab: 1 to 64 letters, digits, `-` and `_`. Reusing the ID reconnects to the same running shell, including after a view reload. The shell ends when its tab or its tile closes, when the window closes, or when the app is removed. When the shell exits, the slot shows **Restart**, which starts a new shell in the same folder.

To drive a shell from your view's code instead, typing lines into it and reading its output, name `terminals` in `uses` and call [`hearthscale/terminals/*`](/docs/developers/reference/bridge#terminals). These calls follow the app's permission level when opening the shell and submitting each line:

- **Full access** and **Bypass all permissions** allow them.
- **Auto** reviews the request to open the shell and each submitted line.
- **Supervised** asks the user for the opening and for each line.
- A grant that covers the folder lets the shell open without a check.
- An app with no agent opens a shell only in a folder the user granted it.

Hearthscale buffers your view's input until the line ends, then passes it to the shell only if allowed.

## Show the tab's web page (`web`) {#web}

A `web` slot shows the web page of your view's tab. Your view loads the page with `hearthscale/web/navigate` and drives it with the other `hearthscale/web/*` methods. Your app's tools drive it with surface commands. See [Web pages](/docs/developers/views/web).

## Reserve slots again after a reload {#when-the-view-loads-again}

Hearthscale may unload background views and reload them when the user returns. Views also reload after a restart. Reserve the slots on each load because they belong to the document that created them.

Keep the conversation a slot shows with `hearthscale/ui/set-widget-state`, so the view comes back to it. See [Keep a view's state](/docs/developers/views/display#state). A terminal slot finds its shell again under the same id while the window holds it.
