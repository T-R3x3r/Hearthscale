---
title: Surfaces
description: What your app shows, and where: the rail, tabs of tiles, results in a transcript and modals, with quick actions on the rail button.
---

A surface is a screen your app shows: a [view](/docs/developers/views) of your own, or a [web page](/docs/developers/views/web). The manifest declares every surface and where it may show; your code cannot add one as it runs. A package with no surface in the `rail` or a `tab` is a [headless app](/docs/developers/extensions/headless).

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

| Placement | Where the surface shows                                                                                                                                                                                                                                                       |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rail`    | The app's button in the rail opens it in the focused tile. One surface of an app at most takes the rail, and its title names the app's button and tab.                                                                                                                        |
| `tab`     | The launcher a new tab opens lists it under **More tools**, and links, file opens and other views open it in a tab.                                                                                                                                                           |
| `inline`  | A view only: under the result of each of the app's tools whose `view` names it, which at least one tool does. With `rail`, `tab` or `modal` beside it, the view may also move into a tab or over the chat. See [Views under a result](/docs/developers/views/display#result). |
| `modal`   | A view only: another view of the app opens it over its tile with `hearthscale/ui/open-modal`. See [Modals](/docs/developers/views/display#modal).                                                                                                                             |

The rail shows a button for every enabled app with a surface placed in the `rail`: the app's icon, with the rail surface's title in a tooltip. The person drags the buttons into the order they like. A press opens the app's tab in the focused tile, or brings it forward where it shows already. The launcher lists the surfaces placed in a `tab` of every enabled app that can run on this computer under **More tools**, those of the app on screen first, then the others under **From other apps**.

## Kinds

A `view` surface is a document of yours, in a sandboxed frame: its `entry` is a module of the package, such as `views/notes.js`, or a `ui://` address one of the app's [MCP servers](/docs/developers/apps/mcp) serves. A `web` surface is a web page, its `entry` an `https:` address, or an `http:` address on this computer, whose host `environment.network` covers; it takes the `rail` and `tab` placements. See [Build a view](/docs/developers/views) and [Web pages](/docs/developers/views/web).

A view surface may name a `tool`, which Hearthscale calls when the view opens, with `{}`, or with the file when the view opens one: its result is the view's first tool result. The tool is one the app's views may call. And it may list the file extensions it `opens`, in a tab of its own for each file; see [Open files and links](/docs/developers/apps/files#opens). With `shows`, it shows a file a turn changed, or the change, on an address; see [Changed files](/docs/developers/apps/files#changed).

## Quick actions {#quick-actions}

`quickActions` on the rail surface fill the menu of the app's rail button, which the person opens with a right click; the menu ends with **App settings**. Each action calls one of the app's tools with its `args`, `{}` when absent:

```json
"quickActions": [{ "title": "Part reference", "tool": "cad.reference", "args": { "view": "table" } }]
```

A result that names a view opens that view as a new tab of the focused tile. A text answer shows nothing, and a failure shows its words in a notification. The tool may be one only your views may call, or a tool of your MCP server, which may ask the person with a form, but never one only agents may call; see [Forms](/docs/developers/apps/permissions#forms).

A quick action is the person's own act. A tool only your views may call, or a tool of your bundled MCP server, runs at every level, because the person accepted it with the app. Any other tool is decided at the app's [permission level](/docs/developers/apps/permissions#levels): one that only reads runs at once; one that changes something or reaches out runs at Full access and Auto, asks once at Supervised, and in an app with no agent runs only when the person allowed it always.

## Icons and names

A tab shows its surface's `title` and icon: the surface's `icon`, else the app's. A view may name its own tab with `hearthscale/ui/set-tab`; see [Name the tab](/docs/developers/views/display#tab). Draw icons to the [rail icon guide](/docs/developers/views/kit#the-rail-icon).
