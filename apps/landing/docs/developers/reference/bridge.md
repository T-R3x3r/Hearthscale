---
title: View bridge
description: View requests, notifications and host context fields, including required uses entries.
---

Views communicate with Hearthscale through JSON-RPC requests and notifications on an MCP Apps `App` instance. Hearthscale supports standard MCP Apps requests, OpenAI's `openai/*` keys, and the `hearthscale/*` methods listed here.

The example uses an `app` instance connected as shown in [Connect to Hearthscale](/docs/developers/views#connect). Declare `sessions` in `uses` before calling `sessions/list`.

```javascript
import { McpUiMessageResultSchema } from '@modelcontextprotocol/ext-apps';

const call = (method, params = {}) => app.request({ method, params }, McpUiMessageResultSchema);
const { sessions } = await call('hearthscale/sessions/list');

app.fallbackNotificationHandler = async ({ method, params }) => {
  if (method === 'hearthscale/sessions/changed') refresh(params.session);
};
```

`app.request` checks a result against the schema you give it and drops the fields the schema does not name. `McpUiMessageResultSchema` keeps every field, so extension results retain all their fields.

If Hearthscale refuses a request, the promise rejects with the MCP SDK's `McpError`. Its message is `MCP error <code>: ` and then Hearthscale's reason. Show the user the text after that prefix.

The host lists the extensions a view may call in `getHostCapabilities().experimental.hearthscale.extensions`.

The types are in `@hearthscale/app`:

- The methods: `ViewHostMethods` and `ViewExtensionMethods`. `ViewExtensionCall` types one call of an extension.
- The notifications: `HostSlotNotification` and `ViewExtensionNotification`.
- The keys Hearthscale adds to the host context: `ViewHostContext`.
- The `_meta` of the standard messages: `ContentBlockMeta`, `ModelContextAnswer`, `MessageOptions`, `ResourceReadOptions`, `ResourceVersion` and `ResourcePath`.

**Click** marks a request that requires a recent user click or key press inside the view. See [Requests that need a click](/docs/developers/views#clicks).

## Standard requests and host context {#what-the-host-offers}

| Capability                | What Hearthscale does                                                                                                                               |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tools/call`              | Runs a tool of the view's app. Click for a tool that changes something or reaches out. See [Call a tool from a view](/docs/developers/views#tools). |
| `resources/read`          | Reads an asset, an opened file or a resource of the app's MCP servers. See [Read files and assets](/docs/developers/views#resources).               |
| `resources/subscribe`     | Watches an opened file. The view gets `notifications/resources/updated` when the file changes on disk.                                              |
| `resources/unsubscribe`   | Stops watching an opened file.                                                                                                                      |
| `ui/update-model-context` | Shows chips above the composer. See [Add model context](/docs/developers/views/context#chips).                                                      |
| `ui/message`              | Sends a message as the user. Click to send. See [Send a message](/docs/developers/views/context#messages).                                          |
| `ui/open-link`            | Opens an `https:` address or a `hearthscale:` link. Click.                                                                                          |
| `ui/request-display-mode` | Moves a result's view into a tab and back. See [Show a tool result in a view](/docs/developers/views/display#result).                               |
| `ui/download-file`        | Saves the bytes the view sends. Click.                                                                                                              |
| `sampling/createMessage`  | A text completion on the app's chat model, with `models` in `uses`.                                                                                 |
| `openai/resources/write`  | Replaces an opened file's bytes, with `ifMatch` against its `etag`. See [Open files and links](/docs/developers/apps/files).                        |

Under `experimental`, the host's capabilities hold:

- `openai/modelContext`, `openai/message` and `openai/resource`.
- `openai/files`, if the app names `files.open` in `uses`.
- `hearthscale`, the extensions the view may call.

The host offers `sampling` if the app names `models`.

Of the standard keys of the host context, `containerDimensions` is the size of the view's frame. In a tab or a modal, it holds `width` and `height`. Under a result, where the view asks for its height, it holds `width` and `maxHeight`, 720 pixels.

Hearthscale adds these keys to the host context:

- `hearthscale/appearance`: the look, as one style sheet.
- `hearthscale/settings`: the app's settings, if it declares any.
- `openai/modelContext`: what is left of the view's chips.
- `hearthscale/widgetState`: the state the view saved.
- `openai/deepLink`: `{ url }`, the address a link opened the view on.

Hearthscale sends `ui/notifications/host-context-changed` with what changed.

## Requests for every view (`hearthscale/ui/*`) {#ui}

These methods need no entry in `uses`; placement restrictions still apply.

| Method                            | Params                                                | Result                    |
| --------------------------------- | ----------------------------------------------------- | ------------------------- |
| `hearthscale/ui/slots`            | `{ slots: HostSlot[] }`                               | `{}`                      |
| `hearthscale/ui/focus-slot`       | `{ id }`. Click.                                      | `{}`                      |
| `hearthscale/ui/set-tab`          | `{ title?, icon? }`                                   | `{}`                      |
| `hearthscale/ui/open-modal`       | `{ surface, input? }`. Click.                         | `{}`                      |
| `hearthscale/ui/close-modal`      | `{}`                                                  | `{}`                      |
| `hearthscale/ui/set-widget-state` | `{ state }`, at most 65,536 UTF-16 code units as JSON | `{}`                      |
| `hearthscale/ui/select-files`     | `{ accept?, multiple? }`. Click.                      | `{ files: OpenedFile[] }` |
| `hearthscale/ui/upload-file`      | `{ name, mediaType, blob }`, base64, at most 64 MiB   | `{ asset }`               |

Notifications: `hearthscale/ui/slot-size` (`{ id, height }`) and `hearthscale/ui/slot-session` (`{ id, session }`, with `session` `null` for a new conversation).

See [Host slots](/docs/developers/views/slots), [View placement](/docs/developers/views/display) and [Network, devices and model context](/docs/developers/views/context).

## The tab's web page (`hearthscale/web/*`) {#web}

A view that fills a tab drives its tab's web page with these methods. They need no entry in `uses`. See [Show web pages](/docs/developers/views/web).

| Method                             | Params                                                 | Result                                                    |
| ---------------------------------- | ------------------------------------------------------ | --------------------------------------------------------- |
| `hearthscale/web/navigate`         | `{ url }`                                              | `{}`                                                      |
| `hearthscale/web/go`               | `{ to: 'back' \| 'forward' \| 'reload' \| 'stop' }`    | `{}`                                                      |
| `hearthscale/web/find`             | `{ text, forward?, next? }`                            | `{}`                                                      |
| `hearthscale/web/zoom`             | `{ factor }`, 0.25 to 5                                | `{}`                                                      |
| `hearthscale/web/print`            | `{}`. Click.                                           | `{}`                                                      |
| `hearthscale/web/capture`          | `{}`                                                   | `{ png }`, base64                                         |
| `hearthscale/web/cover`            | `{ covered }`                                          | `{}`                                                      |
| `hearthscale/web/open-tab`         | `{ url?, state? }`. Click.                             | `{}`                                                      |
| `hearthscale/web/device`           | `{ device: { width, height, scale, mobile } \| null }` | `{}`                                                      |
| `hearthscale/web/inspect`          | `{ x, y }`                                             | `{ element }`                                             |
| `hearthscale/web/clear`            | `{ cookies, cache }`. Click.                           | `{}`                                                      |
| `hearthscale/web/downloads`        | `{ ask }`                                              | `{}`                                                      |
| `hearthscale/web/download`         | `{ id, action: 'open' \| 'show' \| 'cancel' }`. Click. | `{}`                                                      |
| `hearthscale/web/passwords`        | `{}`                                                   | `{ logins }`                                              |
| `hearthscale/web/password-save`    | `{ id }`. Click.                                       | `{}`                                                      |
| `hearthscale/web/password-remove`  | `{ origin, username }`. Click.                         | `{}`                                                      |
| `hearthscale/web/passwords-import` | `{}`. Click.                                           | `{ count }`, with `count: null` if the user cancels       |
| `hearthscale/web/ad-blocking`      | `{}`                                                   | `{ enabled }`, with `enabled: null` for a non-browser app |
| `hearthscale/web/set-ad-blocking`  | `{ enabled }`. Click.                                  | `{}`                                                      |
| `hearthscale/web/dark-pages`       | `{}`                                                   | `{ enabled }`, with `enabled: null` for a non-browser app |
| `hearthscale/web/set-dark-pages`   | `{ enabled }`. Click.                                  | `{}`                                                      |

Notifications:

- `hearthscale/web/page`: the page's `url`, `title`, `icon`, `loading`, `canGoBack`, `canGoForward` and `zoom`.
- `hearthscale/web/found`: `{ active, total }`.
- `hearthscale/web/download`: the download, and `mine`.
- `hearthscale/web/password`: `{ id, origin, username }`.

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

These methods require `sessions` in `uses` and access only your app's conversations and projects.

- `sessions/list` sorts pinned conversations first, then by `rank`, highest first. A conversation's rank is its creation time until `sessions/update` changes it.
- `sessions/list` with `archived: true` lists only archived conversations.
- Without `spawnedBy`, `sessions/list` excludes helper conversations. Set it to a conversation ID to list that conversation's helpers.
- Deleting a conversation deletes the helpers it started. Deleting a project keeps its conversations, filed under no project.
- `projects/create` fails with `<app name> does not file sessions into projects` if the app's agent does not use projects.

Notifications: `hearthscale/sessions/changed` (`{ session }`), `hearthscale/sessions/deleted` (`{ id }`) and `hearthscale/sessions/projects/changed`. The project notification is sent when any app's projects change.

## Stored values (`store`) {#store}

| Method                     | Params           | Result                                              |
| -------------------------- | ---------------- | --------------------------------------------------- |
| `hearthscale/store/get`    | `{ key }`        | `{ value }`, with `value: null` for a key never set |
| `hearthscale/store/set`    | `{ key, value }` | `{}`                                                |
| `hearthscale/store/delete` | `{ key }`        | `{}`                                                |

These methods share the backend's `ctx.store` values. Keys contain 1–128 ASCII letters, digits, `_`, `.`, `:` or `-`. One `store/set` request accepts at most 2 MiB of JSON.

## Backend events (`events`) {#events}

Notification: `hearthscale/events/event` (`{ name, session?, data }`). It carries each event that the app's backend sends with `ctx.events.emit` and that is not written into a conversation.

## Folders and files (`roots`) {#roots}

| Method                      | Params                                                                         | Result                                                                              |
| --------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `hearthscale/roots/list`    | `{}`                                                                           | `{ mounts }`                                                                        |
| `hearthscale/roots/request` | `{ purpose, shape: 'folder' \| 'file', mode: 'read' \| 'read-write' }`. Click. | `{ mount }`, with `mount: null` when refused                                        |
| `hearthscale/fs/list`       | `{ path }`                                                                     | `{ path, root, dirs, files }`, hidden ones left out                                 |
| `hearthscale/fs/read`       | `{ path }`                                                                     | The file's size and its initial text, unless it is binary                           |
| `hearthscale/fs/raw`        | `{ path }`                                                                     | `{ data, mediaType }`, a whole file of at most 64 MiB in base64                     |
| `hearthscale/fs/icon`       | `{ path, folder? }`                                                            | `{ icon }`, with a PNG `data:` URL for the system's file-type icon, or `icon: null` |
| `hearthscale/vcs/repo`      | `{ path }`                                                                     | `{ repo }`, with the repository and branch, or `repo: null`                         |
| `hearthscale/vcs/refs`      | `{ root }`                                                                     | The branches available for comparison and the checked-out branch                    |
| `hearthscale/vcs/diff`      | One scope of a comparison                                                      | The scope's patch                                                                   |
| `hearthscale/vcs/file`      | One file of a scope                                                            | The complete file from the comparison's new side                                    |

- Every path of `fs/*` and `vcs/*` is absolute on the computer that runs the daemon, and lies inside a folder or file the user gave the app.
- Hearthscale refuses a path outside these, and a repository that reaches past what the user gave the app. Below Bypass all permissions, it also refuses a path in a folder that holds credentials.
- Each method reads and never writes. `fs/icon` of a file reads only the file's name.
- A hidden entry has a name that starts with `.`, or the hidden attribute on Windows.

## Model completions (`models`) {#models}

| Method                        | Params                | Result                         |
| ----------------------------- | --------------------- | ------------------------------ |
| `hearthscale/models/complete` | `{ stream, request }` | `{}` once the stream has ended |
| `hearthscale/models/cancel`   | `{ stream }`          | `{}`                           |

`models/complete` runs a streaming completion on your app's chat model, using the same request as `ctx.models.complete`. Choose a unique `stream` name. Deltas arrive as `hearthscale/models/delta` (`{ stream, delta }`). Reusing a name while its completion is running fails with `the completion "<stream>" is running`. `models` also offers MCP's `sampling/createMessage`.

## Jobs (`jobs`) {#jobs}

| Method                    | Params            | Result    |
| ------------------------- | ----------------- | --------- |
| `hearthscale/jobs/submit` | `{ kind, input }` | `{ job }` |
| `hearthscale/jobs/get`    | `{ id }`          | `{ job }` |
| `hearthscale/jobs/cancel` | `{ id }`          | `{ job }` |

Notification: `hearthscale/jobs/progress` (`{ job }`). See [Jobs](/docs/developers/apps/jobs).

## Terminals (`terminals`) {#terminals}

| Method                         | Params                    | Result         |
| ------------------------------ | ------------------------- | -------------- |
| `hearthscale/terminals/open`   | `{ id, cwd, cols, rows }` | `{ terminal }` |
| `hearthscale/terminals/write`  | `{ id, data }`            | `{}`           |
| `hearthscale/terminals/resize` | `{ id, cols, rows }`      | `{}`           |
| `hearthscale/terminals/close`  | `{ id }`                  | `{}`           |

These methods let your view open and control the user's shell in a folder granted to your app. Opening the shell and writing each line follow the app's [permission level](/docs/developers/apps/permissions#levels). Hearthscale records each line in the authority log. The snapshot and the output arrive as `hearthscale/terminals/frame` (`{ id, frame }`).

For a shell controlled directly by the user, place a [`terminal` slot](/docs/developers/views/slots#terminal).

## Open files and surfaces (`files.open`, `surfaces.open`) {#open}

| Method                      | Needs           | Params                                        | Result |
| --------------------------- | --------------- | --------------------------------------------- | ------ |
| `openai/files/open`         | `files.open`    | `{ path }`. Click.                            | `{}`   |
| `hearthscale/surfaces/open` | `surfaces.open` | `{ app?, surface?, session?, path? }`. Click. | `{}`   |

`openai/files/open` opens a file or a folder by its absolute path. The path must be inside a folder or file the user gave the app, the app's data folder, or a project's folder.

- A file opens in the user's default app for its extension, or in the only matching surface. Otherwise, a menu over the view lists matching surfaces and asks the user to choose. The system's default app is also offered if it can display that file type without executing it.
- A folder shows in the system's file manager.
- A path in a folder that holds credentials or a browser profile, or in Hearthscale's own folders under its data root, fails with `This path holds credentials or another program’s secrets, so it is not opened.` The system's app and file manager refuse such a path at every level, so the app's data folder never opens there. A file that would open in an app's view is refused below that app's Bypass all permissions.

`hearthscale/surfaces/open` opens a surface of this app, or of `app`, that is placed in the rail or a tab:

- The surface opens beside the tile that shows the view's conversation, or else beside the focused tile. If a tab already shows that surface, that tab comes to the front.
- With `path`, an address that starts with `/`, a view opens on that address and reads it as `openai/deepLink`.
- With `session` and no `surface`, the conversation opens in its own app. Opening a surface does not select a conversation.

See [Open files and links](/docs/developers/apps/files).

## Peer rooms (`peers`) {#peers}

| Method                     | Params           | Result                                              |
| -------------------------- | ---------------- | --------------------------------------------------- |
| `hearthscale/peers/rooms`  | `{}`             | `{ rooms }`                                         |
| `hearthscale/peers/create` | `{}`. Click.     | `{ room }`                                          |
| `hearthscale/peers/join`   | `{}`. Click.     | `{ room }`, with `room: null` when the user cancels |
| `hearthscale/peers/send`   | `{ room, data }` | `{}`                                                |
| `hearthscale/peers/leave`  | `{ room }`       | `{}`                                                |

Notifications: `hearthscale/peers/changed` (`{ room }`), `hearthscale/peers/ended` (`{ room }`) and `hearthscale/peers/message` (`{ room, from, data }`). See [Rooms](/docs/developers/apps/peers).
