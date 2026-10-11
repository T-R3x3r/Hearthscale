---
title: Place your app's screens
description: Declare the screens your app shows and where each one appears, in the rail, in tabs, under tool results and in modals.
---

A surface is a screen your app shows: a [view](/docs/developers/views) you build, or a [web page](/docs/developers/views/web). Declare each surface and its allowed placements in the manifest. Surfaces cannot be added at runtime.

An app with no surface in the `rail` or a `tab` is a [headless app](/docs/developers/extensions/headless). A package that holds only MCP servers is a [connector](/docs/developers/extensions/connectors) instead.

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

## Choose surface placements {#placements}

| Placement | Where the surface shows                                                                                                                                                                                                                                                             |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rail`    | The app's rail button opens it in the focused tile. An app has at most one `rail` surface, and its title names the rail button and the app's tab.                                                                                                                                   |
| `tab`     | The new-tab launcher lists it under **More tools**. Links, opened files and other views open it in a tab.                                                                                                                                                                           |
| `inline`  | Views only. It shows under the result of each of the app's tools whose `view` names it, and at least one tool must name it. With `rail`, `tab` or `modal` as well, it can also move into a tab or over the chat. See [Views under a result](/docs/developers/views/display#result). |
| `modal`   | Views only. Another view of the app opens it over its tile with `hearthscale/ui/open-modal`. See [Modals](/docs/developers/views/display#modal).                                                                                                                                    |

The rail shows a button for every enabled app with a `rail` surface. The button shows the app's icon, and its tooltip is the title of the `rail` surface. The user drags the buttons into the order they like. A click opens the app's tab in the focused tile, or brings the tab to the front if it already shows.

The new-tab launcher lists the `tab` surfaces of every enabled app that can run on this computer, under **More tools**. The surfaces of the app on screen come first, then the others under **From other apps**.

## Choose a view or web page {#kinds}

- A `view` surface is a document of yours in a sandboxed frame. Its `entry` is a module of the package, such as `views/notes.js`, or a `ui://` address that one of the app's [MCP servers](/docs/developers/apps/mcp) serves.
- A `web` surface is a web page. Its `entry` is an `https:` address, or an `http:` address on this computer, and `environment.network` must cover its host. It takes only the `rail` and `tab` placements.

See [Build a view](/docs/developers/views) and [Web pages](/docs/developers/views/web).

A view surface can also take these fields:

- `tool`: a tool that Hearthscale calls when the view opens. The input is `{}`, the file when the view opens one, or, for a modal, the `input` passed to `hearthscale/ui/open-modal`. The result is the view's first tool result. It must be a tool that the app's views may call. Because no click starts it, a tool that changes something or reaches out is refused.
- `opens`: the file extensions the view opens, in a tab for each file. See [Open files and links](/docs/developers/apps/files#opens).
- `shows`: the view shows a file that a turn changed, or the change, at an address. See [Changed files](/docs/developers/apps/files#changed).

## Add actions to the rail button's menu {#quick-actions}

`quickActions` on the `rail` surface fill the menu that opens when the user right-clicks the app's rail button. The menu ends with **App settings**. Each action calls one of the app's tools with its `args`, or with `{}` if it has none.

```json
"quickActions": [{ "title": "Part reference", "tool": "cad.reference", "args": { "view": "table" } }]
```

- A result that names a view opens that view as a new tab in the focused tile.
- A text result shows nothing.
- A failure shows its error in a system notification titled with the action's title.

The tool can be one that only your views may call, or a tool of your MCP server, which may ask the user with a form (see [Forms](/docs/developers/apps/permissions#forms)). It cannot be a tool that only agents may call.

### Permission for a quick action

Quick actions follow these permission rules:

- A tool that neither modifies data nor makes outbound requests runs immediately.
- A tool that only your views may call, or a tool of your bundled MCP server, runs at every level, because the user accepted it with the app.
- A tool the app already holds a lasting grant for runs at every level.
- In an app with no agent, any other tool is refused: `refused: <app name> has no agent, so it runs only what the person granted it, and <tool title> is not granted`.
- Otherwise, the app's [permission level](/docs/developers/apps/permissions#levels) decides. Full access and Bypass all permissions run the tool. Auto runs it, because the user clicked. Supervised shows a card on every click, with **Allow once**. For a tool of an MCP server, the card also offers **Always allow** followed by the tool's title, which gives that lasting grant.

## Set a tab's title and icon {#icons-and-names}

A tab opened on a `tab` surface shows the surface's `title` and `icon`, or the app's icon if the surface has none. The app's tab from the rail, and a tab that shows a view or a tool result, show the app's icon.

A view can set its tab's title and icon with `hearthscale/ui/set-tab`. The icon it sets replaces the others. See [Name the tab](/docs/developers/views/display#tab). Draw icons to the [rail icon guide](/docs/developers/views/kit#the-rail-icon).
