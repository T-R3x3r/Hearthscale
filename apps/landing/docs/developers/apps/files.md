---
title: Open files and links
description: Open the person's files in your app's view, read and write them, and open your app on an address with a deep link.
---

An app can be where a kind of file opens: a 3D model, a spreadsheet, a recording. And it can be opened on an address of its own, from a link in a reply, another app's view or the system.

## Open a kind of file {#opens}

A view surface lists the file extensions it opens, and needs the `tab` placement to show them:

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

When the person opens such a file, such as a file of theirs that a message names, a file of a turn's [changed files](#changed) or a file a view opens, it opens in a tab of your surface beside the conversation, one tab for each file; the same file again brings its tab forward. Where the extension has more than one place to open, a menu asks the person where: each enabled app that opens it and can run, and the system's own app for a kind the system shows without running it, such as a picture, a PDF or a text file. The person can make one choice the default for that extension, and then files of it open there with no menu. The **Files** section of **Settings → General** lists each default, with **Choose each time** to drop it, and a default holds only while its app can open the kind, so it goes when the app is removed, switched off or waiting for a review. One surface of an app opens each extension; another app may open the same one.

The view receives the file as its tool input, `{ file: { name, resourceUri } }` (`FileInput` in `@hearthscale/app`): the file's name, and an address that Hearthscale resolves for your app's views alone. The surface's `tool` is called with the same input as the view starts, with no click, so it must be a tool that changes nothing and sends nothing out. The tab keeps its file through a restart.

### Read, watch and write the file

The view hears its tool input in `ontoolinput`, and reads the file with `resources/read`, the library's `readServerResource`, on its `resourceUri`:

```javascript
app.ontoolinput = async ({ arguments: input }) => {
  const { contents } = await app.readServerResource({ uri: input.file.resourceUri });
  const [{ text, _meta }] = contents;
  const { etag, writable } = _meta['openai/resource'];
  show(input.file.name, text, writable);
};
```

A file comes as text, or as base64 in `blob` when it holds a NUL byte; the read's `_meta["openai/resource"]` asks for one or the other with `{ representation: "blob" }` or `{ representation: "text" }`. Text replaces bytes that are not UTF-8, so read a file that may hold such bytes as a blob before you write it back. `etag` names the version read, and `writable` whether the view may replace it. `openai/resources/write` replaces it, with `text` or `blob`, and with `ifMatch` set to the version the view read:

```javascript
const answer = await app.request(
  { method: 'openai/resources/write', params: { uri: resourceUri, text: edited, ifMatch: etag } },
  McpUiMessageResultSchema,
);
```

The answer is `{ outcome: "saved", etag }`, `{ outcome: "conflict", etag }` when the file changed on disk since the read, with nothing written, or `{ outcome: "too-large", maxBytes }` past 64 MiB. A write with no `ifMatch` replaces the file whatever it holds, and a write to a read-only file is refused in words. The file keeps its permissions, and a link stays a link. `resources/subscribe` on the address tells the view with `notifications/resources/updated` when the file changes on disk, except by its own write.

A tool call the view makes to its app's MCP server carries the file's path, on the computer that runs the platform, as `_meta["openai/resource"].path`, which the view itself never sees. A bundled server reaches files only in its own package and its data folder, so for it the path names the file and does not open it.

### Open a file from a view

A view whose app names `files.open` in `uses` opens a file by its absolute path, on a click, with `openai/files/open`:

```javascript
await call('openai/files/open', { path: '/Users/morgan/parts/bracket.stl' });
```

The file must lie in a folder of the app's own: one the person gave it, its data folder or a project's folder. Any other is refused with `This file is outside the folders and files the person gave this app and its own.`, and a file or a folder inside a folder that holds credentials or a browser profile is refused too, in an app below Bypass all permissions and in the system's own app and file manager at every level. The file opens as one the person opens: in the person's default for its extension, in its one place, or after the menu asks where, over the view. Its places are the surfaces that open its extension, and the system's own app when the system shows its kind without running it; a kind with no place is refused in words. A folder of the app's own shows in the system's file manager; any other folder is refused in words.

A view also lets the person pick files with `hearthscale/ui/select-files`, on a click, at every level and with no entry in `uses`, which answers them as opened files to read the same way; see [Files the view asks for](/docs/developers/views/context#files-the-view-hands-over-and-files-it-asks-for).

## Deep links {#links}

A link opens a surface of your app on an address of its own:

```text
hearthscale://open?app=parts&surface=viewer&path=%2Fparts%2Fbracket
```

`path` is percent-encoded and starts with `/`; without it, the surface opens on no address. The surface must be placed in the `rail` or a `tab`, and the app must be enabled and able to run; a link that cannot open says why in a notice, **The link did not open**. A `web` surface opens on no address, so a link to one names no `path`. The surface opens in the focused tile, or a tab that shows it comes forward, and the view reads the address from the host context as `openai/deepLink`, `{ url }`. A view that already shows hears the new address as a change of its host context, in the same document.

A link opens this way from the system once Hearthscale is installed, from a reply in a conversation, and from a view, on a click, with `ui/open-link`, which opens only `https:` and `hearthscale:` links. A view whose app names `surfaces.open` in `uses` opens a surface of its app, or of another, beside its tile with `hearthscale/surfaces/open`, on a click; its `path` is the address itself, starting with `/`, not percent-encoded. With a `session` and no `surface`, it opens that conversation in its own app; a `surface` and a `session` together are refused.

## Changed files {#changed}

Under a reply, the card **Changed N files** lists the files the turn changed, and the person opens each file that has a place to open from it. A view surface placed in the `rail` or a `tab` takes these files by naming what it shows in `shows`:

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

- `change`: a file whose change the working tree of its git repository holds opens in the app whose view shows changes.
- `file`: any other file the turn changed opens in the app whose view shows files, in its folder.

Each opens in the one enabled app that shows it; with none, or with several, the file opens as the person opens any file, by the rules above. Before the view opens, Hearthscale gives the app read access to the repository or the file's folder, the same lasting grant a folder the person picks for the app makes, which shows under **Settings → Permissions**. The surface opens beside the conversation on the address `/?path=<absolute path>`, the path percent-encoded, which the view reads as `openai/deepLink`, as for a deep link.

## Web links

A web link in a reply, or an `https:` link a view opens, opens in a tab of the browser app the person picked under **Open web links in** in **Settings → General**. With no pick, it opens in the one browser app when there is exactly one, and otherwise in the system's browser; a link in the browser app's own view opens in the system's browser too. An app becomes a browser the person may pick when a view surface of it, placed in a `tab`, opens `https:` or `http:`; see [Build a browser](/docs/developers/views/web#browser).
