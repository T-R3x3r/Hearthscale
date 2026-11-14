---
title: View bridge
description: View requests, notifications and host context fields, including required uses entries.
---

Views use JSON-RPC on an MCP Apps `App` instance. Connect it as shown in
[Build a view](/docs/developers/views#connect).

```javascript
import { McpUiMessageResultSchema } from '@modelcontextprotocol/ext-apps';

const call = (method, params = {}) => app.request({ method, params }, McpUiMessageResultSchema);
const { sessions } = await call('hearthscale/sessions/list');

app.fallbackNotificationHandler = async ({ method, params }) => {
  if (method === 'hearthscale/sessions/changed') refresh(params.session);
};
```

This example needs `sessions` in `uses`. `McpUiMessageResultSchema` preserves
extension fields that a narrower result schema would discard. Refusals reject
with `McpError`; display its reason after the `MCP error <code>:` prefix.

Types are in `@hearthscale/app`: `ViewHostMethods`, `ViewExtensionMethods`,
`ViewMethods` (both together), `HostCall`, `ViewExtensionNotification` and
`ViewHostContext`. In a view you bundle, `hostCall(app)` from
`@hearthscale/app/view` gives the same `call`, typed for every method on this
page: each method's params in, its result out. It also types
`ui/update-model-context`, `ui/message` and `ui/download-file` with the
Hearthscale fields that the library's own methods refuse
(`ViewStandardMethods`).
**Click** below means a recent click or key press inside the view is required.

## Standard requests and host context {#what-the-host-offers}

| Capability                          | What Hearthscale does                                                                                                                                                                  |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tools/call`                        | Runs a tool of the view's app. Click for a tool that changes something or reaches out. See [Call a tool from a view](/docs/developers/views#tools).                                    |
| `resources/read`                    | Reads an asset, an opened file or a resource of the app's MCP servers. See [Read files and assets](/docs/developers/views#resources).                                                  |
| `resources/subscribe`               | Watches an opened file. The view gets `notifications/resources/updated` when the file changes on disk.                                                                                 |
| `resources/unsubscribe`             | Stops watching an opened file.                                                                                                                                                         |
| `ui/update-model-context`           | Shows chips above the composer, or with `_meta["hearthscale/modelContext"]: { slot }` above that slot's composer alone. See [Add model context](/docs/developers/views/context#chips). |
| `ui/message`                        | Sends a message as the user. Click to send. See [Send a message](/docs/developers/views/context#messages).                                                                             |
| `ui/open-link`                      | Opens an `https:` address or a `hearthscale:` link. Click.                                                                                                                             |
| `ui/request-display-mode`           | Moves a result's view into a tab and back. See [Show a tool result in a view](/docs/developers/views/display#result).                                                                  |
| `ui/download-file`                  | Saves the bytes the view sends: a `Blob`, or text or base64 of at most 64 MiB. See [Save a file](/docs/developers/views/context#save). Click.                                          |
| `sampling/createMessage`            | A text completion on the app's chat model, with `models` in `uses`.                                                                                                                    |
| `ui/notifications/request-teardown` | Closes a view over other programs or at the tray icon. See [Views over other programs](/docs/developers/views/display#overlay).                                                        |
| `openai/resources/write`            | Replaces an opened file's bytes, with `ifMatch` against its `etag`. See [Open files and links](/docs/developers/apps/files).                                                           |

Experimental capabilities include `openai/modelContext`, `openai/message`,
`openai/resource`, and `hearthscale.extensions`. `openai/files` needs
`files.open`; sampling needs `models`.

`containerDimensions` holds `width` and `height` in tabs, modals, overlays and
popovers, or `width` and `maxHeight: 720` under a tool result. `displayMode` is
`pip` in an overlay or a popover, whose window takes the size the view sends
with `ui/notifications/size-changed`. `locale` is the person's BCP 47
locale, with the hour cycle (`-u-hc-`) and the first day of the week
(`-u-fw-`) where the system's settings state them, and `timeZone` the IANA
time zone of the device they use; pass both to `Intl` to show dates the
way the person reads them. Additional host-context keys are:

- `hearthscale/appearance`: theme stylesheet.
- `hearthscale/assets`: `{ url }`, the address of the app's own files under
  `assets/`.
- `hearthscale/assetBytes`: `{ url }`, the address an asset streams from,
  whole or by range, followed by its id. See
  [Stream an asset](/docs/developers/views/context#asset-bytes).
- `hearthscale/data`: `{ path }`, the app's data folder, which `fs/list`,
  `fs/read` and `fs/raw` read.
- `hearthscale/dataBytes`: `{ url }`, the address a file of the data folder
  streams from, whole or by range, followed by its path inside the folder.
  See [Read your app's data folder](/docs/developers/views/context#app-files).
- `hearthscale/publishers`: `{ url }`, the address a model's publisher picture
  loads from, followed by the model's Server, `/` and the publisher. See
  [Show the Server's models](/docs/developers/views/kit#models).
- `hearthscale/settings`: declared app settings.
- `openai/modelContext`: remaining context chips.
- `hearthscale/widgetState`: saved view state.
- `openai/deepLink`: `{ url }` for the opened path.

Changes arrive through `ui/notifications/host-context-changed`.

## Requests for every view (`hearthscale/ui/*`) {#ui}

No `uses` entry is needed; placement restrictions apply.

| Method                            | Params                                                | Result                    |
| --------------------------------- | ----------------------------------------------------- | ------------------------- |
| `hearthscale/ui/slots`            | `{ slots: HostSlot[], animate? }`                     | `{}`                      |
| `hearthscale/ui/cover`            | `{ covered }`                                         | `{}`                      |
| `hearthscale/ui/focus-slot`       | `{ id }`. Click.                                      | `{}`                      |
| `hearthscale/ui/set-tab`          | `{ title?, icon? }`                                   | `{}`                      |
| `hearthscale/ui/open-modal`       | `{ surface, input? }`. Click.                         | `{}`                      |
| `hearthscale/ui/close-modal`      | `{}`                                                  | `{}`                      |
| `hearthscale/ui/open-settings`    | `{}`. Click.                                          | `{}`                      |
| `hearthscale/ui/open-explore`     | `{ kind }`. Click.                                    | `{}`                      |
| `hearthscale/ui/set-widget-state` | `{ state }`, at most 65,536 UTF-16 code units as JSON | `{}`                      |
| `hearthscale/ui/select-files`     | `{ accept?, multiple? }`. Click.                      | `{ files: OpenedFile[] }` |
| `hearthscale/ui/upload-file`      | `{ name, mediaType, blob }`, `blob` a `Blob`          | `{ asset }`               |

`hearthscale/ui/open-settings` opens Settings at your app's own page under
**Apps**, in the window. A request with params is refused, so it opens no
other app's page. See
[Open your app's settings page](/docs/developers/apps/settings#open).

`hearthscale/ui/open-explore` opens the Explore page of the Server window,
as a model slot's **Get more models** does. The page opens at the
[`discover`](/docs/developers/apps/models#discover) task of `kind`, or at
`text` for `chat`. A kind with no task, such as `upscale`, is refused.

Notifications: `hearthscale/ui/slot-size` (`{ id, height }`) and
`hearthscale/ui/slot-session` (`{ id, session }`; `null` for a new conversation).
See [Host slots](/docs/developers/views/slots).

`hearthscale/ui/history` (`{ direction }`, `back` or `forward`) arrives when
the user presses a back or forward button or key while your view fills a tab.
Use it to move between the screens of your view. It needs no slot and no
`uses` entry. When the tab shows a web page, the page goes back or forward
and your view gets no notification.

## The tab's web page (`hearthscale/web/*`) {#web}

Tab-filling views can control their web page without a `uses` entry.

| Method                                 | Params                                                 | Result                                                    |
| -------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------- |
| `hearthscale/web/navigate`             | `{ url }`                                              | `{}`                                                      |
| `hearthscale/web/go`                   | `{ to: 'back' \| 'forward' \| 'reload' \| 'stop' }`    | `{}`                                                      |
| `hearthscale/web/find`                 | `{ text, forward?, next? }`                            | `{}`                                                      |
| `hearthscale/web/zoom`                 | `{ factor }`, 0.25 to 5                                | `{}`                                                      |
| `hearthscale/web/print`                | `{}`. Click.                                           | `{}`                                                      |
| `hearthscale/web/capture`              | `{}`                                                   | `{ png }`, base64                                         |
| `hearthscale/web/open-tab`             | `{ url?, state? }`. Click.                             | `{}`                                                      |
| `hearthscale/web/device`               | `{ device: { width, height, scale, mobile } \| null }` | `{}`                                                      |
| `hearthscale/web/inspect`              | `{ x, y }`                                             | `{ element }`                                             |
| `hearthscale/web/clear`                | `{ cookies, cache }`. Click.                           | `{}`                                                      |
| `hearthscale/web/downloads`            | `{ ask }`                                              | `{}`                                                      |
| `hearthscale/web/downloads-folder`     | `{}`                                                   | `{ folder }`, with `folder: null` for the system's folder |
| `hearthscale/web/set-downloads-folder` | `{ pick }`. Click.                                     | `{ folder }`                                              |
| `hearthscale/web/keys`                 | `{ keys }`, a list of keys such as `Control+F`         | `{}`                                                      |
| `hearthscale/web/contact`              | `{}`                                                   | `{ contact }`, with `contact: null` before any is kept    |
| `hearthscale/web/set-contact`          | `{ contact }`, or `null` to forget. Click.             | `{}`                                                      |
| `hearthscale/web/download`             | `{ id, action: 'open' \| 'show' \| 'cancel' }`. Click. | `{}`                                                      |
| `hearthscale/web/passwords`            | `{}`                                                   | `{ logins }`                                              |
| `hearthscale/web/password-save`        | `{ id }`. Click.                                       | `{}`                                                      |
| `hearthscale/web/password-remove`      | `{ origin, username }`. Click.                         | `{}`                                                      |
| `hearthscale/web/passwords-import`     | `{}`. Click.                                           | `{ count }`, with `count: null` if the user cancels       |
| `hearthscale/web/ad-blocking`          | `{}`                                                   | `{ enabled }`, with `enabled: null` for a non-browser app |
| `hearthscale/web/set-ad-blocking`      | `{ enabled }`. Click.                                  | `{}`                                                      |
| `hearthscale/web/dark-pages`           | `{}`                                                   | `{ enabled }`, with `enabled: null` for a non-browser app |
| `hearthscale/web/set-dark-pages`       | `{ enabled }`. Click.                                  | `{}`                                                      |

Notifications under `hearthscale/web/`:

- `page`: `{ url, title, icon, loading, canGoBack, canGoForward, zoom }`.
- `found`: `{ active, total }`.
- `download`: the download and `mine`.
- `password`: `{ id, origin, username }`.
- `key`: `{ key }`, a key named by `keys` that the page did not receive.

See [Show web pages](/docs/developers/views/web).

## Conversations (`sessions`) {#sessions}

| Method                                 | Params                                                          | Result                                     |
| -------------------------------------- | --------------------------------------------------------------- | ------------------------------------------ |
| `hearthscale/sessions/list`            | `{ archived?, spawnedBy? }`                                     | `{ sessions }`, pinned first, then by rank |
| `hearthscale/sessions/create`          | `{ agent?, project?, title?, message? }`. Click with `message`. | `{ session }`                              |
| `hearthscale/sessions/update`          | `{ id, title?, project?, pinned?, archived?, rank? }`           | `{ session }`                              |
| `hearthscale/sessions/fork`            | `{ id }`                                                        | `{ session }`                              |
| `hearthscale/sessions/entries`         | `{ id }`                                                        | `{ entries }`                              |
| `hearthscale/sessions/send`            | `{ id, text }`. Click.                                          | `{}`                                       |
| `hearthscale/sessions/delete`          | `{ id }`. Click.                                                | `{}`                                       |
| `hearthscale/sessions/projects/list`   | `{}`                                                            | `{ projects }`                             |
| `hearthscale/sessions/projects/create` | `{ name }`                                                      | `{ project }`                              |
| `hearthscale/sessions/projects/update` | `{ id, name?, instructions?, rank? }`                           | `{ project }`                              |
| `hearthscale/sessions/projects/delete` | `{ id }`. Click.                                                | `{}`                                       |

Requires `sessions`; limited to this app's conversations and projects.
Lists put pinned conversations first, then descending `rank` (creation time
until updated). `archived: true` lists only archived conversations.
`spawnedBy` selects a parent's helpers; omitting it excludes helpers.

Deleting a conversation deletes its helpers. Deleting a project keeps its
conversations outside projects. Creating projects requires `agent.projects`.

`hearthscale/sessions/entries` answers the conversation's whole log, oldest
first. Each entry holds `seq`, `id`, `at`, `session`, `by` (who wrote it),
`origin` and `type`, and the fields of its type. `Entry` in
`@hearthscale/app` types them all.

| `type`                                                                               | What it records                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `session.created`                                                                    | The conversation began: its `app`, `agent`, `project` and the conversation it was forked or spawned from.                                                                                              |
| `session.title`                                                                      | A new `title`.                                                                                                                                                                                         |
| `session.filing`                                                                     | Its `project`, `pinned`, `archived` and `rank`.                                                                                                                                                        |
| `session.settings`                                                                   | The `model`, the thinking level (`reasoning`) and the index place `file_search` reads in (`place`) the user chose for it.                                                                              |
| `session.leaf`                                                                       | The entry the conversation goes on from (`to`), after an edit or a retry.                                                                                                                              |
| `session.roots`                                                                      | The folders and files attached to it.                                                                                                                                                                  |
| `session.level`                                                                      | Its permission `level`.                                                                                                                                                                                |
| `session.result`                                                                     | The structured `result` a turn ended with.                                                                                                                                                             |
| `session.closed`                                                                     | The conversation closed.                                                                                                                                                                               |
| `user.message`                                                                       | The user's `parts`, after the entry `parent` names.                                                                                                                                                    |
| `agent.message`                                                                      | The model's `parts`, `toolCalls`, `usage`, `stop`, `model`, `provider` and `error`, the `retries` before it, the time to its first token (`firstTokenMs`), and the calls `dropped` for naming no tool. |
| `turn.started`, `turn.finished`                                                      | A turn starting on its `model` with its context `window`, and ending with its `stopReason`.                                                                                                            |
| `call.prepared`, `call.dispatched`                                                   | A tool call's `name` and `arguments` as the model wrote them, with `repaired` where it [runs in another form](/docs/developers/apps/agent-loop#repair), then where it runs.                            |
| `tool.result`                                                                        | A call's `content`, `structured`, `isError` and the `view` that shows it.                                                                                                                              |
| `consent.decision`                                                                   | How a call's permission was decided, and by whom.                                                                                                                                                      |
| `ask.opened`, `ask.closed`                                                           | A card in the conversation, then its `outcome`, `option` and the user's `text`.                                                                                                                        |
| `cell.started`, `cell.ended`, `process.started`, `process.ended`                     | A program a call ran, its `outcome` and the tail of its `output`.                                                                                                                                      |
| `app.entry`                                                                          | An entry your app wrote: its `kind`, `data` and the `context` the model reads.                                                                                                                         |
| `asset.described`                                                                    | The `text` a model wrote for a picture `asset`.                                                                                                                                                        |
| `compaction.cleared`, `compaction.folded`, `compaction.clipped`, `compaction.failed` | The history made shorter for the model, or why it was not. See [The context window](/docs/developers/apps/agent-loop#window).                                                                          |
| `budget.reached`                                                                     | A turn reached a limit (`what`).                                                                                                                                                                       |
| `repair.interrupted`                                                                 | The `calls` a stop cut short.                                                                                                                                                                          |

Notifications: `hearthscale/sessions/changed` (`{ session }`),
`hearthscale/sessions/deleted` (`{ id }`), and
`hearthscale/sessions/projects/changed` for changes in any app's projects.

## Stored values (`store`) {#store}

| Method                     | Params           | Result                                              |
| -------------------------- | ---------------- | --------------------------------------------------- |
| `hearthscale/store/get`    | `{ key }`        | `{ value }`, with `value: null` for a key never set |
| `hearthscale/store/set`    | `{ key, value }` | `{}`                                                |
| `hearthscale/store/delete` | `{ key }`        | `{}`                                                |

Shared with `ctx.store`. Keys allow 1–128 ASCII letters, digits, `_`, `.`, `:`
or `-`. A set request accepts at most 2 MiB of JSON.

## Database (`db`) {#db}

| Method                 | Params                               | Result                                                                     |
| ---------------------- | ------------------------------------ | -------------------------------------------------------------------------- |
| `hearthscale/db/query` | `{ sql, params? }`                   | `{ rows }`, each row an object by column name                              |
| `hearthscale/db/exec`  | `{ sql, params? }`                   | `{ changes, lastInsertRowid }`                                             |
| `hearthscale/db/batch` | `{ statements: [{ sql, params? }] }` | `{ results }`, one `{ changes, lastInsertRowid }` each, in one transaction |

Shared with `ctx.db`. Bytes are `{ "$bytes": "<base64>" }`. See
[Keep records in a database](/docs/developers/apps/storage#database).

## Backend events (`events`) {#events}

`hearthscale/events/event` (`{ name, session?, data }`) carries backend
`ctx.events.emit` events not written into a conversation.

## Folders and files (`roots`) {#roots}

| Method                      | Params                                                                                                         | Result                                                                                                                                 |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `hearthscale/roots/list`    | `{}`                                                                                                           | `{ mounts }`                                                                                                                           |
| `hearthscale/roots/request` | `{ purpose, shape: 'folder' \| 'file', mode: 'read' \| 'read-write' }`. Click.                                 | `{ mount }`, with `mount: null` when refused                                                                                           |
| `hearthscale/fs/list`       | `{ path }`                                                                                                     | `{ path, root, dirs, files }`, hidden ones left out                                                                                    |
| `hearthscale/fs/read`       | `{ path }`                                                                                                     | `{ path, size, binary, text?, cut? }`: the first 256 KiB as text unless binary, with `cut: true` when the file is longer               |
| `hearthscale/fs/raw`        | `{ path }`                                                                                                     | `{ data, mediaType }`, a whole file of at most 64 MiB in base64; a larger file of the data folder streams from `hearthscale/dataBytes` |
| `hearthscale/fs/icon`       | `{ path, folder? }`                                                                                            | `{ icon }`, with a PNG `data:` URL for the system's file-type icon, or `icon: null`                                                    |
| `hearthscale/vcs/repo`      | `{ path }`                                                                                                     | `{ repo }`, with the repository and branch, or `repo: null`                                                                            |
| `hearthscale/vcs/refs`      | `{ root }`                                                                                                     | The branches available for comparison and the checked-out branch                                                                       |
| `hearthscale/vcs/log`       | `{ root, base }`                                                                                               | `{ commits, truncated }`: the current branch's commits that `base` does not hold, newest first, at most 200                            |
| `hearthscale/vcs/diff`      | One scope of a comparison: `working`, `staged`, `branch` with `base`, or `commit` with its full id in `commit` | The scope's patch                                                                                                                      |
| `hearthscale/vcs/file`      | One file of a scope                                                                                            | The complete file from the comparison's new side                                                                                       |

Paths are absolute on the daemon's device and must stay within the app's
data folder (`hearthscale/data` in the host context) or granted files or
folders, including repository access. `fs/list`, `fs/read` and `fs/raw` need
no `uses` entry; without `roots`, the data folder is all they reach.
Credential paths are refused below Bypass. These methods never write;
`fs/icon` reads only the file's name.
Hidden entries start with `.` or have the Windows hidden attribute.

## Models (`models`) {#models}

| Method                           | Params                                     | Result                                      |
| -------------------------------- | ------------------------------------------ | ------------------------------------------- |
| `hearthscale/models/complete`    | `{ stream, request }`                      | `{}` once the stream has ended              |
| `hearthscale/models/cancel`      | `{ stream }`                               | `{}`                                        |
| `hearthscale/models/list`        | `{ kind?, task?, state? }`                 | `{ cards, chosen }`                         |
| `hearthscale/models/servers`     | `{}`                                       | `{ servers }`                               |
| `hearthscale/models/recommended` | `{ kind }`                                 | `{ cards }`                                 |
| `hearthscale/models/discover`    | `{ server, task, search?, sort? }`. Click. | `{ repositories }`                          |
| `hearthscale/models/repository`  | `{ server, repo }`. Click.                 | `{ listing }`                               |
| `hearthscale/models/install`     | `{ target }`. Click.                       | `{ card }`, with `card: null` when declined |

Use a unique `stream` per active completion. Requests match
`ctx.models.complete`, `model` and `options` included; deltas arrive through
`hearthscale/models/delta` (`{ stream, delta }`), with `logprobs` when the
request asks for them. Reusing an active stream fails, and options the model
does not take reject the call. `hearthscale/models/list` answers as
[`ctx.models.list`](/docs/developers/apps/models#list) does, for the view's
own app. `servers`, `discover` and `repository` answer as
[`ctx.models.servers`](/docs/developers/apps/models#servers),
[`discover` and `repository`](/docs/developers/apps/models#discover) do.
`hearthscale/models/install` takes the target
[`ctx.models.install`](/docs/developers/apps/models#install) takes and shows
the same card at every level. Downloads arrive as
`hearthscale/models/download` (`{ download }`), as
[`on('download')`](/docs/developers/apps/models#follow) hears them. When
your app's model of a kind changes, `hearthscale/models/chosen`
(`{ kind, chosen }`) arrives, as
[`on('chosen')`](/docs/developers/apps/models#chosen) hears it. `models`
also enables MCP `sampling/createMessage`.

## Jobs (`jobs`) {#jobs}

| Method                    | Params                    | Result    |
| ------------------------- | ------------------------- | --------- |
| `hearthscale/jobs/submit` | `{ kind, input, model? }` | `{ job }` |
| `hearthscale/jobs/get`    | `{ id }`                  | `{ job }` |
| `hearthscale/jobs/cancel` | `{ id }`                  | `{ job }` |

A view's job keeps its outputs as assets of the app; `save` is the
backend's. Progress arrives as `hearthscale/jobs/progress` (`{ job }`).
See [Jobs](/docs/developers/apps/jobs).

## Terminals (`terminals`) {#terminals}

| Method                         | Params                    | Result         |
| ------------------------------ | ------------------------- | -------------- |
| `hearthscale/terminals/open`   | `{ id, cwd, cols, rows }` | `{ terminal }` |
| `hearthscale/terminals/write`  | `{ id, data }`            | `{}`           |
| `hearthscale/terminals/resize` | `{ id, cols, rows }`      | `{}`           |
| `hearthscale/terminals/close`  | `{ id }`                  | `{}`           |

Opening a shell in a granted folder and writing each line follow the app's
permission level. Lines enter the authority log. Output arrives as
`hearthscale/terminals/frame` (`{ id, frame }`). For direct user input, use a
[`terminal` slot](/docs/developers/views/slots#terminal).

## Open files and surfaces (`files.open`, `surfaces.open`) {#open}

| Method                      | Needs           | Params                                                       | Result |
| --------------------------- | --------------- | ------------------------------------------------------------ | ------ |
| `openai/files/open`         | `files.open`    | `{ path }`. Click.                                           | `{}`   |
| `hearthscale/surfaces/open` | `surfaces.open` | `{ app?, surface?, session?, path?, file?, asset? }`. Click. | `{}`   |

`openai/files/open` accepts absolute paths in granted files/folders, app data
or project folders. Files use the default or sole matching app; otherwise
the user chooses. Safe file types can open in the system app. Folders open
in the system file manager.

The system app and file manager always refuse credential, browser-profile
and Hearthscale data paths, all but your app's own data folder and the files in it.
Opening in an app refuses protected paths below Bypass, all but the data of
the app that opens them.

`hearthscale/surfaces/open` opens a rail/tab surface beside the requesting or
focused tile, or selects its existing tab. A `path` beginning with `/` becomes
`openai/deepLink`, and needs `surface`. Use `session` without `surface` or
`path` to open a conversation; opening a surface alone does not select one.
`file`, an absolute path in a granted file or folder or the app's data
folder, or `asset`, an asset the app holds, hands `app` the file and opens
its view surface that opens the file's kind on it. See
[Hand a file to another app](/docs/developers/apps/files#hand-off).

See [Open files and links](/docs/developers/apps/files).

## Peer rooms (`peers`) {#peers}

| Method                     | Params           | Result                                              |
| -------------------------- | ---------------- | --------------------------------------------------- |
| `hearthscale/peers/rooms`  | `{}`             | `{ rooms }`                                         |
| `hearthscale/peers/create` | `{}`. Click.     | `{ room }`                                          |
| `hearthscale/peers/join`   | `{}`. Click.     | `{ room }`, with `room: null` when the user cancels |
| `hearthscale/peers/send`   | `{ room, data }` | `{}`                                                |
| `hearthscale/peers/leave`  | `{ room }`       | `{}`                                                |

Notifications under `hearthscale/peers/`: `changed` and `ended` (`{ room }`),
and `message` (`{ room, from, data }`). See [Rooms](/docs/developers/apps/peers).

## File search (`index`) {#index}

| Method                     | Params                                      | Result                  |
| -------------------------- | ------------------------------------------- | ----------------------- |
| `hearthscale/index/search` | `{ query, limit?, place?, phrase?, legs? }` | `{ hits, unavailable }` |

The search reaches the documents your app put and the files of every place
your app may read now. `limit` is 1 to 100, 10 by default. `place` keeps the
search to one place of the index, by the id a hit's `place` gives, and
leaves out your app's documents. `phrase: true` finds only passages that hold the query's words in
this order, by their words alone. `legs`, `{ words, vectors, rerank }` with
each set to `true` or `false`, turns parts of the search off. Without it,
every part runs. `unavailable` lists each part that could not run, with the
reason. See [Search from your app](/docs/developers/apps/search#search).
