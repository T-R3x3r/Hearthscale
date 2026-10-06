---
title: Surfaces
description: What your app shows, and where: the rail, tabs of tiles, results in a transcript and modals, with quick actions on the rail button.
---

A surface is a screen your app shows: a [view](/docs/developers/views) of your own, or a [web page](/docs/developers/views/web). The manifest declares every surface and where it may show; your code cannot add one as it runs. An app with no surface is a [headless app](/docs/developers/extensions/headless).

```json title="app.json"
"surfaces": [
  {
    "id": "notes",
    "kind": "view",
    "title": "Notes",
    "entry": "views/notes.js",
    "placements": ["rail", "tab"],
    "quickActions": [{ "title": "New note", "tool": "new_note" }]
  },
  { "id": "note", "kind": "view", "title": "Note", "entry": "views/note.js", "placements": ["tab"], "opens": [".md"] },
  { "id": "confirm", "kind": "view", "title": "Delete a note", "entry": "views/confirm.js", "placements": ["modal"] }
]
```

## Placements

| Placement | Where the surface shows                                                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rail`    | The app's button in the rail opens it in the focused tile. One surface of an app at most takes the rail, and its title names the app's window.    |
| `tab`     | The launcher a new tab opens lists it under **More tools**, and links, file opens and other views open it in a tab beside theirs.                 |
| `inline`  | A view only: it may render under a tool result in a transcript, when the result names it.                                                         |
| `modal`   | A view only: another view of the app opens it over its tile with `hearthscale/ui/open-modal`. See [Modals](/docs/developers/views/display#modal). |

The rail shows a button for every enabled app with a surface placed in the `rail`, with the app's icon and its name in a tooltip. The person drags the buttons into the order they like. A press opens the surface in the focused tile, or brings the app's tab forward where it shows already.

## Kinds

A `view` surface is a document of yours, in a sandboxed frame: its `entry` is a module of the package, such as `views/notes.js`, or a `ui://` address one of the app's [MCP servers](/docs/developers/apps/mcp) serves. A `web` surface is a web page, its `entry` an `https:` address whose host `environment.network` covers; it takes the `rail` and `tab` placements. See [Build a view](/docs/developers/views) and [Web pages](/docs/developers/views/web).

A view surface may name a `tool`, which Hearthscale calls when the view opens, with the view's tool input: its result is the view's first tool result. And it may list the file extensions it `opens`, in a tab of its own for each file; see [Open files and links](/docs/developers/apps/files#opens).

## Quick actions {#quick-actions}

`quickActions` on the rail surface fill the menu of the app's rail button, which the person opens with a right click; the menu ends with **App settings**. Each action calls one of the app's tools with its `args`, `{}` when absent:

```json
"quickActions": [{ "title": "Part reference", "tool": "cad.reference", "args": { "view": "table" } }]
```

A result that names a view opens that view as a new tab of the focused tile. A text answer shows nothing, and a failure shows its words in a notice. The tool may be one only your views may call, or a tool of your MCP server, which may ask the person with a form; see [Forms](/docs/developers/apps/permissions#forms).

## Icons and names

A tab shows its surface's `title` and icon: the surface's `icon`, else the app's. A view may name its own tab with `hearthscale/ui/set-tab`; see [Name the tab](/docs/developers/views/display#tab). Draw icons to the [rail icon guide](/docs/developers/views/kit#the-rail-icon).
