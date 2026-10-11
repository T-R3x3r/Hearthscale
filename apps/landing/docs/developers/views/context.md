---
title: Network, devices and model context
description: Let a view reach the network and devices, give a model context, send messages, ask for completions and save or pick files.
---

A view starts offline, with no devices and no part in any conversation. The manifest grants the network and the devices, and the user sees them on the enable card before enabling the app. Context that a view gives a model shows as a chip the user can remove.

## Reach the network {#network}

If the app has no `environment.network`, a view reaches only Hearthscale:

- The kit, the MCP Apps library and your app's pictures load from the daemon.
- Pictures and media also load from `data:` and `blob:` addresses, and fonts from `data:` addresses.
- The view connects to nothing and frames nothing.

Each host the app declares opens that host to all of the app's views, its web pages, its backend and its bundled MCP servers. The enable card lists each host under **Would allow**.

| `environment.network` entry | What the view reaches                                                                        |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| `api.example.com`           | `https://` and `wss://` on that host, on any port; pictures, scripts and frames from it too. |
| `api.example.com:8443`      | The same, on that port only.                                                                 |
| `*.example.com`             | The hosts under `example.com`, not `example.com` itself. List both to reach both.            |
| `localhost`, `127.0.0.1`    | Also `http://` and `ws://` on this computer.                                                 |
| `*`                         | Every `https:` and `wss:` host. `*` must be the only entry in the list.                      |

Hearthscale enforces the list twice: as the view's content security policy, and with a filter on every request the view's frame makes. The filter refuses any other address before it leaves the computer.

A `ui://` view of an MCP server reaches only the hosts that its `_meta.ui.csp` names and that the app's network also covers.

A view's policy allows WebAssembly and workers from `blob:` addresses, and never `eval` or `new Function`. A dedicated worker reaches the hosts its view reaches. A shared worker reaches none of them, so send your requests from the view or from a dedicated worker.

The user can switch every view offline with **Keep app views offline** under **Settings → Permissions**. While it is on, no view reaches a declared host. The kit, the app's pictures, `data:` and `blob:` still load.

## Use devices {#devices}

```json title="app.json"
"permissions": ["microphone"]
```

`permissions` in the manifest names the devices the app's views and web pages may use: `camera`, `microphone`, `geolocation` and `clipboard-write`. The enable card lists each one. A view gets the devices it declares and no others. The browser shows no prompt for them, because the user accepted them on the enable card.

## Give a model context {#chips}

A view gives a model context with `ui/update-model-context`, the library's `updateModelContext`:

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

Each block shows as a chip above the composer of every chat on screen in the same window. The chip goes with the next message sent there, and then it is gone. No block reaches a model without a chip. The chip is the user's one control: the user removes it with its close mark. A model on this computer and a remote model get the same context.

A chip shows your app's icon. Its label is the block's `openai/title`, or else the start of its text, or else a word for its kind, such as "Picture".

A block is text, a picture or a sound in base64, a resource link or an embedded resource. A `structuredContent` beside the blocks makes one more chip.

Each update replaces the view's last one. One update holds at most 8 MiB. The result holds the update's id. The host context's `openai/modelContext` holds what is left of the view's chips, or `null` once none is left.

After the user removes a chip, Hearthscale ignores the view's updates, with no error, until the user acts in the view again. An update shows again if it comes right after the user's click or key press in the view, and at least five seconds after the removal.

A chip stays after its view's frame closes, for example when the user closes the view's tab. The chip goes when the user removes it, a message takes it, the window closes, or your app is switched off, updated or removed. Its tooltip names your app and the chip's text.

## Send a message {#messages}

`ui/message`, the library's `sendMessage`, sends a message as the user, on a click inside the view:

```javascript
await app.sendMessage({
  role: 'user',
  content: [{ type: 'text', text: 'Summarise the selected notes.' }],
});
```

Untitled text becomes the message's text, and untitled pictures go with it as attachments. Every other block becomes a chip, for example a block with an `openai/title`, a sound or a resource. The message carries the window's chips, as a message from the composer does.

To choose where the message goes, or to leave it in the composer, give the request `_meta["openai/message"]`. The library's types for `sendMessage` and `app.request` have no `_meta` on this request, so send it with the `call` helper from [Connect to Hearthscale](/docs/developers/views#connect):

```javascript
await call('ui/message', {
  role: 'user',
  content: [{ type: 'text', text: 'Summarise the selected notes.' }],
  _meta: { 'openai/message': { send: false } },
});
```

| `_meta["openai/message"]`     | What happens                                                                                                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `send: true`, or absent       | Hearthscale sends the message, and it starts a turn.                                                                                                                                                 |
| `send: false`                 | The text waits in the composer for the user to send it. Pictures and titled blocks become chips. No click is needed.                                                                                 |
| `target: "active"`, or absent | The conversation the view belongs to. For a result's view, that is the conversation that shows it. For a view in a tab, it is the conversation of its first `chat` or `composer` slot.               |
| `target: "new"`               | A new conversation. For a result's view, it has the app and agent of the conversation that shows the view. For a view in a tab, it is a conversation of your app. The slot, or the window, shows it. |

A view in a tab with no `chat` or `composer` slot sends nothing. It puts its draft into the composer of the conversation on screen. A view in a modal sends no message.

## Ask a model for a completion {#sampling}

If the app names `models` in `uses`, a view can ask for a completion with MCP's `sampling/createMessage`, the library's `createSamplingMessage`. The completion runs on the model card that the app's chat runs on. It takes text messages and returns text. It takes no tools.

For a streamed completion with the full request, call `hearthscale/models/complete`. See [the view bridge](/docs/developers/reference/bridge#models).

## Save, pick and upload files {#files-the-view-hands-over-and-files-it-asks-for}

| Request                       | What it does                                                                                                                                                                |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui/download-file`            | Saves the bytes the view sends, as an embedded resource, where the user picks in the system's save dialog. Needs a click.                                                   |
| `hearthscale/ui/select-files` | Lets the user pick files in the system's dialog, at every level. Filter by extension (`.png`), media type (`image/png`) or family (`image/*`). Needs a click.               |
| `hearthscale/ui/upload-file`  | Keeps up to 64 MiB of bytes as an asset of the view's conversation, or else of its app. The view reads it back as `hearthscale-asset://<asset>` and passes it to its tools. |

`select-files` returns the files, and the view reads them with `resources/read`. Picking files is a handoff that only the user can make, so the picker shows at every permission level. It grants the view the picked files and nothing else.
