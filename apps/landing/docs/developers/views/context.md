---
title: Network, devices and context
description: What a view may reach, the devices it may use, the context it gives a model, and the messages, files and completions it asks for.
---

A view starts offline, with no device and no say in any conversation. Each of these comes from the manifest, where the person sees it before they enable the app, or from a chip the person can remove.

## The network {#network}

With no `environment.network`, a view reaches nothing but Hearthscale itself: the kit, the MCP Apps library and your app's pictures load from the daemon, pictures and media also from `data:` and `blob:` addresses and fonts from `data:` addresses, and the view connects to nothing and frames nothing. Each host the app declares opens that host to all of the app's views, its web pages, its backend and its bundled MCP servers, and each host is a consent fact on the enable card.

| `environment.network` entry | What the view reaches                                                                        |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| `api.example.com`           | `https://` and `wss://` on that host, on any port; pictures, scripts and frames from it too. |
| `api.example.com:8443`      | The same, on that port alone.                                                                |
| `*.example.com`             | The hosts under `example.com`, not `example.com` itself: list both to reach both.            |
| `localhost`, `127.0.0.1`    | Also `http://` and `ws://` on this computer.                                                 |
| `*`                         | Every `https:` and `wss:` host. `*` stands alone in the list.                                |

Hearthscale enforces the list twice: as the view's content security policy, and with a filter on every request the view's frame makes, which refuses any other address before it leaves the computer. A `ui://` view of an MCP server reaches only the hosts its own `_meta.ui.csp` names that the app's network also covers. A view's policy allows WebAssembly and workers from `blob:` addresses, and never `eval` or `new Function`. A dedicated worker reaches the hosts its view reaches; a shared worker reaches none of them, so send your requests from the view or from a dedicated worker.

The person can switch every view offline under **Settings → Permissions**, with **Keep app views offline**: while it is on, no view reaches any declared host, and the kit, the app's pictures, `data:` and `blob:` still load.

## Devices {#devices}

`permissions` in the manifest names the devices the app's views and web pages may use, each a consent fact: `camera`, `microphone`, `geolocation` and `clipboard-write`. A view gets those it declares and no other, with no prompt of its own, because the person accepted them on the enable card.

```json title="app.json"
"permissions": ["microphone"]
```

## Context for a model {#chips}

A view gives a model context with `ui/update-model-context`, the library's `updateModelContext`. Each block shows as a chip above the composer of each chat on screen in the same window, and rides the next message sent there; the chips then go. No block reaches a model without a chip, and the chip is the person's one control: they remove it with its close mark, and a model of this computer and a remote one get the same.

```javascript
await app.updateModelContext({
  content: [
    {
      type: 'text',
      text: 'Draft: Quarterly plan, 3 sections',
      _meta: { 'openai/title': 'Quarterly plan' },
    },
  ],
});
```

A chip shows your app's icon and takes the block's `openai/title` as its label, else the start of its words, or a word for its kind such as "Picture". A block is text, a picture or a sound in base64, a resource link or an embedded resource; `structuredContent` beside them makes one more chip. Each update replaces the view's last one, and one update holds at most 8 MiB. The answer names the update's id, and the host context's `openai/modelContext` holds what is left of the view's chips, or `null` once none is left.

When the person removes a chip, the view's updates are ignored, with no error, until the person acts in the view again: an update right after their click or key press, at least five seconds after the removal, shows again.

A chip outlives its view's frame, such as when the person closes the view's tab: it goes when the person removes it, a message takes it, the window ends, or your app is switched off, updated or removed. Its tooltip names your app and the chip's words.

## Messages {#messages}

`ui/message`, the library's `sendMessage`, sends a message as the person, on a click inside the view:

```javascript
await app.sendMessage({
  role: 'user',
  content: [{ type: 'text', text: 'Summarise the selected notes.' }],
});
```

Untitled text becomes the message's words, untitled pictures go with it as attachments, and every other block, such as one with an `openai/title`, a sound or a resource, becomes a chip. The message carries the window's chips, as a message from the composer does.

To choose where the message goes, or to leave it in the composer, give the request `_meta["openai/message"]`. The library's types for `sendMessage` and `app.request` name no `_meta` on this request, so send it with the `call` helper of [Connect](/docs/developers/views#connect):

```javascript
await call('ui/message', {
  role: 'user',
  content: [{ type: 'text', text: 'Summarise the selected notes.' }],
  _meta: { 'openai/message': { send: false } },
});
```

| `_meta["openai/message"]`     | What happens                                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `send: true`, or absent       | The message is sent and starts a turn.                                                                                                                                   |
| `send: false`                 | The words wait in the composer for the person to send, and the pictures and titled blocks become chips. It needs no click.                                               |
| `target: "active"`, or absent | The conversation the view belongs to: for a result's view, the conversation that shows it; for a view in a tab, the conversation of its first `chat` or `composer` slot. |
| `target: "new"`               | A new conversation: for a result's view, of the app and agent of the conversation that shows it; for a view in a tab, of your app. The slot, or the window, shows it.    |

A view in a tab with no `chat` or `composer` slot sends nothing, and puts its draft into the composer of the conversation on screen. A view in a modal sends no message.

## Completions {#sampling}

A view whose app names `models` in `uses` asks the model for a completion with MCP's `sampling/createMessage`, the library's `createSamplingMessage`, on the card the app runs its chat on. It takes text messages, and answers text; it takes no tools. For a streamed completion with the full request, call `hearthscale/models/complete`; see [the view bridge](/docs/developers/reference/bridge#models).

## Files the view hands over, and files it asks for

| Request                       | What it does                                                                                                                                                                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui/download-file`            | Saves the bytes the view hands over, as an embedded resource, where the person picks with the system's save dialog. Needs a click.                                                                                                 |
| `hearthscale/ui/select-files` | Lets the person pick files with the system's dialog, filtered by extension (`.png`), media type (`image/png`) or family (`image/*`), at every level. Answers the files, which the view reads with `resources/read`. Needs a click. |
| `hearthscale/ui/upload-file`  | Keeps up to 64 MiB of bytes as an asset of the view's conversation, else of its app, which the view reads back as `hearthscale-asset://<asset>` and hands to its tools.                                                            |

Picking files is a handoff only the person can make, so it shows at every permission level and grants the view the picked files alone.
