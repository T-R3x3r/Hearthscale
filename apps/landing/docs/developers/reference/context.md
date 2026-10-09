---
title: Backend API
description: What backend.js exports, the globals it runs with, and everything ctx offers with the uses entry each part needs.
---

`backend.js` runs the bodies of the tools your manifest declares. `activate(ctx)` receives the app's context, and every tool body runs with it. Every method of `ctx` is asynchronous, every value is JSON, files are paths inside mounts and blobs are asset ids. A part marked with an entry is present only when the manifest's `uses` names it. The types are exported by `@hearthscale/app`, which you install with `npm install --save-dev @hearthscale/app`.

```javascript title="backend.js"
let ctx;

export default {
  activate(context) {
    ctx = context;
  },
  tools: {
    async remember(input) {
      await ctx.store.set('last', input.text);
      return 'Kept.';
    },
  },
};
```

Written as `backend.ts`, the same backend imports its types from `@hearthscale/app`:

```typescript title="backend.ts"
import type { AppContext, Backend } from '@hearthscale/app';

let ctx: AppContext;

const backend: Backend = {
  activate(context) {
    ctx = context;
  },
  tools: {
    async remember(input) {
      const { text } = input as { text: string };
      await ctx.store!.set('last', text);
      return 'Kept.';
    },
  },
};

export default backend;
```

A tool body receives its input as `unknown`: Hearthscale checks it against the tool's `input` schema before the body runs, so you can cast it to the shape the schema declares. A part that `uses` gates is optional in `AppContext`, so strict TypeScript asks you to say it is there, as `ctx.store!` does.

## What the backend exports

| Export       | What it is                                                                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activate`   | Runs once when the backend starts, with 5 seconds. Optional.                                                                                          |
| `deactivate` | Runs when the backend stops. Optional.                                                                                                                |
| `tools`      | One body per tool the manifest declares: `(input, run) => answer`. A declared tool without a body, or a body without a declaration, fails activation. |

The module's default export is the backend, or the module itself when it has none, so `export default { … }`, named exports and `module.exports = { … }` all work. `hearthscale dev` and `hearthscale pack` bundle `backend.ts` or `backend.js` and what it imports into one ES module; see [What the link does](/docs/developers/start/workflow#what-the-link-does).

## The engine {#engine}

The backend runs in an isolated JavaScript engine of Hearthscale's own, not in Node: it loads no Node built-in and no second file. It has the language and these globals: `setTimeout`, `setInterval`, `clearTimeout`, `clearInterval`, `queueMicrotask`, `structuredClone`, `Event`, `EventTarget`, `AbortController`, `AbortSignal`, `DOMException`, `TextEncoder` and `TextDecoder` for UTF-8, `atob`, `btoa` and `console`. It has no `fetch`, `URL`, `crypto`, `Buffer` or `process`: reach the network with `ctx.net`, and carry bytes as `Uint8Array`.

`console.log`, `info` and `debug` write `INFO` lines to the daemon's log, and `console.warn` and `error` write `ERROR` lines. An exception nothing catches, and a promise nothing awaits that rejects, are written to the log and leave the backend running.

The backend shares one worker process with the other apps' backends, each in an isolate of its own. Its heap may hold an eighth of the memory the computer had available when the backend started, and its array buffers another eighth. Past either, the backend ends with `the heap cap was reached`. That counts as a crash, and an app whose backend crashes three times in five minutes is quarantined, unless it is linked with `hearthscale dev`.

## The app

| Member                           | What it is                                                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `ctx.app`                        | `{ id, version }`.                                                                                                   |
| `ctx.api`                        | The app API major the manifest targets, `6`.                                                                         |
| `ctx.mounts`                     | The folders the backend reaches at activation: `{ handle, path, mode }`.                                             |
| `ctx.signal`                     | Aborts when the backend stops.                                                                                       |
| `ctx.log(level, message)`        | A line in the log: `debug`, `info`, `warn` or `error`. `debug` writes an `INFO` line.                                |
| `ctx.settings.get()`             | Every setting's value; rejects for an app that declares no settings. See [Settings](/docs/developers/apps/settings). |
| `ctx.settings.on('changed', fn)` | `fn(values)` when the person changes a setting.                                                                      |

## Folders and files

| Member                                             | Needs   | What it does                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.roots.list()`                                 | `roots` | The mounts as they stand.                                                                                                                                                                                                                                                                                                                                                                                                   |
| `ctx.roots.request(purpose, shape)`                | `roots` | Raises the folder card for a `folder` or a `file`; the pick becomes a mount, read-write from a `mutating` tool body and read-only otherwise, and the backend restarts with it once its calls and folder requests in flight have ended, so the mount works from the next call; asked outside any call, the answer comes first. A file's mount holds that one file, named by `''`, `.` or its file name. `null` when refused. |
| `ctx.fs.read(path, { offset?, limit? })`           | `roots` | The text of a file inside a mount, `{ root, path }`: its first 256 KB, from line `offset`, counted from 1, for `limit` lines. A binary file is refused.                                                                                                                                                                                                                                                                     |
| `ctx.fs.list(path)`                                | `roots` | `{ dirs, files }` of a folder.                                                                                                                                                                                                                                                                                                                                                                                              |
| `ctx.fs.write(path, text)`, `edit(path, old, new)` | `roots` | Writes, or replaces one occurrence, inside a read-write mount.                                                                                                                                                                                                                                                                                                                                                              |
| `ctx.fs.export(asset, path)`                       | `roots` | Copies an asset the app or one of its conversations holds to a path inside a read-write mount.                                                                                                                                                                                                                                                                                                                              |

## Assets and state

| Member                                                      | Needs     | What it does                                                                                                           |
| ----------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------- |
| `ctx.assets.get(id, range?)`                                |           | `{ bytes, mediaType }` of an asset the app or one of its conversations holds, or a `{ offset, length }` slice.         |
| `ctx.assets.put(bytes, mediaType, name?)`                   |           | Stores bytes or text and answers the asset id.                                                                         |
| `ctx.assets.import(path, mediaType)`                        | `roots`   | Copies a file out of a mount into the store.                                                                           |
| `ctx.assets.release(id)`                                    |           | Drops the app's own reference.                                                                                         |
| `ctx.store.get(key)`, `set`, `delete`                       | `store`   | The app's JSON values, which its views share; `null` for a key never set.                                              |
| `ctx.secrets.get(name)`, `set(name, value)`, `delete(name)` | `secrets` | The keychain; `null` for a name never set.                                                                             |
| `ctx.oauth.login(request)`                                  | `oauth`   | Signs the person in to a service; `true` once a token covers the scopes. See [Sign in](/docs/developers/apps/sign-in). |
| `ctx.oauth.token(issuer)`                                   | `oauth`   | The access token, refreshed past half its lifetime; `null` when the app must sign in again.                            |
| `ctx.oauth.logout(issuer)`                                  | `oauth`   | Forgets the tokens and revokes them where the issuer offers that; the words when the service may still hold access.    |

## Network and programs

| Member                                             | Needs                 | What it does                                                                                                                              |
| -------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.net.fetch({ url, method?, headers?, body? })` | `environment.network` | One request through the relay, to a declared host. Bodies are base64.                                                                     |
| `ctx.net.connect(host, port, tls)`                 | `environment.network` | A relayed TCP or TLS stream to a declared host, as a [connection](#connections).                                                          |
| `ctx.exec.run(argv, cwd, { wall? })`               | `exec`                | A program in the sandbox inside a mount, as a [run](#runs).                                                                               |
| `ctx.surface.command(op, args)`                    | `surface`             | A command to the app's web page, from an outbound tool; `show` from any tool. See [Surface commands](/docs/developers/reference/surface). |

### Connections {#connections}

`ctx.net.connect` answers a connection once the stream is open. Bytes arrive with no message boundaries: the protocol on top is yours.

| Member             | What it is                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | The connection's id.                                                                                                            |
| `state`            | `plain` or `tls`.                                                                                                               |
| `write(bytes)`     | Sends a `Uint8Array` or a string.                                                                                               |
| `startTls()`       | Upgrades the same socket to TLS, after your protocol's exchange asks for it, as `STARTTLS` does in mail. `state` becomes `tls`. |
| `close()`          | Closes the stream.                                                                                                              |
| `on('data', fn)`   | `fn(bytes)` for each chunk that arrives.                                                                                        |
| `on('end', fn)`    | The other side has finished sending. The stream closes next.                                                                    |
| `on('error', fn)`  | `fn({ code, message })` when the stream fails, such as `ECONNRESET`. `closed` follows.                                          |
| `on('closed', fn)` | The stream is closed, by either side or by an error. Nothing arrives after it.                                                  |

Each `on` answers a function that stops that listener.

### Runs {#runs}

`ctx.exec.run(argv, cwd, { wall? })` starts `argv[0]` with the other items as its arguments, in a folder `cwd` inside a mount, and answers a run at once. `wall` is the longest the program may run, in milliseconds: 120 seconds when you give none, 10 minutes at most. The program reaches the hosts in `environment.network`, except from a tool body that is not declared `outbound`. It also reaches a host already allowed for its conversation, and every address while its level is Full access; see [Running programs](/docs/developers/apps/environment#running-programs). A program also stops when the person stops the turn that started it, when its conversation is deleted, and when your backend stops, as it does after a minute with no call unless its `lifetime` is `service`.

| Member             | What it is                                                                                                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | The run's id.                                                                                                                                             |
| `wait()`           | Resolves when the program ends: `{ exitCode, output }`. `output` joins its standard output and error, and keeps its last whole lines, up to 64,000 bytes. |
| `cancel()`         | Stops the program.                                                                                                                                        |
| `on('output', fn)` | `fn(text)` with the output so far, about four times a second while the program writes. Answers a function that stops that listener.                       |

## The person

| Member                                                         | Needs           | What it does                                                                                                                      |
| -------------------------------------------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.ask({ kind, text })`                                      |                 | A card of a kind declared in `asks`, from inside a tool body. Answers `{ allow, option? }`.                                       |
| `ctx.notify({ title, body, session? })`                        | `notifications` | An OS notification from the app; a click opens `session`, a conversation of this app or one it started.                           |
| `ctx.events.emit({ name, data, durable, session?, context? })` | `events`        | An event for the app's views; durable with a session, an entry in that conversation, which the model reads when `context` is set. |

## Conversations

| Member                                                                      | Needs                                             | What it does                                                                                                                |
| --------------------------------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `ctx.sessions.list()`                                                       | `sessions`                                        | The app's conversations and the ones it started elsewhere.                                                                  |
| `ctx.sessions.open(id)`                                                     | `sessions`                                        | One conversation with its entries.                                                                                          |
| `ctx.sessions.create({ app?, agent?, project?, title?, message?, model? })` | `sessions`, and `sessions.create` for another app | A new conversation; answers `{ id }`.                                                                                       |
| `ctx.sessions.send(id, text)`                                               | `sessions`                                        | Posts a message and starts the turn.                                                                                        |
| `ctx.sessions.wait(id)`                                                     | `sessions`                                        | Resolves when the running turn ends, or at once with the last turn when none runs: `{ turn, stopReason, text, result? }`.   |
| `ctx.sessions.on('finished' \| 'deleted', fn)`                              | `sessions`                                        | `finished`: a turn ended in a conversation the app started. `deleted`: a conversation the app holds or started was deleted. |
| `ctx.projects.list(app?)`                                                   | `sessions.create`                                 | The projects of an app this one may start conversations in.                                                                 |

## Models, jobs, rooms and apps

| Member                                                                        | Needs       | What it does                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.models.complete(request, signal?)`                                       | `models`    | One streaming completion on the app's chat model; see [Run models](/docs/developers/apps/models#complete-on-the-chat-model). It never rejects: a failure is the last delta, with `stop: 'error'` and the reason in `error`. |
| `ctx.models.for(app?)`                                                        | `models`    | The chat cards Hearthscale can run now, for this app's or another app's conversations, not checked against the agent's `model` block.                                                                                       |
| `ctx.models.effective(kind, app?)`                                            | `models`    | The card this app, or another app's agent, runs a kind on: `{ card, source }` or `{ card: null, reason }`.                                                                                                                  |
| `ctx.jobs.submit(kind, input)`, `get`, `cancel`, `on('progress')`             | `jobs`      | Jobs on the cards the app runs each kind on. See [Jobs](/docs/developers/apps/jobs).                                                                                                                                        |
| `ctx.peers.list()`, `send(room, data)`, `leave(room)`, `on(…)`                | `peers`     | The app's rooms with itself on other computers. See [Rooms](/docs/developers/apps/peers).                                                                                                                                   |
| `ctx.apps.list()`, `on('changed', fn)`                                        |             | The enabled apps: `{ id, name, description, icon, agent, capabilities }`, where `icon` names the icon file per colour scheme (`{ light, dark }`) or is `null`; `on('changed')` hears the set change.                        |
| `ctx.capabilities.search(queries, limit?)`, `call(name, input?, { signal }?)` | `catalogue` | The bus: `search` answers whole definitions, `call` answers `{ text, structured?, assets }`. See [The capability bus](/docs/developers/apps/capabilities).                                                                  |
| `ctx.readers.register(format, read)`                                          | `readers`   | A reader for a format declared in `formats`: `(bytes, name) => text`.                                                                                                                                                       |

## Inside a tool body

`(input, run)` receives `run.callId`, `run.context`, `run.signal` and `run.progress(text)`. `run.context` is `{ principal, origin, chain, session?, turn?, call?, authoritySession? }`: who is calling, from where, and through whom, the conversation, turn and call it runs in, and for a helper's call the conversation at the root of its helpers, where its cards show. See [Build useful tools](/docs/developers/apps/tools#write-the-body).

A body's effects must match its tool's declaration. `ctx.net`, `ctx.peers.send`, `ctx.oauth.login` and every surface command but `show` need a tool declared `outbound`; `ctx.fs.write`, `edit` and `export`, `ctx.exec.run`, and `ctx.sessions.create` and `send` need a tool declared `mutating`. Otherwise the call is refused with `capability.denied: this tool is not declared outbound`, or `mutating`. A part the manifest's `uses` does not name is absent, and the platform refuses it with `capability.denied: the manifest does not use "<entry>"`.

## Types {#types}

`@hearthscale/app` exports a type for everything on this page and on [the view bridge](/docs/developers/reference/bridge). Types exist only while you build: the build makes `@hearthscale/app` an empty module, so your bundle carries none of it.

| Type                | What it types                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `Manifest`          | The manifest, `app.json`.                                                                                                |
| `Backend`           | What `backend.ts` exports: `activate`, `deactivate` and `tools`.                                                         |
| `AppContext`        | `ctx`. A part your manifest's `uses` does not name is absent, so its member is optional.                                 |
| `ToolBody`          | One tool body: `(input, run) => answer`, where the answer is text, `Content[]`, a `ToolAnswer` or one structured object. |
| `ToolRun`           | A body's `run`.                                                                                                          |
| `CapabilityAnswer`  | What `ctx.capabilities.call` answers.                                                                                    |
| `Connection`        | A [connection](#connections) from `ctx.net.connect`.                                                                     |
| `Run`               | A [run](#runs) from `ctx.exec.run`.                                                                                      |
| `HostSlot`          | A slot a view reserves; see [Host slots](/docs/developers/views/slots).                                                  |
| `ViewExtensionCall` | One call of the view bridge, typed by its method.                                                                        |

The package also exports these shapes:

- A tool's answer and its caller: `Content`, `Structured`, `ToolAnswer`, `CallContext`, `PrincipalRef` and `Origin`.
- Folders and the network: `Mount`, `MountPath`, `FetchParams`, `FetchAnswer` and `OAuthLogin`.
- Models: `CompletionRequest`, `ChatMessage`, `ChatContentPart`, `ToolDefinition`, `Sampling`, `CompletionDelta`, `ToolCall`, `Usage`, `CompletionStop`, `ModelKind`, `ModelListing`, `EffectiveModel` and `ModelSource`.
- Jobs: `Job`, `JobKind`, `JobInput` and `JobInputs`, which maps each kind to its input.
- Conversations: `SessionCreate`, `SessionListing`, `OpenedSession`, `TurnOutcome`, `Session`, `SessionStatus`, `SessionRoot`, `StopReason`, `SessionProcess`, `SessionCell` and `ProjectListing`.
- Apps, settings, rooms and the person: `AppListing`, `AppEvent`, `AppNotice`, `AppQuestion`, `AppAnswer`, `SettingValues` and `Room`.
- The window: `SurfaceOp`, `SurfaceAnswer`, `SurfaceResult`, `TerminalFrame`, `TerminalSnapshot`, `HostSlotKind`, `HostSlotNotification`, `SlotInsets` and `WebPageState`.
- The view bridge: `ViewHostMethods`, `ViewExtension`, `ViewExtensionMethod`, `ViewExtensionMethods`, `ViewExtensionNotification`, `ViewHostContext`, `HearthscaleHostCapability`, `ContentBlockMeta`, `ModelContextAnswer`, `MessageOptions`, `ResourceReadOptions`, `ResourceVersion`, `ResourcePath` and `FileInput`.

A part of these shapes that has no name of its own, such as a job's status or a mount's mode, is reached through the shape that holds it: `Job['status']`, `Mount['mode']`.
