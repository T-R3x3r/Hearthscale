---
title: Host slots
description: Leave room in a view for the chat, the composer, the approval cards, the person's terminal and a web page, which Hearthscale draws there.
---

Some parts of an app are Hearthscale's to draw, never the app's: the conversation with the app's agent, the composer the person types into, the approval cards, and the person's own shell. A view that fills a tab reserves a rectangle for each part it wants, and Hearthscale draws the part there, over the view, in its own look. Your view decides everything around it: a sidebar on the left, a header, or nothing at all.

| Slot       | What Hearthscale draws                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------------------------- |
| `chat`     | The transcript and the composer of a conversation with the app's agent.                                        |
| `composer` | The composer alone, for a view that shows the conversation its own way, or not at all.                         |
| `cards`    | The app's requests alone, for a view that has no composer.                                                     |
| `terminal` | The person's own live shell, in a folder the person gave the app.                                              |
| `web`      | The web page of the view's tab, on the app's own browser storage. See [Web pages](/docs/developers/views/web). |

## Reserve a slot

A view reserves its slots with `hearthscale/ui/slots`, which every view that fills a tab may call; it needs no entry in `uses`. Each call sends the whole list, which replaces the one before; an empty list gives every rectangle back.

```javascript
const call = (method, params = {}) => app.request({ method, params }, McpUiMessageResultSchema);

await call('hearthscale/ui/slots', {
  slots: [
    { id: 'chat', kind: 'chat', session: null, insets: { left: 280, top: 0, right: 0, bottom: 0 } },
  ],
});
```

A slot's `insets` are the distances, in the view's CSS pixels, from each edge of the view to the same edge of the slot: the slot above starts 280 pixels from the view's left edge, to leave room for a sidebar, and reaches the other three edges. A distance below zero counts as zero. Hearthscale anchors the slot by these distances, so it follows the tile in the same frame when the person resizes it, with no new report from your view. Report again when your own layout changes, such as when your sidebar folds.

Each slot has an `id` of your choosing, unique among the view's slots. A view reserves at most one `web` slot.

Hearthscale draws a `chat`, `composer`, `cards` or `terminal` slot only when it is large enough: at least 280 pixels wide, a `chat` or `terminal` slot also at least 200 pixels high, and a `composer` or `cards` slot with at least 200 pixels of the view above its bottom edge, the room they grow into. A slot that shrinks below that goes, and comes back when there is room again. A `web` slot takes the page at any size. Every new document of your view starts with no slots, so reserve them each time the view starts, as the [first app](/docs/developers/start/first-app) does.

Only a view that fills a tab reserves slots: a view in its app's rail tab or in a tab of its own. A view under a tool result, in a modal or in a quick action's tab is refused.

## The chat {#chat}

A `chat` slot shows a conversation of the app's own agent: the transcript, and the composer with the model picker, the permission level, the person's attachments, the context chips of the window's views, and the approval cards that belong there. A conversation needs the app's `agent`: in an app with none, the first message is refused.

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

`session` names the conversation to show, by its id; a slot that names a conversation of another app stays empty. With `session` set to `null` the slot shows a new conversation, and the person's first message creates it, in `project` when you name one of the app's projects. Hearthscale then sends `hearthscale/ui/slot-session` with the slot's `id` and the new conversation's id, and shows that conversation at once. Report the slot again with the new id, as above, so your next report does not take the slot back to a new conversation. The same notification comes when the person opens a helper or a fork of the conversation in the slot, and when your view's message starts a new conversation.

A view in the app's rail tab keeps that tab's conversation in its first `chat` slot: when the slot is first drawn, and each time the window opens another conversation of the app in that tab, Hearthscale moves the slot to it and tells your view with `slot-session`. When the window opens a new conversation there, such as **Ask in** on a documentation page, `session` is `null`: report the slot with `null` until the first message names the new conversation. When the person moves the slot to another conversation, the tab follows.

Your view never receives what the person types into the slot. To list the app's conversations, to read their entries or to start one, name `sessions` in `uses` and call the [`hearthscale/sessions/*` extensions](/docs/developers/reference/bridge#sessions). To put words into the slot's composer, send a message with `send: false`; see [Messages](/docs/developers/views/context#messages).

## The composer {#composer}

A `composer` slot is the composer alone, with the same model picker, level, attachments, chips and docked cards. Use it for a view that shows the conversation its own way, such as a document whose agent works beside it. A message sent there goes to the slot's conversation, and with `session` set to `null`, the first one creates it and your view hears `slot-session`, as with a chat. Hearthscale draws no transcript for a composer: read the conversation's entries with `hearthscale/sessions/entries` to show it.

The composer lies on the slot's bottom edge and grows upward as the person writes, past the slot's top edge when it needs to. Hearthscale tells your view its height with `hearthscale/ui/slot-size` (`{ id, height }`) when it is first drawn and at every change, so the view can make room for it.

`hearthscale/ui/focus-slot` (`{ id }`) puts the keyboard focus into the composer of a `chat` or `composer` slot. It works only right after the person's own click or key press in your view.

## The cards {#cards}

A `cards` slot shows the requests of your app that no conversation on screen holds: a permission card for a click in your view, a sign-in, a question of your backend. Use it in a view that has no composer. It lies on the slot's bottom edge like a composer, and your view hears its height with `hearthscale/ui/slot-size`.

Hearthscale places every request in the same order:

1. On the composer of every tile in front that shows the request's conversation.
2. Else on your app's view, in the focused tile first: in its `cards` slot, else its first `composer` slot, else its first `chat` slot.
3. Else floating over the tile of your app's tab, which it dims, leaving the other tiles clear.
4. Else floating over the whole workspace.

A card ignores a press for half a second after it appears or after its slot moves, so a click meant for your view never answers it. Every card draws above every view, and no view can draw over one or press it.

## The terminal {#terminal}

A `terminal` slot is the person's own shell, started in `cwd`, a folder inside one the person gave your app, such as a folder picked with `hearthscale/roots/request`:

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

The window opens the shell with the person's own authority, and the person's keys go straight to it: your view never reads the shell and never types into it, and no agent's tool reaches it. So opening the slot asks nothing at any level, and it needs no entry in `uses`. A `cwd` outside the folders the person gave the app draws an empty slot.

The slot's `id`, letters, digits, `-` and `_`, names the shell in its tab. The same id takes up the same shell while it runs, so the shell survives your view loading again; it ends when its tab closes or the window ends. When the shell exits, the slot offers **Restart**, which starts a new one in the same folder.

To drive a shell from your view's own code instead, typing lines into it and reading its output, name `terminals` in `uses` and call [`hearthscale/terminals/*`](/docs/developers/reference/bridge#terminals). Each line your view types then goes at the app's permission level.

## The web page {#web}

A `web` slot shows the web page of your view's tab, which your view loads with `hearthscale/web/navigate` and drives with the other `hearthscale/web/*` methods, and your app's tools drive with surface commands. See [Web pages](/docs/developers/views/web).

## When the view loads again

A view that is out of sight for long may be unloaded, and loads again when the person comes back; Hearthscale loads it again after a restart, too. Slots do not outlast the document that reserved them: reserve them again when the view starts. Keep the conversation a slot shows with `hearthscale/ui/set-widget-state`, so the view comes back to it; see [Keep a view's state](/docs/developers/views/display#state). A terminal slot finds its shell again under the same id while the window holds it.
