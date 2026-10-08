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

When the person opens such a file, from a file sent in a conversation or from another app's view, it opens in a tab of your surface, one tab for each file; the same file again brings its tab forward. Where the extension has more than one place to open, a menu asks the person where: each enabled app that opens it, and the system's own app for a kind the system shows without running it. The person can make one choice the default for that extension, and then files of it open there with no menu; Settings lists each default, and a default goes when its app is removed or turned off. One surface of an app opens each extension.

The view receives the file as its tool input, `{ file: { name, resourceUri } }`: the file's name, and an address only Hearthscale resolves. The surface's `tool` is called with the same input as the view starts. The tab keeps its file through a restart.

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

A file comes as text, or as base64 in `blob` when it holds binary bytes or when the read's `_meta["openai/resource"]` asks for `{ representation: "blob" }`. `etag` names the version read, and `writable` whether the view may replace it. `openai/resources/write` replaces it, with `ifMatch` set to the version the view read:

```javascript
const answer = await app.request(
  { method: 'openai/resources/write', params: { uri: resourceUri, text: edited, ifMatch: etag } },
  McpUiMessageResultSchema,
);
```

The answer is `{ outcome: "saved", etag }`, `{ outcome: "conflict", etag }` when the file changed on disk since the read, with nothing written, or `{ outcome: "too-large", maxBytes }` past 64 MiB. `resources/subscribe` on the address tells the view with `notifications/resources/updated` when the file changes on disk, except by its own write.

A tool call the view makes to its app's MCP server carries the file's path, on the computer that runs the platform, as `_meta["openai/resource"].path`, which the view itself never sees.

### Open a file from a view

A view whose app names `files.open` in `uses` opens a file by its path, on a click, with `openai/files/open`:

```javascript
await call('openai/files/open', { path: '/Users/morgan/parts/bracket.stl' });
```

The file opens as one the person opens: in the person's default for its extension, in its one place, or after the menu asks where. Its places are the surfaces that open its extension, and the system's own app when the system shows its kind without running it; a kind with no place is refused in words. A folder of the app's own, one the person gave it, its data folder or a project's folder, shows in the system's file manager; any other folder is refused in words.

A view also lets the person pick files with `hearthscale/ui/select-files`, which answers them as opened files to read the same way; see [Files the view asks for](/docs/developers/views/context#files-the-view-hands-over-and-files-it-asks-for).

## Deep links {#links}

A link opens a surface of your app on an address of its own:

```text
hearthscale://open?app=parts&surface=viewer&path=%2Fparts%2Fbracket
```

`path` is percent-encoded and starts with `/`. The surface must be placed in the `rail` or a `tab`, and the app must be enabled and able to run; a link that cannot open says so in a notice. The surface opens in the focused tile, or a tab that shows it comes forward, and the view reads the address from the host context as `openai/deepLink`, `{ url }`. A view that already shows hears the new address as a change of its host context, in the same document.

A link opens this way from the system, from a reply in a conversation, and from a view, on a click, with `ui/open-link`. A view whose app names `surfaces.open` in `uses` opens a surface of its app, or of another, beside its tile with `hearthscale/surfaces/open` and a `path`, the same way; with a `session` and no `surface`, it opens that conversation in its own app.

## Changed files {#changed}

Under a reply, the card **Changed N files** lists the files the turn changed, and the person opens each from it. A view surface takes these files by naming what it shows in `shows`:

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

Each opens in the one enabled app that shows it; with none, or with several, the file opens as the person opens any file, by the rules above. Before the view opens, Hearthscale gives the app read access to the repository or the file's folder, the same grant a folder the person picks for the app makes. The surface opens beside the conversation on the address `/?path=<absolute path>`, the path percent-encoded, which the view reads as `openai/deepLink`, as for a deep link.

## Web links

An `https:` link in a reply or a view opens in a tab of the browser app the person picked, else in the system's browser. An app becomes a browser the person may pick when a surface of it opens `https:` and `http:`; see [Build a browser](/docs/developers/views/web#browser).
