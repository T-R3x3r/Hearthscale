---
title: The view bridge
description: Every request a view may send and every notification it hears, with the uses entry each needs.
---

A view talks to Hearthscale over the MCP Apps transport, as JSON-RPC requests and notifications of its `App`. Hearthscale answers the standard MCP Apps requests, OpenAI's `openai/*` keys under their own names, and the `hearthscale/*` methods below. The types are in `@hearthscale/app`: the methods as `ViewHostMethods` and `ViewExtensionMethods`, the notifications as `HostSlotNotification` and `ViewExtensionNotification`, the keys Hearthscale adds to the host context as `ViewHostContext`, and the `_meta` of the standard messages as `ContentBlockMeta`, `ModelContextAnswer`, `MessageOptions`, `ResourceReadOptions`, `ResourceVersion` and `ResourcePath`. `ViewExtensionCall` types one call of an extension:

```javascript
import { App, McpUiMessageResultSchema } from '@modelcontextprotocol/ext-apps';

const call = (method, params = {}) => app.request({ method, params }, McpUiMessageResultSchema);
const { sessions } = await call('hearthscale/sessions/list');

app.fallbackNotificationHandler = async ({ method, params }) => {
  if (method === 'hearthscale/sessions/changed') refresh(params.session);
};
```

`app.request` checks a result against the schema it is given and drops the fields the schema does not name; `McpUiMessageResultSchema` keeps every field, so a result arrives whole. A refused request rejects with the MCP SDK's `McpError`, whose message is `MCP error <code>: ` followed by Hearthscale's words; show the words after that prefix. The host lists the extensions a view may call in `getHostCapabilities().experimental.hearthscale.extensions`.

**Click** marks a request that runs only on a click inside the view; see [the click rule](/docs/developers/views#clicks).

## What the host offers

| Capability                | What Hearthscale does                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `tools/call`              | Runs a tool of the view's app. See [Call a tool](/docs/developers/views#tools).                                                 |
| `resources/read`          | Reads an asset, an opened file or a resource of the app's MCP servers. See [Read a resource](/docs/developers/views#resources). |
| `resources/subscribe`     | Watches an opened file; the view hears `notifications/resources/updated` when it changes on disk.                               |
| `resources/unsubscribe`   | Stops watching an opened file.                                                                                                  |
| `ui/update-model-context` | Chips above the composer. See [Context for a model](/docs/developers/views/context#chips).                                      |
| `ui/message`              | A message as the person. Click to send. See [Messages](/docs/developers/views/context#messages).                                |
| `ui/open-link`            | Opens an `https:` address or a `hearthscale:` link. Click.                                                                      |
| `ui/request-display-mode` | Moves a result's view into a tab and back. See [Where a view shows](/docs/developers/views/display#result).                     |
| `ui/download-file`        | Saves the bytes the view hands over. Click.                                                                                     |
| `sampling/createMessage`  | A text completion on the app's chat model, with `models` in `uses`.                                                             |
| `openai/resources/write`  | Replaces an opened file's bytes, with `ifMatch` against its `etag`. See [Open files and links](/docs/developers/apps/files).    |

Under `experimental`, the host's capabilities hold `openai/modelContext`, `openai/message` and `openai/resource`, `openai/files` when the app names `files.open` in `uses`, and `hearthscale`, the extensions the view may call. `sampling` is offered when the app names `models`.

Of the standard keys of the host context, `containerDimensions` is the size of the view's frame: `width` and `height` in a tab or a modal, and `width` and `maxHeight`, 720 pixels, under a result, where the view asks for its height. Hearthscale adds these keys to the host context: `hearthscale/appearance`, the look as one style sheet; `hearthscale/settings`, the app's settings, when it declares any; `openai/modelContext`, what is left of the view's chips; `hearthscale/widgetState`, the state the view saved; and `openai/deepLink`, `{ url }`, the address a link opened the view on. It sends `ui/notifications/host-context-changed` with what changed.

## Every view {#ui}

These need no entry in `uses`.

| Method                            | Params                              | Result                    |
| --------------------------------- | ----------------------------------- | ------------------------- |
| `hearthscale/ui/slots`            | `{ slots: HostSlot[] }`             | `{}`                      |
| `hearthscale/ui/focus-slot`       | `{ id }`. Click.                    | `{}`                      |
| `hearthscale/ui/set-tab`          | `{ title?, icon? }`                 | `{}`                      |
| `hearthscale/ui/open-modal`       | `{ surface, input? }`. Click.       | `{}`                      |
| `hearthscale/ui/close-modal`      | `{}`                                | `{}`                      |
| `hearthscale/ui/set-widget-state` | `{ state }`, at most 64 KiB as JSON | `{}`                      |
| `hearthscale/ui/select-files`     | `{ accept?, multiple? }`. Click.    | `{ files: OpenedFile[] }` |
| `hearthscale/ui/upload-file`      | `{ name, mediaType, blob }`, base64 | `{ asset }`               |

Notifications: `hearthscale/ui/slot-size` (`{ id, height }`) and `hearthscale/ui/slot-session` (`{ id, session }`, `session` null for a new conversation). See [Host slots](/docs/developers/views/slots), [Where a view shows](/docs/developers/views/display) and [Network, devices and context](/docs/developers/views/context).

## The web page {#web}

A view that fills a tab drives its tab's web page with these, and needs no entry in `uses`. See [Web pages](/docs/developers/views/web).

| Method                             | Params                                                 | Result            |
| ---------------------------------- | ------------------------------------------------------ | ----------------- |
| `hearthscale/web/navigate`         | `{ url }`                                              | `{}`              |
| `hearthscale/web/go`               | `{ to: 'back' \| 'forward' \| 'reload' \| 'stop' }`    | `{}`              |
| `hearthscale/web/find`             | `{ text, forward?, next? }`                            | `{}`              |
| `hearthscale/web/zoom`             | `{ factor }`, 0.25 to 5                                | `{}`              |
| `hearthscale/web/print`            | `{}`. Click.                                           | `{}`              |
| `hearthscale/web/capture`          | `{}`                                                   | `{ png }`, base64 |
| `hearthscale/web/cover`            | `{ covered }`                                          | `{}`              |
| `hearthscale/web/open-tab`         | `{ url?, state? }`. Click.                             | `{}`              |
| `hearthscale/web/device`           | `{ device: { width, height, scale, mobile } \| null }` | `{}`              |
| `hearthscale/web/inspect`          | `{ x, y }`                                             | `{ element }`     |
| `hearthscale/web/clear`            | `{ cookies, cache }`. Click.                           | `{}`              |
| `hearthscale/web/downloads`        | `{ ask }`                                              | `{}`              |
| `hearthscale/web/download`         | `{ id, action: 'open' \| 'show' \| 'cancel' }`. Click. | `{}`              |
| `hearthscale/web/passwords`        | `{}`                                                   | `{ logins }`      |
| `hearthscale/web/password-save`    | `{ id }`. Click.                                       | `{}`              |
| `hearthscale/web/password-remove`  | `{ origin, username }`. Click.                         | `{}`              |
| `hearthscale/web/passwords-import` | `{}`. Click.                                           | `{ count }`       |
| `hearthscale/web/ad-blocking`      | `{}`                                                   | `{ enabled }`     |
| `hearthscale/web/set-ad-blocking`  | `{ enabled }`. Click.                                  | `{}`              |
| `hearthscale/web/dark-pages`       | `{}`                                                   | `{ enabled }`     |
| `hearthscale/web/set-dark-pages`   | `{ enabled }`. Click.                                  | `{}`              |

Notifications: `hearthscale/web/page` (the page's `url`, `title`, `icon`, `loading`, `canGoBack`, `canGoForward` and `zoom`), `hearthscale/web/found` (`{ active, total }`), `hearthscale/web/download` (the download, and `mine`) and `hearthscale/web/password` (`{ id, origin, username }`).

## Conversations: `sessions` {#sessions}

| Method                                 | Params                                                          | Result                       |
| -------------------------------------- | --------------------------------------------------------------- | ---------------------------- |
| `hearthscale/sessions/list`            | `{ archived?, spawnedBy? }`                                     | `{ sessions }`, newest first |
| `hearthscale/sessions/create`          | `{ agent?, project?, title?, message? }`. Click with `message`. | `{ session }`                |
| `hearthscale/sessions/update`          | `{ id, title?, project?, pinned?, archived?, rank? }`           | `{ session }`                |
| `hearthscale/sessions/fork`            | `{ id }`                                                        | `{ session }`                |
| `hearthscale/sessions/entries`         | `{ id }`                                                        | `{ entries }`                |
| `hearthscale/sessions/send`            | `{ id, text }`. Click.                                          | `{}`                         |
| `hearthscale/sessions/delete`          | `{ id }`. Click.                                                | `{}`                         |
| `hearthscale/sessions/projects/list`   | `{}`                                                            | `{ projects }`               |
| `hearthscale/sessions/projects/create` | `{ name }`                                                      | `{ project }`                |
| `hearthscale/sessions/projects/update` | `{ id, name?, instructions?, rank? }`                           | `{ project }`                |
| `hearthscale/sessions/projects/delete` | `{ id }`. Click.                                                | `{}`                         |

The app's own conversations and projects only. `sessions/list` without `spawnedBy` holds the conversations no helper call started; with it, the helpers that conversation started. Deleting a conversation deletes the helpers it started; deleting a project leaves its conversations, filed under none. Notifications: `hearthscale/sessions/changed` (`{ session }`), `hearthscale/sessions/deleted` (`{ id }`) and `hearthscale/sessions/projects/changed`.

## The store: `store` {#store}

| Method                     | Params           | Result                                  |
| -------------------------- | ---------------- | --------------------------------------- |
| `hearthscale/store/get`    | `{ key }`        | `{ value }`, `null` for a key never set |
| `hearthscale/store/set`    | `{ key, value }` | `{}`                                    |
| `hearthscale/store/delete` | `{ key }`        | `{}`                                    |

The same values the backend's `ctx.store` holds. A key is 1 to 128 letters, digits, `_`, `.`, `:` and `-`.

## Events: `events` {#events}

Notification: `hearthscale/events/event` (`{ name, session?, data }`), each event the app's backend sends with `ctx.events.emit` that is not written into a conversation.

## Folders and files: `roots` {#roots}

| Method                      | Params                                                                         | Result                                                                        |
| --------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `hearthscale/roots/list`    | `{}`                                                                           | `{ mounts }`                                                                  |
| `hearthscale/roots/request` | `{ purpose, shape: 'folder' \| 'file', mode: 'read' \| 'read-write' }`. Click. | `{ mount }`, `null` when refused                                              |
| `hearthscale/fs/list`       | `{ path }`                                                                     | `{ dirs, files }`, hidden ones left out                                       |
| `hearthscale/fs/read`       | `{ path }`                                                                     | The file's size, and its head as text unless it is binary                     |
| `hearthscale/fs/raw`        | `{ path }`                                                                     | `{ data, mediaType }`, a whole file of at most 64 MiB in base64               |
| `hearthscale/fs/icon`       | `{ path, folder? }`                                                            | `{ icon }`, the system's icon of the kind as a PNG `data:` address, or `null` |
| `hearthscale/vcs/repo`      | `{ path }`                                                                     | `{ repo }`, the repository and its branch, or `null`                          |
| `hearthscale/vcs/refs`      | `{ root }`                                                                     | The branches a comparison may use, and the one checked out                    |
| `hearthscale/vcs/diff`      | One scope of a comparison                                                      | The scope's patch                                                             |
| `hearthscale/vcs/file`      | One file of a scope                                                            | The file whole, as the scope's new side holds it                              |

Every path of `fs/*` and `vcs/*` is absolute on the computer that runs the platform and lies inside a folder or file the person gave the app. A path outside, or in a folder that holds credentials, is refused in words, and so is a repository that reaches past what the person gave the app. Each reads and never writes; `fs/icon` of a file reads only the file's name.

## Models: `models` {#models}

| Method                        | Params                | Result                         |
| ----------------------------- | --------------------- | ------------------------------ |
| `hearthscale/models/complete` | `{ stream, request }` | `{}` once the stream has ended |
| `hearthscale/models/cancel`   | `{ stream }`          | `{}`                           |

One streaming completion on the app's chat model, with the request `ctx.models.complete` takes. `stream` is your view's own name for it, and the frames arrive as `hearthscale/models/delta` (`{ stream, delta }`). `models` also offers MCP's `sampling/createMessage`.

## Jobs: `jobs` {#jobs}

| Method                    | Params            | Result    |
| ------------------------- | ----------------- | --------- |
| `hearthscale/jobs/submit` | `{ kind, input }` | `{ job }` |
| `hearthscale/jobs/get`    | `{ id }`          | `{ job }` |
| `hearthscale/jobs/cancel` | `{ id }`          | `{ job }` |

Notification: `hearthscale/jobs/progress` (`{ job }`). See [Jobs](/docs/developers/apps/jobs).

## Terminals: `terminals` {#terminals}

| Method                         | Params                    | Result         |
| ------------------------------ | ------------------------- | -------------- |
| `hearthscale/terminals/open`   | `{ id, cwd, cols, rows }` | `{ terminal }` |
| `hearthscale/terminals/write`  | `{ id, data }`            | `{}`           |
| `hearthscale/terminals/resize` | `{ id, cols, rows }`      | `{}`           |
| `hearthscale/terminals/close`  | `{ id }`                  | `{}`           |

The person's own shell, in a folder the person gave the app, which the view drives itself: the open, and each line the view writes, go at the app's [permission level](/docs/developers/apps/permissions#levels), and each line is written to the authority log. The snapshot and the output arrive as `hearthscale/terminals/frame` (`{ id, frame }`). A shell the person types into needs none of this: place a [`terminal` slot](/docs/developers/views/slots#terminal).

## Opening: `files.open` and `surfaces.open` {#open}

| Method                      | Needs           | Params                                        | Result |
| --------------------------- | --------------- | --------------------------------------------- | ------ |
| `openai/files/open`         | `files.open`    | `{ path }`. Click.                            | `{}`   |
| `hearthscale/surfaces/open` | `surfaces.open` | `{ app?, surface?, session?, path? }`. Click. | `{}`   |

`openai/files/open` opens a file by its absolute path, inside a folder or a file the person gave the app, its data folder or a project's folder, as a file the person opens: in the person's default for its extension, else in its one place, else after a menu over the view asks where, among the surfaces that open its extension and the system's own app when the system shows its kind without running it; a folder of the app's own, one the person gave it, its data folder or a project's folder, shows in the system's file manager. A path inside a folder that holds credentials or a browser profile is refused in words, and the system's app and file manager never open one. `hearthscale/surfaces/open` opens a surface of this app, or of `app`, placed in the rail or a tab, beside the view's tile: with `path`, an address that starts with `/`, a view opens on that address and reads it as `openai/deepLink`. With `session` and no `surface`, the conversation opens in its own app; a surface opens on no conversation. See [Open files and links](/docs/developers/apps/files).

## Rooms: `peers` {#peers}

| Method                     | Params           | Result                                     |
| -------------------------- | ---------------- | ------------------------------------------ |
| `hearthscale/peers/rooms`  | `{}`             | `{ rooms }`                                |
| `hearthscale/peers/create` | `{}`. Click.     | `{ room }`                                 |
| `hearthscale/peers/join`   | `{}`. Click.     | `{ room }`, `null` when the person cancels |
| `hearthscale/peers/send`   | `{ room, data }` | `{}`                                       |
| `hearthscale/peers/leave`  | `{ room }`       | `{}`                                       |

Notifications: `hearthscale/peers/changed` (`{ room }`), `hearthscale/peers/ended` (`{ room }`) and `hearthscale/peers/message` (`{ room, from, data }`). See [Rooms](/docs/developers/apps/peers).
