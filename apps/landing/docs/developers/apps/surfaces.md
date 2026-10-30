---
title: Place your app's screens
description: Declare the screens your app shows and where each one appears, in the rail, in tabs, under tool results, in modals, over other programs and at the tray icon.
---

Surfaces are app views or web pages declared in the manifest. They cannot be
added at runtime. Apps without rail or tab surfaces are
[headless](/docs/developers/extensions/headless); packages containing only MCP
servers are [connectors](/docs/developers/extensions/connectors).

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
| `overlay` | Views only, with `desktop.overlay` in `uses`. The backend shows it over the user's other programs with `ctx.overlay.view`. See [Views over other programs](/docs/developers/views/display#overlay).                                                                                 |
| `popover` | Views only. The tray icon's menu lists it by its app's name and its title and opens it at the icon. See [Popovers](/docs/developers/views/display#popover).                                                                                                                         |

Rail buttons use the app icon and surface title. Clicking selects the existing
tab or opens one in the focused tile. Tab surfaces appear under **More tools**,
with the active app's surfaces first.

## Choose a view or web page {#kinds}

- `view`: a bundled module or MCP server `ui://` resource.
- `web`: HTTPS, or HTTP on this computer, with its host declared in
  `environment.network`. Only rail and tab placements are allowed.

View fields also include:

- `tool`: called at startup with `{}`, an opened file, or modal input.
  It must be callable by views, read-only and non-outbound.
- `opens`: [file extensions](/docs/developers/apps/files#opens).
- `shows`: [changed-file handlers](/docs/developers/apps/files#changed).

See [Views](/docs/developers/views) and [Web pages](/docs/developers/views/web).

## Add actions to the rail button's menu {#quick-actions}

```json
"quickActions": [{ "title": "Part reference", "tool": "part_reference", "args": { "view": "table" } }]
```

A rail surface's quick actions call tools with `args`, defaulting to `{}`.
View results open tabs in the focused tile; text results display nothing.
Errors appear as system notifications. Model-only tools cannot be used.

### Permission for a quick action

Read-only non-outbound tools, view-only tools, bundled MCP tools and lasting
grants run immediately. Other calls follow the app's level: Auto and Full
access allow the click; Supervised asks. Apps without agents require a grant
for other mutating or outbound tools. MCP approval cards can offer **Always allow**.

## Set a tab's title and icon {#icons-and-names}

Tab surfaces use their title and icon, defaulting to the app icon. Rail and
result tabs use the app icon. Views override either with
[`hearthscale/ui/set-tab`](/docs/developers/views/display#tab).
See the [rail icon guide](/docs/developers/views/kit#the-rail-icon).
