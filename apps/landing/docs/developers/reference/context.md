---
title: Backend API
description: Backend exports, JavaScript globals and ctx members, including required uses entries.
---

Hearthscale passes `ctx` to your backend's `activate` function. Install
`@hearthscale/app` for types. See [Build a tool](/docs/developers/apps/tools)
for a complete example.

Methods return promises except event subscriptions and `readers.register`
(unsubscribe functions), and `models.complete` (an async iterable). Values are
JSON, bytes are `Uint8Array`, and files use mount-relative paths.

The **Needs** column names required `uses` entries. Every member is present.
A call whose entry, trigger or manifest part is missing rejects, and a hook
throws, with `capability.denied:` and the words that name what is missing,
such as `capability.denied: the manifest does not use "db"`. `assets.import`
reads the `data` mount with no entry, and a folder the user granted with
`roots`. `net` needs a host in `environment.network`, a port in
`environment.listen`, `accounts` or `net.ask` in `uses`, and a request reaches
only a declared or granted host.

## Backend exports {#what-the-backend-exports}

| Export       | What it is                                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `activate`   | Optional. Runs once at startup with a 5-second timeout.                                                                                                |
| `deactivate` | Runs when the backend stops. Optional.                                                                                                                 |
| `tools`      | One function per tool the manifest declares: `(input, run) => answer`. A declared tool with no function, or a function with no tool, fails activation. |

Default exports, named exports and `module.exports` are accepted. Development
and packaging bundle the backend and its imports into one ES module.

## JavaScript runtime {#engine}

Backends run in separate V8 isolates in one worker. Available globals are
timers, `queueMicrotask`, `structuredClone`, `Event`, `EventTarget`,
`AbortController`, `AbortSignal`, `DOMException`, a UTF-8 `TextEncoder`, a
`TextDecoder` of every WHATWG encoding (with `fatal`, `ignoreBOM` and
`stream`), `URL`, `URLSearchParams`, `Blob`, `crypto.getRandomValues`,
`crypto.randomUUID`, `crypto.subtle.digest` (SHA-1, SHA-256, SHA-384 and
SHA-512), `atob`, `btoa` and `console`. The engine's own `Intl`, with the
data of every locale, `Temporal` and `WebAssembly` are there too.

A timer longer than 2,147,483,647 ms (about 24.8 days) fires at once, and a
timer runs late when the computer slept. Use an [alarm](/docs/developers/apps/triggers#alarms) for a time far ahead.

Node built-ins, additional file imports, `fetch`, `Buffer`, `process` and
streams are unavailable. Use `ctx.net` and `Uint8Array`.

`console.log/info/debug` write INFO log lines; `warn/error` write ERROR.
Uncaught exceptions and rejected promises are logged without stopping the backend.

The heap and the array buffers each have a cap of one eighth of the memory
the computer has available when the backend starts. With 16 GB available,
the heap holds at most 2 GB and the array buffers 2 GB more. Exceeding the
heap cap crashes the backend; exceeding the buffer cap fails the allocation. Three crashes in five minutes quarantine the app,
except development-linked apps.

## App, log and settings {#the-app}

| Member                           | What it is                                                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `ctx.app`                        | `{ id, version }`.                                                                                                   |
| `ctx.api`                        | The app API major the manifest targets, `6`.                                                                         |
| `ctx.mounts`                     | The folders the backend reaches at activation: `{ handle, path, mode }`.                                             |
| `ctx.signal`                     | Aborts when the backend stops.                                                                                       |
| `ctx.log(level, message)`        | A line in the log: `debug`, `info`, `warn` or `error`. `debug` writes an `INFO` line.                                |
| `ctx.settings.get()`             | Every setting's value. Rejects for an app that declares no settings. See [Settings](/docs/developers/apps/settings). |
| `ctx.settings.on('changed', fn)` | `fn(values)` when the user changes a setting.                                                                        |

## Folders and files

| Member                                             | Needs   | What it does                                                                                                                                           |
| -------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ctx.roots.list()`                                 | `roots` | The mounts as they are now.                                                                                                                            |
| `ctx.roots.request(purpose, shape)`                | `roots` | Shows the folder card for a `folder` or a `file`. Returns the new mount, or `null` if the user refuses. See [Ask for a folder](#ask-for-a-folder).     |
| `ctx.fs.read(path, { offset?, limit? })`           |         | The text of a file inside a mount, `{ root, path }`: its first 256 KiB, from line `offset` (counted from 1), for `limit` lines. Refuses a binary file. |
| `ctx.fs.readBytes(path, range?)`                   |         | A file's bytes as a `Uint8Array`, or the bytes of `{ offset, length }`.                                                                                |
| `ctx.fs.list(path)`                                |         | `{ dirs, files }` of a folder.                                                                                                                         |
| `ctx.fs.stat(path)`                                |         | `{ kind, size, modified }`, `kind` being `file` or `folder`, or `null` if nothing is there.                                                            |
| `ctx.fs.write(path, text)`, `edit(path, old, new)` |         | Writes a file, making the folders above it, or replaces one occurrence of `old`, inside a read-write mount. `old` must occur exactly once.             |
| `ctx.fs.writeBytes(path, bytes)`                   |         | Writes a file's bytes, making the folders above it.                                                                                                    |
| `ctx.fs.mkdir(path)`                               |         | Makes a folder and the folders above it.                                                                                                               |
| `ctx.fs.rename(path, to)`                          |         | Moves a file or folder to the path `to` in the same mount.                                                                                             |
| `ctx.fs.remove(path, { recursive? })`              |         | Removes a file, an empty folder, or with `recursive` a folder and its contents. A missing path is not an error.                                        |
| `ctx.fs.export(asset, path)`                       |         | Copies an asset that the app or one of its conversations holds to a path inside a read-write mount, making the folders above it.                       |

`ctx.fs` reaches the app's data folder, the `data` mount, and the folders
and files the user granted. Writes to `data` work from any tool; writes to
another mount work only inside a tool declared `mutating`.

### Ask for a folder {#ask-for-a-folder}

`roots.request` grants read-write access for a `mutating` tool, read-only
otherwise. The backend restarts after active calls and folder requests finish;
use the new mount on a later call. A single-file mount accepts `''`, `.` or
the file's name as its path.

## Assets, store, secrets and accounts {#assets-and-state}

| Member                                                                                                  | Needs                      | What it does                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.assets.get(id, range?)`                                                                            |                            | `{ bytes, mediaType }` of an asset that the app or one of its conversations holds, or a `{ offset, length }` slice.                                                                                                                                                                                                                                              |
| `ctx.assets.put(bytes, mediaType, name?)`                                                               |                            | Stores bytes or text and returns the asset id.                                                                                                                                                                                                                                                                                                                   |
| `ctx.assets.import(path, mediaType)`                                                                    | `roots` outside `data`     | Copies a file of any size the disk has space for out of a mount into the store.                                                                                                                                                                                                                                                                                  |
| `ctx.assets.release(id)`                                                                                |                            | Drops the app's reference to the asset.                                                                                                                                                                                                                                                                                                                          |
| `ctx.store.get(key)`, `set`, `delete`                                                                   | `store`                    | The app's JSON values, which its views share. `null` for a key never set.                                                                                                                                                                                                                                                                                        |
| `ctx.index.put(document)`, `remove(source)`                                                             | `index`                    | The app's documents in the shared index. See [Search](/docs/developers/apps/search).                                                                                                                                                                                                                                                                             |
| `ctx.index.search(query, limit?)`                                                                       | `index`                    | The passages that best answer the query, best first; ten unless you pass `limit`.                                                                                                                                                                                                                                                                                |
| `ctx.index.watch(path)`, `unwatch(path)`                                                                | `index`                    | Keeps the text files at or under a mount path in the index.                                                                                                                                                                                                                                                                                                      |
| `ctx.capture.devices(source)`, `start(source, options?)`, `stop(capture)`, `on('chunk' \| 'ended', fn)` | `capture.*`                | Sound or pictures of the user's computer, from the device you pick. `start` answers `{ capture, startedAt }`, and each part its `at`. See [Capture](/docs/developers/apps/sensors) and [Line up two captures](/docs/developers/apps/sensors#timing).                                                                                                             |
| `ctx.desktop.context()`, `watch()`, `unwatch()`, `on('change' \| 'ended', fn)`                          | `desktop.context`          | What other programs show.                                                                                                                                                                                                                                                                                                                                        |
| `ctx.desktop.around()`                                                                                  | `desktop.around`           | The text around the cursor in the program in front. See [Read the text around the cursor](/docs/developers/apps/sensors#around).                                                                                                                                                                                                                                 |
| `ctx.desktop.front()`, `type(text, { front? })`, `paste(text, { front? })`, `keys(keys)`                | `desktop.actions`          | Types into the program in front; `front()` answers null on Wayland.                                                                                                                                                                                                                                                                                              |
| `ctx.overlay.show(note)`, `hide()`                                                                      | `desktop.overlay`          | One note over other programs. See [Capture](/docs/developers/apps/sensors#overlay).                                                                                                                                                                                                                                                                              |
| `ctx.overlay.view(surface, { anchor, clickThrough, input? })`, `close(overlay)`, `on('closed', fn)`     | `desktop.overlay`          | A view of the app over other programs; `view` returns its id. See [Views over other programs](/docs/developers/views/display#overlay).                                                                                                                                                                                                                           |
| `ctx.controllers.list()`, `rumble(id, { strong?, weak?, ms })`, `on('change' \| 'ended', fn)`           | `input.controller`         | The user's game controllers, also in the background. See [Game controllers](/docs/developers/apps/sensors#controllers).                                                                                                                                                                                                                                          |
| `ctx.system.state()`, `on('change' \| 'mediaKey' \| 'ended', fn)`                                       | `system.state`             | The idle time, lock, power, network, displays and scheme. See [The state of the computer](/docs/developers/apps/sensors#system).                                                                                                                                                                                                                                 |
| `ctx.triggers.on(name, fn)`                                                                             | `triggers` in the manifest | Calls `fn` with the trigger's data. See [Triggers](/docs/developers/apps/triggers).                                                                                                                                                                                                                                                                              |
| `ctx.triggers.watch(name, { root, path? })`, `unwatch(name, at?)`                                       | a `folder` trigger         | Fires the trigger when a file at or under a mount path changes. See [Watch a folder](/docs/developers/apps/triggers#folder).                                                                                                                                                                                                                                     |
| `ctx.triggers.hotkeys.arm(name, on)`, `list()`, `on('change', fn)`                                      | a `hotkey` trigger         | `arm` [holds or releases](/docs/developers/apps/triggers#armed) the keys of a hotkey with `"armed": false`. `list()` gives each hotkey as `{ name, keys?, takenBy? }`: the keys that fire it now, or the app that holds them. `on('change')` hears every move, with the whole list. See [Show the keys of a hotkey](/docs/developers/apps/triggers#hotkey-keys). |
| `ctx.alarms.set({ trigger, at?, every?, data? })`, `clear(id)`, `list()`                                | a `time` trigger           | Alarms the platform keeps and fires, also while the backend is stopped. See [Alarms](/docs/developers/apps/triggers#alarms).                                                                                                                                                                                                                                     |
| `ctx.handoff(request)`                                                                                  | `sessions`                 | One turn of an agent on what the app hands it. See [Hand off](/docs/developers/apps/triggers#handoff).                                                                                                                                                                                                                                                           |
| `ctx.secrets.get(name)`, `set(name, value)`, `delete(name)`                                             | `secrets`                  | The keychain. `null` for a name never set.                                                                                                                                                                                                                                                                                                                       |
| `ctx.accounts.list()`                                                                                   | `accounts` in the manifest | The user's accounts attached to the app. See [Use the user's accounts](/docs/developers/apps/accounts).                                                                                                                                                                                                                                                          |
| `ctx.accounts.add(provider)`                                                                            | `accounts` in the manifest | Asks the user for an account of that kind, only inside a call a user's click started. The account, or `null`.                                                                                                                                                                                                                                                    |
| `ctx.accounts.credential(id)`                                                                           | `accounts` in the manifest | `{ kind: 'oauth', accessToken }`, refreshed past half its lifetime, or `{ kind: 'fields', fields }`.                                                                                                                                                                                                                                                             |

## Network and programs

| Member                                                         | Needs                 | What it does                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.net.fetch({ url, method?, headers?, body?, timeoutMs? })` | `environment.network` | One request through the relay, to a declared host or a host the user granted, following up to five redirects. Bodies are base64. Answers `{ status, headers, body, url }`, where `url` is the address that answered. With `timeoutMs`, 1 to 600000, a request that takes longer, its redirects included, rejects.                                                                                                                  |
| `ctx.net.connect(host, port, tls)`                             | `environment.network` | A relayed TCP or TLS stream to a declared or granted host, as a [connection](#connections).                                                                                                                                                                                                                                                                                                                                        |
| `ctx.net.listen(port, onConnection)`                           | `environment.listen`  | Takes connections on a declared port of `127.0.0.1`. Each reaches `onConnection` as a [connection](#connections). Returns `{ port, close() }`.                                                                                                                                                                                                                                                                                     |
| `ctx.net.ask({ host, purpose, tls? })`                         | `uses: ["net.ask"]`   | Asks the user to let the backend reach a host they typed into your app, `name[:port]`. Only inside a call a user's click started. With `tls: true`, a server whose certificate no trusted authority signed shows its fingerprint on the card, and allowing the host trusts that certificate. Answers `true` when the user allowed it. See [Reach a server the user names](/docs/developers/apps/environment#hosts-the-user-names). |
| `ctx.exec.run(argv, cwd, { wall? })`                           | `exec`                | Runs a program in the sandbox, inside a mount, as a [run](#runs).                                                                                                                                                                                                                                                                                                                                                                  |
| `ctx.surface.command(op, args)`                                | `surface`             | A command to the app's web page, from an outbound tool; `show` from any tool. Only inside a tool call. See [Surface commands](/docs/developers/reference/surface).                                                                                                                                                                                                                                                                 |

`surface.command`, including `show`, requires a tool call in a conversation.

### Connections {#connections}

A connection from `ctx.net.connect` or `ctx.net.listen` is a byte stream
without message boundaries. Each `on` returns an unsubscribe function.

| Member             | What it is                                                                                                                                                  |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | The connection's id.                                                                                                                                        |
| `state`            | `plain` or `tls`.                                                                                                                                           |
| `write(bytes)`     | Sends a `Uint8Array` or a string.                                                                                                                           |
| `startTls()`       | Upgrades the same socket to TLS when your protocol asks for it, as `STARTTLS` does in mail. `state` becomes `tls`. A connection a listener took refuses it. |
| `close()`          | Closes the stream.                                                                                                                                          |
| `on('data', fn)`   | `fn(bytes)` for each chunk that arrives.                                                                                                                    |
| `on('end', fn)`    | The other side has finished sending. The stream closes next.                                                                                                |
| `on('error', fn)`  | `fn({ code, message })` when the stream fails, such as `ECONNRESET`. `closed` follows.                                                                      |
| `on('closed', fn)` | The stream is closed, by either side or by an error. Nothing arrives after it.                                                                              |

### Programs from `ctx.exec.run` {#runs}

`exec.run(argv, cwd, { wall? })` starts a program in a mount and returns a run
immediately. `wall` defaults to 120,000 ms and is clamped to 1,000–600,000 ms.
Network access follows [program permissions](/docs/developers/apps/environment#running-programs).
Bypass runs programs outside the sandbox.

Programs stop when the user stops the turn, deletes the conversation or the
backend stops. An idle
backend stops after one minute unless `lifetime` is `service`.

| Member             | What it is                                                                                                                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | The run's id.                                                                                                                                                                                      |
| `wait()`           | Resolves when the program ends: `{ exitCode, output }`. `output` joins the standard output and error and keeps the last whole lines, up to 64,000 bytes. Sandbox denial details follow the output. |
| `cancel()`         | Stops the program.                                                                                                                                                                                 |
| `on('output', fn)` | `fn(text)` with the output so far, about four times a second while the program writes. Returns a function that stops that listener.                                                                |

## Cards, notifications and events {#the-person}

| Member                                                                         | Needs                           | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------ | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.region()`                                                                 |                                 | How the person reads dates and numbers: `{ locale, timeZone }`, as the window of the computer they use states it, with the locale's `-u-hc-` and `-u-fw-` from the system's settings. While no window is open, the region the last window stated, also after a restart; rejects before any window has stated it. A backend's own `Intl` default is the computer the platform runs on, so pass both to `Intl`.                                                                             |
| `ctx.ask({ kind, text })`                                                      |                                 | A card of a kind declared in `asks`, from inside a tool function. Returns `{ allow, option? }`.                                                                                                                                                                                                                                                                                                                                                                                           |
| `ctx.surfaces.show(surface, { app?, path?, file?, asset? }?)`                  | `surfaces.open` for another app | Brings a rail or tab surface of the app, or of `app`, to the front beside the conversation of the tool call, or opens it there. A view opens at `path`, which starts with `/`, or on `file` (`{ root, path }`) or `asset`, which the app hands `app`, only inside a call a click started. See [Hand a file to another app](/docs/developers/apps/files#hand-off). Returns what the window does. Rejects outside a tool call in a conversation, or while no window shows the conversation. |
| `ctx.notify({ title, body, session?, open?, actions? })`                       | `notifications`                 | A system notification from the app. A click opens `session`, a conversation of this app or one it started, or `open: { surface, path? }`, a place in the app's own rail or tab surface. `actions` adds up to two buttons: `{ title, url }` opens an `https:` address, `{ title, id }` calls the app. Buttons show on Windows and macOS; on Linux a notification has none.                                                                                                                 |
| `ctx.notifications.on('action', fn)`                                           | `notifications`                 | Calls `fn({ id })` when a person presses a button with that `id`, and starts the backend when it is not up. Returns a function that stops listening.                                                                                                                                                                                                                                                                                                                                      |
| `ctx.events.emit({ name, data, durable, session?, context? })`                 | `events`                        | An event for the app's views. A durable event with a session is also an entry in that conversation, which the model reads when `context` is set.                                                                                                                                                                                                                                                                                                                                          |
| `ctx.events.publish(event, data)`                                              | `capabilities.events`           | An event the app offers other apps, its data checked against the offer's schema. Each enabled app with an `event` trigger for it hears it. At most 50 a second. See [Offer events](/docs/developers/apps/capabilities#offer-events).                                                                                                                                                                                                                                                      |
| `ctx.skills.add({ name, title, description, body })`, `remove(name)`, `list()` | an `agent`                      | Skills the app adds while it runs, which its agents carry and the `/` menu lists. See [Add skills while the app runs](/docs/developers/extensions/skills#at-run-time).                                                                                                                                                                                                                                                                                                                    |

## Conversations

| Member                                                                      | Needs                                             | What it does                                                                                                                                                                                           |
| --------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ctx.sessions.list()`                                                       | `sessions`                                        | The app's conversations and the ones it started in other apps.                                                                                                                                         |
| `ctx.sessions.open(id)`                                                     | `sessions`                                        | One conversation with its entries.                                                                                                                                                                     |
| `ctx.sessions.create({ app?, agent?, project?, title?, message?, model? })` | `sessions`, and `sessions.create` for another app | A new conversation. Returns `{ id }`.                                                                                                                                                                  |
| `ctx.sessions.send(id, text)`                                               | `sessions`                                        | Posts a message and starts the turn.                                                                                                                                                                   |
| `ctx.sessions.wait(id)`                                                     | `sessions`                                        | Resolves when the running turn ends, or at once with the last turn when none runs: `{ turn, stopReason, text, result? }`. Rejects with `this session has not run a turn` if the conversation has none. |
| `ctx.sessions.on('finished' \| 'deleted', fn)`                              | `sessions`                                        | `finished`: a turn ended in a conversation the app started. `deleted`: a conversation the app holds or started was deleted.                                                                            |
| `ctx.projects.list(app?)`                                                   | `sessions.create`                                 | The projects of an app this one may start conversations in.                                                                                                                                            |

## Models, jobs, rooms and apps

| Member                                                                                            | Needs                                           | What it does                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.models.complete(request, signal?)`                                                           | `models`                                        | One streaming completion on the chat model `request.model` names, or the app's, as an async iterable of deltas, with the [options](/docs/developers/apps/models#options) the model takes. See [Run models](/docs/developers/apps/models#complete-on-the-chat-model). It never rejects: a failure is the last delta, with `stop: 'error'` and the reason in `error`. |
| `ctx.models.list({ kind?, task?, state? }?)`                                                      | `models`                                        | The models the user can run now, or the ones in `state`, of the kind and the task named, each with its abilities and the input of each job kind it runs, and the model the app runs each kind on: `{ cards, chosen }`. See [Run models](/docs/developers/apps/models#list).                                                                                         |
| `ctx.models.recommended(kind)`                                                                    | `models`                                        | The models Hearthscale recommends of a kind, best first.                                                                                                                                                                                                                                                                                                            |
| `ctx.models.servers()`                                                                            | `models`                                        | The Hearthscale Servers the app may install on, this computer's first: `{ id, name, here, status, message? }`. See [Choose a Server](/docs/developers/apps/models#servers).                                                                                                                                                                                         |
| `ctx.models.discover(server, { task, search?, sort?, language? })`, `repository(server, repo)`    | `models`                                        | A Server's Discover: the public Hugging Face repositories of a task, and one repository's files that a runtime of the Server runs, with what each needs. Only inside a call a user's click started. See [Find models on Hugging Face](/docs/developers/apps/models#discover).                                                                                       |
| `ctx.models.install(target)`                                                                      | `models`                                        | Asks the user to install a model on a Hearthscale Server, on a card at every level, only inside a call a user's click started: a card id, or `{ server, kind, repo, file, projector?, companions? }`. Answers the model's card id, or `null` when the user declined. See [Ask the user to install a model](/docs/developers/apps/models#install).                   |
| `ctx.models.on('download', fn)`                                                                   | `models`                                        | Hears each download of a Server's models while it runs and when it ends: `{ card, state, progress?, reason? }`. See [Follow a download](/docs/developers/apps/models#follow).                                                                                                                                                                                       |
| `ctx.models.for(app?)`                                                                            | `models`, and `sessions.create` for another app | The chat cards Hearthscale can run now, for this app's or another app's conversations. Not checked against the agent's `model` block. Rejects with `<app> has no agent` for an app without an agent.                                                                                                                                                                |
| `ctx.models.effective(kind, app?)`                                                                | `models`, and `sessions.create` for another app | The card this app, or another app's agent, runs a kind on: `{ card, source }` or `{ card: null, reason }`.                                                                                                                                                                                                                                                          |
| `ctx.models.languages()`                                                                          | `models`                                        | The languages the user chose on this app's page, as short codes.                                                                                                                                                                                                                                                                                                    |
| `ctx.models.listen({ language?, model?, words?, aliases?, pauses?, translate?, filterSilence? })` | `models`                                        | A transcription stream on the transcription model `model` names, or the app's, on a Hearthscale Server, with its text spelled by `words` and `aliases`: `write` sound, `end`, `close`, and `on('partial' \| 'segment' \| 'error' \| 'done', fn)`. See [Run models](/docs/developers/apps/models#listen).                                                            |
| `ctx.jobs.submit({ kind, input, model?, save? })`, `get`, `cancel`, `on('progress')`              | `jobs`                                          | Jobs on the model `model` names, or the one the app runs the kind on, with their outputs as assets or written to the folder `save` names. See [Jobs](/docs/developers/apps/jobs).                                                                                                                                                                                   |
| `ctx.peers.list()`, `send(room, data)`, `leave(room)`, `on(…)`                                    | `peers`                                         | The app's rooms with copies of itself on other computers. See [Rooms](/docs/developers/apps/peers).                                                                                                                                                                                                                                                                 |
| `ctx.apps.list()`, `on('changed', fn)`                                                            |                                                 | The enabled apps: `{ id, name, description, icon, agent, capabilities }`. `icon` names the icon file per colour scheme (`{ light, dark }`) or is `null`. `on('changed')` hears when the set changes.                                                                                                                                                                |
| `ctx.capabilities.search(queries, limit?)`, `call(name, input?, { signal }?)`                     | `catalogue`                                     | The tools and skills that apps share with each other. `search` returns whole definitions, and `call` returns `{ text, structured?, assets }`. See [Tools of other apps](/docs/developers/apps/capabilities).                                                                                                                                                        |
| `ctx.readers.register(format, read)`                                                              | `readers`                                       | A reader for a format declared in `formats`: `(bytes, name) => text`.                                                                                                                                                                                                                                                                                               |

## Inside a tool function {#inside-a-tool-body}

`(input, run)` receives schema-validated input and `run.callId`, `run.context`,
`run.signal` and `run.progress(text)`. The context identifies the caller,
origin, call chain, conversation and turn. For helpers, `authoritySession`
names the root conversation where cards appear. A tool function gets no
`ctx`: keep the one `activate` receives in a module variable, as in
[Build a tool](/docs/developers/apps/tools#write-the-body).

- `net`, `peers.send` and surface commands except `show` require `outbound`.
- File writes, edits and exports outside the `data` mount, `exec.run`,
  `sessions.create/send`, `handoff` and `desktop.type/paste/keys` require
  `mutating`.

Missing effects or `uses` declarations fail with `capability.denied`.

## Types in @hearthscale/app {#types}

The SDK exports types for these APIs and the
[view bridge](/docs/developers/reference/bridge). Imports are build-time only;
the packaged module is empty. Tool inputs are `unknown`; cast them to their
validated schema. Every member is typed as present.

| Type               | What it types                                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `Manifest`         | The manifest, `app.json`.                                                                                                    |
| `Backend`          | What `backend.ts` exports: `activate`, `deactivate` and `tools`.                                                             |
| `AppContext`       | `ctx`. A call of a part your manifest does not name rejects with `capability.denied`.                                        |
| `ToolBody`         | One tool function: `(input, run) => answer`, where the answer is text, `Content[]`, a `ToolAnswer` or one structured object. |
| `ToolRun`          | A tool function's `run`.                                                                                                     |
| `CapabilityAnswer` | What `ctx.capabilities.call` returns.                                                                                        |
| `Connection`       | A [connection](#connections) from `ctx.net.connect` or `ctx.net.listen`.                                                     |
| `Listener`         | What `ctx.net.listen` returns.                                                                                               |
| `Run`              | A [run](#runs) from `ctx.exec.run`.                                                                                          |
| `HostSlot`         | A slot a view reserves. See [Host slots](/docs/developers/views/slots).                                                      |
| `HostCall`         | One call of the view bridge, typed by its method.                                                                            |

Use indexed types for unnamed fields, such as `Job['status']` and `Mount['mode']`.
