---
title: Network, devices and model context
description: Configure network and device access, add model context, send messages, request completions and work with files.
---

Views have no network or device access by default. Declare that access in your app's manifest so the user can review it before enabling the app. Any context your view adds to a model appears as a chip the user can remove.

## Reach the network {#network}

If the app has no `environment.network`, a view reaches only Hearthscale:

- The kit, the MCP Apps library and your app's pictures load from the daemon.
- Your app's own files under `assets/` load by any request, `fetch` included. See [Read your package's files](#assets).
- Images and media can also load from `data:` and `blob:` addresses, and fonts from `data:` addresses.
- The view cannot make network connections or embed other pages.

Declaring a host allows access from all of your app's views, web pages, backend and bundled MCP servers. The enable card lists each host under **Would allow**.

| `environment.network` entry | What the view reaches                                                                        |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| `api.example.com`           | `https://` and `wss://` on that host, on any port; pictures, scripts and frames from it too. |
| `api.example.com:8443`      | The same, on that port only.                                                                 |
| `*.example.com`             | The hosts under `example.com`, not `example.com` itself. List both to reach both.            |
| `localhost`, `127.0.0.1`    | Also `http://` and `ws://` on this computer.                                                 |
| `*`                         | Every `https:` and `wss:` host. `*` must be the only entry in the list.                      |

Hearthscale enforces the list twice: as the view's content security policy, and with a filter on every request the view's frame makes. The filter refuses any other address before it leaves the computer.

A `ui://` view of an MCP server reaches only the hosts that its `_meta.ui.csp` names and that the app's network also covers.

A view's policy allows WebAssembly and workers from `blob:` addresses, and never `eval` or `new Function`. A dedicated worker reaches the hosts its view reaches. A shared worker reaches the hosts any view of your app reaches, for requests that send an `Origin` header, which every `cors` request and WebSocket does; a `no-cors` request from a shared worker reaches nothing.

The user can switch every view offline with **Keep app views offline** under **Settings → Permissions**. While it is on, no view reaches a declared host. The kit, the app's pictures, `data:` and `blob:` still load.

## Read your package's files {#assets}

The files under your package's `assets/` folder, such as sounds, pictures, data or a model's companion files, are at the address in the host context's `hearthscale/assets`:

```javascript
const assets = app.getHostContext()['hearthscale/assets'].url;
const kick = await fetch(new URL('sounds/kick.wav', assets));
await audioContext.audioWorklet.addModule(new URL('mixer.js', assets));
const code = await (await fetch(new URL('decode.js', assets))).blob();
const decoder = new Worker(URL.createObjectURL(code), { type: 'module' });
```

The daemon streams each file from the disk and answers byte ranges, so an `<audio>` element seeks in a long file without loading it whole. A worker must come from the view's own origin, so start it from the bytes of its file as a `blob:` address, as above, and bundle the worker into that one file. A view reaches only its own app's assets, also while **Keep app views offline** is on.

## Stream an asset {#asset-bytes}

An asset, such as a job's song, a recording or an upload, streams from the address in the host context's `hearthscale/assetBytes`, followed by the asset's id:

```javascript
const bytes = app.getHostContext()['hearthscale/assetBytes'].url;
player.src = bytes + job.outputs[0].asset;
const head = await fetch(bytes + recording, { headers: { Range: 'bytes=0-65535' } });
```

Use the address as the source of an `<img>`, `<audio>` or `<video>`, or with `fetch`. It needs no token. It answers the whole asset, or one byte range with `206` and `Content-Range`, and `416` for a range that starts past the end. Its answers name `Accept-Ranges: bytes`, and the browser may cache them. A view reaches the assets that `resources/read` of `hearthscale-asset://<id>` reaches: a result view its conversation's, and a tab view its app's. Any other asset answers `404` with the reason. The address works only while the view is open.

## Read your app's data folder {#app-files}

Your backend keeps files in its data folder, the `data` mount. A view reads
the same folder: its path is in the host context's `hearthscale/data`, and
the `hearthscale/fs/list`, `read` and `raw` requests take paths inside it,
with no folder grant and no `roots` in `uses`:

```javascript
const data = app.getHostContext()['hearthscale/data'].path;
const { files } = await call('hearthscale/fs/list', { path: `${data}/pictures` });
const { data: bytes, mediaType } = await call('hearthscale/fs/raw', {
  path: `${data}/pictures/${files[0]}`,
});
```

A view reads only its own app's folder. To write there, call a tool of your
backend: a write to the `data` mount needs no `mutating` tool.

`fs/raw` answers a file of at most 64 MiB, whole and in base64. A larger
file, such as a long recording or a mix, streams from the address in the
host context's `hearthscale/dataBytes`, followed by the file's path inside
the data folder:

```javascript
const dataBytes = app.getHostContext()['hearthscale/dataBytes'].url;
const path = ['tracks', song.id, 'music.wav'].map(encodeURIComponent).join('/');
player.src = dataBytes + path;
```

Join the parts of the path with `/` and percent-encode each one. The
address works as an [asset's](#asset-bytes) does: no token, the whole file
or one byte range, as the source of an `<img>`, `<audio>` or `<video>` or
with `fetch`, and only while the view is open. The media type comes from
the file's extension, and the browser keeps no copy. A path that leaves the
data folder, by its name or through a link, answers `404` with
"<app> keeps no file <path> in its data folder".

## Use devices {#devices}

```json title="app.json"
"permissions": ["microphone"]
```

`permissions` in the manifest names the devices the app's views and web pages may use: `camera`, `microphone`, `geolocation` and `clipboard-write`. The enable card lists each one. A view gets the devices it declares and no others. The browser shows no prompt for them, because the user accepted them on the enable card.

A view also opens HID, USB, serial, Bluetooth and MIDI devices, each of which the user picks. See [Open devices from a view](/docs/developers/views/devices).

A view whose tab is out of sight keeps running, and keeps what it hears, until it has been out of sight for 30 minutes or the computer runs low on memory; then it is unloaded. For a recording that must go on, capture in the backend with [`ctx.capture`](/docs/developers/apps/sensors#sound), which runs until the app stops it. Live transcription, [`ctx.models.listen`](/docs/developers/apps/models#listen), runs in the backend too.

## Add model context {#chips}

Call `updateModelContext` (`ui/update-model-context`) to add context for the next message:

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

Each block appears as a chip above every visible chat composer in the window. The next message sent from one of these composers includes the chips and clears them. Every block must have a visible chip; the user can exclude it with the chip's close button. Local and remote models receive the same context.

A chip shows your app's icon. Its label is the block's `openai/title`, or else the start of its text, or else a word for its kind, such as "Picture".

Blocks can contain text, base64 images or audio, resource links, or embedded resources. Include `structuredContent` alongside the blocks to add another chip.

Each update replaces the view's previous context and is limited to 8,388,608 UTF-16 code units in the platform request's JSON. The result includes the update ID. The host context's `openai/modelContext` contains the view's remaining chips, or `null` when none remain.

After the user removes a chip, Hearthscale ignores the view's updates, with no error, until the user acts in the view again. An update shows again if it comes right after the user's click or key press in the view, and at least five seconds after the removal.

Chips aimed at no slot persist after their view closes, including when the user closes its tab. They disappear when the user removes them, sends a message that includes them, closes the window, or disables, updates or removes your app. Each chip's tooltip shows your app's name and the chip's text.

### Add context for your own chat slot {#slot-context}

A view in a tab that reserves a `chat` or `composer` [slot](/docs/developers/views/slots) can aim its context at that slot alone, so it reaches only your app's conversation there. Name the slot's `id` in `_meta["hearthscale/modelContext"]`. The library's `updateModelContext` takes no `_meta`, so send the request with the `call` helper from [Connect to Hearthscale](/docs/developers/views#connect), or in TypeScript with `hostCall`, which types it:

```javascript
await call('ui/update-model-context', {
  content: [
    { type: 'text', text: 'Draft: Quarterly plan', _meta: { 'openai/title': 'Quarterly plan' } },
  ],
  _meta: { 'hearthscale/modelContext': { slot: 'chat' } },
});
```

The chips show only above that slot's composer, as removable chips like any other, and ride only a message sent from it, or a `ui/message` of the view that goes there, to a conversation of your app. No other composer shows them or sends them. `slot` must name a `chat` or `composer` slot the view reserves now; any other is refused with the reason. The chips go when the view closes or loads again. An update without the key aims at no slot.

## Send a message {#messages}

`ui/message`, the library's `sendMessage`, sends a message as the user, on a click inside the view:

```javascript
await app.sendMessage({
  role: 'user',
  content: [{ type: 'text', text: 'Summarise the selected notes.' }],
});
```

Text blocks without a title become the message text, and images without a title become attachments. Every other block becomes a chip, for example a block with an `openai/title`, a sound or a resource. The message includes the window's chips, as a message from the composer does.

To choose where the message goes, or to leave it in the composer, give the request `_meta["openai/message"]`. The library's types for `sendMessage` and `app.request` have no `_meta` on this request, so send it with the `call` helper from [Connect to Hearthscale](/docs/developers/views#connect), or in TypeScript with `hostCall`, which types it:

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

## Request a completion {#sampling}

If the app names `models` in `uses`, a view can ask for a completion with MCP's `sampling/createMessage`, the library's `createSamplingMessage`. The completion runs on the model card that the app's chat runs on. It accepts text messages and returns text, without tools.

For a streamed completion with the full request, call `hearthscale/models/complete`. See [the view bridge](/docs/developers/reference/bridge#models).

## Save, pick and upload files {#files-the-view-hands-over-and-files-it-asks-for}

| Request                       | What it does                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui/download-file`            | Saves the bytes the view sends, as an embedded resource, where the user picks in the system's save dialog. Needs a click. See [Save a file](#save).                                                                                                                                                                                            |
| `hearthscale/ui/select-files` | Lets the user pick files in the system's dialog, at every level. Filter by extension (`.png`), media type (`image/png`) or family (`image/*`). Needs a click.                                                                                                                                                                                  |
| `hearthscale/ui/upload-file`  | Stores a `Blob` as an asset of the view's conversation, or else of its app. The bytes stream to the store, so a file can be as large as the [space assets have](/docs/developers/apps/storage#keep-blobs-as-assets) allows. The view reads it back as `hearthscale-asset://<asset>` or [streams it](#asset-bytes), and passes it to its tools. |

`select-files` returns the files, and the view reads them with `resources/read`. Picking files is a handoff that only the user can make, so the picker shows at every permission level. It grants the view the picked files and nothing else.

To make a file of the user's an asset, such as a recording for a job, the view can also take it from its own `<input type="file">` or from a `drop` event, and pass the `File` to `upload-file`:

```javascript
const input = document.querySelector('input[type="file"]');
input.onchange = async () => {
  const [file] = input.files;
  const { asset } = await call('hearthscale/ui/upload-file', {
    name: file.name,
    mediaType: file.type,
    blob: file,
  });
};
```

### Save a file {#save}

```javascript
const bytes = app.getHostContext()['hearthscale/assetBytes'].url;
const song = await (await fetch(bytes + mix.asset)).blob();
const { isError } = await call('ui/download-file', {
  contents: [
    { type: 'resource', resource: { uri: 'file:///song.wav', mimeType: 'audio/wav', blob: song } },
  ],
});
```

The file takes the last part of `uri` as its name. `blob` may be a `Blob`, which streams into the file the user picks, so a file of any size saves. The text and base64 forms of MCP Apps work too, up to 64 MiB; a larger one is refused with "a file handed over as text or in base64 holds at most 64 MiB; a larger one goes as a Blob". The answer is `{ isError: true }` when the user cancels the dialog or the file cannot be written. Send the request with `app.request`, as `call` does in [the view bridge](/docs/developers/reference/bridge), because the MCP Apps types take `blob` as a string. In TypeScript, `hostCall` types it with a `Blob`.
