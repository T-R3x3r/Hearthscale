---
title: Open files and links
description: Open the user's files in your app's views, read and write them, and open your app at an address with a deep link.
---

Your app can open files such as 3D models, spreadsheets and recordings. You can also use deep links to open a specific address in your app from a conversation, another app's view or the operating system.

## Open files by extension {#opens}

`opens` lists the file extensions a view surface opens. The surface needs the `tab` placement to show them. Only one surface per app can handle a given extension, but other apps can handle the same extension.

```json title="app.json"
"surfaces": [
  {
    "id": "viewer",
    "kind": "view",
    "title": "Part viewer",
    "entry": "views/viewer.js",
    "tool": "load_part",
    "placements": ["tab"],
    "opens": [".stl", ".3mf"]
  }
]
```

When the user opens such a file, it opens in a tab of your surface beside the conversation, one tab for each file. This includes files mentioned in messages, files in a turn's [changed files](#changed) and files opened from a view. Opening the same file again brings its tab to the front.

If several apps can open the extension, the user chooses one from a menu. The menu lists each enabled app that opens the extension and can run, and the system's default app for a kind the system shows without running it, such as a picture, a PDF or a text file.

The user can make one choice the default for the extension. Files of that kind then open there with no menu. The **Files** section of **Settings → General** lists each default, with **Choose each time** to remove it. Hearthscale removes the default if the app is removed, disabled, awaiting review, unable to run on this computer or no longer able to open that extension.

The view receives the file as its tool input, `{ file: { name, resourceUri } }` (`FileInput` in `@hearthscale/app`). `name` is the file's name, and `resourceUri` is an address that Hearthscale resolves only for your app's views. Hearthscale calls the surface's `tool` with the same input as the view starts, with no click, so the tool must neither modify data nor make outbound requests. The tab keeps its file after a restart.

### Read, watch and write the file

```javascript
app.ontoolinput = async ({ arguments: input }) => {
  const { contents } = await app.readServerResource({ uri: input.file.resourceUri });
  const [{ text, _meta }] = contents;
  const { etag, writable } = _meta['openai/resource'];
  show(input.file.name, text, writable);
};
```

The view receives its tool input in `ontoolinput`. It reads the file with `resources/read` (`readServerResource` in the library) on the file's `resourceUri`.

- The file comes as text, or as base64 in `blob` if it holds a NUL byte.
- To ask for one form, set the read's `_meta["openai/resource"]` to `{ representation: "blob" }` or `{ representation: "text" }`.
- The text form replaces bytes that are not valid UTF-8. If a file can hold such bytes, read it as a blob before you write it back.
- `etag` names the version you read, and `writable` says whether the view may replace the file.

```javascript
const answer = await app.request(
  { method: 'openai/resources/write', params: { uri: resourceUri, text: edited, ifMatch: etag } },
  McpUiMessageResultSchema,
);
```

`openai/resources/write` replaces the file with `text` or `blob`. Set `ifMatch` to the version the view read. The response is one of these:

- `{ outcome: "saved", etag }`: the file is written.
- `{ outcome: "conflict", etag }`: the file changed on disk since the read, and nothing is written.
- `{ outcome: "too-large", maxBytes }`: the file would be larger than 64 MiB.

A write request larger than 128 MiB, such as a blob of more than about 96 MiB, fails with HTTP status 413 instead. A write with no `ifMatch` replaces the file whatever it holds. A write to a read-only file is refused with `this file is read only, so it is not written`. A write preserves the permissions exposed by the operating system's file permissions API. It replaces the file atomically and does not explicitly copy its owner, access control lists or extended attributes. A link stays a link.

`resources/subscribe` on the address sends the view `notifications/resources/updated` each time the file changes on disk, except through the view's own writes.

When the view calls a tool of its app's MCP server, the call carries the file's path as `_meta["openai/resource"].path`. The path is on the computer that runs the platform daemon, and the view never sees it. A bundled server reaches files only in its package and its data folder, so for a bundled server the path names the file but cannot open it.

### Open a file from a view

```javascript
await call('openai/files/open', { path: '/Users/morgan/parts/bracket.stl' });
```

With `files.open` in `uses`, a view opens a file by its absolute path with `openai/files/open`, on the user's click. The file must be in a folder or file the user gave the app, in the app's data folder or in one of its project folders. Any other file is refused with `This file is outside the folders and files the person gave this app and its own.`

A path in a folder that holds credentials, a browser profile or a key store, or in Hearthscale's data folder outside the workspaces and memory stores, is refused with `This path holds credentials or another program’s secrets, so it is not opened.` For a file that opens in an app, this applies when that app is below Bypass all permissions. For a file that opens in the system's default app, and for any folder, it applies at every level.

Hearthscale uses the default for the extension, opens the file directly if there is only one handler, or shows a menu over the view. Available handlers are app surfaces that declare the extension and, for file types the system can display without executing them, the system's default app.

- A file with no available handler is refused with `the system runs a file of this kind, so it does not open here`.
- A missing file is refused with `This file does not exist.`
- One of the app's folders opens in the system's file manager. Any other folder is refused with `This folder is outside the folders the person gave this app and its own.`

A view can also let the user pick files with `hearthscale/ui/select-files`, on a click. It works at every level and needs no entry in `uses`. It returns the picked files as opened files, which the view reads the same way. See [Files the view asks for](/docs/developers/views/context#files-the-view-hands-over-and-files-it-asks-for).

## Open your app with a deep link {#links}

```text
hearthscale://open?app=parts&surface=viewer&path=%2Fparts%2Fbracket
```

A deep link opens a surface of your app at an address that your app defines. `path` is percent-encoded and starts with `/`. Without `path`, the surface opens with no address. A `web` surface always opens with no address, so a link to one has no `path`.

The surface must have the `rail` or `tab` placement, and the app must be enabled and able to run. If the link cannot open, a system notification, **The link did not open**, says why.

The surface opens in the focused tile. If it is already open, Hearthscale brings that tab to the front. The view reads the address from the host context as `openai/deepLink`, `{ url }`. An open view receives the new address through a host context update, without reloading.

Users can open a deep link:

- from the system, once Hearthscale is installed;
- from a reply in a conversation;
- from a view, on a click, with `ui/open-link`, which opens only `https:` and `hearthscale:` links.

### Open a surface from a view

With `surfaces.open` in `uses`, a view opens a surface of its own app, or of another app, with `hearthscale/surfaces/open`, on a click.

- `path` is the address itself: it starts with `/` and is not percent-encoded. A `path` with no `surface` is refused.
- With a `session` and no `surface`, it opens that conversation in its app.
- A call with both a `surface` and a `session` is refused.

A view under a result in a conversation opens the surface beside the tile that shows the conversation. A view in a tab opens it beside the focused tile.

## Show a turn's changed files {#changed}

```json
{
  "id": "diff",
  "kind": "view",
  "title": "Diff",
  "entry": "views/diff.js",
  "placements": ["rail", "tab"],
  "shows": ["change"]
}
```

Under a reply, a card such as **Changed 3 files** lists the files the turn changed. The user can open each file that has an available handler. A view surface with the `rail` or `tab` placement takes these files when `shows` names what it shows:

- `change`: the view shows changes. A file with a change in its Git working tree opens here. Hearthscale finds the repository with the access of the app on screen, so a file in a repository that app cannot read counts as `file`.
- `file`: the view shows files. Any other file the turn changed opens here, in its folder.

If exactly one enabled app declares the matching `shows` value, Hearthscale opens the file there. Otherwise it uses the [file-opening rules above](#opens).

Before the view opens, Hearthscale gives the app read access to the repository or to the file's folder, if the app cannot read it yet. This is the same lasting grant that a folder the user picks for the app makes, and it shows under **Settings → Permissions**. The surface opens beside the conversation at the address `/?path=<absolute path>`, with the path percent-encoded. The view reads it as `openai/deepLink`, as for a [deep link](#links).

## Open web links in a browser app {#web-links}

A web link in a reply, or an `https:` link that a view opens, opens in a tab of the browser app the user picked under **Open web links in** in **Settings → General**. A reply also opens `http:` links this way.

- With no selection, or if the selected app is unavailable, the link opens in the browser app if there is exactly one, and otherwise in the system's browser.
- A link from a view of the browser app itself opens in the system's browser.

Your app becomes a browser that the user can pick when one of its view surfaces with the `tab` placement opens `https:` or `http:`. See [Build a browser](/docs/developers/views/web#browser).
