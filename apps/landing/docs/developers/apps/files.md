---
title: Open files and links
description: Open the user's files in your app's views, read and write them, hand a file to another app, and open your app at an address with a deep link.
---

Declare file handlers with `opens`, and use deep links to open a specific
location in your app.

## Open files by extension {#opens}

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

A handler needs `tab` placement. Each extension can belong to one surface
per app; several apps can handle it. Each file opens in its own tab, restored
after restart. Opening it again selects that tab.

Users choose among eligible apps and safe system handlers, and can save a
default in **Settings → General → Files**. The default clears if its app is
removed, disabled, awaiting review, unavailable or drops the extension.
The same choice opens a file of a conversation, such as an attachment or a
picture a tool made, from its **Open** button; that app then holds the
file as an asset of its own.

The view and its startup tool receive `{ file: { name, resourceUri } }`
(`FileInput`). The URI resolves only for the app's views. Startup tools must
be read-only and non-outbound because they run without a click.

### Read, watch and write the file

```javascript
app.ontoolinput = async ({ arguments: input }) => {
  const { contents } = await app.readServerResource({ uri: input.file.resourceUri });
  const [{ text, _meta }] = contents;
  const { etag, writable } = _meta['openai/resource'];
  show(input.file.name, text, writable);
};
```

`resources/read` returns text, or base64 `blob` for files containing NUL.
Set `_meta['openai/resource'].representation` to `text` or `blob` to choose.
Use blobs for non-UTF-8 files; text decoding replaces invalid bytes.
`etag` identifies the version and `writable` indicates write access.

```javascript
const answer = await app.request(
  { method: 'openai/resources/write', params: { uri: resourceUri, text: edited, ifMatch: etag } },
  McpUiMessageResultSchema,
);
```

Writes accept `text` or `blob`. Use `ifMatch: etag` to avoid overwriting
external changes; omitting it allows unconditional replacement.

- `saved`: written, with the new `etag`.
- `conflict`: changed since reading; nothing written, with the current `etag`.
- `too-large`: exceeds 64 MiB, with `maxBytes`.

Requests over 128 MiB fail with HTTP 413. Read-only files reject writes.
Replacement is atomic and preserves file permissions, but does not explicitly
copy owner, ACLs or extended attributes. Symlinks remain links.

`resources/subscribe` sends `notifications/resources/updated` for external
changes, excluding the view's own writes.

MCP tool calls carry `_meta['openai/resource'].path` on the platform device.
The view never sees it. Bundled servers cannot open it outside their package
or data folder; use resource reads in the view.

### Open a file from a view

```javascript
await call('openai/files/open', { path: '/Users/morgan/parts/bracket.stl' });
```

Declare `files.open` in `uses` and call on a user click. The absolute path
must be in a granted file/folder, the app's data or a project. Missing files
and files without a safe handler are refused. Granted folders open in the
system file manager.

Credential, key-store, browser-profile and protected Hearthscale data paths
are refused below Bypass when opening in an app, and at every level for
system handlers or folders. Your app's own data folder and the files in it are the
exception: they open in your app's views, the system app and the file
manager at every level. Another app's data stays refused. Workspaces and
memory stores remain accessible.

To let the user choose files instead, call `hearthscale/ui/select-files` on
a click. It works at every level without `uses`; read the returned files
through resources. See [File picks](/docs/developers/views/context#files-the-view-hands-over-and-files-it-asks-for).

## Open your app with a deep link {#links}

```text
hearthscale://open?app=parts&surface=viewer&path=%2Fparts%2Fbracket
```

The app must be enabled and available, with `rail` or `tab` placement.
`path` starts with `/` and is percent-encoded; omit it for web surfaces.
Failures show **The link did not open** with a reason.

The surface opens in the focused tile, or selects its existing tab. Host
context supplies `openai/deepLink: { url }`; later links update it without
reloading. Links work from the OS, conversation replies and `ui/open-link`
on a view click.

### Open a surface from a view

Declare `surfaces.open`, then call `hearthscale/surfaces/open` on a click:

- `surface` opens your app's or another app's surface. Its optional `path`
  starts with `/` and is not percent-encoded.
- `file` or `asset` hands the other app a file. See [Hand a file to another app](#hand-off).
- `session` opens a conversation in its app. Do not combine it with `surface`.
- `path` without `surface` is invalid.

Result views open beside their conversation; tab views open beside the focused tile.

## Hand a file to another app {#hand-off}

Open a file or an asset your app holds in another app's view, such as an
attachment in a viewer. From a view, on a click:

```javascript
await call('hearthscale/surfaces/open', { app: 'viewer', file: '/Users/morgan/parts/bracket.stl' });
await call('hearthscale/surfaces/open', { app: 'viewer', asset: picture });
```

From the backend, inside a call that a user's click started, with
`surfaces.open` in `uses`:

```javascript
await ctx.surfaces.show('viewer', { app: 'viewer', file: { root: 'parts', path: 'bracket.stl' } });
```

`file` is a file inside a folder or file the user granted your app, or
inside its data folder; `asset` is an asset your app holds. The file opens
in the other app's view surface whose `opens` names its kind: the
`surface` you name, or else its first. The kind is the extension of the
file's name; for an asset, the extension of the name your app holds it by,
else the first extension of its media type. The other app gets a separate
reference to the file:

- A file of a folder or file the user granted: a grant to read that one
  file. The user sees it under the app's **Permissions** and can take it
  back. The grant lasts only while your app is switched on and holds a
  grant that reaches the file, by its path and by its real path, outside
  the folders that hold credentials. Hearthscale checks so on each read of
  the file, and ends the grant, with the reason in the authority log, when
  the user takes your app's grant back, switches your app off or removes
  it. The file then no longer opens there.
- A file of your app's data folder, which no other app is granted, and an
  asset: an asset of the other app.

The surface opens first, and the file is handed once it opens: a surface
that does not open hands nothing. The view receives the file as
`FileInput`, as for a file the user opened, and reads it with
`resources/read`. It never writes it: `openai/resources/write` is refused
and `writable` is `false`. A hand-off to an app whose view does not open the
kind is refused with the reason, and so is one from a backend call that no
click started.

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

A `rail` or `tab` surface can handle **Changed files** with `shows`:

- `change`: files with Git changes in a repository the active app can read.
- `file`: other changed files, opened in their folder.

Exactly one matching enabled app opens directly; otherwise normal
[file-handler rules](#opens) apply. Hearthscale grants lasting read access
to the repository or folder, visible in Permissions. The surface opens beside
the conversation with `openai/deepLink` set to `/?path=<encoded absolute path>`.

## Show a cited page {#cited}

A tool result that links to a file shows the file under the answer in
**Sources**, once the turn has ended: a row for each file, then a chip for
each page linked in it. Return a link part whose `uri` is a `file:` address,
and add `#page=<n>` to point at a page, from 1:

```javascript
return [
  { kind: 'text', text: 'The lease allows one cat.' },
  {
    kind: 'resource_link',
    uri: 'file:///C:/Users/morgan/Lease.pdf#page=4',
    name: 'Lease.pdf, page 4',
  },
];
```

The page's chip shows what `name` says after the file's name and a comma,
such as `page 4` or a sheet's name, and otherwise the page number. A
`resource_link` from an [MCP server](/docs/developers/apps/mcp) shows the
same way, with its `title` or else its `name`. The core tools `read` and
[`file_search`](/docs/developers/apps/search#file-search) link the files
they read this way.

A click opens the file beside the conversation in the app whose surface
`shows` `file`, and gives that app read access to the file's folder where it
has none. The surface opens on `/?path=<encoded absolute path>&page=4`: show
the file from that page. With no such app, the file opens by the
[file-handler rules](#opens), from its start.

## Open web links in a browser app {#web-links}

Reply links and view HTTPS links use **Settings → General → Open web links in**.
Without an available choice, a single eligible app is used; otherwise the
system browser. Links from the browser app's own view use the system browser.
See [Build a browser](/docs/developers/views/web#browser).
